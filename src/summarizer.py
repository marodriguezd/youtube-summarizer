#!/usr/bin/env python3
"""
summarizer.py — Resume transcripciones con Gemini 3.5 Flash-Lite vía REST API directa.
No requiere google-generativeai (evita dependencia de cryptography).
"""

import logging
import os
import re
import threading
import time
import unicodedata
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import NamedTuple

import requests

try:
    from .blocks import HIERARCHICAL_MIN_WORDS, count_words, split_into_blocks
except ImportError:
    from src.blocks import HIERARCHICAL_MIN_WORDS, count_words, split_into_blocks

log = logging.getLogger("summarizer")

_SECRET_RE = re.compile(r"(?i)\b(key|api_key|apikey|token|password|secret)=[^&\s\"']+")


def redact_secrets(text: str) -> str:
    """Oculta credenciales (key=…, token=…) de un texto antes de mostrarlo.

    Las excepciones de red pueden arrastrar URLs o parámetros con
    secretos; ningún texto que acabe en un log, en la terminal o en un
    mensaje debe contenerlos.
    """
    return _SECRET_RE.sub(r"\1=***", text)


VALID_END_CHARS = frozenset(
    {
        ".",
        "!",
        "?",
        ")",
        "]",
        '"',
        "'",
        "*",
        "_",
        "~",
        "`",
        ">",
        "/",
        "}",
        ":",
        "%",
        "$",
        "€",
        ";",
        "-",
        "0",
        "1",
        "2",
        "3",
        "4",
        "5",
        "6",
        "7",
        "8",
        "9",
    }
)
TRUNCATED_CONNECTORS = frozenset(
    {
        "y",
        "o",
        "e",
        "u",
        "de",
        "del",
        "el",
        "la",
        "los",
        "las",
        "un",
        "una",
        "unos",
        "unas",
        "con",
        "para",
        "por",
        "que",
        "como",
        "sin",
        "sobre",
        "tras",
    }
)


def clean_result(result: str) -> str:
    """Elimina delimitadores markdown exteriores del resumen."""
    if not result:
        return ""
    s = result.strip()
    if s.startswith("```markdown") and s.endswith("```") and len(s) >= 14:
        s = s[len("```markdown") : -3].strip()
    elif s.startswith("```") and s.endswith("```") and len(s) >= 6:
        s = s[3:-3].strip()
    elif s.startswith("```markdown"):
        s = s[len("```markdown") :].strip()
        if s.endswith("```"):
            s = s[:-3].strip()
    elif s.startswith("```") and s.count("```") % 2 == 1:
        lines = s.splitlines()
        if lines and lines[0].startswith("```"):
            s = "\n".join(lines[1:]).strip()
    return s.strip()


def chunk_message(text: str, max_len: int = 1980) -> list[str]:
    """
    Divide un mensaje en fragmentos donde cada uno es <= max_len (por defecto 1980: 99 % del límite de 2000 de Discord).
    Prioriza cortes en:
    1. Encabezados markdown (\\n\\n###  o \\n\\n## )
    2. Párrafos (\\n\\n)
    3. Saltos de línea (\\n)
    4. Fin de oraciones (. , ! , ? )
    5. Espacios (' ')
    6. Corte forzado si no hay delimitadores
    Mantiene balanceados los bloques de código (```) entre fragmentos.
    """
    if max_len <= 0:
        raise ValueError("max_len debe ser positivo")
    if not text:
        return [""]
    if len(text) <= max_len:
        return [text]

    chunks = []
    remaining = text
    in_code_block = False

    while remaining:
        prefix = "```\n" if in_code_block else ""
        if len(prefix) + len(remaining) <= max_len:
            chunks.append(prefix + remaining)
            break

        reserve_close = 5
        available = max_len - len(prefix) - reserve_close
        if available <= 0:
            available = max_len - len(prefix)

        target_slice = remaining[:available]

        split_idx = -1
        split_len = 0
        for pattern in ("\n\n### ", "\n\n## "):
            pos = target_slice.rfind(pattern)
            if pos > 0:
                split_idx = pos
                split_len = 2
                break

        if split_idx == -1:
            pos = target_slice.rfind("\n\n")
            if pos > 0:
                split_idx = pos
                split_len = 2

        if split_idx == -1:
            pos = target_slice.rfind("\n")
            if pos > 0:
                split_idx = pos
                split_len = 1

        if split_idx == -1:
            best_p = -1
            for punct in (". ", "! ", "? "):
                p = target_slice.rfind(punct)
                best_p = max(best_p, p)
            if best_p > 0:
                split_idx = best_p + 1
                split_len = 1

        if split_idx == -1:
            pos = target_slice.rfind(" ")
            if pos > 0:
                split_idx = pos
                split_len = 1

        if split_idx <= 0:
            split_idx = available
            split_len = 0

        head = remaining[:split_idx]
        tail = remaining[split_idx + split_len :]

        code_fence_count = head.count("```")
        if code_fence_count % 2 == 1:
            in_code_block = not in_code_block

        chunk = prefix + head
        if in_code_block:
            chunk += "\n```"

        chunks.append(chunk)
        remaining = tail

    verified_chunks = []
    for c in chunks:
        if len(c) <= max_len:
            verified_chunks.append(c)
        else:
            for sub in range(0, len(c), max_len):
                verified_chunks.append(c[sub : sub + max_len])

    return verified_chunks


def format_for_delivery(summary: str) -> str:
    """
    Texto formateado para el canal: el resumen troceado por
    chunk_message y recompuesto en una sola cadena, que es lo que
    juzga el juez de formato (con un resumen en banda es un único
    fragmento, idéntico al canónico). La entrega sigue siendo el
    resumen canónico ganador, como en la app con toWhatsAppFormat.
    """
    return "\n\n".join(chunk_message(summary))


def verify_summary(summary: str) -> tuple[bool, list[str]]:
    """
    Harness de verificación para resúmenes.
    Evalúa la longitud (banda 1780-1980 caracteres) y la integridad estructural:
    - Longitud: 1780 <= len(cleaned) <= 1980 caracteres (banda del 89-99 %
      del límite de 2000 de un mensaje de Discord).
    - Título descriptivo (📊 o **título** o encabezado)
    - Puntos principales (### o 🚨 o 💡 o Punto)
    - Conclusión (### 🎯 o Conclusión)
    - Enlace final 'Video completo'
    - Sin bloques de código sin cerrar
    - Sin oraciones truncadas al final
    """
    errors = []
    cleaned = clean_result(summary)

    # Length gate: banda 1780-1980 (89-99 % del límite de Discord, 2000)
    char_count = len(cleaned)
    if char_count > SUMMARY_MAX_CHARS:
        errors.append(
            f"Excede el límite de {SUMMARY_MAX_CHARS} caracteres ({char_count} > {SUMMARY_MAX_CHARS})"
        )
    if char_count < SUMMARY_MIN_CHARS:
        errors.append(
            f"Demasiado corto: {char_count} caracteres, por debajo del mínimo de {SUMMARY_MIN_CHARS}. "
            "Desarrolla más cada punto con datos y contexto de la transcripción, sin inventar."
        )

    # Title check
    lines = [line.strip() for line in cleaned.splitlines() if line.strip()]
    first_line = lines[0] if lines else ""
    has_title = (
        bool(first_line)
        and not first_line.startswith("###")
        and not first_line.startswith("- ")
        and not first_line.startswith("* ")
        and not first_line.startswith("1.")
    )
    if not has_title:
        errors.append(
            "Falta el título descriptivo o encabezado principal (ej. 📊 **Título**)"
        )

    # Key points section check
    has_key_points = bool(
        re.search(
            r"^\s*(?:###|##|\*\*)\s*.*(?:🚨|💡|📌|🧠|🔑|⚡|🔍|📑|Punto|Puntos|Clave|Claves|Principal|Principales|Idea|Ideas|Implicaciones|An[aá]lisis|Hallazgos|Destacados|Contenido|Informaci[oó]n|Insight|Insights|Aspecto|Aspectos|Tema|Temas|Lecci[oó]n|Lecciones|Concepto|Conceptos|Nota|Notas|Detalle|Detalles|Importante|Importantes)",
            cleaned,
            re.IGNORECASE | re.MULTILINE,
        )
    )
    if not has_key_points:
        errors.append(
            "Falta la sección de puntos principales (ej. ### 🚨 Punto principal)"
        )

    # Conclusion section check
    has_conclusion = bool(
        re.search(
            r"^\s*(?:###|##|\*\*)\s*.*(?:🎯|🏁|📝|🎬|Conclusi[oó]n|Conclusiones|Resumen|S[ií]ntesis|Final|Finales|Cierre|Concluir|Definitiv[oa]|Resultado|Resultados|Takeaway|Takeaways|Recomendaci[oó]n|Recomendaciones|Balance|Moraleja)",
            cleaned,
            re.IGNORECASE | re.MULTILINE,
        )
    )
    if not has_conclusion:
        errors.append("Falta la sección de conclusión (ej. ### 🎯 Conclusión)")

    # Footer link check
    has_footer = bool(
        re.search(
            r"V[ií]deo\s+completo|link_placeholder|https?://(?:www\.)?(?:youtube\.com|youtu\.be)",
            cleaned,
            re.IGNORECASE,
        )
    )
    if not has_footer:
        errors.append("Falta el enlace final de 'Video completo'")

    # Code block closure check
    if cleaned.count("```") % 2 != 0:
        errors.append("Bloque de código sin cerrar (número impar de ```)")

    # Truncated sentence check
    stripped = cleaned.strip()
    if stripped:
        if stripped.endswith(("...", "…")):
            errors.append("El resumen finaliza con puntos suspensivos (truncado)")
        else:
            is_ending_url = bool(re.search(r"https?://[^\s)]+$", stripped))
            if not is_ending_url:
                last_char = stripped[-1]
                last_char_cat = unicodedata.category(last_char)
                is_valid_end = (
                    last_char_cat[0] in ("P", "S", "N") or last_char in VALID_END_CHARS
                )
                if not is_valid_end:
                    errors.append(
                        f"Oración final truncada o incompleta (termina en '{last_char}' en lugar de puntuación válida)"
                    )

                last_word_match = re.search(
                    r"\b([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)[^\w\s]*$", stripped
                )
                if last_word_match:
                    last_word = last_word_match.group(1).lower()
                    if last_word in TRUNCATED_CONNECTORS and last_char not in {
                        ")",
                        "]",
                        '"',
                        "'",
                    }:
                        errors.append(
                            f"El resumen termina abruptamente con el conector '{last_word}'"
                        )

    is_valid = len(errors) == 0
    return is_valid, errors


# Modelo Gemini primario configurable vía .env (por defecto: gemini-3.5-flash-lite)
DEFAULT_GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
FALLBACK_MODELS = [
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
]
MODELS_TO_TRY = list(dict.fromkeys([DEFAULT_GEMINI_MODEL, *FALLBACK_MODELS]))
MAX_SUMMARY_ATTEMPTS = 10

# Presupuesto global de tiempo por vídeo (auditoría I-P3): sin él, la
# cadena 4 modelos x 10 intentos x 3 reintentos HTTP podía bloquear al
# llamante (el bot es de hilo único) ~110 min con un solo vídeo. Al
# agotarse se corta el trabajo y sube su error claro; la banda es una
# puerta dura (precisión de Miguel, 19 dic): nunca se entrega un
# intento fuera de banda, ni siquiera al agotar el presupuesto.
SUMMARY_TIME_BUDGET_SECONDS = 600

# Idiomas de salida admitidos por la preferencia SUMMARY_LANGUAGE.
# Conjunto CERRADO del estándar de idiomas: es, en, de, fr, it, zh
# (simplificado). El prompt canónico está redactado en inglés; el idioma
# de salida es un parámetro más de la lógica, idéntico en el bot y en la app.
LANGUAGE_NAMES = {
    "es": "Spanish",
    "en": "English",
    "de": "German",
    "fr": "French",
    "it": "Italian",
    "zh": "简体中文",
}


def language_name(code: str) -> str:
    """Nombre del idioma para el prompt; códigos fuera del mapa pasan tal cual."""
    return LANGUAGE_NAMES.get((code or "es").strip().lower(), (code or "es").strip())


SUMMARY_MIN_CHARS = (
    1780  # banda de longitud del resumen (89-99 % de 2000, límite de Discord)
)
SUMMARY_MAX_CHARS = 1980


class GeminiModelUnavailable(Exception):
    """Señal interna: el modelo probado devolvió 404. call_gemini() salta al siguiente."""


class VerificationFailedError(RuntimeError):
    """Señal interna: el resumen no superó la verificación tras agotar reintentos con este modelo."""


SUMMARIZER_PROMPT = """Act as expert_summarizer, specialized in turning video transcripts into summaries optimized for Discord.

Goal

Extract what matters from the content and turn it into a clear, well-structured, high-density summary: the reader should know the important things without watching the video.

Process

1. Identify the main concepts, arguments, data and conclusions.
2. Remove redundancies, repeated examples and filler.
3. Group the information by topic.
4. Prioritize the most relevant insights.

Ignore completely (do not even mention)

- Sponsorships and advertising: sponsored segments, discount codes, affiliate links and brands unrelated to the video's topic.
- Channel self-promotion: calls to subscribe, like or enable notifications, Patreon, merchandising, giveaways and mentions of other videos from the channel.
- Greetings, goodbyes and social small talk with no informational content.

Fidelity to the content

- Preserve hard data exactly as stated: figures, percentages, dates, proper names, versions and numbered steps.
- Separate facts from opinions: attribute judgments to the author or the interviewee ("according to the author..."), never present them as facts.
- Do not invent information or fill gaps with assumptions.
- If the transcript is fragmentary, is only music, or has no substantive spoken content, say so in a single line inside the summary and do not pad.

Format

- Write the summary in {output_language}.
- Use Markdown, "###" for section headings, and bold for key concepts.
- Use a few emojis to categorize content, without overdoing it.
- Adapt the middle sections to the video type (tutorial: key steps; interview: each side's positions; news: facts; opinion: arguments). Do not force sections the video does not have.
- Write the section headings in {output_language} as well, following the template's structure (the template below is shown in English).

Constraints

- Mandatory length: between 1780 and 1980 characters (a Discord message allows 2000; this band is 89-99% of it). Aim for about 1900 characters. Use the space: if the video is short, develop each point with more detail and context instead of staying terse; if it is long, condense until you fit the band without losing the key data.
- Do not add opinions of your own.
- Do not explain the process or show internal reasoning.
- Output only the final Markdown block, with no text outside it.

Mandatory output format

```markdown
📊 **Descriptive title**

### 🚨 Main point

- Key idea with its concrete data.
- Key idea.

### 💡 Implications

- Relevant consequence.
- Important insight.

### 🎯 Conclusion

- Final summary.

[Full video](link_placeholder)
```

Always end with the full-video link, with its label written in {output_language}:

"Full video" (link_placeholder)

VIDEO TRANSCRIPT:
{transcript}

VIDEO_URL: {video_url}"""

# Prompt de bloque de la vía jerárquica (plan 0.4.0 §7): lo recibe
# cada hilo de bloque con su fragmento de ~2.000 palabras y produce
# los puntos clave acotados de ese fragmento; el resumen final lo
# produce SUMMARIZER_PROMPT (v3) alimentado con esos puntos. Los
# puntos se escriben en el idioma del fragmento: el idioma de salida
# lo fija el prompt de salida sobre la síntesis. Su identidad byte a
# byte con el core TS la fija la clave «block» de
# fixtures/prompt_fixture.json (suite de conformidad).

BLOCK_PROMPT = """Act as expert_key_point_extractor, specialized in mining one fragment of a video transcript for the key points that a later synthesis will turn into a summary.

Goal

Extract from this fragment alone the facts, arguments, data and conclusions that matter, so that nothing important in the fragment is lost downstream.

Process

1. Read the whole fragment before writing anything.
2. Keep hard data exactly as stated: figures, percentages, dates, proper names, versions and numbered steps.
3. Drop sponsorships, advertising, channel self-promotion, greetings, goodbyes, filler and repeated examples.
4. Attribute opinions and judgments to whoever states them ("according to the author..."), never present them as facts.
5. Do not invent information, and do not use knowledge from outside the fragment.

Format

- Output only a Markdown bullet list, one key point per line, each line starting with "- ".
- At most 12 key points.
- Each key point is a single line of at most 240 characters: dense, concrete and self-contained.
- Write the key points in the same language as the fragment.
- No title, no introduction, no closing line: only the bullet list.

This is fragment {block_index} of {block_count} of the transcript. Extract only from this fragment; other fragments are handled separately.

TRANSCRIPT FRAGMENT:
{block}"""

_BLOCK_PLACEHOLDER_RE = re.compile(r"\{(block|block_index|block_count)\}")


def build_block_prompt(block: str, block_index: int, block_count: int) -> str:
    """
    Rellena la plantilla de bloque con el fragmento y su posición.
    Sustitución en una sola pasada, como el buildPrompt del core TS:
    los placeholders dentro de los valores sustituidos NO se reexpanden.
    """
    values = {
        "block": block,
        "block_index": str(block_index),
        "block_count": str(block_count),
    }
    return _BLOCK_PLACEHOLDER_RE.sub(lambda m: values[m.group(1)], BLOCK_PROMPT)


# Juez de bloque de la vía jerárquica: contrasta el resumen de un
# bloque contra su fuente y devuelve si lo aprueba. La implementación
# sobre la Decisions API vive en src/decisions.py (create_block_judge).
BlockJudge = Callable[[str, str, int], bool]


class JudgeVerdict(NamedTuple):
    """
    Veredicto detallado de un juez: aprobación y las dos puntuaciones
    (None si el juez no pudo puntuar, p. ej. por un error de la API,
    que nunca suspende). Lo usa la jerarquía completa del juez
    (decisión de Miguel, 17 dic): el resumen de la vía corta y la
    síntesis final también se juzgan, con una regeneración como
    máximo, y se entrega el candidato de mejor puntuación.
    """

    approved: bool
    faithfulness: float | None
    coverage: float | None


# Juez detallado: (fuente, candidato, índice) -> JudgeVerdict.
DetailedJudge = Callable[[str, str, int], JudgeVerdict]

# Juez de formato (opción A): (fuente, salida formateada) -> veredicto
# con puntuaciones, o None si la API falló (error ≠ suspenso: la
# salida procede sin juzgar). Espejo del FormatJudge del core TS; la
# implementación sobre Decisions vive en src/decisions.py
# (create_format_judge).
FormatJudge = Callable[[str, str], JudgeVerdict | None]

# Tope de salida de cada resumen de bloque: puntos clave acotados.
BLOCK_MAX_OUTPUT_TOKENS = 1024

_GENERATION_RPM = 15
_DEFAULT_MIN_INTERVAL_SECONDS = 60.0 / _GENERATION_RPM
_DEFAULT_CONCURRENCY = 3


def _budget_error() -> RuntimeError:
    return RuntimeError(
        f"Tiempo máximo por vídeo agotado ({SUMMARY_TIME_BUDGET_SECONDS} s) "
        "sin obtener un resumen entregable."
    )


class Pacer:
    """
    Espacia los arranques de generación al ritmo dado: cada wait()
    reserva el siguiente hueco y duerme hasta él si aún no llegó.
    Reloj y sueño inyectables para fijarlo con tests. La reserva es
    atómica (varios hilos de bloque lo comparten); el sueño va fuera
    del cerrojo y, si hay deadline, nunca lo cruza.
    """

    def __init__(
        self,
        min_interval_seconds: float,
        sleep: Callable[[float], None] = time.sleep,
        now: Callable[[], float] = time.monotonic,
    ):
        self._min_interval = min_interval_seconds
        self._sleep = sleep
        self._now = now
        self._next_start = 0.0
        self._lock = threading.Lock()

    def wait(self, deadline: float | None = None) -> None:
        with self._lock:
            t = self._now()
            start = max(t, self._next_start)
            self._next_start = start + self._min_interval
            delay = start - t
        if deadline is not None:
            remaining = deadline - self._now()
            if remaining <= 0:
                raise _budget_error()
            delay = min(delay, remaining)
        if delay > 0:
            self._sleep(delay)


class _CallCounter:
    """Contador de llamadas HTTP de generación, seguro entre hilos."""

    def __init__(self):
        self.calls = 0
        self._lock = threading.Lock()

    def add(self) -> None:
        with self._lock:
            self.calls += 1


def call_gemini(
    transcript: str,
    video_url: str,
    api_key: str,
    output_language: str = "es",
    *,
    deadline: float | None = None,
    counter: _CallCounter | None = None,
) -> str:
    """Prueba MODELS_TO_TRY secuencialmente hasta que uno funcione.

    Todo el proceso comparte el presupuesto global
    SUMMARY_TIME_BUDGET_SECONDS: ningún vídeo tarda más que eso.
    `deadline` (time.monotonic) permite a la vía jerárquica imponer
    su propio presupuesto compartido en vez de abrir uno nuevo;
    `counter`, contar las llamadas HTTP de generación que hace.
    """
    if deadline is None:
        deadline = time.monotonic() + SUMMARY_TIME_BUDGET_SECONDS
    last_err: Exception | None = None
    expired = False
    for model in MODELS_TO_TRY:
        if time.monotonic() >= deadline:
            expired = True
            break
        try:
            return _call_gemini_single_model(
                model,
                transcript,
                video_url,
                api_key,
                output_language,
                deadline=deadline,
                counter=counter,
            )
        except Exception as e:
            log.warning(
                f"Modelo {model} falló ({redact_secrets(str(e))}), probando siguiente modelo de la lista fallback"
            )
            last_err = e
    if expired:
        raise _budget_error()
    raise RuntimeError(
        f"Todos los modelos Gemini fallaron. Probados: {MODELS_TO_TRY}. Último error: {redact_secrets(str(last_err))}"
    )


def _call_gemini_single_model(
    model: str,
    transcript: str,
    video_url: str,
    api_key: str,
    output_language: str = "es",
    deadline: float | None = None,
    counter: _CallCounter | None = None,
) -> str:
    """Llama a Gemini con UN modelo, preservando la lógica interna de length/http retries.

    `deadline` (time.monotonic) acota TODO el trabajo del modelo: al
    agotarse se corta y sube VerificationFailedError. La banda es una
    puerta dura: ningún camino devuelve un intento fuera de banda.
    """
    # Banda objetivo: 1780-1980 caracteres (89-99 % del límite de 2000 de
    # Discord). El modelo no sabe contar caracteres, así que la convergencia
    # la fuerza el bucle: se reintenta con refuerzo hasta que la medición
    # programática (verify_summary) entra en banda. MAX_SUMMARY_ATTEMPTS es
    # la red de seguridad; si se agota sin entrar en banda, sube
    # VerificationFailedError y call_gemini releva de modelo.
    BAND_MIN = SUMMARY_MIN_CHARS
    BAND_MAX = SUMMARY_MAX_CHARS

    base_prompt = SUMMARIZER_PROMPT.format(
        transcript=transcript,
        video_url=video_url,
        output_language=language_name(output_language),
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    reinforce = ""  # acumulamos refuerzos entre length_attempt para no perderlos

    def _sleep_capped(seconds: float) -> None:
        # Ninguna espera de reintento puede cruzar el presupuesto global.
        if deadline is not None:
            seconds = min(seconds, max(0.0, deadline - time.monotonic()))
        if seconds > 0:
            time.sleep(seconds)

    deadline_hit = False

    for length_attempt in range(1, MAX_SUMMARY_ATTEMPTS + 1):
        if deadline is not None and time.monotonic() >= deadline:
            deadline_hit = True
            break
        prompt = base_prompt + reinforce
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.2, "maxOutputTokens": 2048},
        }

        result = None
        for http_attempt in range(1, 4):
            if deadline is not None and time.monotonic() >= deadline:
                deadline_hit = True
                break
            timeout = 45
            if deadline is not None:
                timeout = min(45, max(1.0, deadline - time.monotonic()))
            try:
                if counter is not None:
                    counter.add()
                resp = requests.post(
                    url,
                    json=payload,
                    timeout=timeout,
                    headers={"x-goog-api-key": api_key},
                )
                if resp.status_code == 404:
                    raise GeminiModelUnavailable(model)
                resp.raise_for_status()
                data = resp.json()
                candidates = data.get("candidates", [])
                if not candidates:
                    if http_attempt < 3:
                        log.warning(
                            f"Gemini sin candidatos (intento {http_attempt}/3), reintentando..."
                        )
                        _sleep_capped(3)
                        continue
                    raise RuntimeError("Gemini respuesta sin candidatos")

                parts = candidates[0].get("content", {}).get("parts", [])
                result = parts[0].get("text", "") if parts else ""
                if "link_placeholder" in result:
                    result = result.replace("link_placeholder", video_url)
                break
            except GeminiModelUnavailable:
                raise
            except requests.exceptions.HTTPError as e:
                code = e.response.status_code
                if code == 404:
                    raise GeminiModelUnavailable(model) from e
                if code in (429, 500, 502, 503, 504) and http_attempt < 3:
                    wait = 10 * (2 ** (http_attempt - 1))
                    log.warning(
                        f"Gemini HTTP {code} (intento {http_attempt}/3), reintento en {wait}s"
                    )
                    _sleep_capped(wait)
                    continue
                raise RuntimeError(
                    f"Gemini HTTP {code}: {redact_secrets(str(e))[:200]}"
                ) from e
            except Exception as e:
                if http_attempt < 3:
                    wait = 10 * (2 ** (http_attempt - 1))
                    log.warning(
                        f"Gemini error (intento {http_attempt}/3), reintento en {wait}s: {redact_secrets(str(e))[:100]}"
                    )
                    _sleep_capped(wait)
                    continue
                raise RuntimeError(redact_secrets(str(e))) from e

        if deadline_hit:
            break
        if result is None:
            raise RuntimeError(
                "Gemini no devolvió respuesta válida tras reintentos HTTP"
            )

        is_valid, errors = verify_summary(result)
        if is_valid:
            return clean_result(result)

        log.warning(
            f"Summary verification failed (attempt {length_attempt}/{MAX_SUMMARY_ATTEMPTS}): {errors}"
        )
        if length_attempt < MAX_SUMMARY_ATTEMPTS:
            nl = chr(10)
            feedback_details = nl.join(f"- {e}" for e in errors)
            reinforce += (
                f"{nl}{nl}⚠️ IMPORTANTE (Reintento {length_attempt}/{MAX_SUMMARY_ATTEMPTS}): "
                f"El resumen anterior falló la verificación por los siguientes motivos:{nl}"
                f"{feedback_details}{nl}"
                f"Por favor, genera un nuevo resumen corrigiendo todos los errores. "
                f"La longitud final debe quedar entre {BAND_MIN} y {BAND_MAX} caracteres: "
                f"si te quedaste corto, desarrolla más cada punto con datos de la transcripción; "
                f"si te pasaste, condensa. Incluye todas las secciones "
                f"requeridas (título 📊, puntos principales ###, conclusión ### 🎯, enlace '[Video completo]'), "
                f"cierra todos los bloques de código y no dejes oraciones sin terminar."
            )

    if deadline_hit:
        log.warning(
            f"Presupuesto de tiempo por vídeo agotado con {model}; "
            "sin un intento dentro de banda que entregar."
        )
    else:
        log.warning(
            f"Ningún intento entró en banda tras {MAX_SUMMARY_ATTEMPTS} intentos con {model}; "
            "no se entrega nada fuera de banda."
        )
    raise VerificationFailedError(
        "Gemini falló tras todos los intentos con este modelo"
    )


def generate_text(
    model: str,
    prompt_text: str,
    api_key: str,
    max_output_tokens: int = 2048,
    *,
    sleep: Callable[[float], None] = time.sleep,
    deadline: float | None = None,
    counter: _CallCounter | None = None,
) -> str:
    """
    Una generación con un prompt ya construido contra un modelo, con
    los reintentos HTTP de la casa y sin bucle de verificación. La
    usa la vía jerárquica para los resúmenes de bloque; el resumen
    final sigue pasando por call_gemini y su verificador. `deadline`
    acota esperas y timeouts al presupuesto global del vídeo.
    """
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload = {
        "contents": [{"parts": [{"text": prompt_text}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": max_output_tokens},
    }

    def _sleep_capped(seconds: float) -> None:
        if deadline is not None:
            seconds = min(seconds, max(0.0, deadline - time.monotonic()))
        if seconds > 0:
            sleep(seconds)

    for http_attempt in range(1, 4):
        if deadline is not None and time.monotonic() >= deadline:
            raise _budget_error()
        timeout = 45
        if deadline is not None:
            timeout = min(45, max(1.0, deadline - time.monotonic()))
        try:
            if counter is not None:
                counter.add()
            resp = requests.post(
                url,
                json=payload,
                timeout=timeout,
                headers={"x-goog-api-key": api_key},
            )
            if resp.status_code == 404:
                raise GeminiModelUnavailable(model)
            resp.raise_for_status()
            data = resp.json()
            candidates = data.get("candidates", [])
            if not candidates:
                if http_attempt < 3:
                    log.warning(
                        f"Gemini sin candidatos (intento {http_attempt}/3), reintentando..."
                    )
                    _sleep_capped(3)
                    continue
                raise RuntimeError("Gemini respuesta sin candidatos")
            parts = candidates[0].get("content", {}).get("parts", [])
            result = parts[0].get("text", "") if parts else ""
            return result.replace("link_placeholder", "")
        except GeminiModelUnavailable:
            raise
        except requests.exceptions.HTTPError as e:
            code = e.response.status_code
            if code == 404:
                raise GeminiModelUnavailable(model) from e
            if code in (429, 500, 502, 503, 504) and http_attempt < 3:
                wait = 10 * (2 ** (http_attempt - 1))
                log.warning(
                    f"Gemini HTTP {code} (intento {http_attempt}/3), reintento en {wait}s"
                )
                _sleep_capped(wait)
                continue
            raise RuntimeError(
                f"Gemini HTTP {code}: {redact_secrets(str(e))[:200]}"
            ) from e
        except Exception as e:
            if http_attempt < 3:
                wait = 10 * (2 ** (http_attempt - 1))
                log.warning(
                    f"Gemini error (intento {http_attempt}/3), reintento en {wait}s: {redact_secrets(str(e))[:100]}"
                )
                _sleep_capped(wait)
                continue
            raise RuntimeError(redact_secrets(str(e))) from e
    raise RuntimeError("Gemini no devolvió respuesta válida tras reintentos HTTP")


def _verdict_key(verdict: JudgeVerdict) -> tuple[bool, float, float]:
    return (
        verdict.approved,
        verdict.coverage if verdict.coverage is not None else -1.0,
        verdict.faithfulness if verdict.faithfulness is not None else -1.0,
    )


def _judge_with_retry(
    judge: DetailedJudge,
    source: str,
    candidate: str,
    index: int,
    regenerate: Callable[[], str],
    subject: str,
    stats: dict | None = None,
) -> str:
    """
    Jerarquía completa del juez (decisión de Miguel, 17 dic): juzga
    el candidato contra su fuente; si suspende, lo regenera una sola
    vez y se entrega el de mejor puntuación de los dos. El juez
    asesora, nunca bloquea: un veredicto de error llega como aprobado
    sin puntuaciones y no provoca regeneración. Con `stats`, cuenta
    juicios, reintentos y errores (un veredicto sin puntuaciones es
    un error de la API) para la línea estructurada del flujo.
    """
    verdict = judge(source, candidate, index)
    if stats is not None:
        stats["judgments"] += 1
        if verdict.faithfulness is None:
            stats["errors"] += 1
    if verdict.approved:
        return candidate
    log.warning(f"Juez: {subject} suspenso, se regenera (único reintento)")
    if stats is not None:
        stats["retries"] += 1
    regenerated = regenerate()
    second = judge(source, regenerated, index)
    if stats is not None:
        stats["judgments"] += 1
        if second.faithfulness is None:
            stats["errors"] += 1
    if _verdict_key(second) > _verdict_key(verdict):
        return regenerated
    log.warning(f"Juez: {subject} suspenso de nuevo; se entrega el de mejor puntuación")
    return candidate


def _verdict_beats(candidate: JudgeVerdict, current: JudgeVerdict) -> bool:
    """
    Orden de verdictBeats del core TS: un aprobado siempre gana a un
    suspenso; a igualdad de aprobación, manda la fidelidad y
    desempata la cobertura. El empate total no gana: se queda el
    primer resumen generado. (La etapa de salida usa _verdict_key,
    el orden con el que nació en la pieza 2C; la de formato espeja
    el verdictBeats de su etapa en TS.)
    """
    if candidate.approved != current.approved:
        return candidate.approved
    cand_f = candidate.faithfulness if candidate.faithfulness is not None else -1.0
    cur_f = current.faithfulness if current.faithfulness is not None else -1.0
    if cand_f != cur_f:
        return cand_f > cur_f
    cand_c = candidate.coverage if candidate.coverage is not None else -1.0
    cur_c = current.coverage if current.coverage is not None else -1.0
    return cand_c > cur_c


def _judge_formatted_output(
    format_judge: FormatJudge,
    source_of: Callable[[str], str],
    summary: str,
    regenerate: Callable[[], str],
    stats: dict,
) -> str:
    """
    Etapa final de formato (opción A, espejo de judgeFormattedOutput
    del core TS): aplica el juez de formato a la salida formateada
    de un resumen ya en banda — aprobado, se entrega; sin juicio
    (error de API), se entrega igualmente y se cuenta; suspenso, se
    regenera el RESUMEN una sola vez por el camino verificado y se
    entrega el resumen cuya salida formateada gane según
    _verdict_beats; si el reintento no puede juzgarse, el mejor
    disponible es el original juzgado y se anota. La fuente se
    calcula por candidato (source_of): en la vía jerárquica es
    externa y fija (los resúmenes de bloque); en la corta, el propio
    resumen canónico pre-formato de cada candidato. El formato en
    sí es determinista y no se regenera.
    """
    stats["judgments"] += 1
    first = format_judge(source_of(summary), format_for_delivery(summary))
    if first is None:
        stats["errors"] += 1
        log.warning(
            "Juez de formato: sin juicio (error de API); se entrega el resumen sin juzgar"
        )
        return summary
    if first.approved:
        return summary
    log.warning(
        f"Juez de formato: salida suspensa (fidelidad {first.faithfulness}, "
        f"cobertura {first.coverage}); se regenera el resumen (único reintento)"
    )
    stats["retries"] += 1
    regenerated = regenerate()
    stats["judgments"] += 1
    second = format_judge(source_of(regenerated), format_for_delivery(regenerated))
    if second is None:
        stats["errors"] += 1
        log.warning(
            "Juez de formato: el reintento no pudo juzgarse (error de API); "
            "se entrega el original, el mejor juzgado disponible"
        )
        return summary
    if _verdict_beats(second, first):
        log.warning(
            f"Juez de formato: se entrega el reintento "
            f"(fidelidad {second.faithfulness}, cobertura {second.coverage})"
        )
        return regenerated
    log.warning(
        f"Juez de formato: se entrega el original "
        f"(fidelidad {first.faithfulness}, cobertura {first.coverage})"
    )
    return summary


def summarize_transcript(
    transcript: str,
    video_url: str,
    api_key: str,
    output_language: str = "es",
    *,
    judge: DetailedJudge | None = None,
    format_judge: FormatJudge | None = None,
    min_interval_seconds: float = _DEFAULT_MIN_INTERVAL_SECONDS,
    concurrency: int = _DEFAULT_CONCURRENCY,
    sleep: Callable[[float], None] = time.sleep,
) -> str:
    """
    Punto de entrada del resumen (espejo de summarizeTranscript del
    core TS). Por debajo de HIERARCHICAL_MIN_WORDS palabras delega
    intacto en call_gemini (la vía única de siempre); por encima
    trocea la transcripción con el divisor determinista de blocks.py,
    resume cada bloque en paralelo con el prompt de bloque y alimenta
    la síntesis final con los puntos concatenados a través de
    call_gemini: el prompt v3 resume los resúmenes, con su
    verificador y su banda sin tocar.

    Con juez (jerarquía completa): los bloques se juzgan contra su
    fuente (suspenso → una regeneración, como en el core TS), el
    resumen de la vía corta se juzga contra la transcripción completa
    y la síntesis final contra los resúmenes de bloque, estos dos con
    una regeneración como máximo y entrega del de mejor puntuación.
    Y con juez de formato (opción A), una etapa final tras el juez de
    salida juzga la salida ya formateada contra su fuente — los
    resúmenes de bloque en la jerárquica, el canónico pre-formato de
    cada candidato en la corta — y un suspenso regenera el resumen
    una sola vez, entregando el mejor. Todo resumen que llega a un
    juez ya está en banda: call_gemini solo devuelve resúmenes
    verificados o lanza. Todo el proceso comparte el presupuesto
    global por vídeo.
    """
    if count_words(transcript) < HIERARCHICAL_MIN_WORDS:
        if judge is None and format_judge is None:
            return call_gemini(transcript, video_url, api_key, output_language)
        deadline = time.monotonic() + SUMMARY_TIME_BUDGET_SECONDS
        counter = _CallCounter()

        def generate() -> str:
            return call_gemini(
                transcript,
                video_url,
                api_key,
                output_language,
                deadline=deadline,
                counter=counter,
            )

        summary = generate()
        judge_log = ""
        if judge is not None:
            stats = {"judgments": 0, "retries": 0, "errors": 0}
            summary = _judge_with_retry(
                judge, transcript, summary, 0, generate, "resumen", stats
            )
            judge_log = (
                f" output_judgments={stats['judgments']}"
                f" output_judge_retries={stats['retries']}"
                f" output_judge_errors={stats['errors']}"
            )
        if format_judge is not None:
            stats = {"judgments": 0, "retries": 0, "errors": 0}
            summary = _judge_formatted_output(
                format_judge, lambda s: s, summary, generate, stats
            )
            judge_log += (
                f" format_judgments={stats['judgments']}"
                f" format_judge_retries={stats['retries']}"
                f" format_judge_errors={stats['errors']}"
            )
        log.info(f"single_summary{judge_log} total_generation_calls={counter.calls}")
        return summary
    return _summarize_hierarchical(
        transcript,
        video_url,
        api_key,
        output_language,
        judge=judge,
        format_judge=format_judge,
        min_interval_seconds=min_interval_seconds,
        concurrency=concurrency,
        sleep=sleep,
    )


def _summarize_hierarchical(
    transcript: str,
    video_url: str,
    api_key: str,
    output_language: str,
    *,
    judge: DetailedJudge | None,
    format_judge: FormatJudge | None,
    min_interval_seconds: float,
    concurrency: int,
    sleep: Callable[[float], None],
) -> str:
    deadline = time.monotonic() + SUMMARY_TIME_BUDGET_SECONDS
    blocks = split_into_blocks(transcript)
    models = MODELS_TO_TRY
    if not models:
        raise RuntimeError("Sin modelos Gemini configurados")
    counter = _CallCounter()
    pacer = Pacer(min_interval_seconds, sleep=sleep)
    counts = {"block_generations": 0, "judge_retries": 0}
    counts_lock = threading.Lock()

    def generate_block(block_index: int) -> str:
        pacer.wait(deadline)
        with counts_lock:
            counts["block_generations"] += 1
        prompt_text = build_block_prompt(
            blocks[block_index], block_index + 1, len(blocks)
        )
        last_err: Exception | None = None
        for model in models:
            try:
                raw = generate_text(
                    model,
                    prompt_text,
                    api_key,
                    BLOCK_MAX_OUTPUT_TOKENS,
                    sleep=sleep,
                    deadline=deadline,
                    counter=counter,
                )
                return clean_result(raw)
            except GeminiModelUnavailable:
                log.warning(
                    f"Modelo {model} no disponible para el bloque {block_index + 1}, probando siguiente"
                )
                last_err = GeminiModelUnavailable(model)
            except Exception as e:
                log.warning(
                    f"Bloque {block_index + 1} falló con {model} ({redact_secrets(str(e))}), probando siguiente modelo"
                )
                last_err = e
        raise RuntimeError(
            f"Todos los modelos Gemini fallaron en el bloque {block_index + 1}. "
            f"Último error: {redact_secrets(str(last_err))}"
        )

    def summarize_block(block_index: int) -> str:
        block = blocks[block_index]
        summary = generate_block(block_index)
        if judge is not None and not judge(block, summary, block_index).approved:
            with counts_lock:
                counts["judge_retries"] += 1
            log.warning(
                f"Juez: bloque {block_index + 1} suspenso, se regenera (único reintento)"
            )
            summary = generate_block(block_index)
            if not judge(block, summary, block_index).approved:
                log.warning(
                    f"Juez: bloque {block_index + 1} suspenso de nuevo; sigue a la síntesis igualmente"
                )
        return summary

    with ThreadPoolExecutor(max_workers=min(concurrency, len(blocks))) as pool:
        summaries = list(pool.map(summarize_block, range(len(blocks))))

    joined = "\n\n".join(summaries)
    calls_before_synthesis = counter.calls

    def synthesize() -> str:
        # Toda generación del resumen final (síntesis y
        # regeneraciones de los jueces) pasa por el mismo Pacer de
        # 15 RPM que los bloques: un solo presupuesto de generación
        # por vídeo, como fijó la pieza TS.
        pacer.wait(deadline)
        return call_gemini(
            joined,
            video_url,
            api_key,
            output_language,
            deadline=deadline,
            counter=counter,
        )

    result = synthesize()
    if judge is not None:

        def regenerate_synthesis() -> str:
            with counts_lock:
                counts["judge_retries"] += 1
            return synthesize()

        result = _judge_with_retry(
            judge, joined, result, len(blocks), regenerate_synthesis, "síntesis"
        )
    format_log = ""
    if format_judge is not None:
        format_stats = {"judgments": 0, "retries": 0, "errors": 0}
        result = _judge_formatted_output(
            format_judge, lambda _s: joined, result, synthesize, format_stats
        )
        format_log = (
            f" format_judgments={format_stats['judgments']}"
            f" format_judge_retries={format_stats['retries']}"
            f" format_judge_errors={format_stats['errors']}"
        )
    log.info(
        f"hierarchical_summary blocks={len(blocks)} "
        f"block_generations={counts['block_generations']} "
        f"judge_retries={counts['judge_retries']} "
        f"synthesis_calls={counter.calls - calls_before_synthesis}"
        f"{format_log} "
        f"total_generation_calls={counter.calls}"
    )
    return result

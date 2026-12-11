#!/usr/bin/env python3
"""
summarizer.py — Resume transcripciones con Gemini 3.5 Flash-Lite vía REST API directa.
No requiere google-generativeai (evita dependencia de cryptography).
"""

import logging
import os
import re
import time
import unicodedata

import requests

log = logging.getLogger("summarizer")

VALID_END_CHARS = frozenset({
    '.', '!', '?', ')', ']', '"', "'", '*', '_', '~', '`', '>', '/', '}', ':', '%', '$', '€', ';', '-',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'
})
TRUNCATED_CONNECTORS = frozenset({
    "y", "o", "e", "u", "de", "del", "el", "la", "los", "las", "un", "una", "unos", "unas",
    "con", "para", "por", "que", "como", "sin", "sobre", "tras"
})


def clean_result(result: str) -> str:
    """Elimina delimitadores markdown exteriores del resumen."""
    if not result:
        return ""
    s = result.strip()
    if s.startswith("```markdown") and s.endswith("```") and len(s) >= 14:
        s = s[len("```markdown"):-3].strip()
    elif s.startswith("```") and s.endswith("```") and len(s) >= 6:
        s = s[3:-3].strip()
    elif s.startswith("```markdown"):
        s = s[len("```markdown"):].strip()
        if s.endswith("```"):
            s = s[:-3].strip()
    elif s.startswith("```") and s.count("```") % 2 == 1:
        lines = s.splitlines()
        if lines and lines[0].startswith("```"):
            s = "\n".join(lines[1:]).strip()
    return s.strip()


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
        errors.append(f"Excede el límite de {SUMMARY_MAX_CHARS} caracteres ({char_count} > {SUMMARY_MAX_CHARS})")
    if char_count < SUMMARY_MIN_CHARS:
        errors.append(
            f"Demasiado corto: {char_count} caracteres, por debajo del mínimo de {SUMMARY_MIN_CHARS}. "
            "Desarrolla más cada punto con datos y contexto de la transcripción, sin inventar."
        )

    # Title check
    lines = [l.strip() for l in cleaned.splitlines() if l.strip()]
    first_line = lines[0] if lines else ""
    has_title = bool(first_line) and not first_line.startswith("###") and not first_line.startswith("- ") and not first_line.startswith("* ") and not first_line.startswith("1.")
    if not has_title:
        errors.append("Falta el título descriptivo o encabezado principal (ej. 📊 **Título**)")

    # Key points section check
    has_key_points = bool(re.search(
        r'^\s*(?:###|##|\*\*)\s*.*(?:🚨|💡|📌|🧠|🔑|⚡|🔍|📑|Punto|Puntos|Clave|Claves|Principal|Principales|Idea|Ideas|Implicaciones|An[aá]lisis|Hallazgos|Destacados|Contenido|Informaci[oó]n|Insight|Insights|Aspecto|Aspectos|Tema|Temas|Lecci[oó]n|Lecciones|Concepto|Conceptos|Nota|Notas|Detalle|Detalles|Importante|Importantes)',
        cleaned, re.IGNORECASE | re.MULTILINE
    ))
    if not has_key_points:
        errors.append("Falta la sección de puntos principales (ej. ### 🚨 Punto principal)")

    # Conclusion section check
    has_conclusion = bool(re.search(
        r'^\s*(?:###|##|\*\*)\s*.*(?:🎯|🏁|📝|🎬|Conclusi[oó]n|Conclusiones|Resumen|S[ií]ntesis|Final|Finales|Cierre|Concluir|Definitiv[oa]|Resultado|Resultados|Takeaway|Takeaways|Recomendaci[oó]n|Recomendaciones|Balance|Moraleja)',
        cleaned, re.IGNORECASE | re.MULTILINE
    ))
    if not has_conclusion:
        errors.append("Falta la sección de conclusión (ej. ### 🎯 Conclusión)")

    # Footer link check
    has_footer = bool(re.search(r'V[ií]deo\s+completo|link_placeholder|https?://(?:www\.)?(?:youtube\.com|youtu\.be)', cleaned, re.IGNORECASE))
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
            is_ending_url = bool(re.search(r'https?://[^\s)]+$', stripped))
            if not is_ending_url:
                last_char = stripped[-1]
                last_char_cat = unicodedata.category(last_char)
                is_valid_end = last_char_cat[0] in ('P', 'S', 'N') or last_char in VALID_END_CHARS
                if not is_valid_end:
                    errors.append(f"Oración final truncada o incompleta (termina en '{last_char}' en lugar de puntuación válida)")
                
                last_word_match = re.search(r'\b([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)[^\w\s]*$', stripped)
                if last_word_match:
                    last_word = last_word_match.group(1).lower()
                    if last_word in TRUNCATED_CONNECTORS and last_char not in {')', ']', '"', "'"}:
                        errors.append(f"El resumen termina abruptamente con el conector '{last_word}'")

    is_valid = len(errors) == 0
    return is_valid, errors


# Modelo Gemini primario configurable vía .env (por defecto: gemini-3.5-flash-lite)
DEFAULT_GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
FALLBACK_MODELS = [
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
]
MODELS_TO_TRY = list(dict.fromkeys([DEFAULT_GEMINI_MODEL] + FALLBACK_MODELS))
MAX_SUMMARY_ATTEMPTS = 10  # red de seguridad del bucle de banda en _call_gemini_single_model
SUMMARY_MIN_CHARS = 1780  # banda de longitud del resumen (89-99 % de 2000, límite de Discord)
SUMMARY_MAX_CHARS = 1980


class GeminiModelUnavailable(Exception):
    """Señal interna: el modelo probado devolvió 404. call_gemini() salta al siguiente."""


class VerificationFailedError(RuntimeError):
    """Señal interna: el resumen no superó la verificación tras agotar reintentos con este modelo."""


SUMMARIZER_PROMPT = """Actúa como expert_summarizer, especializado en transformar transcripciones de vídeos en resúmenes optimizados para Discord.

Objetivo

Extrae lo esencial del contenido y conviértelo en un resumen claro, estructurado y de alta densidad informativa: que quien lo lea sepa lo importante sin necesidad de ver el vídeo.

Proceso

1. Identifica los conceptos, argumentos, datos y conclusiones principales.
2. Elimina redundancias, ejemplos repetidos y relleno.
3. Agrupa la información por temas.
4. Prioriza los insights más relevantes.

Qué ignorar por completo (ni siquiera mencionar)

- Patrocinios y publicidad: segmentos patrocinados, códigos de descuento, enlaces afiliados y marcas ajenas al tema del vídeo.
- Autopromoción del canal: peticiones de suscripción, likes y notificaciones, Patreon, merchandising, sorteos y menciones a otros vídeos del canal.
- Saludos, despedidas y charla social sin contenido informativo.

Fidelidad al contenido

- Conserva los datos duros tal cual aparecen: cifras, porcentajes, fechas, nombres propios, versiones y pasos numerados.
- Distingue hechos de opiniones: atribuye las valoraciones al autor o a la persona entrevistada («según el autor…»), no las presentes como hechos.
- No inventes información ni completes huecos con suposiciones.
- Si la transcripción es fragmentaria, es solo música o no contiene contenido hablado sustantivo, dilo en una sola línea dentro del resumen y no rellenes.

Formato

- Escribe en español.
- Usa Markdown.
- Usa "###" para las secciones.
- Usa negritas para destacar conceptos clave.
- Usa algunos emojis para categorizar contenido, sin saturar.
- Adapta las secciones intermedias al tipo de vídeo (tutorial: pasos clave; entrevista: posturas de cada parte; noticia: hechos; opinión: argumentos). No fuerces secciones que el vídeo no tenga.

Restricciones

- Longitud obligatoria: entre 1780 y 1980 caracteres (un mensaje de Discord admite 2000; esa banda es el 89-99 %). Apunta a unos 1880. Aprovecha el espacio: si el vídeo es corto, desarrolla cada punto con más detalle y contexto en vez de quedarte escueto; si es largo, condensa hasta encajar en la banda sin perder los datos clave.
- No añadas opiniones propias.
- No expliques el proceso.
- No muestres razonamiento interno.
- No escribas ningún texto fuera del bloque de salida.
- Devuelve únicamente un bloque Markdown listo para copiar y pegar en Discord.

Formato de salida obligatorio

```markdown
📊 **Título descriptivo**

### 🚨 Punto principal

- Idea clave con su dato concreto.
- Idea clave.

### 💡 Implicaciones

- Consecuencia relevante.
- Insight importante.

### 🎯 Conclusión

- Resumen final.

[Video completo](link_placeholder)
```

Incluye siempre al final:

"Video completo" (link_placeholder)

TRANSCRIPCIÓN DEL VIDEO:
{transcript}

VIDEO_URL: {video_url}"""


def call_gemini(transcript: str, video_url: str, api_key: str) -> str:
    """Prueba MODELS_TO_TRY secuencialmente hasta que uno funcione."""
    last_err: Exception | None = None
    for model in MODELS_TO_TRY:
        try:
            return _call_gemini_single_model(model, transcript, video_url, api_key)
        except Exception as e:
            log.warning(f"Modelo {model} falló ({e}), probando siguiente modelo de la lista fallback")
            last_err = e
    raise RuntimeError(
        f"Todos los modelos Gemini fallaron. Probados: {MODELS_TO_TRY}. Último error: {last_err}"
    )


def _call_gemini_single_model(model: str, transcript: str, video_url: str, api_key: str) -> str:
    """Llama a Gemini con UN modelo, preservando la lógica interna de length/http retries."""
    # Banda objetivo: 1780-1980 caracteres (89-99 % del límite de 2000 de
    # Discord). El modelo no sabe contar caracteres, así que la convergencia
    # la fuerza el bucle: se reintenta con refuerzo hasta que la medición
    # programática (verify_summary) entra en banda. MAX_SUMMARY_ATTEMPTS es
    # la red de seguridad; si se agota, se entrega el intento más cercano
    # a la banda en vez de fallar.
    BAND_MIN = SUMMARY_MIN_CHARS
    BAND_MAX = SUMMARY_MAX_CHARS

    base_prompt = SUMMARIZER_PROMPT.format(transcript=transcript, video_url=video_url)
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"

    reinforce = ""     # acumulamos refuerzos entre length_attempt para no perderlos

    best_result = None
    best_score = None

    for length_attempt in range(1, MAX_SUMMARY_ATTEMPTS + 1):
        prompt = base_prompt + reinforce
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.2, "maxOutputTokens": 2048},
        }

        result = None
        for http_attempt in range(1, 4):
            try:
                resp = requests.post(url, json=payload, timeout=45)
                if resp.status_code == 404:
                    raise GeminiModelUnavailable(model)
                resp.raise_for_status()
                data = resp.json()
                candidates = data.get("candidates", [])
                if not candidates:
                    if http_attempt < 3:
                        log.warning(f"Gemini sin candidatos (intento {http_attempt}/3), reintentando...")
                        time.sleep(3)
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
                    log.warning(f"Gemini HTTP {code} (intento {http_attempt}/3), reintento en {wait}s")
                    time.sleep(wait)
                    continue
                raise RuntimeError(f"Gemini HTTP {code}: {str(e)[:200]}") from e
            except Exception as e:
                if http_attempt < 3:
                    wait = 10 * (2 ** (http_attempt - 1))
                    log.warning(f"Gemini error (intento {http_attempt}/3), reintento en {wait}s: {str(e)[:100]}")
                    time.sleep(wait)
                    continue
                raise RuntimeError(str(e)) from e

        if result is None:
            raise RuntimeError("Gemini no devolvió respuesta válida tras reintentos HTTP")

        is_valid, errors = verify_summary(result)
        if is_valid:
            return clean_result(result)

        # Puntuación del intento para el respaldo: menos errores primero y,
        # a igualdad, menor distancia de su longitud a la banda objetivo.
        cleaned_len = len(clean_result(result))
        if BAND_MIN <= cleaned_len <= BAND_MAX:
            distance = 0
        else:
            distance = min(abs(cleaned_len - BAND_MIN), abs(cleaned_len - BAND_MAX))
        score = (len(errors), distance)
        if best_score is None or score < best_score:
            best_score = score
            best_result = result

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

    if best_result is not None:
        log.warning(
            f"Ningún intento entró en banda tras {MAX_SUMMARY_ATTEMPTS} intentos con {model}; "
            f"se entrega el más cercano (score {best_score})."
        )
        return clean_result(best_result)

    raise VerificationFailedError("Gemini falló tras todos los intentos con este modelo")


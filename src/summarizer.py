#!/usr/bin/env python3
"""
summarizer.py — Resume transcripciones con Gemini 3.5 Flash-Lite vía REST API directa.
No requiere google-generativeai (evita dependencia de cryptography).
"""

import os
import re
import time
import logging
import unicodedata

log = logging.getLogger("summarizer")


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
    Evalúa la longitud (<= 1900 caracteres) y la integridad estructural:
    - Longitud: len(cleaned) <= 1900 caracteres.
    - Título descriptivo (📊 o **título** o encabezado)
    - Puntos principales (### o 🚨 o 💡 o Punto)
    - Conclusión (### 🎯 o Conclusión)
    - Enlace final 'Video completo'
    - Sin bloques de código sin cerrar
    - Sin oraciones truncadas al final
    """
    errors = []
    cleaned = clean_result(summary)

    # 1. Length Gate (Strictly <= 1900 chars)
    MAX_CHARS = 1900
    char_count = len(cleaned)
    if char_count > MAX_CHARS:
        errors.append(f"Excede el límite de {MAX_CHARS} caracteres ({char_count} > {MAX_CHARS})")

    # 2. Completeness Gate
    # 2a. Title check (requires first non-empty line to be a title line, not starting with ### section headers or list bullets)
    lines = [l.strip() for l in cleaned.splitlines() if l.strip()]
    first_line = lines[0] if lines else ""
    has_title = bool(first_line) and not first_line.startswith("###") and not first_line.startswith("- ") and not first_line.startswith("* ") and not first_line.startswith("1.")
    if not has_title:
        errors.append("Falta el título descriptivo o encabezado principal (ej. 📊 **Título**)")

    # 2b. Key points section check (requires key points header line)
    has_key_points = bool(re.search(
        r'^\s*(?:###|##|\*\*)\s*.*(?:🚨|💡|📌|🧠|🔑|⚡|🔍|📑|Punto|Puntos|Clave|Claves|Principal|Principales|Idea|Ideas|Implicaciones|An[aá]lisis|Hallazgos|Destacados|Contenido|Informaci[oó]n|Insight|Insights|Aspecto|Aspectos|Tema|Temas|Lecci[oó]n|Lecciones|Concepto|Conceptos|Nota|Notas|Detalle|Detalles|Importante|Importantes)',
        cleaned, re.IGNORECASE | re.MULTILINE
    ))
    if not has_key_points:
        errors.append("Falta la sección de puntos principales (ej. ### 🚨 Punto principal)")

    # 2c. Conclusion section check (requires conclusion header line)
    has_conclusion = bool(re.search(
        r'^\s*(?:###|##|\*\*)\s*.*(?:🎯|🏁|📝|🎬|Conclusi[oó]n|Conclusiones|Resumen|S[ií]ntesis|Final|Finales|Cierre|Concluir|Definitiv[oa]|Resultado|Resultados|Takeaway|Takeaways|Recomendaci[oó]n|Recomendaciones|Balance|Moraleja)',
        cleaned, re.IGNORECASE | re.MULTILINE
    ))
    if not has_conclusion:
        errors.append("Falta la sección de conclusión (ej. ### 🎯 Conclusión)")

    # 2d. Footer link check
    has_footer = bool(re.search(r'V[ií]deo\s+completo|link_placeholder|https?://(?:www\.)?(?:youtube\.com|youtu\.be)', cleaned, re.IGNORECASE))
    if not has_footer:
        errors.append("Falta el enlace final de 'Video completo'")

    # 2e. Codeblock closure check
    if cleaned.count("```") % 2 != 0:
        errors.append("Bloque de código sin cerrar (número impar de ```)")

    # 2f. Truncated sentence check
    stripped = cleaned.strip()
    if stripped:
        if stripped.endswith("...") or stripped.endswith("…"):
            errors.append("El resumen finaliza con puntos suspensivos (truncado)")
        else:
            is_ending_url = bool(re.search(r'https?://[^\s)]+$', stripped))
            if not is_ending_url:
                VALID_END_CHARS = {'.', '!', '?', ')', ']', '"', "'", '*', '_', '~', '`', '>', '/', '}', ':', '%', '$', '€', ';', '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'}
                last_char = stripped[-1]
                last_char_cat = unicodedata.category(last_char)
                is_valid_end = last_char_cat[0] in ('P', 'S', 'N') or last_char in VALID_END_CHARS
                if not is_valid_end:
                    errors.append(f"Oración final truncada o incompleta (termina en '{last_char}' en lugar de puntuación válida)")
                
                last_word_match = re.search(r'\b([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)[^\w\s]*$', stripped)
                if last_word_match:
                    last_word = last_word_match.group(1).lower()
                    TRUNCATED_CONNECTORS = {"y", "o", "e", "u", "de", "del", "el", "la", "los", "las", "un", "una", "unos", "unas", "con", "para", "por", "que", "como", "sin", "sobre", "tras"}
                    if last_word in TRUNCATED_CONNECTORS and last_char not in {')', ']', '"', "'"}:
                        errors.append(f"El resumen termina abruptamente con el conector '{last_word}'")

    is_valid = len(errors) == 0
    return is_valid, errors


# Modelo Gemini primario configurable vía .env. Si Google lo retira,
# el bot cae automáticamente al siguiente modelo de la lista de fallback.
DEFAULT_GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
FALLBACK_MODELS = [
    "gemini-flash-lite-latest",    # alias siempre actualizado a flash-lite
    "gemini-3.5-flash",            # alternativo estable
    "gemini-3.1-flash-lite",       # fallback adicional
]
# dedupe preservando orden: el configurado (o default) siempre va primero.
MODELS_TO_TRY = list(dict.fromkeys([DEFAULT_GEMINI_MODEL] + FALLBACK_MODELS))


class GeminiModelUnavailable(Exception):
    """Señal interna: el modelo probado devolvió 404. call_gemini() salta al siguiente."""


class VerificationFailedError(RuntimeError):
    """Señal interna: el resumen no superó la verificación tras agotar reintentos con este modelo."""


SUMMARIZER_PROMPT = """Actúa como expert_summarizer, especializado en transformar transcripciones o vídeos en resúmenes optimizados para Discord.

Objetivo

Extrae las ideas más importantes del contenido y conviértelas en un resumen claro, estructurado y de alta densidad informativa.

Proceso

1. Identifica los conceptos, argumentos y conclusiones principales.
2. Elimina redundancias, ejemplos repetidos y relleno.
3. Agrupa la información por temas.
4. Prioriza los insights más relevantes.

Formato

- Escribe en español.
- Usa Markdown.
- Usa "###" para las secciones.
- Usa negritas para destacar conceptos clave.
- Usa algunos emojis para categorizar contenido, sin saturar.
- Prioriza claridad, síntesis y utilidad.

Restricciones

- Mantén el resultado por debajo de 1900 caracteres.
- No inventes información.
- No añadas opiniones.
- No expliques el proceso.
- No muestres razonamiento interno.
- No escribas ningún texto fuera del bloque de salida.
- Devuelve únicamente un bloque Markdown listo para copiar y pegar en Discord.

Formato de salida obligatorio

```markdown
📊 **Título descriptivo**

### 🚨 Punto principal

- Idea clave.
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
            continue
    raise RuntimeError(
        f"Todos los modelos Gemini fallaron. Probados: {MODELS_TO_TRY}. Último error: {last_err}"
    )


def _call_gemini_single_model(model: str, transcript: str, video_url: str, api_key: str) -> str:
    """Llama a Gemini con UN modelo, preservando la lógica interna de length/http retries."""
    MAX_CHARS = 1900
    MAX_LENGTH_RETRIES = 3

    base_prompt = SUMMARIZER_PROMPT.format(transcript=transcript, video_url=video_url)
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"

    reinforce = ""     # acumulamos refuerzos entre length_attempt para no perderlos

    for length_attempt in range(1, MAX_LENGTH_RETRIES + 1):
        prompt = base_prompt + reinforce
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.3, "maxOutputTokens": 2048},
        }

        result = None
        for http_attempt in range(1, 4):
            try:
                import requests
                resp = requests.post(url, json=payload, timeout=120)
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

        if length_attempt >= MAX_LENGTH_RETRIES:
            log.error(
                f"Resumen falló la verificación tras {MAX_LENGTH_RETRIES} intentos con {model}: {errors}"
            )
            raise VerificationFailedError(
                f"Resumen no superó la verificación tras {MAX_LENGTH_RETRIES} intentos. Errores: {'; '.join(errors)}"
            )

        log.warning(
            f"Summary verification failed (attempt {length_attempt}/{MAX_LENGTH_RETRIES}): {errors}"
        )
        feedback_details = "\n".join(f"- {e}" for e in errors)
        reinforce += (
            f"\n\n⚠️ IMPORTANTE (Reintento {length_attempt}/{MAX_LENGTH_RETRIES}): "
            f"El resumen anterior falló la verificación por los siguientes motivos:\n"
            f"{feedback_details}\n"
            f"Por favor, genera un nuevo resumen corrigiendo todos los errores. "
            f"Asegúrate de no superar {MAX_CHARS} caracteres, incluir todas las secciones "
            f"requeridas (título 📊, puntos principales ###, conclusión ### 🎯, enlace '[Video completo]'), "
            f"cerrar todos los bloques de código y no dejar oraciones sin terminar."
        )

    raise VerificationFailedError("Gemini falló tras todos los intentos con este modelo")


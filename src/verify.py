#!/usr/bin/env python3
"""
verify.py — Verificación de resúmenes: la banda dura 1780-1980 y la
integridad estructural (título, puntos principales, conclusión,
enlace final, bloques de código cerrados, sin oraciones truncadas).
Espejo de app/core/verify.ts; sus casos viven en las fixtures de
conformidad compartidas (app/core/fixtures/verify_fixtures.json).
"""

import re
import unicodedata

SUMMARY_MIN_CHARS = (
    1780  # banda de longitud del resumen (89-99 % de 2000, límite de Discord)
)
SUMMARY_MAX_CHARS = 1980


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

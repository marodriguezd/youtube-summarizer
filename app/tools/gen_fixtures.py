#!/usr/bin/env python3
"""
gen_fixtures.py — Genera las fixtures de conformidad del core TS desde la
implementación Python (la fuente de verdad).

Salidas:
  app/core/fixtures/verify_fixtures.json — casos con input y la salida
    esperada de verify_summary (ok + errores exactos) y clean_result
    (texto exacto y longitud), calculadas ejecutando el Python real.
  app/core/fixtures/prompt_fixture.json — SUMMARIZER_PROMPT verbatim y un
    ejemplo de .format(...) para comprobar que el constructor TS produce
    exactamente la misma cadena.

Los casos sintéticos reproducen los de tests/test_harness.py
(TestVerificationHarnessGates), reutilizando sus helpers _pad_to_band y
_create_valid_summary para que las entradas sean idénticas. Los casos
"real_*" son salidas reales de Gemini versionadas en app/tools/corpus/
(results.json de la comparativa v1/v2 y results_v3.json de la v3;
procedencia en app/tools/corpus/README.md). El corpus vive en el repo:
las fixtures se regeneran desde un clon limpio, sin dependencias
externas (auditoría I-T5).

Uso: python3 app/tools/gen_fixtures.py   (o `npm run gen-fixtures` en app/)
No editar los JSON a mano: regenerar.
"""

import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
FIXTURES_DIR = REPO_ROOT / "app" / "core" / "fixtures"
CORPUS_DIR = Path(__file__).resolve().parent / "corpus"

sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "tests"))

from src.summarizer import SUMMARIZER_PROMPT, clean_result, language_name, verify_summary
from test_harness import _create_valid_summary, _pad_to_band


def synthetic_cases():
    """(nombre, input) — espejo de TestVerificationHarnessGates."""
    long_body = " - Esta es una sección exageradamente larga para superar el límite. " * 35
    oversized = (
        "📊 **Título descriptivo largo**\n\n"
        "### 🚨 Punto principal\n" + long_body + "\n\n"
        "### 🎯 Conclusión\n- Final.\n\n"
        "[Video completo](https://youtu.be/test)"
    )
    inner_codeblocks_raw = (
        "```markdown\n📊 **Título**\n\n### 🚨 Punto\n```python\nprint('hello')\n```\n\n"
        "### 🎯 Conclusión\n- B.\n\n[Video completo](url)\n```"
    )
    unclosed_outer = (
        "```markdown\n"
        "📊 **Título descriptivo**\n\n"
        "### 🚨 Punto principal\n"
        "- Idea 1.\n\n"
        "### 🎯 Conclusión\n"
        "- Final.\n\n"
        "[Video completo](https://youtu.be/123)"
    )
    return [
        ("valid_in_band", _create_valid_summary()),
        ("oversized", oversized),
        ("missing_title",
         "### 🚨 Punto principal\n- Idea 1.\n\n"
         "### 🎯 Conclusión\n- Final.\n\n"
         "[Video completo](https://youtu.be/test)"),
        ("missing_key_points",
         "📊 **Título del video**\n\n"
         "### 🎯 Conclusión\n- Final.\n\n"
         "[Video completo](https://youtu.be/test)"),
        ("missing_conclusion",
         "📊 **Título del video**\n\n"
         "### 🚨 Punto principal\n- Idea 1.\n\n"
         "[Video completo](https://youtu.be/test)"),
        ("missing_footer_link",
         "📊 **Título del video**\n\n"
         "### 🚨 Punto principal\n- Idea 1.\n\n"
         "### 🎯 Conclusión\n- Final."),
        ("unclosed_codeblock",
         "📊 **Título del video**\n\n"
         "### 🚨 Punto principal\n- Code:\n```python\nx = 1\n\n"
         "### 🎯 Conclusión\n- Final.\n\n"
         "[Video completo](https://youtu.be/test)"),
        ("truncated_sentence_connector",
         "📊 **Título del video**\n\n"
         "### 🚨 Punto principal\n- Idea 1.\n\n"
         "### 🎯 Conclusión\n- Final que termina con el conector de"),
        ("clean_strips_outer_markdown",
         "```markdown\n📊 **Título**\n\n### 🚨 Punto\n- A.\n\n### 🎯 Conclusión\n- B.\n\n[Video completo](url)\n```"),
        ("inner_codeblocks_raw", inner_codeblocks_raw),
        ("inner_codeblocks_padded_valid", _pad_to_band(inner_codeblocks_raw)),
        ("no_title_bold_later",
         "### 🚨 Punto principal\n"
         "**Idea 1**: algo aquí\n\n"
         "### 🎯 Conclusión\n"
         "- Resumen final.\n\n"
         "[Video completo](https://youtu.be/123)"),
        ("emoji_title_only_sections_missing",
         "📊 🎯 **Video de Objetivos 🚨**\n\n"
         "[Video completo](https://youtu.be/123)"),
        ("raw_url_ending_padded", _pad_to_band(
            "📊 **Título descriptivo del video**\n\n"
            "### 🚨 Punto principal\n"
            "- Primera idea clave.\n\n"
            "### 🎯 Conclusión\n"
            "- Resumen final.\n\n"
            "Video completo: https://youtu.be/dQw4w9WgXcQ")),
        ("spanish_accents_alt_headers_padded", _pad_to_band(
            "📊 **Título descriptivo del vídeo**\n\n"
            "### Analisis\n"
            "- Primera idea clave.\n\n"
            "### Síntesis\n"
            "- Resumen final.\n\n"
            "[Vídeo completo](https://youtu.be/dQw4w9WgXcQ)")),
        ("percentages_numbers_ending_padded", _pad_to_band(
            "📊 **Título descriptivo**\n\n"
            "### 🚨 Punto principal\n"
            "- Crecimiento anual del 50%\n\n"
            "### 🎯 Conclusión\n"
            "- Versión 2.0\n\n"
            "[Video completo](https://youtu.be/123)")),
        ("unclosed_outer_codeblock_padded", _pad_to_band(unclosed_outer)),
        ("alt_title_emoji_padded", _pad_to_band(
            "🎬 **Título del video**\n\n"
            "### 🚨 Punto principal\n"
            "- Idea 1.\n\n"
            "### 🎯 Conclusión\n"
            "- Final.\n\n"
            "[Video completo](https://youtu.be/123)")),
        ("alt_title_h2_padded", _pad_to_band(
            "## Guía Completa de Python\n\n"
            "### 🚨 Punto principal\n"
            "- Idea 1.\n\n"
            "### 🎯 Conclusión\n"
            "- Final.\n\n"
            "[Video completo](https://youtu.be/123)")),
        ("unicode_emoji_ending_padded", _pad_to_band(
            "📊 **Título descriptivo**\n\n"
            "### 🚨 Punto principal\n"
            "- Idea 1.\n\n"
            "### 🎯 Conclusión\n"
            "- Resumen final.\n\n"
            "[Video completo](https://youtu.be/123) 🍿")),
        ("insights_definitiva_headers_padded", _pad_to_band(
            "📊 **Título descriptivo**\n\n"
            "### 🧠 Insights\n"
            "- Idea 1.\n\n"
            "### 📝 En definitiva\n"
            "- Resumen final.\n\n"
            "[Video completo](https://youtu.be/123)")),
        ("empty_string", ""),
        ("whitespace_only", "   \n\n  \t "),
    ]


def real_cases():
    """Salidas reales de Gemini guardadas durante las comparativas A/B."""
    cases = []
    results = json.loads((CORPUS_DIR / "results.json").read_text(encoding="utf-8"))
    for video_id, versions in results.items():
        for version in ("v1", "v2"):
            cases.append((f"real_{video_id}_{version}", versions[version]["output"]))
    results_v3 = json.loads((CORPUS_DIR / "results_v3.json").read_text(encoding="utf-8"))
    for tag, entry in results_v3.items():
        cases.append((f"real_v3_{tag}", entry["output"]))
    return cases


def main():
    if not (CORPUS_DIR / "results.json").exists() or not (CORPUS_DIR / "results_v3.json").exists():
        raise SystemExit(
            f"Faltan las salidas reales en {CORPUS_DIR} (results.json / results_v3.json); "
            "sin ellas el corpus quedaría incompleto. Abortando."
        )

    cases = []
    for source, group in (("test_harness", synthetic_cases()), ("real_gemini_output", real_cases())):
        for name, text in group:
            ok, errors = verify_summary(text)
            cleaned = clean_result(text)
            cases.append({
                "name": name,
                "source": source,
                "input": text,
                "expected": {
                    "ok": ok,
                    "errors": errors,
                    "cleaned": cleaned,
                    "cleaned_length": len(cleaned),
                },
            })

    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    verify_doc = {
        "source": "Generated by app/tools/gen_fixtures.py from src/summarizer.py — do not edit by hand.",
        "cases": cases,
    }
    (FIXTURES_DIR / "verify_fixtures.json").write_text(
        json.dumps(verify_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    # La transcripción de ejemplo contiene placeholders literales a propósito:
    # str.format hace una sola pasada y el constructor TS debe hacer lo mismo.
    sample_args = {
        "transcript": "Texto de prueba con {video_url} y {output_language} literales dentro.",
        "video_url": "https://youtu.be/abc123XYZ09",
        "output_language_code": "en",
    }
    prompt_doc = {
        "source": "Generated by app/tools/gen_fixtures.py from src/summarizer.py — do not edit by hand.",
        "template": SUMMARIZER_PROMPT,
        "sample_args": sample_args,
        "expected_output": SUMMARIZER_PROMPT.format(
            transcript=sample_args["transcript"],
            video_url=sample_args["video_url"],
            output_language=language_name(sample_args["output_language_code"]),
        ),
    }
    (FIXTURES_DIR / "prompt_fixture.json").write_text(
        json.dumps(prompt_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"OK: {len(cases)} casos en verify_fixtures.json + prompt_fixture.json")


if __name__ == "__main__":
    main()

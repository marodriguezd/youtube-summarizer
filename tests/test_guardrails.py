#!/usr/bin/env python3
"""
tests/test_guardrails.py — Guardarraíles del proyecto: invariantes que, si se
rompen, es que algo cambió sin querer en un contrato del repo. Los hace
cumplir el guantelete (tool/gauntlet.sh) en local y en CI.

- El prompt canónico SUMMARIZER_PROMPT v3 debe ser byte-idéntico entre
  Python (src/prompt.py) y TypeScript (app/core/prompt.ts).
- La banda de longitud del resumen (1780-1980) debe coincidir en ambos
  lados, y el troceado de Discord (chunk_message) debe usar el mismo tope.
- La CI debe correr el guantelete, no una suite paralela.
"""

import inspect
import re
import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.bot import chunk_message
from src.prompt import SUMMARIZER_PROMPT
from src.verify import SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS

PROMPT_BYTE_LENGTH = 2841


def _ts_prompt_from_source() -> str:
    """Extrae el valor de SUMMARIZER_PROMPT del fuente TS, sin importar nada.

    En el fuente los backticks del literal van escapados (\\`); el valor real
    los lleva sin escapar, como en Python.
    """
    src = (PROJECT_ROOT / "app" / "core" / "prompt.ts").read_text(encoding="utf-8")
    marker = "export const SUMMARIZER_PROMPT = `"
    start = src.index(marker) + len(marker)
    end = src.index("`;", start)
    return src[start:end].replace("\\`", "`")


def _ts_band_from_source() -> tuple[int, int]:
    src = (PROJECT_ROOT / "app" / "core" / "verify.ts").read_text(encoding="utf-8")
    lo = int(re.search(r"SUMMARY_MIN_CHARS = (\d+)", src).group(1))
    hi = int(re.search(r"SUMMARY_MAX_CHARS = (\d+)", src).group(1))
    return lo, hi


class TestPromptParityGuardrail(unittest.TestCase):
    """El prompt v3 es el mismo texto, byte a byte, en Python y en TS."""

    def test_prompt_byte_identical_to_typescript_source(self):
        self.assertEqual(SUMMARIZER_PROMPT, _ts_prompt_from_source())

    def test_prompt_byte_length(self):
        self.assertEqual(len(SUMMARIZER_PROMPT.encode("utf-8")), PROMPT_BYTE_LENGTH)
        self.assertEqual(
            len(_ts_prompt_from_source().encode("utf-8")), PROMPT_BYTE_LENGTH
        )


class TestSummaryBandGuardrail(unittest.TestCase):
    """La banda 1780-1980 es la misma en Python, en TS y en el troceado."""

    def test_band_constants(self):
        self.assertEqual((SUMMARY_MIN_CHARS, SUMMARY_MAX_CHARS), (1780, 1980))

    def test_band_matches_typescript(self):
        self.assertEqual(_ts_band_from_source(), (SUMMARY_MIN_CHARS, SUMMARY_MAX_CHARS))

    def test_chunk_default_matches_band_max(self):
        default = inspect.signature(chunk_message).parameters["max_len"].default
        self.assertEqual(default, SUMMARY_MAX_CHARS)


class TestCiRunsGauntletGuardrail(unittest.TestCase):
    """La CI no tiene su propia suite paralela: corre el guantelete."""

    def test_ci_runs_gauntlet(self):
        ci = (PROJECT_ROOT / ".github" / "workflows" / "ci.yml").read_text(
            encoding="utf-8"
        )
        self.assertIn("tool/gauntlet.sh", ci)


if __name__ == "__main__":
    unittest.main()

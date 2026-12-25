#!/usr/bin/env python3
"""
tests/test_conformance_fixtures.py — La implementación Python debe pasar
las MISMAS fixtures de conformidad que el core TypeScript
(app/core/fixtures/*.json, generadas por app/tools/gen_fixtures.ts
ejecutando el propio core TS). Si un caso falla aquí, o el Python divergió
del core TS, o el generador tiene un problema: regenerar con
`npm --prefix app run gen-fixtures` y revisar el diff.
"""

import json
import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.prompt import (
    BLOCK_PROMPT,
    SUMMARIZER_PROMPT,
    build_block_prompt,
    language_name,
)
from src.verify import clean_result, verify_summary

FIXTURES_DIR = PROJECT_ROOT / "app" / "core" / "fixtures"


def _load(name):
    return json.loads((FIXTURES_DIR / name).read_text(encoding="utf-8"))


class TestVerifyConformanceFixtures(unittest.TestCase):
    """Python contra verify_fixtures.json (la misma que corre vitest)."""

    def test_all_cases(self):
        doc = _load("verify_fixtures.json")
        self.assertGreaterEqual(len(doc["cases"]), 30)
        for case in doc["cases"]:
            with self.subTest(case=case["name"]):
                ok, errors = verify_summary(case["input"])
                self.assertEqual(ok, case["expected"]["ok"])
                self.assertEqual(errors, case["expected"]["errors"])
                cleaned = clean_result(case["input"])
                self.assertEqual(cleaned, case["expected"]["cleaned"])
                self.assertEqual(len(cleaned), case["expected"]["cleaned_length"])


class TestPromptConformanceFixture(unittest.TestCase):
    """Python contra prompt_fixture.json (plantilla + format de ejemplo)."""

    def test_template_and_format(self):
        doc = _load("prompt_fixture.json")
        self.assertEqual(SUMMARIZER_PROMPT, doc["template"])
        args = doc["sample_args"]
        out = SUMMARIZER_PROMPT.format(
            transcript=args["transcript"],
            video_url=args["video_url"],
            output_language=language_name(args["output_language_code"]),
        )
        self.assertEqual(out, doc["expected_output"])

    def test_block_template_and_format(self):
        """La clave «block» (P2C.0): el prompt de bloque, byte-idéntico."""
        doc = _load("prompt_fixture.json")
        block = doc["block"]
        self.assertEqual(BLOCK_PROMPT, block["template"])
        args = block["sample_args"]
        out = build_block_prompt(
            args["block"], args["block_index"], args["block_count"]
        )
        self.assertEqual(out, block["expected_output"])


if __name__ == "__main__":
    unittest.main()

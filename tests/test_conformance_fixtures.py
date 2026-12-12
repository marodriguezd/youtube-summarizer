#!/usr/bin/env python3
"""
tests/test_conformance_fixtures.py — La implementación Python debe pasar
las MISMAS fixtures de conformidad que el core TypeScript
(app/core/fixtures/*.json, generadas desde este Python con
app/tools/gen_fixtures.py). Si un caso falla aquí, o el Python cambió sin
regenerar las fixtures, o el generador tiene un problema: regenerar con
`python3 app/tools/gen_fixtures.py` y revisar el diff.
"""

import json
import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.summarizer import (
    SUMMARIZER_PROMPT,
    clean_result,
    language_name,
    verify_summary,
)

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


if __name__ == "__main__":
    unittest.main()

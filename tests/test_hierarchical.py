#!/usr/bin/env python3
"""
tests/test_hierarchical.py — Espejo de app/tests/summarize.test.ts:
la orquestación de doble vía (src/summarize.py) contra los mismos
casos que fija el core TS — vía corta intacta, vía larga entera con
pacing y conteo, 429 absorbido, juez de bloque con un reintento —
más la jerarquía completa del juez (decisión de Miguel, 17 dic):
la vía corta y la síntesis también se juzgan, con entrega del
candidato de mejor puntuación.
"""

import json
import re
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import requests

from src.decisions import JudgeVerdict
from src.gemini import Pacer
from src.prompt import BLOCK_PROMPT, build_block_prompt
from src.summarize import summarize_transcript
from src.verify import clean_result

FIXTURES_DIR = PROJECT_ROOT / "app" / "core" / "fixtures"
VIDEO_URL = "https://youtu.be/test"


def _valid_summary_input() -> str:
    doc = json.loads(
        (FIXTURES_DIR / "verify_fixtures.json").read_text(encoding="utf-8")
    )
    case = next(c for c in doc["cases"] if c["name"] == "valid_in_band")
    return case["input"]


def _valid_summary(title: str) -> str:
    """Resumen válido en banda con un título distintivo (receta del e2e)."""
    nl = chr(10)
    filler = "- Dato adicional verificado del contenido, explicado con el detalle que merece."
    out = (
        f"📊 **{title}**{nl}{nl}"
        f"### 🚨 Punto principal{nl}{nl}"
        f"- Primera idea clave importante del contenido.{nl}"
        f"- Segunda idea clave de alta densidad informativa.{nl}{nl}"
        f"### 💡 Implicaciones{nl}{nl}"
        f"- Consecuencia relevante para el usuario.{nl}{nl}"
        f"### 🎯 Conclusión{nl}{nl}"
        f"- Resumen final sintético e informativo.{nl}{nl}"
        f"[Video completo]({VIDEO_URL})"
    )
    marker = nl + nl + "[Video completo]"
    while len(out) < 1830:
        idx = out.rfind(marker)
        out = out[:idx] + nl + filler + out[idx:] if idx != -1 else out + nl + filler
    return out


class _FakeResponse:
    def __init__(self, text=None, status_code=200):
        self.status_code = status_code
        self._text = text

    def json(self):
        if self._text is None:
            return {}
        return {"candidates": [{"content": {"parts": [{"text": self._text}]}}]}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.exceptions.HTTPError(
                f"{self.status_code} error", response=self
            )


class _FakePost:
    """Sustituto de requests.post para Gemini que graba las llamadas."""

    def __init__(self, handler):
        self.calls = []
        self._handler = handler
        self._lock = threading.Lock()

    def __call__(self, url, json=None, timeout=None, headers=None):
        call = {"url": url, "body": json}
        with self._lock:
            self.calls.append(call)
        return self._handler(call)

    def prompts(self):
        return [c["body"]["contents"][0]["parts"][0]["text"] for c in self.calls]


def _is_block_prompt(prompt: str) -> bool:
    return "expert_key_point_extractor" in prompt


def _content_handler(valid_summary: str):
    def handler(call):
        prompt = call["body"]["contents"][0]["parts"][0]["text"]
        if _is_block_prompt(prompt):
            n = re.search(r"fragment (\d+) of \d+", prompt).group(1)
            return _FakeResponse(
                text=f"- Punto clave del fragmento {n}: dato concreto verificado."
            )
        return _FakeResponse(text=valid_summary)

    return handler


SENTENCE = "Uno dos tres cuatro cinco seis siete ocho nueve diez."
# 4.500 palabras en un solo párrafo: bloques de 2.000/2.000/500.
LONG_TRANSCRIPT = " ".join([SENTENCE] * 450)
NO_SLEEP = lambda s: None  # noqa: E731


class TestBuildBlockPrompt(unittest.TestCase):
    def test_single_pass_substitution(self):
        out = build_block_prompt("Texto con {block_count} literal dentro.", 2, 5)
        self.assertIn("fragment 2 of 5", out)
        self.assertIn("Texto con {block_count} literal dentro.", out)
        self.assertTrue(out.startswith(BLOCK_PROMPT[:60]))

    def test_output_caps_present(self):
        self.assertIn("At most 12 key points", BLOCK_PROMPT)
        self.assertIn("at most 240 characters", BLOCK_PROMPT)


class TestShortPath(unittest.TestCase):
    def test_short_transcript_goes_straight_to_call_gemini(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        transcript = "Transcripción corta de prueba con pocas palabras."
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                transcript, VIDEO_URL, "fake_key", sleep=NO_SLEEP
            )
        self.assertEqual(result, clean_result(valid))
        self.assertEqual(len(post.calls), 1)
        prompt = post.prompts()[0]
        self.assertIn("expert_summarizer", prompt)
        self.assertIn(transcript, prompt)

    def test_short_transcript_logs_no_hierarchical_line(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        with (
            patch.object(requests, "post", post),
            self.assertNoLogs("summarizer", level="INFO"),
        ):
            summarize_transcript(
                "Transcripción corta de prueba.",
                VIDEO_URL,
                "fake_key",
                sleep=NO_SLEEP,
            )


class TestHierarchicalPath(unittest.TestCase):
    def test_full_long_path_with_pacing_and_synthesis(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        with (
            patch.object(requests, "post", post),
            self.assertLogs("summarizer", level="INFO") as logs,
        ):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(result, clean_result(valid))
        prompts = post.prompts()
        block_prompts = [p for p in prompts if _is_block_prompt(p)]
        synthesis_prompts = [p for p in prompts if not _is_block_prompt(p)]
        self.assertEqual(len(block_prompts), 3)
        self.assertEqual(len(synthesis_prompts), 1)
        for p in block_prompts:
            self.assertIn("TRANSCRIPT FRAGMENT:", p)
            self.assertIn("Uno dos tres cuatro", p)
        synthesis = synthesis_prompts[0]
        self.assertIn("expert_summarizer", synthesis)
        self.assertIn(
            "- Punto clave del fragmento 1: dato concreto verificado.", synthesis
        )
        self.assertIn(
            "- Punto clave del fragmento 3: dato concreto verificado.", synthesis
        )
        self.assertNotIn("Uno dos tres cuatro", synthesis)
        self.assertTrue(
            any(
                "hierarchical_summary blocks=3 block_generations=3 judge_retries=0 "
                "synthesis_calls=1 total_generation_calls=4" in line
                for line in logs.output
            )
        )

    def test_429_in_a_block_is_absorbed_by_http_backoff(self):
        valid = _valid_summary_input()
        state = {"block_posts": 0}
        lock = threading.Lock()
        base = _content_handler(valid)

        def handler(call):
            prompt = call["body"]["contents"][0]["parts"][0]["text"]
            if _is_block_prompt(prompt):
                with lock:
                    state["block_posts"] += 1
                    n = state["block_posts"]
                if n == 1:
                    return _FakeResponse(status_code=429)
            return base(call)

        post = _FakePost(handler)
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(result, clean_result(valid))
        self.assertEqual(state["block_posts"], 4)
        self.assertEqual(len(post.calls), 5)


class TestBlockJudgeHook(unittest.TestCase):
    def _judge_failing(self, fail_index_once=None, always=False):
        counts = {}

        def judge(source, summary, index):
            counts[index] = counts.get(index, 0) + 1
            if always:
                return JudgeVerdict(False, 0.2, 0.5)
            if index == fail_index_once and counts[index] == 1:
                return JudgeVerdict(False, 0.2, 0.5)
            return JudgeVerdict(True, 0.95, 2.8)

        return judge

    def test_judge_fails_one_block_once_only_that_block_regenerates(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        judge = self._judge_failing(fail_index_once=0)
        with (
            patch.object(requests, "post", post),
            self.assertLogs("summarizer", level="INFO") as logs,
        ):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                judge=judge,
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(result, clean_result(valid))
        fragment1 = [p for p in post.prompts() if "fragment 1 of 3" in p]
        self.assertEqual(len(fragment1), 2)
        self.assertEqual(len(post.calls), 5)
        self.assertTrue(any("judge_retries=1" in line for line in logs.output))

    def test_judge_always_fails_blocks_still_reach_synthesis(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        judge = self._judge_failing(always=True)
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                judge=judge,
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(result, clean_result(valid))
        block_calls = [p for p in post.prompts() if _is_block_prompt(p)]
        self.assertEqual(len(block_calls), 6)


class _SequenceJudge:
    """Juez detallado de mentira: veredictos por (índice, nº de juicio)."""

    def __init__(self, verdicts):
        self._verdicts = verdicts
        self._counts = {}

    def __call__(self, source, summary, index):
        n = self._counts.get(index, 0)
        self._counts[index] = n + 1
        return self._verdicts[(index, n)]


class TestFullJudgeHierarchy(unittest.TestCase):
    """La vía corta y la síntesis también se juzgan (enmienda 17 dic)."""

    def _alternating_handler(self):
        summaries = [_valid_summary("Primero"), _valid_summary("Segundo")]
        state = {"synthesis_posts": 0}
        lock = threading.Lock()
        base = _content_handler(summaries[0])

        def handler(call):
            prompt = call["body"]["contents"][0]["parts"][0]["text"]
            if _is_block_prompt(prompt):
                return base(call)
            with lock:
                n = state["synthesis_posts"]
                state["synthesis_posts"] += 1
            return _FakeResponse(text=summaries[min(n, 1)])

        return handler

    def test_short_path_fail_then_better_regeneration_wins(self):
        post = _FakePost(self._alternating_handler())
        judge = _SequenceJudge(
            {
                (0, 0): JudgeVerdict(False, 0.2, 0.5),
                (0, 1): JudgeVerdict(False, 0.2, 2.5),
            }
        )
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                "Transcripción corta de prueba con pocas palabras.",
                VIDEO_URL,
                "fake_key",
                judge=judge,
                sleep=NO_SLEEP,
            )
        self.assertIn("Segundo", result)
        self.assertEqual(len(post.calls), 2)

    def test_short_path_both_fail_delivers_the_better_first(self):
        post = _FakePost(self._alternating_handler())
        judge = _SequenceJudge(
            {
                (0, 0): JudgeVerdict(False, 0.2, 2.5),
                (0, 1): JudgeVerdict(False, 0.2, 0.5),
            }
        )
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                "Transcripción corta de prueba con pocas palabras.",
                VIDEO_URL,
                "fake_key",
                judge=judge,
                sleep=NO_SLEEP,
            )
        self.assertIn("Primero", result)
        self.assertEqual(len(post.calls), 2)

    def test_short_path_judge_error_means_no_regeneration(self):
        post = _FakePost(self._alternating_handler())
        judge = _SequenceJudge({(0, 0): JudgeVerdict(True, None, None)})
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                "Transcripción corta de prueba con pocas palabras.",
                VIDEO_URL,
                "fake_key",
                judge=judge,
                sleep=NO_SLEEP,
            )
        self.assertIn("Primero", result)
        self.assertEqual(len(post.calls), 1)

    def test_synthesis_judged_against_block_summaries_best_wins(self):
        post = _FakePost(self._alternating_handler())
        seen_sources = {}

        def judge(source, summary, index):
            if index == 3:  # la síntesis: su fuente son los resúmenes de bloque
                seen_sources.setdefault("synthesis", source)
                n = seen_sources.get("n", 0)
                seen_sources["n"] = n + 1
                return [
                    JudgeVerdict(False, 0.2, 0.5),
                    JudgeVerdict(False, 0.2, 2.5),
                ][n]
            return JudgeVerdict(True, 0.95, 2.8)

        with patch.object(requests, "post", post):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                judge=judge,
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertIn("Segundo", result)
        self.assertIn("- Punto clave del fragmento 1", seen_sources["synthesis"])
        self.assertNotIn("Uno dos tres cuatro", seen_sources["synthesis"])

    def test_synthesis_judge_429_on_retry_delivers_best_available(self):
        # Cascada: la síntesis suspende, se regenera y el juez del
        # reintento devuelve error (p. ej. 429 agotado) → se entrega
        # el regenerado, que es el mejor disponible, y nada se rompe.
        post = _FakePost(self._alternating_handler())
        judge = _SequenceJudge(
            {
                (0, 0): JudgeVerdict(True, 0.95, 2.8),
                (1, 0): JudgeVerdict(True, 0.95, 2.8),
                (2, 0): JudgeVerdict(True, 0.95, 2.8),
                (3, 0): JudgeVerdict(False, 0.2, 0.5),
                (3, 1): JudgeVerdict(True, None, None),
            }
        )
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                judge=judge,
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertIn("Segundo", result)


class TestPacer(unittest.TestCase):
    def test_spaces_starts_at_the_given_interval(self):
        clock = {"t": 0.0}
        sleeps = []

        def fake_sleep(seconds):
            sleeps.append(seconds)
            clock["t"] += seconds

        pacer = Pacer(4.0, sleep=fake_sleep, now=lambda: clock["t"])
        pacer.wait()
        pacer.wait()
        pacer.wait()
        self.assertEqual(sleeps, [4.0, 4.0])
        self.assertEqual(clock["t"], 8.0)

    def test_no_sleep_when_clock_already_past_next_slot(self):
        clock = {"t": 0.0}
        sleeps = []
        pacer = Pacer(4.0, sleep=sleeps.append, now=lambda: clock["t"])
        pacer.wait()
        clock["t"] = 60.0
        pacer.wait()
        self.assertEqual(sleeps, [])


if __name__ == "__main__":
    unittest.main()

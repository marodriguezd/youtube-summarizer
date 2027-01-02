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

from typing import ClassVar

import requests

from src.decisions import BLOCK_MAX_OUTPUT_TOKENS, JudgeVerdict
from src.gemini import (
    GENERATION_MAX_OUTPUT_TOKENS,
    THINKING_LEVEL,
    Pacer,
    create_token_counter,
    generate_text,
)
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
# 12.000 palabras en un solo párrafo (≈18.300 tokens estimados, sobre
# el techo U1 de 12.000): bloques de 5.330/5.330/1.340 palabras.
LONG_TRANSCRIPT = " ".join([SENTENCE] * 1200)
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
                "synthesis_calls=1 levels=0 total_generation_calls=4" in line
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


class TestGenerationPayload(unittest.TestCase):
    """Payload de generación (decisión de Miguel, 2 ene 2027): nivel de
    pensamiento MEDIUM y tope de salida 8192 en la llamada final y en
    la de bloque, fijados contra las constantes compartidas."""

    EXPECTED_CONFIG: ClassVar[dict] = {
        "temperature": 0.2,
        "maxOutputTokens": 8192,
        "thinkingConfig": {"thinkingLevel": "medium"},
    }

    def test_constants_pin_the_decision(self):
        self.assertEqual(THINKING_LEVEL, "medium")
        self.assertEqual(GENERATION_MAX_OUTPUT_TOKENS, 8192)
        self.assertEqual(BLOCK_MAX_OUTPUT_TOKENS, GENERATION_MAX_OUTPUT_TOKENS)

    def test_final_call_payload(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        with patch.object(requests, "post", post):
            summarize_transcript(
                "Transcripción corta de prueba.",
                VIDEO_URL,
                "fake_key",
                sleep=NO_SLEEP,
            )
        self.assertEqual(len(post.calls), 1)
        self.assertEqual(
            post.calls[0]["body"]["generationConfig"], self.EXPECTED_CONFIG
        )

    def test_block_and_synthesis_payloads(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        with patch.object(requests, "post", post):
            summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(len(post.calls), 4)
        for call in post.calls:
            self.assertEqual(call["body"]["generationConfig"], self.EXPECTED_CONFIG)

    def test_generate_text_default_and_explicit_cap(self):
        post = _FakePost(lambda call: _FakeResponse(text="- Punto clave."))
        with patch.object(requests, "post", post):
            out = generate_text("modelo-x", "prompt", "fake_key", sleep=NO_SLEEP)
            generate_text(
                "modelo-x",
                "prompt",
                "fake_key",
                max_output_tokens=1234,
                sleep=NO_SLEEP,
            )
        self.assertEqual(out, "- Punto clave.")
        self.assertEqual(
            post.calls[0]["body"]["generationConfig"], self.EXPECTED_CONFIG
        )
        explicit = post.calls[1]["body"]["generationConfig"]
        self.assertEqual(explicit["maxOutputTokens"], 1234)
        self.assertEqual(explicit["thinkingConfig"], {"thinkingLevel": "medium"})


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


class _TokenResponse:
    """Respuesta de countTokens: payload con totalTokens, sin candidatos."""

    def __init__(self, payload=None, status_code=200):
        self.status_code = status_code
        self._payload = payload if payload is not None else {}

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.exceptions.HTTPError(
                f"{self.status_code} error", response=self
            )


class TestTokenCounterFactory(unittest.TestCase):
    def test_success_returns_total_tokens(self):
        seen = {}

        def fake_post(url, json=None, timeout=None, headers=None):
            seen["url"] = url
            seen["timeout"] = timeout
            return _TokenResponse({"totalTokens": 4321})

        counter = create_token_counter("fake_key")
        with patch.object(requests, "post", fake_post):
            self.assertEqual(counter("cualquier texto"), 4321)
        self.assertIn(":countTokens", seen["url"])
        self.assertIn("gemini-3.5-flash-lite", seen["url"])
        self.assertLessEqual(seen["timeout"], 15)

    def test_http_error_returns_none(self):
        counter = create_token_counter("fake_key")
        with patch.object(
            requests, "post", lambda *a, **k: _TokenResponse(status_code=500)
        ):
            self.assertIsNone(counter("texto"))

    def test_malformed_payload_returns_none(self):
        counter = create_token_counter("fake_key")
        with patch.object(
            requests, "post", lambda *a, **k: _TokenResponse({"candidates": []})
        ):
            self.assertIsNone(counter("texto"))

    def test_network_error_returns_none(self):
        def boom(*a, **k):
            raise requests.exceptions.ConnectionError("sin red")

        counter = create_token_counter("fake_key")
        with patch.object(requests, "post", boom):
            self.assertIsNone(counter("texto"))


class TestTokenGate(unittest.TestCase):
    """La puerta 1 cuenta tokens: exacto si responde, estimador si no."""

    def test_counter_below_ceiling_forces_single_path_on_long_transcript(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        counted = []

        def counter(text):
            counted.append(text)
            return 5000

        with patch.object(requests, "post", post):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                token_counter=counter,
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(result, clean_result(valid))
        self.assertEqual(counted, [LONG_TRANSCRIPT])
        self.assertEqual(len(post.calls), 1)
        self.assertFalse(any(_is_block_prompt(p) for p in post.prompts()))

    def test_counter_above_ceiling_forces_hierarchical_on_short_transcript(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                "Transcripción corta de prueba con pocas palabras.",
                VIDEO_URL,
                "fake_key",
                token_counter=lambda text: 99999,
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(result, clean_result(valid))
        block_prompts = [p for p in post.prompts() if _is_block_prompt(p)]
        self.assertEqual(len(block_prompts), 1)
        self.assertEqual(len(post.calls), 2)

    def test_counter_failure_falls_back_to_estimator(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                token_counter=lambda text: None,
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(result, clean_result(valid))
        self.assertEqual(len([p for p in post.prompts() if _is_block_prompt(p)]), 3)

    def test_counter_raising_falls_back_to_estimator(self):
        valid = _valid_summary_input()
        post = _FakePost(_content_handler(valid))

        def boom(text):
            raise RuntimeError("contador roto")

        with patch.object(requests, "post", post):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                token_counter=boom,
                min_interval_seconds=0,
                sleep=NO_SLEEP,
            )
        self.assertEqual(result, clean_result(valid))
        self.assertEqual(len([p for p in post.prompts() if _is_block_prompt(p)]), 3)


class TestSynthesisLevels(unittest.TestCase):
    """Si los puntos concatenados superan U1, la síntesis sube un nivel."""

    def _big_blocks_handler(self, valid_summary):
        def handler(call):
            prompt = call["body"]["contents"][0]["parts"][0]["text"]
            if _is_block_prompt(prompt):
                n = re.search(r"fragment (\d+) of \d+", prompt).group(1)
                # ≈15.000 caracteres por resumen de bloque: el unido
                # de los tres estima ~12.500 tokens, sobre el techo.
                return _FakeResponse(
                    text=f"- Punto clave del fragmento {n}: " + "dato " * 3000
                )
            return _FakeResponse(text=valid_summary)

        return handler

    def test_two_levels_group_and_synthesize_intermediates(self):
        valid = _valid_summary_input()
        post = _FakePost(self._big_blocks_handler(valid))
        sources = {}

        def judge(source, summary, index):
            if index == 3:
                sources["synthesis"] = source
            return JudgeVerdict(True, 0.95, 2.8)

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
        prompts = post.prompts()
        block_prompts = [p for p in prompts if _is_block_prompt(p)]
        synthesis_prompts = [p for p in prompts if not _is_block_prompt(p)]
        self.assertEqual(len(block_prompts), 3)
        # Dos síntesis intermedias (grupos [1,2] y [3]) + la final.
        self.assertEqual(len(synthesis_prompts), 3)
        self.assertIn("Punto clave del fragmento 1", synthesis_prompts[0])
        self.assertIn("Punto clave del fragmento 3", synthesis_prompts[1])
        final_prompt = synthesis_prompts[-1]
        self.assertNotIn("Punto clave del fragmento", final_prompt)
        self.assertIn(clean_result(valid)[:60], final_prompt)
        # El juez de salida juzga la síntesis final contra su fuente
        # real: los resúmenes intermedios, no los de bloque.
        self.assertIn(clean_result(valid)[:60], sources["synthesis"])
        self.assertNotIn("Punto clave del fragmento", sources["synthesis"])
        self.assertTrue(any("levels=1" in line for line in logs.output))
        self.assertTrue(any("synthesis_calls=3" in line for line in logs.output))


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

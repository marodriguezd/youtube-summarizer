#!/usr/bin/env python3
"""
tests/test_decisions.py — Espejo de app/tests/decisions.test.ts: el
juez Decisions (src/decisions.py) contra los mismos casos que fija el
core TS — forma de la petición, umbrales, error ≠ suspenso y pacing
por TPM — más el juez detallado de la jerarquía completa.
"""

import json
import math
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import requests

from src.decisions import (
    COVERAGE_LEVELS,
    COVERAGE_MIN_SCORE,
    DECISIONS_MODEL,
    DECISIONS_URL,
    FAITHFULNESS_MIN,
    OUTPUT_COVERAGE_LEVELS,
    TokenPacer,
    create_block_judge,
    create_detailed_judge,
    create_format_judge,
)
from src.summarizer import JudgeVerdict

BLOCK = "El bloque fuente habla de la fotosíntesis en detalle."
SUMMARY = "- La fotosíntesis convierte luz en energía."


def _decisions_payload(faithfulness, coverage):
    return {
        "answers": {
            "faithfulness": {
                "type": "noul",
                "noul": faithfulness,
                "confidence": 0.9,
            },
            "coverage": {"type": "score", "score": coverage, "confidence": 0.9},
        },
        "usage": {"total_input_tokens": 3000, "total_output_tokens": 0},
    }


class _FakeResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload if payload is not None else {}

    def json(self):
        return self._payload


class _FakePost:
    """Sustituto de requests.post que graba las llamadas."""

    def __init__(self, handler):
        self.calls = []
        self._handler = handler

    def __call__(self, url, json=None, headers=None, timeout=None):
        call = {"url": url, "body": json, "headers": headers, "timeout": timeout}
        self.calls.append(call)
        return self._handler(call)


def _no_sleep(_seconds):
    return None


def _zero_now():
    return 0.0


def _make_judge(post, logs=None, **kwargs):
    kwargs.setdefault("sleep", _no_sleep)
    kwargs.setdefault("now", _zero_now)
    if logs is not None:
        kwargs["log_fn"] = logs.append
    return create_block_judge("fake_key", **kwargs)


class TestRequestShape(unittest.TestCase):
    def test_post_shape(self):
        post = _FakePost(lambda call: _FakeResponse(200, _decisions_payload(0.95, 2.8)))
        judge = _make_judge(post)
        with patch.object(requests, "post", post):
            self.assertTrue(judge(BLOCK, SUMMARY, 0))
        self.assertEqual(len(post.calls), 1)
        call = post.calls[0]
        self.assertEqual(call["url"], DECISIONS_URL)
        self.assertEqual(
            call["url"], "https://generativelanguage.googleapis.com/v1beta/decisions"
        )
        self.assertEqual(call["headers"]["x-goog-api-key"], "fake_key")
        body = call["body"]
        self.assertEqual(body["model"], DECISIONS_MODEL)
        self.assertEqual(body["model"], "gemini-decision-2")
        self.assertEqual(len(body["input"]), 2)
        self.assertEqual(body["input"][0]["type"], "text")
        self.assertIn("SOURCE BLOCK:", body["input"][0]["text"])
        self.assertIn(BLOCK, body["input"][0]["text"])
        self.assertIn("CANDIDATE SUMMARY:", body["input"][1]["text"])
        self.assertIn(SUMMARY, body["input"][1]["text"])
        faithfulness = body["questions"]["faithfulness"]
        self.assertEqual(faithfulness["type"], "noul")
        self.assertIn("CANDIDATE SUMMARY", faithfulness["instructions"])
        self.assertIn("SOURCE BLOCK", faithfulness["instructions"])
        self.assertGreater(len(faithfulness["criteria"]["true_description"]), 0)
        self.assertGreater(len(faithfulness["criteria"]["false_description"]), 0)
        coverage = body["questions"]["coverage"]
        self.assertEqual(coverage["type"], "score")
        self.assertEqual(coverage["criteria"], list(COVERAGE_LEVELS))
        self.assertEqual(len(coverage["criteria"]), 4)


class TestVerdictThresholds(unittest.TestCase):
    def _judge_with(self, faithfulness, coverage, logs=None):
        post = _FakePost(
            lambda call: _FakeResponse(200, _decisions_payload(faithfulness, coverage))
        )
        return _make_judge(post, logs=logs), post

    def test_high_scores_approve(self):
        judge, post = self._judge_with(0.93, 2.6)
        with patch.object(requests, "post", post):
            self.assertTrue(judge(BLOCK, SUMMARY, 0))

    def test_exact_threshold_approves(self):
        post = _FakePost(
            lambda call: _FakeResponse(
                200, _decisions_payload(FAITHFULNESS_MIN, COVERAGE_MIN_SCORE)
            )
        )
        judge = _make_judge(post)
        with patch.object(requests, "post", post):
            self.assertTrue(judge(BLOCK, SUMMARY, 0))

    def test_faithfulness_below_threshold_fails(self):
        post = _FakePost(
            lambda call: _FakeResponse(
                200, _decisions_payload(FAITHFULNESS_MIN - 0.01, 3)
            )
        )
        judge = _make_judge(post)
        with patch.object(requests, "post", post):
            self.assertFalse(judge(BLOCK, SUMMARY, 0))

    def test_coverage_below_threshold_fails(self):
        post = _FakePost(
            lambda call: _FakeResponse(
                200, _decisions_payload(1, COVERAGE_MIN_SCORE - 0.01)
            )
        )
        judge = _make_judge(post)
        with patch.object(requests, "post", post):
            self.assertFalse(judge(BLOCK, SUMMARY, 0))

    def test_failure_logged_with_both_numbers(self):
        logs = []
        post = _FakePost(lambda call: _FakeResponse(200, _decisions_payload(0.2, 0.5)))
        judge = _make_judge(post, logs=logs)
        with patch.object(requests, "post", post):
            self.assertFalse(judge(BLOCK, SUMMARY, 2))
        self.assertEqual(len(logs), 1)
        self.assertIn("bloque 3", logs[0])
        self.assertIn("0.2", logs[0])
        self.assertIn("0.5", logs[0])


class TestErrorNeverFails(unittest.TestCase):
    def test_http_500_proceeds_and_counts_errors(self):
        logs = []
        post = _FakePost(lambda call: _FakeResponse(500, {}))
        judge = _make_judge(post, logs=logs)
        with patch.object(requests, "post", post):
            self.assertTrue(judge(BLOCK, SUMMARY, 0))
            self.assertTrue(judge(BLOCK, SUMMARY, 1))
        self.assertEqual(len(logs), 2)
        self.assertIn("error 1", logs[0])
        self.assertIn("HTTP 500", logs[0])
        self.assertIn("error 2", logs[1])

    def test_network_failure_proceeds(self):
        def boom(call):
            raise requests.exceptions.ConnectionError("socket cerrado")

        post = _FakePost(boom)
        judge = _make_judge(post)
        with patch.object(requests, "post", post):
            self.assertTrue(judge(BLOCK, SUMMARY, 0))

    def test_malformed_response_proceeds(self):
        post = _FakePost(lambda call: _FakeResponse(200, {"usage": {}}))
        judge = _make_judge(post)
        with patch.object(requests, "post", post):
            self.assertTrue(judge(BLOCK, SUMMARY, 0))

    def test_crossed_types_proceed(self):
        payload = {
            "answers": {
                "faithfulness": {"type": "score", "score": 3, "confidence": 1},
                "coverage": {"type": "score", "score": 3, "confidence": 1},
            }
        }
        post = _FakePost(lambda call: _FakeResponse(200, payload))
        judge = _make_judge(post)
        with patch.object(requests, "post", post):
            self.assertTrue(judge(BLOCK, SUMMARY, 0))


class TestRateLimitDegradation(unittest.TestCase):
    """Un 429 del juez nunca bloquea: backoff TPM acotado y, si el
    juez sigue sin responder, el bloque procede sin juzgar."""

    def test_429_then_success_delivers_the_verdict(self):
        clock = _Clock()
        responses = [
            _FakeResponse(429, {}),
            _FakeResponse(200, _decisions_payload(0.2, 0.5)),
        ]
        post = _FakePost(lambda call: responses.pop(0))
        judge = create_block_judge("k", sleep=clock.sleep, now=clock.now)
        with patch.object(requests, "post", post):
            self.assertFalse(judge(BLOCK, SUMMARY, 0))
        self.assertEqual(len(post.calls), 2)
        # El reintento esperó la rodaja TPM de la primera llamada.
        self.assertEqual(len(clock.sleeps), 1)
        self.assertGreater(clock.sleeps[0], 0)

    def test_persistent_429_proceeds_unjudged_without_storm(self):
        logs = []
        post = _FakePost(lambda call: _FakeResponse(429, {}))
        judge = create_detailed_judge(
            "k", log_fn=logs.append, sleep=_no_sleep, now=_zero_now
        )
        with patch.object(requests, "post", post):
            verdict = judge(BLOCK, SUMMARY, 0)
        # 1 intento + 2 reintentos acotados; ni una llamada más.
        self.assertEqual(len(post.calls), 3)
        self.assertEqual(verdict, JudgeVerdict(True, None, None))
        self.assertTrue(any("429" in line for line in logs))
        self.assertTrue(any("error 1" in line for line in logs))

    def test_persistent_429_bool_judge_proceeds(self):
        post = _FakePost(lambda call: _FakeResponse(429, {}))
        judge = _make_judge(post)
        with patch.object(requests, "post", post):
            self.assertTrue(judge(BLOCK, SUMMARY, 0))
        self.assertEqual(len(post.calls), 3)


class TestDetailedJudge(unittest.TestCase):
    def test_verdict_carries_scores(self):
        post = _FakePost(lambda call: _FakeResponse(200, _decisions_payload(0.93, 2.6)))
        judge = create_detailed_judge(
            "k", log_fn=lambda m: None, sleep=_no_sleep, now=_zero_now
        )
        with patch.object(requests, "post", post):
            verdict = judge(BLOCK, SUMMARY, 0)
        self.assertEqual(verdict, JudgeVerdict(True, 0.93, 2.6))

    def test_error_verdict_is_approved_without_scores(self):
        post = _FakePost(lambda call: _FakeResponse(503, {}))
        judge = create_detailed_judge(
            "k", log_fn=lambda m: None, sleep=_no_sleep, now=_zero_now
        )
        with patch.object(requests, "post", post):
            verdict = judge(BLOCK, SUMMARY, 0)
        self.assertEqual(verdict, JudgeVerdict(True, None, None))


class _Clock:
    def __init__(self):
        self.t = 0.0
        self.sleeps = []

    def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.t += seconds

    def now(self):
        return self.t


class TestFormatJudge(unittest.TestCase):
    def _make_format_judge(self, post, logs=None, **kwargs):
        kwargs.setdefault("sleep", _no_sleep)
        kwargs.setdefault("now", _zero_now)
        if logs is not None:
            kwargs["log_fn"] = logs.append
        return create_format_judge("fake_key", **kwargs)

    def test_request_shape_uses_source_texts_and_formatted_candidate(self):
        post = _FakePost(lambda call: _FakeResponse(200, _decisions_payload(0.95, 2.8)))
        judge = self._make_format_judge(post)
        formatted = "**Salida** ya formateada para el canal"
        with patch.object(requests, "post", post):
            verdict = judge("LA FUENTE CANÓNICA", formatted)
        self.assertEqual(verdict, JudgeVerdict(True, 0.95, 2.8))
        self.assertEqual(len(post.calls), 1)
        body = post.calls[0]["body"]
        self.assertEqual(body["input"][0]["text"], "SOURCE:\nLA FUENTE CANÓNICA\n")
        self.assertEqual(body["input"][1]["text"], f"CANDIDATE SUMMARY:\n{formatted}")
        questions = body["questions"]
        self.assertIn(
            "supported by the SOURCE?", questions["faithfulness"]["instructions"]
        )
        self.assertEqual(
            questions["coverage"]["criteria"], list(OUTPUT_COVERAGE_LEVELS)
        )

    def test_fail_returns_verdict_with_scores_not_none(self):
        post = _FakePost(lambda call: _FakeResponse(200, _decisions_payload(0.2, 0.5)))
        logs = []
        judge = self._make_format_judge(post, logs)
        with patch.object(requests, "post", post):
            verdict = judge(BLOCK, SUMMARY)
        self.assertEqual(verdict, JudgeVerdict(False, 0.2, 0.5))
        self.assertTrue(any("salida formateada suspensa" in m for m in logs))

    def test_error_returns_none_and_counts(self):
        post = _FakePost(lambda call: _FakeResponse(500, {}))
        logs = []
        judge = self._make_format_judge(post, logs)
        with patch.object(requests, "post", post):
            self.assertIsNone(judge(BLOCK, SUMMARY))
            self.assertIsNone(judge(BLOCK, SUMMARY))
        self.assertTrue(any("error 1 en la salida formateada" in m for m in logs))
        self.assertTrue(any("error 2 en la salida formateada" in m for m in logs))

    def test_persistent_429_returns_none_without_storm(self):
        post = _FakePost(lambda call: _FakeResponse(429, {}))
        judge = self._make_format_judge(post)
        with patch.object(requests, "post", post):
            self.assertIsNone(judge(BLOCK, SUMMARY))
        self.assertEqual(len(post.calls), 3)


class TestSharedTokenPacer(unittest.TestCase):
    def test_factories_share_one_tpm_budget(self):
        # La composición inyecta UN TokenPacer en las dos factorías:
        # la primera llamada del juez de formato duerme la rodaja de
        # la llamada anterior del detallado, no empieza de cero.
        clock = _Clock()
        pacer = TokenPacer(sleep=clock.sleep, now=clock.now)
        post = _FakePost(lambda call: _FakeResponse(200, _decisions_payload(0.95, 2.8)))
        detailed = create_detailed_judge(
            "k", sleep=clock.sleep, now=clock.now, pacer=pacer
        )
        format_judge = create_format_judge(
            "k", sleep=clock.sleep, now=clock.now, pacer=pacer
        )
        with patch.object(requests, "post", post):
            detailed(BLOCK, SUMMARY, 0)
            format_judge(BLOCK, SUMMARY)
        self.assertEqual(len(post.calls), 2)
        self.assertEqual(len(clock.sleeps), 1)
        first_body_chars = len(json.dumps(post.calls[0]["body"], ensure_ascii=False))
        expected = (math.ceil(first_body_chars / 4) / 40_000) * 60.0
        self.assertAlmostEqual(clock.sleeps[0], expected)


class TestTokenPacer(unittest.TestCase):
    def test_second_call_sleeps_first_calls_slice(self):
        clock = _Clock()
        pacer = TokenPacer(sleep=clock.sleep, now=clock.now)
        pacer.wait(4000)
        pacer.wait(4000)
        self.assertEqual(len(clock.sleeps), 1)
        self.assertAlmostEqual(clock.sleeps[0], (4000 / 40_000) * 60.0)
        self.assertAlmostEqual(clock.t, 6.0)

    def test_judge_paces_by_serialized_body_cost(self):
        clock = _Clock()
        post = _FakePost(lambda call: _FakeResponse(200, _decisions_payload(0.95, 2.8)))
        judge = create_block_judge("k", sleep=clock.sleep, now=clock.now)
        with patch.object(requests, "post", post):
            judge(BLOCK, SUMMARY, 0)
            judge(BLOCK, SUMMARY, 1)
        self.assertEqual(len(post.calls), 2)
        self.assertEqual(len(clock.sleeps), 1)
        first_body_chars = len(json.dumps(post.calls[0]["body"], ensure_ascii=False))
        expected = (math.ceil(first_body_chars / 4) / 40_000) * 60.0
        self.assertAlmostEqual(clock.sleeps[0], expected)
        self.assertGreater(clock.sleeps[0], 0)


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""
tests/test_format_judge.py — Etapa final de formato (opción A,
decisión de Miguel, 19 dic): espejo de la etapa judgeFormattedOutput
de la pieza TS. El juez de formato juzga la salida ya formateada
(chunk_message recompuesto) contra su fuente — el canónico
pre-formato de cada candidato en la vía corta, los resúmenes de
bloque concatenados en la jerárquica — y un suspenso regenera el
RESUMEN una sola vez por el camino verificado, entregando el mejor
según el orden de verdictBeats (aprobado → fidelidad → cobertura).
Error de la API ≠ suspenso: la salida procede sin juzgar, contada.
También fija el ritmo: síntesis y regeneración de formato pasan por
el mismo Pacer de 15 RPM que los bloques.
"""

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
from src.summarize import format_for_delivery, summarize_transcript
from src.verify import clean_result

VIDEO_URL = "https://youtu.be/test"
NO_SLEEP = lambda s: None  # noqa: E731

SHORT_TRANSCRIPT = "El presentador describe una receta sencilla paso a paso. " * 30
SENTENCE = "Uno dos tres cuatro cinco seis siete ocho nueve diez."
# 1.200 frases ≈ 18.300 tokens estimados: sobre el techo U1 de
# 12.000, cruza la vía jerárquica (3 bloques) con la contabilidad
# por tokens del 2 ene 2027.
LONG_TRANSCRIPT = " ".join([SENTENCE] * 1200)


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


def _alternating_handler(first: str, second: str):
    """Bloques → puntos clave; el resumen final alterna first/second."""
    state = {"n": 0}
    lock = threading.Lock()

    def handler(call):
        prompt = call["body"]["contents"][0]["parts"][0]["text"]
        if _is_block_prompt(prompt):
            n = re.search(r"fragment (\d+) of \d+", prompt).group(1)
            return _FakeResponse(
                text=f"- Punto clave del fragmento {n}: dato concreto verificado."
            )
        with lock:
            state["n"] += 1
            return _FakeResponse(text=first if state["n"] == 1 else second)

    return handler


class _FakeFormatJudge:
    """Juez de formato guionizado: graba (fuente, candidata) y
    devuelve los veredictos en orden (el último se repite)."""

    def __init__(self, verdicts):
        self._verdicts = list(verdicts)
        self.calls = []

    def __call__(self, source, formatted):
        self.calls.append((source, formatted))
        if len(self._verdicts) > 1:
            return self._verdicts.pop(0)
        return self._verdicts[0]


def _approve_all(_source, _candidate, _index):
    return JudgeVerdict(True, 0.95, 3.0)


class TestFormatStageShortPath(unittest.TestCase):
    def _run(self, summaries, verdicts):
        post = _FakePost(_alternating_handler(*summaries))
        judge = _FakeFormatJudge(verdicts)
        with (
            patch.object(requests, "post", post),
            self.assertLogs("summarizer", level="INFO") as logs,
        ):
            result = summarize_transcript(
                SHORT_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                format_judge=judge,
                sleep=NO_SLEEP,
            )
        return result, post, judge, "\n".join(logs.output)

    def test_approved_passes_without_regeneration(self):
        summary = _valid_summary("Resumen único")
        result, post, judge, logs = self._run(
            (summary, summary), [JudgeVerdict(True, 0.95, 3.0)]
        )
        self.assertEqual(result, clean_result(summary))
        self.assertEqual(len(post.calls), 1)
        # La candidata es la salida formateada y la fuente, el
        # canónico pre-formato del propio candidato.
        self.assertEqual(judge.calls, [(result, format_for_delivery(result))])
        self.assertIn(
            "single_summary format_judgments=1 format_judge_retries=0 "
            "format_judge_errors=0 total_generation_calls=1",
            logs,
        )

    def test_fail_regenerates_and_delivers_the_better(self):
        first, second = _valid_summary("Primero"), _valid_summary("Segundo")
        result, post, judge, logs = self._run(
            (first, second),
            [JudgeVerdict(False, 0.2, 0.5), JudgeVerdict(False, 0.2, 2.5)],
        )
        self.assertEqual(result, clean_result(second))
        self.assertEqual(len(post.calls), 2)
        # El reintento se juzga contra su propio canónico pre-formato.
        self.assertEqual(
            judge.calls[1],
            (clean_result(second), format_for_delivery(clean_result(second))),
        )
        self.assertIn(
            "format_judgments=2 format_judge_retries=1 format_judge_errors=0", logs
        )

    def test_faithfulness_breaks_the_tie_before_coverage(self):
        # Orden de verdictBeats (el de la etapa en TS): a igual
        # suspenso manda la fidelidad, no la cobertura — el orden de
        # _verdict_key de la etapa de salida habría conservado el
        # primero (cobertura 3.0 contra 0.0).
        first, second = _valid_summary("Primero"), _valid_summary("Segundo")
        result, _post, _judge, _logs = self._run(
            (first, second),
            [JudgeVerdict(False, 0.6, 3.0), JudgeVerdict(False, 0.65, 0.0)],
        )
        self.assertEqual(result, clean_result(second))

    def test_both_fail_original_better_is_kept(self):
        first, second = _valid_summary("Primero"), _valid_summary("Segundo")
        result, _post, _judge, _logs = self._run(
            (first, second),
            [JudgeVerdict(False, 0.6, 0.5), JudgeVerdict(False, 0.2, 2.5)],
        )
        self.assertEqual(result, clean_result(first))

    def test_error_passes_first_and_counts(self):
        summary = _valid_summary("Resumen único")
        result, post, _judge, logs = self._run((summary, summary), [None])
        self.assertEqual(result, clean_result(summary))
        self.assertEqual(len(post.calls), 1)
        self.assertIn(
            "format_judgments=1 format_judge_retries=0 format_judge_errors=1", logs
        )

    def test_unjudged_retry_delivers_the_judged_original(self):
        first, second = _valid_summary("Primero"), _valid_summary("Segundo")
        result, post, _judge, logs = self._run(
            (first, second), [JudgeVerdict(False, 0.2, 0.5), None]
        )
        self.assertEqual(result, clean_result(first))
        self.assertEqual(len(post.calls), 2)
        self.assertIn(
            "format_judgments=2 format_judge_retries=1 format_judge_errors=1", logs
        )


class TestFormatStageHierarchical(unittest.TestCase):
    def _run(self, summaries, verdicts, detailed=_approve_all):
        post = _FakePost(_alternating_handler(*summaries))
        judge = _FakeFormatJudge(verdicts)
        with (
            patch.object(requests, "post", post),
            self.assertLogs("summarizer", level="INFO") as logs,
        ):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                judge=detailed,
                format_judge=judge,
                sleep=NO_SLEEP,
            )
        return result, post, judge, "\n".join(logs.output)

    def test_approved_source_is_the_joined_block_summaries(self):
        summary = _valid_summary("Síntesis única")
        result, _post, judge, logs = self._run(
            (summary, summary), [JudgeVerdict(True, 0.95, 3.0)]
        )
        self.assertEqual(result, clean_result(summary))
        source, candidate = judge.calls[0]
        self.assertIn("- Punto clave del fragmento 1", source)
        self.assertIn("- Punto clave del fragmento 3", source)
        self.assertEqual(candidate, format_for_delivery(result))
        self.assertIn(
            "format_judgments=1 format_judge_retries=0 format_judge_errors=0", logs
        )
        self.assertIn("total_generation_calls=4", logs)

    def test_fail_regenerates_from_the_blocks(self):
        first, second = (
            _valid_summary("Síntesis primera"),
            _valid_summary("Síntesis segunda"),
        )
        result, post, _judge, logs = self._run(
            (first, second),
            [JudgeVerdict(False, 0.2, 0.5), JudgeVerdict(False, 0.2, 2.5)],
        )
        self.assertEqual(result, clean_result(second))
        # La regeneración es la síntesis sobre los resúmenes de
        # bloque, no una pasada sobre la transcripción cruda.
        self.assertIn("- Punto clave del fragmento 1", post.prompts()[-1])
        self.assertIn(
            "format_judgments=2 format_judge_retries=1 format_judge_errors=0", logs
        )
        self.assertIn("synthesis_calls=2", logs)
        self.assertIn("total_generation_calls=5", logs)

    def test_format_stage_runs_without_detailed_judge(self):
        summary = _valid_summary("Síntesis única")
        result, _post, judge, _logs = self._run(
            (summary, summary), [JudgeVerdict(True, 0.95, 3.0)], detailed=None
        )
        self.assertEqual(result, clean_result(summary))
        self.assertEqual(len(judge.calls), 1)


class TestFinalGenerationPacing(unittest.TestCase):
    def test_synthesis_and_format_regeneration_are_paced(self):
        # 3 bloques + síntesis + regeneración de formato = 5 esperas
        # del Pacer: con 60 s de intervalo quedan 4 sueños grabados.
        # Sin espaciar la síntesis ni la regeneración serían solo 2.
        first, second = (
            _valid_summary("Síntesis primera"),
            _valid_summary("Síntesis segunda"),
        )
        post = _FakePost(_alternating_handler(first, second))
        judge = _FakeFormatJudge(
            [JudgeVerdict(False, 0.2, 0.5), JudgeVerdict(True, 0.95, 3.0)]
        )
        sleeps = []
        with patch.object(requests, "post", post):
            result = summarize_transcript(
                LONG_TRANSCRIPT,
                VIDEO_URL,
                "fake_key",
                judge=_approve_all,
                format_judge=judge,
                min_interval_seconds=60,
                sleep=sleeps.append,
            )
        self.assertEqual(result, clean_result(second))
        self.assertEqual(len(sleeps), 4)
        self.assertTrue(all(s > 50 for s in sleeps))


if __name__ == "__main__":
    unittest.main()

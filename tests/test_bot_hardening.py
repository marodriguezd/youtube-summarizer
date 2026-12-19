#!/usr/bin/env python3
"""
tests/test_bot_hardening.py — Blindaje del bot (auditoría I-P3 + I-P4,
decisión de Miguel, 14 dic):

- I-P3: presupuesto global de tiempo por vídeo en call_gemini — agotado
  sin ningún intento, error claro y ni una llamada HTTP; agotado a
  mitad, sube el error de presupuesto sin entregar el intento (la
  banda es una puerta dura: nunca se entrega fuera de banda).
- I-P4: rotación de bot.log al arrancar y lectura de logs acotada
  (_tail_lines no carga el fichero entero).
"""

import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src import daemon, summarizer


def _gemini_response(text: str) -> mock.MagicMock:
    resp = mock.MagicMock()
    resp.status_code = 200
    resp.json.return_value = {"candidates": [{"content": {"parts": [{"text": text}]}}]}
    return resp


class _TickingMonotonic:
    """monotonic() falso: cada llamada avanza `step` segundos."""

    def __init__(self, step: float):
        self.now = 0.0
        self.step = step

    def __call__(self) -> float:
        current = self.now
        self.now += self.step
        return current


class TestSummaryTimeBudget(unittest.TestCase):
    def test_zero_budget_fails_clearly_without_any_http_call(self):
        with (
            mock.patch.object(summarizer, "SUMMARY_TIME_BUDGET_SECONDS", 0),
            mock.patch.object(summarizer.requests, "post") as mock_post,
            self.assertRaises(RuntimeError) as ctx,
        ):
            summarizer.call_gemini("transcripción", "https://youtu.be/x", "k")
        self.assertIn("Tiempo máximo por vídeo agotado", str(ctx.exception))
        mock_post.assert_not_called()

    def test_expired_deadline_single_model_never_calls_http(self):
        with (
            mock.patch.object(summarizer.requests, "post") as mock_post,
            self.assertRaises(summarizer.VerificationFailedError),
        ):
            summarizer._call_gemini_single_model(
                "model",
                "transcripción",
                "https://youtu.be/x",
                "k",
                deadline=time.monotonic() - 1,
            )
        mock_post.assert_not_called()

    def test_deadline_mid_work_fails_with_budget_error(self):
        invalid = "resumen corto que no entra en banda"
        fake = _TickingMonotonic(step=1.0)
        with (
            mock.patch.object(summarizer, "SUMMARY_TIME_BUDGET_SECONDS", 5),
            mock.patch.object(time, "monotonic", fake),
            mock.patch.object(
                summarizer.requests, "post", return_value=_gemini_response(invalid)
            ) as mock_post,
            self.assertRaises(RuntimeError) as ctx,
        ):
            summarizer.call_gemini("transcripción", "https://youtu.be/x", "k")
        # Un solo intento HTTP: al agotarse el presupuesto sube su
        # error claro; la puerta dura no entrega el intento.
        self.assertEqual(mock_post.call_count, 1)
        self.assertIn("Tiempo máximo por vídeo agotado", str(ctx.exception))


class TestLogRotation(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.log_path = Path(self._tmp.name) / "bot.log"
        patchers = [
            mock.patch.object(daemon, "BOT_LOG", self.log_path),
            mock.patch.object(daemon, "LOG_MAX_BYTES", 100),
        ]
        for patcher in patchers:
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_small_log_is_not_rotated(self):
        self.log_path.write_text("corto\n", encoding="utf-8")
        daemon._rotate_log()
        self.assertTrue(self.log_path.exists())
        self.assertFalse(Path(f"{self.log_path}.1").exists())

    def test_big_log_rotates_keeping_content(self):
        content = "x" * 500
        self.log_path.write_text(content, encoding="utf-8")
        daemon._rotate_log()
        self.assertFalse(self.log_path.exists())
        self.assertEqual(
            Path(f"{self.log_path}.1").read_text(encoding="utf-8"), content
        )

    def test_rotation_chain_drops_the_oldest(self):
        self.log_path.write_text("nuevo" + "x" * 200, encoding="utf-8")
        Path(f"{self.log_path}.1").write_text("uno", encoding="utf-8")
        Path(f"{self.log_path}.2").write_text("dos", encoding="utf-8")
        Path(f"{self.log_path}.3").write_text("tres", encoding="utf-8")
        daemon._rotate_log()
        self.assertEqual(Path(f"{self.log_path}.2").read_text(encoding="utf-8"), "uno")
        self.assertEqual(Path(f"{self.log_path}.3").read_text(encoding="utf-8"), "dos")


class TestTailLines(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.path = Path(self._tmp.name) / "big.log"

    def test_tail_of_large_file(self):
        lines = [f"línea {i}" for i in range(1000)]
        self.path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        self.assertEqual(daemon._tail_lines(self.path, 30), lines[-30:])

    def test_small_file_returns_everything(self):
        self.path.write_text("a\nb\nc\n", encoding="utf-8")
        self.assertEqual(daemon._tail_lines(self.path, 30), ["a", "b", "c"])

    def test_empty_file(self):
        self.path.write_text("", encoding="utf-8")
        self.assertEqual(daemon._tail_lines(self.path, 30), [])


if __name__ == "__main__":
    unittest.main()

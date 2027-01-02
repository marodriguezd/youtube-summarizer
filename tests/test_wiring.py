#!/usr/bin/env python3
"""
tests/test_wiring.py — Cableado de la doble vía a los flujos reales
(pieza P2C.2 del plan 0.4.0): pipeline.run_pipeline (CLI y TUI) y
bot.main (Telegram) resumen a través de summarize_transcript con los
jueces Decisions compuestos por defecto (compose_judges: detallado
y de formato sobre un solo TokenPacer), no llamando ya a call_gemini.
También fija el aviso de vía larga: la nota breve «puede tardar un
poco más» llega al usuario cuando la transcripción dispara la vía
jerárquica, y solo entonces.

HTTP simulado a nivel de requests.post para Gemini y Decisions (como
en test_hierarchical) y relojes inyectados en las costuras que los
propios flujos importan — el summarize_transcript real con sleep
nulo y las factorías reales de los jueces con sleep nulo — para que
el Pacer y el TokenPacer no duerman de verdad. Todo lo demás
(orquestación, jueces, verificador, mensajes al usuario) es el
código real: un vídeo corto cruza la vía única y se juzga contra la
transcripción; uno largo cruza la jerárquica entera a través del
punto de entrada real.
"""

import io
import os
import re
import sys
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
from unittest.mock import patch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import requests

from src import bot, decisions, pipeline
from src.blocks import split_into_blocks
from src.decisions import (
    DECISIONS_URL,
    TokenPacer,
    compose_judge,
    compose_judges,
    create_detailed_judge,
    create_format_judge,
)
from src.summarize import summarize_transcript

PIPELINE_URL = "https://youtu.be/xyz12345678"
OWNER_CHAT_ID = 15788549
BOT_VIDEO_ID = "dQw4w9WgXcQ"
BOT_VIDEO_URL = f"https://www.youtube.com/watch?v={BOT_VIDEO_ID}"


def _no_sleep(*_args):
    return None


def _fast_summarize(*args, **kwargs):
    """El punto de entrada real, con el reloj de pacing anulado."""
    kwargs.setdefault("sleep", _no_sleep)
    return summarize_transcript(*args, **kwargs)


def _fast_compose_judges(api_key):
    """Las factorías reales de los jueces sobre UN TokenPacer sin sueño."""
    if not api_key:
        return None, None
    pacer = TokenPacer(sleep=_no_sleep)
    return (
        create_detailed_judge(api_key, sleep=_no_sleep, pacer=pacer),
        create_format_judge(api_key, sleep=_no_sleep, pacer=pacer),
    )


def _valid_summary(video_url: str) -> str:
    """Resumen válido en banda (receta de test_hierarchical)."""
    nl = chr(10)
    filler = "- Dato adicional verificado del contenido, explicado con el detalle que merece."
    out = (
        f"📊 **Título descriptivo del video**{nl}{nl}"
        f"### 🚨 Punto principal{nl}{nl}"
        f"- Primera idea clave importante del contenido.{nl}"
        f"- Segunda idea clave de alta densidad informativa.{nl}{nl}"
        f"### 💡 Implicaciones{nl}{nl}"
        f"- Consecuencia relevante para el usuario.{nl}{nl}"
        f"### 🎯 Conclusión{nl}{nl}"
        f"- Resumen final sintético e informativo.{nl}{nl}"
        f"[Video completo]({video_url})"
    )
    marker = nl + nl + "[Video completo]"
    while len(out) < 1830:
        idx = out.rfind(marker)
        out = out[:idx] + nl + filler + out[idx:] if idx != -1 else out + nl + filler
    return out


class _FakeResponse:
    def __init__(self, payload=None, text=None, status_code=200):
        self.status_code = status_code
        self._payload = payload
        self._text = text

    def json(self):
        if self._payload is not None:
            return self._payload
        return {"candidates": [{"content": {"parts": [{"text": self._text}]}}]}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.exceptions.HTTPError(
                f"{self.status_code} error", response=self
            )


def _decisions_payload(faithfulness=0.95, coverage=3.0):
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


class _FakeHttp:
    """requests.post simulado: Gemini por contenido, Decisions por URL."""

    def __init__(self, video_url: str):
        self._video_url = video_url
        self.gemini_prompts = []
        self.decisions_calls = 0
        self._lock = threading.Lock()

    def __call__(self, url, json=None, timeout=None, headers=None):
        if url == DECISIONS_URL:
            with self._lock:
                self.decisions_calls += 1
            return _FakeResponse(payload=_decisions_payload())
        prompt = json["contents"][0]["parts"][0]["text"]
        with self._lock:
            self.gemini_prompts.append(prompt)
        if "expert_key_point_extractor" in prompt:
            n = re.search(r"fragment (\d+) of \d+", prompt).group(1)
            return _FakeResponse(
                text=f"- Punto clave del fragmento {n}: dato concreto verificado."
            )
        return _FakeResponse(text=_valid_summary(self._video_url))

    def block_prompts(self):
        return [p for p in self.gemini_prompts if "expert_key_point_extractor" in p]


def _short_transcript() -> str:
    return "El presentador describe una receta sencilla paso a paso. " * 30


def _long_transcript() -> str:
    sentence = (
        "El ponente explica con calma un concepto importante usando "
        "ejemplos claros y cercanos siempre."
    )
    # 480 frases ≈ 12.700 tokens estimados: sobre el techo U1 de
    # 12.000, cruza la vía jerárquica (2 bloques) con la contabilidad
    # por tokens del 2 ene 2027.
    sentences = [sentence] * 480
    paragraphs = [" ".join(sentences[i : i + 80]) for i in range(0, len(sentences), 80)]
    return "\n\n".join(paragraphs)


class TestComposeJudge(unittest.TestCase):
    def test_no_key_no_judge(self):
        self.assertIsNone(compose_judge(""))

    def test_with_key_returns_callable_judge(self):
        self.assertTrue(callable(compose_judge("test-key")))

    def test_composition_failure_proceeds_without_judge(self):
        with mock.patch.object(
            decisions, "create_detailed_judge", side_effect=RuntimeError("boom")
        ):
            self.assertIsNone(compose_judge("test-key"))


class TestComposeJudges(unittest.TestCase):
    def test_no_key_no_judges(self):
        self.assertEqual(compose_judges(""), (None, None))

    def test_with_key_returns_both_judges(self):
        detailed, format_judge = compose_judges("test-key")
        self.assertTrue(callable(detailed))
        self.assertTrue(callable(format_judge))


class TestPipelineWiring(unittest.TestCase):
    def _run_pipeline(self, transcript: str) -> tuple[str, str, _FakeHttp]:
        http = _FakeHttp(PIPELINE_URL)
        out, err = io.StringIO(), io.StringIO()
        with (
            mock.patch.object(pipeline, "load_env", lambda: None),
            mock.patch.object(pipeline, "note_login", lambda: None),
            mock.patch.object(pipeline, "fetch_transcript", lambda _vid: transcript),
            mock.patch.object(pipeline, "summarize_transcript", _fast_summarize),
            mock.patch.object(pipeline, "compose_judges", _fast_compose_judges),
            mock.patch.object(requests, "post", http),
            mock.patch.dict(os.environ, {"GOOGLE_API_KEY": "test-key"}),
            redirect_stdout(out),
            redirect_stderr(err),
        ):
            pipeline.run_pipeline(PIPELINE_URL)
        return out.getvalue(), err.getvalue(), http

    def test_short_video_single_path_judged_against_transcript(self):
        out, err, http = self._run_pipeline(_short_transcript())
        self.assertIn("Título descriptivo del video", out)
        self.assertEqual(http.block_prompts(), [])
        # Dos juicios Decisions: el de salida y el de formato.
        self.assertEqual(http.decisions_calls, 2)
        self.assertNotIn("puede tardar un poco más", err)

    def test_long_video_crosses_hierarchical_path(self):
        transcript = _long_transcript()
        blocks = split_into_blocks(transcript)
        self.assertGreater(len(blocks), 1)
        out, err, http = self._run_pipeline(transcript)
        self.assertIn("Título descriptivo del video", out)
        self.assertEqual(len(http.block_prompts()), len(blocks))
        # Un juicio por bloque + el de salida + el de formato.
        self.assertEqual(http.decisions_calls, len(blocks) + 2)
        # La vía larga avisa de que puede tardar un poco más.
        self.assertIn("puede tardar un poco más de lo habitual", err)


class TestBotWiring(unittest.TestCase):
    def _run_bot(self, transcript: str) -> tuple[list[str], _FakeHttp]:
        http = _FakeHttp(BOT_VIDEO_URL)
        posts = []
        polls = {"count": 0}
        updates = [
            {
                "update_id": 1,
                "message": {"chat": {"id": OWNER_CHAT_ID}, "text": BOT_VIDEO_URL},
            }
        ]

        def fake_get(url, params=None, timeout=None):
            polls["count"] += 1
            if polls["count"] == 1:
                return _FakeResponse({"ok": True, "result": updates})
            bot.running = False
            return _FakeResponse({"ok": True, "result": []})

        def fake_post(url, json=None, timeout=None):
            posts.append((url, json or {}))
            if url.endswith("/sendMessage"):
                return _FakeResponse(
                    {"ok": True, "result": {"message_id": 1000 + len(posts)}}
                )
            return _FakeResponse({"ok": True, "result": True})

        fake_requests = SimpleNamespace(
            get=fake_get, post=fake_post, exceptions=requests.exceptions
        )
        env = {
            "TELEGRAM_BOT_TOKEN": "123456:FAKE-TOKEN",
            "GOOGLE_API_KEY": "fake-gemini-key",
            "ALLOWED_CHAT_IDS": str(OWNER_CHAT_ID),
        }
        bot._processed_ids.clear()
        bot._failed_ids.clear()
        bot.running = True

        with (
            patch.dict(os.environ, env, clear=False),
            patch.object(bot, "requests", fake_requests),
            patch.object(bot, "note_login", lambda: None),
            patch.object(bot, "fetch_transcript", lambda _vid: transcript),
            patch.object(bot, "summarize_transcript", _fast_summarize),
            patch.object(bot, "compose_judges", _fast_compose_judges),
            patch.object(requests, "post", http),
        ):
            bot.main()

        sends = [payload for url, payload in posts if url.endswith("/sendMessage")]
        owner_texts = [
            str(p.get("text", "")) for p in sends if p.get("chat_id") == OWNER_CHAT_ID
        ]
        return owner_texts, http

    def test_bot_summarizes_through_dual_path_with_judge(self):
        owner_texts, http = self._run_bot(_short_transcript())
        self.assertTrue(
            any("Punto principal" in text for text in owner_texts),
            "el resumen no llegó al dueño a través de la doble vía",
        )
        self.assertEqual(http.block_prompts(), [])
        # Dos juicios Decisions: el de salida y el de formato.
        self.assertEqual(http.decisions_calls, 2)
        self.assertFalse(
            any("puede tardar un poco más" in text for text in owner_texts)
        )
        self.assertIn(BOT_VIDEO_ID, bot._processed_ids)

    def test_bot_long_video_sends_long_summary_note(self):
        owner_texts, http = self._run_bot(_long_transcript())
        self.assertTrue(
            any("Punto principal" in text for text in owner_texts),
            "el resumen no llegó al dueño a través de la vía jerárquica",
        )
        self.assertTrue(http.block_prompts())
        self.assertTrue(
            any(
                "puede tardar un poco más de lo habitual" in text
                for text in owner_texts
            ),
            "la vía larga no avisó de que puede tardar un poco más",
        )
        self.assertIn(BOT_VIDEO_ID, bot._processed_ids)


if __name__ == "__main__":
    unittest.main()

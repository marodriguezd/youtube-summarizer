#!/usr/bin/env python3
"""
tests/test_bot_e2e_mock.py — Ciclo completo del bot con la red simulada.

Prueba de despliegue (pedida por Miguel, 16 dic 2026): el bot real
(src.bot.main) arranca con un .env simulado — token y clave falsos,
ALLOWED_CHAT_IDS con el chat_id de Miguel — y procesa una tanda de
updates de Telegram con TODAS las llamadas HTTP interceptadas
(requests sustituido en el namespace del bot; Gemini y la
transcripción, en sus costuras de módulo). Sin red y sin secretos:
demuestra que, el día que el token verdadero caiga en el .env, el
bot funciona entero — arranque, lista blanca, saludo, resumen
verificado y entrega troceada — y que a un chat no autorizado no le
llega ni un mensaje.
"""

import os
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import requests

from src import bot

OWNER_CHAT_ID = 15788549
STRANGER_CHAT_ID = 999
VIDEO_ID = "dQw4w9WgXcQ"
VIDEO_URL = f"https://www.youtube.com/watch?v={VIDEO_ID}"


def _valid_summary() -> str:
    """Resumen que pasa verify_summary, con la receta de test_harness."""
    nl = chr(10)
    filler = "- Dato adicional verificado del contenido, explicado con el detalle que merece."
    out = (
        "📊 **Título descriptivo del video**\n\n"
        "### 🚨 Punto principal\n\n"
        "- Primera idea clave importante del contenido.\n"
        "- Segunda idea clave de alta densidad informativa.\n\n"
        "### 💡 Implicaciones\n\n"
        "- Consecuencia relevante para el usuario.\n\n"
        "### 🎯 Conclusión\n\n"
        "- Resumen final sintético e informativo.\n\n"
        f"[Video completo](https://youtu.be/{VIDEO_ID})"
    )
    marker = nl + nl + "[Video completo]"
    while len(out) < 1830:
        idx = out.rfind(marker)
        out = out[:idx] + nl + filler + out[idx:] if idx != -1 else out + nl + filler
    return out


class _FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def json(self):
        return self._payload


class TestBotEndToEndMock(unittest.TestCase):
    def test_full_cycle_with_allowlist(self):
        posts = []  # (url, payload) de cada POST simulado
        polls = {"count": 0}

        updates = [
            {
                "update_id": 1,
                "message": {"chat": {"id": OWNER_CHAT_ID}, "text": "/start"},
            },
            {
                "update_id": 2,
                "message": {"chat": {"id": STRANGER_CHAT_ID}, "text": VIDEO_URL},
            },
            {
                "update_id": 3,
                "message": {"chat": {"id": OWNER_CHAT_ID}, "text": VIDEO_URL},
            },
        ]

        def fake_get(url, params=None, timeout=None):
            polls["count"] += 1
            self.assertIn("bot123456:FAKE-TOKEN", url)
            if polls["count"] == 1:
                return _FakeResponse({"ok": True, "result": updates})
            # Segunda ronda: sin novedades y se apaga el bucle.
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
        bot._seen_open_chats.clear()
        bot.running = True

        with (
            patch.dict(os.environ, env, clear=False),
            patch.object(bot, "requests", fake_requests),
            patch.object(bot, "note_login", lambda: None),
            patch.object(
                bot, "fetch_transcript", lambda vid: "transcripción de prueba. " * 80
            ),
            patch.object(bot, "summarize_transcript", lambda *a, **k: _valid_summary()),
            self.assertLogs("bot", level="INFO") as logs,
        ):
            bot.main()

        log_text = "\n".join(logs.output)
        self.assertIn("Bot iniciado", log_text)
        self.assertIn(f"Lista blanca de chats activa: [{OWNER_CHAT_ID}]", log_text)
        self.assertIn("Bot finalizado", log_text)
        self.assertIn(
            f"Chat no autorizado ignorado: chat_id={STRANGER_CHAT_ID}", log_text
        )

        sends = [payload for url, payload in posts if url.endswith("/sendMessage")]
        # Al desconocido no le llega NADA.
        self.assertFalse(
            any(p.get("chat_id") == STRANGER_CHAT_ID for p in sends),
            "el chat no autorizado recibió un mensaje",
        )
        owner_texts = [
            str(p.get("text", "")) for p in sends if p.get("chat_id") == OWNER_CHAT_ID
        ]
        # Saludo al /start.
        self.assertTrue(
            any("YouTube Summarizer" in text for text in owner_texts),
            "no se envió el saludo al dueño",
        )
        # El resumen verificado llega troceado al dueño.
        self.assertTrue(
            any("Punto principal" in text for text in owner_texts),
            "no se envió el resumen al dueño",
        )
        self.assertIn(VIDEO_ID, bot._processed_ids)


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""
tests/test_secret_redaction.py — Regresión de la auditoría 14-dic (C1):
la clave de Gemini NO puede aparecer en ninguna salida (excepciones,
logs, CLI) y ya no viaja en la URL: va en la cabecera x-goog-api-key.

Se fuerzan los errores tal como los genera requests (su str() arrastra
la URL) con una clave centinela en el texto de la excepción, para probar
a la vez las dos capas: la URL nueva ya no lleva la clave, y el saneado
(redact_secrets) la oculta si cualquier texto la trajera.
"""

import logging
import sys
import unittest
from pathlib import Path
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import requests

from src import summarizer
from src.summarizer import call_gemini, redact_secrets

SENTINEL = "SECRETKEY_ABC123"
OLD_STYLE_URL = (
    "https://generativelanguage.googleapis.com/v1beta/models/test-model"
    f":generateContent?key={SENTINEL}"
)


def _http_error(status: int) -> requests.exceptions.HTTPError:
    """Un HTTPError como el de requests: su str() trae la URL con la clave."""
    resp = mock.Mock()
    resp.status_code = status
    err = requests.exceptions.HTTPError(
        f"{status} Server Error: Service Unavailable for url: {OLD_STYLE_URL}"
    )
    err.response = resp
    return err


class TestRedactSecrets(unittest.TestCase):
    def test_redacts_key_param(self):
        self.assertEqual(
            redact_secrets(f"fallo para url: {OLD_STYLE_URL}"),
            "fallo para url: https://generativelanguage.googleapis.com/v1beta/"
            "models/test-model:generateContent?key=***",
        )

    def test_redacts_equivalent_patterns(self):
        self.assertEqual(redact_secrets("token=abc123&x=1"), "token=***&x=1")
        self.assertEqual(redact_secrets("password=hunter2 fin"), "password=*** fin")
        self.assertEqual(redact_secrets("api_key=zzz"), "api_key=***")

    def test_leaves_clean_text_untouched(self):
        self.assertEqual(
            redact_secrets("Gemini HTTP 503: Service Unavailable"),
            "Gemini HTTP 503: Service Unavailable",
        )


class TestGeminiKeyNeverLeaks(unittest.TestCase):
    def _run_forced_error(self, side_effect):
        """Ejecuta call_gemini con post fallando; devuelve (excepción, logs, mock)."""
        post = mock.Mock(side_effect=side_effect)
        records: list[str] = []

        class _Collector(logging.Handler):
            def emit(self, record: logging.LogRecord) -> None:
                records.append(record.getMessage())

        handler = _Collector()
        logger = logging.getLogger("summarizer")
        logger.addHandler(handler)
        try:
            with (
                mock.patch.object(summarizer.requests, "post", post),
                mock.patch.object(summarizer.time, "sleep", lambda *_: None),
                mock.patch.object(summarizer, "MODELS_TO_TRY", ["test-model"]),
                self.assertRaises(RuntimeError) as ctx,
            ):
                call_gemini("transcripción", "https://youtu.be/x", SENTINEL)
        finally:
            logger.removeHandler(handler)
        return ctx.exception, records, post

    def _assert_no_leak(self, exc, records, post):
        self.assertNotIn(SENTINEL, str(exc))
        for line in records:
            self.assertNotIn(SENTINEL, line)
        # La petición sale con la clave en la cabecera y la URL limpia.
        args, kwargs = post.call_args
        self.assertEqual(kwargs.get("headers"), {"x-goog-api-key": SENTINEL})
        self.assertNotIn("key=", args[0])
        self.assertNotIn(SENTINEL, args[0])

    def test_http_503_error_never_leaks_key(self):
        def _post(*_a, **_k):
            resp = mock.Mock()
            resp.status_code = 503
            resp.raise_for_status.side_effect = _http_error(503)
            return resp

        exc, records, post = self._run_forced_error(_post)
        self._assert_no_leak(exc, records, post)
        # El saneado actuó sobre el texto de la excepción (no es ausencia casual).
        self.assertIn("key=***", str(exc))

    def test_timeout_error_never_leaks_key(self):
        def _post(*_a, **_k):
            raise requests.exceptions.ConnectTimeout(
                f"HTTPSConnectionPool: Max retries exceeded with url: {OLD_STYLE_URL}"
            )

        exc, records, post = self._run_forced_error(_post)
        self._assert_no_leak(exc, records, post)
        self.assertIn("key=***", str(exc))


if __name__ == "__main__":
    unittest.main()

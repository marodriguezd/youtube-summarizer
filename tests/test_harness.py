#!/usr/bin/env python3
"""
tests/test_harness.py — Offline test suite for summary verification harness and auto-retry engine.
"""

import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

# Ensure src/ is importable
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.summarizer import call_gemini, clean_result, verify_summary


def _pad_to_band(summary: str) -> str:
    """Rellena un resumen de prueba con viñetas neutras hasta entrar en la banda 1780-1980."""
    nl = chr(10)
    filler = "- Dato adicional verificado del contenido, explicado con el detalle que merece."
    out = summary
    markers = (
        nl + nl + "[Video completo]",
        nl + nl + "[Vídeo completo]",
        nl + nl + "Video completo",
    )
    while len(out) < 1830:
        idx = -1
        for m in markers:
            idx = out.rfind(m)
            if idx != -1:
                break
        out = out + nl + filler if idx == -1 else out[:idx] + nl + filler + out[idx:]
    return out


def _create_valid_summary(extra_text: str = "") -> str:
    return _pad_to_band(
        "📊 **Título descriptivo del video**\n\n"
        "### 🚨 Punto principal\n\n"
        "- Primera idea clave importante del contenido.\n"
        "- Segunda idea clave de alta densidad informativa.\n\n"
        "### 💡 Implicaciones\n\n"
        "- Consecuencia relevante para el usuario.\n\n"
        "### 🎯 Conclusión\n\n"
        "- Resumen final sintético e informativo.\n\n"
        "[Video completo](https://youtu.be/test_video_id)" + extra_text
    )


class TestVerificationHarnessGates(unittest.TestCase):
    """Pruebas unitarias de las reglas y puertas de validación de verify_summary."""

    def test_valid_summary_passes(self):
        summary = _create_valid_summary()
        is_valid, errors = verify_summary(summary)
        self.assertTrue(
            is_valid, f"Expected valid summary to pass, got errors: {errors}"
        )
        self.assertEqual(len(errors), 0)

    def test_oversized_summary_fails_length_gate(self):
        long_body = (
            " - Esta es una sección exageradamente larga para superar el límite. " * 35
        )
        summary = (
            "📊 **Título descriptivo largo**\n\n"
            "### 🚨 Punto principal\n" + long_body + "\n\n"
            "### 🎯 Conclusión\n- Final.\n\n"
            "[Video completo](https://youtu.be/test)"
        )
        cleaned = clean_result(summary)
        self.assertGreater(len(cleaned), 1980)
        is_valid, errors = verify_summary(summary)
        self.assertFalse(is_valid)
        self.assertTrue(any("Excede el límite de 1980" in e for e in errors))

    def test_missing_title_fails(self):
        summary = (
            "### 🚨 Punto principal\n- Idea 1.\n\n"
            "### 🎯 Conclusión\n- Final.\n\n"
            "[Video completo](https://youtu.be/test)"
        )
        is_valid, errors = verify_summary(summary)
        self.assertFalse(is_valid)
        self.assertTrue(any("Falta el título" in e for e in errors))

    def test_missing_key_points_fails(self):
        summary = (
            "📊 **Título del video**\n\n"
            "### 🎯 Conclusión\n- Final.\n\n"
            "[Video completo](https://youtu.be/test)"
        )
        is_valid, errors = verify_summary(summary)
        self.assertFalse(is_valid)
        self.assertTrue(
            any("Falta la sección de puntos principales" in e for e in errors)
        )

    def test_missing_conclusion_fails(self):
        summary = (
            "📊 **Título del video**\n\n"
            "### 🚨 Punto principal\n- Idea 1.\n\n"
            "[Video completo](https://youtu.be/test)"
        )
        is_valid, errors = verify_summary(summary)
        self.assertFalse(is_valid)
        self.assertTrue(any("Falta la sección de conclusión" in e for e in errors))

    def test_missing_footer_link_fails(self):
        summary = (
            "📊 **Título del video**\n\n"
            "### 🚨 Punto principal\n- Idea 1.\n\n"
            "### 🎯 Conclusión\n- Final."
        )
        is_valid, errors = verify_summary(summary)
        self.assertFalse(is_valid)
        self.assertTrue(any("Falta el enlace final" in e for e in errors))

    def test_unclosed_codeblock_fails(self):
        summary = (
            "📊 **Título del video**\n\n"
            "### 🚨 Punto principal\n- Code:\n```python\nx = 1\n\n"
            "### 🎯 Conclusión\n- Final.\n\n"
            "[Video completo](https://youtu.be/test)"
        )
        is_valid, errors = verify_summary(summary)
        self.assertFalse(is_valid)
        self.assertTrue(any("Bloque de código sin cerrar" in e for e in errors))

    def test_truncated_sentence_fails(self):
        # Text ending mid-sentence without terminal punctuation or ending with connector "de"
        summary = (
            "📊 **Título del video**\n\n"
            "### 🚨 Punto principal\n- Idea 1.\n\n"
            "### 🎯 Conclusión\n- Final que termina con el conector de"
        )
        is_valid, errors = verify_summary(summary)
        self.assertFalse(is_valid)
        self.assertTrue(any("truncada" in e or "abruptamente" in e for e in errors))

    def test_clean_result_strips_outer_markdown(self):
        raw = "```markdown\n📊 **Título**\n\n### 🚨 Punto\n- A.\n\n### 🎯 Conclusión\n- B.\n\n[Video completo](url)\n```"
        cleaned = clean_result(raw)
        self.assertFalse(cleaned.startswith("```markdown"))
        self.assertFalse(cleaned.endswith("```"))
        self.assertTrue(cleaned.startswith("📊 **Título**"))

    def test_clean_result_preserves_inner_codeblocks(self):
        raw = "```markdown\n📊 **Título**\n\n### 🚨 Punto\n```python\nprint('hello')\n```\n\n### 🎯 Conclusión\n- B.\n\n[Video completo](url)\n```"
        cleaned = clean_result(raw)
        self.assertIn("```python\nprint('hello')\n```", cleaned)
        is_valid, errors = verify_summary(_pad_to_band(raw))
        self.assertTrue(
            is_valid,
            f"Expected inner codeblock summary to be valid, got errors: {errors}",
        )

    def test_title_check_does_not_false_positive_on_later_bold_text(self):
        no_title_summary = (
            "### 🚨 Punto principal\n"
            "**Idea 1**: algo aquí\n\n"
            "### 🎯 Conclusión\n"
            "- Resumen final.\n\n"
            "[Video completo](https://youtu.be/123)"
        )
        is_valid, errors = verify_summary(no_title_summary)
        self.assertFalse(is_valid)
        self.assertTrue(any("Falta el título" in e for e in errors))

    def test_section_checks_do_not_false_positive_on_title_emojis(self):
        emoji_title_only = (
            "📊 🎯 **Video de Objetivos 🚨**\n\n[Video completo](https://youtu.be/123)"
        )
        is_valid, errors = verify_summary(emoji_title_only)
        self.assertFalse(is_valid)
        self.assertTrue(any("puntos principales" in e for e in errors))
        self.assertTrue(any("conclusión" in e for e in errors))

    def test_summary_ending_with_raw_url_passes(self):
        summary = (
            "📊 **Título descriptivo del video**\n\n"
            "### 🚨 Punto principal\n"
            "- Primera idea clave.\n\n"
            "### 🎯 Conclusión\n"
            "- Resumen final.\n\n"
            "Video completo: https://youtu.be/dQw4w9WgXcQ"
        )
        is_valid, errors = verify_summary(_pad_to_band(summary))
        self.assertTrue(
            is_valid, f"Expected raw ending URL summary to pass, got errors: {errors}"
        )

    def test_spanish_accents_and_alternate_headers_pass_verification(self):
        summary = (
            "📊 **Título descriptivo del vídeo**\n\n"
            "### Analisis\n"
            "- Primera idea clave.\n\n"
            "### Síntesis\n"
            "- Resumen final.\n\n"
            "[Vídeo completo](https://youtu.be/dQw4w9WgXcQ)"
        )
        is_valid, errors = verify_summary(_pad_to_band(summary))
        self.assertTrue(
            is_valid, f"Expected Spanish accent summary to pass, got errors: {errors}"
        )

    def test_ending_with_percentages_and_numbers_passes_verification(self):
        summary = (
            "📊 **Título descriptivo**\n\n"
            "### 🚨 Punto principal\n"
            "- Crecimiento anual del 50%\n\n"
            "### 🎯 Conclusión\n"
            "- Versión 2.0\n\n"
            "[Video completo](https://youtu.be/123)"
        )
        is_valid, errors = verify_summary(_pad_to_band(summary))
        self.assertTrue(
            is_valid,
            f"Expected percentage/number ending summary to pass, got errors: {errors}",
        )

    def test_unclosed_outer_markdown_codeblock_is_cleaned_and_passes(self):
        unclosed = (
            "```markdown\n"
            "📊 **Título descriptivo**\n\n"
            "### 🚨 Punto principal\n"
            "- Idea 1.\n\n"
            "### 🎯 Conclusión\n"
            "- Final.\n\n"
            "[Video completo](https://youtu.be/123)"
        )
        cleaned = clean_result(unclosed)
        self.assertFalse(cleaned.startswith("```"))
        is_valid, errors = verify_summary(_pad_to_band(unclosed))
        self.assertTrue(
            is_valid,
            f"Expected unclosed outer codeblock to be cleaned and pass, got errors: {errors}",
        )

    def test_alternate_title_emojis_and_headers_pass(self):
        summary1 = (
            "🎬 **Título del video**\n\n"
            "### 🚨 Punto principal\n"
            "- Idea 1.\n\n"
            "### 🎯 Conclusión\n"
            "- Final.\n\n"
            "[Video completo](https://youtu.be/123)"
        )
        is_valid, errors = verify_summary(_pad_to_band(summary1))
        self.assertTrue(is_valid, f"Expected 🎬 title to pass, got errors: {errors}")

        summary2 = (
            "## Guía Completa de Python\n\n"
            "### 🚨 Punto principal\n"
            "- Idea 1.\n\n"
            "### 🎯 Conclusión\n"
            "- Final.\n\n"
            "[Video completo](https://youtu.be/123)"
        )
        is_valid, errors = verify_summary(_pad_to_band(summary2))
        self.assertTrue(is_valid, f"Expected ## title to pass, got errors: {errors}")

    def test_unicode_emojis_ending_char_passes(self):
        summary = (
            "📊 **Título descriptivo**\n\n"
            "### 🚨 Punto principal\n"
            "- Idea 1.\n\n"
            "### 🎯 Conclusión\n"
            "- Resumen final.\n\n"
            "[Video completo](https://youtu.be/123) 🍿"
        )
        is_valid, errors = verify_summary(_pad_to_band(summary))
        self.assertTrue(
            is_valid,
            f"Expected unicode emoji ending summary to pass, got errors: {errors}",
        )

    def test_insights_and_definitiva_headers_pass(self):
        summary = (
            "📊 **Título descriptivo**\n\n"
            "### 🧠 Insights\n"
            "- Idea 1.\n\n"
            "### 📝 En definitiva\n"
            "- Resumen final.\n\n"
            "[Video completo](https://youtu.be/123)"
        )
        is_valid, errors = verify_summary(_pad_to_band(summary))
        self.assertTrue(
            is_valid,
            f"Expected Insights/En definitiva summary to pass, got errors: {errors}",
        )


class TestGeminiAutoRetryEngine(unittest.TestCase):
    """Pruebas offline del motor de auto-reintento con respuestas de Gemini simuladas."""

    def _make_response(self, text: str):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "candidates": [{"content": {"parts": [{"text": text}]}}]
        }
        return mock_resp

    @patch("requests.post")
    def test_oversized_output_triggers_retry_with_reinforced_prompt(self, mock_post):
        # Attempt 1 returns oversized summary (>1980 chars)
        long_body = " - Detalle súper largo que causa exceso de caracteres. " * 45
        oversized = (
            "📊 **Título**\n\n"
            "### 🚨 Punto principal\n" + long_body + "\n\n"
            "### 🎯 Conclusión\n- Final.\n\n"
            "[Video completo](link_placeholder)"
        )
        valid_summary = _create_valid_summary()

        mock_post.side_effect = [
            self._make_response(oversized),
            self._make_response(valid_summary),
        ]

        result = call_gemini("Transcript text...", "https://youtu.be/test", "fake_key")

        self.assertEqual(mock_post.call_count, 2)

        # Verify the 2nd prompt contains the reinforcement feedback about length
        second_call_payload = mock_post.call_args_list[1][1]["json"]
        prompt_text = second_call_payload["contents"][0]["parts"][0]["text"]
        self.assertIn("⚠️ IMPORTANTE (Reintento 1/10)", prompt_text)
        self.assertIn("Excede el límite de 1980 caracteres", prompt_text)

        self.assertEqual(
            result, valid_summary.replace("link_placeholder", "https://youtu.be/test")
        )

    @patch("requests.post")
    def test_incomplete_output_triggers_retry_until_complete(self, mock_post):
        # Attempt 1 returns output missing conclusion and footer
        incomplete = "📊 **Título**\n\n### 🚨 Punto principal\n- Idea 1."
        valid_summary = _create_valid_summary()

        mock_post.side_effect = [
            self._make_response(incomplete),
            self._make_response(valid_summary),
        ]

        result = call_gemini("Transcript text...", "https://youtu.be/test", "fake_key")

        self.assertEqual(mock_post.call_count, 2)
        second_call_payload = mock_post.call_args_list[1][1]["json"]
        prompt_text = second_call_payload["contents"][0]["parts"][0]["text"]
        self.assertIn("Falta la sección de conclusión", prompt_text)
        self.assertIn("Falta el enlace final", prompt_text)

        is_valid, _ = verify_summary(result)
        self.assertTrue(is_valid)

    @patch("requests.post")
    def test_valid_summary_dispatched_without_retry(self, mock_post):
        valid_summary = _create_valid_summary()
        mock_post.return_value = self._make_response(valid_summary)

        result = call_gemini("Transcript text...", "https://youtu.be/test", "fake_key")

        self.assertEqual(mock_post.call_count, 1)
        is_valid, _ = verify_summary(result)
        self.assertTrue(is_valid)
        self.assertTrue(1780 <= len(clean_result(result)) <= 1980)

    @patch("src.summarizer.MODELS_TO_TRY", ["gemini-3.5-flash-lite"])
    @patch("requests.post")
    def test_all_attempts_invalid_raises_without_delivering(self, mock_post):
        from src.summarizer import MAX_SUMMARY_ATTEMPTS

        # Puerta dura de banda (precisión de Miguel, 19 dic): siempre
        # devuelve un resumen que no supera la verificación y, agotados
        # los intentos del único modelo, call_gemini lanza: nunca se
        # entrega un intento fuera de banda.
        incomplete = (
            "📊 **Título**"
            + chr(10)
            + chr(10)
            + "### 🚨 Punto principal"
            + chr(10)
            + "- Incompleto"
        )
        mock_post.return_value = self._make_response(incomplete)

        with self.assertRaises(RuntimeError) as ctx:
            call_gemini("Transcript text...", "https://youtu.be/test", "fake_key")

        self.assertEqual(mock_post.call_count, MAX_SUMMARY_ATTEMPTS)
        self.assertIn("Todos los modelos Gemini fallaron", str(ctx.exception))

    @patch(
        "src.summarizer.MODELS_TO_TRY",
        ["gemini-3.5-flash-lite", "gemini-3.5-flash"],
    )
    @patch("requests.post")
    def test_model_exhausting_verification_relays_to_next_model(self, mock_post):
        from src.summarizer import MAX_SUMMARY_ATTEMPTS

        # El primer modelo agota sus intentos sin entrar en banda y el
        # relevo entrega el resumen válido del segundo: 10 + 1 llamadas.
        incomplete = "📊 **Título**\n\n### 🚨 Punto principal\n- Incompleto"
        valid_summary = _create_valid_summary()

        def handler(url, **kwargs):
            if "models/gemini-3.5-flash:" in url:
                return self._make_response(valid_summary)
            return self._make_response(incomplete)

        mock_post.side_effect = handler

        result = call_gemini("Transcript text...", "https://youtu.be/test", "fake_key")

        self.assertEqual(mock_post.call_count, MAX_SUMMARY_ATTEMPTS + 1)
        is_valid, _ = verify_summary(result)
        self.assertTrue(is_valid)

    @patch("time.sleep")
    @patch("requests.post")
    def test_http_503_error_retries_http_attempts(self, mock_post, mock_sleep):
        import requests

        err_resp = MagicMock()
        err_resp.status_code = 503
        http_err = requests.exceptions.HTTPError("503 Service Error", response=err_resp)
        valid_summary = _create_valid_summary()

        mock_post.side_effect = [
            http_err,
            self._make_response(valid_summary),
        ]

        result = call_gemini("Transcript text...", "https://youtu.be/test", "fake_key")
        self.assertEqual(mock_post.call_count, 2)
        self.assertTrue(mock_sleep.called)
        self.assertEqual(
            result, valid_summary.replace("link_placeholder", "https://youtu.be/test")
        )

    @patch(
        "src.summarizer.MODELS_TO_TRY", ["gemini-3.5-flash-lite", "gemini-3.5-flash"]
    )
    @patch("src.summarizer._call_gemini_single_model")
    def test_call_gemini_falls_back_to_secondary_model(self, mock_single):
        primary = "gemini-3.5-flash-lite"
        secondary = "gemini-3.5-flash"

        def side_effect(
            model,
            transcript,
            video_url,
            api_key,
            output_language="es",
            deadline=None,
            counter=None,
        ):
            if model == primary:
                raise RuntimeError("503 Primary model down")
            return _create_valid_summary().replace("link_placeholder", video_url)

        mock_single.side_effect = side_effect
        result = call_gemini("Transcript text...", "https://youtu.be/test", "fake_key")
        self.assertEqual(mock_single.call_count, 2)
        self.assertEqual(mock_single.call_args_list[0][0][0], primary)
        self.assertEqual(mock_single.call_args_list[1][0][0], secondary)
        self.assertIn("https://youtu.be/test", result)


class TestTelegramBotDispatchIntegration(unittest.TestCase):
    """Pruebas de integración con la lógica de envío de Telegram en src/bot.py."""

    @patch("requests.post")
    def test_tg_send_long_handles_markdown_with_html_brackets(self, mock_post):
        from src.bot import tg_send_long

        mock_resp = MagicMock()
        mock_resp.json.return_value = {"ok": True}
        mock_post.return_value = mock_resp

        markdown_text = "📊 **Título**\n- C++ <vector> vs std::array"
        ok = tg_send_long(12345, markdown_text)
        self.assertTrue(ok)
        payload = mock_post.call_args[1]["json"]
        self.assertEqual(payload["chat_id"], 12345)
        self.assertEqual(payload["text"], markdown_text)
        self.assertNotIn("parse_mode", payload)

    @patch("src.bot.note_login")
    @patch("src.bot.tg_send")
    @patch("src.bot.tg_send_long")
    @patch("src.bot.fetch_transcript")
    @patch("src.bot.summarize_transcript")
    @patch("requests.get")
    def test_only_valid_summaries_are_sent(
        self,
        mock_get,
        mock_summarize,
        mock_fetch,
        mock_tg_send_long,
        mock_tg_send,
        mock_note_login,
    ):
        import src.bot as bot_mod
        from src.bot import main as bot_main

        bot_mod.running = True
        bot_mod._processed_ids.clear()
        bot_mod._failed_ids.clear()

        resp_mock = MagicMock()
        resp_mock.json.return_value = {
            "ok": True,
            "result": [
                {
                    "update_id": 1,
                    "message": {
                        "chat": {"id": 12345},
                        "text": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                    },
                }
            ],
        }

        mock_fetch.return_value = "Transcripción de prueba..."
        valid_summary = _create_valid_summary()
        mock_summarize.return_value = valid_summary

        mock_get.side_effect = [
            resp_mock,
            KeyboardInterrupt("Stop loop"),
        ]

        with patch.dict(
            "os.environ",
            {"TELEGRAM_BOT_TOKEN": "test_token_123", "GOOGLE_API_KEY": "test_key_123"},
        ):
            bot_main()

        mock_tg_send_long.assert_called_once_with(12345, clean_result(valid_summary))
        self.assertIn("dQw4w9WgXcQ", bot_mod._processed_ids)

    @patch("src.bot.note_login")
    @patch("src.bot.tg_send")
    @patch("src.bot.tg_send_long")
    @patch("src.bot.fetch_transcript")
    @patch("src.bot.summarize_transcript")
    @patch("requests.get")
    def test_invalid_summary_delivered_with_out_of_band_warning(
        self,
        mock_get,
        mock_summarize,
        mock_fetch,
        mock_tg_send_long,
        mock_tg_send,
        mock_note_login,
    ):
        import src.bot as bot_mod
        from src.bot import main as bot_main

        bot_mod.running = True
        bot_mod._processed_ids.clear()
        bot_mod._failed_ids.clear()

        resp_mock = MagicMock()
        resp_mock.json.return_value = {
            "ok": True,
            "result": [
                {
                    "update_id": 1,
                    "message": {
                        "chat": {"id": 12345},
                        "text": "https://www.youtube.com/watch?v=xyz12345678",
                    },
                }
            ],
        }

        mock_fetch.return_value = "Transcripción..."
        invalid_summary = "📊 **Título**\n\n### 🚨 Punto\n- Incompleto"
        mock_summarize.return_value = invalid_summary

        mock_get.side_effect = [
            resp_mock,
            KeyboardInterrupt("Stop loop"),
        ]

        with patch.dict(
            "os.environ",
            {"TELEGRAM_BOT_TOKEN": "test_token_123", "GOOGLE_API_KEY": "test_key_123"},
        ):
            bot_main()

        # Criterio único del «casi»: el mejor intento SE ENTREGA (no se
        # rechaza), con el aviso de fuera de banda, y el vídeo cuenta
        # como procesado, no como fallido.
        mock_tg_send_long.assert_called_once_with(12345, clean_result(invalid_summary))
        sent_texts = [call.args[1] for call in mock_tg_send.call_args_list]
        self.assertTrue(
            any("banda objetivo" in text for text in sent_texts),
            f"sin aviso de fuera de banda en: {sent_texts}",
        )
        self.assertIn("xyz12345678", bot_mod._processed_ids)
        self.assertNotIn("xyz12345678", bot_mod._failed_ids)

    @patch("src.bot.tg_send")
    def test_telegram_progress_ticker_emits_messages(self, mock_tg_send):
        import time

        from src.bot import TelegramProgressTicker

        mock_tg_send.return_value = True

        with TelegramProgressTicker(chat_id=9999, interval=0.1):
            time.sleep(0.4)

        self.assertGreaterEqual(mock_tg_send.call_count, 2)
        args, _ = mock_tg_send.call_args_list[0]
        self.assertEqual(args[0], 9999)
        self.assertIn("transcurridos", args[1])

    @patch("src.bot.tg_send")
    def test_telegram_progress_ticker_does_not_loop_infinitely(self, mock_tg_send):
        import time

        from src.bot import TelegramProgressTicker

        mock_tg_send.return_value = True

        # With interval 0.05 and max_ticks=4, it terminates after 4 ticks
        with TelegramProgressTicker(chat_id=9999, interval=0.05, max_ticks=4):
            time.sleep(0.4)

        self.assertEqual(mock_tg_send.call_count, 4)


class TestMessageChunkingAndDiscordFormatting(unittest.TestCase):
    """Pruebas de división semántica <= 1980 caracteres para Discord (R4)."""

    def test_chunk_under_1900_chars(self):
        from src.bot import chunk_message

        text = "📊 **Título**\n\n### 🚨 Punto principal\n- Idea 1\n- Idea 2"
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0], text)

    def test_chunk_exact_1900_chars(self):
        from src.bot import chunk_message

        text = "a" * 1900
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 1)
        self.assertEqual(len(chunks[0]), 1900)

    def test_chunk_1901_chars_splits_cleanly(self):
        from src.bot import chunk_message

        part1 = "a" * 1000
        part2 = "b" * 901
        text = f"{part1}\n\n{part2}"
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 2)
        for c in chunks:
            self.assertLessEqual(len(c), 1900)
        self.assertEqual(chunks[0], part1)
        self.assertEqual(chunks[1], part2)

    def test_chunk_splits_at_section_headers(self):
        from src.bot import chunk_message

        section1 = "📊 **Título**\n\n" + "Palabra " * 150
        section2 = "### 🚨 Punto principal\n\n" + "Detalle " * 100
        section3 = "### 💡 Implicaciones\n\n" + "Efecto " * 100
        text = f"{section1}\n\n{section2}\n\n{section3}"
        chunks = chunk_message(text, max_len=1900)
        self.assertGreaterEqual(len(chunks), 2)
        for c in chunks:
            self.assertLessEqual(len(c), 1900)
        self.assertTrue(any(c.startswith(("### 🚨", "### 💡")) for c in chunks[1:]))

    def test_chunk_preserves_code_fences(self):
        from src.bot import chunk_message

        long_code = "```python\n" + ("print('hello world')\n" * 120) + "```"
        chunks = chunk_message(long_code, max_len=1900)
        self.assertGreaterEqual(len(chunks), 2)
        for c in chunks:
            self.assertLessEqual(len(c), 1900)
            self.assertEqual(
                c.count("```") % 2, 0, f"Unbalanced code fences in chunk: {c}"
            )

    def test_chunk_unbroken_long_token(self):
        from src.bot import chunk_message

        long_token = "x" * 2500
        chunks = chunk_message(long_token, max_len=1900)
        self.assertEqual(len(chunks), 2)
        self.assertEqual(len(chunks[0]), 1895)
        self.assertEqual(len(chunks[1]), 605)
        for c in chunks:
            self.assertLessEqual(len(c), 1900)

    @patch("src.bot._tg_post_send")
    def test_tg_send_long_all_messages_under_1980(self, mock_send):
        from src.bot import tg_send_long

        mock_send.return_value = (True, 100)
        long_text = "### Sección\n\n" + ("Información importante. " * 120)
        ok = tg_send_long(12345, long_text)
        self.assertTrue(ok)
        self.assertGreaterEqual(mock_send.call_count, 2)
        for call in mock_send.call_args_list:
            sent_text = call[0][1]
            self.assertLessEqual(len(sent_text), 1980)


class TestProgressTickerInPlace(unittest.TestCase):
    """Pruebas de actualización de progreso in-place vía tg_edit y TelegramProgressTicker (R3)."""

    @patch("requests.post")
    def test_tg_edit_calls_edit_message_text(self, mock_post):
        from src.bot import tg_edit

        mock_resp = MagicMock()
        mock_resp.json.return_value = {"ok": True, "result": {"message_id": 123}}
        mock_post.return_value = mock_resp

        ok = tg_edit(12345, 678, "Nuevo texto", parse_mode="HTML")
        self.assertTrue(ok)
        self.assertIn("editMessageText", mock_post.call_args[0][0])
        payload = mock_post.call_args[1]["json"]
        self.assertEqual(payload["chat_id"], 12345)
        self.assertEqual(payload["message_id"], 678)
        self.assertEqual(payload["text"], "Nuevo texto")

    @patch("requests.post")
    def test_tg_edit_handles_not_modified_error(self, mock_post):
        from src.bot import tg_edit

        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "ok": False,
            "error_code": 400,
            "description": "Bad Request: message is not modified: specified new message content and text are exactly the same as a current content and text of the message",
        }
        mock_post.return_value = mock_resp

        ok = tg_edit(12345, 678, "Texto idéntico")
        self.assertTrue(ok)

    @patch("src.bot.tg_edit")
    def test_progress_ticker_in_place_edit(self, mock_edit):
        from src.bot import TelegramProgressTicker

        mock_edit.return_value = True

        ticker = TelegramProgressTicker(chat_id=12345, message_id=888, interval=10.0)
        res = ticker.tick(elapsed=20, count=1)
        self.assertTrue(res)
        mock_edit.assert_called_once()
        args = mock_edit.call_args[0]
        self.assertEqual(args[0], 12345)
        self.assertEqual(args[1], 888)
        self.assertIn("20s transcurridos", args[2])


class TestModelConfigAndPromptPreservation(unittest.TestCase):
    """Pruebas de configuración de modelo Gemini (R2) y preservación del prompt."""

    def test_gemini_model_configuration(self):
        from src.summarizer import DEFAULT_GEMINI_MODEL, MODELS_TO_TRY

        # Propiedades, no la lista exacta (M-P16): actualizar la cadena
        # de modelos no debe romper el test; su coherencia interna, sí.
        self.assertEqual(MODELS_TO_TRY[0], DEFAULT_GEMINI_MODEL)
        self.assertGreaterEqual(len(MODELS_TO_TRY), 3)
        self.assertEqual(len(set(MODELS_TO_TRY)), len(MODELS_TO_TRY))
        self.assertTrue(all(isinstance(m, str) and m for m in MODELS_TO_TRY))

    def test_prompt_preserves_tuned_structure(self):
        from src.summarizer import SUMMARIZER_PROMPT

        self.assertIn("Act as expert_summarizer", SUMMARIZER_PROMPT)
        self.assertIn("📊 **Descriptive title**", SUMMARIZER_PROMPT)
        self.assertIn("### 🚨 Main point", SUMMARIZER_PROMPT)
        self.assertIn("### 💡 Implications", SUMMARIZER_PROMPT)
        self.assertIn("### 🎯 Conclusion", SUMMARIZER_PROMPT)
        self.assertIn("[Full video](link_placeholder)", SUMMARIZER_PROMPT)
        self.assertIn("VIDEO TRANSCRIPT:" + chr(10) + "{transcript}", SUMMARIZER_PROMPT)
        self.assertIn("VIDEO_URL: {video_url}", SUMMARIZER_PROMPT)
        self.assertIn("{output_language}", SUMMARIZER_PROMPT)

    def test_language_name_mapping(self):
        from src.summarizer import language_name

        self.assertEqual(language_name("es"), "Spanish")
        self.assertEqual(language_name("EN"), "English")
        self.assertEqual(language_name(""), "Spanish")
        self.assertEqual(language_name("xx"), "xx")

    @patch("requests.post")
    def test_output_language_reaches_prompt(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.raise_for_status = MagicMock()
        mock_resp.json.return_value = {
            "candidates": [{"content": {"parts": [{"text": _create_valid_summary()}]}}]
        }
        mock_post.return_value = mock_resp
        call_gemini(
            "Transcript text...",
            "https://youtu.be/test",
            "fake_key",
            output_language="en",
        )
        prompt_text = mock_post.call_args[1]["json"]["contents"][0]["parts"][0]["text"]
        self.assertIn("Write the summary in English", prompt_text)


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""
tests/test_bot_minors.py — Menores del bot de la auditoría (finiquito,
15 dic): M-P1 (el ticker adopta el message_id), M-P2 (tg_send sin
centinela 1), M-P3 (el ticker borra su mensaje de estado al parar) y
M-P6 (chunk_message con max_len <= 0 no se cuelga).
"""

import sys
import unittest
from pathlib import Path
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src import bot


class TestTgSendSentinel(unittest.TestCase):
    def test_missing_message_id_returns_none_not_one(self):
        resp = mock.MagicMock()
        resp.json.return_value = {"ok": True, "result": {}}
        with mock.patch.object(bot.requests, "post", return_value=resp):
            self.assertIsNone(bot.tg_send(1, "hola"))

    def test_int_message_id_is_returned(self):
        resp = mock.MagicMock()
        resp.json.return_value = {"ok": True, "result": {"message_id": 42}}
        with mock.patch.object(bot.requests, "post", return_value=resp):
            self.assertEqual(bot.tg_send(1, "hola"), 42)


class TestTickerAdoptsId(unittest.TestCase):
    def test_first_successful_tick_adopts_id_then_edits(self):
        ticker = bot.TelegramProgressTicker(99, message_id=None, interval=60)
        with (
            mock.patch.object(bot, "tg_send", return_value=777) as mock_send,
            mock.patch.object(bot, "tg_edit", return_value=True) as mock_edit,
        ):
            self.assertTrue(ticker.tick(0, 0))
            self.assertEqual(ticker.message_id, 777)
            self.assertTrue(ticker.tick(10, 1))
        mock_send.assert_called_once()
        mock_edit.assert_called_once_with(99, 777, mock.ANY)

    def test_stop_deletes_status_message(self):
        ticker = bot.TelegramProgressTicker(99, message_id=42, interval=60)
        with mock.patch.object(bot, "tg_delete") as mock_delete:
            ticker.stop()
        mock_delete.assert_called_once_with(99, 42)

    def test_stop_without_id_deletes_nothing(self):
        ticker = bot.TelegramProgressTicker(99, message_id=None, interval=60)
        with mock.patch.object(bot, "tg_delete") as mock_delete:
            ticker.stop()
        mock_delete.assert_not_called()


class TestChunkMessageGuard(unittest.TestCase):
    def test_zero_and_negative_max_len_raise(self):
        for bad in (0, -5):
            with self.assertRaises(ValueError):
                bot.chunk_message("texto", max_len=bad)


if __name__ == "__main__":
    unittest.main()

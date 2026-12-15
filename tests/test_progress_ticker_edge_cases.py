#!/usr/bin/env python3
"""
tests/test_progress_ticker_edge_cases.py — Edge-case tests for the progress ticker (Requirement R3).

Targets:
- TelegramProgressTicker
- tg_send
- tg_edit
"""

import sys
import time
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import requests

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.bot import TelegramProgressTicker, tg_edit, tg_send


def _wait_until(predicate, timeout=5.0, poll=0.005):
    """Poll predicate until it holds or the deadline passes; return its final value.

    Thread-timing tests must wait for the ticker to actually reach the expected
    tick count instead of sleeping a fixed window and asserting exact counts:
    under load the thread may be scheduled late, and stop() then cuts the
    remaining ticks, which made these tests fail intermittently.
    """
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(poll)
    return predicate()


class TestTickerConcurrencyAndLifecycle(unittest.TestCase):
    """Concurrency, lifecycle, and thread-safety tests."""

    def test_rapid_start_stop_cycles(self):
        """Stress-test 50 rapid start-stop cycles to verify no deadlocks, hangs, or thread leaks."""
        for i in range(50):
            ticker = TelegramProgressTicker(
                chat_id=1000 + i, message_id=2000 + i, interval=0.01
            )
            ticker.start()
            self.assertTrue(ticker._thread.is_alive())
            ticker.stop()
            self.assertFalse(ticker._thread.is_alive())

    def test_stop_before_start(self):
        """Calling stop() before start() must be safe and idempotent."""
        ticker = TelegramProgressTicker(chat_id=123, message_id=456, interval=0.1)
        # Should not raise exception
        ticker.stop()
        self.assertIsNone(ticker._thread)

    def test_multiple_stop_calls_idempotent(self):
        """Calling stop() repeatedly must be safe and idempotent."""
        ticker = TelegramProgressTicker(chat_id=123, message_id=456, interval=0.05)
        ticker.start()
        ticker.stop()
        ticker.stop()
        ticker.stop()
        self.assertFalse(ticker._thread.is_alive())

    def test_context_manager_exception_propagation_and_cleanup(self):
        """Exceptions raised inside 'with' block must propagate while guaranteeing ticker thread stops."""
        ticker_ref = None
        with (
            self.assertRaises(ValueError),
            TelegramProgressTicker(
                chat_id=123, message_id=456, interval=0.05
            ) as ticker,
        ):
            ticker_ref = ticker
            self.assertTrue(ticker._thread.is_alive())
            raise ValueError("Simulated pipeline crash inside context manager")

        self.assertIsNotNone(ticker_ref)
        self.assertFalse(ticker_ref._thread.is_alive())

    @patch("src.bot.tg_edit")
    def test_multiple_concurrent_tickers(self, mock_edit):
        """Run 20 concurrent tickers in separate threads without race conditions or cross-talk."""
        mock_edit.return_value = True
        num_tickers = 20
        tickers = []
        for i in range(num_tickers):
            t = TelegramProgressTicker(
                chat_id=10000 + i, message_id=20000 + i, interval=0.02, max_ticks=3
            )
            tickers.append(t)

        for t in tickers:
            t.start()

        # Wait for all tickers to complete their max_ticks and exit on their own
        self.assertTrue(
            _wait_until(lambda: all(not t._thread.is_alive() for t in tickers)),
            "Concurrent tickers did not finish their ticks in time",
        )

        for t in tickers:
            t.stop()
            self.assertFalse(t._thread.is_alive())

        self.assertGreaterEqual(mock_edit.call_count, num_tickers * 2)
        # Verify that calls were made for all different chat_ids
        called_chat_ids = {call[0][0] for call in mock_edit.call_args_list}
        expected_chat_ids = {10000 + i for i in range(num_tickers)}
        self.assertEqual(called_chat_ids, expected_chat_ids)


class TestTickerLongRunningSimulation(unittest.TestCase):
    """Stress-test long running processing (100 ticks / 1000 seconds elapsed)."""

    @patch("src.bot.tg_edit")
    def test_long_running_100_ticks_simulation(self, mock_edit):
        """Simulate 100 ticks with simulated time to verify no 4-tick capping, O(1) state, and correct messaging."""
        mock_edit.return_value = True
        ticker = TelegramProgressTicker(chat_id=8888, message_id=9999, interval=10.0)

        expected_templates = [
            "⚙️ El procesamiento sigue en marcha, generando el resumen...",
            "⚙️ Sigo trabajando en tu resumen, verificando la estructura...",
            "⚙️ Generando detalles y formateando la respuesta...",
            "⚙️ El proceso está tomando un poco más de tiempo de lo habitual, sigo en ello...",
        ]

        # Simulate 100 ticks (10s to 1000s)
        for tick_idx in range(100):
            elapsed = (tick_idx + 1) * 10
            ok = ticker.tick(elapsed=elapsed, count=tick_idx)
            self.assertTrue(ok)

        self.assertEqual(mock_edit.call_count, 100)

        # Verify all 100 calls followed the exact sequence and formatting
        for idx, call in enumerate(mock_edit.call_args_list):
            c_chat_id, c_msg_id, c_text = call[0]
            self.assertEqual(c_chat_id, 8888)
            self.assertEqual(c_msg_id, 9999)

            expected_prefix = expected_templates[idx % len(expected_templates)]
            expected_elapsed = (idx + 1) * 10
            expected_text = f"{expected_prefix} ({expected_elapsed}s transcurridos)"
            self.assertEqual(c_text, expected_text)

    @patch("src.bot.tg_edit")
    def test_ticker_thread_runs_past_4_ticks_without_max_ticks(self, mock_edit):
        """Run ticker thread with fast interval to verify it does not stop at 4 ticks when max_ticks=None."""
        mock_edit.return_value = True
        with TelegramProgressTicker(
            chat_id=777, message_id=888, interval=0.02, max_ticks=None
        ):
            self.assertTrue(
                _wait_until(lambda: mock_edit.call_count > 4),
                f"Ticker was capped at {mock_edit.call_count} ticks!",
            )

        self.assertGreater(
            mock_edit.call_count,
            4,
            f"Ticker was capped at {mock_edit.call_count} ticks!",
        )


class TestNetworkFailureAndResilience(unittest.TestCase):
    """Simulate network faults into tg_edit, tg_send, and TelegramProgressTicker."""

    @patch("requests.post")
    def test_tg_edit_resilience_to_timeout(self, mock_post):
        mock_post.side_effect = requests.exceptions.Timeout(
            "Connection timed out after 15s"
        )
        ok = tg_edit(chat_id=123, message_id=456, text="Status update")
        self.assertFalse(ok)

    @patch("requests.post")
    def test_tg_edit_resilience_to_connection_error(self, mock_post):
        mock_post.side_effect = requests.exceptions.ConnectionError(
            "Failed to resolve api.telegram.org"
        )
        ok = tg_edit(chat_id=123, message_id=456, text="Status update")
        self.assertFalse(ok)

    @patch("requests.post")
    def test_tg_edit_resilience_to_ssl_error(self, mock_post):
        mock_post.side_effect = requests.exceptions.SSLError(
            "SSL certificate verification failed"
        )
        ok = tg_edit(chat_id=123, message_id=456, text="Status update")
        self.assertFalse(ok)

    @patch("requests.post")
    def test_tg_edit_resilience_to_http_500_html_error(self, mock_post):
        """Telegram/Cloudflare returns HTML error page 502/500, resp.json() raises ValueError."""
        mock_resp = MagicMock()
        mock_resp.status_code = 502
        mock_resp.json.side_effect = ValueError(
            "No JSON object could be decoded from HTML response"
        )
        mock_post.return_value = mock_resp

        ok = tg_edit(chat_id=123, message_id=456, text="Status update")
        self.assertFalse(ok)

    @patch("requests.post")
    def test_tg_edit_resilience_to_http_429_rate_limit(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 429
        mock_resp.json.return_value = {
            "ok": False,
            "error_code": 429,
            "description": "Too Many Requests: retry after 9",
            "parameters": {"retry_after": 9},
        }
        mock_post.return_value = mock_resp

        ok = tg_edit(chat_id=123, message_id=456, text="Status update")
        self.assertFalse(ok)

    @patch("requests.post")
    def test_tg_edit_handles_http_400_message_not_modified_variations(self, mock_post):
        """HTTP 400 'message is not modified' in various casings must return True (benign no-op)."""
        variations = [
            "Bad Request: message is not modified: specified new message content and text are exactly the same as a current content and text of the message",
            "BAD REQUEST: MESSAGE IS NOT MODIFIED",
            "message is not modified",
        ]
        for desc in variations:
            mock_resp = MagicMock()
            mock_resp.status_code = 400
            mock_resp.json.return_value = {
                "ok": False,
                "error_code": 400,
                "description": desc,
            }
            mock_post.return_value = mock_resp

            ok = tg_edit(chat_id=123, message_id=456, text="Same text")
            self.assertTrue(ok, f"Failed to handle: {desc}")

    @patch("src.bot.tg_edit")
    def test_ticker_thread_survives_network_errors(self, mock_edit):
        """Verify the background thread in TelegramProgressTicker does NOT crash when tg_edit fails."""
        # First 2 fail with errors, then 3rd succeeds
        mock_edit.side_effect = [False, False, True, True]

        with TelegramProgressTicker(
            chat_id=123, message_id=456, interval=0.02, max_ticks=4
        ):
            self.assertTrue(
                _wait_until(lambda: mock_edit.call_count == 4),
                f"Expected 4 ticks, got {mock_edit.call_count}",
            )

        self.assertEqual(mock_edit.call_count, 4)

    @patch.object(TelegramProgressTicker, "tick")
    def test_ticker_thread_survives_unhandled_exception_in_tick(self, mock_tick):
        """Even if tick() raises an unexpected exception, the loop logs warning and continues."""
        mock_tick.side_effect = [RuntimeError("Unexpected fault"), True, True]

        with TelegramProgressTicker(
            chat_id=123, message_id=456, interval=0.02, max_ticks=3
        ):
            self.assertTrue(
                _wait_until(lambda: mock_tick.call_count == 3),
                f"Expected 3 ticks, got {mock_tick.call_count}",
            )

        self.assertEqual(mock_tick.call_count, 3)


class TestTickerFallbackBehavior(unittest.TestCase):
    """Verify fallback mechanics when message_id is None or changes dynamically."""

    @patch("src.bot.tg_send")
    @patch("src.bot.tg_edit")
    def test_fallback_first_send_adopts_id_then_edits(self, mock_edit, mock_send):
        """Sin message_id: el primer tick envía y ADOPTA el id; los siguientes editan (M-P1)."""
        mock_send.return_value = 5555
        mock_edit.return_value = True
        ticker = TelegramProgressTicker(
            chat_id=999, message_id=None, interval=0.02, max_ticks=2
        )
        ticker.start()
        self.assertTrue(
            _wait_until(lambda: mock_edit.call_count >= 1),
            f"Expected the adopted id to be edited, sends={mock_send.call_count} edits={mock_edit.call_count}",
        )
        ticker.stop()

        self.assertEqual(mock_send.call_count, 1)
        edit_args = mock_edit.call_args_list[0][0]
        self.assertEqual(edit_args[0], 999)
        self.assertEqual(edit_args[1], 5555)

    @patch("src.bot.tg_send")
    @patch("src.bot.tg_edit")
    def test_fallback_resilience_when_tg_send_fails(self, mock_edit, mock_send):
        """When message_id is None and tg_send returns None (fails), ticker survives without crashing."""
        mock_send.return_value = None
        ticker = TelegramProgressTicker(
            chat_id=999, message_id=None, interval=0.02, max_ticks=3
        )
        ticker.start()
        self.assertTrue(
            _wait_until(lambda: mock_send.call_count == 3),
            f"Expected 3 fallback sends, got {mock_send.call_count}",
        )
        ticker.stop()

        self.assertEqual(mock_send.call_count, 3)
        mock_edit.assert_not_called()

    @patch("src.bot.tg_send")
    @patch("src.bot.tg_edit")
    def test_dynamic_assignment_of_message_id(self, mock_edit, mock_send):
        """If message_id is assigned dynamically after creation, ticker seamlessly switches to tg_edit."""
        mock_send.return_value = 1010
        mock_edit.return_value = True

        ticker = TelegramProgressTicker(chat_id=999, message_id=None)
        # Tick 1: None -> tg_send
        ok1 = ticker.tick(elapsed=10, count=0)
        self.assertTrue(ok1)
        mock_send.assert_called_once()
        mock_edit.assert_not_called()

        # Update message_id dynamically
        ticker.message_id = 1010
        # Tick 2: has message_id -> tg_edit
        ok2 = ticker.tick(elapsed=20, count=1)
        self.assertTrue(ok2)
        mock_edit.assert_called_once()
        self.assertEqual(mock_edit.call_args[0][1], 1010)


class TestTgSendRobustness(unittest.TestCase):
    """Edge-case tests for the tg_send return contract."""

    @patch("requests.post")
    def test_tg_send_network_failure_returns_none(self, mock_post):
        mock_post.side_effect = requests.exceptions.Timeout("Timeout")
        res = tg_send(chat_id=123, text="Hello")
        self.assertIsNone(res)

    @patch("requests.post")
    def test_tg_send_malformed_json_returns_none(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.json.side_effect = ValueError("Invalid JSON")
        mock_post.return_value = mock_resp
        res = tg_send(chat_id=123, text="Hello")
        self.assertIsNone(res)

    @patch("requests.post")
    def test_tg_send_ok_with_missing_message_id_returns_none(self, mock_post):
        """Si Telegram devuelve ok sin message_id, tg_send devuelve None (M-P2: fuera el centinela 1)."""
        mock_resp = MagicMock()
        mock_resp.json.return_value = {"ok": True, "result": {}}
        mock_post.return_value = mock_resp
        res = tg_send(chat_id=123, text="Hello")
        self.assertIsNone(res)

    @patch("requests.post")
    def test_tg_send_telegram_api_error_returns_none(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "ok": False,
            "error_code": 403,
            "description": "Forbidden: bot was blocked by the user",
        }
        mock_post.return_value = mock_resp
        res = tg_send(chat_id=123, text="Hello")
        self.assertIsNone(res)


if __name__ == "__main__":
    unittest.main()

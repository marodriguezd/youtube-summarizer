#!/usr/bin/env python3
"""
tests/test_chat_allowlist.py — Lista blanca de chats del bot (auditoría
14-dic, I-P1): parseo de ALLOWED_CHAT_IDS y la puerta chat_allowed.

Sin lista configurada el bot atiende a cualquier chat (compatibilidad,
con aviso al arrancar); con lista, solo los chats que estén en ella —
incluidos los ids negativos de los grupos de Telegram.
"""

import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.bot import chat_allowed, parse_allowed_chat_ids


class TestParseAllowedChatIds(unittest.TestCase):
    def test_unset_or_empty_means_no_list(self):
        self.assertEqual(parse_allowed_chat_ids(None), set())
        self.assertEqual(parse_allowed_chat_ids(""), set())
        self.assertEqual(parse_allowed_chat_ids("  , ; "), set())

    def test_single_and_multiple_ids(self):
        self.assertEqual(parse_allowed_chat_ids("123456789"), {123456789})
        self.assertEqual(parse_allowed_chat_ids("123, -456"), {123, -456})
        self.assertEqual(parse_allowed_chat_ids("123;789"), {123, 789})

    def test_garbage_entries_are_ignored_not_fatal(self):
        self.assertEqual(parse_allowed_chat_ids("abc, 5, 12x"), {5})


class TestChatAllowed(unittest.TestCase):
    def test_no_list_allows_everyone(self):
        self.assertTrue(chat_allowed(111, set()))
        self.assertTrue(chat_allowed(-999, set()))

    def test_list_allows_only_members(self):
        allowed = {111, -222}
        self.assertTrue(chat_allowed(111, allowed))
        self.assertTrue(chat_allowed(-222, allowed))
        self.assertFalse(chat_allowed(333, allowed))
        self.assertFalse(chat_allowed(-111, allowed))


if __name__ == "__main__":
    unittest.main()

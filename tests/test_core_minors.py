#!/usr/bin/env python3
"""
tests/test_core_minors.py — Menores de transcriber/config/i18n de la
auditoría (finiquito, 15 dic): M-P7 (la sesión NoteGPT sustituida se
cierra), M-P8 (hosts y /live/ en extract_video_id), M-P9 (idioma fuera
de prioridad registrado), M-P10 (.env seguro), M-P11 (delete_cred),
M-P14 (el idioma de fichero se lee una vez) y M-P15 (validate_creds).
"""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src import config, i18n, transcriber


class TestExtractVideoIdHosts(unittest.TestCase):
    VID = "dQw4w9WgXcQ"

    def test_new_hosts_and_live(self):
        cases = [
            f"https://music.youtube.com/watch?v={self.VID}",
            f"https://www.youtube-nocookie.com/embed/{self.VID}",
            f"https://www.youtube.com/live/{self.VID}",
        ]
        for url in cases:
            self.assertEqual(transcriber.extract_video_id(url), self.VID, url)

    def test_unknown_host_still_rejected(self):
        self.assertIsNone(
            transcriber.extract_video_id(f"https://example.com/watch?v={self.VID}")
        )


class TestNoteSessionClose(unittest.TestCase):
    def test_replaced_session_is_closed(self):
        old = mock.MagicMock(name="old_session")
        new_resp = mock.MagicMock()
        new_resp.json.return_value = {
            "code": 100000,
            "data": {"access_token": "tok"},
        }
        new_session = mock.MagicMock(name="new_session")
        new_session.post.return_value = new_resp
        with (
            mock.patch.object(transcriber, "NOTE_SESSION", old),
            mock.patch.object(transcriber, "NOTE_TOKEN_TIME", 0),
            mock.patch.object(
                transcriber.requests, "Session", return_value=new_session
            ),
            mock.patch.dict(os.environ, {"NG_EMAIL": "a@b.c", "NG_PASSWORD": "pw"}),
        ):
            self.assertTrue(transcriber.note_login(force=True))
            # Dentro del with: patch.object restaura el valor al salir.
            self.assertIs(transcriber.NOTE_SESSION, new_session)
        old.close.assert_called_once_with()


class TestNoteLanguageLog(unittest.TestCase):
    def test_out_of_priority_language_is_logged(self):
        data = {
            "data": {
                "transcripts": {
                    "pt": {"custom": [{"text": "olá"}], "default": [], "auto": []}
                }
            }
        }
        with self.assertLogs("transcriber", level="WARNING") as cm:
            result = transcriber._parse_note_transcript(data)
        self.assertEqual(result, "olá")
        self.assertTrue(any("pt" in line for line in cm.output))


class ConfigTmpCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.env_path = Path(self._tmp.name) / ".env"
        patcher = mock.patch.object(config, "ENV_PATH", self.env_path)
        patcher.start()
        self.addCleanup(patcher.stop)


class TestEnvFileSafety(ConfigTmpCase):
    def test_newline_value_rejected(self):
        with self.assertRaises(ValueError):
            config.save_creds({"GOOGLE_API_KEY": "abc\nINYECTADA=1"})

    def test_file_created_with_0600(self):
        config.save_creds({"GOOGLE_API_KEY": "secreto123"})
        mode = self.env_path.stat().st_mode & 0o777
        self.assertEqual(mode, 0o600)

    def test_matching_quote_pair_stripped_once(self):
        self.env_path.write_text('GOOGLE_API_KEY="abc"\n', encoding="utf-8")
        self.assertEqual(config._parse_env_file()["GOOGLE_API_KEY"], "abc")

    def test_secret_ending_in_quote_not_corrupted(self):
        self.env_path.write_text("GOOGLE_API_KEY=abc'\n", encoding="utf-8")
        self.assertEqual(config._parse_env_file()["GOOGLE_API_KEY"], "abc'")


class TestDeleteCred(ConfigTmpCase):
    def test_delete_removes_from_file_and_environ(self):
        config.save_creds({"GOOGLE_API_KEY": "secreto123", "NG_EMAIL": "a@b.c"})
        with mock.patch.dict(os.environ, {"GOOGLE_API_KEY": "secreto123"}):
            self.assertTrue(config.delete_cred("GOOGLE_API_KEY"))
            self.assertNotIn("GOOGLE_API_KEY", os.environ)
        data = config._parse_env_file()
        self.assertNotIn("GOOGLE_API_KEY", data)
        self.assertEqual(data["NG_EMAIL"], "a@b.c")

    def test_delete_missing_returns_false(self):
        self.assertFalse(config.delete_cred("NO_EXISTE_ESTA_CLAVE"))


class TestValidateCredsReadable(ConfigTmpCase):
    def test_optional_semantics(self):
        creds = dict.fromkeys(config.FIELDS, "")
        creds["GOOGLE_API_KEY"] = "1234567"  # obligatoria y válida
        creds["TELEGRAM_BOT_TOKEN"] = "1234567"
        result = config.validate_creds(creds)
        self.assertTrue(result["GOOGLE_API_KEY"])
        # Opcional vacía -> None; con 2 caracteres -> False; con 3 -> True
        optional = next(k for k, info in config.FIELDS.items() if not info["required"])
        self.assertIsNone(result[optional])
        creds[optional] = "ab"
        self.assertFalse(config.validate_creds(creds)[optional])
        creds[optional] = "abc"
        self.assertTrue(config.validate_creds(creds)[optional])


class TestFileLanguageCached(unittest.TestCase):
    def test_file_is_read_once(self):
        calls = {"n": 0}

        def fake_get_creds():
            calls["n"] += 1
            return {"UI_LANGUAGE": "de"}

        with (
            mock.patch.dict(os.environ, {}, clear=True),
            mock.patch.object(config, "get_creds", fake_get_creds),
        ):
            i18n._file_language = None
            i18n._file_language_read = False
            self.assertEqual(i18n.current_language(), "de")
            self.assertEqual(i18n.current_language(), "de")
        self.assertEqual(calls["n"], 1)
        i18n._file_language = None
        i18n._file_language_read = False


if __name__ == "__main__":
    unittest.main()

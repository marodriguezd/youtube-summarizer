#!/usr/bin/env python3
"""
tests/test_smoke_modules.py — Red de humo de los módulos sin tests
(auditoría I-P5, decisión de Miguel, 14 dic): daemon, config,
transcriber, pipeline, tui y gui.

No es una batería exhaustiva: es la red mínima para que ningún cambio
futuro rompa estos módulos EN SILENCIO — arranque, carga de config y
lo básico de cada uno, sin red ni pantalla. (pipeline ya tenía sus
tests de entrega en test_pipeline_out_of_band.py y daemon los de
rotación/cola en test_bot_hardening.py; aquí va su humo de arranque.)
"""

import io
import os
import stat
import sys
import tempfile
import types
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src import config, daemon, gui, pipeline, setup_flow, transcriber, tui


class TestConfigSmoke(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.env_path = Path(self._tmp.name) / ".env"
        patcher = mock.patch.object(config, "ENV_PATH", self.env_path)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_parse_missing_file_is_empty(self):
        self.assertEqual(config._parse_env_file(), {})

    def test_save_load_roundtrip_with_0600(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            config.save_creds(
                {"GOOGLE_API_KEY": "AIza-larga", "TELEGRAM_BOT_TOKEN": "123:abc"}
            )
            self.assertEqual(stat.S_IMODE(self.env_path.stat().st_mode), 0o600)
            creds = config.get_creds()
            self.assertEqual(creds["GOOGLE_API_KEY"], "AIza-larga")
            self.assertTrue(config.has_minimum())
            validation = config.validate_creds(creds)
            self.assertTrue(validation["GOOGLE_API_KEY"])
            self.assertIsNone(validation["NG_EMAIL"])  # opcional vacío

    def test_load_env_respects_existing_environ(self):
        self.env_path.write_text('GOOGLE_API_KEY="desde-fichero"\n', encoding="utf-8")
        with mock.patch.dict(os.environ, {"GOOGLE_API_KEY": "desde-entorno"}):
            config.load_env()
            self.assertEqual(os.environ["GOOGLE_API_KEY"], "desde-entorno")
        with mock.patch.dict(os.environ, {}, clear=True):
            config.load_env()
            self.assertEqual(os.environ["GOOGLE_API_KEY"], "desde-fichero")

    def test_parse_ignores_comments_and_empties(self):
        self.env_path.write_text(
            "# comentario\n\nGOOGLE_API_KEY=\nOTRA=valor\n", encoding="utf-8"
        )
        data = config._parse_env_file()
        self.assertNotIn("GOOGLE_API_KEY", data)  # vacío no cuenta
        self.assertEqual(data["OTRA"], "valor")


class _FakeNoteSession:
    """Sesión NoteGPT falsa: login OK y transcripción con tracks es>custom."""

    def __init__(self):
        self.headers = {}
        self.posts = 0

    def post(self, url, json=None, timeout=None):
        self.posts += 1
        resp = mock.MagicMock()
        resp.json.return_value = {"code": 100000, "data": {"access_token": "tok"}}
        return resp

    def get(self, url, params=None, timeout=None):
        resp = mock.MagicMock()
        resp.json.return_value = {
            "code": 100000,
            "data": {
                "transcripts": {
                    "en": {"custom": [{"text": "Hello"}]},
                    "es": {"custom": [{"text": "Hola"}, {"text": "mundo"}]},
                }
            },
        }
        return resp


class TestTranscriberSmoke(unittest.TestCase):
    def setUp(self):
        transcriber.NOTE_SESSION = None
        transcriber.NOTE_TOKEN_TIME = 0
        self.addCleanup(setattr, transcriber, "NOTE_SESSION", None)
        self.addCleanup(setattr, transcriber, "NOTE_TOKEN_TIME", 0)

    def test_extract_video_id_forms(self):
        cases = {
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ": "dQw4w9WgXcQ",
            "mira https://youtu.be/dQw4w9WgXcQ?t=3 esto": "dQw4w9WgXcQ",
            "https://www.youtube.com/shorts/dQw4w9WgXcQ": "dQw4w9WgXcQ",
            "https://example.com/watch?v=dQw4w9WgXcQ": None,
            "sin url alguna": None,
        }
        for text, expected in cases.items():
            self.assertEqual(transcriber.extract_video_id(text), expected, text)

    def test_login_without_credentials_is_false(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertFalse(transcriber.note_login())

    def test_login_caches_session_and_transcript_parses(self):
        fake = _FakeNoteSession()
        env = {"NG_EMAIL": "u@e.com", "NG_PASSWORD": "secret"}
        with (
            mock.patch.dict(os.environ, env, clear=True),
            mock.patch.object(transcriber.requests, "Session", return_value=fake),
        ):
            self.assertTrue(transcriber.note_login())
            self.assertTrue(transcriber.note_login())  # caché TTL: sin 2º POST
            self.assertEqual(fake.posts, 1)
            # Prioridad de idioma: es antes que en; track custom primero.
            self.assertEqual(transcriber.fetch_transcript("dQw4w9WgXcQ"), "Hola mundo")

    def test_youtube_fallback_when_notegpt_unavailable(self):
        class _Transcript:
            def fetch(self):
                return [{"text": "Hola"}, {"text": "mundo"}]

        class _List:
            def find_transcript(self, langs):
                return _Transcript()

        fake_module = types.ModuleType("youtube_transcript_api")
        fake_module.YouTubeTranscriptApi = lambda: mock.Mock(list=lambda _vid: _List())
        with (
            mock.patch.object(transcriber, "note_login", return_value=False),
            mock.patch.dict(sys.modules, {"youtube_transcript_api": fake_module}),
        ):
            self.assertEqual(transcriber.fetch_transcript("dQw4w9WgXcQ"), "Hola mundo")


class TestDaemonSmoke(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        root = Path(self._tmp.name)
        for name, value in (
            ("PID_FILE", root / ".bot.pid"),
            ("LOCK_FILE", root / ".bot-start.lock"),
            ("BOT_LOG", root / "logs" / "bot.log"),
            ("LOG_DIR", root / "logs"),
        ):
            patcher = mock.patch.object(daemon, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = mock.patch.object(daemon, "load_env", lambda: None)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.pid_file = root / ".bot.pid"
        self.log_file = root / "logs" / "bot.log"

    def test_start_writes_pid_and_stop_cleans_up(self):
        fake_proc = mock.Mock(pid=4321)
        out = io.StringIO()
        with (
            mock.patch.object(daemon, "_launch_bot", return_value=fake_proc),
            mock.patch.object(daemon, "_wait_for_healthy", return_value=True),
            redirect_stdout(out),
        ):
            daemon.start()
        self.assertEqual(self.pid_file.read_text(encoding="utf-8"), "4321")

        with (
            mock.patch.object(daemon, "_is_running", return_value=False),
            mock.patch.object(daemon, "_kill_process", lambda _pid: None),
            mock.patch("time.sleep", lambda _s: None),
            redirect_stdout(out),
        ):
            daemon.stop()
        self.assertFalse(self.pid_file.exists())

    def test_status_and_stop_without_pid_file(self):
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertFalse(daemon.status())
            daemon.stop()  # no debe lanzar
        self.assertTrue(out.getvalue().strip())

    def test_logs_prints_tail(self):
        self.log_file.parent.mkdir(parents=True)
        lines = [f"línea {i}" for i in range(50)]
        self.log_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
        out = io.StringIO()
        with redirect_stdout(out):
            daemon.logs(5)
        text = out.getvalue()
        self.assertIn("línea 49", text)
        self.assertNotIn("línea 10", text)


class TestPipelineSmoke(unittest.TestCase):
    def _run_expecting_exit(self, **patches):
        with (
            mock.patch.object(pipeline, "load_env", lambda: None),
            mock.patch.object(pipeline, "note_login", lambda: None),
            redirect_stderr(io.StringIO()),
            self.assertRaises(SystemExit) as ctx,
        ):
            pipeline.run_pipeline("https://youtu.be/xyz12345678")
        return ctx.exception.code

    def test_no_api_key_exits_1(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(self._run_expecting_exit(), 1)

    def test_no_transcript_exits_1(self):
        with (
            mock.patch.dict(os.environ, {"GOOGLE_API_KEY": "k"}),
            mock.patch.object(pipeline, "fetch_transcript", lambda _vid: None),
        ):
            self.assertEqual(self._run_expecting_exit(), 1)


class TestTuiSmoke(unittest.TestCase):
    def test_color_and_status_helpers(self):
        self.assertIn("texto", tui._green("texto"))
        self.assertIn("OK", tui._status_icon(True, True))
        self.assertIn("--", tui._status_icon(False, True))
        self.assertIn("opcional", tui._status_icon(None, False))

    def test_menu_exits_with_option_5(self):
        out = io.StringIO()
        with (
            mock.patch.object(tui, "_input", return_value="5"),
            mock.patch.object(tui, "_clear", lambda: None),
            redirect_stdout(out),
        ):
            tui.run_tui_setup()  # debe volver, no colgarse
        self.assertIn("Configuración", out.getvalue())


class TestSetupFlowSmoke(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.env_path = Path(self._tmp.name) / ".env"
        patcher = mock.patch.object(config, "ENV_PATH", self.env_path)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_partition_results(self):
        results = {"A": True, "B": False, "C": None, "D": False}
        missing, optional = setup_flow.partition_results(results)
        self.assertEqual(missing, ["B", "D"])
        self.assertEqual(optional, ["C"])

    def test_attempt_save_rejects_missing_and_saves_valid(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            missing = setup_flow.attempt_save({"GOOGLE_API_KEY": "AIza-larga"}, {})
            self.assertEqual(missing, ["TELEGRAM_BOT_TOKEN"])
            self.assertFalse(self.env_path.exists())
            saved = setup_flow.attempt_save(
                {"GOOGLE_API_KEY": "AIza-larga", "TELEGRAM_BOT_TOKEN": "123:abc"},
                {},
            )
            self.assertEqual(saved, [])
            self.assertEqual(config.get_creds()["TELEGRAM_BOT_TOKEN"], "123:abc")


class TestGuiSmoke(unittest.TestCase):
    def test_module_imports(self):
        self.assertTrue(callable(gui.run_gui_setup))

    def test_without_tkinter_returns_false(self):
        err = io.StringIO()
        with (
            mock.patch.dict(sys.modules, {"tkinter": None}),
            redirect_stderr(err),
        ):
            self.assertFalse(gui.run_gui_setup())
        self.assertTrue(err.getvalue().strip())


if __name__ == "__main__":
    unittest.main()

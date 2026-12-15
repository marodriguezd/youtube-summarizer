#!/usr/bin/env python3
"""
tests/test_daemon_minors.py — Menores del daemon de la auditoría
(finiquito, 15 dic): M-P4 (el health-check ignora el «Bot iniciado»
de la ejecución anterior) y M-P5 (PID reutilizado exige «-m src.bot»,
stop() verifica la muerte tras SIGKILL, start() con lock).
"""

import io
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src import daemon


class DaemonTmpCase(unittest.TestCase):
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
        self.pid_file = root / ".bot.pid"
        self.lock_file = root / ".bot-start.lock"
        self.log_file = root / "logs" / "bot.log"
        self.log_file.parent.mkdir(parents=True)


class TestCmdlineIsBot(unittest.TestCase):
    def test_accepts_module_launch(self):
        self.assertTrue(daemon._cmdline_is_bot(["/venv/bin/python", "-m", "src.bot"]))

    def test_rejects_other_python_processes(self):
        self.assertFalse(daemon._cmdline_is_bot(["python", "-m", "unittest"]))
        self.assertFalse(daemon._cmdline_is_bot(["python", "manage.py"]))
        self.assertFalse(daemon._cmdline_is_bot(["python"]))
        self.assertFalse(daemon._cmdline_is_bot([]))


class TestHealthyIgnoresPreviousRun(DaemonTmpCase):
    def test_old_marker_does_not_count(self):
        self.log_file.write_text("Bot iniciado\n", encoding="utf-8")
        size = self.log_file.stat().st_size
        with (
            mock.patch.object(daemon, "_is_running", return_value=True),
            mock.patch.object(daemon, "HEALTH_CHECK_TIMEOUT", 0.2),
            mock.patch.object(daemon, "HEALTH_CHECK_INTERVAL", 0.01),
        ):
            self.assertFalse(daemon._wait_for_healthy(1234, min_offset=size))

    def test_fresh_marker_counts(self):
        self.log_file.write_text("ruido previo\n", encoding="utf-8")
        size = self.log_file.stat().st_size
        with open(self.log_file, "a", encoding="utf-8") as f:
            f.write("Bot iniciado\n")
        with mock.patch.object(daemon, "_is_running", return_value=True):
            self.assertTrue(daemon._wait_for_healthy(1234, min_offset=size))


class TestStopVerifiesDeath(DaemonTmpCase):
    def _write_pid(self):
        self.pid_file.write_text("4321", encoding="utf-8")

    def test_still_alive_keeps_pid_and_reports(self):
        self._write_pid()
        out = io.StringIO()
        with (
            mock.patch.object(daemon, "_kill_process", lambda _pid: None),
            mock.patch.object(daemon, "_is_running", return_value=True),
            mock.patch.object(daemon.os, "kill", lambda *_a: None),
            mock.patch("time.sleep", lambda _s: None),
            redirect_stdout(out),
        ):
            daemon.stop()
        self.assertTrue(self.pid_file.exists())
        self.assertIn("4321", out.getvalue())

    def test_death_after_sigkill_cleans_up(self):
        self._write_pid()
        states = iter([True, False])
        out = io.StringIO()
        with (
            mock.patch.object(daemon, "_kill_process", lambda _pid: None),
            mock.patch.object(
                daemon, "_is_running", side_effect=lambda _pid: next(states, False)
            ),
            mock.patch.object(daemon.os, "kill", lambda *_a: None),
            mock.patch("time.sleep", lambda _s: None),
            redirect_stdout(out),
        ):
            daemon.stop()
        self.assertFalse(self.pid_file.exists())


class TestStartLock(DaemonTmpCase):
    def test_second_start_is_refused(self):
        self.lock_file.write_text(str(999999), encoding="utf-8")
        out = io.StringIO()
        with (
            mock.patch.object(daemon, "load_env", lambda: None),
            mock.patch.object(daemon.os, "kill", lambda *_a: None),  # dueño «vivo»
            mock.patch.object(daemon, "_launch_bot") as mock_launch,
            redirect_stdout(out),
        ):
            daemon.start()
        mock_launch.assert_not_called()

    def test_orphan_lock_is_stolen(self):
        self.lock_file.write_text("999999", encoding="utf-8")

        def dead_kill(_pid, _sig):
            raise ProcessLookupError

        fake_proc = mock.Mock(pid=4321)
        with (
            mock.patch.object(daemon, "load_env", lambda: None),
            mock.patch.object(daemon.os, "kill", dead_kill),
            mock.patch.object(daemon, "_launch_bot", return_value=fake_proc),
            mock.patch.object(daemon, "_wait_for_healthy", return_value=True),
            redirect_stdout(io.StringIO()),
        ):
            daemon.start()
        self.assertEqual(self.pid_file.read_text(encoding="utf-8"), "4321")
        self.assertFalse(self.lock_file.exists())


if __name__ == "__main__":
    unittest.main()

"""
daemon.py — Gestor de procesos en segundo plano (multiplataforma).
Inicia, detiene, monitorea y verifica el estado del bot.
Funciona en Linux, macOS y Windows.
"""

import os
import signal
import subprocess
import sys
import time
from contextlib import suppress

try:
    from .config import get_env_path, load_env
    from .i18n import t
except ImportError:
    from src.config import get_env_path, load_env
    from src.i18n import t

PID_FILE = get_env_path().parent / ".bot.pid"
LOG_DIR = get_env_path().parent / "logs"
BOT_LOG = LOG_DIR / "bot.log"

# Rotación del log (auditoría I-P4): bot.log crecía sin cota. Al arrancar,
# si supera LOG_MAX_BYTES se rota conservando LOG_BACKUPS copias.
LOG_MAX_BYTES = 5 * 1024 * 1024
LOG_BACKUPS = 3


def _rotate_log() -> None:
    """Rota bot.log si supera LOG_MAX_BYTES: .1 → .2 → .3 y fuera la más vieja.

    Se llama solo con el bot parado (arranque o reinicio del watchdog),
    cuando nadie tiene el fichero abierto. Nunca debe impedir arrancar.
    """
    try:
        if not BOT_LOG.exists() or BOT_LOG.stat().st_size < LOG_MAX_BYTES:
            return
        BOT_LOG.with_name(f"{BOT_LOG.name}.{LOG_BACKUPS}").unlink(missing_ok=True)
        for i in range(LOG_BACKUPS - 1, 0, -1):
            src = BOT_LOG.with_name(f"{BOT_LOG.name}.{i}")
            if src.exists():
                src.rename(BOT_LOG.with_name(f"{BOT_LOG.name}.{i + 1}"))
        BOT_LOG.rename(BOT_LOG.with_name(f"{BOT_LOG.name}.1"))
    except OSError:
        pass


PROJECT_ROOT = get_env_path().parent

# Health-check: tras lanzar el bot, esperamos hasta que escriba "Bot iniciado" al log
# Y que su proceso siga vivo para evitar falsos positivos cuando el bot ya murió.
HEALTH_CHECK_TIMEOUT = 30  # segundos máximos
HEALTH_CHECK_INTERVAL = 1  # cada cuánto re-leer el log


def _is_running(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError, OSError:
        return False

    # Extra check for Linux to avoid false positives with stale PIDs reused by other processes
    if sys.platform.startswith("linux"):
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as f:
                cmdline = f.read().split(b"\x00")
                if not any(b"python" in arg or b"src.bot" in arg for arg in cmdline):
                    return False
        except Exception:
            pass

    return True


def _launch_bot(log_file) -> subprocess.Popen:
    """Lanza el bot como módulo (-m src.bot) desde la raíz del proyecto."""
    # Usar explícitamente el Python del entorno de uv (.venv) para que las
    # dependencias estén disponibles
    venv_python = str(PROJECT_ROOT / ".venv" / "bin" / "python")
    if not os.path.isfile(venv_python):
        # Fallback a sys.executable si no hay .venv
        venv_python = sys.executable
    return subprocess.Popen(
        [venv_python, "-m", "src.bot"],
        cwd=str(PROJECT_ROOT),
        stdout=log_file,
        stderr=subprocess.STDOUT,
        stdin=subprocess.DEVNULL,
        start_new_session=True,
    )


def _wait_for_healthy(pid: int) -> bool:
    """
    Espera hasta que el bot haya escrito 'Bot iniciado' al log Y su proceso siga vivo.
    Devuelve True SOLO si ambas condiciones se cumplen dentro de HEALTH_CHECK_TIMEOUT.
    Re-check tras cada lectura de log para evitar race condition (print → crash inmediato).
    """
    deadline = time.time() + HEALTH_CHECK_TIMEOUT
    while time.time() < deadline:
        if not _is_running(pid):
            return False
        try:
            # Seek al final del log (no cargar entero en RAM — puede ser grande).
            tail_size = 4096  # 4 KB bastan para encontrar "Bot iniciado"
            with open(BOT_LOG, "rb") as f:
                f.seek(0, os.SEEK_END)
                size = f.tell()
                # Leer desde el inicio si el log tiene menos de 4KB para evitar leer EOF
                f.seek(max(0, size - tail_size))
                tail = f.read().decode("utf-8", errors="replace")
            # El re-check de _is_running cubre la race condition tras la señal.
            if "Bot iniciado" in tail and _is_running(pid):
                return True
        except FileNotFoundError:
            pass
        except Exception:
            pass
        time.sleep(HEALTH_CHECK_INTERVAL)
    return False  # timeout sin señal de ready + proceso vivo


def _kill_process(pid: int):
    """Envía señal de parada al proceso."""
    try:
        if os.name == "nt":
            os.kill(pid, signal.CTRL_BREAK_EVENT)
        else:
            os.kill(pid, signal.SIGTERM)
    except ProcessLookupError, PermissionError:
        pass
    except Exception as e:
        print(t("daemon.kill_error", pid=pid, error=e))


def start():
    """Arranca el bot en segundo plano."""
    load_env()
    if PID_FILE.exists():
        with open(PID_FILE) as f:
            pid = f.read().strip()
        if pid and pid.isdigit() and _is_running(int(pid)):
            print(t("daemon.already_running", pid=pid))
            return

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    _rotate_log()

    with open(BOT_LOG, "a") as log:
        log.write(f"\n--- Inicio {time.ctime()} ---\n")
        proc = _launch_bot(log)

    with open(PID_FILE, "w") as f:
        f.write(str(proc.pid))

    if _wait_for_healthy(proc.pid):
        print(t("daemon.started", pid=proc.pid))
        print(t("daemon.log_line", path=BOT_LOG))
    else:
        print(t("daemon.failed_start", timeout=HEALTH_CHECK_TIMEOUT))
        print(t("daemon.check_log", path=BOT_LOG))
        _kill_process(proc.pid)  # kill ANTES del unlink (evita carrera)
        PID_FILE.unlink(missing_ok=True)


def run_forever():
    """Lanza el bot con watchdog: lo reinicia automáticamente si falla.
    Corre en primer plano (ideal para systemd, docker, supervisord)."""
    load_env()
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    print(t("daemon.watchdog_active"))
    print(t("daemon.log_line", path=BOT_LOG))
    print(t("daemon.watchdog_ctrl_c"))

    first = True
    while True:
        _rotate_log()
        if not first:
            print(t("daemon.retrying"))
            for i in range(5, 0, -1):
                print(t("daemon.countdown", n=i))
                time.sleep(1)
        first = False

        with open(BOT_LOG, "a") as log:
            log.write(f"\n--- Watchdog: inicio {time.ctime()} ---\n")
            proc = _launch_bot(log)

        print(t("daemon.bot_started", pid=proc.pid))
        proc.wait()

        if proc.returncode == 0:
            print(t("daemon.bot_finished_ok", pid=proc.pid))
            break
        print(t("daemon.bot_finished_code", code=proc.returncode))


def stop():
    """Detiene el bot en segundo plano."""
    if not PID_FILE.exists():
        print(t("daemon.not_running"))
        return

    with open(PID_FILE) as f:
        pid = f.read().strip()

    if not pid or not pid.isdigit():
        PID_FILE.unlink(missing_ok=True)
        print(t("daemon.invalid_pid"))
        return

    pid = int(pid)
    _kill_process(pid)
    time.sleep(1)

    # Forzar si sigue vivo
    if _is_running(pid):
        with suppress(Exception):
            os.kill(pid, signal.SIGKILL if os.name != "nt" else signal.SIGTERM)

    PID_FILE.unlink(missing_ok=True)
    print(t("daemon.stopped", pid=pid))


def status():
    """Muestra el estado del bot."""
    if not PID_FILE.exists():
        print(t("daemon.status_not_running"))
        return False

    with open(PID_FILE) as f:
        pid = f.read().strip()

    if not pid or not pid.isdigit():
        PID_FILE.unlink(missing_ok=True)
        print(t("daemon.status_invalid_pid"))
        return False

    if _is_running(int(pid)):
        print(t("daemon.status_running", pid=pid))
        if BOT_LOG.exists():
            size = BOT_LOG.stat().st_size
            print(t("daemon.status_log", path=BOT_LOG, size=_fmt_size(size)))
        return True
    else:
        print(t("daemon.status_stale"))
        PID_FILE.unlink(missing_ok=True)
        return False


def _tail_lines(path, count: int) -> list[str]:
    """Últimas `count` líneas sin cargar el fichero entero en RAM
    (auditoría I-P4): se lee hacia atrás en bloques de 64 KB hasta
    juntar suficientes saltos de línea."""
    block = 65536
    with open(path, "rb") as f:
        f.seek(0, os.SEEK_END)
        pos = f.tell()
        data = b""
        newlines = 0
        while pos > 0 and newlines <= count:
            step = min(block, pos)
            pos -= step
            f.seek(pos)
            chunk = f.read(step)
            data = chunk + data
            newlines += chunk.count(b"\n")
    return data.decode("utf-8", errors="replace").splitlines()[-count:]


def logs(lines: int = 30):
    """Muestra las últimas líneas del log."""
    if not BOT_LOG.exists():
        print(t("daemon.no_log"))
        return
    tail = _tail_lines(BOT_LOG, lines)
    print(t("daemon.logs_header", count=len(tail), path=BOT_LOG))
    for line in tail:
        print(line)


def _fmt_size(bytes_: int) -> str:
    if bytes_ < 1024:
        return f"{bytes_} B"
    elif bytes_ < 1024**2:
        return f"{bytes_ / 1024:.1f} KB"
    else:
        return f"{bytes_ / 1024**2:.1f} MB"

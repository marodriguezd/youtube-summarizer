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
LOCK_FILE = get_env_path().parent / ".bot-start.lock"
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
                args = [
                    a.decode("utf-8", "replace") for a in f.read().split(b"\x00") if a
                ]
            # PID reutilizado (M-P5): solo es EL bot si su cmdline es
            # «python -m src.bot»; antes bastaba cualquier proceso python.
            if not _cmdline_is_bot(args):
                return False
        except Exception:
            pass

    return True


def _cmdline_is_bot(args: list[str]) -> bool:
    """True si la línea de comandos es la del bot: «… -m src.bot …»."""
    return any(
        args[i] == "-m" and args[i + 1] == "src.bot" for i in range(len(args) - 1)
    )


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


def _wait_for_healthy(pid: int, min_offset: int = 0) -> bool:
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
            # Solo lo escrito por ESTA ejecución (M-P4): leer desde el
            # offset previo al lanzamiento; el «Bot iniciado» de la
            # ejecución anterior daba falsos sanos. Lectura acotada.
            with open(BOT_LOG, "rb") as f:
                f.seek(min_offset)
                fresh = f.read(262144).decode("utf-8", errors="replace")
            # El re-check de _is_running cubre la race condition tras la señal.
            if "Bot iniciado" in fresh and _is_running(pid):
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


def _acquire_start_lock() -> int | None:
    """Crea el lock de arranque (O_EXCL) y devuelve su fd, o None si
    otro arranque sigue en curso. Un lock cuyo dueño murió se roba."""
    for _attempt in range(2):
        try:
            fd = os.open(LOCK_FILE, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, str(os.getpid()).encode())
            return fd
        except FileExistsError:
            try:
                owner = int(LOCK_FILE.read_text(encoding="utf-8").strip())
                os.kill(owner, 0)
                return None  # el dueño vive: arranque en curso de verdad
            except ValueError, ProcessLookupError, OSError:
                LOCK_FILE.unlink(missing_ok=True)  # lock huérfano: robarlo
    return None


def start():
    """Arranca el bot en segundo plano."""
    load_env()
    # Lock de arranque (M-P5): dos start() simultáneos lanzaban dos bots.
    lock_fd = _acquire_start_lock()
    if lock_fd is None:
        print(t("daemon.start_locked"))
        return
    try:
        _start_inner()
    finally:
        os.close(lock_fd)
        LOCK_FILE.unlink(missing_ok=True)


def _start_inner():
    if PID_FILE.exists():
        with open(PID_FILE) as f:
            pid = f.read().strip()
        if pid and pid.isdigit() and _is_running(int(pid)):
            print(t("daemon.already_running", pid=pid))
            return

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    _rotate_log()
    # Offset previo al lanzamiento para el health-check (M-P4).
    pre_offset = BOT_LOG.stat().st_size if BOT_LOG.exists() else 0

    with open(BOT_LOG, "a") as log:
        log.write(f"\n--- Inicio {time.ctime()} ---\n")
        proc = _launch_bot(log)

    with open(PID_FILE, "w") as f:
        f.write(str(proc.pid))

    if _wait_for_healthy(proc.pid, pre_offset):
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

    # Verificar la muerte antes de darlo por detenido (M-P5): antes se
    # borraba el PID y se anunciaba la parada sin comprobarla.
    deadline = time.time() + 3
    while _is_running(pid) and time.time() < deadline:
        time.sleep(0.2)
    if _is_running(pid):
        print(t("daemon.stop_failed", pid=pid))
        return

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

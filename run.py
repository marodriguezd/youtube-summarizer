#!/usr/bin/env python3
"""
run.py — Punto de entrada unificado multiplataforma.

Uso:
  python run.py                        Menú interactivo
  python run.py setup                  Configuración inicial (auto: TUI/GUI)
  python run.py setup --tui            Forzar terminal
  python run.py setup --gui            Forzar interfaz gráfica
  python run.py bot                    Arrancar bot (primer plano)
  python run.py start                  Arrancar bot (segundo plano)
  python run.py stop                   Detener bot
  python run.py restart                Reiniciar bot
  python run.py status                 Estado del bot
  python run.py logs                   Ver últimas líneas del log
  python run.py forever                Watchdog: reinicio automático en fallo
  python run.py pipeline <url>         Transcribir y resumir un video
  python run.py pipeline <url> -o arch  Guardar resumen a archivo
"""

import argparse
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).parent
sys.path.insert(0, str(PROJECT_ROOT))


def main():
    from src.i18n import t

    parser = argparse.ArgumentParser(
        description=t("run.description"),
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=t("run.epilog"),
    )
    subparsers = parser.add_subparsers(dest="command")

    p_setup = subparsers.add_parser("setup", help=t("run.setup.help"))
    p_setup_mode = p_setup.add_mutually_exclusive_group()
    p_setup_mode.add_argument("--tui", action="store_true", help=t("run.setup.tui"))
    p_setup_mode.add_argument("--gui", action="store_true", help=t("run.setup.gui"))

    subparsers.add_parser("bot", help=t("run.bot.help"))
    subparsers.add_parser("start", help=t("run.start.help"))
    subparsers.add_parser("stop", help=t("run.stop.help"))
    subparsers.add_parser("restart", help=t("run.restart.help"))
    subparsers.add_parser("status", help=t("run.status.help"))
    subparsers.add_parser("logs", help=t("run.logs.help"))
    subparsers.add_parser("forever", help=t("run.forever.help"))

    p_pipe = subparsers.add_parser("pipeline", help=t("run.pipeline.help"))
    p_pipe.add_argument("url", help=t("run.pipeline.url"))
    p_pipe.add_argument("-o", "--output", default=None, help=t("run.pipeline.output"))

    args = parser.parse_args()

    if args.command is None:
        _show_menu()
    elif args.command == "setup":
        _run_setup(tui=args.tui, gui=args.gui)
    elif args.command == "bot":
        _run_bot()
    elif args.command == "start":
        _run_start()
    elif args.command == "stop":
        _run_stop()
    elif args.command == "restart":
        _run_stop()
        _run_start()
    elif args.command == "status":
        _run_status()
    elif args.command == "logs":
        _run_logs()
    elif args.command == "forever":
        _run_forever()
    elif args.command == "pipeline":
        _run_pipeline(args.url, args.output)


def _show_menu():
    from src.tui import show_main_menu

    show_main_menu()


def _run_setup(tui=False, gui=False):
    if gui:
        from src.gui import run_gui_setup

        run_gui_setup()
    elif tui:
        from src.tui import run_tui_setup

        run_tui_setup()
    else:
        try:
            from src.gui import run_gui_setup

            # Si la GUI no está disponible (tkinter ausente o sin DISPLAY),
            # run_gui_setup() devuelve False SIN lanzar excepción. Detectamos
            # ese caso y lo forzamos al except común para que caiga a TUI.
            if not run_gui_setup():
                raise RuntimeError(
                    "GUI setup returned False (tkinter no disponible); se fuerza fallback a TUI"
                )
        except Exception:
            from src.tui import run_tui_setup

            run_tui_setup()


def _run_bot():
    from src.config import has_minimum
    from src.i18n import t

    if not has_minimum():
        print(t("run.configure_first"))
        sys.exit(1)
    from src.bot import main

    main()


def _run_start():
    from src.config import has_minimum
    from src.i18n import t

    if not has_minimum():
        print(t("run.configure_first"))
        sys.exit(1)
    from src.daemon import start

    start()


def _run_stop():
    from src.daemon import stop

    stop()


def _run_status():
    from src.daemon import status as daemon_status

    if not daemon_status():
        sys.exit(1)


def _run_logs():
    from src.daemon import logs

    logs()


def _run_forever():
    from src.daemon import run_forever

    run_forever()


def _run_pipeline(url, output):
    from src.pipeline import run_pipeline

    run_pipeline(url, output)


if __name__ == "__main__":
    main()

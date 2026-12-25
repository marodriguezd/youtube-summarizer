"""
tui.py — Asistente de configuración por terminal (TUI).
Funciona sin dependencias externas. Usa ANSI colores si el terminal lo soporta.
"""

import os
import sys

try:
    from .config import (
        FIELDS,
        delete_cred,
        get_creds,
        has_minimum,
        save_creds,
        validate_creds,
    )
    from .i18n import t
    from .setup_flow import partition_results
except ImportError:
    from src.config import (
        FIELDS,
        delete_cred,
        get_creds,
        has_minimum,
        save_creds,
        validate_creds,
    )
    from src.i18n import t
    from src.setup_flow import partition_results


def _c():
    """Detecta si el terminal soporta color."""
    if os.name == "nt":
        try:
            import ctypes

            kernel32 = ctypes.windll.kernel32
            kernel32.SetConsoleMode(kernel32.GetStdHandle(-11), 7)
            return True
        except Exception:
            return False
    return os.getenv("TERM") is not None or os.getenv("ANSICON") is not None


_USE_COLOR: bool | None = None


def _use_color() -> bool:
    global _USE_COLOR
    if _USE_COLOR is None:
        _USE_COLOR = _c()
    return _USE_COLOR


def _green(s):
    return f"\033[92m{s}\033[0m" if _use_color() else s


def _red(s):
    return f"\033[91m{s}\033[0m" if _use_color() else s


def _yellow(s):
    return f"\033[93m{s}\033[0m" if _use_color() else s


def _cyan(s):
    return f"\033[96m{s}\033[0m" if _use_color() else s


def _bold(s):
    return f"\033[1m{s}\033[0m" if _use_color() else s


def _input(prompt):
    try:
        return input(prompt).strip()
    except EOFError, KeyboardInterrupt:
        print()
        return ""


def _clear():
    os.system("cls" if os.name == "nt" else "clear")


def _header(title):
    width = 56
    print()
    print(_bold("=" * width))
    print(_bold(f"   {title}"))
    print(_bold("=" * width))
    print()


def _status_icon(value, required):
    if required:
        return _green("OK") if value else _red("--")
    else:
        return _green("OK") if value else _yellow(t("common.optional"))


def _show_status():
    creds = get_creds()
    validation = validate_creds(creds)
    print(t("tui.status.current"))
    for key in FIELDS:
        info = FIELDS[key]
        val = creds.get(key, "")
        status = validation.get(key)
        icon = _status_icon(status, info["required"])
        # Máscara constante (M-P12): antes se mostraban 8 caracteres
        # del secreto, y el prefijo de un token de Telegram lo identifica.
        masked = "••••••••" if val and info["secret"] else val
        label = f"{key:25s}"
        print(f"    {label} {icon}  {masked if val else _red(t('tui.status.empty'))}")
    print()


def run_tui_setup():
    """Asistente interactivo de configuración por terminal."""
    while True:
        _clear()
        _header(t("tui.setup.title"))
        _show_status()

        print(t("tui.menu.options"))
        print(t("tui.menu.configure_one"))
        print(t("tui.menu.configure_all"))
        print(t("tui.menu.validate"))
        print(t("tui.menu.help"))
        print(t("tui.menu.back"))
        print()
        op = _input(t("tui.menu.select"))

        if op == "1":
            _configure_one()
        elif op == "2":
            _configure_all()
        elif op == "3":
            _validate()
        elif op == "4":
            _show_help()
        elif op == "5":
            break
        else:
            print(_red(t("tui.invalid_option_nl")))
            _input(t("common.press_enter_continue"))


def _configure_one():
    creds = get_creds()
    keys = list(FIELDS.keys())
    while True:
        _clear()
        _header(t("tui.configure_var.title"))
        for i, key in enumerate(keys, 1):
            info = FIELDS[key]
            val = creds.get(key, "")
            icon = _green("✓") if val else _red("✗")
            req = _red("*") if info["required"] else ""
            print(f"    [{i}] {key:25s} {icon} {req}")
        print(t("tui.back_item", n=len(keys) + 1))
        print()
        op = _input(t("tui.select_range", n=len(keys) + 1))
        try:
            idx = int(op) - 1
            if 0 <= idx < len(keys):
                key = keys[idx]
                _prompt_field(key, creds)
                save_creds(creds)
                print(_green(t("tui.saved", key=key)))
                _input(t("common.press_enter"))
            elif idx == len(keys):
                break
            else:
                print(_red(t("tui.invalid_option")))
                _input(t("common.press_enter"))
        except ValueError:
            print(_red(t("tui.invalid_option")))
            _input(t("common.press_enter"))


def _configure_all():
    creds = get_creds()
    _clear()
    _header(t("tui.configure_all.title"))
    for key in FIELDS:
        _prompt_field(key, creds)
    save_creds(creds)
    print(_green(t("tui.all_saved")))
    _input(t("common.press_enter_continue"))


def _prompt_field(key, creds):
    info = FIELDS[key]
    current = creds.get(key, "")
    req = (
        _red(t("tui.field.required"))
        if info["required"]
        else _yellow(t("common.optional_suffix"))
    )
    label = f"{info['label']}{req}"
    print(f"\n  {label}")
    print(f"    {_cyan(t(f'config.help.{key}'))}")
    if current:
        print(t("tui.field.current", masked="••••••••"))
        print(t("tui.field.delete_hint"))
    val = _input(t("tui.field.new_value"))
    if val == "-" and current:
        # Borrar la credencial guardada (M-P11): del dict en curso y
        # del .env al momento; el guardado posterior no la resucita.
        creds.pop(key, None)
        delete_cred(key)
        print(_green(t("tui.field.deleted")))
    elif val:
        creds[key] = val


def _validate():
    _clear()
    _header(t("tui.validate.title"))
    validation = validate_creds()
    missing, optional = partition_results(validation)
    if not missing:
        print(_green(t("tui.validate.ok")))
        if optional:
            for k in optional:
                print(t("tui.validate.optional_missing", key=k))
    else:
        print(_red(t("tui.validate.missing")))
        for k in missing:
            print(t("tui.validate.missing_item", key=k, label=FIELDS[k]["label"]))
        print()
        print(t("tui.validate.run_setup"))
    print()
    _input(t("common.press_enter_continue"))


def _show_help():
    _clear()
    _header(t("tui.help.title"))
    print()
    for key in FIELDS:
        print(f"  {_bold(key)}")
        print(f"    {t(f'config.help.{key}')}")
        print()
    _input(t("common.press_enter_continue"))


def show_main_menu():
    """Menú principal interactivo."""
    while True:
        _clear()
        _header(t("tui.main.title"))
        if has_minimum():
            print(_green(t("tui.main.config_ok")))
        else:
            print(_red(t("tui.main.config_incomplete")))

        print(t("tui.main.opt_configure"))
        print(t("tui.main.opt_bot_fg"))
        print(t("tui.main.opt_bot_bg"))
        print(t("tui.main.opt_watchdog"))
        print(t("tui.main.opt_status"))
        print(t("tui.main.opt_logs"))
        print(t("tui.main.opt_stop"))
        print(t("tui.main.opt_restart"))
        print(t("tui.main.opt_pipeline"))
        print(t("tui.main.opt_exit"))
        print()
        op = _input(t("tui.main.select"))

        if op == "1":
            run_tui_setup()
        elif op == "2":
            if not has_minimum():
                print(_red(t("tui.configure_first")))
                _input(t("common.press_enter"))
                continue
            print(_yellow(t("tui.starting_fg")))
            print(_yellow(t("tui.ctrl_c_hint")))
            _input(t("tui.press_enter_start"))
            from .bot import main

            main()
        elif op == "3":
            if not has_minimum():
                print(_red(t("tui.configure_first")))
                _input(t("common.press_enter"))
                continue
            from .daemon import start

            start()
            _input(t("common.press_enter"))
        elif op == "4":
            if not has_minimum():
                print(_red(t("tui.configure_first")))
                _input(t("common.press_enter"))
                continue
            from .daemon import run_forever

            run_forever()
        elif op == "5":
            from .daemon import status as daemon_status

            daemon_status()
            print()
            _input(t("common.press_enter"))
        elif op == "6":
            from .daemon import logs

            logs()
            print()
            _input(t("common.press_enter"))
        elif op == "7":
            from .daemon import stop

            stop()
            _input(t("common.press_enter"))
        elif op == "8":
            from .daemon import start as dst
            from .daemon import stop as ds

            ds()
            print()
            dst()
            _input(t("common.press_enter"))
        elif op == "9":
            url = _input(t("tui.pipeline.url_prompt"))
            if url:
                from .pipeline import run_pipeline

                run_pipeline(url)
                _input(t("tui.press_enter_nl"))
        elif op == "0":
            print()
            sys.exit(0)

"""
i18n.py — Catálogos de cadenas de la interfaz (bot, TUI, GUI, daemon, CLI).

Mecanismo sin dependencias: diccionarios planos por idioma y una función
t() con cadena de reserva idioma → en → es → la propia clave.

Conjunto CERRADO de idiomas: es, en, de, fr, it, zh (simplificado).
Fase 1: catálogos es (fuente) y en completos; de/fr/it/zh llegan en la
fase 2 — mientras tanto sus catálogos están vacíos y la reserva cae a
en/es, así que todo sigue funcionando.

El idioma de interfaz se lee de la preferencia UI_LANGUAGE (variable de
entorno o .env, ver config.py). El idioma DEL RESUMEN es otra preferencia
(SUMMARY_LANGUAGE) y no se ve afectado por este módulo.
"""

import os

SUPPORTED_LANGUAGES = ("es", "en", "de", "fr", "it", "zh")
DEFAULT_LANGUAGE = "es"

_ES = {
    # --- bot.py: mensajes de Telegram ---
    "bot.ticker.1": "⚙️ El procesamiento sigue en marcha, generando el resumen...",
    "bot.ticker.2": "⚙️ Sigo trabajando en tu resumen, verificando la estructura...",
    "bot.ticker.3": "⚙️ Generando detalles y formateando la respuesta...",
    "bot.ticker.4": "⚙️ El proceso está tomando un poco más de tiempo de lo habitual, sigo en ello...",
    "bot.ticker.elapsed": "({elapsed}s transcurridos)",
    "bot.start": (
        "🎬 <b>YouTube Transcriber</b>\n\n"
        "Envíame un enlace de YouTube y te devuelvo un resumen "
        "optimizado para Discord.\n\n"
        "<b>Comandos:</b>\n"
        "/help — Ayuda detallada\n"
        "/retry — Reintentar vídeos que fallaron"
    ),
    "bot.help": (
        "<b>Comandos:</b>\n"
        "/start — Info\n"
        "/help — Esta ayuda\n"
        "/retry — Reintentar vídeos que fallaron\n\n"
        "<b>Consejos:</b>\n"
        "• Si un vídeo falla, puedes reenviar el enlace para reintentar\n"
        "• Si el error persiste, usa /retry para ver los fallos disponibles\n"
        "• Los fallos suelen ser temporales (rate limit, IP bloqueada, etc.)\n"
    ),
    "bot.retry.empty": "📭 No hay vídeos en caché para reintentar.",
    "bot.retry.cleared": (
        "🔄 Caché de vídeos borrada.\n"
        "Puedes reenviar cualquier enlace (ya sea que haya fallado o se haya completado antes) y lo intentaré de nuevo."
    ),
    "bot.no_video_id": "❌ No pude extraer el ID del video.",
    "bot.already_processed": (
        "⏭️ El video <code>{video_id}</code> ya se procesó antes. "
        "Usa /retry si quieres forzar un nuevo intento."
    ),
    "bot.processing": "⏳ Obteniendo transcripción y resumiendo...",
    "bot.no_transcript": (
        "❌ No pude obtener transcripción. El video puede no tener subtítulos "
        "o YouTube está bloqueando la IP.\n\n"
        "📌 <b>Puedes reenviar el enlace</b> para reintentar automáticamente.\n"
        "O usa /retry para gestionar los fallos."
    ),
    "bot.gemini_error": "❌ Error al resumir: {error}\n\nReenvía el enlace para reintentar.",
    "bot.verify_error": (
        "❌ Error: El resumen generado no superó la verificación de calidad ({errors}).\n\n"
        "Reenvía el enlace para reintentar."
    ),
    # --- comunes ---
    "common.press_enter": "  Presiona Enter...",
    "common.press_enter_continue": "  Presiona Enter para continuar...",
    "common.optional": "(opcional)",
    "common.optional_suffix": " (opcional)",
    # --- config.py: ayudas de cada campo (las muestran TUI y GUI) ---
    "config.help.GOOGLE_API_KEY": "https://aistudio.google.com/app/apikey",
    "config.help.TELEGRAM_BOT_TOKEN": "Crea un bot con @BotFather en Telegram",
    "config.help.NG_EMAIL": "Opcional — https://notegpt.io — para transcripciones más fiables",
    "config.help.NG_PASSWORD": "Opcional — contraseña de NoteGPT",
    "config.help.SUMMARY_LANGUAGE": "Opcional — idioma del resumen (defecto: es)",
    "config.help.UI_LANGUAGE": "Opcional — idioma de la interfaz (defecto: es)",
    "config.help.GEMINI_MODEL": "Opcional — modelo primario (defecto: gemini-3.5-flash-lite)",
    # --- tui.py: asistente de configuración ---
    "tui.setup.title": "YouTube Summarizer — Configuración",
    "tui.status.current": "  Estado actual:\n",
    "tui.status.empty": "(vacío)",
    "tui.menu.options": "  Opciones:",
    "tui.menu.configure_one": "    [1] Configurar una variable",
    "tui.menu.configure_all": "    [2] Configurar todo",
    "tui.menu.validate": "    [3] Validar configuración",
    "tui.menu.help": "    [4] Ayuda — ¿dónde obtengo cada clave?",
    "tui.menu.back": "    [5] Volver",
    "tui.menu.select": "  Selecciona [1-5]: ",
    "tui.invalid_option_nl": "\n  Opción inválida.",
    "tui.invalid_option": "  Opción inválida.",
    "tui.configure_var.title": "Configurar variable",
    "tui.back_item": "    [{n}] Volver",
    "tui.select_range": "  Selecciona [1-{n}]: ",
    "tui.saved": "\n  ✓ {key} guardado",
    "tui.configure_all.title": "Configurar todo",
    "tui.all_saved": "\n  ✓ Configuración guardada",
    "tui.field.required": " (obligatorio)",
    "tui.field.current": "    Actual: {masked}",
    "tui.field.new_value": "    Nuevo valor (Enter = mantener): ",
    "tui.validate.title": "Validación de configuración",
    "tui.validate.ok": "  ✅ Todas las variables obligatorias están configuradas.\n",
    "tui.validate.optional_missing": "     ⬜ {key} — opcional, no configurado",
    "tui.validate.missing": "  ❌ Faltan las siguientes variables obligatorias:\n",
    "tui.validate.missing_item": "     - {key} ({label})",
    "tui.validate.run_setup": "  Ejecuta 'python run.py setup' para configurarlas.",
    "tui.help.title": "Ayuda — ¿Dónde obtengo cada clave?",
    # --- tui.py: menú principal ---
    "tui.main.title": "YouTube Summarizer v0",
    "tui.main.config_ok": "  ✅ Configuración mínima presente\n",
    "tui.main.config_incomplete": "  ❌ Configuración incompleta — ejecuta 'setup' primero\n",
    "tui.main.opt_configure": "  [1] Configurar",
    "tui.main.opt_bot_fg": "  [2] Arrancar bot (primer plano)",
    "tui.main.opt_bot_bg": "  [3] Arrancar bot (segundo plano)",
    "tui.main.opt_watchdog": "  [4] Watchdog — reinicio automático si falla",
    "tui.main.opt_status": "  [5] Ver estado",
    "tui.main.opt_logs": "  [6] Ver logs",
    "tui.main.opt_stop": "  [7] Detener bot",
    "tui.main.opt_restart": "  [8] Reiniciar bot",
    "tui.main.opt_pipeline": "  [9] Pipeline CLI — transcribir un video",
    "tui.main.opt_exit": "  [0] Salir",
    "tui.main.select": "  Selecciona [0-9]: ",
    "tui.configure_first": "\n  ❌ Configura primero las credenciales.",
    "tui.starting_fg": "\n  Arrancando bot en primer plano...",
    "tui.ctrl_c_hint": "  Presiona Ctrl+C para detener.\n",
    "tui.press_enter_start": "  Presiona Enter para iniciar...",
    "tui.press_enter_nl": "\n  Presiona Enter...",
    "tui.pipeline.url_prompt": "  URL de YouTube: ",
    # --- gui.py ---
    "gui.no_tkinter": "tkinter no está disponible en este sistema.",
    "gui.title": "YouTube Summarizer — Configuración",
    "gui.subtitle": "Completa las credenciales necesarias para el bot.",
    "gui.show_passwords": "Mostrar contraseñas",
    "gui.missing_fields": "Faltan campos obligatorios:\n{fields}",
    "gui.missing_field_line": "  • {label}",
    "gui.dialog.error": "Error",
    "gui.dialog.saved": "Guardado",
    "gui.saved_msg": "Configuración guardada correctamente.",
    "gui.validate": "Validar",
    "gui.save_exit": "Guardar y salir",
    "gui.cancel": "Cancelar",
    # --- daemon.py ---
    "daemon.kill_error": "  Error al detener PID {pid}: {error}",
    "daemon.already_running": "  El bot ya está corriendo (PID {pid})",
    "daemon.started": "  ✅ Bot arrancado y operativo (PID {pid})",
    "daemon.log_line": "     Log: {path}",
    "daemon.failed_start": "  ❌ El bot no levantó correctamente en {timeout}s.",
    "daemon.check_log": "     Revisa: tail -30 {path}",
    "daemon.watchdog_active": "  🛡️  Watchdog activo — reinicio automático si el bot falla",
    "daemon.watchdog_ctrl_c": "     Ctrl+C para detener\n",
    "daemon.retrying": "  🔄 Reintentando en 5s...",
    "daemon.countdown": "     {n}...",
    "daemon.bot_started": "  🤖 Bot arrancado (PID {pid})",
    "daemon.bot_finished_ok": "  ✅ Bot terminó normalmente (PID {pid})",
    "daemon.bot_finished_code": "  ⚠️  Bot terminó con código {code}, reiniciando...",
    "daemon.not_running": "  El bot no está corriendo.",
    "daemon.invalid_pid": "  PID inválido, archivo limpiado.",
    "daemon.stopped": "  ✅ Bot detenido (PID {pid})",
    "daemon.status_not_running": "  ❌ Bot no está corriendo",
    "daemon.status_invalid_pid": "  ❌ PID inválido, archivo limpiado.",
    "daemon.status_running": "  ✅ Bot corriendo (PID {pid})",
    "daemon.status_log": "     Log: {path} ({size})",
    "daemon.status_stale": "  ❌ PID file existe pero el proceso ya no está activo.",
    "daemon.no_log": "  No hay archivo de log todavía.",
    "daemon.logs_header": "  📄 Últimas {count} líneas de {path}:\n",
    # --- pipeline.py ---
    "pipeline.no_api_key": "ERROR: GOOGLE_API_KEY no configurada. Ejecuta: python run.py setup",
    "pipeline.no_video_id": "ERROR: No se pudo extraer ID de: {url}",
    "pipeline.video": "🎬 Video: {url}",
    "pipeline.fetching": "📥 Obteniendo transcripción...",
    "pipeline.no_transcript": "❌ No se pudo obtener transcripción.",
    "pipeline.transcript_chars": "📏 Transcripción: {count} caracteres",
    "pipeline.summarizing": "🤖 Resumiendo con Gemini...",
    "pipeline.error": "❌ {error}",
    "pipeline.saved": "📄 Resumen guardado en: {path}",
    "pipeline.usage": "Uso: python src/pipeline.py <url> [-o archivo]",
    # --- run.py ---
    "run.description": "YouTube Summarizer — Bot de transcripción y resumen",
    "run.epilog": (
        "Ejemplos:\n"
        "  python run.py                  Menú interactivo\n"
        "  python run.py setup            Asistente de configuración\n"
        "  python run.py bot              Arrancar bot en primer plano\n"
        "  python run.py start            Arrancar bot en segundo plano\n"
        "  python run.py stop             Detener bot\n"
        "  python run.py restart          Reiniciar bot\n"
        "  python run.py status           Ver estado del bot\n"
        "  python run.py logs             Ver últimas líneas del log\n"
        "  python run.py forever          Watchdog: reinicio automático en fallo\n"
        "  python run.py pipeline <url>   Transcribir y resumir un video\n"
        "  python run.py pipeline <url> -o resumen.md\n"
    ),
    "run.setup.help": "Configuración inicial",
    "run.setup.tui": "Usar interfaz de terminal",
    "run.setup.gui": "Usar interfaz gráfica",
    "run.bot.help": "Arrancar bot en primer plano",
    "run.start.help": "Arrancar bot en segundo plano",
    "run.stop.help": "Detener bot en segundo plano",
    "run.restart.help": "Reiniciar bot",
    "run.status.help": "Verificar estado del bot",
    "run.logs.help": "Ver últimas líneas del log",
    "run.forever.help": "Watchdog: reinicio automático si el bot falla",
    "run.pipeline.help": "Pipeline CLI: transcripción + resumen",
    "run.pipeline.url": "URL del video de YouTube",
    "run.pipeline.output": "Guardar resumen a archivo",
    "run.configure_first": "❌ Configura las credenciales primero: python run.py setup",
}

_EN = {
    # --- bot.py: Telegram messages ---
    "bot.ticker.1": "⚙️ Processing is still under way, generating the summary...",
    "bot.ticker.2": "⚙️ Still working on your summary, checking the structure...",
    "bot.ticker.3": "⚙️ Generating details and formatting the reply...",
    "bot.ticker.4": "⚙️ The process is taking a bit longer than usual, still on it...",
    "bot.ticker.elapsed": "({elapsed}s elapsed)",
    "bot.start": (
        "🎬 <b>YouTube Transcriber</b>\n\n"
        "Send me a YouTube link and I'll give you back a summary "
        "optimized for Discord.\n\n"
        "<b>Commands:</b>\n"
        "/help — Detailed help\n"
        "/retry — Retry videos that failed"
    ),
    "bot.help": (
        "<b>Commands:</b>\n"
        "/start — Info\n"
        "/help — This help\n"
        "/retry — Retry videos that failed\n\n"
        "<b>Tips:</b>\n"
        "• If a video fails, you can resend the link to retry\n"
        "• If the error persists, use /retry to see the available failures\n"
        "• Failures are usually temporary (rate limit, blocked IP, etc.)\n"
    ),
    "bot.retry.empty": "📭 There are no cached videos to retry.",
    "bot.retry.cleared": (
        "🔄 Video cache cleared.\n"
        "You can resend any link (whether it failed or completed before) and I'll try again."
    ),
    "bot.no_video_id": "❌ I couldn't extract the video ID.",
    "bot.already_processed": (
        "⏭️ The video <code>{video_id}</code> was already processed before. "
        "Use /retry if you want to force a new attempt."
    ),
    "bot.processing": "⏳ Fetching transcript and summarizing...",
    "bot.no_transcript": (
        "❌ I couldn't get a transcript. The video may have no subtitles "
        "or YouTube is blocking the IP.\n\n"
        "📌 <b>You can resend the link</b> to retry automatically.\n"
        "Or use /retry to manage the failures."
    ),
    "bot.gemini_error": "❌ Error while summarizing: {error}\n\nResend the link to retry.",
    "bot.verify_error": (
        "❌ Error: The generated summary did not pass the quality check ({errors}).\n\n"
        "Resend the link to retry."
    ),
    # --- common ---
    "common.press_enter": "  Press Enter...",
    "common.press_enter_continue": "  Press Enter to continue...",
    "common.optional": "(optional)",
    "common.optional_suffix": " (optional)",
    # --- config.py: per-field help (shown by TUI and GUI) ---
    "config.help.GOOGLE_API_KEY": "https://aistudio.google.com/app/apikey",
    "config.help.TELEGRAM_BOT_TOKEN": "Create a bot with @BotFather on Telegram",
    "config.help.NG_EMAIL": "Optional — https://notegpt.io — for more reliable transcripts",
    "config.help.NG_PASSWORD": "Optional — NoteGPT password",
    "config.help.SUMMARY_LANGUAGE": "Optional — summary language (default: es)",
    "config.help.UI_LANGUAGE": "Optional — interface language (default: es)",
    "config.help.GEMINI_MODEL": "Optional — primary model (default: gemini-3.5-flash-lite)",
    # --- tui.py: setup wizard ---
    "tui.setup.title": "YouTube Summarizer — Setup",
    "tui.status.current": "  Current state:\n",
    "tui.status.empty": "(empty)",
    "tui.menu.options": "  Options:",
    "tui.menu.configure_one": "    [1] Configure one variable",
    "tui.menu.configure_all": "    [2] Configure everything",
    "tui.menu.validate": "    [3] Validate configuration",
    "tui.menu.help": "    [4] Help — where do I get each key?",
    "tui.menu.back": "    [5] Back",
    "tui.menu.select": "  Select [1-5]: ",
    "tui.invalid_option_nl": "\n  Invalid option.",
    "tui.invalid_option": "  Invalid option.",
    "tui.configure_var.title": "Configure variable",
    "tui.back_item": "    [{n}] Back",
    "tui.select_range": "  Select [1-{n}]: ",
    "tui.saved": "\n  ✓ {key} saved",
    "tui.configure_all.title": "Configure everything",
    "tui.all_saved": "\n  ✓ Configuration saved",
    "tui.field.required": " (required)",
    "tui.field.current": "    Current: {masked}",
    "tui.field.new_value": "    New value (Enter = keep): ",
    "tui.validate.title": "Configuration validation",
    "tui.validate.ok": "  ✅ All required variables are configured.\n",
    "tui.validate.optional_missing": "     ⬜ {key} — optional, not configured",
    "tui.validate.missing": "  ❌ The following required variables are missing:\n",
    "tui.validate.missing_item": "     - {key} ({label})",
    "tui.validate.run_setup": "  Run 'python run.py setup' to configure them.",
    "tui.help.title": "Help — Where do I get each key?",
    # --- tui.py: main menu ---
    "tui.main.title": "YouTube Summarizer v0",
    "tui.main.config_ok": "  ✅ Minimum configuration present\n",
    "tui.main.config_incomplete": "  ❌ Incomplete configuration — run 'setup' first\n",
    "tui.main.opt_configure": "  [1] Configure",
    "tui.main.opt_bot_fg": "  [2] Start bot (foreground)",
    "tui.main.opt_bot_bg": "  [3] Start bot (background)",
    "tui.main.opt_watchdog": "  [4] Watchdog — automatic restart on failure",
    "tui.main.opt_status": "  [5] Show status",
    "tui.main.opt_logs": "  [6] Show logs",
    "tui.main.opt_stop": "  [7] Stop bot",
    "tui.main.opt_restart": "  [8] Restart bot",
    "tui.main.opt_pipeline": "  [9] Pipeline CLI — transcribe a video",
    "tui.main.opt_exit": "  [0] Exit",
    "tui.main.select": "  Select [0-9]: ",
    "tui.configure_first": "\n  ❌ Configure the credentials first.",
    "tui.starting_fg": "\n  Starting bot in the foreground...",
    "tui.ctrl_c_hint": "  Press Ctrl+C to stop.\n",
    "tui.press_enter_start": "  Press Enter to start...",
    "tui.press_enter_nl": "\n  Press Enter...",
    "tui.pipeline.url_prompt": "  YouTube URL: ",
    # --- gui.py ---
    "gui.no_tkinter": "tkinter is not available on this system.",
    "gui.title": "YouTube Summarizer — Setup",
    "gui.subtitle": "Fill in the credentials the bot needs.",
    "gui.show_passwords": "Show passwords",
    "gui.missing_fields": "Missing required fields:\n{fields}",
    "gui.missing_field_line": "  • {label}",
    "gui.dialog.error": "Error",
    "gui.dialog.saved": "Saved",
    "gui.saved_msg": "Configuration saved successfully.",
    "gui.validate": "Validate",
    "gui.save_exit": "Save and exit",
    "gui.cancel": "Cancel",
    # --- daemon.py ---
    "daemon.kill_error": "  Error stopping PID {pid}: {error}",
    "daemon.already_running": "  The bot is already running (PID {pid})",
    "daemon.started": "  ✅ Bot started and operational (PID {pid})",
    "daemon.log_line": "     Log: {path}",
    "daemon.failed_start": "  ❌ The bot did not come up correctly within {timeout}s.",
    "daemon.check_log": "     Check: tail -30 {path}",
    "daemon.watchdog_active": "  🛡️  Watchdog active — automatic restart if the bot fails",
    "daemon.watchdog_ctrl_c": "     Ctrl+C to stop\n",
    "daemon.retrying": "  🔄 Retrying in 5s...",
    "daemon.countdown": "     {n}...",
    "daemon.bot_started": "  🤖 Bot started (PID {pid})",
    "daemon.bot_finished_ok": "  ✅ Bot finished normally (PID {pid})",
    "daemon.bot_finished_code": "  ⚠️  Bot exited with code {code}, restarting...",
    "daemon.not_running": "  The bot is not running.",
    "daemon.invalid_pid": "  Invalid PID, file cleaned up.",
    "daemon.stopped": "  ✅ Bot stopped (PID {pid})",
    "daemon.status_not_running": "  ❌ Bot is not running",
    "daemon.status_invalid_pid": "  ❌ Invalid PID, file cleaned up.",
    "daemon.status_running": "  ✅ Bot running (PID {pid})",
    "daemon.status_log": "     Log: {path} ({size})",
    "daemon.status_stale": "  ❌ PID file exists but the process is no longer active.",
    "daemon.no_log": "  There is no log file yet.",
    "daemon.logs_header": "  📄 Last {count} lines of {path}:\n",
    # --- pipeline.py ---
    "pipeline.no_api_key": "ERROR: GOOGLE_API_KEY not configured. Run: python run.py setup",
    "pipeline.no_video_id": "ERROR: Could not extract an ID from: {url}",
    "pipeline.video": "🎬 Video: {url}",
    "pipeline.fetching": "📥 Fetching transcript...",
    "pipeline.no_transcript": "❌ Could not get a transcript.",
    "pipeline.transcript_chars": "📏 Transcript: {count} characters",
    "pipeline.summarizing": "🤖 Summarizing with Gemini...",
    "pipeline.error": "❌ {error}",
    "pipeline.saved": "📄 Summary saved to: {path}",
    "pipeline.usage": "Usage: python src/pipeline.py <url> [-o file]",
    # --- run.py ---
    "run.description": "YouTube Summarizer — Transcription and summary bot",
    "run.epilog": (
        "Examples:\n"
        "  python run.py                  Interactive menu\n"
        "  python run.py setup            Setup wizard\n"
        "  python run.py bot              Start bot in the foreground\n"
        "  python run.py start            Start bot in the background\n"
        "  python run.py stop             Stop bot\n"
        "  python run.py restart          Restart bot\n"
        "  python run.py status           Show bot status\n"
        "  python run.py logs             Show the last log lines\n"
        "  python run.py forever          Watchdog: automatic restart on failure\n"
        "  python run.py pipeline <url>   Transcribe and summarize a video\n"
        "  python run.py pipeline <url> -o summary.md\n"
    ),
    "run.setup.help": "Initial setup",
    "run.setup.tui": "Use the terminal interface",
    "run.setup.gui": "Use the graphical interface",
    "run.bot.help": "Start bot in the foreground",
    "run.start.help": "Start bot in the background",
    "run.stop.help": "Stop the background bot",
    "run.restart.help": "Restart bot",
    "run.status.help": "Check bot status",
    "run.logs.help": "Show the last log lines",
    "run.forever.help": "Watchdog: automatic restart if the bot fails",
    "run.pipeline.help": "Pipeline CLI: transcribe + summarize",
    "run.pipeline.url": "YouTube video URL",
    "run.pipeline.output": "Save summary to a file",
    "run.configure_first": "❌ Configure the credentials first: python run.py setup",
}

CATALOGS: dict[str, dict[str, str]] = {
    "es": _ES,
    "en": _EN,
    # Fase 2: catálogos de/fr/it/zh. Vacíos a propósito — la cadena de
    # reserva de t() cae a en/es mientras tanto.
    "de": {},
    "fr": {},
    "it": {},
    "zh": {},
}


def normalize_language(code: str | None) -> str:
    """Normaliza un código ('en-US', 'ZH_cn'...) al conjunto cerrado.

    Códigos fuera del conjunto cerrado caen al idioma por defecto (es).
    """
    base = (code or "").strip().lower().replace("_", "-").split("-")[0]
    return base if base in SUPPORTED_LANGUAGES else DEFAULT_LANGUAGE


def current_language() -> str:
    """Idioma de interfaz vigente según la preferencia UI_LANGUAGE.

    Se lee de la variable de entorno UI_LANGUAGE o, si no está, del .env
    vía config.get_creds() (que fusiona ambos).
    """
    code = os.environ.get("UI_LANGUAGE")
    if not code:
        try:
            try:
                from .config import get_creds
            except ImportError:
                from src.config import get_creds
            code = get_creds().get("UI_LANGUAGE")
        except Exception:
            code = None
    return normalize_language(code)


def t(key: str, lang: str | None = None, **fmt) -> str:
    """Traduce `key` al idioma pedido (o al vigente) con reserva en→es→clave.

    Los placeholders de la plantilla se rellenan con los kwargs ({name}).
    """
    code = normalize_language(lang) if lang else current_language()
    text = CATALOGS.get(code, {}).get(key)
    if text is None and code != "en":
        text = CATALOGS["en"].get(key)
    if text is None and code != "es":
        text = CATALOGS["es"].get(key)
    if text is None:
        text = key
    if fmt:
        text = text.format(**fmt)
    return text

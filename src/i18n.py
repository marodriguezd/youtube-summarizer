"""
i18n.py — Catálogos de cadenas de la interfaz (bot, TUI, GUI, daemon, CLI).

Mecanismo sin dependencias: diccionarios planos por idioma y una función
t() con cadena de reserva idioma → en → es → la propia clave.

Conjunto CERRADO de idiomas: es, en, de, fr, it, zh (simplificado).
Los seis catálogos están completos; la cadena de reserva solo actúa
ante claves ausentes en un catálogo.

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
        "🎬 <b>YouTube Summarizer</b>\n\n"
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
    "bot.no_video_id": "❌ No pude extraer el ID del vídeo.",
    "bot.already_processed": (
        "⏭️ El vídeo <code>{video_id}</code> ya se procesó antes. "
        "Usa /retry si quieres forzar un nuevo intento."
    ),
    "bot.processing": "⏳ Obteniendo transcripción y resumiendo...",
    "bot.long_summary_note": "⏳ Esto puede tardar un poco más de lo habitual.",
    "bot.no_transcript": (
        "❌ No pude obtener transcripción. El vídeo puede no tener subtítulos "
        "o YouTube está bloqueando la IP.\n\n"
        "📌 <b>Puedes reenviar el enlace</b> para reintentar automáticamente.\n"
        "O usa /retry para gestionar los fallos."
    ),
    "bot.gemini_error": "❌ Error al resumir: {error}\n\nReenvía el enlace para reintentar.",
    "bot.out_of_band": "⚠️ Este resumen no alcanzó la banda objetivo (1780–1980 caracteres) tras todos los intentos ({chars} caracteres); sin un intento dentro de la banda, no te entrego ningún resumen.",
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
    "config.help.SUMMARY_LANGUAGE": "Opcional — idioma del resumen (por defecto: es)",
    "config.help.UI_LANGUAGE": "Opcional — idioma de la interfaz (por defecto: es)",
    "config.help.GEMINI_MODEL": "Opcional — modelo primario (por defecto: gemini-3.5-flash-lite)",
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
    "tui.field.delete_hint": "    Escribe «-» para borrar el valor guardado",
    "tui.field.deleted": "  Valor borrado",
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
    "tui.main.opt_pipeline": "  [9] Pipeline CLI — transcribir un vídeo",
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
    "daemon.start_locked": "  Otro arranque está en curso; espera a que termine",
    "daemon.stop_failed": "  ⚠️ No se pudo detener el bot (PID {pid}); sigue vivo",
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
    "pipeline.long_summary_note": "⏳ Esto puede tardar un poco más de lo habitual.",
    "pipeline.error": "❌ {error}",
    "pipeline.out_of_band": "⚠️ Aviso: el resumen no alcanzó la banda objetivo de 1780–1980 caracteres ({chars} caracteres); sin un intento dentro de la banda tras los reintentos, no se entrega ningún resumen.",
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
        "  python run.py pipeline <url>   Transcribir y resumir un vídeo\n"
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
    "run.pipeline.url": "URL del vídeo de YouTube",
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
        "🎬 <b>YouTube Summarizer</b>\n\n"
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
        "• If the error persists, use /retry to see which failures can be retried\n"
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
    "bot.long_summary_note": "⏳ This may take a little longer than usual.",
    "bot.no_transcript": (
        "❌ I couldn't get a transcript. The video may have no subtitles "
        "or YouTube is blocking the IP.\n\n"
        "📌 <b>You can resend the link</b> to retry automatically.\n"
        "Or use /retry to manage the failures."
    ),
    "bot.gemini_error": "❌ Error while summarizing: {error}\n\nResend the link to retry.",
    "bot.out_of_band": "⚠️ This summary didn't reach the target band (1780–1980 characters) after all attempts ({chars} characters); with no attempt within the band, no summary is delivered.",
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
    "tui.field.delete_hint": '    Type "-" to delete the saved value',
    "tui.field.deleted": "  Value deleted",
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
    "daemon.start_locked": "  Another start is already in progress; wait for it to finish",
    "daemon.stop_failed": "  ⚠️ Could not stop the bot (PID {pid}); it is still running",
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
    "pipeline.long_summary_note": "⏳ This may take a little longer than usual.",
    "pipeline.error": "❌ {error}",
    "pipeline.out_of_band": "⚠️ Note: the summary didn't reach the target band of 1780–1980 characters ({chars} characters); with no attempt within the band after the retries, no summary is delivered.",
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

_DE = {
    # --- bot.py: Telegram-Nachrichten ---
    "bot.ticker.1": "⚙️ Die Verarbeitung läuft noch, die Zusammenfassung wird erstellt...",
    "bot.ticker.2": "⚙️ Ich arbeite noch an deiner Zusammenfassung und prüfe die Struktur...",
    "bot.ticker.3": "⚙️ Details werden erstellt und die Antwort wird formatiert...",
    "bot.ticker.4": "⚙️ Der Vorgang dauert etwas länger als üblich, ich bin noch dran...",
    "bot.ticker.elapsed": "({elapsed}s vergangen)",
    "bot.start": (
        "🎬 <b>YouTube Summarizer</b>\n\n"
        "Sende mir einen YouTube-Link und du erhältst eine für Discord "
        "optimierte Zusammenfassung.\n\n"
        "<b>Befehle:</b>\n"
        "/help — Ausführliche Hilfe\n"
        "/retry — Fehlgeschlagene Videos erneut versuchen"
    ),
    "bot.help": (
        "<b>Befehle:</b>\n"
        "/start — Info\n"
        "/help — Diese Hilfe\n"
        "/retry — Fehlgeschlagene Videos erneut versuchen\n\n"
        "<b>Tipps:</b>\n"
        "• Wenn ein Video fehlschlägt, kannst du den Link erneut senden, um es noch einmal zu versuchen\n"
        "• Wenn der Fehler bleibt, sieh dir mit /retry an, welche Fehler sich erneut versuchen lassen\n"
        "• Fehler sind meist vorübergehend (Rate-Limit, blockierte IP usw.)\n"
    ),
    "bot.retry.empty": "📭 Keine Videos im Cache zum erneuten Versuchen.",
    "bot.retry.cleared": (
        "🔄 Video-Cache geleert.\n"
        "Du kannst einen beliebigen Link erneut senden (egal, ob er fehlgeschlagen ist oder schon abgeschlossen war) und ich versuche es noch einmal."
    ),
    "bot.no_video_id": "❌ Ich konnte die Video-ID nicht extrahieren.",
    "bot.already_processed": (
        "⏭️ Das Video <code>{video_id}</code> wurde bereits verarbeitet. "
        "Nutze /retry, wenn du einen neuen Versuch erzwingen willst."
    ),
    "bot.processing": "⏳ Transkript wird abgerufen und zusammengefasst...",
    "bot.long_summary_note": "⏳ Das kann etwas länger als üblich dauern.",
    "bot.no_transcript": (
        "❌ Ich konnte kein Transkript abrufen. Das Video hat möglicherweise keine Untertitel "
        "oder YouTube blockiert die IP.\n\n"
        "📌 <b>Du kannst den Link erneut senden</b>, um es automatisch noch einmal zu versuchen.\n"
        "Oder verwalte die Fehler mit /retry."
    ),
    "bot.gemini_error": "❌ Fehler beim Zusammenfassen: {error}\n\nSende den Link erneut, um es noch einmal zu versuchen.",
    "bot.out_of_band": "⚠️ Diese Zusammenfassung hat das Zielband (1780–1980 Zeichen) nach allen Versuchen nicht erreicht ({chars} Zeichen); ohne einen Versuch innerhalb des Bandes wird keine Zusammenfassung geliefert.",
    # --- Gemeinsames ---
    "common.press_enter": "  Drücke Enter...",
    "common.press_enter_continue": "  Drücke Enter, um fortzufahren...",
    "common.optional": "(optional)",
    "common.optional_suffix": " (optional)",
    # --- config.py: Hilfe zu jedem Feld (zeigen TUI und GUI an) ---
    "config.help.GOOGLE_API_KEY": "https://aistudio.google.com/app/apikey",
    "config.help.TELEGRAM_BOT_TOKEN": "Erstelle einen Bot mit @BotFather in Telegram",
    "config.help.NG_EMAIL": "Optional — https://notegpt.io — für zuverlässigere Transkripte",
    "config.help.NG_PASSWORD": "Optional — NoteGPT-Passwort",
    "config.help.SUMMARY_LANGUAGE": "Optional — Sprache der Zusammenfassung (Standard: es)",
    "config.help.UI_LANGUAGE": "Optional — Sprache der Oberfläche (Standard: es)",
    "config.help.GEMINI_MODEL": "Optional — primäres Modell (Standard: gemini-3.5-flash-lite)",
    # --- tui.py: Einrichtungsassistent ---
    "tui.setup.title": "YouTube Summarizer — Einrichtung",
    "tui.status.current": "  Aktueller Status:\n",
    "tui.status.empty": "(leer)",
    "tui.menu.options": "  Optionen:",
    "tui.menu.configure_one": "    [1] Eine Variable konfigurieren",
    "tui.menu.configure_all": "    [2] Alles konfigurieren",
    "tui.menu.validate": "    [3] Konfiguration prüfen",
    "tui.menu.help": "    [4] Hilfe — woher bekomme ich die einzelnen Schlüssel?",
    "tui.menu.back": "    [5] Zurück",
    "tui.menu.select": "  Wähle [1-5]: ",
    "tui.invalid_option_nl": "\n  Ungültige Option.",
    "tui.invalid_option": "  Ungültige Option.",
    "tui.configure_var.title": "Variable konfigurieren",
    "tui.back_item": "    [{n}] Zurück",
    "tui.select_range": "  Wähle [1-{n}]: ",
    "tui.saved": "\n  ✓ {key} gespeichert",
    "tui.configure_all.title": "Alles konfigurieren",
    "tui.all_saved": "\n  ✓ Konfiguration gespeichert",
    "tui.field.required": " (erforderlich)",
    "tui.field.current": "    Aktuell: {masked}",
    "tui.field.delete_hint": "    Gib «-» ein, um den gespeicherten Wert zu löschen",
    "tui.field.deleted": "  Wert gelöscht",
    "tui.field.new_value": "    Neuer Wert (Enter = behalten): ",
    "tui.validate.title": "Konfigurationsprüfung",
    "tui.validate.ok": "  ✅ Alle erforderlichen Variablen sind konfiguriert.\n",
    "tui.validate.optional_missing": "     ⬜ {key} — optional, nicht konfiguriert",
    "tui.validate.missing": "  ❌ Die folgenden erforderlichen Variablen fehlen:\n",
    "tui.validate.missing_item": "     - {key} ({label})",
    "tui.validate.run_setup": "  Führe 'python run.py setup' aus, um sie zu konfigurieren.",
    "tui.help.title": "Hilfe — Woher bekomme ich die einzelnen Schlüssel?",
    # --- tui.py: Hauptmenü ---
    "tui.main.title": "YouTube Summarizer v0",
    "tui.main.config_ok": "  ✅ Mindestkonfiguration vorhanden\n",
    "tui.main.config_incomplete": "  ❌ Konfiguration unvollständig — führe zuerst 'setup' aus\n",
    "tui.main.opt_configure": "  [1] Konfigurieren",
    "tui.main.opt_bot_fg": "  [2] Bot starten (Vordergrund)",
    "tui.main.opt_bot_bg": "  [3] Bot starten (Hintergrund)",
    "tui.main.opt_watchdog": "  [4] Watchdog — automatischer Neustart bei Fehlern",
    "tui.main.opt_status": "  [5] Status anzeigen",
    "tui.main.opt_logs": "  [6] Logs anzeigen",
    "tui.main.opt_stop": "  [7] Bot stoppen",
    "tui.main.opt_restart": "  [8] Bot neu starten",
    "tui.main.opt_pipeline": "  [9] Pipeline-CLI — ein Video transkribieren",
    "tui.main.opt_exit": "  [0] Beenden",
    "tui.main.select": "  Wähle [0-9]: ",
    "tui.configure_first": "\n  ❌ Konfiguriere zuerst die Zugangsdaten.",
    "tui.starting_fg": "\n  Bot wird im Vordergrund gestartet...",
    "tui.ctrl_c_hint": "  Drücke Strg+C zum Stoppen.\n",
    "tui.press_enter_start": "  Drücke Enter zum Starten...",
    "tui.press_enter_nl": "\n  Drücke Enter...",
    "tui.pipeline.url_prompt": "  YouTube-URL: ",
    # --- gui.py ---
    "gui.no_tkinter": "tkinter ist auf diesem System nicht verfügbar.",
    "gui.title": "YouTube Summarizer — Einrichtung",
    "gui.subtitle": "Trage die Zugangsdaten ein, die der Bot braucht.",
    "gui.show_passwords": "Passwörter anzeigen",
    "gui.missing_fields": "Fehlende Pflichtfelder:\n{fields}",
    "gui.missing_field_line": "  • {label}",
    "gui.dialog.error": "Fehler",
    "gui.dialog.saved": "Gespeichert",
    "gui.saved_msg": "Konfiguration erfolgreich gespeichert.",
    "gui.validate": "Prüfen",
    "gui.save_exit": "Speichern und beenden",
    "gui.cancel": "Abbrechen",
    # --- daemon.py ---
    "daemon.kill_error": "  Fehler beim Stoppen von PID {pid}: {error}",
    "daemon.already_running": "  Der Bot läuft bereits (PID {pid})",
    "daemon.start_locked": "  Ein weiterer Start läuft bereits; warte, bis er abgeschlossen ist",
    "daemon.stop_failed": "  ⚠️ Der Bot konnte nicht gestoppt werden (PID {pid}); er läuft noch",
    "daemon.started": "  ✅ Bot gestartet und betriebsbereit (PID {pid})",
    "daemon.log_line": "     Log: {path}",
    "daemon.failed_start": "  ❌ Der Bot ist in {timeout}s nicht korrekt gestartet.",
    "daemon.check_log": "     Prüfe: tail -30 {path}",
    "daemon.watchdog_active": "  🛡️  Watchdog aktiv — automatischer Neustart, wenn der Bot ausfällt",
    "daemon.watchdog_ctrl_c": "     Strg+C zum Stoppen\n",
    "daemon.retrying": "  🔄 Neuer Versuch in 5s...",
    "daemon.countdown": "     {n}...",
    "daemon.bot_started": "  🤖 Bot gestartet (PID {pid})",
    "daemon.bot_finished_ok": "  ✅ Bot normal beendet (PID {pid})",
    "daemon.bot_finished_code": "  ⚠️  Bot mit Code {code} beendet, Neustart...",
    "daemon.not_running": "  Der Bot läuft nicht.",
    "daemon.invalid_pid": "  Ungültige PID, Datei bereinigt.",
    "daemon.stopped": "  ✅ Bot gestoppt (PID {pid})",
    "daemon.status_not_running": "  ❌ Bot läuft nicht",
    "daemon.status_invalid_pid": "  ❌ Ungültige PID, Datei bereinigt.",
    "daemon.status_running": "  ✅ Bot läuft (PID {pid})",
    "daemon.status_log": "     Log: {path} ({size})",
    "daemon.status_stale": "  ❌ Die PID-Datei existiert, aber der Prozess ist nicht mehr aktiv.",
    "daemon.no_log": "  Noch keine Logdatei vorhanden.",
    "daemon.logs_header": "  📄 Letzte {count} Zeilen von {path}:\n",
    # --- pipeline.py ---
    "pipeline.no_api_key": "FEHLER: GOOGLE_API_KEY nicht konfiguriert. Ausführen: python run.py setup",
    "pipeline.no_video_id": "FEHLER: Aus {url} konnte keine ID extrahiert werden",
    "pipeline.video": "🎬 Video: {url}",
    "pipeline.fetching": "📥 Transkript wird abgerufen...",
    "pipeline.no_transcript": "❌ Es konnte kein Transkript abgerufen werden.",
    "pipeline.transcript_chars": "📏 Transkript: {count} Zeichen",
    "pipeline.summarizing": "🤖 Zusammenfassung mit Gemini...",
    "pipeline.long_summary_note": "⏳ Das kann etwas länger als üblich dauern.",
    "pipeline.error": "❌ {error}",
    "pipeline.out_of_band": "⚠️ Hinweis: Die Zusammenfassung hat das Zielband von 1780–1980 Zeichen nicht erreicht ({chars} Zeichen); ohne einen Versuch innerhalb des Bandes nach den Wiederholungen wird keine Zusammenfassung geliefert.",
    "pipeline.saved": "📄 Zusammenfassung gespeichert unter: {path}",
    "pipeline.usage": "Verwendung: python src/pipeline.py <url> [-o Datei]",
    # --- run.py ---
    "run.description": "YouTube Summarizer — Bot für Transkription und Zusammenfassung",
    "run.epilog": (
        "Beispiele:\n"
        "  python run.py                  Interaktives Menü\n"
        "  python run.py setup            Einrichtungsassistent\n"
        "  python run.py bot              Bot im Vordergrund starten\n"
        "  python run.py start            Bot im Hintergrund starten\n"
        "  python run.py stop             Bot stoppen\n"
        "  python run.py restart          Bot neu starten\n"
        "  python run.py status           Bot-Status anzeigen\n"
        "  python run.py logs             Letzte Log-Zeilen anzeigen\n"
        "  python run.py forever          Watchdog: automatischer Neustart bei Fehlern\n"
        "  python run.py pipeline <url>   Ein Video transkribieren und zusammenfassen\n"
        "  python run.py pipeline <url> -o zusammenfassung.md\n"
    ),
    "run.setup.help": "Ersteinrichtung",
    "run.setup.tui": "Terminal-Oberfläche verwenden",
    "run.setup.gui": "Grafische Oberfläche verwenden",
    "run.bot.help": "Bot im Vordergrund starten",
    "run.start.help": "Bot im Hintergrund starten",
    "run.stop.help": "Bot im Hintergrund stoppen",
    "run.restart.help": "Bot neu starten",
    "run.status.help": "Bot-Status prüfen",
    "run.logs.help": "Letzte Log-Zeilen anzeigen",
    "run.forever.help": "Watchdog: automatischer Neustart, wenn der Bot ausfällt",
    "run.pipeline.help": "Pipeline-CLI: Transkription + Zusammenfassung",
    "run.pipeline.url": "URL des YouTube-Videos",
    "run.pipeline.output": "Zusammenfassung in eine Datei speichern",
    "run.configure_first": "❌ Konfiguriere zuerst die Zugangsdaten: python run.py setup",
}

_FR = {
    # --- bot.py : messages Telegram ---
    "bot.ticker.1": "⚙️ Le traitement est toujours en cours, génération du résumé...",
    "bot.ticker.2": "⚙️ Je travaille toujours sur ton résumé, je vérifie la structure...",
    "bot.ticker.3": "⚙️ Génération des détails et mise en forme de la réponse...",
    "bot.ticker.4": "⚙️ Le processus prend un peu plus de temps que d'habitude, je m'en occupe toujours...",
    "bot.ticker.elapsed": "({elapsed}s écoulées)",
    "bot.start": (
        "🎬 <b>YouTube Summarizer</b>\n\n"
        "Envoie-moi un lien YouTube et je te renverrai un résumé "
        "optimisé pour Discord.\n\n"
        "<b>Commandes :</b>\n"
        "/help — Aide détaillée\n"
        "/retry — Réessayer les vidéos qui ont échoué"
    ),
    "bot.help": (
        "<b>Commandes :</b>\n"
        "/start — Infos\n"
        "/help — Cette aide\n"
        "/retry — Réessayer les vidéos qui ont échoué\n\n"
        "<b>Conseils :</b>\n"
        "• Si une vidéo échoue, tu peux renvoyer le lien pour réessayer\n"
        "• Si l'erreur persiste, utilise /retry pour voir les échecs qui peuvent être réessayés\n"
        "• Les échecs sont généralement temporaires (limite de débit, IP bloquée, etc.)\n"
    ),
    "bot.retry.empty": "📭 Aucune vidéo en cache à réessayer.",
    "bot.retry.cleared": (
        "🔄 Cache des vidéos effacé.\n"
        "Tu peux renvoyer n'importe quel lien (qu'il ait échoué ou déjà été terminé) et je réessaierai."
    ),
    "bot.no_video_id": "❌ Je n'ai pas pu extraire l'ID de la vidéo.",
    "bot.already_processed": (
        "⏭️ La vidéo <code>{video_id}</code> a déjà été traitée. "
        "Utilise /retry si tu veux forcer une nouvelle tentative."
    ),
    "bot.processing": "⏳ Récupération de la transcription et résumé en cours...",
    "bot.long_summary_note": "⏳ Cela peut prendre un peu plus de temps que d'habitude.",
    "bot.no_transcript": (
        "❌ Je n'ai pas pu obtenir de transcription. La vidéo n'a peut-être pas de sous-titres "
        "ou YouTube bloque l'IP.\n\n"
        "📌 <b>Tu peux renvoyer le lien</b> pour réessayer automatiquement.\n"
        "Ou utilise /retry pour gérer les échecs."
    ),
    "bot.gemini_error": "❌ Erreur lors du résumé : {error}\n\nRenvoie le lien pour réessayer.",
    "bot.out_of_band": "⚠️ Ce résumé n'a pas atteint la bande cible (1780–1980 caractères) après tous les essais ({chars} caractères) ; sans tentative dans la bande, aucun résumé n'est livré.",
    # --- communs ---
    "common.press_enter": "  Appuie sur Entrée...",
    "common.press_enter_continue": "  Appuie sur Entrée pour continuer...",
    "common.optional": "(facultatif)",
    "common.optional_suffix": " (facultatif)",
    # --- config.py : aide de chaque champ (affichée par la TUI et la GUI) ---
    "config.help.GOOGLE_API_KEY": "https://aistudio.google.com/app/apikey",
    "config.help.TELEGRAM_BOT_TOKEN": "Crée un bot avec @BotFather sur Telegram",
    "config.help.NG_EMAIL": "Facultatif — https://notegpt.io — pour des transcriptions plus fiables",
    "config.help.NG_PASSWORD": "Facultatif — mot de passe NoteGPT",
    "config.help.SUMMARY_LANGUAGE": "Facultatif — langue du résumé (par défaut : es)",
    "config.help.UI_LANGUAGE": "Facultatif — langue de l'interface (par défaut : es)",
    "config.help.GEMINI_MODEL": "Facultatif — modèle principal (par défaut : gemini-3.5-flash-lite)",
    # --- tui.py : assistant de configuration ---
    "tui.setup.title": "YouTube Summarizer — Configuration",
    "tui.status.current": "  État actuel :\n",
    "tui.status.empty": "(vide)",
    "tui.menu.options": "  Options :",
    "tui.menu.configure_one": "    [1] Configurer une variable",
    "tui.menu.configure_all": "    [2] Tout configurer",
    "tui.menu.validate": "    [3] Valider la configuration",
    "tui.menu.help": "    [4] Aide — où obtenir chaque clé ?",
    "tui.menu.back": "    [5] Retour",
    "tui.menu.select": "  Sélectionne [1-5] : ",
    "tui.invalid_option_nl": "\n  Option invalide.",
    "tui.invalid_option": "  Option invalide.",
    "tui.configure_var.title": "Configurer une variable",
    "tui.back_item": "    [{n}] Retour",
    "tui.select_range": "  Sélectionne [1-{n}] : ",
    "tui.saved": "\n  ✓ {key} enregistré",
    "tui.configure_all.title": "Tout configurer",
    "tui.all_saved": "\n  ✓ Configuration enregistrée",
    "tui.field.required": " (obligatoire)",
    "tui.field.current": "    Actuel : {masked}",
    "tui.field.delete_hint": "    Tape « - » pour supprimer la valeur enregistrée",
    "tui.field.deleted": "  Valeur supprimée",
    "tui.field.new_value": "    Nouvelle valeur (Entrée = conserver) : ",
    "tui.validate.title": "Validation de la configuration",
    "tui.validate.ok": "  ✅ Toutes les variables obligatoires sont configurées.\n",
    "tui.validate.optional_missing": "     ⬜ {key} — facultatif, non configuré",
    "tui.validate.missing": "  ❌ Les variables obligatoires suivantes manquent :\n",
    "tui.validate.missing_item": "     - {key} ({label})",
    "tui.validate.run_setup": "  Exécute 'python run.py setup' pour les configurer.",
    "tui.help.title": "Aide — Où obtenir chaque clé ?",
    # --- tui.py : menu principal ---
    "tui.main.title": "YouTube Summarizer v0",
    "tui.main.config_ok": "  ✅ Configuration minimale présente\n",
    "tui.main.config_incomplete": "  ❌ Configuration incomplète — exécute d'abord 'setup'\n",
    "tui.main.opt_configure": "  [1] Configurer",
    "tui.main.opt_bot_fg": "  [2] Démarrer le bot (premier plan)",
    "tui.main.opt_bot_bg": "  [3] Démarrer le bot (arrière-plan)",
    "tui.main.opt_watchdog": "  [4] Watchdog — redémarrage automatique en cas d'échec",
    "tui.main.opt_status": "  [5] Voir l'état",
    "tui.main.opt_logs": "  [6] Voir les journaux",
    "tui.main.opt_stop": "  [7] Arrêter le bot",
    "tui.main.opt_restart": "  [8] Redémarrer le bot",
    "tui.main.opt_pipeline": "  [9] Pipeline CLI — transcrire une vidéo",
    "tui.main.opt_exit": "  [0] Quitter",
    "tui.main.select": "  Sélectionne [0-9] : ",
    "tui.configure_first": "\n  ❌ Configure d'abord les identifiants.",
    "tui.starting_fg": "\n  Démarrage du bot au premier plan...",
    "tui.ctrl_c_hint": "  Appuie sur Ctrl+C pour arrêter.\n",
    "tui.press_enter_start": "  Appuie sur Entrée pour démarrer...",
    "tui.press_enter_nl": "\n  Appuie sur Entrée...",
    "tui.pipeline.url_prompt": "  URL YouTube : ",
    # --- gui.py ---
    "gui.no_tkinter": "tkinter n'est pas disponible sur ce système.",
    "gui.title": "YouTube Summarizer — Configuration",
    "gui.subtitle": "Renseigne les identifiants nécessaires au bot.",
    "gui.show_passwords": "Afficher les mots de passe",
    "gui.missing_fields": "Champs obligatoires manquants :\n{fields}",
    "gui.missing_field_line": "  • {label}",
    "gui.dialog.error": "Erreur",
    "gui.dialog.saved": "Enregistré",
    "gui.saved_msg": "Configuration enregistrée correctement.",
    "gui.validate": "Valider",
    "gui.save_exit": "Enregistrer et quitter",
    "gui.cancel": "Annuler",
    # --- daemon.py ---
    "daemon.kill_error": "  Erreur lors de l'arrêt du PID {pid} : {error}",
    "daemon.already_running": "  Le bot est déjà en cours d'exécution (PID {pid})",
    "daemon.start_locked": "  Un autre démarrage est déjà en cours ; attends qu'il se termine",
    "daemon.stop_failed": "  ⚠️ Impossible d'arrêter le bot (PID {pid}) ; il est toujours actif",
    "daemon.started": "  ✅ Bot démarré et opérationnel (PID {pid})",
    "daemon.log_line": "     Journal : {path}",
    "daemon.failed_start": "  ❌ Le bot ne s'est pas lancé correctement en {timeout}s.",
    "daemon.check_log": "     Vérifie : tail -30 {path}",
    "daemon.watchdog_active": "  🛡️  Watchdog actif — redémarrage automatique si le bot tombe",
    "daemon.watchdog_ctrl_c": "     Ctrl+C pour arrêter\n",
    "daemon.retrying": "  🔄 Nouvel essai dans 5s...",
    "daemon.countdown": "     {n}...",
    "daemon.bot_started": "  🤖 Bot démarré (PID {pid})",
    "daemon.bot_finished_ok": "  ✅ Bot terminé normalement (PID {pid})",
    "daemon.bot_finished_code": "  ⚠️  Bot terminé avec le code {code}, redémarrage...",
    "daemon.not_running": "  Le bot n'est pas en cours d'exécution.",
    "daemon.invalid_pid": "  PID invalide, fichier nettoyé.",
    "daemon.stopped": "  ✅ Bot arrêté (PID {pid})",
    "daemon.status_not_running": "  ❌ Le bot n'est pas en cours d'exécution",
    "daemon.status_invalid_pid": "  ❌ PID invalide, fichier nettoyé.",
    "daemon.status_running": "  ✅ Bot en cours d'exécution (PID {pid})",
    "daemon.status_log": "     Journal : {path} ({size})",
    "daemon.status_stale": "  ❌ Le fichier PID existe, mais le processus n'est plus actif.",
    "daemon.no_log": "  Pas encore de fichier journal.",
    "daemon.logs_header": "  📄 Dernières {count} lignes de {path} :\n",
    # --- pipeline.py ---
    "pipeline.no_api_key": "ERREUR : GOOGLE_API_KEY non configurée. Exécute : python run.py setup",
    "pipeline.no_video_id": "ERREUR : impossible d'extraire un ID de : {url}",
    "pipeline.video": "🎬 Vidéo : {url}",
    "pipeline.fetching": "📥 Récupération de la transcription...",
    "pipeline.no_transcript": "❌ Impossible d'obtenir une transcription.",
    "pipeline.transcript_chars": "📏 Transcription : {count} caractères",
    "pipeline.summarizing": "🤖 Résumé avec Gemini...",
    "pipeline.long_summary_note": "⏳ Cela peut prendre un peu plus de temps que d'habitude.",
    "pipeline.error": "❌ {error}",
    "pipeline.out_of_band": "⚠️ Remarque : le résumé n'a pas atteint la bande cible de 1780–1980 caractères ({chars} caractères) ; sans tentative dans la bande après les réessais, aucun résumé n'est livré.",
    "pipeline.saved": "📄 Résumé enregistré dans : {path}",
    "pipeline.usage": "Utilisation : python src/pipeline.py <url> [-o fichier]",
    # --- run.py ---
    "run.description": "YouTube Summarizer — Bot de transcription et de résumé",
    "run.epilog": (
        "Exemples :\n"
        "  python run.py                  Menu interactif\n"
        "  python run.py setup            Assistant de configuration\n"
        "  python run.py bot              Démarrer le bot au premier plan\n"
        "  python run.py start            Démarrer le bot en arrière-plan\n"
        "  python run.py stop             Arrêter le bot\n"
        "  python run.py restart          Redémarrer le bot\n"
        "  python run.py status           Voir l'état du bot\n"
        "  python run.py logs             Voir les dernières lignes du journal\n"
        "  python run.py forever          Watchdog : redémarrage automatique en cas d'échec\n"
        "  python run.py pipeline <url>   Transcrire et résumer une vidéo\n"
        "  python run.py pipeline <url> -o resume.md\n"
    ),
    "run.setup.help": "Configuration initiale",
    "run.setup.tui": "Utiliser l'interface terminal",
    "run.setup.gui": "Utiliser l'interface graphique",
    "run.bot.help": "Démarrer le bot au premier plan",
    "run.start.help": "Démarrer le bot en arrière-plan",
    "run.stop.help": "Arrêter le bot en arrière-plan",
    "run.restart.help": "Redémarrer le bot",
    "run.status.help": "Vérifier l'état du bot",
    "run.logs.help": "Voir les dernières lignes du journal",
    "run.forever.help": "Watchdog : redémarrage automatique si le bot échoue",
    "run.pipeline.help": "Pipeline CLI : transcription + résumé",
    "run.pipeline.url": "URL de la vidéo YouTube",
    "run.pipeline.output": "Enregistrer le résumé dans un fichier",
    "run.configure_first": "❌ Configure d'abord les identifiants : python run.py setup",
}

_IT = {
    # --- bot.py: messaggi Telegram ---
    "bot.ticker.1": "⚙️ L'elaborazione è ancora in corso, generazione del riassunto...",
    "bot.ticker.2": "⚙️ Sto ancora lavorando al tuo riassunto, verifico la struttura...",
    "bot.ticker.3": "⚙️ Generazione dei dettagli e formattazione della risposta...",
    "bot.ticker.4": "⚙️ Il processo sta richiedendo un po' più del solito, ci sto ancora lavorando...",
    "bot.ticker.elapsed": "({elapsed}s trascorsi)",
    "bot.start": (
        "🎬 <b>YouTube Summarizer</b>\n\n"
        "Inviami un link di YouTube e ti restituirò un riassunto "
        "ottimizzato per Discord.\n\n"
        "<b>Comandi:</b>\n"
        "/help — Guida dettagliata\n"
        "/retry — Riprova i video non riusciti"
    ),
    "bot.help": (
        "<b>Comandi:</b>\n"
        "/start — Info\n"
        "/help — Questa guida\n"
        "/retry — Riprova i video non riusciti\n\n"
        "<b>Suggerimenti:</b>\n"
        "• Se un video non riesce, puoi reinviare il link per riprovare\n"
        "• Se l'errore persiste, usa /retry per vedere quali errori si possono riprovare\n"
        "• Gli errori sono di solito temporanei (limite di richieste, IP bloccato, ecc.)\n"
    ),
    "bot.retry.empty": "📭 Non ci sono video in cache da riprovare.",
    "bot.retry.cleared": (
        "🔄 Cache dei video cancellata.\n"
        "Puoi reinviare qualsiasi link (che sia fallito o già completato in precedenza) e ci riproverò."
    ),
    "bot.no_video_id": "❌ Non sono riuscito a estrarre l'ID del video.",
    "bot.already_processed": (
        "⏭️ Il video <code>{video_id}</code> è già stato elaborato. "
        "Usa /retry se vuoi forzare un nuovo tentativo."
    ),
    "bot.processing": "⏳ Recupero della trascrizione e riassunto in corso...",
    "bot.long_summary_note": "⏳ Potrebbe richiedere un po' più di tempo del solito.",
    "bot.no_transcript": (
        "❌ Non sono riuscito a ottenere la trascrizione. Il video potrebbe non avere sottotitoli "
        "o YouTube sta bloccando l'IP.\n\n"
        "📌 <b>Puoi reinviare il link</b> per riprovare automaticamente.\n"
        "Oppure usa /retry per gestire gli errori."
    ),
    "bot.gemini_error": "❌ Errore durante il riassunto: {error}\n\nReinvia il link per riprovare.",
    "bot.out_of_band": "⚠️ Questo riassunto non ha raggiunto la banda obiettivo (1780–1980 caratteri) dopo tutti i tentativi ({chars} caratteri); senza un tentativo entro la banda, non viene consegnato alcun riassunto.",
    # --- comuni ---
    "common.press_enter": "  Premi Invio...",
    "common.press_enter_continue": "  Premi Invio per continuare...",
    "common.optional": "(facoltativo)",
    "common.optional_suffix": " (facoltativo)",
    # --- config.py: aiuto di ogni campo (lo mostrano TUI e GUI) ---
    "config.help.GOOGLE_API_KEY": "https://aistudio.google.com/app/apikey",
    "config.help.TELEGRAM_BOT_TOKEN": "Crea un bot con @BotFather su Telegram",
    "config.help.NG_EMAIL": "Facoltativo — https://notegpt.io — per trascrizioni più affidabili",
    "config.help.NG_PASSWORD": "Facoltativo — password di NoteGPT",
    "config.help.SUMMARY_LANGUAGE": "Facoltativo — lingua del riassunto (predefinita: es)",
    "config.help.UI_LANGUAGE": "Facoltativo — lingua dell'interfaccia (predefinita: es)",
    "config.help.GEMINI_MODEL": "Facoltativo — modello principale (predefinito: gemini-3.5-flash-lite)",
    # --- tui.py: assistente di configurazione ---
    "tui.setup.title": "YouTube Summarizer — Configurazione",
    "tui.status.current": "  Stato attuale:\n",
    "tui.status.empty": "(vuoto)",
    "tui.menu.options": "  Opzioni:",
    "tui.menu.configure_one": "    [1] Configura una variabile",
    "tui.menu.configure_all": "    [2] Configura tutto",
    "tui.menu.validate": "    [3] Convalida la configurazione",
    "tui.menu.help": "    [4] Guida — dove trovo ogni chiave?",
    "tui.menu.back": "    [5] Indietro",
    "tui.menu.select": "  Seleziona [1-5]: ",
    "tui.invalid_option_nl": "\n  Opzione non valida.",
    "tui.invalid_option": "  Opzione non valida.",
    "tui.configure_var.title": "Configura variabile",
    "tui.back_item": "    [{n}] Indietro",
    "tui.select_range": "  Seleziona [1-{n}]: ",
    "tui.saved": "\n  ✓ {key} salvata",
    "tui.configure_all.title": "Configura tutto",
    "tui.all_saved": "\n  ✓ Configurazione salvata",
    "tui.field.required": " (obbligatorio)",
    "tui.field.current": "    Attuale: {masked}",
    "tui.field.delete_hint": "    Digita «-» per eliminare il valore salvato",
    "tui.field.deleted": "  Valore eliminato",
    "tui.field.new_value": "    Nuovo valore (Invio = mantieni): ",
    "tui.validate.title": "Convalida della configurazione",
    "tui.validate.ok": "  ✅ Tutte le variabili obbligatorie sono configurate.\n",
    "tui.validate.optional_missing": "     ⬜ {key} — facoltativa, non configurata",
    "tui.validate.missing": "  ❌ Mancano le seguenti variabili obbligatorie:\n",
    "tui.validate.missing_item": "     - {key} ({label})",
    "tui.validate.run_setup": "  Esegui 'python run.py setup' per configurarle.",
    "tui.help.title": "Guida — Dove trovo ogni chiave?",
    # --- tui.py: menu principale ---
    "tui.main.title": "YouTube Summarizer v0",
    "tui.main.config_ok": "  ✅ Configurazione minima presente\n",
    "tui.main.config_incomplete": "  ❌ Configurazione incompleta — esegui prima 'setup'\n",
    "tui.main.opt_configure": "  [1] Configura",
    "tui.main.opt_bot_fg": "  [2] Avvia bot (primo piano)",
    "tui.main.opt_bot_bg": "  [3] Avvia bot (in background)",
    "tui.main.opt_watchdog": "  [4] Watchdog — riavvio automatico in caso di errore",
    "tui.main.opt_status": "  [5] Mostra stato",
    "tui.main.opt_logs": "  [6] Mostra log",
    "tui.main.opt_stop": "  [7] Arresta bot",
    "tui.main.opt_restart": "  [8] Riavvia bot",
    "tui.main.opt_pipeline": "  [9] Pipeline CLI — trascrivi un video",
    "tui.main.opt_exit": "  [0] Esci",
    "tui.main.select": "  Seleziona [0-9]: ",
    "tui.configure_first": "\n  ❌ Configura prima le credenziali.",
    "tui.starting_fg": "\n  Avvio del bot in primo piano...",
    "tui.ctrl_c_hint": "  Premi Ctrl+C per arrestare.\n",
    "tui.press_enter_start": "  Premi Invio per avviare...",
    "tui.press_enter_nl": "\n  Premi Invio...",
    "tui.pipeline.url_prompt": "  URL di YouTube: ",
    # --- gui.py ---
    "gui.no_tkinter": "tkinter non è disponibile su questo sistema.",
    "gui.title": "YouTube Summarizer — Configurazione",
    "gui.subtitle": "Inserisci le credenziali necessarie per il bot.",
    "gui.show_passwords": "Mostra password",
    "gui.missing_fields": "Campi obbligatori mancanti:\n{fields}",
    "gui.missing_field_line": "  • {label}",
    "gui.dialog.error": "Errore",
    "gui.dialog.saved": "Salvato",
    "gui.saved_msg": "Configurazione salvata correttamente.",
    "gui.validate": "Convalida",
    "gui.save_exit": "Salva ed esci",
    "gui.cancel": "Annulla",
    # --- daemon.py ---
    "daemon.kill_error": "  Errore durante l'arresto del PID {pid}: {error}",
    "daemon.already_running": "  Il bot è già in esecuzione (PID {pid})",
    "daemon.start_locked": "  Un altro avvio è già in corso; attendi che finisca",
    "daemon.stop_failed": "  ⚠️ Impossibile arrestare il bot (PID {pid}); è ancora attivo",
    "daemon.started": "  ✅ Bot avviato e operativo (PID {pid})",
    "daemon.log_line": "     Log: {path}",
    "daemon.failed_start": "  ❌ Il bot non si è avviato correttamente entro {timeout}s.",
    "daemon.check_log": "     Controlla: tail -30 {path}",
    "daemon.watchdog_active": "  🛡️  Watchdog attivo — riavvio automatico se il bot si arresta",
    "daemon.watchdog_ctrl_c": "     Ctrl+C per arrestare\n",
    "daemon.retrying": "  🔄 Nuovo tentativo tra 5s...",
    "daemon.countdown": "     {n}...",
    "daemon.bot_started": "  🤖 Bot avviato (PID {pid})",
    "daemon.bot_finished_ok": "  ✅ Bot terminato normalmente (PID {pid})",
    "daemon.bot_finished_code": "  ⚠️  Bot terminato con codice {code}, riavvio in corso...",
    "daemon.not_running": "  Il bot non è in esecuzione.",
    "daemon.invalid_pid": "  PID non valido, file ripulito.",
    "daemon.stopped": "  ✅ Bot arrestato (PID {pid})",
    "daemon.status_not_running": "  ❌ Il bot non è in esecuzione",
    "daemon.status_invalid_pid": "  ❌ PID non valido, file ripulito.",
    "daemon.status_running": "  ✅ Bot in esecuzione (PID {pid})",
    "daemon.status_log": "     Log: {path} ({size})",
    "daemon.status_stale": "  ❌ Il file PID esiste, ma il processo non è più attivo.",
    "daemon.no_log": "  Non esiste ancora un file di log.",
    "daemon.logs_header": "  📄 Ultime {count} righe di {path}:\n",
    # --- pipeline.py ---
    "pipeline.no_api_key": "ERRORE: GOOGLE_API_KEY non configurata. Esegui: python run.py setup",
    "pipeline.no_video_id": "ERRORE: impossibile estrarre l'ID da: {url}",
    "pipeline.video": "🎬 Video: {url}",
    "pipeline.fetching": "📥 Recupero della trascrizione...",
    "pipeline.no_transcript": "❌ Impossibile ottenere la trascrizione.",
    "pipeline.transcript_chars": "📏 Trascrizione: {count} caratteri",
    "pipeline.summarizing": "🤖 Riassunto con Gemini...",
    "pipeline.long_summary_note": "⏳ Potrebbe richiedere un po' più di tempo del solito.",
    "pipeline.error": "❌ {error}",
    "pipeline.out_of_band": "⚠️ Avviso: il riassunto non ha raggiunto la banda obiettivo di 1780–1980 caratteri ({chars} caratteri); senza un tentativo entro la banda dopo i tentativi, non viene consegnato alcun riassunto.",
    "pipeline.saved": "📄 Riassunto salvato in: {path}",
    "pipeline.usage": "Uso: python src/pipeline.py <url> [-o file]",
    # --- run.py ---
    "run.description": "YouTube Summarizer — Bot di trascrizione e riassunto",
    "run.epilog": (
        "Esempi:\n"
        "  python run.py                  Menu interattivo\n"
        "  python run.py setup            Assistente di configurazione\n"
        "  python run.py bot              Avvia il bot in primo piano\n"
        "  python run.py start            Avvia il bot in background\n"
        "  python run.py stop             Arresta il bot\n"
        "  python run.py restart          Riavvia il bot\n"
        "  python run.py status           Mostra lo stato del bot\n"
        "  python run.py logs             Mostra le ultime righe del log\n"
        "  python run.py forever          Watchdog: riavvio automatico in caso di errore\n"
        "  python run.py pipeline <url>   Trascrivi e riassumi un video\n"
        "  python run.py pipeline <url> -o riassunto.md\n"
    ),
    "run.setup.help": "Configurazione iniziale",
    "run.setup.tui": "Usa l'interfaccia da terminale",
    "run.setup.gui": "Usa l'interfaccia grafica",
    "run.bot.help": "Avvia il bot in primo piano",
    "run.start.help": "Avvia il bot in background",
    "run.stop.help": "Arresta il bot in background",
    "run.restart.help": "Riavvia il bot",
    "run.status.help": "Verifica lo stato del bot",
    "run.logs.help": "Mostra le ultime righe del log",
    "run.forever.help": "Watchdog: riavvio automatico se il bot si arresta",
    "run.pipeline.help": "Pipeline CLI: trascrizione + riassunto",
    "run.pipeline.url": "URL del video di YouTube",
    "run.pipeline.output": "Salva il riassunto in un file",
    "run.configure_first": "❌ Configura prima le credenziali: python run.py setup",
}

_ZH = {
    # --- bot.py:Telegram 消息 ---
    "bot.ticker.1": "⚙️ 处理仍在进行中,正在生成摘要…",
    "bot.ticker.2": "⚙️ 仍在处理你的摘要,正在检查结构…",
    "bot.ticker.3": "⚙️ 正在生成细节并格式化回复…",
    "bot.ticker.4": "⚙️ 处理时间比平时稍长,仍在继续…",
    "bot.ticker.elapsed": "(已耗时 {elapsed} 秒)",
    "bot.start": (
        "🎬 <b>YouTube Summarizer</b>\n\n"
        "发送一个 YouTube 链接给我,我会返回一份针对 Discord 优化的摘要。\n\n"
        "<b>命令:</b>\n"
        "/help — 详细帮助\n"
        "/retry — 重试失败的视频"
    ),
    "bot.help": (
        "<b>命令:</b>\n"
        "/start — 简介\n"
        "/help — 本帮助\n"
        "/retry — 重试失败的视频\n\n"
        "<b>提示:</b>\n"
        "• 如果视频处理失败,可以重新发送链接重试\n"
        "• 如果错误持续存在,使用 /retry 查看可重试的失败记录\n"
        "• 失败通常是暂时的(速率限制、IP 被封等)\n"
    ),
    "bot.retry.empty": "📭 缓存中没有可重试的视频。",
    "bot.retry.cleared": (
        "🔄 视频缓存已清除。\n"
        "你可以重新发送任何链接(无论之前失败还是已完成),我会再次尝试。"
    ),
    "bot.no_video_id": "❌ 无法提取视频 ID。",
    "bot.already_processed": (
        "⏭️ 视频 <code>{video_id}</code> 之前已处理过。如需强制重试,请使用 /retry。"
    ),
    "bot.processing": "⏳ 正在获取字幕并生成摘要…",
    "bot.long_summary_note": "⏳ 这可能比平时需要多一点时间。",
    "bot.no_transcript": (
        "❌ 无法获取字幕。该视频可能没有字幕,或 YouTube 正在封锁该 IP。\n\n"
        "📌 <b>你可以重新发送链接</b>以自动重试。\n"
        "或使用 /retry 管理失败记录。"
    ),
    "bot.gemini_error": "❌ 生成摘要时出错:{error}\n\n请重新发送链接以重试。",
    "bot.out_of_band": "⚠️ 这篇摘要经过所有尝试仍未达到目标区间（1780–1980 个字符），最接近的一次为 {chars} 个字符；没有一次进入区间，因此不交付任何摘要。",
    # --- 通用 ---
    "common.press_enter": "  按回车键…",
    "common.press_enter_continue": "  按回车键继续…",
    "common.optional": "(可选)",
    "common.optional_suffix": " (可选)",
    # --- config.py:每个字段的帮助(TUI 和 GUI 显示)---
    "config.help.GOOGLE_API_KEY": "https://aistudio.google.com/app/apikey",
    "config.help.TELEGRAM_BOT_TOKEN": "在 Telegram 中通过 @BotFather 创建机器人",
    "config.help.NG_EMAIL": "可选 — https://notegpt.io — 用于更可靠的字幕获取",
    "config.help.NG_PASSWORD": "可选 — NoteGPT 密码",
    "config.help.SUMMARY_LANGUAGE": "可选 — 摘要语言(默认:es)",
    "config.help.UI_LANGUAGE": "可选 — 界面语言(默认:es)",
    "config.help.GEMINI_MODEL": "可选 — 主模型(默认:gemini-3.5-flash-lite)",
    # --- tui.py:设置向导 ---
    "tui.setup.title": "YouTube Summarizer — 设置",
    "tui.status.current": "  当前状态:\n",
    "tui.status.empty": "(空)",
    "tui.menu.options": "  选项:",
    "tui.menu.configure_one": "    [1] 配置单个变量",
    "tui.menu.configure_all": "    [2] 配置全部变量",
    "tui.menu.validate": "    [3] 验证配置",
    "tui.menu.help": "    [4] 帮助 — 每个密钥从哪里获取?",
    "tui.menu.back": "    [5] 返回",
    "tui.menu.select": "  请选择 [1-5]: ",
    "tui.invalid_option_nl": "\n  无效的选项。",
    "tui.invalid_option": "  无效的选项。",
    "tui.configure_var.title": "配置变量",
    "tui.back_item": "    [{n}] 返回",
    "tui.select_range": "  请选择 [1-{n}]: ",
    "tui.saved": "\n  ✓ {key} 已保存",
    "tui.configure_all.title": "配置全部",
    "tui.all_saved": "\n  ✓ 配置已保存",
    "tui.field.required": " (必填)",
    "tui.field.current": "    当前值:{masked}",
    "tui.field.delete_hint": "    输入 «-» 删除已保存的值",
    "tui.field.deleted": "  值已删除",
    "tui.field.new_value": "    新值(回车 = 保持不变): ",
    "tui.validate.title": "配置验证",
    "tui.validate.ok": "  ✅ 所有必填变量均已配置。\n",
    "tui.validate.optional_missing": "     ⬜ {key} — 可选,未配置",
    "tui.validate.missing": "  ❌ 缺少以下必填变量:\n",
    "tui.validate.missing_item": "     - {key} ({label})",
    "tui.validate.run_setup": "  运行 'python run.py setup' 进行配置。",
    "tui.help.title": "帮助 — 每个密钥从哪里获取?",
    # --- tui.py:主菜单 ---
    "tui.main.title": "YouTube Summarizer v0",
    "tui.main.config_ok": "  ✅ 已具备最低配置\n",
    "tui.main.config_incomplete": "  ❌ 配置不完整 — 请先运行 'setup'\n",
    "tui.main.opt_configure": "  [1] 配置",
    "tui.main.opt_bot_fg": "  [2] 启动机器人(前台)",
    "tui.main.opt_bot_bg": "  [3] 启动机器人(后台)",
    "tui.main.opt_watchdog": "  [4] 看门狗 — 失败时自动重启",
    "tui.main.opt_status": "  [5] 查看状态",
    "tui.main.opt_logs": "  [6] 查看日志",
    "tui.main.opt_stop": "  [7] 停止机器人",
    "tui.main.opt_restart": "  [8] 重启机器人",
    "tui.main.opt_pipeline": "  [9] CLI 流水线 — 转录一个视频",
    "tui.main.opt_exit": "  [0] 退出",
    "tui.main.select": "  请选择 [0-9]: ",
    "tui.configure_first": "\n  ❌ 请先配置凭据。",
    "tui.starting_fg": "\n  正在前台启动机器人…",
    "tui.ctrl_c_hint": "  按 Ctrl+C 停止。\n",
    "tui.press_enter_start": "  按回车键启动…",
    "tui.press_enter_nl": "\n  按回车键…",
    "tui.pipeline.url_prompt": "  YouTube URL: ",
    # --- gui.py ---
    "gui.no_tkinter": "此系统不支持 tkinter。",
    "gui.title": "YouTube Summarizer — 设置",
    "gui.subtitle": "填写机器人所需的凭据。",
    "gui.show_passwords": "显示密码",
    "gui.missing_fields": "缺少必填字段:\n{fields}",
    "gui.missing_field_line": "  • {label}",
    "gui.dialog.error": "错误",
    "gui.dialog.saved": "已保存",
    "gui.saved_msg": "配置已成功保存。",
    "gui.validate": "验证",
    "gui.save_exit": "保存并退出",
    "gui.cancel": "取消",
    # --- daemon.py ---
    "daemon.kill_error": "  停止 PID {pid} 时出错:{error}",
    "daemon.already_running": "  机器人已在运行(PID {pid})",
    "daemon.start_locked": "  另一个启动正在进行中；请等待其完成",
    "daemon.stop_failed": "  ⚠️ 无法停止机器人（PID {pid}）；它仍在运行",
    "daemon.started": "  ✅ 机器人已启动并正常运行(PID {pid})",
    "daemon.log_line": "     日志:{path}",
    "daemon.failed_start": "  ❌ 机器人在 {timeout} 秒内未能正确启动。",
    "daemon.check_log": "     查看:tail -30 {path}",
    "daemon.watchdog_active": "  🛡️  看门狗已启用 — 机器人失败时自动重启",
    "daemon.watchdog_ctrl_c": "     按 Ctrl+C 停止\n",
    "daemon.retrying": "  🔄 5 秒后重试…",
    "daemon.countdown": "     {n}…",
    "daemon.bot_started": "  🤖 机器人已启动(PID {pid})",
    "daemon.bot_finished_ok": "  ✅ 机器人已正常结束(PID {pid})",
    "daemon.bot_finished_code": "  ⚠️  机器人以代码 {code} 退出,正在重启…",
    "daemon.not_running": "  机器人未在运行。",
    "daemon.invalid_pid": "  PID 无效,文件已清理。",
    "daemon.stopped": "  ✅ 机器人已停止(PID {pid})",
    "daemon.status_not_running": "  ❌ 机器人未在运行",
    "daemon.status_invalid_pid": "  ❌ PID 无效,文件已清理。",
    "daemon.status_running": "  ✅ 机器人正在运行(PID {pid})",
    "daemon.status_log": "     日志:{path}({size})",
    "daemon.status_stale": "  ❌ PID 文件存在,但进程已不再运行。",
    "daemon.no_log": "  尚无日志文件。",
    "daemon.logs_header": "  📄 {path} 的最后 {count} 行:\n",
    # --- pipeline.py ---
    "pipeline.no_api_key": "错误:未配置 GOOGLE_API_KEY。请运行:python run.py setup",
    "pipeline.no_video_id": "错误:无法从以下地址提取 ID:{url}",
    "pipeline.video": "🎬 视频:{url}",
    "pipeline.fetching": "📥 正在获取字幕…",
    "pipeline.no_transcript": "❌ 无法获取字幕。",
    "pipeline.transcript_chars": "📏 字幕:{count} 个字符",
    "pipeline.summarizing": "🤖 正在用 Gemini 生成摘要…",
    "pipeline.long_summary_note": "⏳ 这可能比平时需要多一点时间。",
    "pipeline.error": "❌ {error}",
    "pipeline.out_of_band": "⚠️ 提示：摘要未达到 1780–1980 个字符的目标区间（{chars} 个字符）；重试后仍无尝试进入区间，不交付任何摘要。",
    "pipeline.saved": "📄 摘要已保存到:{path}",
    "pipeline.usage": "用法:python src/pipeline.py <url> [-o 文件]",
    # --- run.py ---
    "run.description": "YouTube Summarizer — 转录与摘要机器人",
    "run.epilog": (
        "示例:\n"
        "  python run.py                  交互式菜单\n"
        "  python run.py setup            设置向导\n"
        "  python run.py bot              在前台启动机器人\n"
        "  python run.py start            在后台启动机器人\n"
        "  python run.py stop             停止机器人\n"
        "  python run.py restart          重启机器人\n"
        "  python run.py status           查看机器人状态\n"
        "  python run.py logs             查看日志的最后几行\n"
        "  python run.py forever          看门狗:失败时自动重启\n"
        "  python run.py pipeline <url>   转录并摘要一个视频\n"
        "  python run.py pipeline <url> -o summary.md\n"
    ),
    "run.setup.help": "初始设置",
    "run.setup.tui": "使用终端界面",
    "run.setup.gui": "使用图形界面",
    "run.bot.help": "在前台启动机器人",
    "run.start.help": "在后台启动机器人",
    "run.stop.help": "停止后台机器人",
    "run.restart.help": "重启机器人",
    "run.status.help": "检查机器人状态",
    "run.logs.help": "查看日志的最后几行",
    "run.forever.help": "看门狗:机器人失败时自动重启",
    "run.pipeline.help": "CLI 流水线:转录 + 摘要",
    "run.pipeline.url": "YouTube 视频 URL",
    "run.pipeline.output": "将摘要保存到文件",
    "run.configure_first": "❌ 请先配置凭据:python run.py setup",
}

CATALOGS: dict[str, dict[str, str]] = {
    "es": _ES,
    "en": _EN,
    "de": _DE,
    "fr": _FR,
    "it": _IT,
    "zh": _ZH,
}


def normalize_language(code: str | None) -> str:
    """Normaliza un código ('en-US', 'ZH_cn'...) al conjunto cerrado.

    Códigos fuera del conjunto cerrado caen al idioma por defecto (es).
    """
    base = (code or "").strip().lower().replace("_", "-").split("-")[0]
    return base if base in SUPPORTED_LANGUAGES else DEFAULT_LANGUAGE


_file_language: str | None = None
_file_language_read = False


def current_language() -> str:
    """Idioma de interfaz vigente según la preferencia UI_LANGUAGE.

    Se lee de la variable de entorno UI_LANGUAGE o, si no está, del .env
    vía config.get_creds() (que fusiona ambos). El valor de fichero se
    lee UNA vez por proceso (M-P14): antes cada t() sin UI_LANGUAGE en
    el entorno re-parseaba el .env entero.
    """
    global _file_language, _file_language_read
    code = os.environ.get("UI_LANGUAGE")
    if not code:
        if not _file_language_read:
            _file_language_read = True
            try:
                try:
                    from .config import get_creds
                except ImportError:
                    from src.config import get_creds
                _file_language = get_creds().get("UI_LANGUAGE")
            except Exception:
                _file_language = None
        code = _file_language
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

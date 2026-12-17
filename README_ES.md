# YouTube Summarizer

Bot de Telegram + CLI para transcribir y resumir vídeos de YouTube.

**Pipeline:** NoteGPT.io → youtube-transcript-api (fallback) → Gemini 3.5 Flash-Lite → Telegram

**Idiomas:** [English](README.md) · Español · [Deutsch](README_DE.md) · [Français](README_FR.md) · [Italiano](README_IT.md) · [中文](README_ZH.md)

Los resúmenes se escriben en español por defecto. `SUMMARY_LANGUAGE` en `.env` acepta es, en, de, fr, it o zh (ver [Idiomas](#idiomas-i18n)).

## Requisitos

- Python 3.14+ (uv provisiona el intérprete)
- [uv](https://docs.astral.sh/uv/): `uv sync` instala el intérprete y las dependencias desde `pyproject.toml` + `uv.lock`

## Instalación

```bash
# Opción A: Linux / macOS
./setup.sh

# Opción B: manual (todas las plataformas)
uv sync
cp .env.example .env
```

## Configuración inicial

```bash
# Terminal (recomendado, sin dependencias extra)
uv run python run.py setup --tui

# Ventana gráfica (tkinter)
uv run python run.py setup --gui

# O edita .env manualmente
nano .env
```

El asistente te guía para configurar:

- `GOOGLE_API_KEY`: [Google AI Studio](https://aistudio.google.com/app/apikey)
- `TELEGRAM_BOT_TOKEN`: [@BotFather](https://t.me/BotFather)
- `NG_EMAIL` / `NG_PASSWORD`: [NoteGPT.io](https://notegpt.io) (opcional)
- `ALLOWED_CHAT_IDS`: ids de chat de Telegram separados por comas (opcional, recomendado): si se configura, el bot **solo** responde a esos chats, para que nadie más gaste tu cuota de Gemini/NoteGPT. Para saber tu chat_id, arranca el bot sin configurarlo, escríbele un mensaje y busca `chat_id=` en el log.

Todas las credenciales se guardan en un `.env` local con permisos `600`.

## Uso

### Bot de Telegram

```bash
# Primer plano (Ctrl+C para detener)
uv run python run.py bot

# Segundo plano (multiplataforma)
uv run python run.py start
uv run python run.py status
uv run python run.py logs
uv run python run.py stop
uv run python run.py restart

# Watchdog: reinicio automático si el bot falla
uv run python run.py forever
```

### CLI (transcripción + resumen)

```bash
uv run python run.py pipeline "https://youtu.be/VIDEO_ID"
uv run python run.py pipeline "https://youtu.be/VIDEO_ID" -o resumen.md
```

### Menú interactivo

```bash
uv run python run.py
```

## App

La misma lógica de resumen también se distribuye como app (`app/`): un núcleo TypeScript con una carcasa de escritorio Tauri, una carcasa Android con Capacitor y una compilación web.

- Web: [marodriguezd.github.io/youtube-summarizer](https://marodriguezd.github.io/youtube-summarizer/) (las credenciales se quedan en la sesión del navegador, no se guarda nada)
- Descargas: APKs y paquetes de escritorio en [GitHub Releases](https://github.com/marodriguezd/youtube-summarizer/releases) (la v0.1.0 es una pre-release)
- Notas de compilación y arquitectura: [app/README.md](app/README.md)

En la app, NoteGPT es opcional: sin credenciales va directa al fallback de subtítulos de YouTube, igual que el bot cuando NoteGPT falla.

### Capturas de pantalla

**Escritorio y web**

![Vista Resumir](docs/screenshots/desktop-summarize.png)

![Vista Historial](docs/screenshots/desktop-history.png)

![Vista Ajustes](docs/screenshots/desktop-settings.png)

**Android**

![Vista Resumir en Android](docs/screenshots/mobile-summarize.png)

## Idiomas (i18n)

El conjunto de idiomas es **cerrado**: exactamente **es, en, de, fr, it, zh** (chino simplificado). Dos preferencias independientes:

- `SUMMARY_LANGUAGE`: el idioma del resumen en sí (por defecto `es`). El conjunto ofrecido es este conjunto cerrado tanto en el lado Python (`LANGUAGE_NAMES` en `src/summarizer.py`) como en el núcleo TypeScript.
- `UI_LANGUAGE`: el idioma de los mensajes del bot y de la interfaz de configuración/CLI (por defecto `es`), resuelto por el mecanismo de catálogos de `src/i18n.py` con fallback *idioma → en → es → clave*.

Los seis catálogos están **completos**: es (fuente), en, de, fr, it y zh, en ambos lados (135 claves en `src/i18n.py`, 29 claves de UI en `app/ui/i18n.ts`), con tests de paridad que comprueban claves y marcadores idénticos en los seis idiomas; el fallback solo actúa ante claves ausentes. En la app (`app/`), una única preferencia de idioma gobierna tanto el idioma del resumen como el de la interfaz.

## Formato de salida

El prompt de resumen (`SUMMARIZER_PROMPT` en `src/summarizer.py`) es un contrato fijo, no un ajuste: es byte a byte idéntico en el bot Python y en el núcleo TypeScript, y los tests guardarraíl fallan si un lado cambia sin el otro. Pide a Gemini un resumen en Markdown de **1780 a 1980 caracteres** (el 89–99% del límite de 2000 caracteres por mensaje de Discord), con una sección de puntos principales, una conclusión y un enlace al vídeo.

Cada respuesta se verifica contra esa banda y las secciones exigidas. Si una respuesta no pasa, el bot reintenta añadiendo los motivos del fallo a la petición, hasta 10 intentos (`MAX_SUMMARY_ATTEMPTS`). Si ningún intento pasa, entrega el más cercano con un aviso visible de que el resumen está fuera de la banda objetivo, en lugar de no entregar nada.

Para cambiar el idioma de salida, ajusta `SUMMARY_LANGUAGE`. Editar el propio prompt es un cambio de producto: hay que editar ambas implementaciones a la vez y regenerar las fixtures de conformidad compartidas (`npm --prefix app run gen-fixtures`), o los guardarraíles lo rechazarán (con razón).

## Privacidad

- La URL del vídeo va a NoteGPT.io para la transcripción (o a los endpoints de subtítulos de YouTube cuando responde el fallback).
- El texto de la transcripción va a la API de Gemini de Google para producir el resumen.
- El resumen terminado va a Telegram (bot) o se queda en la app.
- Las credenciales viven en el `.env` local (permisos `600`). En la app, los dos secretos se guardan en el keychain del SO (escritorio) o en el Android Keystore; en la compilación web viven solo en la sesión del navegador.

## Producción

### Recomendaciones de despliegue

| Escenario | Comando / herramienta |
|-----------|----------------------|
| Docker | `python run.py forever` como entrypoint |
| systemd | Ejecutar `python run.py forever` en el servicio |
| supervisord | `command=python run.py forever` |
| VPS | `python run.py start` + cron que ejecute `python run.py start` cada hora |
| Windows (bandeja) | `python run.py start` |
| Linux/macOS (CLI) | `./start.sh` |

### Watchdog (reinicio automático)

```bash
uv run python run.py forever
```

Lanza el bot con un watchdog que lo reinicia automáticamente si falla.
Corre en primer plano. Ideal como entrypoint de Docker o servicio de systemd.

### Logs

```bash
# Ver las últimas líneas
uv run python run.py logs

# Ver el log completo
cat logs/bot.log
```

Los logs se escriben en `logs/bot.log`. El propio daemon lo rota al arrancar cuando supera los 5 MB y conserva 3 copias; no hace falta configurar logrotate externo.

## Estructura

```
src/
├── bot.py           Bot de Telegram (polling continuo)
├── transcriber.py   Transcripción: NoteGPT + youtube-transcript-api
├── summarizer.py    Resumen con Gemini 3.5 Flash-Lite
├── pipeline.py      CLI unificado
├── config.py        Gestor de configuración (.env)
├── i18n.py          Catálogos de mensajes (es, en, de, fr, it, zh)
├── tui.py           Asistente de configuración por terminal
├── gui.py           Asistente gráfico de configuración (tkinter)
└── daemon.py        Gestor de procesos en segundo plano
run.py               Punto de entrada unificado
app/                 Núcleo TypeScript + carcasas Tauri/Capacitor (ver app/README.md)
```

## Licencia

GPL-3.0-only: ver [LICENSE](LICENSE).

# YouTube Summarizer

Telegram bot + CLI to transcribe and summarize YouTube videos.

**Pipeline:** NoteGPT.io → youtube-transcript-api (fallback) → Gemini 3.5 Flash-Lite → Telegram

> 💡 **Default language:** The built-in summarization prompt is in **Spanish** and produces output in Spanish. You can change both the language and the output format by editing the `SUMMARIZER_PROMPT` variable in `src/summarizer.py`. See [Customization](#customization) below.

> 🌐 **Versión en español:** [README.es.md](README.es.md)

## Requirements

- Python 3.14+ (lo provisiona uv)
- [uv](https://docs.astral.sh/uv/) — `uv sync` instala intérprete y dependencias desde `pyproject.toml` + `uv.lock`

## Installation

```bash
# Option A: Linux / macOS
./setup.sh

# Option B: manual (all platforms)
uv sync
cp .env.example .env
```

## Setup

```bash
# Terminal (recommended, no extra dependencies)
uv run python run.py setup --tui

# GUI window (tkinter)
uv run python run.py setup --gui

# Or edit .env manually
nano .env
```

The setup wizard will guide you through configuring:
- `GOOGLE_API_KEY` — [Google AI Studio](https://aistudio.google.com/app/apikey)
- `TELEGRAM_BOT_TOKEN` — [@BotFather](https://t.me/BotFather)
- `NG_EMAIL` / `NG_PASSWORD` — [NoteGPT.io](https://notegpt.io) (optional)
- `ALLOWED_CHAT_IDS` — comma-separated Telegram chat IDs (optional, recommended): if set, the bot **only** answers those chats, so nobody else can spend your Gemini/NoteGPT quota. To learn your chat ID, start the bot without it, send it a message and look for `chat_id=` in the log.

All credentials are stored in a local `.env` file with `600` permissions.

## Usage

### Telegram Bot

```bash
# Foreground (Ctrl+C to stop)
uv run python run.py bot

# Background (cross-platform)
uv run python run.py start
uv run python run.py status
uv run python run.py logs
uv run python run.py stop
uv run python run.py restart

# Watchdog: auto-restart if the bot crashes (production-ready)
uv run python run.py forever
```

### CLI (transcription + summary)

```bash
uv run python run.py pipeline "https://youtu.be/VIDEO_ID"
uv run python run.py pipeline "https://youtu.be/VIDEO_ID" -o summary.md
```

### Interactive menu

```bash
python run.py
```

## Languages (i18n)

The language set is **closed**: exactly **es, en, de, fr, it, zh** (simplified Chinese). Two independent preferences:

- `SUMMARY_LANGUAGE` — the language of the summary itself (default `es`). The offered set is this closed set on both the Python side (`LANGUAGE_NAMES` in `src/summarizer.py`) and the TypeScript core.
- `UI_LANGUAGE` — the language of the bot messages and the setup/CLI chrome (default `es`), resolved by the catalog mechanism in `src/i18n.py` with fallback *language → en → es → key*.

All six catalogs are **complete** — es (source), en, de, fr, it and zh — on both sides (135 keys in `src/i18n.py`, 29 UI keys in `app/ui/i18n.ts`), with parity tests asserting identical keys and placeholders across the six languages; the fallback only acts on missing keys. In the app (`app/`), a single language preference drives both the summary language and the UI language.

## Customization

The system prompt used to summarize videos is defined in `src/summarizer.py` as the `SUMMARIZER_PROMPT` variable.

By default, it instructs the AI to:
- Act as an expert summarizer
- Write in **Spanish**
- Use Markdown with specific section headers and emojis
- Keep results under 1900 characters
- Output a block ready to copy-paste into Discord

You can edit this prompt to:
- Change the output **language** (e.g., to English, Portuguese, French)
- Modify the **format** (plain text, JSON, HTML, etc.)
- Adjust the **tone** (formal, casual, technical)
- Set a different **character limit**
- Target a different **platform** (email, Twitter, Notion, etc.)

No code changes are needed — just edit the prompt string and restart the bot.

### ⚠️ Character limit enforcement

The summarizer (`call_gemini()` in `src/summarizer.py`) enforces a hard limit of **1900 characters** on the final output. If Gemini returns a summary exceeding this limit, the bot automatically re-requests with a stricter instruction, up to 3 attempts. This guarantees the result always fits without truncation.

> If you change the character limit inside `SUMMARIZER_PROMPT`, remember to also update the `MAX_CHARS` constant inside `call_gemini()` to keep them in sync.

## Production

### Deployment recommendations

| Scenario | Command / Tool |
|----------|---------------|
| Docker | `python run.py forever` as entrypoint |
| systemd | Run `python run.py forever` in the service |
| supervisord | `command=python run.py forever` |
| VPS | `python run.py start` + cron running `python run.py start` every hour |
| Windows (Tray) | `python run.py start` |
| Linux/macOS (CLI) | `./start.sh` |

### Watchdog (auto-restart)

```bash
uv run python run.py forever
```

Launches the bot with a watchdog that automatically restarts it if it crashes.
Runs in the foreground. Ideal as a Docker entrypoint or systemd service.

### Logs

```bash
# View recent lines
uv run python run.py logs

# View full log
cat logs/bot.log
```

Logs are written to `logs/bot.log`. Setting up logrotate on Linux for automatic rotation is recommended.

## Structure

```
src/
├── bot.py           Telegram bot (continuous polling)
├── transcriber.py   Transcription: NoteGPT + youtube-transcript-api
├── summarizer.py    Summarization with Gemini 3.5 Flash-Lite
├── pipeline.py      Unified CLI
├── config.py        Configuration manager (.env)
├── tui.py           Terminal UI setup wizard
├── gui.py           Graphical setup wizard (tkinter)
└── daemon.py        Background process manager
run.py               Unified entry point
```

## License

GPL-3.0-only — see [LICENSE](LICENSE).

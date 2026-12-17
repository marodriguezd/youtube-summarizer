# YouTube Summarizer

Telegram bot + CLI to transcribe and summarize YouTube videos.

**Pipeline:** NoteGPT.io → youtube-transcript-api (fallback) → Gemini 3.5 Flash-Lite → Telegram

**Languages:** English · [Español](README_ES.md) · [Deutsch](README_DE.md) · [Français](README_FR.md) · [Italiano](README_IT.md) · [中文](README_ZH.md)

Summaries are written in Spanish by default. `SUMMARY_LANGUAGE` in `.env` picks any of es, en, de, fr, it, zh (see [Languages](#languages-i18n)).

## Requirements

- Python 3.14+ (uv provisions the interpreter)
- [uv](https://docs.astral.sh/uv/): `uv sync` installs the interpreter and dependencies from `pyproject.toml` + `uv.lock`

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

- `GOOGLE_API_KEY`: [Google AI Studio](https://aistudio.google.com/app/apikey)
- `TELEGRAM_BOT_TOKEN`: [@BotFather](https://t.me/BotFather)
- `NG_EMAIL` / `NG_PASSWORD`: [NoteGPT.io](https://notegpt.io) (optional)
- `ALLOWED_CHAT_IDS`: comma-separated Telegram chat IDs (optional, recommended): if set, the bot **only** answers those chats, so nobody else can spend your Gemini/NoteGPT quota. To learn your chat ID, start the bot without it, send it a message and look for `chat_id=` in the log.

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

# Watchdog: auto-restart if the bot crashes
uv run python run.py forever
```

### CLI (transcription + summary)

```bash
uv run python run.py pipeline "https://youtu.be/VIDEO_ID"
uv run python run.py pipeline "https://youtu.be/VIDEO_ID" -o summary.md
```

### Interactive menu

```bash
uv run python run.py
```

## App

The same summarization logic also ships as an app (`app/`): one TypeScript core with a Tauri desktop shell, a Capacitor Android shell, and a plain web build.

- Web: [marodriguezd.github.io/youtube-summarizer](https://marodriguezd.github.io/youtube-summarizer/) (credentials stay in the browser session, nothing is stored)
- Downloads: APKs and desktop packages on [GitHub Releases](https://github.com/marodriguezd/youtube-summarizer/releases) (v0.1.0 is a pre-release)
- Build and architecture notes: [app/README.md](app/README.md)

In the app, NoteGPT is optional: without credentials it goes straight to the YouTube captions fallback, like the bot does when NoteGPT fails.

### Screenshots

**Desktop and web**

![Summarize view](docs/screenshots/desktop-summarize.png)

![History view](docs/screenshots/desktop-history.png)

![Settings view](docs/screenshots/desktop-settings.png)

**Android**

![Summarize view on Android](docs/screenshots/mobile-summarize.png)

## Languages (i18n)

The language set is **closed**: exactly **es, en, de, fr, it, zh** (simplified Chinese). Two independent preferences:

- `SUMMARY_LANGUAGE`: the language of the summary itself (default `es`). The offered set is this closed set on both the Python side (`LANGUAGE_NAMES` in `src/summarizer.py`) and the TypeScript core.
- `UI_LANGUAGE`: the language of the bot messages and the setup/CLI chrome (default `es`), resolved by the catalog mechanism in `src/i18n.py` with fallback *language → en → es → key*.

All six catalogs are **complete**: es (source), en, de, fr, it and zh, on both sides (135 keys in `src/i18n.py`, 29 UI keys in `app/ui/i18n.ts`), with parity tests asserting identical keys and placeholders across the six languages; the fallback only acts on missing keys. In the app (`app/`), a single language preference drives both the summary language and the UI language.

## Output format

The summarization prompt (`SUMMARIZER_PROMPT` in `src/summarizer.py`) is a fixed contract, not a settings knob: it is byte-identical in the Python bot and the TypeScript core, and guardrail tests fail if one side changes without the other. It asks Gemini for a Markdown summary of **1780 to 1980 characters** (89–99% of Discord's 2000-character message limit), with a main-points section, a conclusion, and a link back to the video.

Every answer is verified against that band and the required sections. If an answer fails, the bot retries with the failure reasons added to the request, up to 10 attempts (`MAX_SUMMARY_ATTEMPTS`). If no attempt passes, it delivers the closest one with a visible warning that the summary is outside the target band, instead of delivering nothing.

To change the output language, set `SUMMARY_LANGUAGE`. Editing the prompt itself is a product change: both implementations must be edited together and the shared conformance fixtures regenerated (`npm --prefix app run gen-fixtures`), or the guardrails will (correctly) refuse it.

## Privacy

- The video URL goes to NoteGPT.io for the transcript (or to YouTube's caption endpoints when the fallback answers).
- The transcript text goes to Google's Gemini API to produce the summary.
- The finished summary goes to Telegram (bot) or stays in the app.
- Credentials live in the local `.env` (permissions `600`). In the app, the two secrets are stored in the OS keychain (desktop) or the Android Keystore; on the web build they live only in the browser session.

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

Logs are written to `logs/bot.log`. The daemon rotates it itself at startup once it passes 5 MB, keeping 3 backups; no external logrotate setup is needed.

## Structure

```
src/
├── bot.py           Telegram bot (continuous polling)
├── transcriber.py   Transcription: NoteGPT + youtube-transcript-api
├── summarizer.py    Summarization with Gemini 3.5 Flash-Lite
├── pipeline.py      Unified CLI
├── config.py        Configuration manager (.env)
├── i18n.py          Message catalogs (es, en, de, fr, it, zh)
├── tui.py           Terminal UI setup wizard
├── gui.py           Graphical setup wizard (tkinter)
└── daemon.py        Background process manager
run.py               Unified entry point
app/                 TypeScript core + Tauri/Capacitor shells (see app/README.md)
```

## License

GPL-3.0-only: see [LICENSE](LICENSE).

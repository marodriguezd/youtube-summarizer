# YouTube Summarizer

Telegram-Bot + CLI zum Transkribieren und Zusammenfassen von YouTube-Videos.

**Pipeline:** NoteGPT.io → youtube-transcript-api (Fallback) → Gemini 3.5 Flash-Lite → Telegram

**Sprachen:** [English](README.md) · [Español](README_ES.md) · Deutsch · [Français](README_FR.md) · [Italiano](README_IT.md) · [中文](README_ZH.md)

Zusammenfassungen werden standardmäßig auf Spanisch geschrieben. `SUMMARY_LANGUAGE` in `.env` akzeptiert es, en, de, fr, it oder zh (siehe [Sprachen](#sprachen-i18n)).

## Voraussetzungen

- Python 3.14+ (uv stellt den Interpreter bereit)
- [uv](https://docs.astral.sh/uv/): `uv sync` installiert Interpreter und Abhängigkeiten aus `pyproject.toml` + `uv.lock`

## Installation

```bash
# Option A: Linux / macOS
./setup.sh

# Option B: manuell (alle Plattformen)
uv sync
cp .env.example .env
```

## Einrichtung

```bash
# Terminal (empfohlen, keine zusätzlichen Abhängigkeiten)
uv run python run.py setup --tui

# GUI-Fenster (tkinter)
uv run python run.py setup --gui

# Oder .env manuell bearbeiten
nano .env
```

Der Einrichtungsassistent führt durch die Konfiguration von:

- `GOOGLE_API_KEY`: [Google AI Studio](https://aistudio.google.com/app/apikey)
- `TELEGRAM_BOT_TOKEN`: [@BotFather](https://t.me/BotFather)
- `NG_EMAIL` / `NG_PASSWORD`: [NoteGPT.io](https://notegpt.io) (optional)
- `ALLOWED_CHAT_IDS`: durch Kommas getrennte Telegram-Chat-IDs (optional, empfohlen): wenn gesetzt, antwortet der Bot **nur** diesen Chats, damit niemand sonst dein Gemini-/NoteGPT-Kontingent verbraucht. Um deine Chat-ID zu erfahren, starte den Bot ohne diese Einstellung, schreibe ihm eine Nachricht und suche im Log nach `chat_id=`.

Alle Zugangsdaten liegen in einer lokalen `.env`-Datei mit `600`-Berechtigungen.

## Verwendung

### Telegram-Bot

```bash
# Vordergrund (Strg+C zum Stoppen)
uv run python run.py bot

# Hintergrund (plattformübergreifend)
uv run python run.py start
uv run python run.py status
uv run python run.py logs
uv run python run.py stop
uv run python run.py restart

# Watchdog: Neustart, wenn der Bot abstürzt
uv run python run.py forever
```

### CLI (Transkription + Zusammenfassung)

```bash
uv run python run.py pipeline "https://youtu.be/VIDEO_ID"
uv run python run.py pipeline "https://youtu.be/VIDEO_ID" -o summary.md
```

### Interaktives Menü

```bash
uv run python run.py
```

## App

Dieselbe Zusammenfassungslogik gibt es auch als App (`app/`): ein TypeScript-Kern mit einer Tauri-Desktop-Hülle, einer Capacitor-Android-Hülle und einem Web-Build.

- Web: [marodriguezd.github.io/youtube-summarizer](https://marodriguezd.github.io/youtube-summarizer/) (Zugangsdaten bleiben in der Browser-Sitzung, nichts wird gespeichert)
- Downloads: APKs und Desktop-Pakete auf [GitHub Releases](https://github.com/marodriguezd/youtube-summarizer/releases) (v0.1.0 ist ein Pre-Release)
- Hinweise zu Build und Architektur: [app/README.md](app/README.md)

In der App ist NoteGPT optional: ohne Zugangsdaten geht sie direkt zum YouTube-Untertitel-Fallback, so wie der Bot, wenn NoteGPT ausfällt.

### Screenshots

**Desktop und Web**

![Ansicht Zusammenfassen](docs/screenshots/desktop-summarize.png)

![Ansicht Verlauf](docs/screenshots/desktop-history.png)

![Ansicht Einstellungen](docs/screenshots/desktop-settings.png)

**Android**

![Ansicht Zusammenfassen auf Android](docs/screenshots/mobile-summarize.png)

## Sprachen (i18n)

Der Sprachsatz ist **geschlossen**: genau **es, en, de, fr, it, zh** (vereinfachtes Chinesisch). Zwei unabhängige Einstellungen:

- `SUMMARY_LANGUAGE`: die Sprache der Zusammenfassung selbst (Standard `es`). Der angebotene Satz ist dieser geschlossene Satz, sowohl auf der Python-Seite (`LANGUAGE_NAMES` in `src/summarizer.py`) als auch im TypeScript-Kern.
- `UI_LANGUAGE`: die Sprache der Bot-Nachrichten und der Einrichtungs-/CLI-Oberfläche (Standard `es`), aufgelöst über den Katalogmechanismus in `src/i18n.py` mit Fallback *Sprache → en → es → Schlüssel*.

Alle sechs Kataloge sind **vollständig**: es (Quelle), en, de, fr, it und zh, auf beiden Seiten (135 Schlüssel in `src/i18n.py`, 29 UI-Schlüssel in `app/ui/i18n.ts`), mit Paritätstests, die identische Schlüssel und Platzhalter über die sechs Sprachen prüfen; der Fallback greift nur bei fehlenden Schlüsseln. In der App (`app/`) steuert eine einzige Spracheinstellung sowohl die Sprache der Zusammenfassung als auch die der Oberfläche.

## Ausgabeformat

Der Zusammenfassungs-Prompt (`SUMMARIZER_PROMPT` in `src/summarizer.py`) ist ein fester Vertrag, keine Einstellung: er ist im Python-Bot und im TypeScript-Kern Byte für Byte identisch, und die Guardrail-Tests schlagen fehl, wenn eine Seite ohne die andere geändert wird. Er verlangt von Gemini eine Markdown-Zusammenfassung von **1780 bis 1980 Zeichen** (89–99% des Discord-Limits von 2000 Zeichen pro Nachricht), mit einem Abschnitt für die Hauptpunkte, einem Fazit und einem Link zurück zum Video.

Jede Antwort wird gegen dieses Band und die geforderten Abschnitte geprüft. Schlägt eine Antwort fehl, wiederholt der Bot den Versuch mit den Fehlergründen in der Anfrage, bis zu 10 Versuche (`MAX_SUMMARY_ATTEMPTS`). Besteht kein Versuch, liefert er den nächstliegenden mit einem sichtbaren Hinweis, dass die Zusammenfassung außerhalb des Zielbands liegt, statt gar nichts zu liefern.

Um die Ausgabesprache zu ändern, setze `SUMMARY_LANGUAGE`. Den Prompt selbst zu ändern ist eine Produktänderung: beide Implementierungen müssen gemeinsam geändert und die gemeinsamen Konformitäts-Fixtures neu erzeugt werden (`python3 app/tools/gen_fixtures.py`), sonst lehnen die Guardrails die Änderung (zu Recht) ab.

## Datenschutz

- Die Video-URL geht für das Transkript an NoteGPT.io (oder an die Untertitel-Endpunkte von YouTube, wenn der Fallback antwortet).
- Der Transkripttext geht zur Erstellung der Zusammenfassung an Googles Gemini-API.
- Die fertige Zusammenfassung geht an Telegram (Bot) oder bleibt in der App.
- Zugangsdaten liegen in der lokalen `.env` (Berechtigungen `600`). In der App werden die beiden Geheimnisse im OS-Keychain (Desktop) oder im Android Keystore gespeichert; im Web-Build leben sie nur in der Browser-Sitzung.

## Produktion

### Empfehlungen für den Betrieb

| Szenario | Befehl / Werkzeug |
|----------|-------------------|
| Docker | `python run.py forever` als Entrypoint |
| systemd | `python run.py forever` im Service ausführen |
| supervisord | `command=python run.py forever` |
| VPS | `python run.py start` + Cron, der `python run.py start` stündlich ausführt |
| Windows (Tray) | `python run.py start` |
| Linux/macOS (CLI) | `./start.sh` |

### Watchdog (automatischer Neustart)

```bash
uv run python run.py forever
```

Startet den Bot mit einem Watchdog, der ihn bei einem Absturz automatisch neu startet.
Läuft im Vordergrund. Ideal als Docker-Entrypoint oder systemd-Service.

### Logs

```bash
# Letzte Zeilen ansehen
uv run python run.py logs

# Vollständiges Log ansehen
cat logs/bot.log
```

Logs landen in `logs/bot.log`. Der Daemon rotiert die Datei beim Start selbst, sobald sie 5 MB überschreitet, und behält 3 Backups; kein externes logrotate nötig.

## Struktur

```
src/
├── bot.py           Telegram-Bot (dauerhaftes Polling)
├── transcriber.py   Transkription: NoteGPT + youtube-transcript-api
├── summarizer.py    Zusammenfassung mit Gemini 3.5 Flash-Lite
├── pipeline.py      Einheitliche CLI
├── config.py        Konfigurationsverwaltung (.env)
├── i18n.py          Nachrichtenkataloge (es, en, de, fr, it, zh)
├── tui.py           Einrichtungsassistent im Terminal
├── gui.py           Grafischer Einrichtungsassistent (tkinter)
└── daemon.py        Verwaltung der Hintergrundprozesse
run.py               Einheitlicher Einstiegspunkt
app/                 TypeScript-Kern + Tauri-/Capacitor-Hüllen (siehe app/README.md)
```

## Lizenz

GPL-3.0-only: siehe [LICENSE](LICENSE).

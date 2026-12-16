# YouTube Summarizer

Bot Telegram + CLI per trascrivere e riassumere video di YouTube.

**Pipeline:** NoteGPT.io → youtube-transcript-api (fallback) → Gemini 3.5 Flash-Lite → Telegram

**Lingue:** [English](README.md) · [Español](README_ES.md) · [Deutsch](README_DE.md) · [Français](README_FR.md) · Italiano · [中文](README_ZH.md)

I riassunti sono scritti in spagnolo per impostazione predefinita. `SUMMARY_LANGUAGE` in `.env` accetta es, en, de, fr, it o zh (vedi [Lingue](#lingue-i18n)).

## Requisiti

- Python 3.14+ (uv fornisce l'interprete)
- [uv](https://docs.astral.sh/uv/): `uv sync` installa interprete e dipendenze da `pyproject.toml` + `uv.lock`

## Installazione

```bash
# Opzione A: Linux / macOS
./setup.sh

# Opzione B: manuale (tutte le piattaforme)
uv sync
cp .env.example .env
```

## Configurazione iniziale

```bash
# Terminale (consigliato, nessuna dipendenza extra)
uv run python run.py setup --tui

# Finestra grafica (tkinter)
uv run python run.py setup --gui

# Oppure modifica .env a mano
nano .env
```

La procedura guidata ti accompagna nella configurazione di:

- `GOOGLE_API_KEY`: [Google AI Studio](https://aistudio.google.com/app/apikey)
- `TELEGRAM_BOT_TOKEN`: [@BotFather](https://t.me/BotFather)
- `NG_EMAIL` / `NG_PASSWORD`: [NoteGPT.io](https://notegpt.io) (opzionale)
- `ALLOWED_CHAT_IDS`: ID di chat Telegram separati da virgole (opzionale, consigliato): se impostato, il bot risponde **solo** a quelle chat, così nessun altro può spendere la tua quota Gemini/NoteGPT. Per conoscere il tuo chat ID, avvia il bot senza questa opzione, scrivigli un messaggio e cerca `chat_id=` nel log.

Tutte le credenziali sono conservate in un `.env` locale con permessi `600`.

## Uso

### Bot Telegram

```bash
# In primo piano (Ctrl+C per fermarlo)
uv run python run.py bot

# In background (multipiattaforma)
uv run python run.py start
uv run python run.py status
uv run python run.py logs
uv run python run.py stop
uv run python run.py restart

# Watchdog: riavvio automatico se il bot cade
uv run python run.py forever
```

### CLI (trascrizione + riassunto)

```bash
uv run python run.py pipeline "https://youtu.be/VIDEO_ID"
uv run python run.py pipeline "https://youtu.be/VIDEO_ID" -o riassunto.md
```

### Menu interattivo

```bash
uv run python run.py
```

## App

La stessa logica di riassunto è distribuita anche come app (`app/`): un nucleo TypeScript con una shell desktop Tauri, una shell Android Capacitor e una build web.

- Web: [marodriguezd.github.io/youtube-summarizer](https://marodriguezd.github.io/youtube-summarizer/) (le credenziali restano nella sessione del browser, non viene salvato nulla)
- Download: APK e pacchetti desktop su [GitHub Releases](https://github.com/marodriguezd/youtube-summarizer/releases) (la v0.1.0 è una pre-release)
- Note su build e architettura: [app/README.md](app/README.md)

Nell'app, NoteGPT è opzionale: senza credenziali va dritta al fallback dei sottotitoli di YouTube, come il bot quando NoteGPT fallisce.

### Schermate

**Desktop e web**

![Vista Riassumi](docs/screenshots/desktop-summarize.png)

![Vista Cronologia](docs/screenshots/desktop-history.png)

![Vista Impostazioni](docs/screenshots/desktop-settings.png)

**Android**

![Vista Riassumi su Android](docs/screenshots/mobile-summarize.png)

## Lingue (i18n)

L'insieme delle lingue è **chiuso**: esattamente **es, en, de, fr, it, zh** (cinese semplificato). Due preferenze indipendenti:

- `SUMMARY_LANGUAGE`: la lingua del riassunto stesso (predefinita `es`). L'insieme offerto è questo insieme chiuso, sia sul lato Python (`LANGUAGE_NAMES` in `src/summarizer.py`) sia nel nucleo TypeScript.
- `UI_LANGUAGE`: la lingua dei messaggi del bot e dell'interfaccia di configurazione/CLI (predefinita `es`), risolta dal meccanismo di cataloghi in `src/i18n.py` con fallback *lingua → en → es → chiave*.

Tutti e sei i cataloghi sono **completi**: es (sorgente), en, de, fr, it e zh, su entrambi i lati (135 chiavi in `src/i18n.py`, 29 chiavi UI in `app/ui/i18n.ts`), con test di parità che verificano chiavi e segnaposto identici nelle sei lingue; il fallback agisce solo sulle chiavi mancanti. Nell'app (`app/`), un'unica preferenza di lingua governa sia la lingua del riassunto sia quella dell'interfaccia.

## Formato di output

Il prompt di riassunto (`SUMMARIZER_PROMPT` in `src/summarizer.py`) è un contratto fisso, non un'impostazione: è identico byte per byte nel bot Python e nel nucleo TypeScript, e i test guardrail falliscono se un lato cambia senza l'altro. Chiede a Gemini un riassunto in Markdown da **1780 a 1980 caratteri** (l'89–99% del limite di 2000 caratteri per messaggio di Discord), con una sezione di punti principali, una conclusione e un link al video.

Ogni risposta viene verificata contro quella banda e le sezioni richieste. Se una risposta non passa, il bot riprova aggiungendo i motivi del fallimento alla richiesta, fino a 10 tentativi (`MAX_SUMMARY_ATTEMPTS`). Se nessun tentativo passa, consegna il più vicino con un avviso visibile che il riassunto è fuori dalla banda obiettivo, invece di non consegnare nulla.

Per cambiare la lingua di output, imposta `SUMMARY_LANGUAGE`. Modificare il prompt stesso è una modifica di prodotto: entrambe le implementazioni vanno modificate insieme e le fixture di conformità condivise rigenerate (`python3 app/tools/gen_fixtures.py`), altrimenti i guardrail lo rifiuteranno (giustamente).

## Privacy

- L'URL del video va a NoteGPT.io per la trascrizione (o agli endpoint dei sottotitoli di YouTube quando risponde il fallback).
- Il testo della trascrizione va all'API Gemini di Google per produrre il riassunto.
- Il riassunto finito va a Telegram (bot) o resta nell'app.
- Le credenziali vivono nel `.env` locale (permessi `600`). Nell'app, i due segreti sono conservati nel keychain del sistema (desktop) o nell'Android Keystore; nella build web vivono solo nella sessione del browser.

## Produzione

### Consigli per il deployment

| Scenario | Comando / strumento |
|----------|---------------------|
| Docker | `python run.py forever` come entrypoint |
| systemd | Eseguire `python run.py forever` nel service |
| supervisord | `command=python run.py forever` |
| VPS | `python run.py start` + cron che esegue `python run.py start` ogni ora |
| Windows (area di notifica) | `python run.py start` |
| Linux/macOS (CLI) | `./start.sh` |

### Watchdog (riavvio automatico)

```bash
uv run python run.py forever
```

Avvia il bot con un watchdog che lo riavvia automaticamente se cade.
Gira in primo piano. Ideale come entrypoint Docker o service systemd.

### Log

```bash
# Vedi le ultime righe
uv run python run.py logs

# Vedi il log completo
cat logs/bot.log
```

I log sono scritti in `logs/bot.log`. Il daemon lo ruota da solo all'avvio quando supera i 5 MB, conservando 3 copie; non serve configurare logrotate esterno.

## Struttura

```
src/
├── bot.py           Bot Telegram (polling continuo)
├── transcriber.py   Trascrizione: NoteGPT + youtube-transcript-api
├── summarizer.py    Riassunto con Gemini 3.5 Flash-Lite
├── pipeline.py      CLI unificata
├── config.py        Gestore della configurazione (.env)
├── i18n.py          Cataloghi dei messaggi (es, en, de, fr, it, zh)
├── tui.py           Assistente di configurazione da terminale
├── gui.py           Assistente grafico di configurazione (tkinter)
└── daemon.py        Gestore dei processi in background
run.py               Punto di ingresso unificato
app/                 Nucleo TypeScript + shell Tauri/Capacitor (vedi app/README.md)
```

## Licenza

GPL-3.0-only: vedi [LICENSE](LICENSE).

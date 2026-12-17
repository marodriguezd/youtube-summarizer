# YouTube Summarizer

Bot Telegram + CLI pour transcrire et résumer des vidéos YouTube.

**Pipeline :** NoteGPT.io → youtube-transcript-api (fallback) → Gemini 3.5 Flash-Lite → Telegram

**Langues :** [English](README.md) · [Español](README_ES.md) · [Deutsch](README_DE.md) · Français · [Italiano](README_IT.md) · [中文](README_ZH.md)

Les résumés sont rédigés en espagnol par défaut. `SUMMARY_LANGUAGE` dans `.env` accepte es, en, de, fr, it ou zh (voir [Langues](#langues-i18n)).

## Prérequis

- Python 3.14+ (uv fournit l'interpréteur)
- [uv](https://docs.astral.sh/uv/) : `uv sync` installe l'interpréteur et les dépendances depuis `pyproject.toml` + `uv.lock`

## Installation

```bash
# Option A : Linux / macOS
./setup.sh

# Option B : manuelle (toutes plateformes)
uv sync
cp .env.example .env
```

## Configuration initiale

```bash
# Terminal (recommandé, sans dépendances supplémentaires)
uv run python run.py setup --tui

# Fenêtre graphique (tkinter)
uv run python run.py setup --gui

# Ou éditer .env à la main
nano .env
```

L'assistant de configuration vous guide pour régler :

- `GOOGLE_API_KEY` : [Google AI Studio](https://aistudio.google.com/app/apikey)
- `TELEGRAM_BOT_TOKEN` : [@BotFather](https://t.me/BotFather)
- `NG_EMAIL` / `NG_PASSWORD` : [NoteGPT.io](https://notegpt.io) (optionnel)
- `ALLOWED_CHAT_IDS` : identifiants de chats Telegram séparés par des virgules (optionnel, recommandé) : s'il est défini, le bot ne répond **qu'à** ces chats, pour que personne d'autre ne dépense votre quota Gemini/NoteGPT. Pour connaître votre chat ID, démarrez le bot sans cette option, envoyez-lui un message et cherchez `chat_id=` dans le journal.

Tous les identifiants sont conservés dans un fichier `.env` local avec des permissions `600`.

## Utilisation

### Bot Telegram

```bash
# Premier plan (Ctrl+C pour arrêter)
uv run python run.py bot

# Arrière-plan (multiplateforme)
uv run python run.py start
uv run python run.py status
uv run python run.py logs
uv run python run.py stop
uv run python run.py restart

# Watchdog : redémarrage automatique si le bot plante
uv run python run.py forever
```

### CLI (transcription + résumé)

```bash
uv run python run.py pipeline "https://youtu.be/VIDEO_ID"
uv run python run.py pipeline "https://youtu.be/VIDEO_ID" -o resume.md
```

### Menu interactif

```bash
uv run python run.py
```

## App

La même logique de résumé existe aussi sous forme d'app (`app/`) : un noyau TypeScript avec une coque de bureau Tauri, une coque Android Capacitor et une version web.

- Web : [marodriguezd.github.io/youtube-summarizer](https://marodriguezd.github.io/youtube-summarizer/) (les identifiants restent dans la session du navigateur, rien n'est stocké)
- Téléchargements : APK et paquets de bureau sur [GitHub Releases](https://github.com/marodriguezd/youtube-summarizer/releases) (la v0.1.0 est une pré-version)
- Notes de compilation et d'architecture : [app/README.md](app/README.md)

Dans l'app, NoteGPT est optionnel : sans identifiants, elle passe directement au fallback des sous-titres YouTube, comme le bot quand NoteGPT échoue.

### Captures d'écran

**Bureau et web**

![Vue Résumer](docs/screenshots/desktop-summarize.png)

![Vue Historique](docs/screenshots/desktop-history.png)

![Vue Réglages](docs/screenshots/desktop-settings.png)

**Android**

![Vue Résumer sur Android](docs/screenshots/mobile-summarize.png)

## Langues (i18n)

L'ensemble des langues est **fermé** : exactement **es, en, de, fr, it, zh** (chinois simplifié). Deux préférences indépendantes :

- `SUMMARY_LANGUAGE` : la langue du résumé lui-même (par défaut `es`). L'ensemble proposé est cet ensemble fermé, côté Python (`LANGUAGE_NAMES` dans `src/summarizer.py`) comme dans le noyau TypeScript.
- `UI_LANGUAGE` : la langue des messages du bot et de l'interface de configuration/CLI (par défaut `es`), résolue par le mécanisme de catalogues de `src/i18n.py` avec fallback *langue → en → es → clé*.

Les six catalogues sont **complets** : es (source), en, de, fr, it et zh, des deux côtés (135 clés dans `src/i18n.py`, 29 clés d'interface dans `app/ui/i18n.ts`), avec des tests de parité qui vérifient des clés et des marqueurs identiques dans les six langues ; le fallback n'agit que sur les clés manquantes. Dans l'app (`app/`), une seule préférence de langue pilote à la fois la langue du résumé et celle de l'interface.

## Format de sortie

Le prompt de résumé (`SUMMARIZER_PROMPT` dans `src/summarizer.py`) est un contrat fixe, pas un réglage : il est identique octet par octet dans le bot Python et dans le noyau TypeScript, et les tests garde-fous échouent si un côté change sans l'autre. Il demande à Gemini un résumé en Markdown de **1780 à 1980 caractères** (89 à 99 % de la limite de 2000 caractères par message de Discord), avec une section de points principaux, une conclusion et un lien vers la vidéo.

Chaque réponse est vérifiée contre cette bande et les sections requises. Si une réponse échoue, le bot réessaie en ajoutant les motifs d'échec à la demande, jusqu'à 10 tentatives (`MAX_SUMMARY_ATTEMPTS`). Si aucune tentative ne passe, il livre la plus proche avec un avertissement visible indiquant que le résumé est hors de la bande cible, plutôt que de ne rien livrer.

Pour changer la langue de sortie, réglez `SUMMARY_LANGUAGE`. Modifier le prompt lui-même est un changement de produit : les deux implémentations doivent être modifiées ensemble et les fixtures de conformité partagées régénérées (`npm --prefix app run gen-fixtures`), sinon les garde-fous le refuseront (à juste titre).

## Confidentialité

- L'URL de la vidéo part chez NoteGPT.io pour la transcription (ou vers les endpoints de sous-titres de YouTube quand le fallback répond).
- Le texte de la transcription part vers l'API Gemini de Google pour produire le résumé.
- Le résumé terminé part vers Telegram (bot) ou reste dans l'app.
- Les identifiants vivent dans le `.env` local (permissions `600`). Dans l'app, les deux secrets sont conservés dans le trousseau du système (bureau) ou l'Android Keystore ; dans la version web, ils ne vivent que dans la session du navigateur.

## Production

### Recommandations de déploiement

| Scénario | Commande / outil |
|----------|------------------|
| Docker | `python run.py forever` comme entrypoint |
| systemd | Exécuter `python run.py forever` dans le service |
| supervisord | `command=python run.py forever` |
| VPS | `python run.py start` + cron qui exécute `python run.py start` toutes les heures |
| Windows (zone de notification) | `python run.py start` |
| Linux/macOS (CLI) | `./start.sh` |

### Watchdog (redémarrage automatique)

```bash
uv run python run.py forever
```

Lance le bot avec un watchdog qui le redémarre automatiquement en cas de plantage.
Tourne au premier plan. Idéal comme entrypoint Docker ou service systemd.

### Journaux

```bash
# Voir les dernières lignes
uv run python run.py logs

# Voir le journal complet
cat logs/bot.log
```

Les journaux sont écrits dans `logs/bot.log`. Le démon le fait tourner lui-même au démarrage dès qu'il dépasse 5 Mo, en gardant 3 copies ; aucune configuration logrotate externe n'est nécessaire.

## Structure

```
src/
├── bot.py           Bot Telegram (polling continu)
├── transcriber.py   Transcription : NoteGPT + youtube-transcript-api
├── summarizer.py    Résumé avec Gemini 3.5 Flash-Lite
├── pipeline.py      CLI unifiée
├── config.py        Gestion de la configuration (.env)
├── i18n.py          Catalogues de messages (es, en, de, fr, it, zh)
├── tui.py           Assistant de configuration en terminal
├── gui.py           Assistant graphique de configuration (tkinter)
└── daemon.py        Gestionnaire de processus en arrière-plan
run.py               Point d'entrée unifié
app/                 Noyau TypeScript + coques Tauri/Capacitor (voir app/README.md)
```

## Licence

GPL-3.0-only : voir [LICENSE](LICENSE).

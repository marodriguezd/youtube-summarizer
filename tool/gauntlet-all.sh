#!/usr/bin/env bash
# youtube-summarizer — puerta de todo el repo: la de la app (TypeScript) y
# la del bot (Python), en secuencia. Ver AGENTS.md.
set -euo pipefail
cd "$(dirname "$0")"

./gauntlet.sh
./gauntlet-bot.sh

echo 'GAUNTLET ALL OK'

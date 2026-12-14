#!/usr/bin/env bash
# start.sh — Arranca el bot en segundo plano (Linux/macOS).
# Para Windows o multiplataforma, usa: uv run python run.py start
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [ ! -f "$SCRIPT_DIR/.env" ]; then
    echo "❌ .env no encontrado. Copia .env.example a .env y rellena las credenciales."
    exit 1
fi

if ! command -v uv >/dev/null 2>&1; then
    echo "❌ uv no encontrado. Instálalo una vez: https://docs.astral.sh/uv/"
    exit 1
fi

cd "$SCRIPT_DIR"
exec uv run python "$SCRIPT_DIR/run.py" start

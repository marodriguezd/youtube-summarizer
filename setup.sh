#!/usr/bin/env bash
# setup.sh — Prepara el entorno con uv: intérprete, dependencias, .env.
# Funciona en Linux/macOS/Windows (donde corra uv).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if ! command -v uv >/dev/null 2>&1; then
    echo "❌ uv no encontrado. Instálalo una vez: https://docs.astral.sh/uv/"
    exit 1
fi

echo "📦 Sincronizando entorno (uv sync)..."
(cd "$SCRIPT_DIR" && uv sync)

if [ ! -f "$SCRIPT_DIR/.env" ]; then
    cp "$SCRIPT_DIR/.env.example" "$SCRIPT_DIR/.env"
    chmod 600 "$SCRIPT_DIR/.env"
    echo ""
    echo "⚠️  Se copió .env.example a .env"
    echo "   EDITA .env con tus credenciales:"
    echo "   nano $SCRIPT_DIR/.env"
    echo "   O ejecuta: uv run python run.py setup"
    echo ""
fi

echo "✅ Entorno listo."
echo ""
echo "Para arrancar:"
echo "  ./start.sh                    # Segundo plano (Linux/macOS)"
echo "  uv run python run.py bot      # Primer plano"
echo ""
echo "Para configuración:"
echo "  uv run python run.py setup           # Asistente interactivo"
echo "  uv run python run.py setup --gui     # Ventana gráfica"
echo "  uv run python run.py setup --tui     # Terminal"

#!/usr/bin/env bash
# youtube-summarizer — puerta del bot (Python): el comando único de
# verificación del bot. El mismo script corre en local y en CI (job `bot`
# de .github/workflows/ci.yml), así que "verde" significa lo mismo en los
# dos sitios. Ver AGENTS.md.
#
# Fases, en orden: formato Python -> lint Python (avisos = errores) ->
# suite Python completa -> guardarraíles Python.
#
# Requisito previo (una sola vez): uv instalado. Todo lo Python (intérprete
# 3.14, dependencias y ruff) lo resuelve uv desde pyproject.toml + uv.lock
# vía `uv run`; nada de pip ni de herramientas en el PATH.
# La puerta de la app (TypeScript) es tool/gauntlet.sh; la de todo el repo,
# tool/gauntlet-all.sh.
set -euo pipefail
cd "$(dirname "$0")/.."

# Logging con marcas de tiempo (estándar de flota, 24 dic 2026): cada
# fase deja su línea con fecha/hora en tool/gauntlet-bot.log — en local
# queda en el worktree y en CI se sube como artefacto siempre, también
# cuando el guantelete falla. La línea de fin (trap EXIT) registra el
# código de salida: el log dice en qué fase se paró la pasada.
LOG_FILE="tool/gauntlet-bot.log"
: >"$LOG_FILE"
phase() {
  local line="[$(date '+%Y-%m-%d %H:%M:%S')] $1"
  echo "$line"
  echo "$line" >>"$LOG_FILE"
}
trap 'echo "[$(date "+%Y-%m-%d %H:%M:%S")] == fin: gauntlet-bot.sh (exit $?)" >>"$LOG_FILE"' EXIT
phase '== inicio: gauntlet-bot.sh (bot Python) =='

if ! command -v uv >/dev/null 2>&1; then
  echo "uv no encontrado en el PATH. Instálalo una vez: https://docs.astral.sh/uv/"
  exit 1
fi

phase '== 1/4 ruff format (Python) =='
uv run ruff format --check src tests run.py

phase '== 2/4 ruff check (avisos = errores) =='
uv run ruff check src tests run.py

phase '== 3/4 Python: suite completa =='
uv run python -m unittest discover -s tests

phase '== 4/4 guardarraíles Python (explícitos) =='
uv run python -m unittest tests.test_guardrails -v

echo 'GAUNTLET OK'

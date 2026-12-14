#!/usr/bin/env bash
# youtube-summarizer gauntlet: el comando único de verificación. El mismo
# script corre en local y en CI (.github/workflows/ci.yml), así que "verde"
# significa lo mismo en los dos sitios. Ver AGENTS.md.
#
# Fases, en orden: formato Python -> lint Python (avisos = errores) ->
# suite Python completa -> typecheck + suite TS completa -> guardarraíles.
#
# Requisito previo (una sola vez): uv instalado. Todo lo Python (intérprete
# 3.14, dependencias y ruff) lo resuelve uv desde pyproject.toml + uv.lock
# vía `uv run`; nada de pip ni de herramientas en el PATH.
# La app TS no tiene formateador configurado (sin prettier): el formato TS
# no se comprueba; si se añade uno, enchufarlo como fase 1b aquí.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v uv >/dev/null 2>&1; then
  echo "uv no encontrado en el PATH. Instálalo una vez: https://docs.astral.sh/uv/"
  exit 1
fi

echo '== 1/5 ruff format (Python) =='
uv run ruff format --check src tests run.py

echo '== 2/5 ruff check (avisos = errores) =='
uv run ruff check src tests run.py

echo '== 3/5 Python: suite completa =='
uv run python -m unittest discover -s tests

echo '== 4/5 app TS: typecheck + suite completa =='
(cd app && npm run typecheck && npm test)

echo '== 5/5 guardarraíles (explícitos) =='
uv run python -m unittest tests.test_guardrails -v
(cd app && npx vitest run tests/guardrails.test.ts)

echo 'GAUNTLET OK'

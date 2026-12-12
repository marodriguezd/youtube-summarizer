#!/usr/bin/env bash
# youtube-summarizer gauntlet: el comando único de verificación. El mismo
# script corre en local y en CI (.github/workflows/ci.yml), así que "verde"
# significa lo mismo en los dos sitios. Ver AGENTS.md.
#
# Fases, en orden: formato Python -> lint Python (avisos = errores) ->
# suite Python completa -> typecheck + suite TS completa -> guardarraíles.
#
# Requisitos previos (una sola vez): ./setup.sh (venv + dependencias) y
# ruff en el PATH (`uv tool install ruff` o `pip install ruff`).
# La app TS no tiene formateador configurado (sin prettier): el formato TS
# no se comprueba; si se añade uno, enchufarlo como fase 1b aquí.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v ruff >/dev/null 2>&1; then
  echo "ruff no encontrado en el PATH. Instálalo una vez: uv tool install ruff"
  exit 1
fi

# Python del venv del repo (convención de setup.sh) si existe; si no, python3.
if [ -x venv/bin/python ]; then
  PY="venv/bin/python"
else
  PY="python3"
fi

echo '== 1/5 ruff format (Python) =='
ruff format --check src tests run.py

echo '== 2/5 ruff check (avisos = errores) =='
ruff check src tests run.py

echo '== 3/5 Python: suite completa =='
"$PY" -m unittest discover -s tests

echo '== 4/5 app TS: typecheck + suite completa =='
(cd app && npm run typecheck && npm test)

echo '== 5/5 guardarraíles (explícitos) =='
"$PY" -m unittest tests.test_guardrails -v
(cd app && npx vitest run tests/guardrails.test.ts)

echo 'GAUNTLET OK'

#!/usr/bin/env bash
# youtube-summarizer — puerta de la app (TypeScript): el comando único de
# verificación de la app. El mismo script corre en local y en CI (job `app`
# de .github/workflows/ci.yml), así que "verde" significa lo mismo en los
# dos sitios. Ver AGENTS.md.
#
# Fases, en orden: typecheck + suite TS completa -> guardarraíles TS ->
# frescura de fixtures (regeneradas con el generador TS, sin diff).
#
# La app no usa Python en ninguna fase: basta Node y `npm ci` en app/.
# La puerta del bot (Python) es tool/gauntlet-bot.sh; la de todo el repo,
# tool/gauntlet-all.sh.
# La app TS no tiene formateador configurado (sin prettier): el formato TS
# no se comprueba; si se añade uno, enchufarlo como fase aquí.
set -euo pipefail
cd "$(dirname "$0")/.."

echo '== 1/3 app TS: typecheck + suite completa =='
(cd app && npm run typecheck && npm test)

echo '== 2/3 guardarraíles TS (explícitos) =='
(cd app && npx vitest run tests/guardrails.test.ts)

echo '== 3/3 fixtures frescas (generador TS, sin diff) =='
(cd app && npm run gen-fixtures)
git diff --exit-code -- app/core/fixtures

echo 'GAUNTLET OK'

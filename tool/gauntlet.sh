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

# Logging con marcas de tiempo (estándar de flota, 24 dic 2026): cada
# fase deja su línea con fecha/hora en tool/gauntlet.log — en local
# queda en el worktree y en CI se sube como artefacto siempre, también
# cuando el guantelete falla. La línea de fin (trap EXIT) registra el
# código de salida: el log dice en qué fase se paró la pasada.
LOG_FILE="tool/gauntlet.log"
: >"$LOG_FILE"
phase() {
  local line="[$(date '+%Y-%m-%d %H:%M:%S')] $1"
  echo "$line"
  echo "$line" >>"$LOG_FILE"
}
trap 'echo "[$(date "+%Y-%m-%d %H:%M:%S")] == fin: gauntlet.sh (exit $?)" >>"$LOG_FILE"' EXIT
phase '== inicio: gauntlet.sh (app TS) =='

phase '== 1/3 app TS: typecheck + suite completa =='
(cd app && npm run typecheck && npm test)

phase '== 2/3 guardarraíles TS (explícitos) =='
(cd app && npx vitest run tests/guardrails.test.ts)

phase '== 3/3 fixtures frescas (generador TS, sin diff) =='
(cd app && npm run gen-fixtures)
git diff --exit-code -- app/core/fixtures

echo 'GAUNTLET OK'

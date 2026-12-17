# youtube-summarizer — reglas

Bot de Telegram + CLI que transcribe y resume vídeos de YouTube (NoteGPT → youtube-transcript-api → Gemini → Telegram). Python 3.14 en `src/` + core TypeScript en `app/core/` (Tauri + Capacitor).

## Las puertas (guantelete por producto)

Un comando por producto, idéntico en local y en CI:

- **App (TypeScript)**: `./tool/gauntlet.sh` — `tsc --noEmit` + suite Vitest → guardarraíles TS → frescura de fixtures. Sin Python en ninguna fase: basta Node y `npm ci` en `app/`.
- **Bot (Python)**: `./tool/gauntlet-bot.sh` — `ruff format --check` → `ruff check` (avisos = errores) → suite Python completa → guardarraíles.
- **Todo el repo**: `./tool/gauntlet-all.sh` corre ambas en secuencia.

Nada se da por bueno sin su puerta en verde; la CI de cada PR ejecuta esos mismos scripts, un job por producto. Preparación (una vez): el bot, con `./setup.sh` (es `uv sync`: intérprete, dependencias y ruff salen de `pyproject.toml` + `uv.lock`, nunca de pip); la app, solo con `npm ci` en `app/`.

## Reglas mecanizadas (mecanismos, no prosa)

- Formato y lint Python: `ruff format` y las reglas de `pyproject.toml` (lo hace cumplir la puerta del bot). La app TS no tiene formateador configurado; `tsc --noEmit` es su análisis.
- Prompt canónico v3 byte-idéntico Python ↔ TS (2.841 bytes) y banda de resumen 1780–1980 coherente en ambos lados y en el troceado de Discord: `tests/test_guardrails.py` y `app/tests/guardrails.test.ts`. Las fixtures de conformidad compartidas (`app/core/fixtures/*.json`) las comprueban ambas suites.
- La CI corre las puertas, no suites paralelas: lo comprueba el propio guardarraíl.

## Solo disciplina (no mecanizable)

- Fusionar una PR: solo con el OK expreso de Miguel.
- Credenciales (Google, Telegram, NoteGPT) solo en `.env` local con permisos 600; nunca en git ni en código.
- El prompt v3 y la banda 1780–1980 son un contrato de producto: cambiarlos es una decisión consciente, en ambos lados a la vez y regenerando las fixtures (`npm --prefix app run gen-fixtures`); el guardarraíl avisa si un lado cambia sin el otro.

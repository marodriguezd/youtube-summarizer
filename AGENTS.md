# youtube-summarizer — reglas

Bot de Telegram + CLI que transcribe y resume vídeos de YouTube (NoteGPT → youtube-transcript-api → Gemini → Telegram). Python 3.14 en `src/` + core TypeScript en `app/core/` (Tauri + Capacitor).

## El guantelete

Un solo comando, idéntico en local y en CI: `./tool/gauntlet.sh`

`ruff format --check` → `ruff check` (avisos = errores) → suite Python completa → `tsc --noEmit` + suite Vitest → guardarraíles.

Nada se da por bueno sin el guantelete en verde; la CI de cada PR ejecuta ese mismo script. Preparación (una vez): `./setup.sh` (es `uv sync`: intérprete, dependencias y ruff salen de `pyproject.toml` + `uv.lock`, nunca de pip).

## Reglas mecanizadas (mecanismos, no prosa)

- Formato y lint Python: `ruff format` y las reglas de `pyproject.toml` (lo hace cumplir el guantelete). La app TS no tiene formateador configurado; `tsc --noEmit` es su análisis.
- Prompt canónico v3 byte-idéntico Python ↔ TS (2.841 bytes) y banda de resumen 1780–1980 coherente en ambos lados y en el troceado de Discord: `tests/test_guardrails.py` y `app/tests/guardrails.test.ts`. Las fixtures de conformidad compartidas (`app/core/fixtures/*.json`) las comprueban ambas suites.
- La CI corre el guantelete, no una suite paralela: lo comprueba el propio guardarraíl.

## Solo disciplina (no mecanizable)

- Fusionar una PR: solo con el OK expreso de Miguel.
- Credenciales (Google, Telegram, NoteGPT) solo en `.env` local con permisos 600; nunca en git ni en código.
- El prompt v3 y la banda 1780–1980 son un contrato de producto: cambiarlos es una decisión consciente, en ambos lados a la vez y regenerando las fixtures (`python3 app/tools/gen_fixtures.py`); el guardarraíl avisa si un lado cambia sin el otro.

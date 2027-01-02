# youtube-summarizer — reglas

Bot de Telegram + CLI y app (Tauri + Capacitor) que transcriben y resumen vídeos de YouTube (NoteGPT → youtube-transcript-api → Gemini). El bot es Python 3.14 en `src/`; la app es React 19 + Tailwind 4 + shadcn/Radix (`app/components/`, `app/ui/`) sobre el core TypeScript recreado en `app/core/`, sin Python. El resumen va en doble vía — corta y jerárquica por bloques (la puerta son los tokens: pase único hasta 12.000, bloques objetivo de 8.000, síntesis recursiva con el mismo techo; decisión de Miguel del 2 ene 2027) — con jueces Decisions sobre los bloques, sobre la salida y sobre la salida formateada, implementados en el core TS y espejados en el bot. La banda 1780–1980 es puerta dura: `callGemini` solo devuelve resúmenes verificados o lanza tras agotar intentos y modelos.

## Las puertas (guantelete por producto)

Un comando por producto, idéntico en local y en CI:

- **App (TypeScript)**: `./tool/gauntlet.sh` — `tsc --noEmit` + suite Vitest → guardarraíles TS → frescura de fixtures. Sin Python en ninguna fase: basta Node y `npm ci` en `app/`.
- **Bot (Python)**: `./tool/gauntlet-bot.sh` — `ruff format --check` → `ruff check` (avisos = errores) → suite Python completa → guardarraíles.
- **Todo el repo**: `./tool/gauntlet-all.sh` corre ambas en secuencia.

Nada se da por bueno sin su puerta en verde; la CI de cada PR ejecuta esos mismos scripts, un job por producto. Preparación (una vez): el bot, con `./setup.sh` (es `uv sync`: intérprete, dependencias y ruff salen de `pyproject.toml` + `uv.lock`, nunca de pip); la app, solo con `npm ci` en `app/`. Conteos de referencia (tras el juez de formato): suite Vitest 210 tests en 21 ficheros; suite del bot 243 tests.

## La interfaz de la app

- Todo el estilo es Tailwind 4 + el tema Verdigrís en `@theme` (`app/ui/tailwind.css`); no existe CSS vanilla (`style.css` se retiró en P7.1) ni DOM de vistas fuera de React.
- `app/index.html` es una cáscara mínima y `app/ui/main.ts` + `app/ui/pilot.tsx` el bootstrap: montan la cabecera, las tres vistas y la barra flotante, y gobiernan navegación e idioma. Las vistas y componentes viven en `app/components/`.
- Prototipos (@preview de flota): Storybook cataloga **todas** las pantallas/estados y todo `app/components/ui/` como renders reales (`*.stories.tsx` junto a cada componente; registro de adopción en `app/README.md`). La CI verifica la build del catálogo; una pantalla o variante nueva nace con su story.

## Reglas mecanizadas (mecanismos, no prosa)

- Formato y lint Python: `ruff format` y las reglas de `pyproject.toml` (lo hace cumplir la puerta del bot). La app TS no tiene formateador configurado; `tsc --noEmit` es su análisis.
- Prompt canónico v3 byte-idéntico Python ↔ TS (2.841 bytes) y banda de resumen 1780–1980 coherente en ambos lados y en el troceado de Discord: `tests/test_guardrails.py` y `app/tests/guardrails.test.ts`. Las fixtures de conformidad compartidas (`app/core/fixtures/*.json`) las comprueban ambas suites.
- La CI corre las puertas, no suites paralelas: lo comprueba el propio guardarraíl.

## Solo disciplina (no mecanizable)

- Fusionar una PR: solo con el OK expreso de Miguel.
- Credenciales (Google, Telegram, NoteGPT) solo en `.env` local con permisos 600; nunca en git ni en código.
- El prompt v3 y la banda 1780–1980 son un contrato de producto: cambiarlos es una decisión consciente, en ambos lados a la vez y regenerando las fixtures (`npm --prefix app run gen-fixtures`); el guardarraíl avisa si un lado cambia sin el otro.

## El set de skills del proyecto

El set bajo `skills/` es parte de este proyecto, no un extra externo (procedencia y pins en `skills/PROVENANCE.md`). Se aplica como práctica continua:

- **UI y estilos**: `shadcn` y `tailwindcss` — esta última contrastada con el sistema de la casa, Verdigrís: donde discrepen, manda el sistema de la casa.
- **Tests y build web**: `vitest` y `vite`.
- **Cáscaras**: `tauri` y `capacitor-expert`.
- **Bot Python**: `uv-package-manager`.
- **Core TypeScript**: `typescript-advanced-types`.
- **Accesibilidad**: `wcag-audit-patterns`.

El set se actualiza re-vendando desde la fuente y actualizando el pin en `skills/PROVENANCE.md`; nunca se edita una skill vendada in situ. Las adaptaciones propias van en este AGENTS.md o en una skill propia del proyecto, bajo un nombre distinto.

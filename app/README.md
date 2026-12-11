# app/ — Core TypeScript (fase 1)

Port fiel de la lógica canónica Python de `src/` a TypeScript, para la
mini-app Tauri (escritorio) + Capacitor (Android) descrita en
`docs/app-investigation.md`. El bot Python no se toca: la app es otro
cliente de la misma lógica, y la conformidad entre ambos motores la
fuerzan las fixtures compartidas (mismo patrón que el doble motor de ATS).

## Estructura (`core/`)

| Fichero | Equivalente Python | Contenido |
|---|---|---|
| `prompt.ts` | `SUMMARIZER_PROMPT`, `LANGUAGE_NAMES`, `language_name` | Prompt v3 verbatim (byte-idéntico, comprobado por fixture) y `buildPrompt()` equivalente a `str.format` de una pasada. |
| `verify.ts` | `verify_summary`, `clean_result` | Misma banda 1780-1980, mismas comprobaciones y los mismos textos de error en español. Incluye los equivalentes de `len()`/`strip()`/`splitlines()` de Python (puntos de código Unicode, set de blancos de Python) y de `unicodedata.category` (property escapes). |
| `gemini.ts` | `call_gemini`, `_call_gemini_single_model` | Cadena de modelos con fallback, reintentos HTTP, bucle de longitud con refuerzo bidireccional, `MAX_SUMMARY_ATTEMPTS = 10`, entrega best-effort, temperature 0.2, `maxOutputTokens` 2048, sustitución de `link_placeholder`. |
| `notegpt.ts` | Parte NoteGPT de `transcriber.py` | Login con sesión ~25 min, re-login forzado ante expiración (100020/100001), prioridad de idiomas es > es-ES > es-419 > en > en-US > en-GB y de pistas custom > default > auto. |
| `transcript.ts` | `extract_video_id` + estrategia de `fetch_transcript` | Interfaz `TranscriptProvider` y el adaptador real de NoteGPT. |
| `http.ts` | — (del spike de fase 0) | Interfaz `HttpClient`: en la app la implementan el plugin HTTP de Tauri y CapacitorHttp; en Node, `fetch`. |

**Fallback de subtítulos de YouTube:** queda solo como interfaz
(`TranscriptProvider`). `youtube-transcript-api` no tiene equivalente TS
maduro (riesgo documentado en la investigación §4); no hay stub que finja
funcionar. Cuando se implemente, será otro `TranscriptProvider` y la
carcasa compondrá la cadena NoteGPT → subtítulos en orden.

## Conformidad

`core/fixtures/` contiene JSON **generados desde el Python real** con
`tools/gen_fixtures.py` (no editarlos a mano):

- `verify_fixtures.json` — 33 casos: los de `tests/test_harness.py`
  (válido en banda, oversized, corto, sin título, truncado, codeblock sin
  cerrar, cabeceras alternativas, final con URL cruda, acentos…) más las
  salidas reales de Gemini de las comparativas A/B (v1/v2/v3). Cada caso
  trae la salida esperada de `verify_summary` (ok + errores exactos) y de
  `clean_result` (texto y longitud).
- `prompt_fixture.json` — la plantilla verbatim y un ejemplo de formato.

Los mismos JSON corren en ambos lados: `tests/conformance.test.ts`
(vitest) y `tests/test_conformance_fixtures.py` (unittest, en la raíz del
repo). Si cambia la lógica Python, regenerar y revisar el diff:

```bash
cd app && npm run gen-fixtures
```

## Desarrollo

```bash
cd app
npm install
npm test          # vitest: conformidad + flujo Gemini + NoteGPT
npm run typecheck # tsc --noEmit (strict)
```

Diferencias de plataforma asumidas y documentadas en el código: el flujo
Gemini es asíncrono (el `HttpClient` lo es), el `sleep` es inyectable para
tests, y el modelo primario llega como parámetro (en Python sale de la
variable de entorno `GEMINI_MODEL`; en la app es cosa de la configuración
de la carcasa, no del core).

# app/ — Core TypeScript + UI React + carcasas

La mini-app de youtube-summarizer: **una sola UI web** (Vite + React 19 +
Tailwind 4 + shadcn/Radix) y **dos carcasas** — Tauri v2 para escritorio (Windows/macOS/Linux)
y Capacitor para Android — sobre el core TypeScript que porta la lógica
canónica Python de `src/`. El bot Python no se toca: la app es otro cliente
de la misma lógica, y la conformidad entre ambos motores la fuerzan las
fixtures compartidas (mismo patrón que el doble motor de ATS).
Identidad en ambas carcasas: `com.marodriguezd.youtubesummarizer`.

## Estructura

| Ruta | Contenido |
|---|---|
| `core/` | Lógica pura TS (fase 1): prompt, verify, Gemini, NoteGPT, interfaz `HttpClient`. Sin UI ni plataforma. |
| `ui/` | El arranque y los servicios de la página: `main.ts` + `pilot.tsx` (bootstrap React mínimo: montan cabecera, vistas y barra, y gobiernan navegación e idioma), `controller.ts` (flujo URL → transcripción → resumen, testeable sin DOM), `settings.ts` (ajustes tras la interfaz `SettingsStore`), `http.ts` (HTTP nativo por carcasa), `tailwind.css` (Tailwind 4 + tema Verdigrís en `@theme`; sin CSS vanilla desde P7.1). Las vistas viven en `components/`. |
| `index.html` | La única página: cáscara mínima — cabecera, las tres vistas React (Resumir, Historial, Ajustes) y la barra flotante — que monta `ui/pilot.tsx`. |
| `src-tauri/` | Carcasa Tauri v2: `tauri-plugin-http` implementa el `HttpClient` del core y `tauri-plugin-store` los ajustes. |
| `android/` | Proyecto Android de Capacitor 9 (generado): `CapacitorHttp` como `HttpClient`, `@capacitor/preferences` para ajustes, **splits por ABI** en `app/build.gradle`. |
| `tests/` | Vitest: conformidad del core + flujo Gemini + NoteGPT + controlador de la UI con un `HttpClient` falso. |

## El core (`core/`)

| Fichero | Equivalente Python | Contenido |
|---|---|---|
| `prompt.ts` | `SUMMARIZER_PROMPT`, `LANGUAGE_NAMES`, `language_name` | Prompt v3 verbatim (byte-idéntico, comprobado por fixture) y `buildPrompt()` equivalente a `str.format` de una pasada. |
| `verify.ts` | `verify_summary`, `clean_result` | Misma banda 1780-1980, mismas comprobaciones y los mismos textos de error en español. Incluye los equivalentes de `len()`/`strip()`/`splitlines()` de Python (puntos de código Unicode, set de blancos de Python) y de `unicodedata.category` (property escapes). |
| `gemini.ts` | `call_gemini`, `_call_gemini_single_model` | Cadena de modelos con fallback, reintentos HTTP, bucle de longitud con refuerzo bidireccional, `MAX_SUMMARY_ATTEMPTS = 10`, entrega best-effort, temperature 0.2, `maxOutputTokens` 2048, sustitución de `link_placeholder`. |
| `notegpt.ts` | Parte NoteGPT de `transcriber.py` | Login con sesión ~25 min, re-login forzado ante expiración (100020/100001), prioridad de idiomas es > es-ES > es-419 > en > en-US > en-GB y de pistas custom > default > auto. |
| `transcript.ts` | `extract_video_id` + estrategia de `fetch_transcript` | Interfaz `TranscriptProvider` y el adaptador real de NoteGPT. |
| `youtube.ts` | Fallback de `fetch_transcript` (youtube-transcript-api) | `YouTubeCaptionsProvider`: endpoint player de innertube, misma prioridad de idiomas y unión de segmentos que Python. |
| `http.ts` | — (del spike de fase 0) | Interfaz `HttpClient`: en la app la implementan el plugin HTTP de Tauri y CapacitorHttp; en Node, `fetch`. |

**Fallback de subtítulos de YouTube:** implementado
(`YouTubeCaptionsProvider` en `core/youtube.ts`). El controlador compone
la misma cadena que el bot: NoteGPT primero (solo si hay credenciales;
sin ellas se va directo al fallback) y subtítulos de YouTube vía el
endpoint player de innertube después, con la misma prioridad de idiomas.
En la compilación web el fallback no puede funcionar (youtube.com no
sirve cabeceras CORS) y el error visible es el de NoteGPT; en las
carcasas nativas (HTTP nativo) funciona igual que en el bot.

## Conformidad

`core/fixtures/` contiene JSON **generados ejecutando el propio core TS**
con `tools/gen_fixtures.ts` (no editarlos a mano):

- `verify_fixtures.json` — 33 casos: los de `tests/test_harness.py`
  (válido en banda, oversized, corto, sin título, truncado, codeblock sin
  cerrar, cabeceras alternativas, final con URL cruda, acentos…) más las
  salidas reales de Gemini de las comparativas A/B (v1/v2/v3). Cada caso
  trae la salida esperada de `verify_summary` (ok + errores exactos) y de
  `clean_result` (texto y longitud).
- `prompt_fixture.json` — la plantilla verbatim y un ejemplo de formato.

Los mismos JSON corren en ambos lados: `tests/conformance.test.ts`
(vitest) y `tests/test_conformance_fixtures.py` (unittest, en la raíz del
repo). Si cambia la lógica del core TS, regenerar y revisar el diff:

```bash
cd app && npm run gen-fixtures
```

## Idiomas (i18n)

Conjunto **cerrado**: exactamente **es, en, de, fr, it, zh** (simplificado),
el mismo en el core (`LANGUAGE_NAMES` en `core/prompt.ts`, espejo del
`LANGUAGE_NAMES` de `src/summarizer.py`) y en la UI.

La UI usa los catálogos de `ui/i18n.ts` (espejo del mecanismo Python de
`src/i18n.py`): diccionarios planos y `t()` con reserva
*idioma → en → es → clave*. La preferencia de idioma es **única** — el
campo `outputLanguage` de `AppSettings` — y mueve a la vez el idioma del
resumen y el de la interfaz: al cambiar el selector, la página entera se
re-renderiza en el idioma elegido.

Los seis catálogos están **completos** — es (fuente), en, de, fr, it y zh —
tanto aquí (29 claves de UI) como en el lado Python (135 claves en
`src/i18n.py`), con tests de paridad que exigen las mismas claves y los
mismos placeholders en los seis idiomas; la reserva solo actúa ante claves
ausentes.

## Ajustes por plataforma (`SettingsStore`)

La UI guarda cuatro ajustes — email y contraseña de NoteGPT, clave de
Gemini e idioma de salida (defecto `es`) — tras la interfaz
`SettingsStore` de `ui/settings.ts`, con una implementación por carcasa,
elegida en tiempo de ejecución:

| Carcasa | Implementación | Dónde vive |
|---|---|---|
| Web (GitHub Pages) | `sessionStorage` | **Solo la sesión del navegador**: muere al cerrar la pestaña |
| Tauri | Keychain del SO (`keyring`) + `@tauri-apps/plugin-store` | Secretos en el keychain; email e idioma en `settings.json` |
| Capacitor | Android Keystore (plugin local `Keychain`) + `@capacitor/preferences` | Secretos cifrados con una clave del Keystore; email e idioma en SharedPreferences |

**Los dos secretos (contraseña de NoteGPT y clave de Gemini) viven en
el almacenamiento seguro del SO** en las carcasas nativas: en
escritorio, el crate `keyring` (Keychain de macOS, Credential Manager
de Windows, Secret Service en Linux) tras los comandos
`keychain_get/set/delete` de la carcasa; en Android, un plugin local
cifra cada valor con AES/GCM bajo una clave del Android Keystore. El
email y el idioma —que no son secretos— quedan en el almacén plano.
Si el keychain no está disponible (p. ej. un Linux sin servicio de
secretos en marcha), los secretos caen al almacén plano con un aviso en
consola antes que perder los ajustes; un almacén plano heredado con
secretos se migra al keychain en la primera carga. En la web no hay
keychain que valga: todo vive solo en la sesión, por diseño. Compilar
la carcasa de escritorio requiere además `libdbus-1-dev` en Linux (lo
usa el backend Secret Service de `keyring`).

El HTTP sigue la misma idea (`ui/http.ts`): en las carcasas las
peticiones salen por HTTP nativo — `tauri-plugin-http` en escritorio
(con scope `https://**` en `src-tauri/capabilities/default.json`) y
`CapacitorHttp` en Android. El build web usa `fetch` del navegador, y
contra lo que se asumió en la fase 2, **sí es viable**: verificado el
12 dic 2026, la API de NoteGPT responde `Access-Control-Allow-Origin: *`
(login y transcripción, con `authorization` entre las cabeceras
permitidas) y la de Gemini refleja el origen — el navegador puede
llamarlas directamente desde GitHub Pages, sin ningún servidor
intermedio. La build de Pages se compila con
`VITE_BASE=/youtube-summarizer/` y se publica desde la rama `gh-pages`.

## Desarrollo

```bash
cd app
npm ci              # instalación exacta desde package-lock.json
npm test            # vitest: conformidad + Gemini + NoteGPT + controlador UI
npm run typecheck   # tsc --noEmit (strict)
npm run dev         # Vite en http://localhost:5173 (la web funciona: NoteGPT sirve CORS *)
npm run build       # dist/ — el frontend que consumen ambas carcasas
```

La app se instala, se verifica y arranca **solo con Node**: nada de uv ni
de Python en ninguna fase. Su puerta es `../tool/gauntlet.sh` (typecheck +
suite + guardarraíles + frescura de fixtures), idéntica en local y en CI.

### Prototipos: Storybook (@preview)

Estándar de flota (21 dic 2026): los prototipos visuales son **renders
reales del código**, nunca imágenes generadas — en web, Storybook.

```bash
npm run storybook        # catálogo en http://localhost:6006
npm run build-storybook  # build estática en storybook-static/ (la verifica la CI)
```

Cada pantalla y cada estado distinguible de la app tiene su story con el
componente de producción y datos de ejemplo (`components/*.stories.tsx`,
`components/ui/*.stories.tsx`); los estados asíncronos de Resumir se
alcanzan conduciendo la vista con transportes HTTP falsos tipados
(`components/storybook/fixtures.ts`). El esquema claro/oscuro es el del
sistema, como en la app (que no tiene conmutador de tema): las stories
heredan el `prefers-color-scheme` del navegador de quien las abre —
ningún mecanismo dentro de la página puede voltear esa media en Chrome,
y duplicar los tokens bajo una clase sería un sucedáneo.

**Registro de adopción** (21 dic 2026): Storybook **11.0.7**
(`storybook`, `@storybook/react-vite`, `@storybook/addon-docs`,
`@storybook/addon-a11y` — este último por la línea WCAG de la app; el
resto de esenciales ya vive en el núcleo). Licencia **MIT**, verificada
en el `LICENSE` del repo `storybookjs/storybook` y en el `license` de
los paquetes instalados. Sin vulnerabilidades conocidas: contraste
OSV/GHSA sobre el árbol completo del lock (591 paquetes únicos) sin
hallazgos el día de la adopción; la CI corre además el `npm audit
--audit-level=high` real en cada PR.

### Tauri (escritorio)

```bash
npm run tauri dev     # desarrollo con hot-reload
npm run tauri build   # producción: binario + paquetes en src-tauri/target/release/bundle/
```

En Linux hacen falta las librerías de sistema de Tauri v2 (GTK/WebKit:
`libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, etc.) y Rust en el PATH.

### Capacitor (Android)

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug   # o el Gradle del entorno
```

APKs debug por ABI en `android/app/build/outputs/apk/debug/`:
`app-arm64-v8a-debug.apk`, `app-armeabi-v7a-debug.apk`,
`app-x86_64-debug.apk` (sin APK universal). Como la WebView es la del
sistema y la app no lleva librerías nativas propias, los tres APKs pesan
casi lo mismo (~4,7 MB): el split hoy es estructura y estándar de la
casa, no un ahorro grande — la nota honesta ya estaba en la
investigación.

## CI

`.github/workflows/ci.yml` tiene dos jobs independientes, uno por
producto, y cada uno corre la puerta de su producto: `app` (Node 24:
`npm ci` en `app/` y `./tool/gauntlet.sh`, sin Python) y `bot` (uv:
`uv sync --locked` y `./tool/gauntlet-bot.sh`). Los builds nativos de
Tauri/Android **no** van en la CI por ahora.

## Quirks conocidos

- **Capacitor 9 + TypeScript 7**: el CLI de Capacitor no puede cargar
  `capacitor.config.ts` con TypeScript 7 («Cannot read properties of
  undefined (reading 'CommonJS')»); por eso la config es
  `capacitor.config.json`.
- **AppImage en esta VM**: `tauri build` produce binario, `.deb` y
  `.rpm`, pero el paso de AppImage falla en `linuxdeploy` dentro de
  esta máquina virtual (limitación del entorno, ya vista en la fase 0);
  en una máquina normal no debería pasar.
- **Build de Android en esta VM**: Gradle se ejecuta con
  `~/workspace/gradle-ns.sh` (namespace de red). La noche de la fase 2 el
  `GRADLE_USER_HOME` compartido estaba bloqueado por builds de otros
  proyectos y el puente de red del namespace moría a mitad de las
  descargas largas; la salida fue un `GRADLE_USER_HOME` aislado
  (`~/.gradle-ys`, wrapper `~/workspace/gradle-ys.sh` con socket de
  relay propio) más un repositorio Maven local en `~/workspace/ys-maven`
  (POM + artefacto + `.module` de cada dependencia, bajados con curl)
  inyectado con un init script `-I`. Los `.module` importan: sin los
  metadatos de Gradle, la resolución por POM mezcla versiones de
  androidx y salen clases duplicadas. Nada de esto toca el proyecto: en
  un entorno normal basta el `assembleDebug` de arriba.
- El flujo Gemini es asíncrono (el `HttpClient` lo es), el `sleep` es
  inyectable para tests, y el modelo primario llega como parámetro (en
  Python sale de la variable de entorno `GEMINI_MODEL`; en la app es
  cosa de la configuración de la carcasa, no del core).

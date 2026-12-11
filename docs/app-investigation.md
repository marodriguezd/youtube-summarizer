# Investigación: mini-aplicación Tauri + Capacitor

Estado: **investigación** (rama `research/app-tauri-capacitor`). Nada aquí está
implementado todavía; este documento es la base para decidir.

## 1. Punto de partida

Uso real hoy:

- **Móvil**: Termux + bot en marcha, enlaces pegados en el chat de Telegram y
  respuesta copiada desde ahí.
- **PC (Linux)**: `./start.sh` y pequeños apaños locales.

Funciona, pero depende de tener el bot levantado y de Telegram como interfaz.
La idea: **mantener el bot** (sigue siendo cómodo y no se toca) y **añadir una
mini-app autónoma** que haga el mismo trabajo pegando el enlace en la propia
app: escritorio con Tauri (Windows, macOS, Linux) y Android con Capacitor.

## 2. Qué se reutiliza y qué no

El pipeline actual (`src/`) es pequeño y está bien separado; casi todo el valor
está en tres piezas que se portan, no se reinventan:

| Pieza actual | En la app |
|---|---|
| `SUMMARIZER_PROMPT` (`src/summarizer.py`) | Se porta **verbatim** a TS. Es el activo principal. |
| `verify_summary` + reintentos (≤1900, título, puntos, conclusión, enlace, sin truncar) | Se porta a TS con **fixtures de conformidad compartidas** con los tests Python (mismo patrón que el doble motor de ATS): los mismos casos deben pasar en Python y en TS. |
| Cadena de modelos Gemini (`gemini-3.5-flash-lite` + fallbacks) vía REST | Igual, `fetch` POST con la API key del usuario. |
| NoteGPT (`src/transcriber.py`): `POST /api/v1/auth/email/login` → sesión (~25 min, re-login si expira) → `POST /api/v2/video-transcript`, con headers `Origin`/`Referer` de notegpt.io | Se porta la secuencia tal cual sobre HTTP nativo (ver §4). Sin credenciales NG, se va directo al fallback, como hoy. |
| Fallback `youtube-transcript-api` (es > en) | **Sin equivalente TS maduro** — es el hueco técnico principal (ver §4). |
| Troceado a 1900 + ticker de Telegram (`src/bot.py`) | **No se porta**: 1900 es el límite de Discord, no de la app. La app muestra el resumen completo, con botón «Copiar» (y «Copiar para Discord» puede conservar el troceado si se quiere). El ticker se convierte en estados de progreso de la UI. |
| Daemon/watchdog, setup TUI/GUI, `.env` | No aplican: la app guarda sus ajustes en almacenamiento seguro del SO (ver §3). |

## 3. Arquitectura propuesta

**Una sola app web (TypeScript) y dos carcasas.** Nada de dos aplicaciones:

```
app/
├── core/            # TS puro, sin UI: transcriber, summarizer (prompt + verify), config
├── ui/              # Vite + TS (sin framework pesado): pegar enlace → progreso → resumen → copiar
├── src-tauri/       # Tauri v2: Windows / macOS / Linux
└── android/         # Capacitor: Android (generado, con splits por ABI, ver §5)
```

- **HTTP fuera del WebView.** NoteGPT y YouTube no sirven CORS a un origen web,
  así que las llamadas no pueden salir del `fetch` del WebView:
  - Tauri: plugin HTTP (peticiones desde el lado Rust), con headers arbitrarios
    y cookies de sesión.
  - Capacitor: HTTP nativo (`CapacitorHttp` / plugin community), mismo motivo.
  - El `core/` habla con una interfaz `HttpClient` fina; cada carcasa aporta la
    suya. Gemini sí admite llamada directa, pero se usa el mismo camino por
    uniformidad.
- **Credenciales**: `GOOGLE_API_KEY`, `NG_EMAIL`, `NG_PASSWORD` las pone el
  usuario en Ajustes y se guardan en el almacenamiento seguro del SO
  (keychain en escritorio, Keystore vía plugin en Android). Es el mismo modelo
  de confianza que el `.env` actual: claves propias, en su máquina. Nada sale
  hacia ningún servidor nuestro (no hay servidor).
- **Identidad** (estándar global): `com.marodriguezd.youtubesummarizer` en
  Tauri y en Android.
- **El bot Python no se toca.** Sigue en `main` como hasta ahora; la app es un
  cliente más del mismo pipeline conceptual, no un reemplazo.

## 4. Riesgos e incógnitas (a cerrar en el spike, §6)

1. **NoteGPT desde cliente nativo.** Su API es interna y no documentada; hoy la
   consume `requests` con cookies y headers de navegador. Hay que comprobar que
   login + transcript funcionan igual desde el HTTP de Tauri y de Capacitor
   (headers `Origin`/`Referer` forzados y jar de cookies). Si NoteGPT endurece
   el acceso, la app hereda la misma fragilidad que el bot — no la empeora.
2. **Fallback sin NoteGPT.** `youtube-transcript-api` no tiene port TS fiable;
   las opciones son implementar el fetch de subtítulos (innertube/timedtext,
   frágil) o que la app dependa de NoteGPT como vía principal y del bot como
   respaldo. Decisión tras el spike.
3. **macOS sin cuenta de desarrollador.** Sin firma/notarización de Apple, la
   instalación exige apertura manual (Gatekeeper). Para uso personal es
   asumible, pero hay que documentarlo; no hay coste si no se publica.
4. **Sesión NoteGPT corta (~25 min).** La app debe re-loguear en silencio igual
   que hace `transcriber.py`; sin fricción para el usuario.

## 5. Android: split APKs por ABI

Capacitor genera un proyecto Gradle estándar, así que los splits son
configuración, no código:

```gradle
android {
    splits {
        abi {
            enable true
            reset()
            include "arm64-v8a", "armeabi-v7a", "x86_64"
            universalApk false
        }
    }
    // versionCode mayor por ABI para que cada dispositivo reciba el suyo
}
```

- `arm64-v8a`: móviles actuales. `armeabi-v7a`: móviles antiguos.
  `x86_64`: emulador.
- **Nota honesta**: esta app es WebView + assets web, casi sin bibliotecas
  nativas; los tres APK saldrán prácticamente idénticos en tamaño (el peso es
  el WebView del sistema, que no va dentro). El split cumple lo pedido y no
  cuesta nada mantenerlo, pero el ahorro real hoy es mínimo; si algún día entra
  algo nativo pesado (p. ej. Whisper), ahí sí pagará. Se puede publicar además
  un APK universal como comodidad.
- Firma con **clave persistente** y **búsqueda de actualizaciones dentro de la
  app** (estándares globales): Android comprueba la última release de GitHub;
  Tauri usa su updater. Releases siempre **pre-release** hasta probarlas.

## 6. Plan por fases

0. **Spike desechable** (esta es la decisión inmediata): probar login NoteGPT +
   transcript + llamada Gemini desde TS con HTTP nativo, en Tauri (Linux) y en
   un APK Capacitor. Si NoteGPT no entra desde cliente nativo, la idea se
   replantea antes de escribir la app.
1. **Core TS** con prompt y verify portados + fixtures de conformidad contra la
   suite Python (93 tests actuales como red).
2. **Shell Tauri** y builds de escritorio.
3. **Shell Capacitor** con splits por ABI y almacenamiento seguro.
4. **CI y releases**: ampliar la CI actual (hoy solo Python) con jobs de app;
   artefactos por plataforma y por ABI, como pre-release.

## 7. Alternativas consideradas y descartadas

- **Flutter**: Miguel ya lo usa en otros proyectos, pero aquí la petición es
  Tauri + Capacitor y, sobre todo, una sola UI web sirve a las cuatro
  plataformas; Flutter sería otra UI aparte.
- **Cliente fino contra el bot Python local**: en móvil obligaría a tener el
  bot corriendo (Termux), que es justo la fricción que se quiere quitar.
- **Electron**: mismo resultado que Tauri con mucho más peso por artefacto.

## 8. Decisión pendiente

Tras el spike de la fase 0: seguir con la arquitectura de §3 tal cual, o
aparcar la app y quedarse con el bot si NoteGPT no se deja consumir desde
cliente nativo.

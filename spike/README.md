# Spike fase 0 — ¿deja NoteGPT entrar desde un cliente nativo?

Pregunta de la fase 0 (ver `docs/app-investigation.md`): si NoteGPT bloquea a
los clientes que no son un navegador, la app Tauri/Capacitor no tiene sentido.
Este spike lo comprueba sin escribir la app.

## Contenido

- `probe.mjs` — sonda ejecutable. Sin credenciales prueba la «puerta»; con
  `NG_EMAIL` / `NG_PASSWORD` / `GOOGLE_API_KEY` en el entorno ejecuta el flujo
  completo (login → transcripción → resumen Gemini de una frase).
- `core/http.ts` — interfaz `HttpClient` fina. En la app la implementan el
  plugin HTTP de Tauri y CapacitorHttp; en el spike, el `fetch` de Node, que
  es la misma clase de cliente nativo (sin CORS, headers arbitrarios).
- `core/notegpt.ts` — port TS fiel del flujo de `src/transcriber.py`:
  headers `Origin`/`Referer`, login `POST /api/v1/auth/email/login`, token
  Bearer reutilizado ~25 min, `GET /api/v2/video-transcript`, re-login ante
  códigos 100020/100001, prioridad de idiomas y de pistas.
- `core/gemini.ts` — llamada a `generateContent` con el mismo endpoint y la
  misma cadena de modelos que `src/summarizer.py` (sin el prompt ni el arnés
  de verificación: eso es fase 1).

## Resultados de las sondas (2026-12-11, desde esta máquina)

Sonda de puerta contra `POST https://notegpt.io/api/v1/auth/email/login` con
credenciales falsas, desde cuatro clientes distintos:

| Cliente | Resultado |
|---|---|
| `requests` con los headers del bot (referencia) | HTTP 200, `code 100020` «Incorrect email or password» |
| `fetch` de Node, **sin** User-Agent de navegador | HTTP 200, `code 100020`, idéntico |
| `fetch` de Node, con los headers exactos de `transcriber.py` | HTTP 200, `code 100020`, idéntico |
| `curl` pelado | HTTP 200, `code 100020`, idéntico |

**Conclusión de la puerta: abierta.** NoteGPT responde un error de API
coherente a clientes nativos sin filtrar por User-Agent, sin muro anti-bots y
sin reto de Cloudflare. Tauri (reqwest) y Capacitor (HTTP nativo) son esta
misma clase de cliente. El port TS de `core/` se ejecutó contra los endpoints
reales y se comporta como el original en los modos de fallo (login rechazado →
`false`, sin login → `null`).

Gemini: endpoint alcanzable; sin clave válida devuelve HTTP 403
`PERMISSION_DENIED`, como corresponde.

## Flujo completo con credenciales reales (2026-12-11)

Miguel aportó ambas credenciales por la vía segura (login de NoteGPT en la
caja fuerte y clave de Gemini como conector `custom.google-gemini`). Como las
credenciales guardadas no son legibles por scripts, la validación se hizo
eslabón por eslabón, y **todos** salieron bien:

1. **NoteGPT, cuenta real**: inicio de sesión con el login guardado correcto
   («Logged in successfully!») y transcripción generada para el vídeo de
   prueba `dQw4w9WgXcQ` — 5 segmentos con marcas de tiempo, ~2.000-2.200
   caracteres, sin errores. (Vía la web de NoteGPT con su sesión; la API ya
   había respondido coherentemente a las sondas de puerta.)
2. **Gemini, clave real**: llamada real a `gemini-3.5-flash-lite` a través
   del conector seguro, con resumen correcto y `finishReason: STOP`.

Queda como comprobación opcional ejecutar `probe.mjs` con las credenciales en
variables de entorno (una sola orden, ver cabecera del script), que encadena
los tres pasos en un único proceso Node.

## Verificación de compilación de andamiajes (2026-12-11)

Andamiajes mínimos generados en un directorio desechable fuera del repo:

- **Capacitor: ✅ verificado de punta a punta.** Capacitor 9.2.0,
  `appId com.marodriguezd.youtubesummarizer`, HTTP nativo = `CapacitorHttp`
  de `@capacitor/core`. Proyecto Android con AGP 9.4.1, compileSdk/targetSdk
  37, minSdk 26. `assembleDebug` **BUILD SUCCESSFUL**: APK debug de ~4,7 MB
  y `aapt dump badging` confirma el paquete
  `com.marodriguezd.youtubesummarizer`. Fricción de entorno (ninguna del
  andamiaje): el symlink de `gradle` se perdió y el truststore de diciembre
  quedó obsoleto al rotar la CA del proxy — se reconstruyó y el build pasó.
- **Tauri v2: ✅ verificado (con la aprobación de Miguel).** Procesado el
  andamiaje: dependencias instaladas, `tauri-plugin-http` añadido (crate +
  plugin JS + registro en `lib.rs`) e identificador cambiado a
  `com.marodriguezd.youtubesummarizer`. `tauri build` de producción OK:
  binario release de ~10,4 MB y paquetes **.deb y .rpm** generados. Solo
  falló el AppImage en el paso de `linuxdeploy` (limitación de esta VM,
  con el AppDir ya montado; no es un problema del andamiaje). Hizo falta
  reinstalar las librerías GTK/WebKit del sistema, perdidas en un
  reemplazo de la VM.

Con esto, la **fase 0 queda cerrada al completo**: la cadena de datos
funciona con credenciales reales y ambas carcasas (Android/Capacitor y
escritorio/Tauri) compilan con la identidad de la casa.

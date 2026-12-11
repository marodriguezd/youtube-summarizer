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

## Lo que falta para cerrar la fase 0

1. **Flujo completo con credenciales reales** (login aceptado, transcripción
   real, resumen real): necesita las credenciales de NoteGPT y la clave de
   Gemini de Miguel. Se ejecuta con una sola orden:
   `NG_EMAIL=… NG_PASSWORD=… GOOGLE_API_KEY=… node spike/probe.mjs <videoId>`
2. **Verificación de compilación** de los andamiajes mínimos Tauri v2 y
   Capacitor con `com.marodriguezd.youtubesummarizer` (en curso; resultados
   en esta misma carpeta cuando terminen).

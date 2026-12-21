// Fixtures de las stories (@preview): datos de ejemplo realistas en
// español y transportes HTTP falsos tipados, para que las vistas de
// producción se rendericen tal cual son — incluidos sus estados
// asíncronos (en curso, resultado, errores) — sin red ni claves.
//
// Los resúmenes siguen el formato canónico v3 (primera línea con el
// título, secciones con emoji y viñetas). SUMMARY_IN_BAND mide 1818
// puntos de código: dentro de la banda 1780-1980 que pinta el Badge
// del resultado; SUMMARY_OUT_BAND queda fuera a propósito.

import type { HttpClient, HttpResponse } from "@/core/http";
import type { HistoryEntry } from "@/ui/history";
import { DEFAULT_SETTINGS, type AppSettings } from "@/ui/settings";

export const noop = (): void => {};

export const LANG = "es";

/** Ajustes tal como arranca la app: sin credenciales. */
export const settingsEmpty: AppSettings = { ...DEFAULT_SETTINGS };

/** Ajustes con las credenciales de ejemplo ya guardadas. */
export const settingsFilled: AppSettings = {
  ngEmail: "miguel@ejemplo.es",
  ngPassword: "contraseña-de-ejemplo",
  geminiApiKey: "clave-gemini-de-ejemplo",
  outputLanguage: "es",
};

/** Solo la clave de Gemini: la cadena de transcripción va directa al
 *  proveedor de subtítulos de YouTube, sin pasar por NoteGPT. */
export const settingsGeminiOnly: AppSettings = {
  ...DEFAULT_SETTINGS,
  geminiApiKey: "clave-gemini-de-ejemplo",
};

export const VIDEO_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

export const SUMMARY_IN_BAND = `📊 **Cómo funciona la memoria RAM y por qué importa al jugar**

### 🚨 Punto principal

- La RAM guarda los datos que el procesador necesita en cada instante, y su velocidad marca cuántos puede entregar por segundo sin hacerle esperar.
- Más capacidad no da más rendimiento si el sistema nunca la llena: lo que manda es el equilibrio entre cantidad, frecuencia y latencia.
- Cuando la RAM se agota, el sistema vuelca datos al disco y todo se vuelve lento de golpe: ese es el síntoma que sí justifica ampliar capacidad.

### 💡 Ideas clave

- La frecuencia indica cuántas operaciones por segundo completa la memoria; la latencia CL mide cuántos ciclos tarda en responder a una petición.
- El doble canal duplica el ancho de banda porque la placa lee dos módulos a la vez, como si fueran una sola vía el doble de ancha.
- Los perfiles XMP y EXPO activan las velocidades anunciadas en la caja; sin activarlos en la BIOS, la memoria funciona a la velocidad base.
- La lista de compatibilidad de la placa (QVL) recoge los kits probados por el fabricante: fuera de ella, la estabilidad no está garantizada.
- Mezclar módulos de distinta velocidad hace que todos trabajen a la velocidad del más lento, y a veces ni eso: la mezcla es la causa silenciosa de muchos cuelgues.
- En portátiles la memoria suele ir soldada o en un solo zócalo: ahí la capacidad inicial importa más, porque ampliar después puede ser imposible.

### 🎯 Conclusión

- Para jugar, 32 GB en doble canal con latencias bajas rinden más que 64 GB lentos montados en un solo módulo.
- Antes de comprar, comprueba la QVL de tu placa y activa el perfil en la BIOS: es la causa más común de inestabilidad con kits rápidos.
- Si tu equipo va justo de presupuesto, prioriza dos módulos idénticos sobre uno grande: el doble canal se nota más que la capacidad sobrada.

[Video completo](https://youtu.be/dQw4w9WgXcQ)`;

export const SUMMARY_OUT_BAND = `📊 **Cómo funciona la memoria RAM y por qué importa al jugar**

### 🚨 Punto principal

- La RAM guarda los datos que el procesador necesita en cada instante.
- Lo que manda es el equilibrio entre cantidad, frecuencia y latencia.

### 🎯 Conclusión

- Para jugar, 32 GB en doble canal con latencias bajas rinden más que 64 GB lentos en un solo módulo.

[Video completo](https://youtu.be/dQw4w9WgXcQ)`;

const HISTORY_SUMMARY_1 = `📊 **Guía completa de jardinería urbana para principiantes**

### 🚨 Punto principal

- Un huerto urbano productivo cabe en un balcón de dos metros si se eligen cultivos de ciclo corto.
- La luz manda: con menos de cinco horas de sol directo, mejor hojas verdes que frutos.

### 🎯 Conclusión

- Empieza con tres macetas, un calendario de riego y paciencia: la primera cosecha llega en seis semanas.

[Video completo](https://youtu.be/9bZkp7q19f0)`;

const HISTORY_SUMMARY_2 = `📊 **Historia del ajedrez: de la India a los motores de IA**

### 🚨 Punto principal

- El ajedrez nace en la India del siglo VI como simulación de un ejército en campaña.
- Los motores actuales no juegan como los humanos: evalúan millones de posiciones por segundo.

### 🎯 Conclusión

- Cada época ha proyectado en el tablero su idea de la inteligencia, y la partida sigue abierta.

[Video completo](https://youtu.be/JGwWNGJdvx8)`;

export const historyEntries: HistoryEntry[] = [
  {
    id: "dQw4w9WgXcQ-2026-12-19T18:24:00.000Z",
    url: VIDEO_URL,
    videoId: "dQw4w9WgXcQ",
    createdAt: "2026-12-19T18:24:00.000Z",
    summary: SUMMARY_IN_BAND,
  },
  {
    id: "9bZkp7q19f0-2026-12-18T09:10:00.000Z",
    url: "https://www.youtube.com/watch?v=9bZkp7q19f0",
    videoId: "9bZkp7q19f0",
    createdAt: "2026-12-18T09:10:00.000Z",
    summary: HISTORY_SUMMARY_1,
  },
  {
    id: "JGwWNGJdvx8-2026-12-15T21:47:00.000Z",
    url: "https://www.youtube.com/watch?v=JGwWNGJdvx8",
    videoId: "JGwWNGJdvx8",
    createdAt: "2026-12-15T21:47:00.000Z",
    summary: HISTORY_SUMMARY_2,
  },
];

const TRANSCRIPT_SHORT =
  "La memoria RAM es el espacio de trabajo del procesador. Todo lo que un programa necesita mientras funciona vive ahí: el código, los datos y los resultados intermedios. Su velocidad se mide en frecuencia y latencia, y su capacidad decide cuántas cosas caben a la vez. Cuando la RAM se llena, el sistema operativo vuelca el exceso al disco, que es mucho más lento, y el equipo entero se resiente. Por eso el equilibrio entre cantidad, frecuencia y latencia importa más que cualquier cifra aislada de la caja.";

/** 4.600 palabras: supera las 4.000 que disparan la vía jerárquica. */
const TRANSCRIPT_LONG = Array.from(
  { length: 460 },
  () => "Uno dos tres cuatro cinco seis siete ocho nueve diez.",
).join(" ");

function jsonResponse(data: unknown, status = 200): HttpResponse {
  return { status, json: async () => data };
}

function geminiResponse(text: string): HttpResponse {
  return jsonResponse({
    candidates: [{ content: { parts: [{ text }] } }],
  });
}

function promptOf(body: unknown): string {
  const b = body as {
    contents?: Array<{ parts?: Array<{ text?: string }> }>;
  };
  return b.contents?.[0]?.parts?.[0]?.text ?? "";
}

const PLAYER_OK = {
  playabilityStatus: { status: "OK" },
  captions: {
    playerCaptionsTracklistRenderer: {
      captionTracks: [
        { baseUrl: "https://example.test/timedtext", languageCode: "es" },
      ],
    },
  },
};

/** Transporte que siempre falla: ningún proveedor da transcripción. */
export const failingHttp: HttpClient = {
  postJson: async (): Promise<never> => {
    throw new Error("sin red en la story");
  },
  getJson: async (): Promise<never> => {
    throw new Error("sin red en la story");
  },
};

/** Transporte que nunca responde: el resumen queda «en curso». */
export const hangingHttp: HttpClient = {
  postJson: () => new Promise<HttpResponse>(() => {}),
  getJson: () => new Promise<HttpResponse>(() => {}),
};

/**
 * Cadena completa en falso, como la FakeHttp de la suite: el player
 * de YouTube ofrece una pista en español, la pista trae la
 * transcripción y Gemini responde el resumen dado (los jueces reciben
 * lo mismo y degradan sin bloquear, como en los tests).
 */
export function summarizeHttp(summary: string): HttpClient {
  return {
    async postJson(url, body) {
      if (url.includes("youtubei")) return jsonResponse(PLAYER_OK);
      if (promptOf(body).includes("expert_key_point_extractor")) {
        return geminiResponse(
          "- Punto clave del fragmento: dato concreto verificado.",
        );
      }
      return geminiResponse(summary);
    },
    async getJson() {
      return jsonResponse({
        events: [{ segs: [{ utf8: TRANSCRIPT_SHORT }] }],
      });
    },
  };
}

/** Transcripción larga servida, Gemini nunca responde: la vista
 *  muestra el aviso de «puede tardar un poco más» en curso. */
export const longRunHttp: HttpClient = {
  async postJson(url) {
    if (url.includes("youtubei")) return jsonResponse(PLAYER_OK);
    return new Promise<HttpResponse>(() => {});
  },
  async getJson() {
    return jsonResponse({
      events: [{ segs: [{ utf8: TRANSCRIPT_LONG }] }],
    });
  },
};

/** Transcripción servida, Gemini responde 500: error de Gemini. */
export const geminiFailHttp: HttpClient = {
  async postJson(url) {
    if (url.includes("youtubei")) return jsonResponse(PLAYER_OK);
    return jsonResponse({ error: { message: "error de ejemplo" } }, 500);
  },
  async getJson() {
    return jsonResponse({
      events: [{ segs: [{ utf8: TRANSCRIPT_SHORT }] }],
    });
  },
};

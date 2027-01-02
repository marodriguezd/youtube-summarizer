import { describe, expect, it, vi } from "vitest";
import { DECISIONS_URL } from "../core/decisions";
import type { HttpClient, HttpResponse } from "../core/http";
import {
  SummarizeError,
  summarizeVideo,
  type SummarizeStage,
} from "../ui/controller";
import type { AppSettings } from "../ui/settings";

const LOGIN_URL = "https://notegpt.io/api/v1/auth/email/login";
const TRANSCRIPT_URL = "https://notegpt.io/api/v2/video-transcript";
const VIDEO_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

/** Same shape as tests/test_harness.py's _create_valid_summary + _pad_to_band. */
function validSummary(): string {
  const filler =
    "- Dato adicional verificado del contenido, explicado con el detalle que merece.";
  let out = [
    "📊 **Título descriptivo del video**",
    "",
    "### 🚨 Punto principal",
    "",
    "- Primera idea clave importante del contenido.",
    "- Segunda idea clave de alta densidad informativa.",
    "",
    "### 💡 Implicaciones",
    "",
    "- Consecuencia relevante para el usuario.",
    "",
    "### 🎯 Conclusión",
    "",
    "- Resumen final sintético e informativo.",
    "",
    "[Video completo](link_placeholder)",
  ].join("\n");
  while ([...out].length < 1830) {
    const idx = out.lastIndexOf("\n\n[Video completo]");
    out = out.slice(0, idx) + "\n" + filler + out.slice(idx);
  }
  return out;
}

function jsonResponse(data: unknown, status = 200): HttpResponse {
  return { status, json: async () => data };
}

/** Veredicto aprobado del juez Decisions (fidelidad y cobertura altas). */
function decisionsApproved(): HttpResponse {
  return jsonResponse({
    answers: {
      faithfulness: { type: "noul", noul: 0.95 },
      coverage: { type: "score", score: 3 },
    },
  });
}

function fakeHttp(opts: { transcriptCode?: number } = {}): HttpClient {
  return {
    async postJson(url) {
      if (url === LOGIN_URL) {
        return jsonResponse({ code: 100000, data: { access_token: "token" } });
      }
      if (url === DECISIONS_URL) {
        return decisionsApproved();
      }
      if (url.startsWith("https://generativelanguage.googleapis.com/")) {
        return jsonResponse({
          candidates: [{ content: { parts: [{ text: validSummary() }] } }],
        });
      }
      throw new Error(`URL inesperada en el fake: ${url}`);
    },
    async getJson(url) {
      if (url === TRANSCRIPT_URL) {
        if (opts.transcriptCode !== undefined && opts.transcriptCode !== 100000) {
          return jsonResponse({ code: opts.transcriptCode });
        }
        return jsonResponse({
          code: 100000,
          data: {
            transcripts: {
              es: { custom: [{ text: "Hola." }, { text: "Esto es la transcripción." }] },
            },
          },
        });
      }
      throw new Error(`URL inesperada en el fake: ${url}`);
    },
  };
}

const FULL_SETTINGS: AppSettings = {
  ngEmail: "user@example.com",
  ngPassword: "secret",
  geminiApiKey: "AIza-fake",
  outputLanguage: "es",
};

/** NoteGPT devuelve una transcripción de ≈18.300 tokens estimados (vía larga) y Gemini falla rápido con un 400 no reintentable. */
function longFakeHttp(): HttpClient {
  const sentence = "Uno dos tres cuatro cinco seis siete ocho nueve diez.";
  const longText = Array.from({ length: 1200 }, () => sentence).join(" ");
  return {
    async postJson(url) {
      if (url === LOGIN_URL) {
        return jsonResponse({ code: 100000, data: { access_token: "token" } });
      }
      if (url.startsWith("https://generativelanguage.googleapis.com/")) {
        return jsonResponse({}, 400);
      }
      throw new Error(`URL inesperada en el fake: ${url}`);
    },
    async getJson(url) {
      if (url === TRANSCRIPT_URL) {
        return jsonResponse({
          code: 100000,
          data: { transcripts: { es: { custom: [{ text: longText }] } } },
        });
      }
      throw new Error(`URL inesperada en el fake: ${url}`);
    },
  };
}

describe("summarizeVideo: aviso de transcripción larga", () => {
  it("vía corta: el aviso no se dispara", async () => {
    let longSignals = 0;
    const result = await summarizeVideo(
      {
        http: fakeHttp(),
        settings: FULL_SETTINGS,
        onLongTranscript: () => {
          longSignals++;
        },
      },
      VIDEO_URL,
    );
    expect(result.inBand).toBe(true);
    expect(longSignals).toBe(0);
  });

  it("vía larga: el aviso se dispara una vez al entrar en la vía jerárquica", async () => {
    let longSignals = 0;
    await expect(
      summarizeVideo(
        {
          http: longFakeHttp(),
          settings: FULL_SETTINGS,
          onLongTranscript: () => {
            longSignals++;
          },
        },
        VIDEO_URL,
      ),
    ).rejects.toMatchObject({ kind: "gemini" });
    expect(longSignals).toBe(1);
  });
});

describe("summarizeVideo", () => {
  it("flujo feliz: URL -> transcripción -> resumen en banda", async () => {
    const stages: SummarizeStage[] = [];
    let judgments = 0;
    const base = fakeHttp();
    const counting: HttpClient = {
      async postJson(url, body, headers, timeoutMs) {
        if (url === DECISIONS_URL) judgments++;
        return base.postJson(url, body, headers, timeoutMs);
      },
      async getJson(url, params, headers, timeoutMs) {
        return base.getJson(url, params, headers, timeoutMs);
      },
    };
    const result = await summarizeVideo(
      {
        http: counting,
        settings: FULL_SETTINGS,
        onStage: (s) => stages.push(s),
      },
      VIDEO_URL,
    );
    expect(stages).toEqual(["transcript-notegpt", "summary"]);
    expect(result.videoId).toBe("dQw4w9WgXcQ");
    expect(result.summary).toContain(VIDEO_URL);
    expect(result.inBand).toBe(true);
    expect(result.charCount).toBeGreaterThanOrEqual(1780);
    expect(result.charCount).toBeLessThanOrEqual(1980);
    // La vía corta juzga dos veces: el juez de salida y el de
    // formato (el de bloque no aplica sin bloques).
    expect(judgments).toBe(2);
  });

  it("reutiliza la sesión de NoteGPT entre resúmenes (un login para dos vídeos)", async () => {
    let logins = 0;
    const base = fakeHttp();
    const counting: HttpClient = {
      async postJson(url, body, headers, timeoutMs) {
        if (url === LOGIN_URL) logins++;
        return base.postJson(url, body, headers, timeoutMs);
      },
      async getJson(url, params, headers, timeoutMs) {
        return base.getJson(url, params, headers, timeoutMs);
      },
    };
    await summarizeVideo({ http: counting, settings: FULL_SETTINGS }, VIDEO_URL);
    await summarizeVideo({ http: counting, settings: FULL_SETTINGS }, VIDEO_URL);
    expect(logins).toBe(1);

    // Si cambian las credenciales, el cliente cacheado se descarta.
    await summarizeVideo(
      { http: counting, settings: { ...FULL_SETTINGS, ngPassword: "otra" } },
      VIDEO_URL,
    );
    expect(logins).toBe(2);
  });

  it("sin clave de Gemini -> error de credenciales", async () => {
    await expect(
      summarizeVideo(
        { http: fakeHttp(), settings: { ...FULL_SETTINGS, geminiApiKey: "" } },
        VIDEO_URL,
      ),
    ).rejects.toMatchObject({ kind: "credentials" });
  });

  it("sin credenciales de NoteGPT -> el fallback de YouTube resume", async () => {
    // Como en Python: sin NoteGPT se va directo a los subtítulos de
    // YouTube (innertube); NoteGPT ya no es obligatorio en la app.
    const http: HttpClient = {
      async postJson(url) {
        if (url === DECISIONS_URL) {
          return decisionsApproved();
        }
        if (url.startsWith("https://www.youtube.com/youtubei/v1/player")) {
          return jsonResponse({
            playabilityStatus: { status: "OK" },
            captions: {
              playerCaptionsTracklistRenderer: {
                captionTracks: [
                  {
                    baseUrl: "https://www.youtube.com/api/timedtext?v=x&lang=es",
                    languageCode: "es",
                  },
                ],
              },
            },
          });
        }
        if (url.startsWith("https://generativelanguage.googleapis.com/")) {
          return jsonResponse({
            candidates: [{ content: { parts: [{ text: validSummary() }] } }],
          });
        }
        throw new Error(`URL inesperada en el fake: ${url}`);
      },
      async getJson(url) {
        if (url.includes("fmt=json3")) {
          return jsonResponse({
            events: [{ segs: [{ utf8: "Transcripción de YouTube." }] }],
          });
        }
        throw new Error(`URL inesperada en el fake: ${url}`);
      },
    };
    const result = await summarizeVideo(
      {
        http,
        settings: { ...FULL_SETTINGS, ngEmail: "", ngPassword: "" },
      },
      VIDEO_URL,
    );
    expect(result.inBand).toBe(true);
  });

  it("NoteGPT falla y YouTube tampoco -> error transcript", async () => {
    await expect(
      summarizeVideo(
        { http: fakeHttp({ transcriptCode: 999 }), settings: FULL_SETTINGS },
        VIDEO_URL,
      ),
    ).rejects.toMatchObject({ kind: "transcript" });
  });

  it("URL inválida -> error invalid-url", async () => {
    await expect(
      summarizeVideo(
        { http: fakeHttp(), settings: FULL_SETTINGS },
        "esto no es una URL de YouTube",
      ),
    ).rejects.toMatchObject({ kind: "invalid-url" });
  });

  it("NoteGPT sin transcripción -> error transcript", async () => {
    await expect(
      summarizeVideo(
        { http: fakeHttp({ transcriptCode: 999999 }), settings: FULL_SETTINGS },
        VIDEO_URL,
      ),
    ).rejects.toMatchObject({ kind: "transcript" });
  });

  it("el error de transcripción enseña el código y el mensaje reales de NoteGPT", async () => {
    const http: HttpClient = {
      async postJson(url) {
        if (url === LOGIN_URL) {
          return jsonResponse({ code: 100000, data: { access_token: "token" } });
        }
        if (url.startsWith("https://www.youtube.com/youtubei/v1/player")) {
          return jsonResponse({ playabilityStatus: { status: "UNPLAYABLE" } });
        }
        throw new Error(`URL inesperada en el fake: ${url}`);
      },
      async getJson(url) {
        if (url === TRANSCRIPT_URL) {
          return jsonResponse({ code: 164003, message: "login expired" });
        }
        throw new Error(`URL inesperada en el fake: ${url}`);
      },
    };
    const err = await summarizeVideo(
      { http, settings: FULL_SETTINGS },
      VIDEO_URL,
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SummarizeError);
    expect((err as SummarizeError).kind).toBe("transcript");
    expect((err as SummarizeError).message).toContain("164003");
    expect((err as SummarizeError).message).toContain("login expired");
    expect((err as SummarizeError).message).toContain("Subtítulos IOS: player UNPLAYABLE");
  });
});

/** Fake con subtítulos de YouTube operativos y Gemini en banda. */
function captionsHttp(opts: { noteGptCode?: number } = {}): HttpClient {
  return {
    async postJson(url) {
      if (url === LOGIN_URL) {
        return jsonResponse({ code: 100000, data: { access_token: "token" } });
      }
      if (url === DECISIONS_URL) {
        return decisionsApproved();
      }
      if (url.startsWith("https://www.youtube.com/youtubei/v1/player")) {
        return jsonResponse({
          playabilityStatus: { status: "OK" },
          captions: {
            playerCaptionsTracklistRenderer: {
              captionTracks: [
                {
                  baseUrl: "https://www.youtube.com/api/timedtext?v=x&lang=es",
                  languageCode: "es",
                },
              ],
            },
          },
        });
      }
      if (url.startsWith("https://generativelanguage.googleapis.com/")) {
        return jsonResponse({
          candidates: [{ content: { parts: [{ text: validSummary() }] } }],
        });
      }
      throw new Error(`URL inesperada en el fake: ${url}`);
    },
    async getJson(url) {
      if (url === TRANSCRIPT_URL) {
        return jsonResponse({ code: opts.noteGptCode ?? 999 });
      }
      if (url.includes("fmt=json3")) {
        return jsonResponse({
          events: [{ segs: [{ utf8: "Transcripción de YouTube." }] }],
        });
      }
      throw new Error(`URL inesperada en el fake: ${url}`);
    },
  };
}

describe("summarizeVideo: etiquetas por sub-paso real", () => {
  it("sin credenciales de NoteGPT solo se anuncia el sub-paso de subtítulos", async () => {
    const stages: SummarizeStage[] = [];
    const result = await summarizeVideo(
      {
        http: captionsHttp(),
        settings: { ...FULL_SETTINGS, ngEmail: "", ngPassword: "" },
        onStage: (s) => stages.push(s),
      },
      VIDEO_URL,
    );
    expect(result.inBand).toBe(true);
    expect(stages).toEqual(["transcript-captions", "summary"]);
  });

  it("NoteGPT falla -> la etiqueta pasa a subtítulos antes de Gemini", async () => {
    const stages: SummarizeStage[] = [];
    const result = await summarizeVideo(
      {
        http: captionsHttp({ noteGptCode: 999 }),
        settings: FULL_SETTINGS,
        onStage: (s) => stages.push(s),
      },
      VIDEO_URL,
    );
    expect(result.inBand).toBe(true);
    expect(stages).toEqual([
      "transcript-notegpt",
      "transcript-captions",
      "summary",
    ]);
  });
});

describe("summarizeVideo: techos globales", () => {
  it("la cadena se corta si un proveedor nunca resuelve (error transcript)", async () => {
    const http: HttpClient = {
      async postJson(url) {
        if (url === LOGIN_URL) {
          return jsonResponse({ code: 100000, data: { access_token: "token" } });
        }
        throw new Error(`URL inesperada en el fake: ${url}`);
      },
      async getJson(url) {
        if (url === TRANSCRIPT_URL) {
          // El espécimen vivo: la promesa jamás se resuelve.
          return new Promise<HttpResponse>(() => undefined);
        }
        throw new Error(`URL inesperada en el fake: ${url}`);
      },
    };
    await expect(
      summarizeVideo(
        {
          http,
          settings: FULL_SETTINGS,
          transcriptTimeoutMs: 40,
          operationTimeoutMs: 5_000,
        },
        VIDEO_URL,
      ),
    ).rejects.toMatchObject({ kind: "transcript" });
  });

  it("la operación total se corta si Gemini nunca resuelve (error gemini)", async () => {
    const base = fakeHttp();
    const http: HttpClient = {
      async postJson(url, body, headers, timeoutMs) {
        if (url.startsWith("https://generativelanguage.googleapis.com/")) {
          return new Promise<HttpResponse>(() => undefined);
        }
        return base.postJson(url, body, headers, timeoutMs);
      },
      async getJson(url, params, headers, timeoutMs) {
        return base.getJson(url, params, headers, timeoutMs);
      },
    };
    await expect(
      summarizeVideo(
        {
          http,
          settings: FULL_SETTINGS,
          transcriptTimeoutMs: 5_000,
          operationTimeoutMs: 40,
        },
        VIDEO_URL,
      ),
    ).rejects.toMatchObject({ kind: "gemini" });
  });

  it("el log del cliente NoteGPT llega a consola (no cae en el no-op)", async () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const http: HttpClient = {
        async postJson(url) {
          if (url === LOGIN_URL) {
            // Login rechazado: el cliente lo anota en su log.
            return jsonResponse({ code: 999 });
          }
          if (url.startsWith("https://www.youtube.com/youtubei/v1/player")) {
            return jsonResponse({});
          }
          throw new Error(`URL inesperada en el fake: ${url}`);
        },
        async getJson() {
          throw new Error("sin red en el fake");
        },
      };
      await expect(
        summarizeVideo({ http, settings: FULL_SETTINGS }, VIDEO_URL),
      ).rejects.toMatchObject({ kind: "transcript" });
      const lines = spy.mock.calls.map((call) => String(call[0]));
      expect(lines.some((line) => line.includes("NoteGPT"))).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});

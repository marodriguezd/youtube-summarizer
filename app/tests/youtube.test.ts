// Unit tests for the YouTube captions fallback provider (innertube):
// language priority first, then listed order; any failure -> null.

import { describe, expect, it } from "vitest";
import type { HttpClient, HttpResponse } from "../core/http";
import {
  CAPTIONS_MAX_TRACK_ATTEMPTS,
  YouTubeCaptionsProvider,
} from "../core/youtube";

function jsonResponse(data: unknown, status = 200): HttpResponse {
  return { status, json: async () => data };
}

function playerWithTracks(tracks: unknown[]): unknown {
  return {
    playabilityStatus: { status: "OK" },
    captions: {
      playerCaptionsTracklistRenderer: { captionTracks: tracks },
    },
  };
}

function fakeHttp(opts: {
  player?: unknown;
  playerStatus?: number;
  tracks?: Record<string, unknown>;
}): HttpClient {
  return {
    async postJson(url) {
      if (url.startsWith("https://www.youtube.com/youtubei/v1/player")) {
        return jsonResponse(opts.player ?? {}, opts.playerStatus ?? 200);
      }
      throw new Error(`URL inesperada: ${url}`);
    },
    async getJson(url) {
      for (const [marker, data] of Object.entries(opts.tracks ?? {})) {
        if (url.includes(marker)) return jsonResponse(data);
      }
      throw new Error(`URL inesperada: ${url}`);
    },
  };
}

const trackJson = (text: string) => ({
  events: [{ segs: [{ utf8: text }] }],
});

describe("YouTubeCaptionsProvider", () => {
  it("elige la pista según la prioridad de idiomas (es antes que en)", async () => {
    const http = fakeHttp({
      player: playerWithTracks([
        { baseUrl: "https://www.youtube.com/api/timedtext?lang=en", languageCode: "en" },
        { baseUrl: "https://www.youtube.com/api/timedtext?lang=es", languageCode: "es" },
      ]),
      tracks: {
        "lang=en": trackJson("English text."),
        "lang=es": trackJson("Texto en español."),
      },
    });
    const provider = new YouTubeCaptionsProvider(http);
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBe("Texto en español.");
  });

  it("sin idioma prioritario, usa la primera pista listada con texto", async () => {
    const http = fakeHttp({
      player: playerWithTracks([
        { baseUrl: "https://www.youtube.com/api/timedtext?lang=pt", languageCode: "pt" },
        { baseUrl: "https://www.youtube.com/api/timedtext?lang=fr", languageCode: "fr" },
      ]),
      tracks: {
        "lang=pt": { events: [] },
        "lang=fr": trackJson("Texte français."),
      },
    });
    const provider = new YouTubeCaptionsProvider(http);
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBe("Texte français.");
  });

  it("vídeo no reproducible o sin pistas -> null", async () => {
    const notOk = new YouTubeCaptionsProvider(
      fakeHttp({ player: { playabilityStatus: { status: "LOGIN_REQUIRED" } } }),
    );
    expect(await notOk.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
    const noTracks = new YouTubeCaptionsProvider(
      fakeHttp({ player: playerWithTracks([]) }),
    );
    expect(await noTracks.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
  });

  it("un fallo de red en el player -> null, nunca lanza", async () => {
    const http: HttpClient = {
      async postJson() {
        throw new Error("network down");
      },
      async getJson() {
        throw new Error("network down");
      },
    };
    const provider = new YouTubeCaptionsProvider(http);
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
  });

  it("tope de intentos: con muchas pistas vacías no las recorre todas", async () => {
    const tracks = Array.from({ length: 12 }, (_, i) => ({
      baseUrl: `https://www.youtube.com/api/timedtext?lang=x${i}`,
      languageCode: `x${i}`,
    }));
    let trackCalls = 0;
    const http: HttpClient = {
      async postJson(url) {
        if (url.startsWith("https://www.youtube.com/youtubei/v1/player")) {
          return jsonResponse(playerWithTracks(tracks));
        }
        throw new Error(`URL inesperada: ${url}`);
      },
      async getJson() {
        trackCalls++;
        return jsonResponse({ events: [] });
      },
    };
    const provider = new YouTubeCaptionsProvider(http);
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
    expect(trackCalls).toBe(CAPTIONS_MAX_TRACK_ATTEMPTS);
  });

  it("presupuesto: si el reloj agota el presupuesto, deja de probar pistas", async () => {
    const tracks = Array.from({ length: 5 }, (_, i) => ({
      baseUrl: `https://www.youtube.com/api/timedtext?lang=y${i}`,
      languageCode: `y${i}`,
    }));
    let trackCalls = 0;
    let nowValue = 0;
    const http: HttpClient = {
      async postJson(url) {
        if (url.startsWith("https://www.youtube.com/youtubei/v1/player")) {
          nowValue += 600;
          return jsonResponse(playerWithTracks(tracks));
        }
        throw new Error(`URL inesperada: ${url}`);
      },
      async getJson() {
        trackCalls++;
        nowValue += 600;
        return jsonResponse({ events: [] });
      },
    };
    // Presupuesto de 1.000 ms: player (600) + una pista (600) lo agotan;
    // la segunda pista ya no se intenta.
    const provider = new YouTubeCaptionsProvider(http, {
      budgetMs: 1_000,
      now: () => nowValue,
    });
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
    expect(trackCalls).toBe(1);
  });
});

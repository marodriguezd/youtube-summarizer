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

  it("lastError guarda el detalle real del último cliente que falló", async () => {
    const provider = new YouTubeCaptionsProvider(
      fakeHttp({ player: { playabilityStatus: { status: "UNPLAYABLE" } } }),
    );
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
    expect(provider.lastError).toBe("Subtítulos IOS: player UNPLAYABLE");
  });

  it("lastError dice «sin pistas con texto» cuando los players responden pero ninguna pista da texto", async () => {
    const provider = new YouTubeCaptionsProvider(
      fakeHttp({
        player: playerWithTracks([
          { baseUrl: "https://www.youtube.com/api/timedtext?lang=es", languageCode: "es" },
        ]),
        tracks: { "lang=es": { events: [] } },
      }),
    );
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBeNull();
    expect(provider.lastError).toBe("Subtítulos: sin pistas con texto para este vídeo");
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

  it("el primer cliente es ANDROID (el WEB quedó tras el PO token), con su cuerpo verificado fijado", async () => {
    const seen: { url: string; body: unknown; headers: unknown }[] = [];
    const http: HttpClient = {
      async postJson(url, body, headers) {
        seen.push({ url, body, headers });
        return jsonResponse(
          playerWithTracks([
            { baseUrl: "https://www.youtube.com/api/timedtext?lang=es", languageCode: "es" },
          ]),
        );
      },
      async getJson() {
        return jsonResponse(trackJson("Texto."));
      },
    };
    const provider = new YouTubeCaptionsProvider(http);
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBe("Texto.");
    expect(seen).toHaveLength(1);
    const first = seen[0];
    if (!first) throw new Error("sin peticiones al player");
    expect(first.url).toContain("key=AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vz_yYM39w");
    // La superficie exacta que YouTube aceptó en directo el 2027-01-02:
    // si alguien «actualiza» una versión o pierde el signatureTimestamp,
    // este test es el que salta antes de que el fallback muera en silencio.
    expect(first.headers).toEqual({
      "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip",
    });
    expect(first.body).toEqual({
      context: {
        client: {
          clientName: "ANDROID",
          clientVersion: "20.10.38",
          androidSdkVersion: 30,
          hl: "en",
          gl: "US",
        },
      },
      videoId: "dQw4w9WgXcQ",
      playbackContext: {
        contentPlaybackContext: {
          vis: 0,
          splay: false,
          lactMilliseconds: "-1",
          signatureTimestamp: 20073,
        },
      },
      racyCheckOk: true,
      contentCheckOk: true,
    });
  });

  it("si ANDROID no es reproducible, se prueba IOS (también fijado) y se usan sus pistas", async () => {
    const iosSeen: { body: unknown; headers: unknown }[] = [];
    const http: HttpClient = {
      async postJson(url, body, headers) {
        if (url.includes("key=AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vz_yYM39w")) {
          return jsonResponse({ playabilityStatus: { status: "UNPLAYABLE" } });
        }
        if (url.includes("key=AIzaSyB-63vPrdThhKuerbB2N_l7Kwwcxj6yUAc")) {
          iosSeen.push({ body, headers });
          return jsonResponse(
            playerWithTracks([
              { baseUrl: "https://www.youtube.com/api/timedtext?lang=es", languageCode: "es" },
            ]),
          );
        }
        throw new Error(`URL inesperada: ${url}`);
      },
      async getJson() {
        return jsonResponse(trackJson("Texto vía IOS."));
      },
    };
    const provider = new YouTubeCaptionsProvider(http);
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBe("Texto vía IOS.");
    expect(iosSeen).toHaveLength(1);
    const ios = iosSeen[0];
    if (!ios) throw new Error("sin petición IOS");
    expect(ios.headers).toEqual({
      "User-Agent": "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_1 like Mac OS X;)",
    });
    expect(ios.body).toEqual({
      context: {
        client: {
          clientName: "IOS",
          clientVersion: "20.10.4",
          deviceModel: "iPhone16,2",
          hl: "en",
          gl: "US",
        },
      },
      videoId: "dQw4w9WgXcQ",
      playbackContext: {
        contentPlaybackContext: { signatureTimestamp: 20073 },
      },
      racyCheckOk: true,
      contentCheckOk: true,
    });
  });

  it("fmt=json3 SUSTITUYE al fmt=srv3 que trae la URL de la pista", async () => {
    const fetched: string[] = [];
    const http: HttpClient = {
      async postJson() {
        return jsonResponse(
          playerWithTracks([
            {
              baseUrl: "https://www.youtube.com/api/timedtext?v=abc&fmt=srv3&lang=es",
              languageCode: "es",
            },
          ]),
        );
      },
      async getJson(url) {
        fetched.push(url);
        return jsonResponse(trackJson("Texto."));
      },
    };
    const provider = new YouTubeCaptionsProvider(http);
    expect(await provider.fetchTranscript("dQw4w9WgXcQ")).toBe("Texto.");
    expect(fetched).toHaveLength(1);
    expect(fetched[0]).toContain("fmt=json3");
    expect(fetched[0]).not.toContain("srv3");
  });

  it("el tope de pistas cuenta entre los dos clientes, no por cliente", async () => {
    let trackCalls = 0;
    const fourEmpty = playerWithTracks(
      Array.from({ length: 4 }, (_, i) => ({
        baseUrl: `https://www.youtube.com/api/timedtext?lang=z${i}`,
        languageCode: `z${i}`,
      })),
    );
    const http: HttpClient = {
      async postJson() {
        return jsonResponse(fourEmpty);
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

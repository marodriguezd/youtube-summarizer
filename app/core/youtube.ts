// YouTube captions fallback: the second TranscriptProvider. It lists
// the caption tracks through YouTube's innertube player endpoint,
// picks by the shared language priority (es > es-ES > es-419 > en >
// en-US > en-GB), then in listed order, and downloads the chosen
// track as json3. Any failure at any step returns null: the fallback
// must never mask the primary provider's error with its own.
//
// The player is asked as ANDROID first and IOS second — NOT as WEB.
// Since YouTube gated the WEB client behind a PO token, the WEB
// player answers UNPLAYABLE ("The page needs to be reloaded") with
// zero caption tracks, and its track URLs come back empty even when
// listed. The ANDROID and IOS client contexts still receive playable
// responses with track URLs that download without a PO token
// (verified live 2027-01-02 against a captioned video, from this
// repo's own diagnosis of the "no fresh summaries" failure). Each
// client carries its own public innertube key and user agent, and
// the exact request bodies below are the verified ones.
//
// Track URLs from these clients arrive with a baked-in fmt=srv3:
// the fmt parameter must be REPLACED with fmt=json3, not appended —
// an appended second fmt loses and the answer is XML, not json3.

import type { HttpClient } from "./http";
import type { TranscriptProvider } from "./transcript";

const TIMEOUT_MS = 30_000;

/**
 * Presupuesto total del fallback: cada player (30 s) más las
 * descargas de pista (30 s cada una), compartido entre los dos
 * clientes. Si las primeras pistas en orden de prioridad no dan
 * texto, el resto son duplicados automáticos en otros idiomas:
 * seguir probándolas no rescata la transcripción, solo estira la
 * etapa (un vídeo puede listar más de cien pistas).
 */
export const CAPTIONS_BUDGET_MS = 90_000;

/**
 * Tope de pistas intentadas aunque fallen rápido (vacías o error):
 * seis, los idiomas de la prioridad compartida (es > es-ES > es-419
 * > en > en-US > en-GB). Más allá no hay candidato razonable. El
 * tope cuenta entre los dos clientes: es de pistas, no por cliente.
 */
export const CAPTIONS_MAX_TRACK_ATTEMPTS = 6;

interface InnertubeClient {
  name: string;
  key: string;
  userAgent: string;
  body: (videoId: string) => Record<string, unknown>;
}

const PLAYER_CLIENTS: readonly InnertubeClient[] = [
  {
    name: "ANDROID",
    key: "AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vz_yYM39w",
    userAgent: "com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip",
    body: (videoId) => ({
      context: {
        client: {
          clientName: "ANDROID",
          clientVersion: "20.10.38",
          androidSdkVersion: 30,
          hl: "en",
          gl: "US",
        },
      },
      videoId,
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
    }),
  },
  {
    name: "IOS",
    key: "AIzaSyB-63vPrdThhKuerbB2N_l7Kwwcxj6yUAc",
    userAgent: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_1 like Mac OS X;)",
    body: (videoId) => ({
      context: {
        client: {
          clientName: "IOS",
          clientVersion: "20.10.4",
          deviceModel: "iPhone16,2",
          hl: "en",
          gl: "US",
        },
      },
      videoId,
      playbackContext: {
        contentPlaybackContext: { signatureTimestamp: 20073 },
      },
      racyCheckOk: true,
      contentCheckOk: true,
    }),
  },
];

export interface YouTubeCaptionsOptions {
  budgetMs?: number;
  maxTrackAttempts?: number;
  /** Reloj inyectable para fijar el presupuesto en tests. */
  now?: () => number;
}

const LANG_PRIORITY: readonly string[] = [
  "es",
  "es-ES",
  "es-419",
  "en",
  "en-US",
  "en-GB",
];

interface CaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
}

interface PlayerResponse {
  playabilityStatus?: { status?: string };
  captions?: {
    playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] };
  };
}

interface Json3Response {
  events?: Array<{ segs?: Array<{ utf8?: string }> }>;
}

function orderTracks(tracks: CaptionTrack[]): CaptionTrack[] {
  const prioritized = LANG_PRIORITY.flatMap((lang) =>
    tracks.filter((track) => track.languageCode === lang),
  );
  const rest = tracks.filter(
    (track) => !LANG_PRIORITY.includes(track.languageCode ?? ""),
  );
  return [...prioritized, ...rest];
}

function isOk(status: number): boolean {
  return status >= 200 && status < 300;
}

/** La URL de la pista con fmt=json3 SUSTITUIDO (ver cabecera). */
function json3Url(baseUrl: string): string {
  if (/[?&]fmt=/.test(baseUrl)) {
    return baseUrl.replace(/([?&]fmt=)[^&]*/, "$1json3");
  }
  const sep = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${sep}fmt=json3`;
}

export class YouTubeCaptionsProvider implements TranscriptProvider {
  private readonly http: HttpClient;
  private readonly budgetMs: number;
  private readonly maxTrackAttempts: number;
  private readonly now: () => number;
  /** Último fallo con el detalle real (cliente y estado), para la UI. */
  lastError: string | null = null;

  constructor(http: HttpClient, options: YouTubeCaptionsOptions = {}) {
    this.http = http;
    this.budgetMs = options.budgetMs ?? CAPTIONS_BUDGET_MS;
    this.maxTrackAttempts = options.maxTrackAttempts ?? CAPTIONS_MAX_TRACK_ATTEMPTS;
    this.now = options.now ?? Date.now;
  }

  async fetchTranscript(videoId: string): Promise<string | null> {
    const startedAt = this.now();
    const budgetLeft = (): boolean => this.now() - startedAt < this.budgetMs;
    this.lastError = null;
    let attempts = 0;
    for (const client of PLAYER_CLIENTS) {
      if (!budgetLeft()) break;
      const tracks = await this.fetchPlayerTracks(client, videoId);
      if (!tracks) continue;
      for (const track of orderTracks(tracks)) {
        if (attempts >= this.maxTrackAttempts || !budgetLeft()) break;
        attempts++;
        const text = await this.fetchTrack(track);
        if (text) {
          this.lastError = null;
          return text;
        }
      }
    }
    if (this.lastError === null) {
      this.lastError = "Subtítulos: sin pistas con texto para este vídeo";
    }
    return null;
  }

  /** Pistas del player de un cliente; null ante cualquier fallo. */
  private async fetchPlayerTracks(
    client: InnertubeClient,
    videoId: string,
  ): Promise<CaptionTrack[] | null> {
    try {
      const resp = await this.http.postJson(
        `https://www.youtube.com/youtubei/v1/player?key=${client.key}&prettyPrint=false`,
        client.body(videoId),
        { "User-Agent": client.userAgent },
        TIMEOUT_MS,
      );
      if (!isOk(resp.status)) {
        this.lastError = `Subtítulos ${client.name}: player HTTP ${resp.status}`;
        return null;
      }
      const data = (await resp.json()) as PlayerResponse | null;
      if (!data || data.playabilityStatus?.status !== "OK") {
        this.lastError = `Subtítulos ${client.name}: player ${data?.playabilityStatus?.status ?? "sin respuesta"}`;
        return null;
      }
      return data.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    } catch (e) {
      this.lastError = `Subtítulos ${client.name}: ${e instanceof Error ? e.message : String(e)}`;
      return null;
    }
  }

  private async fetchTrack(track: CaptionTrack): Promise<string | null> {
    if (!track.baseUrl) return null;
    try {
      const resp = await this.http.getJson(
        json3Url(track.baseUrl),
        {},
        {},
        TIMEOUT_MS,
      );
      if (!isOk(resp.status)) return null;
      const data = (await resp.json()) as Json3Response | null;
      const lines = (data?.events ?? [])
        .map((event) => (event.segs ?? []).map((seg) => seg.utf8 ?? "").join(""))
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      return lines.length > 0 ? lines.join(" ") : null;
    } catch {
      return null;
    }
  }
}

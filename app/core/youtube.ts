// YouTube captions fallback: the second TranscriptProvider. It lists
// the caption tracks through YouTube's innertube player endpoint,
// picks by the shared language priority (es > es-ES > es-419 > en >
// en-US > en-GB), then in listed order, and downloads the chosen
// track as json3. Any failure at any step returns null: the fallback
// must never mask the primary provider's error with its own.

import type { HttpClient } from "./http";
import type { TranscriptProvider } from "./transcript";

const PLAYER_URL =
  "https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8&prettyPrint=false";
const TIMEOUT_MS = 30_000;

/**
 * Presupuesto total del fallback: el player (30 s) más dos descargas
 * de pista completas (2 × 30 s). Si las dos primeras pistas en orden
 * de prioridad no dan texto, el resto son duplicados automáticos en
 * otros idiomas: seguir probándolas no rescata la transcripción, solo
 * estira la etapa (un vídeo puede listar más de cien pistas).
 */
export const CAPTIONS_BUDGET_MS = 90_000;

/**
 * Tope de pistas intentadas aunque fallen rápido (vacías o error):
 * seis, los idiomas de la prioridad compartida (es > es-ES > es-419
 * > en > en-US > en-GB). Más allá no hay candidato razonable.
 */
export const CAPTIONS_MAX_TRACK_ATTEMPTS = 6;

export interface YouTubeCaptionsOptions {
  budgetMs?: number;
  maxTrackAttempts?: number;
  /** Reloj inyectable para fijar el presupuesto con tests. */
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

export class YouTubeCaptionsProvider implements TranscriptProvider {
  private readonly http: HttpClient;
  private readonly budgetMs: number;
  private readonly maxTrackAttempts: number;
  private readonly now: () => number;

  constructor(http: HttpClient, options: YouTubeCaptionsOptions = {}) {
    this.http = http;
    this.budgetMs = options.budgetMs ?? CAPTIONS_BUDGET_MS;
    this.maxTrackAttempts = options.maxTrackAttempts ?? CAPTIONS_MAX_TRACK_ATTEMPTS;
    this.now = options.now ?? Date.now;
  }

  async fetchTranscript(videoId: string): Promise<string | null> {
    const startedAt = this.now();
    const budgetLeft = (): boolean => this.now() - startedAt < this.budgetMs;
    try {
      const resp = await this.http.postJson(
        PLAYER_URL,
        {
          context: {
            client: { clientName: "WEB", clientVersion: "2.20240111.09.00" },
          },
          videoId,
        },
        {},
        TIMEOUT_MS,
      );
      if (!isOk(resp.status)) return null;
      const data = (await resp.json()) as PlayerResponse | null;
      if (!data || data.playabilityStatus?.status !== "OK") return null;
      const tracks =
        data.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      let attempts = 0;
      for (const track of orderTracks(tracks)) {
        if (attempts >= this.maxTrackAttempts || !budgetLeft()) break;
        attempts++;
        const text = await this.fetchTrack(track);
        if (text) return text;
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchTrack(track: CaptionTrack): Promise<string | null> {
    if (!track.baseUrl) return null;
    try {
      const sep = track.baseUrl.includes("?") ? "&" : "?";
      const resp = await this.http.getJson(
        `${track.baseUrl}${sep}fmt=json3`,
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

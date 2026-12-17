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

  constructor(http: HttpClient) {
    this.http = http;
  }

  async fetchTranscript(videoId: string): Promise<string | null> {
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
      for (const track of orderTracks(tracks)) {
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

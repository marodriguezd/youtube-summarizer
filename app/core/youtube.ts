// YouTube captions fallback for the app: the second TranscriptProvider,
// mirroring src/transcriber.py's youtube-transcript-api fallback.
//
// It talks to YouTube's innertube player endpoint (the same route
// youtube-transcript-api uses: the public WEB client key is the one
// embedded in every watch page) to list the caption tracks, picks by
// the shared language priority (es > es-ES > es-419 > en > en-US >
// en-GB) and then in listed order, and downloads the chosen track as
// json3, joining segment texts with " " exactly like Python's
// _extract_texts. Any failure at any step returns null: the fallback
// must never mask the primary provider's error with its own.
//
// Shell note: youtube.com serves no CORS headers, so in the plain web
// build this provider simply finds nothing and the NoteGPT error is
// the one the user sees; in the native shells (native HTTP) it works.

import type { HttpClient } from "./http";
import type { TranscriptProvider } from "./transcript";

const PLAYER_URL =
  "https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8&prettyPrint=false";
const PLAYER_TIMEOUT_MS = 30_000;
const TRACK_TIMEOUT_MS = 30_000;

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

/** Priority languages first (in priority order), then the rest as listed. */
function orderTracks(tracks: CaptionTrack[]): CaptionTrack[] {
  const prioritized = LANG_PRIORITY.flatMap((lang) =>
    tracks.filter((tr) => tr.languageCode === lang),
  );
  const rest = tracks.filter(
    (tr) => !LANG_PRIORITY.includes(tr.languageCode ?? ""),
  );
  return [...prioritized, ...rest];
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
        PLAYER_TIMEOUT_MS,
      );
      if (resp.status < 200 || resp.status >= 300) return null;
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
        TRACK_TIMEOUT_MS,
      );
      if (resp.status < 200 || resp.status >= 300) return null;
      const data = (await resp.json()) as Json3Response | null;
      const lines = (data?.events ?? [])
        .map((e) => (e.segs ?? []).map((s) => s.utf8 ?? "").join(""))
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      return lines.length > 0 ? lines.join(" ") : null;
    } catch {
      return null;
    }
  }
}

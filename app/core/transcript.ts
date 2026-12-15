// Transcript providers: the seam where src/transcriber.py's
// fetch_transcript strategy lives in the app.
//
// Python tries NoteGPT first and falls back to youtube-transcript-api.
// In the app, NoteGPT is the real implementation (NoteGptTranscriptProvider).
// The YouTube-captions fallback is ONLY this interface for now: as documented
// in docs/app-investigation.md §4, youtube-transcript-api has no mature TS
// equivalent, so no second provider is implemented yet — and there is
// deliberately no stub pretending to work. A future provider just implements
// TranscriptProvider and the shell composes the chain in order.

import { NoteGptClient } from "./notegpt";

export interface TranscriptProvider {
  /** Transcript text for a YouTube video id, or null if unavailable. */
  fetchTranscript(videoId: string): Promise<string | null>;
}

export class NoteGptTranscriptProvider implements TranscriptProvider {
  private readonly client: NoteGptClient;

  constructor(client: NoteGptClient) {
    this.client = client;
  }

  fetchTranscript(videoId: string): Promise<string | null> {
    return this.client.fetchTranscript(videoId);
  }
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Port of extract_video_id from src/transcriber.py. */
export function extractVideoId(text: string): string | null {
  const urls = text.match(/https?:\/\/[^\s]+/g) ?? [];
  for (const rawUrl of urls) {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      continue;
    }
    if (parsed.hostname === "youtu.be") {
      // pathname nunca contiene «?»: el split era código muerto (M-T12).
      const vid = parsed.pathname.replace(/^\//, "");
      if (VIDEO_ID_RE.test(vid)) return vid;
    }
    if (
      parsed.hostname === "www.youtube.com" ||
      parsed.hostname === "youtube.com" ||
      parsed.hostname === "m.youtube.com" ||
      parsed.hostname === "music.youtube.com" ||
      parsed.hostname === "www.youtube-nocookie.com" ||
      parsed.hostname === "youtube-nocookie.com"
    ) {
      if (parsed.pathname === "/watch") {
        const vid = parsed.searchParams.get("v");
        if (vid && VIDEO_ID_RE.test(vid)) return vid;
      }
      for (const prefix of ["/embed/", "/v/", "/shorts/", "/live/"]) {
        if (parsed.pathname.startsWith(prefix)) {
          const vid = parsed.pathname.slice(prefix.length);
          if (VIDEO_ID_RE.test(vid)) return vid;
        }
      }
    }
  }
  return null;
}

// Transcript providers: NoteGPT first, YouTube captions as fallback.
// A provider that cannot produce a transcript returns null and the
// controller tries the next one.

import { NoteGptClient } from "./notegpt";

export interface TranscriptProvider {
  fetchTranscript(videoId: string): Promise<string | null>;
  /**
   * Último fallo con el detalle real del proveedor (código y mensaje
   * del servicio), para componer el error visible cuando la cadena
   * entera falla: un fallo aguas arriba no debe disfrazarse de un
   * genérico silencioso.
   */
  readonly lastError?: string | null;
}

export class NoteGptTranscriptProvider implements TranscriptProvider {
  private readonly client: NoteGptClient;

  constructor(client: NoteGptClient) {
    this.client = client;
  }

  get lastError(): string | null {
    return this.client.lastError;
  }

  fetchTranscript(videoId: string): Promise<string | null> {
    return this.client.fetchTranscript(videoId);
  }
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  "www.youtube.com",
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "www.youtube-nocookie.com",
  "youtube-nocookie.com",
]);

const ID_PATH_PREFIXES = ["/embed/", "/v/", "/shorts/", "/live/"];

export function extractVideoId(text: string): string | null {
  for (const rawUrl of text.match(/https?:\/\/[^\s]+/g) ?? []) {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      continue;
    }
    if (url.hostname === "youtu.be") {
      const id = url.pathname.slice(1);
      if (VIDEO_ID_RE.test(id)) return id;
      continue;
    }
    if (!YOUTUBE_HOSTS.has(url.hostname)) continue;
    if (url.pathname === "/watch") {
      const id = url.searchParams.get("v");
      if (id && VIDEO_ID_RE.test(id)) return id;
    }
    for (const prefix of ID_PATH_PREFIXES) {
      if (url.pathname.startsWith(prefix)) {
        const id = url.pathname.slice(prefix.length);
        if (VIDEO_ID_RE.test(id)) return id;
      }
    }
  }
  return null;
}

// Spike phase 0 — TypeScript port of the NoteGPT flow in src/transcriber.py.
//
// Faithful to the Python original: browser-like User-Agent, Origin/Referer
// headers, POST /api/v1/auth/email/login -> data.access_token (code 100000),
// Bearer token reused ~25 min, GET /api/v2/video-transcript with
// platform=youtube, one forced re-login on session-expiry codes
// (100020 / 100001), language priority es > es-ES > es-419 > en > en-US > en-GB,
// track priority custom > default > auto.

import type { HttpClient } from "./http";

const BASE_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
  Accept: "application/json, text/plain, */*",
  Origin: "https://notegpt.io",
  Referer: "https://notegpt.io/youtube-transcript-generator",
};

const LANG_PRIORITY = ["es", "es-ES", "es-419", "en", "en-US", "en-GB"];
const SESSION_TTL_MS = 1500_000; // ~25 min, as in transcriber.py

export class NoteGptClient {
  private token: string | null = null;
  private tokenTime = 0;
  private http: HttpClient;
  private email?: string;
  private password?: string;

  constructor(http: HttpClient, email?: string, password?: string) {
    this.http = http;
    this.email = email;
    this.password = password;
  }

  async login(force = false): Promise<boolean> {
    if (!force && this.token && Date.now() - this.tokenTime < SESSION_TTL_MS) return true;
    if (!this.email || !this.password) return false;
    const r = await this.http.postJson(
      "https://notegpt.io/api/v1/auth/email/login",
      { email: this.email, password: this.password },
      BASE_HEADERS,
    );
    const data = await r.json();
    if (data?.code === 100000) {
      this.token = data.data.access_token;
      this.tokenTime = Date.now();
      return true;
    }
    return false;
  }

  private extractFromTracks(langDict: any): string | null {
    if (!langDict || typeof langDict !== "object") return null;
    for (const track of ["custom", "default", "auto"]) {
      const segs = langDict[track];
      if (Array.isArray(segs) && segs.length) {
        const texts = segs.filter((s) => s && typeof s === "object").map((s) => s.text ?? "");
        if (texts.length) return texts.join(" ");
      }
    }
    return null;
  }

  private parseTranscript(data: any): string | null {
    const transcripts = data?.data?.transcripts;
    if (!transcripts || typeof transcripts !== "object") return null;
    for (const lang of LANG_PRIORITY) {
      if (lang in transcripts) {
        const result = this.extractFromTracks(transcripts[lang]);
        if (result) return result;
      }
    }
    const first = Object.values(transcripts)[0];
    return this.extractFromTracks(first);
  }

  async fetchTranscript(videoId: string): Promise<string | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!(await this.login(attempt > 0))) return null;
      const r = await this.http.getJson(
        "https://notegpt.io/api/v2/video-transcript",
        { platform: "youtube", video_id: videoId },
        { ...BASE_HEADERS, Authorization: `Bearer ${this.token}` },
      );
      const data = await r.json();
      if (data?.code === 100000) return this.parseTranscript(data);
      if (data?.code === 100020 || data?.code === 100001) continue; // session expired -> re-login
      if (attempt === 0) continue;
      return null;
    }
    return null;
  }
}

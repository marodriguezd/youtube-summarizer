// NoteGPT client — productized port of the NoteGPT flow in
// src/transcriber.py (the phase-0 spike version, hardened to Python's
// error semantics).
//
// Faithful to the Python original: browser-like User-Agent, Origin/Referer
// headers, POST /api/v1/auth/email/login -> data.access_token (code 100000),
// Bearer token reused ~25 min, GET /api/v2/video-transcript with
// platform=youtube, one forced re-login round on session-expiry codes
// (100020 / 100001), language priority es > es-ES > es-419 > en > en-US >
// en-GB, track priority custom > default > auto.
//
// Where the spike let HTTP exceptions propagate, Python's note_login /
// fetch_transcript swallow them into "return null/false and let the caller
// fall back"; this port does the same.

import type { HttpClient } from "./http";

const BASE_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
  Accept: "application/json, text/plain, */*",
  Origin: "https://notegpt.io",
  Referer: "https://notegpt.io/youtube-transcript-generator",
};

export const LANG_PRIORITY: readonly string[] = ["es", "es-ES", "es-419", "en", "en-US", "en-GB"];
const SESSION_TTL_MS = 1500_000; // ~25 min, as in transcriber.py
// Timeouts por petición, equivalentes a los del bot Python (I-T1):
// login 15 s, transcripción 30 s — sin ellos una petición colgada
// bloqueaba la interfaz para siempre.
const LOGIN_TIMEOUT_MS = 15_000;
const TRANSCRIPT_TIMEOUT_MS = 30_000;

const LOGIN_URL = "https://notegpt.io/api/v1/auth/email/login";
const TRANSCRIPT_URL = "https://notegpt.io/api/v2/video-transcript";

interface NoteGptLoginData {
  code?: number;
  data?: { access_token?: string };
}

interface NoteGptTranscriptData {
  code?: number;
  data?: { transcripts?: Record<string, unknown> };
}

type TrackDict = Record<string, unknown>;

export class NoteGptClient {
  private token: string | null = null;
  private tokenTime = 0;
  private readonly http: HttpClient;
  private readonly email: string | undefined;
  private readonly password: string | undefined;
  private readonly log: (message: string) => void;

  constructor(
    http: HttpClient,
    email?: string,
    password?: string,
    log: (message: string) => void = () => undefined,
  ) {
    this.http = http;
    this.email = email;
    this.password = password;
    this.log = log;
  }

  /** Inicia sesión en NoteGPT y reutiliza la sesión ~25 min. */
  async login(force = false): Promise<boolean> {
    if (!force && this.token !== null && Date.now() - this.tokenTime < SESSION_TTL_MS) {
      return true;
    }
    try {
      if (!this.email || !this.password) {
        this.log("NoteGPT: NG_EMAIL/NG_PASSWORD no configurados");
        return false;
      }
      const r = await this.http.postJson(
        LOGIN_URL,
        { email: this.email, password: this.password },
        BASE_HEADERS,
        LOGIN_TIMEOUT_MS,
      );
      const data = (await r.json()) as NoteGptLoginData | null;
      if (data?.code === 100000 && data.data?.access_token) {
        this.token = data.data.access_token;
        this.tokenTime = Date.now();
        return true;
      }
      this.log("NoteGPT login falló");
      return false;
    } catch (e) {
      this.log(`NoteGPT login exception: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  private extractFromTracks(langDict: unknown): string | null {
    if (typeof langDict !== "object" || langDict === null) return null;
    const tracks = langDict as TrackDict;
    for (const track of ["custom", "default", "auto"]) {
      const segs = tracks[track];
      if (Array.isArray(segs) && segs.length > 0) {
        const texts = segs
          .filter(
            (s): s is { text?: unknown } => typeof s === "object" && s !== null,
          )
          .map((s) => (typeof s.text === "string" ? s.text : ""));
        if (texts.length > 0) return texts.join(" ");
      }
    }
    return null;
  }

  private parseTranscript(data: NoteGptTranscriptData): string | null {
    const transcripts = data.data?.transcripts;
    if (typeof transcripts !== "object" || transcripts === null) return null;
    for (const lang of LANG_PRIORITY) {
      if (lang in transcripts) {
        const result = this.extractFromTracks(transcripts[lang]);
        if (result) return result;
      }
    }
    const first = Object.values(transcripts)[0];
    return this.extractFromTracks(first);
  }

  /**
   * Transcripción vía NoteGPT, con re-login forzado ante sesión expirada.
   * Devuelve null si NoteGPT no puede darla (el llamante decide el fallback).
   */
  async fetchTranscript(videoId: string): Promise<string | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!(await this.login(attempt > 0))) {
        break;
      }
      try {
        const r = await this.http.getJson(
          TRANSCRIPT_URL,
          { platform: "youtube", video_id: videoId },
          { ...BASE_HEADERS, Authorization: `Bearer ${this.token}` },
          TRANSCRIPT_TIMEOUT_MS,
        );
        const data = (await r.json()) as NoteGptTranscriptData | null;
        if (data?.code === 100000) {
          const result = this.parseTranscript(data);
          if (result) return result;
          this.log("NoteGPT: sin transcripción disponible");
          break;
        } else if (data?.code === 100020 || data?.code === 100001) {
          this.log("NoteGPT: sesión expirada, re-login forzado...");
          continue;
        } else {
          this.log(`NoteGPT: code ${data?.code}`);
          if (attempt === 0) continue;
          break;
        }
      } catch (e) {
        this.log(
          `NoteGPT error (intento ${attempt + 1}): ${e instanceof Error ? e.message : String(e)}`,
        );
        if (attempt === 0) continue;
        break;
      }
    }
    return null;
  }
}

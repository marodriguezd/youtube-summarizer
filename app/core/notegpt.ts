// Cliente de NoteGPT: login por email, sesión Bearer reutilizable y
// transcripción de vídeos de YouTube.
//
// Especificación propia de la app: POST /api/v1/auth/email/login
// (code 100000 → data.access_token), sesión reutilizada ~25 min,
// GET /api/v2/video-transcript con platform=youtube, un re-login
// forzado ante los códigos de sesión expirada (100020 / 100001 /
// 164003 — este último es el que NoteGPT emite hoy para una sesión
// no válida, verificado en directo el 2027-01-02), prioridad de
// idioma es > es-ES > es-419 > en > en-US > en-GB y de pista
// custom > default > auto. Timeouts por petición: login 15 s,
// transcripción 30 s. Todo fallo se traduce en false/null y el
// llamante decide el fallback; el último fallo queda en lastError
// con el código y el mensaje reales del servicio, para que la UI
// lo enseñe en vez de un genérico.

import type { HttpClient } from "./http";

const BASE_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
  Accept: "application/json, text/plain, */*",
  Origin: "https://notegpt.io",
  Referer: "https://notegpt.io/youtube-transcript-generator",
};

export const LANG_PRIORITY: readonly string[] = ["es", "es-ES", "es-419", "en", "en-US", "en-GB"];

const SESSION_TTL_MS = 1_500_000;
const LOGIN_TIMEOUT_MS = 15_000;
const TRANSCRIPT_TIMEOUT_MS = 30_000;
const LOGIN_URL = "https://notegpt.io/api/v1/auth/email/login";
const TRANSCRIPT_URL = "https://notegpt.io/api/v2/video-transcript";
const TRACK_PRIORITY = ["custom", "default", "auto"] as const;

interface LoginData {
  code?: number;
  message?: string;
  data?: { access_token?: string };
}

interface TranscriptData {
  code?: number;
  message?: string;
  data?: { transcripts?: Record<string, unknown> };
}

/** Códigos con los que NoteGPT dice «sesión no válida»: re-login. */
const SESSION_EXPIRED_CODES: ReadonlySet<number> = new Set([100020, 100001, 164003]);

function codeAndMessage(data: { code?: number; message?: string } | null): string {
  const code = data?.code;
  const message = data?.message?.trim();
  if (code === undefined) return message ? `: ${message}` : "";
  return `: code ${code}${message ? `: ${message}` : ""}`;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function trackText(langDict: unknown): string | null {
  if (typeof langDict !== "object" || langDict === null) return null;
  const tracks = langDict as Record<string, unknown>;
  for (const track of TRACK_PRIORITY) {
    const segs = tracks[track];
    if (!Array.isArray(segs) || segs.length === 0) continue;
    const texts = segs
      .filter((s): s is { text?: unknown } => typeof s === "object" && s !== null)
      .map((s) => (typeof s.text === "string" ? s.text : ""));
    if (texts.length > 0) return texts.join(" ");
  }
  return null;
}

function pickTranscript(data: TranscriptData): string | null {
  const transcripts = data.data?.transcripts;
  if (typeof transcripts !== "object" || transcripts === null) return null;
  for (const lang of LANG_PRIORITY) {
    if (lang in transcripts) {
      const result = trackText(transcripts[lang]);
      if (result) return result;
    }
  }
  return trackText(Object.values(transcripts)[0]);
}

export class NoteGptClient {
  private token: string | null = null;
  private tokenTime = 0;
  /** Último fallo, con el código y el mensaje reales del servicio. */
  lastError: string | null = null;

  constructor(
    private readonly http: HttpClient,
    private readonly email?: string,
    private readonly password?: string,
    private readonly log: (message: string) => void = () => undefined,
  ) {}

  async login(force = false): Promise<boolean> {
    if (!force && this.token !== null && Date.now() - this.tokenTime < SESSION_TTL_MS) {
      return true;
    }
    try {
      if (!this.email || !this.password) {
        this.log("NoteGPT: NG_EMAIL/NG_PASSWORD no configurados");
        this.lastError = "NoteGPT: faltan las credenciales";
        return false;
      }
      const r = await this.http.postJson(
        LOGIN_URL,
        { email: this.email, password: this.password },
        BASE_HEADERS,
        LOGIN_TIMEOUT_MS,
      );
      const data = (await r.json()) as LoginData | null;
      if (data?.code === 100000 && data.data?.access_token) {
        this.token = data.data.access_token;
        this.tokenTime = Date.now();
        return true;
      }
      this.log("NoteGPT login falló");
      this.lastError = `NoteGPT login${codeAndMessage(data)}`;
      return false;
    } catch (e) {
      this.log(`NoteGPT login exception: ${errorMessage(e)}`);
      this.lastError = `NoteGPT login: ${errorMessage(e)}`;
      return false;
    }
  }

  async fetchTranscript(videoId: string): Promise<string | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!(await this.login(attempt > 0))) break;
      try {
        const r = await this.http.getJson(
          TRANSCRIPT_URL,
          { platform: "youtube", video_id: videoId },
          { ...BASE_HEADERS, Authorization: `Bearer ${this.token}` },
          TRANSCRIPT_TIMEOUT_MS,
        );
        const data = (await r.json()) as TranscriptData | null;
        const code = data?.code;
        if (code === 100000) {
          const result = data ? pickTranscript(data) : null;
          if (result) {
            this.lastError = null;
            return result;
          }
          this.log("NoteGPT: sin transcripción disponible");
          this.lastError = "NoteGPT: sin transcripción disponible para este vídeo";
          break;
        } else if (code !== undefined && SESSION_EXPIRED_CODES.has(code)) {
          this.log("NoteGPT: sesión expirada, re-login forzado...");
          this.lastError = `NoteGPT${codeAndMessage(data)}`;
          continue;
        } else {
          this.log(`NoteGPT: code ${code}`);
          this.lastError = `NoteGPT${codeAndMessage(data)}`;
          if (attempt === 0) continue;
          break;
        }
      } catch (e) {
        this.log(`NoteGPT error (intento ${attempt + 1}): ${errorMessage(e)}`);
        this.lastError = `NoteGPT: ${errorMessage(e)}`;
        if (attempt === 0) continue;
        break;
      }
    }
    return null;
  }
}

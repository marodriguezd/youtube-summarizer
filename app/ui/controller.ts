// UI controller: URL -> transcript (NoteGPT) -> summary using only
// core/ logic. Kept free of DOM so it is unit-testable with a fake
// HttpClient. User-facing error messages come from the i18n catalogs and
// follow the single language preference (settings.outputLanguage), which
// drives both the summary language and the UI language.
//
// The summary itself comes from the core's dual path
// (core/summarize.ts): a single pass under ~4.000 words, the
// hierarchical path above it. The Decisions judges are composed by
// default from the Gemini key (block judge + output judge, like the
// bot's compose_judge): they advise, never block, and every verdict
// and call count lands in the log.

import { createBlockJudge, createOutputJudge } from "../core/decisions";
import type { HttpClient } from "../core/http";
import { NoteGptClient } from "../core/notegpt";
import { summarizeTranscript } from "../core/summarize";
import {
  NoteGptTranscriptProvider,
  extractVideoId,
  type TranscriptProvider,
} from "../core/transcript";
import { YouTubeCaptionsProvider } from "../core/youtube";
import { SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS, pyLen } from "../core/verify";
import { t } from "./i18n";
import type { AppSettings } from "./settings";

export type SummarizeErrorKind =
  | "credentials"
  | "invalid-url"
  | "transcript"
  | "gemini";

export class SummarizeError extends Error {
  readonly kind: SummarizeErrorKind;
  constructor(kind: SummarizeErrorKind, message: string) {
    super(message);
    this.name = "SummarizeError";
    this.kind = kind;
  }
}

export type SummarizeStage = "transcript" | "summary";

export interface SummarizeResult {
  summary: string;
  /** Length the same way Python counts it (Unicode code points). */
  charCount: number;
  /** True when charCount is inside the 1780-1980 Discord band. */
  inBand: boolean;
  videoId: string;
  videoUrl: string;
}

export interface SummarizeDeps {
  http: HttpClient;
  settings: AppSettings;
  onStage?: (stage: SummarizeStage) => void;
}

// Reutilización de la sesión de NoteGPT entre resúmenes (auditoría
// I-T2): el cliente ya sabe cachear el token ~25 min y re-loguear solo
// cuando caduca o el servicio lo rechaza, pero para eso tiene que
// SOBREVIVIR entre llamadas — antes se construía uno nuevo por resumen
// y cada vídeo pagaba un login completo. Se conserva un único cliente
// por (transporte, email, contraseña); si algo de eso cambia, se
// descarta y se crea otro.
let cachedNoteGpt: {
  http: HttpClient;
  email: string;
  password: string;
  client: NoteGptClient;
} | null = null;

function noteGptClientFor(
  http: HttpClient,
  email: string,
  password: string,
): NoteGptClient {
  if (
    !cachedNoteGpt ||
    cachedNoteGpt.http !== http ||
    cachedNoteGpt.email !== email ||
    cachedNoteGpt.password !== password
  ) {
    cachedNoteGpt = {
      http,
      email,
      password,
      client: new NoteGptClient(http, email, password),
    };
  }
  return cachedNoteGpt.client;
}

export async function summarizeVideo(
  deps: SummarizeDeps,
  urlText: string,
): Promise<SummarizeResult> {
  const { http, settings } = deps;
  const lang = settings.outputLanguage || "es";

  const videoId = extractVideoId(urlText.trim());
  if (!videoId) {
    throw new SummarizeError("invalid-url", t("ui.error.invalidUrl", lang));
  }
  if (!settings.geminiApiKey.trim()) {
    throw new SummarizeError("credentials", t("ui.error.missingGeminiKey", lang));
  }
  const apiKey = settings.geminiApiKey.trim();
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

  deps.onStage?.("transcript");
  // Cadena de transcripción, como en Python: NoteGPT primero (solo si
  // hay credenciales; sin ellas se va directo al fallback) y subtítulos
  // de YouTube después. Un proveedor que falla cede el turno al
  // siguiente; el error visible es el de «sin transcripción».
  const providers: TranscriptProvider[] = [];
  if (settings.ngEmail.trim() && settings.ngPassword) {
    const noteGpt = noteGptClientFor(
      http,
      settings.ngEmail.trim(),
      settings.ngPassword,
    );
    providers.push(new NoteGptTranscriptProvider(noteGpt));
  }
  providers.push(new YouTubeCaptionsProvider(http));
  let transcript: string | null = null;
  for (const provider of providers) {
    transcript = await provider.fetchTranscript(videoId).catch(() => null);
    if (transcript) break;
  }
  if (!transcript) {
    throw new SummarizeError("transcript", t("ui.error.noTranscript", lang));
  }

  deps.onStage?.("summary");
  let summary: string;
  try {
    summary = await summarizeTranscript(http, transcript, videoUrl, apiKey, {
      outputLanguage: lang,
      judgeBlock: createBlockJudge(http, apiKey, {
        log: (message) => console.info(message),
      }),
      judgeOutput: createOutputJudge(http, apiKey, {
        log: (message) => console.info(message),
      }),
      log: (message) => console.info(message),
    });
  } catch (e) {
    throw new SummarizeError(
      "gemini",
      t("ui.error.geminiFailed", lang, {
        message: e instanceof Error ? e.message : String(e),
      }),
    );
  }

  const charCount = pyLen(summary);
  return {
    summary,
    charCount,
    inBand: SUMMARY_MIN_CHARS <= charCount && charCount <= SUMMARY_MAX_CHARS,
    videoId,
    videoUrl,
  };
}

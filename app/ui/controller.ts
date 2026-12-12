// UI controller: URL -> transcript (NoteGPT) -> summary (Gemini) using only
// core/ logic. Kept free of DOM so it is unit-testable with a fake
// HttpClient. User-facing error messages come from the i18n catalogs and
// follow the single language preference (settings.outputLanguage), which
// drives both the summary language and the UI language.

import { callGemini } from "../core/gemini";
import type { HttpClient } from "../core/http";
import { NoteGptClient } from "../core/notegpt";
import { NoteGptTranscriptProvider, extractVideoId } from "../core/transcript";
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
  if (!settings.ngEmail.trim() || !settings.ngPassword) {
    throw new SummarizeError("credentials", t("ui.error.missingNoteGpt", lang));
  }

  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

  deps.onStage?.("transcript");
  const noteGpt = new NoteGptClient(http, settings.ngEmail.trim(), settings.ngPassword);
  const provider = new NoteGptTranscriptProvider(noteGpt);
  const transcript = await provider.fetchTranscript(videoId);
  if (!transcript) {
    throw new SummarizeError("transcript", t("ui.error.noTranscript", lang));
  }

  deps.onStage?.("summary");
  let summary: string;
  try {
    summary = await callGemini(http, transcript, videoUrl, settings.geminiApiKey.trim(), {
      outputLanguage: settings.outputLanguage || "es",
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

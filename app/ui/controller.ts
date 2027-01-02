// UI controller: URL -> transcript (NoteGPT) -> summary using only
// core/ logic. Kept free of DOM so it is unit-testable with a fake
// HttpClient. User-facing error messages come from the i18n catalogs and
// follow the single language preference (settings.outputLanguage), which
// drives both the summary language and the UI language.
//
// The summary itself comes from the core's dual path
// (core/summarize.ts): a single pass up to 12.000 tokens, the
// hierarchical path above it. The Decisions judges are composed by
// default from the Gemini key (block judge + output judge + format
// judge, like the bot's compose_judge) sharing ONE TokenPacer, so
// every judgment counts against a single TPM budget per video: they
// advise, never block, and every verdict and call count lands in
// the log.

import { SINGLE_PASS_MAX_TOKENS, estimateTokens } from "../core/blocks";
import { DeadlineExceededError, withDeadline } from "../core/deadline";
import {
  TokenPacer,
  createBlockJudge,
  createFormatJudge,
  createOutputJudge,
} from "../core/decisions";
import { createTokenCounter } from "../core/gemini";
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

/**
 * Sub-pasos reales de la operación, tal y como los anuncia la vista:
 * la etiqueta dice qué proveedor está corriendo de verdad, no una
 * etapa gruesa. Sin credenciales de NoteGPT nunca se anuncia NoteGPT.
 */
export type SummarizeStage =
  | "transcript-notegpt"
  | "transcript-captions"
  | "summary";

/**
 * Techo de la cadena de transcripción completa: la suma exacta de
 * los peores casos de sus dos patas — NoteGPT, 2 intentos × (login
 * 15 s + transcripción 30 s) = 90 s, y el fallback de subtítulos con
 * su presupuesto propio de 90 s (CAPTIONS_BUDGET_MS). Nunca corta
 * una pata que se comporta dentro de sus cotas; solo corta el
 * desbordamiento patológico (una promesa que nunca se resuelve, un
 * recorrido de pistas sin fin ya imposible dentro del proveedor).
 */
export const TRANSCRIPT_CHAIN_TIMEOUT_MS = 180_000;

/**
 * Techo de la operación total de resumir: el techo de la cadena
 * (180 s) más 720 s para la etapa de Gemini — una pasada completa
 * de callGemini por los 4 modelos a su peor caso acotado de
 * reintentos HTTP (3 intentos × 45 s + esperas 10+20 s = 165 s por
 * modelo; 4 × 165 = 660 s) con margen. Es un techo de seguridad
 * contra el cuelgue silencioso, no el presupuesto esperado: la vía
 * jerárquica legítima, con su ritmo de 15 RPM y sus jueces, vive muy
 * por debajo.
 */
export const OPERATION_TIMEOUT_MS = 900_000;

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
  /** Techo de la cadena de transcripción (inyectable para tests). */
  transcriptTimeoutMs?: number;
  /** Techo de la operación total (inyectable para tests). */
  operationTimeoutMs?: number;
  /**
   * La transcripción entró en la vía larga (el mismo disparo que
   * distingue la vía jerárquica en el core): el trabajo puede
   * tardar más por el ritmo de cuota y la vista lo advierte.
   */
  onLongTranscript?: () => void;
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
  log: (message: string) => void,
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
      // El cliente recibe el mismo callback de log que los jueces:
      // sus sub-pasos (login, sesión expirada, sin transcripción) se
      // ven en consola en vez de caer en el no-op por defecto.
      client: new NoteGptClient(http, email, password, log),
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
  const transcriptTimeoutMs =
    deps.transcriptTimeoutMs ?? TRANSCRIPT_CHAIN_TIMEOUT_MS;
  const operationTimeoutMs = deps.operationTimeoutMs ?? OPERATION_TIMEOUT_MS;
  // Un solo callback de log para todo el pipeline (jueces, core y
  // cliente NoteGPT): cada sub-paso deja rastro en consola.
  const coreLog = (message: string): void => console.info(message);
  // Fase en curso, para traducir un corte del techo total al error
  // visible que le corresponde (transcripción o Gemini).
  let phase: "transcript" | "summary" = "transcript";

  const work = (async (): Promise<SummarizeResult> => {
    const videoId = extractVideoId(urlText.trim());
    if (!videoId) {
      throw new SummarizeError("invalid-url", t("ui.error.invalidUrl", lang));
    }
    if (!settings.geminiApiKey.trim()) {
      throw new SummarizeError("credentials", t("ui.error.missingGeminiKey", lang));
    }
    const apiKey = settings.geminiApiKey.trim();
    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

    // Cadena de transcripción, como en Python: NoteGPT primero (solo
    // si hay credenciales; sin ellas se va directo al fallback) y
    // subtítulos de YouTube después. Cada paso anuncia su etiqueta
    // real al entrar, y un proveedor que falla cede el turno al
    // siguiente; el error visible es el de «sin transcripción». La
    // cadena entera corre bajo su techo: si se agota, se trata como
    // un proveedor más que no produjo transcripción.
    const steps: { stage: SummarizeStage; provider: TranscriptProvider }[] = [];
    if (settings.ngEmail.trim() && settings.ngPassword) {
      const noteGpt = noteGptClientFor(
        http,
        settings.ngEmail.trim(),
        settings.ngPassword,
        coreLog,
      );
      steps.push({
        stage: "transcript-notegpt",
        provider: new NoteGptTranscriptProvider(noteGpt),
      });
    }
    steps.push({
      stage: "transcript-captions",
      provider: new YouTubeCaptionsProvider(http),
    });
    const chain = (async (): Promise<string | null> => {
      for (const step of steps) {
        deps.onStage?.(step.stage);
        const found = await step.provider
          .fetchTranscript(videoId)
          .catch(() => null);
        if (found) return found;
      }
      return null;
    })();
    const transcript = await withDeadline(
      chain,
      transcriptTimeoutMs,
      "la cadena de transcripción",
    ).catch((e: unknown) => {
      if (e instanceof DeadlineExceededError) {
        coreLog(
          `Techo de la cadena de transcripción agotado (${Math.round(transcriptTimeoutMs / 1000)} s); se abandona la cadena`,
        );
        return null;
      }
      throw e;
    });
    if (!transcript) {
      // El error visible lleva el detalle real de cada proveedor
      // (código y mensaje del servicio) tras el texto localizado:
      // que un fallo aguas arriba nunca más se disfrace de genérico
      // mientras la vista enseña el resumen anterior.
      const details = steps
        .map((step) => step.provider.lastError)
        .filter((d): d is string => !!d)
        .join(" · ");
      throw new SummarizeError(
        "transcript",
        details
          ? `${t("ui.error.noTranscript", lang)}\n${details}`
          : t("ui.error.noTranscript", lang),
      );
    }

    phase = "summary";
    deps.onStage?.("summary");
    if (estimateTokens(transcript) > SINGLE_PASS_MAX_TOKENS) {
      deps.onLongTranscript?.();
    }
    let summary: string;
    try {
      const decisionsPacer = new TokenPacer(
        (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        Date.now,
      );
      summary = await summarizeTranscript(http, transcript, videoUrl, apiKey, {
        outputLanguage: lang,
        judgeBlock: createBlockJudge(http, apiKey, { log: coreLog, pacer: decisionsPacer }),
        judgeOutput: createOutputJudge(http, apiKey, { log: coreLog, pacer: decisionsPacer }),
        judgeFormat: createFormatJudge(http, apiKey, { log: coreLog, pacer: decisionsPacer }),
        countTokens: createTokenCounter(http, apiKey),
        log: coreLog,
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
  })();

  // Techo de la operación total: corta aunque una promesa interna
  // nunca se resuelva, y el corte se traduce al error visible de la
  // fase en curso — la vista pinta su Alert y libera el botón, como
  // con cualquier otro fallo.
  try {
    return await withDeadline(work, operationTimeoutMs, "la operación de resumen");
  } catch (e) {
    if (e instanceof DeadlineExceededError) {
      if (phase === "transcript") {
        throw new SummarizeError("transcript", t("ui.error.noTranscript", lang));
      }
      throw new SummarizeError(
        "gemini",
        t("ui.error.geminiFailed", lang, { message: e.message }),
      );
    }
    throw e;
  }
}

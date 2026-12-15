// Faithful port of call_gemini / _call_gemini_single_model from
// src/summarizer.py: model fallback chain, per-model HTTP retries, the
// length-band retry loop with bidirectional reinforcement, and best-effort
// delivery of the closest attempt when the band is never reached.
//
// Differences forced by the platform (documented, not logic changes):
// - Async: Python's requests.post is synchronous; here the injected
//   HttpClient is async, so the functions return Promises.
// - time.sleep is injectable (options.sleep) so tests don't wait; the
//   default sleeps for real, exactly like Python (3s / 10s / 20s).
// - The primary model is a parameter (options.models / modelsToTry): in
//   Python it comes from the GEMINI_MODEL env var, which is a shell/config
//   concern in the app, not core logic.
// - requests' HTTPError text ("503 Server Error: ... for url: ...") cannot
//   be reproduced without requests; the error for a non-retryable status
//   is simply "Gemini HTTP {code}".

import type { HttpClient } from "./http";
import { buildPrompt } from "./prompt";
import { cleanResult, pyLen, verifySummary, SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "./verify";

// Timeout por petición HTTP, el mismo que el bot Python (45 s, I-T1).
const REQUEST_TIMEOUT_MS = 45_000;

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_MODELS: readonly string[] = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];

/** MODELS_TO_TRY equivalent: primary + fallbacks, deduplicated in order. */
export function modelsToTry(primary: string = DEFAULT_GEMINI_MODEL): string[] {
  return [...new Set([primary, ...FALLBACK_MODELS])];
}

export const MAX_SUMMARY_ATTEMPTS = 10;

const RETRYABLE_HTTP_CODES: ReadonlySet<number> = new Set([429, 500, 502, 503, 504]);

/** Internal signal: the model returned 404. callGemini skips to the next. */
export class GeminiModelUnavailable extends Error {
  constructor(model: string) {
    super(model);
    this.name = "GeminiModelUnavailable";
  }
}

/** Internal signal: no attempt produced any result with this model. */
export class VerificationFailedError extends Error {}

class HttpStatusError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = "HttpStatusError";
    this.status = status;
  }
}

export interface GeminiOptions {
  outputLanguage?: string | null;
  models?: readonly string[];
  sleep?: (seconds: number) => Promise<void>;
  log?: (message: string) => void;
}

const realSleep = (seconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, seconds * 1000));

interface GeminiResponseData {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}

/** Prueba los modelos secuencialmente hasta que uno funcione. */
export async function callGemini(
  http: HttpClient,
  transcript: string,
  videoUrl: string,
  apiKey: string,
  options: GeminiOptions = {},
): Promise<string> {
  const models = options.models ?? modelsToTry();
  if (models.length === 0) {
    // Sin modelos no hay intentos: error claro, no «Último error: null» (M-T13).
    throw new Error("Sin modelos Gemini configurados");
  }
  let lastErr: unknown = null;
  for (const model of models) {
    try {
      return await callGeminiSingleModel(http, model, transcript, videoUrl, apiKey, options);
    } catch (e) {
      options.log?.(
        `Modelo ${model} falló (${e instanceof Error ? e.message : String(e)}), probando siguiente modelo de la lista fallback`,
      );
      lastErr = e;
    }
  }
  const list = `[${models.map((m) => `'${m}'`).join(", ")}]`;
  throw new Error(
    `Todos los modelos Gemini fallaron. Probados: ${list}. Último error: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`,
  );
}

/** Llama a Gemini con UN modelo, preservando la lógica interna de length/http retries. */
export async function callGeminiSingleModel(
  http: HttpClient,
  model: string,
  transcript: string,
  videoUrl: string,
  apiKey: string,
  options: GeminiOptions = {},
): Promise<string> {
  const sleep = options.sleep ?? realSleep;
  const log = options.log ?? (() => undefined);
  const bandMin = SUMMARY_MIN_CHARS;
  const bandMax = SUMMARY_MAX_CHARS;

  const basePrompt = buildPrompt({
    transcript,
    videoUrl,
    outputLanguage: options.outputLanguage ?? "es",
  });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  let reinforce = ""; // acumulamos refuerzos entre length_attempt para no perderlos
  let bestResult: string | null = null;
  let bestScore: [number, number] | null = null;

  for (let lengthAttempt = 1; lengthAttempt <= MAX_SUMMARY_ATTEMPTS; lengthAttempt++) {
    const prompt = basePrompt + reinforce;
    const payload = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
    };

    let result: string | null = null;
    for (let httpAttempt = 1; httpAttempt <= 3; httpAttempt++) {
      try {
        const resp = await http.postJson(url, payload, { "x-goog-api-key": apiKey }, REQUEST_TIMEOUT_MS);
        if (resp.status === 404) {
          throw new GeminiModelUnavailable(model);
        }
        if (resp.status < 200 || resp.status >= 300) {
          throw new HttpStatusError(resp.status);
        }
        const data = (await resp.json()) as GeminiResponseData | null;
        if (typeof data !== "object" || data === null) {
          throw new Error("Gemini respuesta no es un objeto JSON");
        }
        const candidates = data.candidates ?? [];
        if (candidates.length === 0) {
          if (httpAttempt < 3) {
            log(`Gemini sin candidatos (intento ${httpAttempt}/3), reintentando...`);
            await sleep(3);
            continue;
          }
          throw new Error("Gemini respuesta sin candidatos");
        }
        const parts = candidates[0]?.content?.parts ?? [];
        result = parts.length > 0 ? (parts[0]?.text ?? "") : "";
        if (result.includes("link_placeholder")) {
          result = result.split("link_placeholder").join(videoUrl);
        }
        break;
      } catch (e) {
        if (e instanceof GeminiModelUnavailable) {
          throw e;
        }
        if (e instanceof HttpStatusError) {
          const code = e.status;
          // El 404 nunca llega aquí: se convierte en
          // GeminiModelUnavailable antes de construir HttpStatusError
          // (la rama que lo comprobaba era inalcanzable, M-T1).
          if (RETRYABLE_HTTP_CODES.has(code) && httpAttempt < 3) {
            const wait = 10 * 2 ** (httpAttempt - 1);
            log(`Gemini HTTP ${code} (intento ${httpAttempt}/3), reintento en ${wait}s`);
            await sleep(wait);
            continue;
          }
          // e.message ya es «HTTP {code}»: repetirlo daba
          // «Gemini HTTP 503: HTTP 503» (M-T2).
          throw new Error(`Gemini HTTP ${code}`);
        }
        if (httpAttempt < 3) {
          const wait = 10 * 2 ** (httpAttempt - 1);
          log(
            `Gemini error (intento ${httpAttempt}/3), reintento en ${wait}s: ${e instanceof Error ? e.message.slice(0, 100) : String(e)}`,
          );
          await sleep(wait);
          continue;
        }
        throw e instanceof Error ? new Error(e.message) : new Error(String(e));
      }
    }

    if (result === null) {
      throw new Error("Gemini no devolvió respuesta válida tras reintentos HTTP");
    }

    const [isValid, errors] = verifySummary(result);
    if (isValid) {
      return cleanResult(result);
    }

    // Puntuación del intento para el respaldo: menos errores primero y,
    // a igualdad, menor distancia de su longitud a la banda objetivo.
    const cleanedLength = pyLen(cleanResult(result));
    const distance =
      bandMin <= cleanedLength && cleanedLength <= bandMax
        ? 0
        : Math.min(Math.abs(cleanedLength - bandMin), Math.abs(cleanedLength - bandMax));
    const score: [number, number] = [errors.length, distance];
    if (
      bestScore === null ||
      score[0] < bestScore[0] ||
      (score[0] === bestScore[0] && score[1] < bestScore[1])
    ) {
      bestScore = score;
      bestResult = result;
    }

    log(
      `Summary verification failed (attempt ${lengthAttempt}/${MAX_SUMMARY_ATTEMPTS}): [${errors.map((e) => `'${e}'`).join(", ")}]`,
    );
    if (lengthAttempt < MAX_SUMMARY_ATTEMPTS) {
      const nl = "\n";
      const feedbackDetails = errors.map((e) => `- ${e}`).join(nl);
      reinforce +=
        `${nl}${nl}⚠️ IMPORTANTE (Reintento ${lengthAttempt}/${MAX_SUMMARY_ATTEMPTS}): ` +
        `El resumen anterior falló la verificación por los siguientes motivos:${nl}` +
        `${feedbackDetails}${nl}` +
        "Por favor, genera un nuevo resumen corrigiendo todos los errores. " +
        `La longitud final debe quedar entre ${bandMin} y ${bandMax} caracteres: ` +
        "si te quedaste corto, desarrolla más cada punto con datos de la transcripción; " +
        "si te pasaste, condensa. Incluye todas las secciones " +
        "requeridas (título 📊, puntos principales ###, conclusión ### 🎯, enlace '[Video completo]'), " +
        "cierra todos los bloques de código y no dejes oraciones sin terminar.";
    }
  }

  if (bestResult !== null) {
    log(
      `Ningún intento entró en banda tras ${MAX_SUMMARY_ATTEMPTS} intentos con ${model}; ` +
        `se entrega el más cercano (score ${bestScore}).`,
    );
    return cleanResult(bestResult);
  }

  throw new VerificationFailedError("Gemini falló tras todos los intentos con este modelo");
}

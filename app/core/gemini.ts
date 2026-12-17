import type { HttpClient } from "./http";
import { buildPrompt } from "./prompt";
import { cleanResult, pyLen, verifySummary, SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "./verify";

const REQUEST_TIMEOUT_MS = 45_000;
const HTTP_ATTEMPTS = 3;
const RETRYABLE_HTTP_CODES: ReadonlySet<number> = new Set([429, 500, 502, 503, 504]);

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_MODELS: readonly string[] = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];
export const MAX_SUMMARY_ATTEMPTS = 10;

export function modelsToTry(primary: string = DEFAULT_GEMINI_MODEL): string[] {
  return [...new Set([primary, ...FALLBACK_MODELS])];
}

export class GeminiModelUnavailable extends Error {
  constructor(model: string) {
    super(model);
    this.name = "GeminiModelUnavailable";
  }
}

export class VerificationFailedError extends Error {}

class HttpStatusError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = "HttpStatusError";
    this.status = status;
  }
}

class NoCandidatesError extends Error {}

export interface GeminiOptions {
  outputLanguage?: string | null;
  models?: readonly string[];
  sleep?: (seconds: number) => Promise<void>;
  log?: (message: string) => void;
}

const realSleep = (seconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, seconds * 1000));

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

interface GeminiResponseData {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}

export async function callGemini(
  http: HttpClient,
  transcript: string,
  videoUrl: string,
  apiKey: string,
  options: GeminiOptions = {},
): Promise<string> {
  const models = options.models ?? modelsToTry();
  if (models.length === 0) {
    throw new Error("Sin modelos Gemini configurados");
  }
  let lastErr: unknown = null;
  for (const model of models) {
    try {
      return await callGeminiSingleModel(http, model, transcript, videoUrl, apiKey, options);
    } catch (e) {
      options.log?.(
        `Modelo ${model} falló (${errorMessage(e)}), probando siguiente modelo de la lista fallback`,
      );
      lastErr = e;
    }
  }
  const list = `[${models.map((m) => `'${m}'`).join(", ")}]`;
  throw new Error(
    `Todos los modelos Gemini fallaron. Probados: ${list}. Último error: ${errorMessage(lastErr)}`,
  );
}

export interface GenerateTextOptions {
  maxOutputTokens?: number;
  sleep?: (seconds: number) => Promise<void>;
  log?: (message: string) => void;
}

/**
 * Una generación con un prompt ya construido contra un modelo, con los
 * reintentos HTTP de la casa y sin bucle de verificación. La usa la vía
 * jerárquica para los resúmenes de bloque; el resumen final sigue
 * pasando por callGemini y su verificador.
 */
export async function generateText(
  http: HttpClient,
  model: string,
  promptText: string,
  apiKey: string,
  options: GenerateTextOptions = {},
): Promise<string> {
  const sleep = options.sleep ?? realSleep;
  const log = options.log ?? (() => undefined);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const payload = {
    contents: [{ parts: [{ text: promptText }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: options.maxOutputTokens ?? 2048 },
  };
  return requestWithRetries(http, url, payload, apiKey, model, "", sleep, log);
}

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
  const basePrompt = buildPrompt({
    transcript,
    videoUrl,
    outputLanguage: options.outputLanguage ?? "es",
  });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  let reinforce = "";
  let bestResult: string | null = null;
  let bestScore: [number, number] | null = null;

  for (let lengthAttempt = 1; lengthAttempt <= MAX_SUMMARY_ATTEMPTS; lengthAttempt++) {
    const payload = {
      contents: [{ parts: [{ text: basePrompt + reinforce }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
    };
    const result = await requestWithRetries(http, url, payload, apiKey, model, videoUrl, sleep, log);

    const [isValid, errors] = verifySummary(result);
    if (isValid) {
      return cleanResult(result);
    }

    const score = scoreAttempt(result, errors.length);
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
      reinforce += reinforcement(lengthAttempt, errors);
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

function scoreAttempt(result: string, errorCount: number): [number, number] {
  const length = pyLen(cleanResult(result));
  const distance =
    SUMMARY_MIN_CHARS <= length && length <= SUMMARY_MAX_CHARS
      ? 0
      : Math.min(Math.abs(length - SUMMARY_MIN_CHARS), Math.abs(length - SUMMARY_MAX_CHARS));
  return [errorCount, distance];
}

function reinforcement(attempt: number, errors: string[]): string {
  const details = errors.map((e) => `- ${e}`).join("\n");
  return (
    `\n\n⚠️ IMPORTANTE (Reintento ${attempt}/${MAX_SUMMARY_ATTEMPTS}): ` +
    `El resumen anterior falló la verificación por los siguientes motivos:\n` +
    `${details}\n` +
    "Por favor, genera un nuevo resumen corrigiendo todos los errores. " +
    `La longitud final debe quedar entre ${SUMMARY_MIN_CHARS} y ${SUMMARY_MAX_CHARS} caracteres: ` +
    "si te quedaste corto, desarrolla más cada punto con datos de la transcripción; " +
    "si te pasaste, condensa. Incluye todas las secciones " +
    "requeridas (título 📊, puntos principales ###, conclusión ### 🎯, enlace '[Video completo]'), " +
    "cierra todos los bloques de código y no dejes oraciones sin terminar."
  );
}

async function requestWithRetries(
  http: HttpClient,
  url: string,
  payload: unknown,
  apiKey: string,
  model: string,
  videoUrl: string,
  sleep: (seconds: number) => Promise<void>,
  log: (message: string) => void,
): Promise<string> {
  for (let httpAttempt = 1; httpAttempt <= HTTP_ATTEMPTS; httpAttempt++) {
    try {
      return await requestOnce(http, url, payload, apiKey, model, videoUrl);
    } catch (e) {
      if (e instanceof GeminiModelUnavailable) {
        throw e;
      }
      if (e instanceof NoCandidatesError) {
        if (httpAttempt < HTTP_ATTEMPTS) {
          log(`Gemini sin candidatos (intento ${httpAttempt}/${HTTP_ATTEMPTS}), reintentando...`);
          await sleep(3);
          continue;
        }
        throw new Error("Gemini respuesta sin candidatos");
      }
      if (e instanceof HttpStatusError) {
        if (RETRYABLE_HTTP_CODES.has(e.status) && httpAttempt < HTTP_ATTEMPTS) {
          const wait = 10 * 2 ** (httpAttempt - 1);
          log(`Gemini HTTP ${e.status} (intento ${httpAttempt}/${HTTP_ATTEMPTS}), reintento en ${wait}s`);
          await sleep(wait);
          continue;
        }
        throw new Error(`Gemini HTTP ${e.status}`);
      }
      if (httpAttempt < HTTP_ATTEMPTS) {
        const wait = 10 * 2 ** (httpAttempt - 1);
        log(
          `Gemini error (intento ${httpAttempt}/${HTTP_ATTEMPTS}), reintento en ${wait}s: ${errorMessage(e).slice(0, 100)}`,
        );
        await sleep(wait);
        continue;
      }
      throw new Error(errorMessage(e));
    }
  }
  throw new Error("Gemini no devolvió respuesta válida tras reintentos HTTP");
}

async function requestOnce(
  http: HttpClient,
  url: string,
  payload: unknown,
  apiKey: string,
  model: string,
  videoUrl: string,
): Promise<string> {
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
    throw new NoCandidatesError();
  }
  const parts = candidates[0]?.content?.parts ?? [];
  const text = parts.length > 0 ? (parts[0]?.text ?? "") : "";
  return text.split("link_placeholder").join(videoUrl);
}

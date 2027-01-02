import type { HttpClient } from "./http";
import { buildPrompt } from "./prompt";
import { cleanResult, verifySummary, SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "./verify";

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

/**
 * Nivel de pensamiento y tope de salida de las llamadas de resumen
 * (decisión de Miguel, 2 ene 2027, a partir del experimento de
 * niveles de pensamiento de ese día): el modelo corre por defecto
 * en MINIMAL y con el tope histórico de 2048 el nivel MEDIUM
 * truncaba siempre — el pensamiento consume ~1.960 tokens y el
 * resumen salía a ~300 caracteres —; con MEDIUM y tope 8192 aprobó
 * 3/3 y 3/3 en los materiales de 3,9K y 8K tokens con las mejores
 * coberturas del experimento, y HIGH salió peor. El tope es único y
 * compartido por la llamada final y la de bloque: en la de bloque
 * la salida visible la sigue tapando el formato de extracción (12
 * puntos × 240 caracteres) y el margen extra es sitio para el
 * pensamiento. La latencia ×5–7 por llamada queda asumida por la
 * misma decisión.
 */
export const THINKING_LEVEL = "medium";
export const GENERATION_MAX_OUTPUT_TOKENS = 8192;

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

const COUNT_TOKENS_TIMEOUT_MS = 15_000;

/**
 * Contador exacto de tokens (decisión de Miguel, 2 ene 2027): las
 * puertas de la orquestación (disparador de la vía jerárquica y
 * techo de la síntesis) cuentan con la API countTokens del modelo
 * por defecto — conteo exacto, gratis y fuera de la cuota de
 * inferencia — y degradan al estimador de blocks.ts si no
 * responde. Contar nunca bloquea: cualquier fallo devuelve null.
 */
export type TokenCounter = (text: string) => Promise<number | null>;

/**
 * Factoría del contador exacto: devuelve el callable listo para
 * las puertas de summarize.ts (espejo de create_token_counter del
 * bot). Sin reintentos: es una medición auxiliar, no una
 * generación; si falla, la orquestación estima.
 */
export function createTokenCounter(http: HttpClient, apiKey: string): TokenCounter {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/` +
    `${DEFAULT_GEMINI_MODEL}:countTokens`;
  return async (text: string): Promise<number | null> => {
    try {
      const resp = await http.postJson(
        url,
        { contents: [{ parts: [{ text }] }] },
        { "x-goog-api-key": apiKey },
        COUNT_TOKENS_TIMEOUT_MS,
      );
      if (resp.status < 200 || resp.status >= 300) {
        return null;
      }
      const data = (await resp.json()) as { totalTokens?: unknown } | null;
      const total = data?.totalTokens;
      if (typeof total !== "number" || !Number.isFinite(total) || total < 0) {
        return null;
      }
      return Math.floor(total);
    } catch {
      return null;
    }
  };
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
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: options.maxOutputTokens ?? GENERATION_MAX_OUTPUT_TOKENS,
      thinkingConfig: { thinkingLevel: THINKING_LEVEL },
    },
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

  for (let lengthAttempt = 1; lengthAttempt <= MAX_SUMMARY_ATTEMPTS; lengthAttempt++) {
    const payload = {
      contents: [{ parts: [{ text: basePrompt + reinforce }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: GENERATION_MAX_OUTPUT_TOKENS,
        thinkingConfig: { thinkingLevel: THINKING_LEVEL },
      },
    };
    const result = await requestWithRetries(http, url, payload, apiKey, model, videoUrl, sleep, log);

    const [isValid, errors] = verifySummary(result);
    if (isValid) {
      return cleanResult(result);
    }

    log(
      `Summary verification failed (attempt ${lengthAttempt}/${MAX_SUMMARY_ATTEMPTS}): [${errors.map((e) => `'${e}'`).join(", ")}]`,
    );
    if (lengthAttempt < MAX_SUMMARY_ATTEMPTS) {
      reinforce += reinforcement(lengthAttempt, errors);
    }
  }

  // La banda es una puerta dura: agotados los intentos con este
  // modelo no se entrega nada fuera de banda — callGemini prueba el
  // siguiente modelo de la lista y, si todos agotan, el error sube.
  throw new VerificationFailedError(
    `Ningún intento entró en banda tras ${MAX_SUMMARY_ATTEMPTS} intentos con ${model}`,
  );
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

// Orquestación de doble vía del resumen (plan 0.4.0 §7).
//
// Punto de entrada: summarizeTranscript. Por debajo de
// HIERARCHICAL_MIN_WORDS palabras delega intacto en callGemini (la
// vía única de siempre); por encima trocea la transcripción con el
// divisor determinista de blocks.ts, resume cada bloque en paralelo
// con el prompt de bloque y alimenta la síntesis final con los
// puntos concatenados a través de callGemini: el prompt v3 resume
// los resúmenes, con su verificador y su banda sin tocar.
//
// Vive aquí y no en gemini.ts porque la vía única queda así intacta
// por construcción (paridad de la P2) y la jerárquica es una
// orquestación sobre primitivas del core (generateText, callGemini),
// no parte del cliente.

import type { HttpClient } from "./http";
import { HIERARCHICAL_MIN_WORDS, countWords, splitIntoBlocks } from "./blocks";
import {
  GeminiModelUnavailable,
  callGemini,
  generateText,
  modelsToTry,
  type GeminiOptions,
} from "./gemini";
import { buildBlockPrompt } from "./prompt";
import { cleanResult } from "./verify";

/** Tope de salida de cada resumen de bloque: puntos clave acotados. */
export const BLOCK_MAX_OUTPUT_TOKENS = 1024;

const GENERATION_RPM = 15;
const DEFAULT_MIN_INTERVAL_MS = 60_000 / GENERATION_RPM;
const DEFAULT_CONCURRENCY = 3;

/**
 * Juez de bloque (pieza siguiente de la 2B): contrasta el resumen de
 * un bloque contra su fuente y devuelve si lo aprueba. Aquí solo
 * está el enganche: sin juez, el paso no existe; con juez, un
 * suspenso regenera ese bloque una sola vez y un segundo suspenso
 * deja pasar el bloque a la síntesis igualmente (el juez asesora,
 * no bloquea; la puerta dura es el verificador determinista).
 */
export type BlockJudge = (
  block: string,
  blockSummary: string,
  blockIndex: number,
) => Promise<boolean>;

export interface SummarizeOptions extends GeminiOptions {
  judgeBlock?: BlockJudge;
  /** Espaciado mínimo entre arranques de generación (ms). */
  minIntervalMs?: number;
  /** Hilos de bloque simultáneos. */
  concurrency?: number;
}

const realSleepMs = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Espacia los arranques de generación al ritmo dado: cada wait()
 * reserva el siguiente hueco y duerme hasta él si aún no llegó.
 * Reloj y sueño inyectables para fijarlo con tests.
 */
export class Pacer {
  private nextStart = 0;

  constructor(
    private readonly minIntervalMs: number,
    private readonly sleepMs: (ms: number) => Promise<void>,
    private readonly now: () => number,
  ) {}

  async wait(): Promise<void> {
    const t = this.now();
    const start = Math.max(t, this.nextStart);
    this.nextStart = start + this.minIntervalMs;
    if (start > t) {
      await this.sleepMs(start - t);
    }
  }
}

function countingClient(http: HttpClient, counter: { calls: number }): HttpClient {
  return {
    postJson: async (url, body, headers, timeoutMs) => {
      counter.calls++;
      return http.postJson(url, body, headers, timeoutMs);
    },
    getJson: (url, params, headers, timeoutMs) => http.getJson(url, params, headers, timeoutMs),
  };
}

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function summarizeTranscript(
  http: HttpClient,
  transcript: string,
  videoUrl: string,
  apiKey: string,
  options: SummarizeOptions = {},
): Promise<string> {
  if (countWords(transcript) < HIERARCHICAL_MIN_WORDS) {
    return callGemini(http, transcript, videoUrl, apiKey, options);
  }
  return summarizeHierarchical(http, transcript, videoUrl, apiKey, options);
}

async function summarizeHierarchical(
  http: HttpClient,
  transcript: string,
  videoUrl: string,
  apiKey: string,
  options: SummarizeOptions,
): Promise<string> {
  const log = options.log ?? (() => undefined);
  const blocks = splitIntoBlocks(transcript);
  const models = options.models ?? modelsToTry();
  if (models.length === 0) {
    throw new Error("Sin modelos Gemini configurados");
  }
  const counter = { calls: 0 };
  const counted = countingClient(http, counter);
  const sleepMs =
    options.sleep !== undefined
      ? (ms: number): Promise<void> => (options.sleep as (s: number) => Promise<void>)(ms / 1000)
      : realSleepMs;
  const pacer = new Pacer(options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS, sleepMs, Date.now);

  let blockGenerations = 0;
  let judgeRetries = 0;

  const generateBlock = async (blockIndex: number): Promise<string> => {
    await pacer.wait();
    blockGenerations++;
    const promptText = buildBlockPrompt({
      block: blocks[blockIndex] as string,
      blockIndex: blockIndex + 1,
      blockCount: blocks.length,
    });
    let lastErr: unknown = null;
    for (const model of models) {
      try {
        const raw = await generateText(counted, model, promptText, apiKey, {
          maxOutputTokens: BLOCK_MAX_OUTPUT_TOKENS,
          ...(options.sleep !== undefined ? { sleep: options.sleep } : {}),
          log,
        });
        return cleanResult(raw);
      } catch (e) {
        if (e instanceof GeminiModelUnavailable) {
          log(`Modelo ${model} no disponible para el bloque ${blockIndex + 1}, probando siguiente`);
        } else {
          log(
            `Bloque ${blockIndex + 1} falló con ${model} (${errorMessage(e)}), probando siguiente modelo`,
          );
        }
        lastErr = e;
      }
    }
    throw new Error(
      `Todos los modelos Gemini fallaron en el bloque ${blockIndex + 1}. Último error: ${errorMessage(lastErr)}`,
    );
  };

  const summarizeBlock = async (blockIndex: number): Promise<string> => {
    const block = blocks[blockIndex] as string;
    let summary = await generateBlock(blockIndex);
    if (options.judgeBlock !== undefined) {
      const judge = options.judgeBlock;
      if (!(await judge(block, summary, blockIndex))) {
        judgeRetries++;
        log(`Juez: bloque ${blockIndex + 1} suspenso, se regenera (único reintento)`);
        summary = await generateBlock(blockIndex);
        if (!(await judge(block, summary, blockIndex))) {
          log(`Juez: bloque ${blockIndex + 1} suspenso de nuevo; sigue a la síntesis igualmente`);
        }
      }
    }
    return summary;
  };

  const summaries: string[] = new Array<string>(blocks.length);
  let nextIndex = 0;
  const lanes = Array.from(
    { length: Math.min(options.concurrency ?? DEFAULT_CONCURRENCY, blocks.length) },
    async () => {
      while (nextIndex < blocks.length) {
        const i = nextIndex++;
        summaries[i] = await summarizeBlock(i);
      }
    },
  );
  await Promise.all(lanes);

  const callsBeforeSynthesis = counter.calls;
  const result = await callGemini(counted, summaries.join("\n\n"), videoUrl, apiKey, options);
  log(
    `hierarchical_summary blocks=${blocks.length} block_generations=${blockGenerations} ` +
      `judge_retries=${judgeRetries} synthesis_calls=${counter.calls - callsBeforeSynthesis} ` +
      `total_generation_calls=${counter.calls}`,
  );
  return result;
}

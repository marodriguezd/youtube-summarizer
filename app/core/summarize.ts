// Orquestación de doble vía del resumen (plan 0.4.0 §7).
//
// Punto de entrada: summarizeTranscript. La puerta es el conteo de
// tokens (decisión de Miguel, 2 ene 2027): por debajo de
// SINGLE_PASS_MAX_TOKENS delega intacto en callGemini (la vía
// única de siempre); por encima trocea la transcripción con el
// divisor determinista de blocks.ts, resume cada bloque en paralelo
// con el prompt de bloque y alimenta la síntesis con los puntos
// concatenados a través de callGemini: el prompt v3 resume los
// resúmenes, con su verificador y su banda sin tocar. Si los
// puntos concatenados superan el mismo techo, la síntesis sube por
// niveles: se agrupan (groupSummaries), se sintetiza cada grupo y
// se repite hasta que la entrada quepa — los niveles intermedios
// no se juzgan, son fontanería. Con juez
// de salida (opcional), el resumen final de ambas vías se contrasta
// contra su fuente y un suspenso lo regenera una sola vez,
// entregando el mejor de los dos. Y con juez de formato (opcional),
// la salida ya formateada se contrasta contra su fuente en una
// etapa final: un suspenso regenera el resumen — el formato es
// determinista y no se regenera — y se entrega el mejor.
//
// Vive aquí y no en gemini.ts porque la vía única queda así intacta
// por construcción (paridad de la P2) y la jerárquica es una
// orquestación sobre primitivas del core (generateText, callGemini),
// no parte del cliente.

import type { HttpClient } from "./http";
import {
  SINGLE_PASS_MAX_TOKENS,
  estimateTokens,
  groupSummaries,
  splitIntoBlocks,
} from "./blocks";
import {
  GENERATION_MAX_OUTPUT_TOKENS,
  GeminiModelUnavailable,
  callGemini,
  generateText,
  modelsToTry,
  type GeminiOptions,
  type TokenCounter,
} from "./gemini";
import { buildBlockPrompt } from "./prompt";
import { cleanResult } from "./verify";
import { toWhatsAppFormat } from "./whatsapp";

/**
 * Tope de salida de cada resumen de bloque: es el tope de generación
 * compartido (GENERATION_MAX_OUTPUT_TOKENS, 8192); la salida visible
 * la sigue acotando el formato de extracción (12 puntos × 240
 * caracteres) y el margen extra es sitio para el pensamiento MEDIUM.
 */
export const BLOCK_MAX_OUTPUT_TOKENS = GENERATION_MAX_OUTPUT_TOKENS;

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

/**
 * Juez de salida (2B.3, jerarquía completa del juez): contrasta el
 * resumen final contra su fuente — la transcripción completa en la
 * vía corta, la fuente real de la síntesis final en la jerárquica —
 * y devuelve el veredicto con las dos puntuaciones, o null si la
 * API falló (error ≠ suspenso: el resumen procede sin juzgar y el
 * error se cuenta). Un suspenso regenera el resumen una sola vez y
 * se entrega el mejor de los dos según verdictBeats.
 */
export interface OutputVerdict {
  approved: boolean;
  faithfulness: number;
  coverage: number;
}

export type OutputJudge = (
  source: string,
  summary: string,
) => Promise<OutputVerdict | null>;

/**
 * Juez de formato (opción A sobre la salida formateada): contrasta
 * la salida ya formateada (toWhatsAppFormat) contra su fuente —
 * la fuente real de la síntesis final en la vía jerárquica, el
 * resumen canónico pre-formato de cada candidato en la corta — y
 * devuelve el veredicto con las dos puntuaciones, o null si la API
 * falló. Un suspenso regenera el RESUMEN una sola vez por
 * callGemini y se entrega el resumen cuya salida formateada gane
 * según verdictBeats; el formato en sí es determinista y no se
 * regenera. Todo resumen que llega a esta etapa ya está en banda:
 * callGemini solo devuelve resúmenes verificados o lanza.
 */
export type FormatJudge = (
  source: string,
  formattedOutput: string,
) => Promise<OutputVerdict | null>;

export interface SummarizeOptions extends GeminiOptions {
  judgeBlock?: BlockJudge;
  judgeOutput?: OutputJudge;
  judgeFormat?: FormatJudge;
  /**
   * Contador exacto de tokens para las dos puertas (disparador y
   * techo de la síntesis). Sin él, o si devuelve null, las puertas
   * degradan al estimador calibrado de blocks.ts: contar nunca
   * bloquea.
   */
  countTokens?: TokenCounter;
  /** Espaciado mínimo entre arranques de generación (ms). */
  minIntervalMs?: number;
  /** Hilos de bloque simultáneos. */
  concurrency?: number;
}

const realSleepMs = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Tope de niveles de agrupación de la síntesis (decisión de
 * Miguel, 2 ene 2027): si los resúmenes de un nivel siguen
 * superando el techo U1 tras agruparlos y sintetizarlos este
 * número de veces, se sintetiza con lo que haya.
 */
const MAX_SYNTHESIS_LEVELS = 4;

/**
 * Tokens de un texto para una puerta de la orquestación: el
 * conteo exacto (countTokens) si hay contador y responde; si no,
 * el estimador calibrado de blocks.ts. Contar nunca bloquea: un
 * contador que lanza degrada a estimación y queda en el log.
 */
async function countOrEstimate(
  counter: TokenCounter | undefined,
  text: string,
  log: (message: string) => void,
): Promise<number> {
  if (counter !== undefined) {
    let counted: number | null = null;
    try {
      counted = await counter(text);
    } catch (e) {
      log(`Contador de tokens: error (${errorMessage(e)}); se estima`);
    }
    if (counted !== null) {
      return counted;
    }
  }
  return estimateTokens(text);
}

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

/**
 * Orden total determinista entre dos veredictos juzgados: un
 * aprobado siempre gana a un suspenso; a igualdad de aprobación,
 * manda la fidelidad y desempata la cobertura. El empate total no
 * gana: se queda el primer resumen generado.
 */
export function verdictBeats(candidate: OutputVerdict, current: OutputVerdict): boolean {
  if (candidate.approved !== current.approved) return candidate.approved;
  if (candidate.faithfulness !== current.faithfulness) {
    return candidate.faithfulness > current.faithfulness;
  }
  return candidate.coverage > current.coverage;
}

interface JudgeStats {
  judgments: number;
  retries: number;
  errors: number;
}

/**
 * Aplica el juez de salida a un resumen ya en banda: aprobado, se
 * entrega; sin juicio (error de API), se entrega igualmente y se
 * cuenta; suspenso, se regenera una sola vez por el mismo camino
 * verificado (callGemini) y se entrega el mejor de los dos — si el
 * reintento no puede juzgarse, el mejor disponible es el original
 * juzgado y se anota.
 */
async function judgeFinalSummary(
  judge: OutputJudge,
  source: string,
  summary: string,
  regenerate: () => Promise<string>,
  log: (message: string) => void,
  stats: JudgeStats,
): Promise<string> {
  stats.judgments++;
  const first = await judge(source, summary);
  if (first === null) {
    stats.errors++;
    log("Juez de salida: sin juicio (error de API); se entrega el resumen sin juzgar");
    return summary;
  }
  if (first.approved) return summary;
  log(
    `Juez de salida: resumen suspenso (fidelidad ${first.faithfulness}, ` +
      `cobertura ${first.coverage}); se regenera (único reintento)`,
  );
  stats.retries++;
  const regenerated = await regenerate();
  stats.judgments++;
  const second = await judge(source, regenerated);
  if (second === null) {
    stats.errors++;
    log(
      "Juez de salida: el reintento no pudo juzgarse (error de API); " +
        "se entrega el original, el mejor juzgado disponible",
    );
    return summary;
  }
  if (verdictBeats(second, first)) {
    log(
      `Juez de salida: se entrega el reintento ` +
        `(fidelidad ${second.faithfulness}, cobertura ${second.coverage})`,
    );
    return regenerated;
  }
  log(
    `Juez de salida: se entrega el original ` +
      `(fidelidad ${first.faithfulness}, cobertura ${first.coverage})`,
  );
  return summary;
}

/**
 * Etapa final de formato (opción A): aplica el juez de formato a
 * la salida formateada de un resumen ya en banda, con la misma
 * degradación que el juez de salida — aprobado, se entrega; sin
 * juicio (error de API), se entrega igualmente y se cuenta;
 * suspenso, se regenera el RESUMEN una sola vez por el camino
 * verificado (callGemini) y se entrega el resumen cuya salida
 * formateada gane según verdictBeats; si el reintento no puede
 * juzgarse, el mejor disponible es el original juzgado y se anota.
 * La fuente se calcula por candidato (sourceOf): en la vía
 * jerárquica es externa y fija (los resúmenes de bloque); en la
 * corta, el propio resumen canónico pre-formato de cada candidato.
 */
async function judgeFormattedOutput(
  judge: FormatJudge,
  sourceOf: (summary: string) => string,
  summary: string,
  regenerate: () => Promise<string>,
  log: (message: string) => void,
  stats: JudgeStats,
): Promise<string> {
  stats.judgments++;
  const first = await judge(sourceOf(summary), toWhatsAppFormat(summary));
  if (first === null) {
    stats.errors++;
    log("Juez de formato: sin juicio (error de API); se entrega el resumen sin juzgar");
    return summary;
  }
  if (first.approved) return summary;
  log(
    `Juez de formato: salida suspensa (fidelidad ${first.faithfulness}, ` +
      `cobertura ${first.coverage}); se regenera el resumen (único reintento)`,
  );
  stats.retries++;
  const regenerated = await regenerate();
  stats.judgments++;
  const second = await judge(sourceOf(regenerated), toWhatsAppFormat(regenerated));
  if (second === null) {
    stats.errors++;
    log(
      "Juez de formato: el reintento no pudo juzgarse (error de API); " +
        "se entrega el original, el mejor juzgado disponible",
    );
    return summary;
  }
  if (verdictBeats(second, first)) {
    log(
      `Juez de formato: se entrega el reintento ` +
        `(fidelidad ${second.faithfulness}, cobertura ${second.coverage})`,
    );
    return regenerated;
  }
  log(
    `Juez de formato: se entrega el original ` +
      `(fidelidad ${first.faithfulness}, cobertura ${first.coverage})`,
  );
  return summary;
}

export async function summarizeTranscript(
  http: HttpClient,
  transcript: string,
  videoUrl: string,
  apiKey: string,
  options: SummarizeOptions = {},
): Promise<string> {
  const log = options.log ?? (() => undefined);
  const tokens = await countOrEstimate(options.countTokens, transcript, log);
  if (tokens <= SINGLE_PASS_MAX_TOKENS) {
    if (options.judgeOutput === undefined && options.judgeFormat === undefined) {
      return callGemini(http, transcript, videoUrl, apiKey, options);
    }
    return summarizeSingle(http, transcript, videoUrl, apiKey, options);
  }
  return summarizeHierarchical(http, transcript, videoUrl, apiKey, options);
}

async function summarizeSingle(
  http: HttpClient,
  transcript: string,
  videoUrl: string,
  apiKey: string,
  options: SummarizeOptions,
): Promise<string> {
  const log = options.log ?? (() => undefined);
  const counter = { calls: 0 };
  const counted = countingClient(http, counter);
  const generate = (): Promise<string> =>
    callGemini(counted, transcript, videoUrl, apiKey, options);
  let result = await generate();
  let judgeLog = "";
  if (options.judgeOutput !== undefined) {
    const stats: JudgeStats = { judgments: 0, retries: 0, errors: 0 };
    result = await judgeFinalSummary(options.judgeOutput, transcript, result, generate, log, stats);
    judgeLog =
      ` output_judgments=${stats.judgments} output_judge_retries=${stats.retries}` +
      ` output_judge_errors=${stats.errors}`;
  }
  if (options.judgeFormat !== undefined) {
    const stats: JudgeStats = { judgments: 0, retries: 0, errors: 0 };
    result = await judgeFormattedOutput(
      options.judgeFormat,
      (summary) => summary,
      result,
      generate,
      log,
      stats,
    );
    judgeLog +=
      ` format_judgments=${stats.judgments} format_judge_retries=${stats.retries}` +
      ` format_judge_errors=${stats.errors}`;
  }
  log(`single_summary${judgeLog} total_generation_calls=${counter.calls}`);
  return result;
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
  // Toda generación de síntesis (niveles intermedios, final y
  // regeneraciones de los jueces) pasa por el mismo Pacer de 15
  // RPM que los bloques: un solo presupuesto de generación por
  // vídeo.
  const synthesizeFrom = async (source: string): Promise<string> => {
    await pacer.wait();
    return callGemini(counted, source, videoUrl, apiKey, options);
  };

  // Recursión de la síntesis con techo U1 (decisión de Miguel,
  // 2 ene 2027): mientras el texto concatenado del nivel supere
  // SINGLE_PASS_MAX_TOKENS, se agrupa en grupos bajo el techo y se
  // sintetiza cada grupo; los resultados forman el nivel siguiente.
  // Los niveles intermedios no se juzgan: son fontanería. Si el
  // agrupamiento no puede reducir (un solo grupo) o se agotan los
  // niveles de seguridad, se sintetiza con lo que haya.
  let levelSummaries = summaries;
  let joinedSummaries = levelSummaries.join("\n\n");
  let levels = 0;
  while (
    levels < MAX_SYNTHESIS_LEVELS &&
    (await countOrEstimate(options.countTokens, joinedSummaries, log)) >
      SINGLE_PASS_MAX_TOKENS
  ) {
    const groups = groupSummaries(levelSummaries);
    if (groups.length <= 1) {
      break;
    }
    const nextLevel: string[] = [];
    for (const group of groups) {
      nextLevel.push(await synthesizeFrom(group.join("\n\n")));
    }
    levelSummaries = nextLevel;
    levels++;
    joinedSummaries = levelSummaries.join("\n\n");
  }

  const generateFinal = async (): Promise<string> => synthesizeFrom(joinedSummaries);
  let result = await generateFinal();
  let outputLog = "";
  if (options.judgeOutput !== undefined) {
    const stats: JudgeStats = { judgments: 0, retries: 0, errors: 0 };
    result = await judgeFinalSummary(
      options.judgeOutput,
      joinedSummaries,
      result,
      generateFinal,
      log,
      stats,
    );
    outputLog =
      ` output_judgments=${stats.judgments} output_judge_retries=${stats.retries}` +
      ` output_judge_errors=${stats.errors}`;
  }
  if (options.judgeFormat !== undefined) {
    const stats: JudgeStats = { judgments: 0, retries: 0, errors: 0 };
    result = await judgeFormattedOutput(
      options.judgeFormat,
      () => joinedSummaries,
      result,
      generateFinal,
      log,
      stats,
    );
    outputLog +=
      ` format_judgments=${stats.judgments} format_judge_retries=${stats.retries}` +
      ` format_judge_errors=${stats.errors}`;
  }
  log(
    `hierarchical_summary blocks=${blocks.length} block_generations=${blockGenerations} ` +
      `judge_retries=${judgeRetries} synthesis_calls=${counter.calls - callsBeforeSynthesis}` +
      `${outputLog} levels=${levels} total_generation_calls=${counter.calls}`,
  );
  return result;
}

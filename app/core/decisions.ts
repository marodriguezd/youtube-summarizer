// Juez Decisions de la 0.4.0 (plan §7, piezas 2B.2 y 2B.3).
//
// Cliente compartido de la Gemini Decisions API (POST
// /v1beta/decisions, misma API key que Gemini) para los tres jueces:
// el de bloque (BlockJudge de summarize.ts), el de salida
// (OutputJudge: el resumen final contra su fuente) y el de formato
// (FormatJudge: la salida ya formateada contra su fuente). Una llamada por
// juicio con la fuente y el resumen candidato como entrada
// compartida etiquetada y dos preguntas tipadas — fidelidad (noul)
// y cobertura (score) — cuyos números se umbralean en código. La
// API no genera texto: devuelve probabilidades calibradas, sin
// motivos.
//
// El juez asesora, nunca bloquea: cualquier error de la API (red,
// HTTP, respuesta malformada) deja pasar lo juzgado y queda contado
// en el log; solo un veredicto numérico por debajo de los umbrales
// suspende. El 429 no es una excepción: se reintenta con backoff
// derivado del pacing por TPM (máx. MAX_RATE_LIMIT_RETRIES) y, si
// persiste, se degrada a «sin juicio» como cualquier otro error —
// nunca a tormenta de llamadas ni a bloqueo.

import type { HttpClient } from "./http";
import type { BlockJudge, FormatJudge, OutputJudge, OutputVerdict } from "./summarize";

export const DECISIONS_URL = "https://generativelanguage.googleapis.com/v1beta/decisions";
export const DECISIONS_MODEL = "gemini-decision-2";

const REQUEST_TIMEOUT_MS = 45_000;

/** P(sí) mínima de fidelidad: el resumen solo afirma lo que la fuente sostiene. */
export const FAITHFULNESS_MIN = 0.7;
/** Media mínima de cobertura sobre la rúbrica de 0 a 3 (punto medio entre «faltan varios puntos importantes» y «cubre la mayoría»). */
export const COVERAGE_MIN_SCORE = 1.5;

const coverageLevels = (noun: string): string[] => [
  `Omits most key points of the ${noun}; only a minor part is covered.`,
  "Covers some key points, but several important ones are missing.",
  "Covers most key points; only minor details are missing.",
  `Covers all key points of the ${noun}.`,
];

export const COVERAGE_LEVELS: readonly string[] = coverageLevels("source block");
export const OUTPUT_COVERAGE_LEVELS: readonly string[] = coverageLevels("source");

/** Reintentos ante 429 antes de degradar el juicio a «sin juicio». */
export const MAX_RATE_LIMIT_RETRIES = 2;

// En Free el cuello del juez es TPM (50.000/min), no RPM: el pacing
// presupuesta 40.000 TPM (margen del 20 %) y cada llamada consume
// una rodaja de tiempo proporcional a sus tokens estimados.
// Caracteres por token del estimador: 3,6, la calibración medida
// con countTokens el 2 ene 2027 (la misma de blocks.ts; el 4
// anterior infraestimaba los tokens ~10 %).
const TPM_BUDGET = 40_000;
const CHARS_PER_TOKEN = 3.6;

const realSleepMs = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Como el Pacer de summarize.ts, pero la rodaja entre arranques la
 * fija el coste estimado de cada llamada: dos llamadas no pueden
 * arrancar más cerca de lo que la primera necesita para que la suma
 * en cualquier ventana de un minuto no supere el presupuesto TPM.
 * Reloj y sueño inyectables para fijarlo con tests.
 */
export class TokenPacer {
  private nextStart = 0;

  constructor(
    private readonly sleepMs: (ms: number) => Promise<void>,
    private readonly now: () => number,
  ) {}

  async wait(estimatedTokens: number): Promise<void> {
    const intervalMs = (estimatedTokens / TPM_BUDGET) * 60_000;
    const t = this.now();
    const start = Math.max(t, this.nextStart);
    this.nextStart = start + intervalMs;
    if (start > t) {
      await this.sleepMs(start - t);
    }
  }
}

export interface DecisionsJudgeOptions {
  log?: (message: string) => void;
  sleepMs?: (ms: number) => Promise<void>;
  now?: () => number;
  /**
   * TokenPacer compartido: quien compone varios jueces (la app)
   * inyecta el mismo para que TODOS los juicios cuenten contra un
   * único presupuesto TPM por vídeo; sin él, cada factoría crea el
   * suyo con sleepMs/now.
   */
  pacer?: TokenPacer;
}

interface DecisionsAnswers {
  answers?: Record<string, { type?: string; noul?: unknown; score?: unknown }>;
}

interface JudgeScores {
  faithfulness: number;
  coverage: number;
}

interface JudgeTexts {
  heading: string;
  noun: string;
  levels: readonly string[];
}

const BLOCK_TEXTS: JudgeTexts = {
  heading: "SOURCE BLOCK",
  noun: "source block",
  levels: COVERAGE_LEVELS,
};
const OUTPUT_TEXTS: JudgeTexts = {
  heading: "SOURCE",
  noun: "source",
  levels: OUTPUT_COVERAGE_LEVELS,
};

function buildJudgeBody(texts: JudgeTexts, source: string, candidate: string): unknown {
  return {
    model: DECISIONS_MODEL,
    input: [
      { type: "text", text: `${texts.heading}:\n${source}\n` },
      { type: "text", text: `CANDIDATE SUMMARY:\n${candidate}` },
    ],
    questions: {
      faithfulness: {
        type: "noul",
        instructions: `Is every claim in the CANDIDATE SUMMARY supported by the ${texts.heading}?`,
        criteria: {
          true_description:
            `Every fact, figure, name, and claim in the candidate summary appears in or ` +
            `follows directly from the ${texts.noun}.`,
          false_description:
            `The candidate summary states facts, figures, names, or claims that the ` +
            `${texts.noun} does not support.`,
        },
      },
      coverage: {
        type: "score",
        instructions:
          `How completely does the CANDIDATE SUMMARY cover the key points of the ${texts.heading}?`,
        criteria: [...texts.levels],
      },
    },
  };
}

const isApproved = (scores: JudgeScores): boolean =>
  scores.faithfulness >= FAITHFULNESS_MIN && scores.coverage >= COVERAGE_MIN_SCORE;

/**
 * Núcleo compartido de los dos jueces: pacing por TPM, llamada a
 * Decisions con backoff ante 429 y parseo de las dos respuestas
 * tipadas. Lanza ante cualquier error (incluido el 429 persistente);
 * cada factoría decide cómo degradar.
 */
function createScorer(http: HttpClient, apiKey: string, options: DecisionsJudgeOptions) {
  const log = options.log ?? (() => undefined);
  const sleepMs = options.sleepMs ?? realSleepMs;
  const pacer = options.pacer ?? new TokenPacer(sleepMs, options.now ?? Date.now);

  return async (texts: JudgeTexts, source: string, candidate: string): Promise<JudgeScores> => {
    const body = buildJudgeBody(texts, source, candidate);
    const estimatedTokens = Math.ceil(JSON.stringify(body).length / CHARS_PER_TOKEN);
    const sliceMs = (estimatedTokens / TPM_BUDGET) * 60_000;
    for (let attempt = 0; ; attempt++) {
      await pacer.wait(estimatedTokens);
      const resp = await http.postJson(
        DECISIONS_URL,
        body,
        { "x-goog-api-key": apiKey },
        REQUEST_TIMEOUT_MS,
      );
      if (resp.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
        const backoffMs = sliceMs * (attempt + 1);
        log(
          `Juez Decisions: 429 (cuota), reintento ${attempt + 1}/${MAX_RATE_LIMIT_RETRIES} ` +
            `tras ${Math.round(backoffMs)} ms de backoff`,
        );
        await sleepMs(backoffMs);
        continue;
      }
      if (resp.status < 200 || resp.status >= 300) {
        throw new Error(`Decisions HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as DecisionsAnswers | null;
      const faithfulness = data?.answers?.faithfulness;
      const coverage = data?.answers?.coverage;
      if (
        faithfulness?.type !== "noul" ||
        typeof faithfulness.noul !== "number" ||
        coverage?.type !== "score" ||
        typeof coverage.score !== "number"
      ) {
        throw new Error("Decisions respuesta malformada");
      }
      return { faithfulness: faithfulness.noul, coverage: coverage.score };
    }
  };
}

/**
 * Factoría del juez de bloque: dados el HttpClient y la API key,
 * devuelve el BlockJudge listo para SummarizeOptions.judgeBlock.
 */
export function createBlockJudge(
  http: HttpClient,
  apiKey: string,
  options: DecisionsJudgeOptions = {},
): BlockJudge {
  const log = options.log ?? (() => undefined);
  const score = createScorer(http, apiKey, options);
  let errors = 0;

  return async (block, blockSummary, blockIndex) => {
    try {
      const scores = await score(BLOCK_TEXTS, block, blockSummary);
      const approved = isApproved(scores);
      if (!approved) {
        log(
          `Juez Decisions: bloque ${blockIndex + 1} suspenso ` +
            `(fidelidad ${scores.faithfulness}, cobertura ${scores.coverage})`,
        );
      }
      return approved;
    } catch (e) {
      errors++;
      log(
        `Juez Decisions: error ${errors} en el bloque ${blockIndex + 1} ` +
          `(${errorMessage(e)}); el bloque sigue igualmente`,
      );
      return true;
    }
  };
}

/**
 * Factoría del juez de salida: devuelve el OutputJudge listo para
 * SummarizeOptions.judgeOutput. A diferencia del de bloque, expone
 * las puntuaciones (summarize.ts elige el mejor de dos) y devuelve
 * null ante error: el resumen procede sin juzgar.
 */
export function createOutputJudge(
  http: HttpClient,
  apiKey: string,
  options: DecisionsJudgeOptions = {},
): OutputJudge {
  const log = options.log ?? (() => undefined);
  const score = createScorer(http, apiKey, options);
  let errors = 0;

  return async (source, summary) => {
    try {
      const scores = await score(OUTPUT_TEXTS, source, summary);
      const verdict: OutputVerdict = {
        approved: isApproved(scores),
        faithfulness: scores.faithfulness,
        coverage: scores.coverage,
      };
      if (!verdict.approved) {
        log(
          `Juez Decisions: resumen de salida suspenso ` +
            `(fidelidad ${verdict.faithfulness}, cobertura ${verdict.coverage})`,
        );
      }
      return verdict;
    } catch (e) {
      errors++;
      log(
        `Juez Decisions: error ${errors} en el resumen de salida ` +
          `(${errorMessage(e)}); el resumen sigue sin juzgar`,
      );
      return null;
    }
  };
}

/**
 * Factoría del juez de formato: devuelve el FormatJudge listo para
 * SummarizeOptions.judgeFormat. Mismo núcleo, mismos umbrales y
 * mismos textos que el de salida — la candidata es la salida ya
 * formateada y la fuente, la que fijó cada vía — y, como él,
 * devuelve null ante error: la salida procede sin juzgar.
 */
export function createFormatJudge(
  http: HttpClient,
  apiKey: string,
  options: DecisionsJudgeOptions = {},
): FormatJudge {
  const log = options.log ?? (() => undefined);
  const score = createScorer(http, apiKey, options);
  let errors = 0;

  return async (source, formattedOutput) => {
    try {
      const scores = await score(OUTPUT_TEXTS, source, formattedOutput);
      const verdict: OutputVerdict = {
        approved: isApproved(scores),
        faithfulness: scores.faithfulness,
        coverage: scores.coverage,
      };
      if (!verdict.approved) {
        log(
          `Juez Decisions: salida formateada suspensa ` +
            `(fidelidad ${verdict.faithfulness}, cobertura ${verdict.coverage})`,
        );
      }
      return verdict;
    } catch (e) {
      errors++;
      log(
        `Juez Decisions: error ${errors} en la salida formateada ` +
          `(${errorMessage(e)}); la salida sigue sin juzgar`,
      );
      return null;
    }
  };
}

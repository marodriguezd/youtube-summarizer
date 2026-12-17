// Juez Decisions de la vía jerárquica (plan 0.4.0 §7, pieza 2B.2).
//
// Implementa el enganche BlockJudge de summarize.ts sobre la Gemini
// Decisions API (POST /v1beta/decisions, misma API key que Gemini):
// una llamada por bloque con el bloque fuente y el resumen candidato
// como entrada compartida etiquetada y dos preguntas tipadas —
// fidelidad (noul) y cobertura (score) — cuyos números se umbralean
// en código. La API no genera texto: devuelve probabilidades
// calibradas, sin motivos.
//
// El juez asesora, nunca bloquea: cualquier error de la API (red,
// HTTP, respuesta malformada) deja pasar el bloque y queda contado
// en el log; solo un veredicto numérico por debajo de los umbrales
// suspende (y summarize.ts regenera ese bloque una sola vez).

import type { HttpClient } from "./http";
import type { BlockJudge } from "./summarize";

export const DECISIONS_URL = "https://generativelanguage.googleapis.com/v1beta/decisions";
export const DECISIONS_MODEL = "gemini-decision-2";

const REQUEST_TIMEOUT_MS = 45_000;

/** P(sí) mínima de fidelidad: el resumen solo afirma lo que el bloque sostiene. */
export const FAITHFULNESS_MIN = 0.7;
/** Media mínima de cobertura sobre la rúbrica de 0 a 3 (punto medio entre «faltan varios puntos importantes» y «cubre la mayoría»). */
export const COVERAGE_MIN_SCORE = 1.5;
export const COVERAGE_LEVELS: readonly string[] = [
  "Omits most key points of the source block; only a minor part is covered.",
  "Covers some key points, but several important ones are missing.",
  "Covers most key points; only minor details are missing.",
  "Covers all key points of the source block.",
];

// En Free el cuello del juez es TPM (50.000/min), no RPM: el pacing
// presupuesta 40.000 TPM (margen del 20 %) y cada llamada consume
// una rodaja de tiempo proporcional a sus tokens estimados.
const TPM_BUDGET = 40_000;
const CHARS_PER_TOKEN = 4;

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
}

interface DecisionsAnswers {
  answers?: Record<string, { type?: string; noul?: unknown; score?: unknown }>;
}

function buildJudgeBody(block: string, blockSummary: string): unknown {
  return {
    model: DECISIONS_MODEL,
    input: [
      { type: "text", text: `SOURCE BLOCK:\n${block}\n` },
      { type: "text", text: `CANDIDATE SUMMARY:\n${blockSummary}` },
    ],
    questions: {
      faithfulness: {
        type: "noul",
        instructions:
          "Is every claim in the CANDIDATE SUMMARY supported by the SOURCE BLOCK?",
        criteria: {
          true_description:
            "Every fact, figure, name, and claim in the candidate summary appears in or follows directly from the source block.",
          false_description:
            "The candidate summary states facts, figures, names, or claims that the source block does not support.",
        },
      },
      coverage: {
        type: "score",
        instructions:
          "How completely does the CANDIDATE SUMMARY cover the key points of the SOURCE BLOCK?",
        criteria: [...COVERAGE_LEVELS],
      },
    },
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
  const pacer = new TokenPacer(options.sleepMs ?? realSleepMs, options.now ?? Date.now);
  let errors = 0;

  return async (block, blockSummary, blockIndex) => {
    const body = buildJudgeBody(block, blockSummary);
    try {
      await pacer.wait(Math.ceil(JSON.stringify(body).length / CHARS_PER_TOKEN));
      const resp = await http.postJson(
        DECISIONS_URL,
        body,
        { "x-goog-api-key": apiKey },
        REQUEST_TIMEOUT_MS,
      );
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
      const approved =
        faithfulness.noul >= FAITHFULNESS_MIN && coverage.score >= COVERAGE_MIN_SCORE;
      if (!approved) {
        log(
          `Juez Decisions: bloque ${blockIndex + 1} suspenso ` +
            `(fidelidad ${faithfulness.noul}, cobertura ${coverage.score})`,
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

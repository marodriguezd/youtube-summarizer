import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { HttpClient, HttpResponse } from "../core/http";
import { BLOCK_PROMPT, buildBlockPrompt } from "../core/prompt";
import { DECISIONS_URL, createFormatJudge, createOutputJudge } from "../core/decisions";
import { toWhatsAppFormat } from "../core/whatsapp";
import {
  GENERATION_MAX_OUTPUT_TOKENS,
  THINKING_LEVEL,
  createTokenCounter,
} from "../core/gemini";
import {
  BLOCK_MAX_OUTPUT_TOKENS,
  Pacer,
  summarizeTranscript,
  verdictBeats,
  type BlockJudge,
  type OutputJudge,
  type OutputVerdict,
} from "../core/summarize";
import { cleanResult } from "../core/verify";

interface VerifyCase {
  name: string;
  input: string;
  expected: { cleaned: string };
}

const verifyDoc = JSON.parse(
  readFileSync(new URL("../core/fixtures/verify_fixtures.json", import.meta.url), "utf-8"),
) as { cases: VerifyCase[] };
const validSummary = (verifyDoc.cases.find((c) => c.name === "valid_in_band") as VerifyCase).input;
const validSummaryB = (verifyDoc.cases.find((c) => c.name === "raw_url_ending_padded") as VerifyCase)
  .input;

const VIDEO_URL = "https://youtu.be/test";
const noSleep = async (): Promise<void> => undefined;

function geminiResponse(text: string): HttpResponse {
  return {
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
  };
}

function statusResponse(status: number): HttpResponse {
  return { status, json: async () => ({}) };
}

interface RecordedCall {
  url: string;
  body: unknown;
}

function promptOf(call: RecordedCall): string {
  const body = call.body as { contents: Array<{ parts: Array<{ text: string }> }> };
  return body.contents[0]?.parts[0]?.text ?? "";
}

const isBlockCall = (call: RecordedCall): boolean =>
  promptOf(call).includes("expert_key_point_extractor");

class FakeHttp implements HttpClient {
  calls: RecordedCall[] = [];

  constructor(private readonly handler: (call: RecordedCall) => HttpResponse) {}

  async postJson(url: string, body: unknown): Promise<HttpResponse> {
    const call: RecordedCall = { url, body };
    this.calls.push(call);
    return this.handler(call);
  }

  async getJson(): Promise<HttpResponse> {
    throw new Error("FakeHttp: getJson not expected in summarize tests");
  }
}

/** Responde por contenido: puntos para los bloques, resumen válido para la síntesis. */
function contentHandler(call: RecordedCall): HttpResponse {
  const prompt = promptOf(call);
  if (prompt.includes("expert_key_point_extractor")) {
    const n = /fragment (\d+) of \d+/.exec(prompt)?.[1] ?? "?";
    return geminiResponse(`- Punto clave del fragmento ${n}: dato concreto verificado.`);
  }
  return geminiResponse(validSummary);
}

const SENTENCE = "Uno dos tres cuatro cinco seis siete ocho nueve diez.";
/**
 * 12.000 palabras en un solo párrafo (≈18.300 tokens estimados,
 * sobre el techo U1 de 12.000): bloques de 5.330/5.330/1.340.
 */
const longTranscript = Array.from({ length: 1200 }, () => SENTENCE).join(" ");

describe("buildBlockPrompt", () => {
  it("sustituye fragmento y posición en una sola pasada", () => {
    const out = buildBlockPrompt({
      block: "Texto con {block_count} literal dentro.",
      blockIndex: 2,
      blockCount: 5,
    });
    expect(out).toContain("fragment 2 of 5");
    expect(out).toContain("Texto con {block_count} literal dentro.");
    expect(out.startsWith(BLOCK_PROMPT.slice(0, 60))).toBe(true);
  });

  it("fija el tope de salida de los puntos clave", () => {
    expect(BLOCK_PROMPT).toContain("At most 12 key points");
    expect(BLOCK_PROMPT).toContain("at most 240 characters");
  });
});

describe("summarizeTranscript: vía única bajo el umbral", () => {
  it("una transcripción corta va directa a callGemini, sin bloques ni log jerárquico", async () => {
    const http = new FakeHttp(contentHandler);
    const logs: string[] = [];
    const transcript = "Transcripción corta de prueba con pocas palabras.";
    const result = await summarizeTranscript(http, transcript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(1);
    const prompt = promptOf(http.calls[0] as RecordedCall);
    expect(prompt).toContain("expert_summarizer");
    expect(prompt).toContain(transcript);
    expect(logs.some((l) => l.includes("hierarchical_summary"))).toBe(false);
  });
});

describe("summarizeTranscript: vía jerárquica sobre el umbral", () => {
  it("bloques en paralelo con pacing y síntesis con el prompt v3 sobre los puntos", async () => {
    const http = new FakeHttp(contentHandler);
    const logs: string[] = [];
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
    });
    expect(result).toBe(cleanResult(validSummary));
    const blockCalls = http.calls.filter(isBlockCall);
    const synthesisCalls = http.calls.filter((c) => !isBlockCall(c));
    expect(blockCalls.length).toBe(3);
    expect(synthesisCalls.length).toBe(1);
    for (const call of blockCalls) {
      expect(promptOf(call)).toContain("TRANSCRIPT FRAGMENT:");
      expect(promptOf(call)).toContain("Uno dos tres cuatro");
    }
    const synthesisPrompt = promptOf(synthesisCalls[0] as RecordedCall);
    expect(synthesisPrompt).toContain("expert_summarizer");
    expect(synthesisPrompt).toContain("- Punto clave del fragmento 1: dato concreto verificado.");
    expect(synthesisPrompt).toContain("- Punto clave del fragmento 3: dato concreto verificado.");
    expect(synthesisPrompt).not.toContain("Uno dos tres cuatro");
    expect(logs).toContain(
      "hierarchical_summary blocks=3 block_generations=3 judge_retries=0 " +
        "synthesis_calls=1 levels=0 total_generation_calls=4",
    );
  });

  it("bloques y síntesis comparten el payload: thinking medium y tope 8192", async () => {
    const http = new FakeHttp(contentHandler);
    await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
    });
    expect(BLOCK_MAX_OUTPUT_TOKENS).toBe(GENERATION_MAX_OUTPUT_TOKENS);
    expect(http.calls.length).toBe(4);
    for (const call of http.calls) {
      const body = call.body as { generationConfig: unknown };
      expect(body.generationConfig).toEqual({
        temperature: 0.2,
        maxOutputTokens: BLOCK_MAX_OUTPUT_TOKENS,
        thinkingConfig: { thinkingLevel: THINKING_LEVEL },
      });
    }
  });

  it("un 429 en un bloque se absorbe con el backoff HTTP y la vía termina", async () => {
    let blockAttempts = 0;
    const http = new FakeHttp((call) => {
      if (isBlockCall(call)) {
        blockAttempts++;
        if (blockAttempts === 1) return statusResponse(429);
      }
      return contentHandler(call);
    });
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(blockAttempts).toBe(4);
    expect(http.calls.length).toBe(5);
  });

  it("juez que suspende un bloque una vez: solo ese bloque se regenera", async () => {
    const http = new FakeHttp(contentHandler);
    const logs: string[] = [];
    const judged = new Map<number, number>();
    const judge: BlockJudge = async (_block, _summary, blockIndex) => {
      const n = (judged.get(blockIndex) ?? 0) + 1;
      judged.set(blockIndex, n);
      return !(blockIndex === 0 && n === 1);
    };
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeBlock: judge,
    });
    expect(result).toBe(cleanResult(validSummary));
    const fragment1 = http.calls.filter((c) => promptOf(c).includes("fragment 1 of 3"));
    expect(fragment1.length).toBe(2);
    expect(http.calls.length).toBe(5);
    expect(logs.some((l) => l.includes("judge_retries=1"))).toBe(true);
  });

  it("juez que suspende siempre: el bloque sigue a la síntesis igualmente", async () => {
    const http = new FakeHttp(contentHandler);
    const judge: BlockJudge = async () => false;
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      judgeBlock: judge,
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.filter(isBlockCall).length).toBe(6);
    expect(http.calls.length).toBe(7);
  });
});

const verdict = (approved: boolean, faithfulness: number, coverage: number): OutputVerdict => ({
  approved,
  faithfulness,
  coverage,
});

interface JudgedPair {
  source: string;
  summary: string;
}

/** Juez de salida guionizado: devuelve los veredictos en orden y graba lo juzgado. */
function queueJudge(results: Array<OutputVerdict | null>, seen?: JudgedPair[]): OutputJudge {
  let i = 0;
  return async (source, summary) => {
    seen?.push({ source, summary });
    return results[i++] ?? null;
  };
}

/** Generación que alterna: primer resumen válido A, siguientes B. */
function alternatingHandler(): (call: RecordedCall) => HttpResponse {
  let n = 0;
  return () => geminiResponse(n++ === 0 ? validSummary : validSummaryB);
}

/** Como contentHandler, pero la síntesis alterna A (primera) y B (regeneración). */
function hierarchicalAltHandler(): (call: RecordedCall) => HttpResponse {
  let synth = 0;
  return (call) => {
    const prompt = promptOf(call);
    if (prompt.includes("expert_key_point_extractor")) {
      const n = /fragment (\d+) of \d+/.exec(prompt)?.[1] ?? "?";
      return geminiResponse(`- Punto clave del fragmento ${n}: dato concreto verificado.`);
    }
    return geminiResponse(synth++ === 0 ? validSummary : validSummaryB);
  };
}

const SHORT_TRANSCRIPT = "Transcripción corta de prueba con pocas palabras.";

describe("summarizeTranscript: juez de salida en la vía corta", () => {
  it("aprueba: se entrega el resumen sin regenerar y el juicio es contra la transcripción completa", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const seen: JudgedPair[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeOutput: queueJudge([verdict(true, 0.95, 2.8)], seen),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(1);
    expect(seen.length).toBe(1);
    expect(seen[0]?.source).toBe(SHORT_TRANSCRIPT);
    expect(seen[0]?.summary).toBe(cleanResult(validSummary));
    expect(logs).toContain(
      "single_summary output_judgments=1 output_judge_retries=0 " +
        "output_judge_errors=0 total_generation_calls=1",
    );
  });

  it("suspende y el reintento aprobado gana aunque tenga menos fidelidad (aprobado > suspenso)", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeOutput: queueJudge([verdict(false, 0.95, 1.0), verdict(true, 0.8, 2.0)]),
    });
    expect(result).toBe(cleanResult(validSummaryB));
    expect(http.calls.length).toBe(2);
    expect(logs).toContain(
      "single_summary output_judgments=2 output_judge_retries=1 " +
        "output_judge_errors=0 total_generation_calls=2",
    );
  });

  it("ambos suspenden y gana el reintento por fidelidad", async () => {
    const http = new FakeHttp(alternatingHandler());
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      judgeOutput: queueJudge([verdict(false, 0.5, 1.0), verdict(false, 0.6, 0.5)]),
    });
    expect(result).toBe(cleanResult(validSummaryB));
    expect(http.calls.length).toBe(2);
  });

  it("ambos suspenden y gana el original (el reintento solo mejora en cobertura)", async () => {
    const http = new FakeHttp(alternatingHandler());
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      judgeOutput: queueJudge([verdict(false, 0.9, 1.0), verdict(false, 0.8, 2.9)]),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(2);
  });

  it("error de API al juzgar: el resumen procede sin regenerar y el error se cuenta", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeOutput: queueJudge([null]),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(1);
    expect(logs).toContain(
      "single_summary output_judgments=1 output_judge_retries=0 " +
        "output_judge_errors=1 total_generation_calls=1",
    );
  });

  it("suspenso y el reintento no puede juzgarse (429 persistente): se entrega el original juzgado y se anota", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeOutput: queueJudge([verdict(false, 0.5, 1.0), null]),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(2);
    expect(logs.some((l) => l.includes("el reintento no pudo juzgarse"))).toBe(true);
    expect(logs).toContain(
      "single_summary output_judgments=2 output_judge_retries=1 " +
        "output_judge_errors=1 total_generation_calls=2",
    );
  });
});

describe("summarizeTranscript: juez de salida en la vía jerárquica", () => {
  it("la síntesis se juzga contra los resúmenes de bloque, no contra la transcripción", async () => {
    const http = new FakeHttp(hierarchicalAltHandler());
    const logs: string[] = [];
    const seen: JudgedPair[] = [];
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeOutput: queueJudge([verdict(true, 0.95, 2.8)], seen),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(seen.length).toBe(1);
    expect(seen[0]?.source).toContain("- Punto clave del fragmento 1: dato concreto verificado.");
    expect(seen[0]?.source).toContain("- Punto clave del fragmento 3: dato concreto verificado.");
    expect(seen[0]?.source).not.toContain("Uno dos tres cuatro");
    expect(http.calls.length).toBe(4);
    expect(logs).toContain(
      "hierarchical_summary blocks=3 block_generations=3 judge_retries=0 " +
        "synthesis_calls=1 output_judgments=1 output_judge_retries=0 output_judge_errors=0 " +
        "levels=0 total_generation_calls=4",
    );
  });

  it("suspenso: la síntesis se regenera una vez y gana el reintento aprobado", async () => {
    const http = new FakeHttp(hierarchicalAltHandler());
    const logs: string[] = [];
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeOutput: queueJudge([verdict(false, 0.4, 1.0), verdict(true, 0.9, 2.5)]),
    });
    expect(result).toBe(cleanResult(validSummaryB));
    expect(http.calls.length).toBe(5);
    expect(logs).toContain(
      "hierarchical_summary blocks=3 block_generations=3 judge_retries=0 " +
        "synthesis_calls=2 output_judgments=2 output_judge_retries=1 output_judge_errors=0 " +
        "levels=0 total_generation_calls=5",
    );
  });
});

describe("summarizeTranscript: juez de formato en la vía corta (opción A)", () => {
  it("aprueba: la candidata es la salida formateada y la fuente, el propio resumen canónico", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const seen: JudgedPair[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeFormat: queueJudge([verdict(true, 0.95, 2.8)], seen),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(1);
    expect(seen.length).toBe(1);
    expect(seen[0]?.source).toBe(cleanResult(validSummary));
    expect(seen[0]?.summary).toBe(toWhatsAppFormat(cleanResult(validSummary)));
    expect(seen[0]?.summary).not.toBe(seen[0]?.source);
    expect(logs).toContain(
      "single_summary format_judgments=1 format_judge_retries=0 " +
        "format_judge_errors=0 total_generation_calls=1",
    );
  });

  it("suspende: se regenera el resumen y la regenerada se juzga contra su propio canónico", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const seen: JudgedPair[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeFormat: queueJudge([verdict(false, 0.5, 1.0), verdict(true, 0.9, 2.5)], seen),
    });
    expect(result).toBe(cleanResult(validSummaryB));
    expect(http.calls.length).toBe(2);
    expect(seen.length).toBe(2);
    expect(seen[1]?.source).toBe(cleanResult(validSummaryB));
    expect(seen[1]?.summary).toBe(toWhatsAppFormat(cleanResult(validSummaryB)));
    expect(logs).toContain(
      "single_summary format_judgments=2 format_judge_retries=1 " +
        "format_judge_errors=0 total_generation_calls=2",
    );
  });

  it("ambos suspenden y gana el original (el reintento solo mejora en cobertura)", async () => {
    const http = new FakeHttp(alternatingHandler());
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      judgeFormat: queueJudge([verdict(false, 0.9, 1.0), verdict(false, 0.8, 2.9)]),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(2);
  });

  it("error de API al juzgar: el resumen procede sin regenerar y el error se cuenta", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeFormat: queueJudge([null]),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(1);
    expect(logs).toContain(
      "single_summary format_judgments=1 format_judge_retries=0 " +
        "format_judge_errors=1 total_generation_calls=1",
    );
  });

  it("suspenso y el reintento no puede juzgarse: se entrega el original juzgado y se anota", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeFormat: queueJudge([verdict(false, 0.5, 1.0), null]),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(2);
    expect(logs.some((l) => l.includes("Juez de formato: el reintento no pudo juzgarse"))).toBe(true);
    expect(logs).toContain(
      "single_summary format_judgments=2 format_judge_retries=1 " +
        "format_judge_errors=1 total_generation_calls=2",
    );
  });

  it("tras el juez de salida, el de formato juzga la salida del resumen que ganó", async () => {
    const http = new FakeHttp(alternatingHandler());
    const logs: string[] = [];
    const seen: JudgedPair[] = [];
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeOutput: queueJudge([verdict(true, 0.95, 2.8)]),
      judgeFormat: queueJudge([verdict(true, 0.9, 2.5)], seen),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.length).toBe(1);
    expect(seen.length).toBe(1);
    expect(seen[0]?.source).toBe(cleanResult(validSummary));
    expect(logs).toContain(
      "single_summary output_judgments=1 output_judge_retries=0 output_judge_errors=0 " +
        "format_judgments=1 format_judge_retries=0 format_judge_errors=0 total_generation_calls=1",
    );
  });
});

describe("summarizeTranscript: juez de formato en la vía jerárquica (opción A)", () => {
  it("aprueba: la fuente son los resúmenes de bloque y la candidata, la síntesis formateada", async () => {
    const http = new FakeHttp(hierarchicalAltHandler());
    const logs: string[] = [];
    const seen: JudgedPair[] = [];
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeFormat: queueJudge([verdict(true, 0.95, 2.8)], seen),
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(seen.length).toBe(1);
    expect(seen[0]?.source).toContain("- Punto clave del fragmento 1: dato concreto verificado.");
    expect(seen[0]?.source).toContain("- Punto clave del fragmento 3: dato concreto verificado.");
    expect(seen[0]?.source).not.toContain("Uno dos tres cuatro");
    expect(seen[0]?.summary).toBe(toWhatsAppFormat(cleanResult(validSummary)));
    expect(http.calls.length).toBe(4);
    expect(logs).toContain(
      "hierarchical_summary blocks=3 block_generations=3 judge_retries=0 " +
        "synthesis_calls=1 format_judgments=1 format_judge_retries=0 format_judge_errors=0 " +
        "levels=0 total_generation_calls=4",
    );
  });

  it("suspende: la síntesis se regenera desde los bloques y gana el reintento aprobado", async () => {
    const http = new FakeHttp(hierarchicalAltHandler());
    const logs: string[] = [];
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeFormat: queueJudge([verdict(false, 0.4, 1.0), verdict(true, 0.9, 2.5)]),
    });
    expect(result).toBe(cleanResult(validSummaryB));
    expect(http.calls.length).toBe(5);
    expect(logs).toContain(
      "hierarchical_summary blocks=3 block_generations=3 judge_retries=0 " +
        "synthesis_calls=2 format_judgments=2 format_judge_retries=1 format_judge_errors=0 " +
        "levels=0 total_generation_calls=5",
    );
  });

  it("la síntesis y la regeneración del juez de formato pasan por el Pacer de generación", async () => {
    const http = new FakeHttp(hierarchicalAltHandler());
    const sleeps: number[] = [];
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: async (seconds) => {
        sleeps.push(seconds);
      },
      minIntervalMs: 60_000,
      judgeFormat: queueJudge([verdict(false, 0.4, 1.0), verdict(true, 0.9, 2.5)]),
    });
    expect(result).toBe(cleanResult(validSummaryB));
    // 5 generaciones (3 bloques + síntesis + regeneración): la
    // primera no duerme y las otras cuatro espacian al intervalo.
    // Sin pacing de la síntesis y la regeneración solo dormirían
    // dos (la segunda y la tercera de bloque).
    expect(sleeps.filter((s) => s >= 59).length).toBeGreaterThanOrEqual(4);
  });
});

describe("summarizeTranscript: puerta de tokens (countTokens)", () => {
  it("contador bajo el techo: vía única aunque la transcripción sea larga", async () => {
    const http = new FakeHttp(contentHandler);
    const counted: string[] = [];
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      countTokens: async (text) => {
        counted.push(text);
        return 5000;
      },
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(counted).toEqual([longTranscript]);
    expect(http.calls.length).toBe(1);
    expect(http.calls.filter(isBlockCall).length).toBe(0);
  });

  it("contador sobre el techo: vía jerárquica aunque la transcripción sea corta", async () => {
    const http = new FakeHttp(contentHandler);
    const result = await summarizeTranscript(
      http,
      "Transcripción corta de prueba con pocas palabras.",
      VIDEO_URL,
      "fake_key",
      { sleep: noSleep, countTokens: async () => 99999 },
    );
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.filter(isBlockCall).length).toBe(1);
    expect(http.calls.length).toBe(2);
  });

  it("contador que devuelve null: la puerta degrada al estimador", async () => {
    const http = new FakeHttp(contentHandler);
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      countTokens: async () => null,
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.filter(isBlockCall).length).toBe(3);
  });

  it("contador que lanza: la puerta degrada al estimador", async () => {
    const http = new FakeHttp(contentHandler);
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      countTokens: async () => {
        throw new Error("contador roto");
      },
    });
    expect(result).toBe(cleanResult(validSummary));
    expect(http.calls.filter(isBlockCall).length).toBe(3);
  });
});

describe("createTokenCounter", () => {
  const countHttp = (response: HttpResponse): FakeHttp =>
    new FakeHttp((call) => {
      expect(call.url).toContain(":countTokens");
      expect(call.url).toContain("gemini-3.5-flash-lite");
      return response;
    });

  it("devuelve el totalTokens de la API", async () => {
    const counter = createTokenCounter(
      countHttp({ status: 200, json: async () => ({ totalTokens: 4321 }) }),
      "fake_key",
    );
    await expect(counter("cualquier texto")).resolves.toBe(4321);
  });

  it("HTTP no 2xx: null (la puerta estimará)", async () => {
    const counter = createTokenCounter(countHttp(statusResponse(500)), "fake_key");
    await expect(counter("texto")).resolves.toBeNull();
  });

  it("payload sin totalTokens válido: null", async () => {
    const counter = createTokenCounter(
      countHttp({ status: 200, json: async () => ({ candidates: [] }) }),
      "fake_key",
    );
    await expect(counter("texto")).resolves.toBeNull();
  });

  it("error de red: null", async () => {
    const http: HttpClient = {
      postJson: async () => {
        throw new Error("sin red");
      },
      getJson: async () => {
        throw new Error("sin red");
      },
    };
    const counter = createTokenCounter(http, "fake_key");
    await expect(counter("texto")).resolves.toBeNull();
  });
});

describe("summarizeTranscript: recursión de la síntesis (niveles)", () => {
  /**
   * Bloques con resúmenes enormes (≈15.000 caracteres cada uno):
   * el unido de los tres estima ~12.500 tokens, sobre el techo U1,
   * así que la síntesis agrupa [1,2] y [3], los sintetiza y cierra
   * con la síntesis final sobre los intermedios.
   */
  function bigBlocksHandler(call: RecordedCall): HttpResponse {
    const prompt = promptOf(call);
    if (prompt.includes("expert_key_point_extractor")) {
      const n = /fragment (\d+) of \d+/.exec(prompt)?.[1] ?? "?";
      return geminiResponse(`- Punto clave del fragmento ${n}: ` + "dato ".repeat(3000));
    }
    return geminiResponse(validSummary);
  }

  it("dos niveles: agrupa, sintetiza intermedios y la final va sobre ellos", async () => {
    const http = new FakeHttp(bigBlocksHandler);
    const logs: string[] = [];
    const seen: JudgedPair[] = [];
    const result = await summarizeTranscript(http, longTranscript, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      log: (m) => logs.push(m),
      judgeOutput: queueJudge([verdict(true, 0.95, 2.8)], seen),
    });
    expect(result).toBe(cleanResult(validSummary));
    const blockCalls = http.calls.filter(isBlockCall);
    const synthesisCalls = http.calls.filter((c) => !isBlockCall(c));
    expect(blockCalls.length).toBe(3);
    // Dos síntesis intermedias (grupos [1,2] y [3]) + la final.
    expect(synthesisCalls.length).toBe(3);
    expect(promptOf(synthesisCalls[0] as RecordedCall)).toContain(
      "Punto clave del fragmento 1",
    );
    expect(promptOf(synthesisCalls[1] as RecordedCall)).toContain(
      "Punto clave del fragmento 3",
    );
    const finalPrompt = promptOf(synthesisCalls[2] as RecordedCall);
    expect(finalPrompt).not.toContain("Punto clave del fragmento");
    expect(finalPrompt).toContain(cleanResult(validSummary).slice(0, 60));
    // El juez de salida juzga la final contra su fuente real: los
    // resúmenes intermedios, no los de bloque.
    expect(seen.length).toBe(1);
    expect(seen[0]?.source).toContain(cleanResult(validSummary).slice(0, 60));
    expect(seen[0]?.source).not.toContain("Punto clave del fragmento");
    expect(
      logs.some((l) => l.includes("levels=1") && l.includes("synthesis_calls=3")),
    ).toBe(true);
  });
});

describe("verdictBeats", () => {
  it("un aprobado gana a un suspenso aunque tenga menos fidelidad", () => {
    expect(verdictBeats(verdict(true, 0.8, 2.0), verdict(false, 0.95, 1.0))).toBe(true);
    expect(verdictBeats(verdict(false, 0.95, 1.0), verdict(true, 0.8, 2.0))).toBe(false);
  });

  it("a igual aprobación manda la fidelidad y desempata la cobertura; el empate total no gana", () => {
    expect(verdictBeats(verdict(false, 0.6, 0.5), verdict(false, 0.5, 1.0))).toBe(true);
    expect(verdictBeats(verdict(false, 0.5, 2.0), verdict(false, 0.5, 1.0))).toBe(true);
    expect(verdictBeats(verdict(false, 0.5, 1.0), verdict(false, 0.5, 2.0))).toBe(false);
    expect(verdictBeats(verdict(true, 0.9, 2.0), verdict(true, 0.9, 2.0))).toBe(false);
  });
});

describe("integración: juez de salida real (createOutputJudge) sobre HTTP mockeado", () => {
  it("suspenso real → regeneración → el reintento aprobado se entrega", async () => {
    let generation = 0;
    let judgments = 0;
    const http = new FakeHttp((call) => {
      if (call.url === DECISIONS_URL) {
        judgments++;
        const [faithfulness, coverage] = judgments === 1 ? [0.4, 1.0] : [0.95, 2.8];
        return {
          status: 200,
          json: async () => ({
            answers: {
              faithfulness: { type: "noul", noul: faithfulness, confidence: 0.9 },
              coverage: { type: "score", score: coverage, confidence: 0.9 },
            },
          }),
        };
      }
      return geminiResponse(generation++ === 0 ? validSummary : validSummaryB);
    });
    const judge = createOutputJudge(http, "fake_key", {
      sleepMs: noSleep,
      now: () => 0,
    });
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      judgeOutput: judge,
    });
    expect(result).toBe(cleanResult(validSummaryB));
    expect(judgments).toBe(2);
    expect(http.calls.filter((c) => c.url === DECISIONS_URL).length).toBe(2);
    expect(http.calls.filter((c) => c.url !== DECISIONS_URL).length).toBe(2);
  });
});

describe("integración: juez de formato real (createFormatJudge) sobre HTTP mockeado", () => {
  it("la candidata que llega a Decisions es la salida formateada; suspenso → regeneración → gana el reintento", async () => {
    let generation = 0;
    let judgments = 0;
    const candidates: string[] = [];
    const http = new FakeHttp((call) => {
      if (call.url === DECISIONS_URL) {
        judgments++;
        const body = call.body as { input: Array<{ text: string }> };
        candidates.push(body.input[1]?.text ?? "");
        const [faithfulness, coverage] = judgments === 1 ? [0.4, 1.0] : [0.95, 2.8];
        return {
          status: 200,
          json: async () => ({
            answers: {
              faithfulness: { type: "noul", noul: faithfulness, confidence: 0.9 },
              coverage: { type: "score", score: coverage, confidence: 0.9 },
            },
          }),
        };
      }
      return geminiResponse(generation++ === 0 ? validSummary : validSummaryB);
    });
    const judge = createFormatJudge(http, "fake_key", {
      sleepMs: noSleep,
      now: () => 0,
    });
    const result = await summarizeTranscript(http, SHORT_TRANSCRIPT, VIDEO_URL, "fake_key", {
      sleep: noSleep,
      judgeFormat: judge,
    });
    expect(result).toBe(cleanResult(validSummaryB));
    expect(judgments).toBe(2);
    expect(candidates[0]).toContain(toWhatsAppFormat(cleanResult(validSummary)));
    expect(candidates[1]).toContain(toWhatsAppFormat(cleanResult(validSummaryB)));
    expect(http.calls.filter((c) => c.url !== DECISIONS_URL).length).toBe(2);
  });
});

describe("Pacer", () => {
  it("espacia los arranques al intervalo dado con reloj y sueño inyectados", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const pacer = new Pacer(
      4000,
      async (ms) => {
        sleeps.push(ms);
        t += ms;
      },
      () => t,
    );
    await pacer.wait();
    await pacer.wait();
    await pacer.wait();
    expect(sleeps).toEqual([4000, 4000]);
    expect(t).toBe(8000);
  });

  it("no duerme si el reloj ya pasó el siguiente hueco", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const pacer = new Pacer(
      4000,
      async (ms) => {
        sleeps.push(ms);
        t += ms;
      },
      () => t,
    );
    await pacer.wait();
    t = 60_000;
    await pacer.wait();
    expect(sleeps).toEqual([]);
  });
});

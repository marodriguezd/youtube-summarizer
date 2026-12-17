import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { HttpClient, HttpResponse } from "../core/http";
import { BLOCK_PROMPT, buildBlockPrompt } from "../core/prompt";
import { Pacer, summarizeTranscript, type BlockJudge } from "../core/summarize";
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
/** 4.500 palabras en un solo párrafo: bloques de 2.000/2.000/500. */
const longTranscript = Array.from({ length: 450 }, () => SENTENCE).join(" ");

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
        "synthesis_calls=1 total_generation_calls=4",
    );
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

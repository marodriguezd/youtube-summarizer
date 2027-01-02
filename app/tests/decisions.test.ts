import { describe, expect, it } from "vitest";
import {
  COVERAGE_LEVELS,
  COVERAGE_MIN_SCORE,
  DECISIONS_MODEL,
  DECISIONS_URL,
  FAITHFULNESS_MIN,
  MAX_RATE_LIMIT_RETRIES,
  OUTPUT_COVERAGE_LEVELS,
  TokenPacer,
  createBlockJudge,
  createFormatJudge,
  createOutputJudge,
} from "../core/decisions";
import type { HttpClient, HttpResponse } from "../core/http";

interface RecordedCall {
  url: string;
  body: unknown;
  headers: Record<string, string> | undefined;
  timeoutMs: number | undefined;
}

function decisionsResponse(faithfulness: number, coverage: number): HttpResponse {
  return {
    status: 200,
    json: async () => ({
      answers: {
        faithfulness: { type: "noul", noul: faithfulness, confidence: 0.9 },
        coverage: { type: "score", score: coverage, confidence: 0.9 },
      },
      usage: { total_input_tokens: 3000, total_output_tokens: 0, total_tokens: 3000 },
    }),
  };
}

class FakeHttp implements HttpClient {
  calls: RecordedCall[] = [];

  constructor(private readonly handler: (call: RecordedCall) => HttpResponse | Promise<HttpResponse>) {}

  async postJson(
    url: string,
    body: unknown,
    headers?: Record<string, string>,
    timeoutMs?: number,
  ): Promise<HttpResponse> {
    const call: RecordedCall = { url, body, headers, timeoutMs };
    this.calls.push(call);
    return this.handler(call);
  }

  async getJson(): Promise<HttpResponse> {
    throw new Error("FakeHttp: getJson not expected in decisions tests");
  }
}

const BLOCK = "El bloque fuente habla de la fotosíntesis en detalle.";
const SUMMARY = "- La fotosíntesis convierte luz en energía.";
const noSleep = async (): Promise<void> => undefined;
const zeroNow = (): number => 0;

interface JudgeBody {
  model: string;
  input: Array<{ type: string; text: string }>;
  questions: {
    faithfulness: {
      type: string;
      instructions: string;
      criteria: { true_description: string; false_description: string };
    };
    coverage: { type: string; instructions: string; criteria: string[] };
  };
}

describe("createBlockJudge: forma de la petición", () => {
  it("POST a /v1beta/decisions con la API key, bloques etiquetados y dos preguntas tipadas", async () => {
    const http = new FakeHttp(() => decisionsResponse(0.95, 2.8));
    const judge = createBlockJudge(http, "fake_key", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
    expect(http.calls.length).toBe(1);
    const call = http.calls[0] as RecordedCall;
    expect(call.url).toBe(DECISIONS_URL);
    expect(call.url).toBe("https://generativelanguage.googleapis.com/v1beta/decisions");
    expect(call.headers?.["x-goog-api-key"]).toBe("fake_key");
    const body = call.body as JudgeBody;
    expect(body.model).toBe(DECISIONS_MODEL);
    expect(body.model).toBe("gemini-decision-2");
    expect(body.input.length).toBe(2);
    expect(body.input[0]?.type).toBe("text");
    expect(body.input[0]?.text).toContain("SOURCE BLOCK:");
    expect(body.input[0]?.text).toContain(BLOCK);
    expect(body.input[1]?.text).toContain("CANDIDATE SUMMARY:");
    expect(body.input[1]?.text).toContain(SUMMARY);
    const faithfulness = body.questions.faithfulness;
    expect(faithfulness.type).toBe("noul");
    expect(faithfulness.instructions).toContain("CANDIDATE SUMMARY");
    expect(faithfulness.instructions).toContain("SOURCE BLOCK");
    expect(faithfulness.criteria.true_description.length).toBeGreaterThan(0);
    expect(faithfulness.criteria.false_description.length).toBeGreaterThan(0);
    const coverage = body.questions.coverage;
    expect(coverage.type).toBe("score");
    expect(coverage.criteria).toEqual([...COVERAGE_LEVELS]);
    expect(coverage.criteria.length).toBe(4);
  });
});

describe("createBlockJudge: veredicto y umbrales", () => {
  it("aprueba con fidelidad y cobertura altas", async () => {
    const http = new FakeHttp(() => decisionsResponse(0.93, 2.6));
    const judge = createBlockJudge(http, "k", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
  });

  it("en el borde exacto de ambos umbrales aprueba (umbral inclusivo)", async () => {
    const http = new FakeHttp(() => decisionsResponse(FAITHFULNESS_MIN, COVERAGE_MIN_SCORE));
    const judge = createBlockJudge(http, "k", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
  });

  it("fidelidad justo bajo el umbral suspende aunque la cobertura sea máxima", async () => {
    const http = new FakeHttp(() => decisionsResponse(FAITHFULNESS_MIN - 0.01, 3));
    const judge = createBlockJudge(http, "k", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(false);
  });

  it("cobertura justo bajo el umbral suspende aunque la fidelidad sea máxima", async () => {
    const http = new FakeHttp(() => decisionsResponse(1, COVERAGE_MIN_SCORE - 0.01));
    const judge = createBlockJudge(http, "k", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(false);
  });

  it("el suspenso queda en el log con los dos números", async () => {
    const http = new FakeHttp(() => decisionsResponse(0.2, 0.5));
    const logs: string[] = [];
    const judge = createBlockJudge(http, "k", {
      sleepMs: noSleep,
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY, 2)).resolves.toBe(false);
    expect(logs.length).toBe(1);
    expect(logs[0]).toContain("bloque 3");
    expect(logs[0]).toContain("0.2");
    expect(logs[0]).toContain("0.5");
  });
});

describe("createBlockJudge: el error nunca suspende", () => {
  it("HTTP 500: el bloque procede y el error queda contado en el log", async () => {
    const http = new FakeHttp(() => ({ status: 500, json: async () => ({}) }));
    const logs: string[] = [];
    const judge = createBlockJudge(http, "k", {
      sleepMs: noSleep,
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
    await expect(judge(BLOCK, SUMMARY, 1)).resolves.toBe(true);
    expect(logs.length).toBe(2);
    expect(logs[0]).toContain("error 1");
    expect(logs[0]).toContain("HTTP 500");
    expect(logs[1]).toContain("error 2");
  });

  it("fallo de red (postJson rechaza): el bloque procede", async () => {
    const http = new FakeHttp(() => {
      throw new Error("socket cerrado");
    });
    const judge = createBlockJudge(http, "k", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
  });

  it("respuesta malformada (sin answers): el bloque procede", async () => {
    const http = new FakeHttp(() => ({ status: 200, json: async () => ({ usage: {} }) }));
    const judge = createBlockJudge(http, "k", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
  });

  it("respuesta con tipos cruzados (score en fidelidad): el bloque procede", async () => {
    const http = new FakeHttp(() => ({
      status: 200,
      json: async () => ({
        answers: {
          faithfulness: { type: "score", score: 3, confidence: 1 },
          coverage: { type: "score", score: 3, confidence: 1 },
        },
      }),
    }));
    const judge = createBlockJudge(http, "k", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
  });
});

describe("createOutputJudge", () => {
  it("pide el juicio con la fuente etiquetada como SOURCE y devuelve el veredicto con puntuaciones", async () => {
    const http = new FakeHttp(() => decisionsResponse(0.9, 2.5));
    const judge = createOutputJudge(http, "fake_key", { sleepMs: noSleep, now: zeroNow });
    await expect(judge(BLOCK, SUMMARY)).resolves.toEqual({
      approved: true,
      faithfulness: 0.9,
      coverage: 2.5,
    });
    expect(http.calls.length).toBe(1);
    const call = http.calls[0] as RecordedCall;
    expect(call.url).toBe(DECISIONS_URL);
    expect(call.headers?.["x-goog-api-key"]).toBe("fake_key");
    const body = call.body as JudgeBody;
    expect(body.model).toBe(DECISIONS_MODEL);
    expect(body.input[0]?.text).toContain("SOURCE:");
    expect(body.input[0]?.text).not.toContain("SOURCE BLOCK:");
    expect(body.input[0]?.text).toContain(BLOCK);
    expect(body.input[1]?.text).toContain("CANDIDATE SUMMARY:");
    expect(body.input[1]?.text).toContain(SUMMARY);
    expect(body.questions.coverage.criteria).toEqual([...OUTPUT_COVERAGE_LEVELS]);
  });

  it("un suspenso devuelve el veredicto con approved=false y queda en el log", async () => {
    const http = new FakeHttp(() => decisionsResponse(0.4, 2.5));
    const logs: string[] = [];
    const judge = createOutputJudge(http, "k", {
      sleepMs: noSleep,
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY)).resolves.toEqual({
      approved: false,
      faithfulness: 0.4,
      coverage: 2.5,
    });
    expect(logs.some((l) => l.includes("resumen de salida suspenso"))).toBe(true);
  });

  it("HTTP 500: devuelve null (sin juicio) y el error queda contado en el log", async () => {
    const http = new FakeHttp(() => ({ status: 500, json: async () => ({}) }));
    const logs: string[] = [];
    const judge = createOutputJudge(http, "k", {
      sleepMs: noSleep,
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY)).resolves.toBeNull();
    expect(logs.length).toBe(1);
    expect(logs[0]).toContain("error 1");
    expect(logs[0]).toContain("HTTP 500");
    expect(logs[0]).toContain("sin juzgar");
  });
});

describe("createFormatJudge", () => {
  it("pide el juicio con la fuente como SOURCE y la candidata es la salida formateada que recibe", async () => {
    const http = new FakeHttp(() => decisionsResponse(0.9, 2.5));
    const judge = createFormatJudge(http, "fake_key", { sleepMs: noSleep, now: zeroNow });
    const formatted = "📊 *Título*\n\n• Punto en formato WhatsApp.";
    await expect(judge(BLOCK, formatted)).resolves.toEqual({
      approved: true,
      faithfulness: 0.9,
      coverage: 2.5,
    });
    expect(http.calls.length).toBe(1);
    const call = http.calls[0] as RecordedCall;
    expect(call.url).toBe(DECISIONS_URL);
    const body = call.body as JudgeBody;
    expect(body.input[0]?.text).toContain("SOURCE:");
    expect(body.input[0]?.text).not.toContain("SOURCE BLOCK:");
    expect(body.input[1]?.text).toContain("CANDIDATE SUMMARY:");
    expect(body.input[1]?.text).toContain(formatted);
    expect(body.questions.coverage.criteria).toEqual([...OUTPUT_COVERAGE_LEVELS]);
  });

  it("un suspenso devuelve approved=false y queda en el log como salida formateada", async () => {
    const http = new FakeHttp(() => decisionsResponse(0.4, 2.5));
    const logs: string[] = [];
    const judge = createFormatJudge(http, "k", {
      sleepMs: noSleep,
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY)).resolves.toEqual({
      approved: false,
      faithfulness: 0.4,
      coverage: 2.5,
    });
    expect(logs.some((l) => l.includes("salida formateada suspensa"))).toBe(true);
  });

  it("HTTP 500: devuelve null (sin juicio) y el error queda contado en el log", async () => {
    const http = new FakeHttp(() => ({ status: 500, json: async () => ({}) }));
    const logs: string[] = [];
    const judge = createFormatJudge(http, "k", {
      sleepMs: noSleep,
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY)).resolves.toBeNull();
    expect(logs.length).toBe(1);
    expect(logs[0]).toContain("error 1");
    expect(logs[0]).toContain("HTTP 500");
    expect(logs[0]).toContain("la salida sigue sin juzgar");
  });
});

describe("TokenPacer compartido entre jueces", () => {
  it("dos factorías con el mismo pacer inyectado espacian sus llamadas contra un único presupuesto", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const pacer = new TokenPacer(
      async (ms) => {
        sleeps.push(ms);
        t += ms;
      },
      () => t,
    );
    const http = new FakeHttp(() => decisionsResponse(0.95, 2.8));
    const outputJudge = createOutputJudge(http, "k", { pacer });
    const formatJudge = createFormatJudge(http, "k", { pacer });
    await outputJudge(BLOCK, SUMMARY);
    await formatJudge(BLOCK, SUMMARY);
    expect(http.calls.length).toBe(2);
    // Sin pacer compartido, la primera llamada de cada juez no
    // dormiría nunca; compartido, la segunda llamada global duerme
    // la rodaja de la primera.
    expect(sleeps.length).toBe(1);
    const firstBodyChars = JSON.stringify((http.calls[0] as RecordedCall).body).length;
    const expected = (Math.ceil(firstBodyChars / 3.6) / 40_000) * 60_000;
    expect(sleeps[0]).toBeCloseTo(expected);
    expect(sleeps[0] as number).toBeGreaterThan(0);
  });
});

describe("robustez ante 429 (la degradación es del cliente compartido)", () => {
  it("429 transitorio: backoff derivado de la rodaja TPM y el juicio se recupera", async () => {
    let attempts = 0;
    const http = new FakeHttp(() => {
      attempts++;
      return attempts === 1 ? { status: 429, json: async () => ({}) } : decisionsResponse(0.95, 2.8);
    });
    const sleeps: number[] = [];
    const logs: string[] = [];
    const judge = createBlockJudge(http, "k", {
      sleepMs: async (ms) => {
        sleeps.push(ms);
      },
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
    expect(http.calls.length).toBe(2);
    const bodyChars = JSON.stringify((http.calls[0] as RecordedCall).body).length;
    const slice = (Math.ceil(bodyChars / 3.6) / 40_000) * 60_000;
    // El primer sueño es el backoff (1× rodaja); el segundo, el pacing del reintento.
    expect(sleeps.length).toBe(2);
    expect(sleeps[0]).toBeCloseTo(slice);
    expect(logs.some((l) => l.includes("429") && l.includes("reintento 1/"))).toBe(true);
  });

  it("429 persistente en el juez de bloque: procede sin juzgar, contado y sin tormenta (1 + 2 reintentos)", async () => {
    const http = new FakeHttp(() => ({ status: 429, json: async () => ({}) }));
    const logs: string[] = [];
    const judge = createBlockJudge(http, "k", {
      sleepMs: noSleep,
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY, 0)).resolves.toBe(true);
    expect(http.calls.length).toBe(1 + MAX_RATE_LIMIT_RETRIES);
    expect(logs.some((l) => l.includes("error 1") && l.includes("HTTP 429"))).toBe(true);
  });

  it("429 persistente en el juez de salida: devuelve null (sin juicio), contado y acotado", async () => {
    const http = new FakeHttp(() => ({ status: 429, json: async () => ({}) }));
    const logs: string[] = [];
    const judge = createOutputJudge(http, "k", {
      sleepMs: noSleep,
      now: zeroNow,
      log: (m) => logs.push(m),
    });
    await expect(judge(BLOCK, SUMMARY)).resolves.toBeNull();
    expect(http.calls.length).toBe(1 + MAX_RATE_LIMIT_RETRIES);
    expect(logs.some((l) => l.includes("error 1") && l.includes("HTTP 429"))).toBe(true);
  });
});

describe("TokenPacer", () => {
  it("la segunda llamada duerme la rodaja de la primera según sus tokens estimados", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const pacer = new TokenPacer(
      async (ms) => {
        sleeps.push(ms);
        t += ms;
      },
      () => t,
    );
    await pacer.wait(4000);
    await pacer.wait(4000);
    expect(sleeps.length).toBe(1);
    expect(sleeps[0]).toBeCloseTo((4000 / 40_000) * 60_000);
    expect(t).toBeCloseTo(6000);
  });

  it("el juez aplica el pacing entre llamadas con el coste del cuerpo serializado", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const http = new FakeHttp(() => decisionsResponse(0.95, 2.8));
    const judge = createBlockJudge(http, "k", {
      sleepMs: async (ms) => {
        sleeps.push(ms);
        t += ms;
      },
      now: () => t,
    });
    await judge(BLOCK, SUMMARY, 0);
    await judge(BLOCK, SUMMARY, 1);
    expect(http.calls.length).toBe(2);
    expect(sleeps.length).toBe(1);
    const firstBodyChars = JSON.stringify((http.calls[0] as RecordedCall).body).length;
    const expected = (Math.ceil(firstBodyChars / 3.6) / 40_000) * 60_000;
    expect(sleeps[0]).toBeCloseTo(expected);
    expect(sleeps[0] as number).toBeGreaterThan(0);
  });
});

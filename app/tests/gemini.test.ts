import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { HttpClient, HttpResponse } from "../core/http";
import { MAX_SUMMARY_ATTEMPTS, callGemini, modelsToTry } from "../core/gemini";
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
  headers: Record<string, string> | undefined;
  timeoutMs: number | undefined;
}

class FakeHttp implements HttpClient {
  calls: RecordedCall[] = [];
  private queue: HttpResponse[];

  constructor(queue: HttpResponse[]) {
    this.queue = [...queue];
  }

  async postJson(
    url: string,
    body: unknown,
    headers?: Record<string, string>,
    timeoutMs?: number,
  ): Promise<HttpResponse> {
    this.calls.push({ url, body, headers, timeoutMs });
    const next = this.queue.shift();
    if (!next) throw new Error("FakeHttp: no more queued responses");
    return next;
  }

  async getJson(): Promise<HttpResponse> {
    throw new Error("FakeHttp: getJson not expected in Gemini tests");
  }
}

describe("callGemini error surfaces (audit minors)", () => {
  it("non-retryable status error is not duplicated (M-T2)", async () => {
    const http = new FakeHttp([statusResponse(400)]);
    await expect(
      callGemini(http, "Transcript", VIDEO_URL, "fake_key", {
        sleep: noSleep,
        models: ["solo-model"],
      }),
    ).rejects.toThrow("Gemini HTTP 400");
    await expect(
      callGemini(new FakeHttp([statusResponse(400)]), "Transcript", VIDEO_URL, "fake_key", {
        sleep: noSleep,
        models: ["solo-model"],
      }),
    ).rejects.not.toThrow("HTTP 400: HTTP 400");
  });

  it("empty model list fails clearly, not with 'Último error: null' (M-T13)", async () => {
    const http = new FakeHttp([]);
    await expect(
      callGemini(http, "Transcript", VIDEO_URL, "fake_key", {
        sleep: noSleep,
        models: [],
      }),
    ).rejects.toThrow("Sin modelos Gemini configurados");
  });
});

describe("callGemini (port of TestGeminiAutoRetryEngine)", () => {
  it("valid summary is returned without retry", async () => {
    const http = new FakeHttp([geminiResponse(validSummary)]);
    const result = await callGemini(http, "Transcript text...", VIDEO_URL, "fake_key", {
      sleep: noSleep,
    });
    expect(http.calls.length).toBe(1);
    expect(result).toBe(cleanResult(validSummary));
  });

  it("sends the API key in the x-goog-api-key header, never in the URL", async () => {
    const http = new FakeHttp([geminiResponse(validSummary)]);
    await callGemini(http, "Transcript text...", VIDEO_URL, "fake_key", {
      sleep: noSleep,
    });
    expect(http.calls.length).toBe(1);
    const call = http.calls[0]!;
    expect(call.url).not.toContain("key=");
    expect(call.headers).toEqual({ "x-goog-api-key": "fake_key" });
    expect(call.timeoutMs).toBe(45_000);
  });

  it("oversized output triggers retry with reinforced prompt", async () => {
    const longBody = " - Detalle súper largo que causa exceso de caracteres. ".repeat(45);
    const oversized =
      "📊 **Título**\n\n### 🚨 Punto principal\n" +
      longBody +
      "\n\n### 🎯 Conclusión\n- Final.\n\n[Video completo](link_placeholder)";
    const http = new FakeHttp([geminiResponse(oversized), geminiResponse(validSummary)]);
    const result = await callGemini(http, "Transcript text...", VIDEO_URL, "fake_key", {
      sleep: noSleep,
    });
    expect(http.calls.length).toBe(2);
    const secondBody = http.calls[1]?.body as { contents: Array<{ parts: Array<{ text: string }> }> };
    const promptText = secondBody.contents[0]?.parts[0]?.text ?? "";
    expect(promptText).toContain("⚠️ IMPORTANTE (Reintento 1/10)");
    expect(promptText).toContain("Excede el límite de 1980 caracteres");
    expect(result).toBe(cleanResult(validSummary));
  });

  it("all attempts invalid: la banda es puerta dura y no se entrega nada fuera de banda", async () => {
    const incomplete = "📊 **Título**\n\n### 🚨 Punto principal\n- Incompleto";
    const http = new FakeHttp(
      Array.from({ length: MAX_SUMMARY_ATTEMPTS }, () => geminiResponse(incomplete)),
    );
    await expect(
      callGemini(http, "Transcript text...", VIDEO_URL, "fake_key", {
        sleep: noSleep,
        models: ["gemini-3.5-flash-lite"],
      }),
    ).rejects.toThrow("Todos los modelos Gemini fallaron");
    expect(http.calls.length).toBe(MAX_SUMMARY_ATTEMPTS);
  });

  it("un modelo que agota la verificación cede al siguiente, que sí entra en banda", async () => {
    const incomplete = "📊 **Título**\n\n### 🚨 Punto principal\n- Incompleto";
    const http = new FakeHttp([
      ...Array.from({ length: MAX_SUMMARY_ATTEMPTS }, () => geminiResponse(incomplete)),
      geminiResponse(validSummary),
    ]);
    const result = await callGemini(http, "Transcript text...", VIDEO_URL, "fake_key", {
      sleep: noSleep,
      models: ["gemini-3.5-flash-lite", "gemini-3.5-flash"],
    });
    expect(http.calls.length).toBe(MAX_SUMMARY_ATTEMPTS + 1);
    expect(http.calls[MAX_SUMMARY_ATTEMPTS]?.url).toContain("gemini-3.5-flash");
    expect(result).toBe(cleanResult(validSummary));
  });

  it("HTTP 503 retries at HTTP level, then succeeds", async () => {
    const http = new FakeHttp([statusResponse(503), geminiResponse(validSummary)]);
    const result = await callGemini(http, "Transcript text...", VIDEO_URL, "fake_key", {
      sleep: noSleep,
    });
    expect(http.calls.length).toBe(2);
    expect(result).toBe(cleanResult(validSummary));
  });

  it("404 on the primary model falls back to the secondary model", async () => {
    const http = new FakeHttp([statusResponse(404), geminiResponse(validSummary)]);
    const result = await callGemini(http, "Transcript text...", VIDEO_URL, "fake_key", {
      sleep: noSleep,
      models: ["gemini-3.5-flash-lite", "gemini-3.5-flash"],
    });
    expect(http.calls.length).toBe(2);
    expect(http.calls[0]?.url).toContain("gemini-3.5-flash-lite");
    expect(http.calls[1]?.url).toContain("gemini-3.5-flash");
    expect(result).toBe(cleanResult(validSummary));
  });

  it("empty candidates exhaust the model and move to the next one", async () => {
    const empty: HttpResponse = { status: 200, json: async () => ({ candidates: [] }) };
    const http = new FakeHttp([empty, empty, empty, geminiResponse(validSummary)]);
    const result = await callGemini(http, "Transcript text...", VIDEO_URL, "fake_key", {
      sleep: noSleep,
      models: ["gemini-3.5-flash-lite", "gemini-3.5-flash"],
    });
    expect(http.calls.length).toBe(4);
    expect(result).toBe(cleanResult(validSummary));
  });

  it("modelsToTry deduplicates like Python dict.fromkeys", () => {
    expect(modelsToTry()).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3.5-flash",
      "gemini-3.1-flash-lite",
    ]);
    expect(modelsToTry("gemini-3.5-flash")).toEqual([
      "gemini-3.5-flash",
      "gemini-flash-lite-latest",
      "gemini-3.1-flash-lite",
    ]);
  });
});

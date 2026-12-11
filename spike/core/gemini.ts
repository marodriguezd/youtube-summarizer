// Spike phase 0 — Gemini call, same endpoint and model chain as
// src/summarizer.py (DEFAULT_GEMINI_MODEL + MODELS_TO_TRY). The full port must
// also bring over SUMMARIZER_PROMPT verbatim and the verify/retry harness;
// this spike only proves the call works from a native HTTP client.

import type { HttpClient } from "./http";

export const MODELS_TO_TRY = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];

export async function generateContent(
  http: HttpClient,
  apiKey: string,
  prompt: string,
  model: string = MODELS_TO_TRY[0],
): Promise<string> {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const r = await http.postJson(url, {
    contents: [{ parts: [{ text: prompt }] }],
  });
  const data = await r.json();
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p: any) => p?.text ?? "")
    .join("");
  if (!text) throw new Error(`Gemini ${model}: empty response (HTTP ${r.status})`);
  return text;
}

// Conformance tests: the TS core must produce byte-identical results to
// the Python implementation on the shared fixture corpus. The fixtures are
// generated FROM Python (tools/gen_fixtures.py); the same JSON is also run
// against Python itself in tests/test_conformance_fixtures.py.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SUMMARIZER_PROMPT, buildPrompt, languageName } from "../core/prompt";
import { cleanResult, pyLen, verifySummary } from "../core/verify";

interface VerifyCase {
  name: string;
  source: string;
  input: string;
  expected: { ok: boolean; errors: string[]; cleaned: string; cleaned_length: number };
}

interface PromptFixture {
  template: string;
  sample_args: { transcript: string; video_url: string; output_language_code: string };
  expected_output: string;
}

function loadJson<T>(rel: string): T {
  const url = new URL(rel, import.meta.url);
  return JSON.parse(readFileSync(url, "utf-8")) as T;
}

const verifyDoc = loadJson<{ cases: VerifyCase[] }>("../core/fixtures/verify_fixtures.json");
const promptFixture = loadJson<PromptFixture>("../core/fixtures/prompt_fixture.json");

describe("verify/clean conformance with Python", () => {
  it("corpus is non-trivial", () => {
    expect(verifyDoc.cases.length).toBeGreaterThanOrEqual(30);
  });
  for (const c of verifyDoc.cases) {
    it(c.name, () => {
      const [ok, errors] = verifySummary(c.input);
      expect(ok).toBe(c.expected.ok);
      expect(errors).toEqual(c.expected.errors);
      const cleaned = cleanResult(c.input);
      expect(cleaned).toBe(c.expected.cleaned);
      expect(pyLen(cleaned)).toBe(c.expected.cleaned_length);
    });
  }
});

describe("prompt conformance with Python", () => {
  it("SUMMARIZER_PROMPT is byte-identical to the Python template", () => {
    expect(SUMMARIZER_PROMPT).toBe(promptFixture.template);
  });
  it("buildPrompt matches Python str.format on the sample (single-pass)", () => {
    const out = buildPrompt({
      transcript: promptFixture.sample_args.transcript,
      videoUrl: promptFixture.sample_args.video_url,
      outputLanguage: promptFixture.sample_args.output_language_code,
    });
    expect(out).toBe(promptFixture.expected_output);
  });
  it("languageName mirrors Python language_name", () => {
    expect(languageName("es")).toBe("Spanish");
    expect(languageName("EN")).toBe("English");
    expect(languageName("")).toBe("Spanish");
    expect(languageName("xx")).toBe("xx");
    expect(languageName(null)).toBe("Spanish");
    expect(languageName(undefined)).toBe("Spanish");
  });
});

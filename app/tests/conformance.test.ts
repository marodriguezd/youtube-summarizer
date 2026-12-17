// Conformidad: el core debe reproducir exactamente los resultados que
// fijan las fixtures compartidas de app/core/fixtures/. Las fixtures son
// la especificación congelada: las genera tools/gen_fixtures.ts
// ejecutando el propio core y el mismo JSON lo corre también la suite
// del bot. Si un caso falla, se corrige el core, nunca la fixture.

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
  return JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf-8")) as T;
}

const verifyDoc = loadJson<{ cases: VerifyCase[] }>("../core/fixtures/verify_fixtures.json");
const promptFixture = loadJson<PromptFixture>("../core/fixtures/prompt_fixture.json");

describe("verify/clean contra la fixture", () => {
  it("el corpus no es trivial", () => {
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

describe("prompt contra la fixture", () => {
  it("SUMMARIZER_PROMPT es byte-idéntico a la plantilla de la fixture", () => {
    expect(SUMMARIZER_PROMPT).toBe(promptFixture.template);
  });
  it("buildPrompt reproduce la salida esperada (una sola pasada)", () => {
    const out = buildPrompt({
      transcript: promptFixture.sample_args.transcript,
      videoUrl: promptFixture.sample_args.video_url,
      outputLanguage: promptFixture.sample_args.output_language_code,
    });
    expect(out).toBe(promptFixture.expected_output);
  });
  it("languageName resuelve nombres, pasa códigos ajenos y cae a español", () => {
    expect(languageName("es")).toBe("Spanish");
    expect(languageName("EN")).toBe("English");
    expect(languageName("")).toBe("Spanish");
    expect(languageName("xx")).toBe("xx");
    expect(languageName(null)).toBe("Spanish");
    expect(languageName(undefined)).toBe("Spanish");
  });
});

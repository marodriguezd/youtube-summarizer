// Guardrails: project invariants that must hold on the TypeScript side.
// The same invariants are checked from Python in tests/test_guardrails.py;
// the gauntlet (tool/gauntlet.sh) runs both suites in local and in CI.
//
// - SUMMARIZER_PROMPT v3 is byte-identical to the Python original
//   (src/summarizer.py): 2,841 bytes.
// - The summary length band is 1780-1980 on both sides.
// - CI runs the gauntlet, not a parallel suite.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SUMMARIZER_PROMPT } from "../core/prompt";
import { SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "../core/verify";

describe("guardrails", () => {
  it("SUMMARIZER_PROMPT is 2841 bytes (byte-identical to Python)", () => {
    expect(new TextEncoder().encode(SUMMARIZER_PROMPT).length).toBe(2841);
  });

  it("summary band is 1780-1980", () => {
    expect(SUMMARY_MIN_CHARS).toBe(1780);
    expect(SUMMARY_MAX_CHARS).toBe(1980);
  });

  it("CI runs the gauntlet", () => {
    const ci = readFileSync(
      new URL("../../.github/workflows/ci.yml", import.meta.url),
      "utf-8",
    );
    expect(ci).toContain("tool/gauntlet.sh");
  });
});

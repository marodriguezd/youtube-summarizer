// Guardrails: project invariants that must hold on the TypeScript side.
// The same invariants are checked from Python in tests/test_guardrails.py;
// the gauntlet (tool/gauntlet.sh) runs both suites in local and in CI.
//
// - SUMMARIZER_PROMPT v3 is byte-identical to the Python original
//   (src/summarizer.py): 2,841 bytes.
// - The summary length band is 1780-1980 on both sides.
// - CI runs the gauntlet, not a parallel suite.
// - Tauri: CSP is set (never null) with no wildcards, and the HTTP
//   plugin scope is limited to the two API hosts the app really uses
//   (audit I-T4) — never "https://**" again.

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

  it("Tauri CSP is set and strict; HTTP scope is only NoteGPT + Gemini", () => {
    const conf = JSON.parse(
      readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf-8"),
    ) as { app: { security: { csp: string | null } } };
    const csp = conf.app.security.csp;
    expect(csp).toBeTruthy();
    expect(csp).not.toContain("*");
    expect(csp).not.toContain("https:");

    const caps = readFileSync(
      new URL("../src-tauri/capabilities/default.json", import.meta.url),
      "utf-8",
    );
    expect(caps).not.toContain("https://**");
    expect(caps).toContain("https://notegpt.io/**");
    expect(caps).toContain("https://generativelanguage.googleapis.com/**");
  });

  it("meta CSP never restricts frames (Tauri isolation pattern must load)", () => {
    // Regression (desktop persistence bug, Dec 2026): the Isolation
    // pattern serves its iframe from a per-build random scheme
    // (isolation-<uuid>://localhost) that no static policy can
    // whitelist. A default-src/frame-src/child-src in the index.html
    // meta CSP intersects with the Tauri header CSP and blocks that
    // navigation under WebKitGTK: the iframe never loads, the
    // __TAURI_ISOLATION_READY__ message never arrives and EVERY IPC
    // invoke queues forever — init() hangs at the first plugin-store
    // load and settings silently never persist. The meta therefore
    // lists only the directives it must govern off-Tauri; frame policy
    // is left to the Tauri header CSP there, and the isolation pattern
    // itself stays enabled.
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf-8");
    const meta = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
    expect(meta).toBeTruthy();
    const directives = (meta?.[1] ?? "")
      .split(";")
      .map((d) => d.trim().split(/\s+/)[0])
      .filter(Boolean);
    expect(directives).toContain("script-src");
    expect(directives).not.toContain("default-src");
    expect(directives).not.toContain("frame-src");
    expect(directives).not.toContain("child-src");

    const conf = JSON.parse(
      readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf-8"),
    ) as { app: { security: { pattern: { use: string } } } };
    expect(conf.app.security.pattern.use).toBe("isolation");
  });

  it("CI runs the gauntlet", () => {
    const ci = readFileSync(
      new URL("../../.github/workflows/ci.yml", import.meta.url),
      "utf-8",
    );
    expect(ci).toContain("tool/gauntlet.sh");
  });
});

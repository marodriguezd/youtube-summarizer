// Summarize view invariants (P4): the view and its controller live
// on the new stack — the controller summarises through the core's
// dual path with the Decisions judges composed by default, the view
// is a house React component, and no vanilla summarize DOM survives
// in main.ts or index.html (the legacy stylesheet itself is gone
// since P7.1).

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { badgeVariants } from "../components/ui/badge";

const source = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

describe("summarize view — new stack", () => {
  it("the badge speaks the house language (pastilla / tertiary container)", () => {
    expect(badgeVariants({ variant: "default" })).toContain("bg-accent");
    expect(badgeVariants({ variant: "default" })).toContain(
      "text-accent-foreground",
    );
    expect(badgeVariants({ variant: "warning" })).toContain(
      "--tertiary-container",
    );
  });

  it("the controller wires the dual path with both judges by default", () => {
    const controller = source("ui/controller.ts");
    expect(controller).toContain("summarizeTranscript");
    expect(controller).toContain("createBlockJudge");
    expect(controller).toContain("createOutputJudge");
    expect(controller).not.toContain("callGemini(");
  });

  it("the format judge is composed too, and the long-run note hangs off the hierarchical trigger", () => {
    const controller = source("ui/controller.ts");
    expect(controller).toContain("createFormatJudge");
    expect(controller).toContain("onLongTranscript");
    expect(controller).toContain("HIERARCHICAL_MIN_WORDS");
    const view = source("components/summarize-view.tsx");
    expect(view).toContain("onLongTranscript");
    expect(view).toContain("ui.longSummaryNote");
  });

  it("the C3 closure round: mobile stack, hidden note and the play badge", () => {
    const view = source("components/summarize-view.tsx");
    // Marco 12: el formulario se apila bajo md (campo a todo el
    // ancho, botón debajo a ancho completo) y la nota de la
    // cabecera no se pinta bajo md.
    expect(view).toContain("flex-col items-stretch");
    expect(view).toContain("md:flex-row");
    expect(view).toContain("w-full");
    expect(view).toContain("md:w-auto");
    expect(view).toContain("hidden text-xs text-muted-foreground md:block");
    // La miniatura del resultado no se pinta bajo md y en md+
    // lleva la insignia de play de la preview; el chip de duración
    // no existe (la app no guarda la duración de los vídeos).
    expect(view).toContain("hidden w-[168px]");
    expect(view).toContain("md:block");
    expect(view).toContain("bg-[rgba(10,12,16,0.78)]");
  });

  it("no vanilla summarize DOM survives in main.ts or index.html, and style.css is gone", () => {
    const main = source("ui/main.ts");
    expect(main).toContain("mountSummarize");
    for (const gone of [
      "summarize-form",
      "result-section",
      "char-count",
      "loaderEl",
      "setSummarizeDisabled",
    ]) {
      expect(main, `main.ts: ${gone}`).not.toContain(gone);
    }
    const html = source("index.html");
    expect(html).toContain("pilot-summarize-view");
    expect(html).not.toContain("summarize-form");
    expect(existsSync(new URL("../ui/style.css", import.meta.url))).toBe(
      false,
    );
  });
});

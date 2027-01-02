// App-level status line (fase 4, wcag B-1 / WCAG 4.1.3): the single
// role="status" region lives OUTSIDE the switchable views, in the
// shell — before, it sat inside the Summarize view, so feedback
// written from History (copy) or Settings (save) landed in a hidden
// region: neither seen nor announced. The region exists empty from
// the first render (ARIA22), pilot.tsx mounts it once, and every
// writer (summarize flow, history copy, settings save, boot errors)
// routes to it through main.ts.

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatusLine } from "../components/status-line";

const source = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

const renderLine = (text: string, working: boolean): string =>
  renderToStaticMarkup(createElement(StatusLine, { text, working }));

describe("status line — the single app-level live region", () => {
  it("renders exactly one polite status region, empty at first render (ARIA22)", () => {
    const html = renderLine("", false);
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('class="m-0"></p>');
    expect(html).not.toContain("<svg");
  });

  it("announces the text it is given, with the loader alongside while working", () => {
    const html = renderLine("Copiado", true);
    expect(html).toContain(">Copiado</p>");
    expect(html).toContain("<svg");
  });

  it("the shell hosts it in <main>, before and outside the switchable sections", () => {
    const html = source("index.html");
    const statusAt = html.indexOf('id="pilot-status"');
    expect(statusAt).toBeGreaterThan(-1);
    expect(statusAt).toBeLessThan(html.indexOf('id="view-summarize"'));
    expect(statusAt).toBeLessThan(html.indexOf("<section"));
  });

  it("no view carries its own status region; summarize keeps its alert and long-run note", () => {
    for (const view of [
      "components/summarize-view.tsx",
      "components/history-view.tsx",
      "components/settings-view.tsx",
    ]) {
      expect(source(view), view).not.toContain('<p role="status"');
    }
    const summarize = source("components/summarize-view.tsx");
    // La alerta de error ya no es el Alert de shadcn: con el
    // rediseño Wonder (2 ene 2027) es la tarjeta tonal coral dentro
    // de la tarjeta del formulario, con el mismo role="alert" y el
    // mismo id estable que enlaza el campo (WCAG 3.3.1, fijado
    // sobre el render en summarize-view-error-link.test.ts).
    expect(summarize).toContain('role="alert"');
    expect(summarize).toContain('id="summarize-error"');
    expect(source("components/ui/alert.tsx")).toContain('role="alert"');
    expect(summarize).toContain("ui.longSummaryNote");
    expect(summarize).toContain("onStatus");
    expect(summarize).toContain("onWorkingChange");
    expect(summarize).not.toContain("StatusSignal");
  });

  it("pilot mounts it once and main.ts routes every feedback writer to it", () => {
    const pilot = source("ui/pilot.tsx");
    expect(pilot).toContain("mountStatus");
    expect(pilot).toContain("<StatusLine");
    const main = source("ui/main.ts");
    expect(main).toContain("mountStatus");
    expect(main).toContain("statusLine.setStatus(text)");
    expect(main).not.toContain("setStatusMessage");
    // The summarize flow pushes its own stages through onStatus…
    expect(main).toContain("onStatus: (text) => setStatus(text)");
    // …history copy arrives through notifyStatus…
    expect(main).toContain("notifyStatus: (text) => setStatus(text)");
    // …and the settings save announces through the same setStatus.
    expect(main).toContain('t("ui.settingsSaved"');
    expect(main).toContain('t("ui.settingsSaveFailed"');
  });
});

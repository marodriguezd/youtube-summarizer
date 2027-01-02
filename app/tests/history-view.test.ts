// History view invariants (P5): the view and its store live on the
// new stack — the store is recreated over the same platform layer
// with the same key, limit and entry format, the view is a house
// React component, and no vanilla history DOM survives in main.ts
// or index.html (the legacy stylesheet itself is gone since P7.1).

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

describe("history view — new stack", () => {
  it("the view speaks the frozen i18n texts and chips the code-point count", () => {
    const view = source("components/history-view.tsx");
    for (const key of [
      "ui.historyEmpty",
      "ui.historyClear",
      "ui.historyClearConfirm",
      "ui.historyDelete",
      "ui.copy",
      "ui.copyWhatsApp",
      "ui.copyTelegram",
      "ui.back",
    ]) {
      expect(view, `history-view.tsx: ${key}`).toContain(`t("${key}"`);
    }
    expect(view).toContain("pyLen");
  });

  it("the view wears the Wonder grammar: Lamé surfaces and the glass sheet", () => {
    const view = source("components/history-view.tsx");
    // Motor Lamé en filas, tarjetas y botones; el contador y el
    // título salen de sus claves propias del catálogo.
    expect(view).toContain("Squircle");
    expect(view).toContain("lamePath");
    expect(view).toContain('t("ui.historyTitle"');
    expect(view).toContain('t("ui.historyCount"');
    expect(view).toContain('t("ui.historyEmptyHint"');
    // La hoja «Vaciar historial» es el asiento modal de cristal,
    // compuesto en la vista sobre el primitivo de diálogo.
    expect(view).toContain("GlassSquircle");
    expect(view).toContain('variant="modal"');
    // Regla de cesión: la hoja declara y retira el atributo en body.
    expect(view).toContain("document.body.dataset.sheetOpen");
  });

  it("the critic's fix round: tonal steps, mint counter and the empty CTA", () => {
    const view = source("components/history-view.tsx");
    // HIGH-1: la fila es monolito r16·n3.8 y el chip de caracteres
    // sube a elevada-2; el detalle rehunde el texto en el well.
    expect(view).toContain('fill="var(--card)"');
    expect(view).toContain("exponent={3.8}");
    expect(view).toContain('fill="var(--well)"');
    // MEDIUM-1: el contador vive en la familia menta, sin icono.
    expect(view).toContain('fill="var(--mint-container)"');
    expect(view).toContain("HAIRLINE_MINT");
    expect(view).toContain("text-on-mint-container");
    // MEDIUM-2/4: tono CTA en ZButton y el CTA del vacío, que solo
    // se pinta si la dep de navegación llega.
    expect(view).toContain('tone === "cta"');
    expect(view).toContain("onEmptyCta");
    expect(view).toContain('t("ui.historyEmptyCta"');
    const main = source("ui/main.ts");
    expect(main).toContain("onEmptyCta");
  });

  it("main.ts mounts it and no vanilla history DOM survives", () => {
    const main = source("ui/main.ts");
    expect(main).toContain("mountHistory");
    for (const gone of [
      "history-list",
      "history-detail",
      "history-clear",
      "history-back",
      "history-copy",
      "history-delete",
      "history-empty",
    ]) {
      expect(main, `main.ts: ${gone}`).not.toContain(gone);
    }
    const html = source("index.html");
    expect(html).toContain("pilot-history-view");
    expect(html).not.toContain("history-list");
    expect(html).not.toContain("history-detail");
  });

  it("style.css is gone: no legacy stylesheet survives", () => {
    expect(existsSync(new URL("../ui/style.css", import.meta.url))).toBe(
      false,
    );
  });
});

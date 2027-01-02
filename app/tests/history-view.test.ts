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
    // sube a elevada-2; el texto del detalle se rehunde en el well
    // que es el propio SummaryText (ronda de cierre C1: el pozo
    // vive en el componente compartido, no en un envoltorio).
    expect(view).toContain('fill="var(--card)"');
    expect(view).toContain("exponent={3.8}");
    expect(source("components/summary-text.tsx")).toContain(
      'fill="var(--well)"',
    );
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

  it("the C1 closure round: sheet kicker, device note, ghost trigger and row shadow", () => {
    const view = source("components/history-view.tsx");
    // La hoja anuncia la acción destructiva con su kicker coral y
    // el disparador de vaciar lleva el relleno fantasma por token.
    expect(view).toContain('t("ui.historyClearKicker"');
    expect(view).toContain("text-destructive");
    expect(view).toContain('fill="var(--fill-ghost)"');
    // Con la lista vacía, la nota de dispositivo sustituye al chip
    // contador en la cabecera.
    expect(view).toContain('t("ui.historyOnDevice"');
    // La sombra card-l de las filas (solo claro) la gobierna el
    // token --row-shadow sobre el envoltorio, no el motor.
    expect(view).toContain("drop-shadow(var(--row-shadow))");
    const css = source("ui/tailwind.css");
    expect(css).toContain("--fill-ghost: rgb(255 255 255 / 0.03)");
    expect(css).toContain("--row-shadow: 0 2px 2.5px rgb(16 32 24 / 0.06)");
  });

  it("the C3 closure round: compact counter chip, hidden note and the row play badge", () => {
    const view = source("components/history-view.tsx");
    // Marco 13: bajo md el chip contador enseña solo la cifra y el
    // texto completo vive desde md; la nota de dispositivo no se
    // pinta bajo md.
    expect(view).toContain("tabular-nums md:hidden");
    expect(view).toContain("hidden tabular-nums md:inline");
    expect(view).toContain("hidden shrink-0 text-xs text-muted-foreground md:block");
    // La insignia de play de las filas vive solo en md+ y el
    // recorte Lamé lo lleva el envoltorio, no la imagen.
    expect(view).toContain("bg-[rgba(11,14,19,0.72)]");
    expect(view).toContain("md:grid");
    const stories = source("components/history-view.stories.tsx");
    // La story del vacío pasa la dep del CTA: el catálogo enseña
    // el estado vacío real, con su botón.
    expect(stories).toContain("onEmptyCta: noop");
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

// Settings view invariants (P6): the view and its store live on the
// new stack — the store is recreated over the same platform layer
// with the same key and formats, the view is a house React component
// hosting the house language menu, and no vanilla settings DOM
// survives in main.ts or index.html (the legacy stylesheet itself
// is gone since P7.1).

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

describe("settings view — new stack", () => {
  it("the view speaks the frozen i18n texts and hosts the house language menu", () => {
    const view = source("components/settings-view.tsx");
    for (const key of [
      "ui.navSettings",
      "ui.settingsTitle",
      "ui.settingsGroupCredentials",
      "ui.settingsGroupPreferences",
      "ui.ngEmail",
      "ui.ngPassword",
      "ui.geminiKey",
      "ui.language",
      "ui.saveSettings",
      "ui.settingsHint",
    ]) {
      expect(view, `settings-view.tsx: ${key}`).toContain(`t("${key}"`);
    }
    expect(view).toContain("LanguageMenu");
    // Rediseño Wonder (R6): las tarjetas son monolitos Lamé del
    // motor (Squircle), ya no el primitivo Card.
    expect(view).toContain("Squircle");
  });

  it("the field labels wear the preview recipe: 11px, weight 600 (C3)", () => {
    // La preview aprobada pinta las etiquetas de Ajustes como un
    // div .t-sm (11 px) con font-weight:600 en línea; la regla
    // label{font-size:13px} que la primera ronda de C3 citaba no
    // existe en la preview (era .stage-label, de la mesa de
    // revisión). El crítico fresco lo cazó y la ronda de arreglos
    // lo deja en el valor verdadero.
    const view = source("components/settings-view.tsx");
    expect(view).toContain('FIELD_LABEL = "text-[11px] leading-none font-semibold"');
  });

  it("main.ts mounts it and no vanilla settings DOM survives", () => {
    const main = source("ui/main.ts");
    expect(main).toContain("mountSettings");
    for (const gone of [
      "settings-form",
      "ng-email",
      "ng-password",
      "gemini-key",
      "group-credentials-label",
      "group-preferences-label",
      "save-settings",
      "settings-hint",
      "pilot-language",
    ]) {
      expect(main, `main.ts: ${gone}`).not.toContain(gone);
    }
    const html = source("index.html");
    expect(html).toContain("pilot-settings-view");
    expect(html).not.toContain("settings-form");
    expect(html).not.toContain("pilot-language");
  });

  it("style.css is gone: no legacy stylesheet survives", () => {
    expect(existsSync(new URL("../ui/style.css", import.meta.url))).toBe(
      false,
    );
  });
});

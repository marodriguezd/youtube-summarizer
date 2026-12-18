// Settings view invariants (P6): the view and its store live on the
// new stack — the store is recreated over the same platform layer
// with the same key and formats, the view is a house React component
// hosting the house language menu, and no vanilla settings DOM
// survives in main.ts, index.html or style.css.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

describe("settings view — new stack", () => {
  it("the view speaks the frozen i18n texts and hosts the house language menu", () => {
    const view = source("components/settings-view.tsx");
    for (const key of [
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
    expect(view).toContain("Card");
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

  it("style.css drops the vanilla settings group rules", () => {
    const css = source("ui/style.css");
    for (const gone of [".group", "#settings-form"]) {
      expect(css, `style.css: ${gone}`).not.toContain(gone);
    }
  });
});

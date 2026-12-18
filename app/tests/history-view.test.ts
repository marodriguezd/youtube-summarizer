// History view invariants (P5): the view and its store live on the
// new stack — the store is recreated over the same platform layer
// with the same key, limit and entry format, the view is a house
// React component, and no vanilla history DOM survives in main.ts,
// index.html or style.css.

import { readFileSync } from "node:fs";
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
      "ui.back",
    ]) {
      expect(view, `history-view.tsx: ${key}`).toContain(`t("${key}"`);
    }
    expect(view).toContain("pyLen");
    expect(view).toContain("Badge");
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

  it("style.css drops the vanilla history rules", () => {
    const css = source("ui/style.css");
    for (const gone of [".history-item", "#history-list", "#history-detail"]) {
      expect(css, `style.css: ${gone}`).not.toContain(gone);
    }
  });
});

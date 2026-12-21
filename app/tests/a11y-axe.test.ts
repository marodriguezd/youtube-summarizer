// @vitest-environment happy-dom
// Automated accessibility testing in the gate (fase 4, wcag B-7):
// the vendored wcag-audit-patterns skill (references/details.md,
// "Automated Testing") prescribes an axe-core audit in the test
// suite. Until now the suite only pinned a11y invariants by hand
// (aria attributes in rendered markup, source-level checks); this
// file runs the actual axe rule engine (WCAG 2 A/AA tags) over the
// rendered markup of the three views and the navigation bar.
//
// How it fits this repo's way of testing: the views are rendered
// with renderToStaticMarkup, exactly like the other view tests, and
// the markup is mounted into a DOM only inside this file — the
// @vitest-environment docblock above confines happy-dom to this
// test; the rest of the suite keeps running on the node environment
// pinned in vite.config.ts. happy-dom is the lightest DOM that runs
// axe-core reliably here; no jsdom for the whole suite.
//
// Known blind spot, by construction: axe cannot compute contrast
// over static markup without real CSS, so color-contrast lands in
// "incomplete", never in violations. The Verdigrís border/focus
// contrast findings (wcag B-3/B-4) stay covered by the manual ratio
// audit, not by this gate — this file does not claim otherwise.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import axe, { type Result } from "axe-core";
import { Clapperboard, History, Settings } from "lucide-react";

import { FleetNavBar } from "../components/nav/FleetNavBar";
import { FleetNavRail } from "../components/nav/FleetNavRail";
import { HistoryView } from "../components/history-view";
import { SettingsView } from "../components/settings-view";
import { SummarizeView } from "../components/summarize-view";
import type { HistoryEntry } from "../ui/history";
import { DEFAULT_SETTINGS } from "../ui/settings";

const noop = (): void => {};

const entry: HistoryEntry = {
  id: "dQw4w9WgXcQ",
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  videoId: "dQw4w9WgXcQ",
  createdAt: "2026-12-20T10:00:00.000Z",
  summary: "**Título del vídeo**\nResumen de ejemplo.",
};

const summarizeDeps = {
  getSettings: () => DEFAULT_SETTINGS,
  createHttp: async (): Promise<never> => {
    throw new Error("createHttp is not exercised by a static render");
  },
  onBeforeRun: noop,
  onSaved: noop,
  onHaptic: noop,
  onStatus: noop,
  onWorkingChange: noop,
};

const historyDeps = {
  onRemove: noop,
  onClear: noop,
  notifyStatus: noop,
  onHaptic: noop,
};

const renderSummarize = (latest: HistoryEntry | null): string =>
  renderToStaticMarkup(
    createElement(SummarizeView, { lang: "es", latest, ...summarizeDeps }),
  );

const renderHistory = (entries: HistoryEntry[]): string =>
  renderToStaticMarkup(
    createElement(HistoryView, { lang: "es", entries, ...historyDeps }),
  );

const renderSettings = (): string =>
  renderToStaticMarkup(
    createElement(SettingsView, {
      lang: "es",
      settings: DEFAULT_SETTINGS,
      formRef: { current: { ...DEFAULT_SETTINGS } },
      onSave: noop,
      onLanguageSelect: noop,
      onHaptic: noop,
    }),
  );

const NAV_ITEMS = [
  { id: "summarize", label: "Resumir", icon: Clapperboard },
  { id: "history", label: "Historial", icon: History },
  { id: "settings", label: "Ajustes", icon: Settings },
];

const renderBar = (): string =>
  renderToStaticMarkup(
    createElement(FleetNavBar, {
      items: NAV_ITEMS,
      activeId: "summarize",
      onSelect: noop,
      ariaLabel: "Navegación principal",
    }),
  );

// The desktop rail is audited on its own markup, like the bar:
// in the live app the two presentations never expose two nav
// landmarks at once (responsive display:none), so there is no
// combined-DOM audit to run — each presentation must be clean
// by itself.
const renderRail = (): string =>
  renderToStaticMarkup(
    createElement(FleetNavRail, {
      items: NAV_ITEMS,
      activeId: "summarize",
      onSelect: noop,
      ariaLabel: "Navegación principal",
    }),
  );

/** Mounts the markup in this file's DOM and runs the axe WCAG 2 A/AA rules. */
async function audit(html: string): Promise<Result[]> {
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  try {
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
    });
    return results.violations;
  } finally {
    container.remove();
  }
}

const describeViolations = (violations: Result[]): string =>
  violations
    .map(
      (v) =>
        `${v.id} (${v.impact ?? "sin impacto"}): ${v.nodes
          .map((n) => n.html)
          .join(" | ")}`,
    )
    .join("\n");

async function expectAccessible(html: string): Promise<void> {
  const violations = await audit(html);
  expect(violations, describeViolations(violations)).toEqual([]);
}

describe("axe-core — rendered markup of views and bar (wcag2a / wcag2aa)", () => {
  it("the engine bites: known-bad markup produces violations", async () => {
    const violations = await audit(
      '<button type="button"></button><img src="x.png"><input type="text">',
    );
    expect(violations.map((v) => v.id)).toEqual(
      expect.arrayContaining(["button-name", "image-alt", "label"]),
    );
  });

  it("summarize view, initial state", async () => {
    await expectAccessible(renderSummarize(null));
  });

  it("summarize view, with the latest summary card", async () => {
    await expectAccessible(renderSummarize(entry));
  });

  it("history view, empty", async () => {
    await expectAccessible(renderHistory([]));
  });

  it("history view, with entries", async () => {
    await expectAccessible(renderHistory([entry]));
  });

  it("settings view", async () => {
    await expectAccessible(renderSettings());
  });

  it("fleet navigation bar", async () => {
    await expectAccessible(renderBar());
  });

  it("fleet navigation rail (desktop presentation)", async () => {
    await expectAccessible(renderRail());
  });
});

// Heading hierarchy invariants (fase 4, wcag B-2): the vendored
// wcag-audit-patterns skill (references/details.md, "Visual heading
// not marked up as a real heading", WCAG 1.3.1) prescribes that text
// functioning as a section heading be exposed as a real heading. The
// audit found the settings group titles, the history header and the
// latest-summary card title rendered as <span>/<div> (CardTitle's
// default element). The fixed hierarchy for this switched-view SPA:
// one h1 (the app title in pilot.tsx) and every section title an h2,
// no skipped levels. Field labels are labels, not headings, and stay
// out of this invariant. Rendered with renderToStaticMarkup, like
// the other view tests.

import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HistoryView } from "../components/history-view";
import { SettingsView } from "../components/settings-view";
import { SummarizeView } from "../components/summarize-view";
import { CardTitle } from "../components/ui/card";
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

const count = (html: string, re: RegExp): number =>
  (html.match(re) ?? []).length;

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

const renderHistory = (): string =>
  renderToStaticMarkup(
    createElement(HistoryView, {
      lang: "es",
      entries: [entry],
      onRemove: noop,
      onClear: noop,
      notifyStatus: noop,
      onHaptic: noop,
    }),
  );

const renderSummarize = (latest: HistoryEntry | null): string =>
  renderToStaticMarkup(
    createElement(SummarizeView, {
      lang: "es",
      latest,
      getSettings: () => DEFAULT_SETTINGS,
      createHttp: async (): Promise<never> => {
        throw new Error("createHttp is not exercised by a static render");
      },
      onBeforeRun: noop,
      onSaved: noop,
      onHaptic: noop,
      onStatus: noop,
      onWorkingChange: noop,
    }),
  );

describe("heading hierarchy — section titles are real h2 headings", () => {
  it("the app has exactly one h1: the app title in pilot.tsx", () => {
    const pilot = readFileSync(
      new URL("../ui/pilot.tsx", import.meta.url),
      "utf-8",
    );
    expect(count(pilot, /<h1[\s>]/g)).toBe(1);
    for (const view of ["settings-view", "history-view", "summarize-view"]) {
      const src = readFileSync(
        new URL(`../components/${view}.tsx`, import.meta.url),
        "utf-8",
      );
      expect(src, view).not.toContain("<h1");
    }
  });

  it("the pilot header has two presentations and only the desktop slab carries the h1", () => {
    // Contrato del cierre visual C3 (marcos 12/13 de la preview):
    // bajo md la cabecera es una fila de marca compacta sin losa ni
    // pastilla (md:hidden) y la losa de cristal vive desde md
    // (hidden md:block); el título de la fila móvil es texto, no un
    // segundo h1 — el invariante de arriba sigue en pie.
    const pilot = readFileSync(
      new URL("../ui/pilot.tsx", import.meta.url),
      "utf-8",
    );
    expect(pilot).toContain("md:hidden");
    expect(pilot).toContain("hidden md:block");
    expect(pilot).toContain('variant="header"');
  });

  it("settings: the view title and both group titles are h2, no other headings", () => {
    // Rediseño Wonder (R6): la vista gana cabecera propia (titular
    // Syne) y las tarjetas pasan a monolitos Lamé, así que los
    // títulos de grupo ya no llevan data-slot de CardTitle: el
    // contrato es tres h2 — titular de la vista y los dos grupos —
    // sin saltos de nivel.
    const html = renderSettings();
    expect(count(html, /<h2[\s>]/g)).toBe(3);
    expect(html).toMatch(/<h2[^>]*>Credenciales e idioma<\/h2>/);
    expect(html).toMatch(/<h2[^>]*>Credenciales<\/h2>/);
    expect(html).toMatch(/<h2[^>]*>Preferencias<\/h2>/);
    expect(html).not.toMatch(/<h[13456][\s>]/);
  });

  it("history: the view header is a single h2", () => {
    const html = renderHistory();
    expect(count(html, /<h2[\s>]/g)).toBe(1);
    // El titular Syne de la gramática Wonder (ui.historyTitle); el
    // kicker con la etiqueta de navegación no es un encabezado.
    expect(html).toMatch(/<h2[^>]*>Tus resúmenes<\/h2>/);
    expect(html).not.toMatch(/<h[13456][\s>]/);
  });

  it("summarize: the view title and the latest card's video title are h2", () => {
    // Contrato del rediseño Wonder (2 ene 2027): la cabecera de
    // vista titula con un h2 en Syne («Pega un enlace y resume») y
    // en cada tarjeta el título del vídeo es el h2 — la etiqueta de
    // la tarjeta («Resumen» / «Último resumen») es un kicker, no un
    // titular. Antes la tarjeta del último era el único h2 de la
    // vista y lo vestía CardTitle (data-slot="card-title"); las
    // tarjetas ahora las dibuja el motor Lamé y ese slot ya no
    // existe en esta vista.
    const html = renderSummarize(entry);
    expect(count(html, /<h2[\s>]/g)).toBe(2);
    expect(html).toMatch(/<h2[^>]*>Pega un enlace y resume<\/h2>/);
    expect(html).toMatch(/<h2[^>]*>Título del vídeo<\/h2>/);
    expect(html).not.toMatch(/<h[13456][\s>]/);
  });

  it("summarize without latest or result renders only the view title", () => {
    const html = renderSummarize(null);
    expect(count(html, /<h2[\s>]/g)).toBe(1);
    expect(html).toMatch(/<h2[^>]*>Pega un enlace y resume<\/h2>/);
    expect(html).not.toMatch(/<h[13456][\s>]/);
  });

  it("CardTitle renders a div by default and the child element with asChild", () => {
    const plain = renderToStaticMarkup(createElement(CardTitle, null, "X"));
    expect(plain).toMatch(/^<div data-slot="card-title"/);
    const asHeading = renderToStaticMarkup(
      createElement(
        CardTitle,
        { asChild: true },
        createElement("h2", null, "X"),
      ),
    );
    expect(asHeading).toMatch(/^<h2 data-slot="card-title"/);
  });
});

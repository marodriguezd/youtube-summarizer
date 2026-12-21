// FleetNavBar adoption (PR #75): the bar is the fleet's canonical
// navigation module, copied verbatim from Zen into
// components/nav/FleetNavBar.tsx, and ui/pilot.tsx is its thin
// adapter — our three destinations, our Verdigrís tokens handed over
// through the module's --fleetnav-* variables. Since the responsive
// adoption (21 dic 2026) the pilot passes hideFromMd: from md the
// bar yields to the app's own desktop rail (FleetNavRail, tested in
// fleet-nav-rail.test.ts), the canonical pattern Zen already used.
// The old house TabBar (Radix Tabs + travelling pill) is gone.

import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Clapperboard, History, Settings } from "lucide-react";

import {
  FleetNavBar,
  type FleetNavItem,
} from "../components/nav/FleetNavBar";

const ITEMS: FleetNavItem[] = [
  { id: "summarize", label: "Resumir", icon: Clapperboard },
  { id: "history", label: "Historial", icon: History },
  { id: "settings", label: "Ajustes", icon: Settings },
];

const renderBar = (hideFromMd?: boolean): string =>
  renderToStaticMarkup(
    createElement(FleetNavBar, {
      items: ITEMS,
      activeId: "history",
      onSelect: () => {},
      ariaLabel: "Navegación principal",
      ...(hideFromMd === undefined ? {} : { hideFromMd }),
    }),
  );

/** Per-button markup chunks, in render order. */
const buttons = (html: string): string[] => html.split("<button").slice(1);

const source = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

describe("FleetNavBar — canonical contract", () => {
  it("renders a labelled nav with one button per item", () => {
    const html = renderBar();
    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Navegación principal"');
    expect(buttons(html)).toHaveLength(3);
    for (const label of ["Resumir", "Historial", "Ajustes"]) {
      expect(html).toContain(`aria-label="${label}"`);
      expect(html).toContain(`>${label}</span>`);
    }
  });

  it("paints only the active item with the selected vars and aria-current", () => {
    const chunks = buttons(renderBar());
    const active = chunks.find((c) => c.includes('aria-current="page"'));
    expect(active).toBeDefined();
    expect(active).toContain("Historial");
    expect(active).toContain(
      "background-color:var(--fleetnav-selected-bg, #295017)",
    );
    expect(active).toContain("color:var(--fleetnav-selected-fg, #C0F0A5)");
    for (const chunk of chunks.filter((c) => c !== active)) {
      expect(chunk).not.toContain("aria-current");
      expect(chunk).toContain("color:var(--fleetnav-fg, #C4C5D6)");
      expect(chunk).not.toContain(
        "background-color:var(--fleetnav-selected-bg",
      );
    }
    expect(
      chunks.filter((c) => c.includes('aria-current="page"')),
    ).toHaveLength(1);
  });

  it("the selected block fills its segment, with the module's geometry", () => {
    const html = renderBar();
    const nav = html.slice(0, html.indexOf("<button"));
    expect(nav).toContain("rounded-[1.5rem]");
    expect(nav).toContain("max-w-[480px]");
    expect(nav).toContain("backdrop-blur-xl");
    for (const chunk of buttons(html)) {
      expect(chunk).toContain("flex-1");
      expect(chunk).toContain("rounded-[1rem]");
    }
  });

  it("never hides by default; hides from md only when asked", () => {
    expect(renderBar()).not.toContain("md:hidden");
    expect(renderBar(true)).toContain("md:hidden");
  });
});

describe("FleetNavBar — the pilot adapter", () => {
  it("wires items, activeId and onSelect to the existing navigation", () => {
    const pilot = source("ui/pilot.tsx");
    expect(pilot).toContain("FleetNavBar");
    expect(pilot).toContain("activeId={nav.view}");
    expect(pilot).toContain("onSelect");
    expect(pilot).toContain("onNavigate(view)");
    const jsx = pilot.slice(
      pilot.indexOf("<FleetNavBar"),
      pilot.indexOf("/>", pilot.indexOf("<FleetNavBar")),
    );
    // Responsive adoption: from md the bar hides and the app's
    // rail takes over (fleet-nav-rail.test.ts covers the rail).
    expect(jsx).toContain("hideFromMd");
  });

  it("hands the module our theme tokens through the --fleetnav-* vars", () => {
    const pilot = source("ui/pilot.tsx");
    expect(pilot).toContain(
      '"--fleetnav-surface": "color-mix(in srgb, var(--bar) 82%, transparent)"',
    );
    expect(pilot).toContain('"--fleetnav-border": "var(--border)"');
    expect(pilot).toContain('"--fleetnav-selected-bg": "var(--accent)"');
    expect(pilot).toContain(
      '"--fleetnav-selected-fg": "var(--accent-foreground)"',
    );
    expect(pilot).toContain('"--fleetnav-fg": "var(--muted-foreground)"');
  });

  it("the aria label comes from i18n and the old house bar is gone", () => {
    const main = source("ui/main.ts");
    expect(main).toContain('t("ui.navMain", lang)');
    expect(main).not.toContain("components/tab-bar");
    expect(
      existsSync(new URL("../components/tab-bar.tsx", import.meta.url)),
    ).toBe(false);
    expect(
      existsSync(
        new URL("../components/nav/FleetNavBar.tsx", import.meta.url),
      ),
    ).toBe(true);
  });
});

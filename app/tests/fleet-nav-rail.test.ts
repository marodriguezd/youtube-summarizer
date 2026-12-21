// FleetNavRail — the desktop presentation of the app's navigation
// (responsive adoption, decisión de Miguel 21 dic 2026): from the md
// breakpoint the floating bar (canonical FleetNavBar with
// hideFromMd) yields to this left rail, an app-owned composition in
// components/nav/FleetNavRail.tsx — the canonical module is not
// edited, exactly as in Zen, where the desktop navigation also lives
// app-side. Same destinations, same --fleetnav-* tokens, same
// onSelect path through ui/pilot.tsx; one navigation, two
// presentations, one accessible name (the hidden presentation is
// display:none, so only one nav landmark is ever exposed).

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Clapperboard, History, Settings } from "lucide-react";

import type { FleetNavItem } from "../components/nav/FleetNavBar";
import { FleetNavRail } from "../components/nav/FleetNavRail";

const ITEMS: FleetNavItem[] = [
  { id: "summarize", label: "Resumir", icon: Clapperboard },
  { id: "history", label: "Historial", icon: History },
  { id: "settings", label: "Ajustes", icon: Settings },
];

const renderRail = (): string =>
  renderToStaticMarkup(
    createElement(FleetNavRail, {
      items: ITEMS,
      activeId: "history",
      onSelect: () => {},
      ariaLabel: "Navegación principal",
    }),
  );

/** Per-button markup chunks, in render order. */
const buttons = (html: string): string[] => html.split("<button").slice(1);

const source = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

describe("FleetNavRail — the desktop presentation", () => {
  it("renders a labelled nav with one button per item", () => {
    const html = renderRail();
    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Navegación principal"');
    expect(buttons(html)).toHaveLength(3);
    for (const label of ["Resumir", "Historial", "Ajustes"]) {
      expect(html).toContain(`aria-label="${label}"`);
      expect(html).toContain(`>${label}</span>`);
    }
  });

  it("paints only the active item with the selected vars and aria-current", () => {
    const chunks = buttons(renderRail());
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

  it("is a full-height left glass slab, hidden below md", () => {
    const html = renderRail();
    const nav = html.slice(0, html.indexOf("<button"));
    // The bar's glass, transposed: fixed at the left, detached from
    // the top/bottom/left edges, same radius, border and frost.
    expect(nav).toContain("fixed");
    expect(nav).toContain("left-[calc(0.75rem");
    expect(nav).toContain("top-[calc(0.75rem");
    expect(nav).toContain("bottom-[calc(0.75rem");
    expect(nav).toContain("flex-col");
    expect(nav).toContain("rounded-[1.5rem]");
    expect(nav).toContain("backdrop-blur-xl");
    // Only from md up: below md the floating bar is the navigation.
    expect(nav).toContain("hidden");
    expect(nav).toContain("md:flex");
    for (const chunk of buttons(html)) {
      // Each destination fills the column width with its squircle.
      expect(chunk).toContain("w-full");
      expect(chunk).toContain("rounded-[1rem]");
    }
  });

  it("focus ring is the house --ring token, not the selection color", () => {
    // Decisión de Miguel (wcag B-4): el foco de la navegación usa
    // --ring; el rail nace ya con ese anillo.
    for (const chunk of buttons(renderRail())) {
      expect(chunk).toContain(
        "focus-visible:[outline-color:var(--ring)]",
      );
      expect(chunk).not.toContain(
        "outline-color:var(--fleetnav-selected-bg",
      );
    }
  });
});

describe("FleetNavRail — the pilot adapter", () => {
  it("the pilot mounts bar and rail on the same wiring", () => {
    const pilot = source("ui/pilot.tsx");
    expect(pilot).toContain("FleetNavRail");
    const railJsx = pilot.slice(
      pilot.indexOf("<FleetNavRail"),
      pilot.indexOf("/>", pilot.indexOf("<FleetNavRail")),
    );
    expect(railJsx).toContain("items={items}");
    expect(railJsx).toContain("activeId={nav.view}");
    expect(railJsx).toContain("onSelect={onSelect}");
    expect(railJsx).toContain("ariaLabel={nav.ariaLabel}");
  });

  it("the layout reserves the rail's strip from md in index.html", () => {
    const html = source("index.html");
    // Rail right edge: 0.75rem margin + 5.75rem width = 6.5rem;
    // the body offset leaves 1rem of air (7.5rem) so neither the
    // header band nor the content ever passes under the rail.
    expect(html).toContain('class="md:pl-[7.5rem]"');
  });
});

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

  it("is a compact left glass slab, vertically centered, hidden below md", () => {
    const html = renderRail();
    const nav = html.slice(0, html.indexOf("<button"));
    // The bar transposed, not a sidebar: fixed at the left with the
    // bar's 0.75rem detachment, vertically centered like the bar is
    // horizontally (mx-auto), and only as tall as its destinations —
    // no top/bottom anchoring stretching it full-height.
    expect(nav).toContain("fixed");
    expect(nav).toContain("left-[calc(0.75rem");
    expect(nav).toContain("top-1/2");
    expect(nav).toContain("-translate-y-1/2");
    expect(nav).not.toContain("bottom-[calc(0.75rem");
    expect(nav).not.toContain("top-[calc(0.75rem");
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

  it("the glass is the house Frosted Glass, more open than the bar's", () => {
    // Corrección de Miguel (21 dic 2026): el rail no hereda la
    // superficie casi sólida de la barra (--bar al 82 %, pensada
    // para fondo plano) — lleva la suya, abierta (--bar al 55 %),
    // con la saturación de la cabecera y los menús, para que lo
    // que pasa detrás se vislumbre sin diferenciarse.
    const html = renderRail();
    const nav = html.slice(0, html.indexOf("<button"));
    expect(nav).toContain(
      "background-color:var(--fleetnav-rail-surface, rgb(36 40 43 / 0.55))",
    );
    expect(nav).toContain("backdrop-saturate-[1.4]");
    const pilot = source("ui/pilot.tsx");
    expect(pilot).toContain(
      '"--fleetnav-rail-surface":\n    "color-mix(in srgb, var(--bar) 55%, transparent)"',
    );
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

  it("the layout reserves the rail's strip only where the column would reach it", () => {
    const html = source("index.html");
    // Rail right edge: 0.75rem margin + 5.75rem width = 6.5rem.
    // The centered 44rem column clears the rail by itself from
    // ~912px up, and below 880px it would slide under the slab —
    // so the full reservation (7.5rem) lives only under 880px.
    // Between 880 and ~912px the column box reaches the slab's
    // edge and the cards pass 8px from the glass when scrolling
    // — the closest content ever gets — without sliding under
    // it; no text ever reaches it: card text sits 2rem inside
    // the column edge, always ≥1rem clear of the rail.
    expect(html).toContain('class="md:max-[879px]:pl-[7.5rem]"');
  });
});

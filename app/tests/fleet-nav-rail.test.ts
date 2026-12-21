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
    expect(nav).toContain("backdrop-blur-[32px]");
    // Only from md up: below md the floating bar is the navigation.
    expect(nav).toContain("hidden");
    expect(nav).toContain("md:flex");
    for (const chunk of buttons(html)) {
      // Each destination fills the column width with its squircle.
      expect(chunk).toContain("w-full");
      expect(chunk).toContain("rounded-[1rem]");
    }
  });

  it("the glass is Mountain's measured recipe, not an imitation", () => {
    // Corrección de Miguel (21 dic 2026): la primera receta
    // (--bar al 55 %, blur 24, saturate 1.4) se leía sólida —
    // «no se ve la transparencia». La que manda es la MEDIDA de
    // Project Mountain (su skill mountain-frosted-glass,
    // references/glass-parameters.md, y su
    // lib/core/theme/frosted_glass_theme.dart): tinte =
    // superficie + primario (0,08 oscuro / 0,04 claro) a
    // opacidad 0,60/0,76, borde especular en degradado y
    // ruido sobre el tinte. El blur es sigma 32
    // (blurSigmaHigh): la única desviación, declarada en el
    // componente — con el 20 de su rail el esmerilado no se
    // leía en la escena de contraste de esta app.
    const html = renderRail();
    const nav = html.slice(0, html.indexOf("<button"));
    // Las capas, en el estilo del componente: ruido y tinte en
    // padding-box, degradado especular en border-box.
    expect(nav).toContain("var(--glass-noise-image) padding-box");
    expect(nav).toContain(
      "var(--fleetnav-rail-surface, rgb(37 42 43 / 0.6))",
    );
    expect(nav).toContain(
      "linear-gradient(to bottom right, var(--glass-border-start, rgb(255 255 255 / 0.22)), var(--glass-border-end, rgb(186 186 194 / 0.08))) border-box",
    );
    expect(nav).toContain("border:1px solid transparent");
    // Blur sigma 32 (blurSigmaHigh de Mountain) y sin
    // saturación (su receta no la lleva; el 1.4 de la cabecera
    // era la desviación).
    expect(nav).toContain("backdrop-blur-[32px]");
    expect(nav).not.toContain("backdrop-saturate");
    // La receta por esquema vive en tailwind.css, no en el
    // piloto: oscuro 8 %/0,60 y borde 0,22 → 0,08; claro
    // 4 %/0,76 y borde 0,85 → 0,34.
    const css = source("ui/tailwind.css");
    expect(css).toContain(
      "color-mix(in srgb, color-mix(in srgb, var(--primary) 8%, var(--card)) 60%, transparent)",
    );
    expect(css).toContain(
      "color-mix(in srgb, color-mix(in srgb, var(--primary) 4%, var(--card)) 76%, transparent)",
    );
    expect(css).toContain("--glass-border-start: rgb(255 255 255 / 0.22)");
    expect(css).toContain("--glass-border-end: rgb(186 186 194 / 0.08)");
    expect(css).toContain("--glass-border-start: rgb(255 255 255 / 0.85)");
    expect(css).toContain(
      "--glass-border-end: color-mix(in srgb, var(--border) 34%, transparent)",
    );
    const pilot = source("ui/pilot.tsx");
    expect(pilot).not.toContain('"--fleetnav-rail-surface":');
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

  it("the layout reserves nothing: the column slides under the glass", () => {
    const html = source("index.html");
    // Efecto Mountain completo (decisión de Miguel, 21 dic 2026):
    // la reserva desaparece en todos los anchos — el <body> no
    // lleva clase de desplazamiento y la columna centrada ocupa
    // su ancho natural en todo el escritorio, deslizándose bajo
    // la losa al hacer scroll (la cabecera, igual). El precio
    // aceptado va declarado en el comentario de index.html:
    // texto tras el vidrio mientras se mueve, nunca legible a
    // través del esmerilado.
    expect(html).toContain("<body>");
    expect(html).not.toContain("pl-[7.5rem]");
    expect(html).not.toContain("max-[879px]");
  });
});

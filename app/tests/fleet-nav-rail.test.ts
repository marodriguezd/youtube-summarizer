// FleetNavRail — la presentación de escritorio de la navegación,
// rehecha con el rediseño Wonder (ficha del 2 ene 2027, aprobada por
// Miguel): desde md la barra flotante (módulo canónico FleetNavBar
// con hideFromMd, que no se edita) cede el sitio a la columna de
// cristal de Zen — 92 px a altura completa con el asiento g-nav del
// motor Lamé, la marca arriba y destinos de 60×54 con la pastilla
// viajera Lamé (r16·n3.7) como capa separada. Una sola navegación,
// dos presentaciones, un solo nombre accesible (la oculta es
// display:none y sale del árbol).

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
  it("renders a labelled nav with one button per item, plus the brand mark", () => {
    const html = renderRail();
    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Navegación principal"');
    expect(buttons(html)).toHaveLength(3);
    for (const label of ["Resumir", "Historial", "Ajustes"]) {
      expect(html).toContain(`aria-label="${label}"`);
      expect(html).toContain(`>${label}</span>`);
    }
    // La marca va arriba de la columna (su pastilla Lamé con el play).
    expect(html.indexOf("M8 7.4v9.2L15.6 12z")).toBeGreaterThan(-1);
    expect(html.indexOf("M8 7.4v9.2L15.6 12z")).toBeLessThan(
      html.indexOf("<button"),
    );
  });

  it("the travelling pill is its own layer over the active item; buttons paint no background", () => {
    const html = renderRail();
    // Historial es el índice 1: la pastilla viaja a 54 + 10 = 64 px.
    expect(html).toContain("translateY(64px)");
    expect(html).toContain('aria-hidden="true"');
    const chunks = buttons(html);
    const active = chunks.find((c) => c.includes('aria-current="page"'));
    expect(active).toBeDefined();
    expect(active).toContain("Historial");
    expect(active).toContain("color:var(--accent-foreground)");
    for (const chunk of chunks.filter((c) => c !== active)) {
      expect(chunk).not.toContain("aria-current");
      expect(chunk).toContain("color:var(--muted-foreground)");
    }
    expect(
      chunks.filter((c) => c.includes('aria-current="page"')),
    ).toHaveLength(1);
    // Ningún botón pinta fondo: la pastilla es la única superficie.
    for (const chunk of chunks) {
      expect(chunk).not.toContain("background");
    }
  });

  it("is a full-height glass column of 92px, hidden below md", () => {
    const html = renderRail();
    const nav = html.slice(0, html.indexOf("<button"));
    expect(nav).toContain("fixed");
    expect(nav).toContain("top-3");
    expect(nav).toContain("bottom-3");
    expect(nav).toContain("left-3");
    expect(nav).toContain("w-[92px]");
    expect(nav).toContain("hidden");
    expect(nav).toContain("md:block");
    // El asiento de cristal g-nav del motor (su clase de fondo).
    expect(html).toContain("glass-bg-nav");
    // Destinos de 60×54, la geometría de la ficha.
    for (const chunk of buttons(html)) {
      expect(chunk).toContain("h-[54px]");
      expect(chunk).toContain("w-[60px]");
    }
  });

  it("the glass is Zen's seat, and Mountain's rail recipe is gone", () => {
    const rail = source("components/nav/FleetNavRail.tsx");
    expect(rail).toContain("GlassSquircle");
    expect(rail).toContain('variant="nav"');
    expect(rail).toContain("PILL_FILL");
    const css = source("ui/tailwind.css");
    expect(css).toContain("--glass-nav:");
    // La receta de la losa de diciembre (tinte con ruido y borde
    // especular en capas) ya no vive en ningún sitio.
    expect(css).not.toContain("--fleetnav-rail-surface");
    expect(css).not.toContain("--glass-noise-image");
    expect(css).not.toContain("--glass-border-start");
    expect(rail).not.toContain("glass-noise");
    expect(rail).not.toContain("backdrop-blur-[32px]");
  });

  it("corner-shape writes half the Lamé exponent (auditoría geométrica, 2 ene 2027)", () => {
    // El parámetro de superellipse() NO es el exponente de Lamé:
    // la curva CSS se define con exponente 2k, así que se escribe
    // la mitad (n3.7 → 1.85; chips n3.6 → 1.8). Medido en píxel:
    // 1.85 → cruce diagonal 3,30 px contra la teoría 3,38 a
    // r14·n3.7; 3.7 → 0,94 px (esquina casi cuadrada).
    const css = source("ui/tailwind.css");
    expect(css).toContain("corner-shape: superellipse(1.85)");
    expect(css).toContain("corner-shape: superellipse(1.8)");
    expect(css).not.toContain("corner-shape: superellipse(3.7)");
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

  it("from md the layout clears the rail's strip for header and column", () => {
    const html = source("index.html");
    // Rediseño Wonder (2 ene 2027): la columna ya no se desliza bajo
    // el rail — la cabecera y el envoltorio de la columna reservan
    // la franja del rail desde md (7,25rem = 92px + márgenes), como
    // en la preview aprobada. Sustituye a la doctrina de la losa
    // compacta del 21 dic 2026.
    expect(html).toContain("md:pl-[7.25rem]");
    expect(html).toContain('class="md:pl-[7.25rem]"');
  });
});

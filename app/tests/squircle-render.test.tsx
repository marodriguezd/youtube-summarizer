// @vitest-environment happy-dom
// Render del motor Lamé (components/ui/squircle): la silueta se
// dibuja de verdad sobre la caja medida — relleno sólido, degradado
// grad:, trazo en degradado de tres paradas o color único, sombras
// card/card-l — y GlassSquircle recorta su superficie con el camino
// y pinta el borde luminoso. Sin estos renders el primitivo quedaba
// a 0 % de cobertura y la puerta de CI (branches ≥ 69) caía.

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { GlassSquircle, Squircle } from "../components/ui/squircle";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

// happy-dom no hace layout: la caja medida es la que el motor lee
// (offsetWidth/offsetHeight), fijada a un tamaño de botón real.
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => 120,
  });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => 48,
  });
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
});

function mount(node: ReactNode): HTMLDivElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(createElement(() => node)));
  return host;
}

const paths = (el: Element): SVGPathElement[] =>
  Array.from(el.querySelectorAll("path"));

describe("Squircle", () => {
  it("relleno sólido, trazo en degradado de tres paradas y sombra card", () => {
    const el = mount(
      <Squircle
        radius={13}
        exponent={3.7}
        fill="#224434"
        stroke={[
          "rgba(165,212,139,0.44)",
          "rgba(133,215,174,0.16)",
          "rgba(133,215,174,0.16)",
        ]}
        shadow="card"
      >
        Resumir
      </Squircle>,
    );
    const [fillPath, strokePath] = paths(el);
    expect(fillPath?.getAttribute("fill")).toBe("#224434");
    expect(fillPath?.getAttribute("filter")).toContain("url(#sf-");
    expect(fillPath?.getAttribute("d")).toContain("M");
    expect(strokePath?.getAttribute("stroke")).toContain("url(#sg-");
    const stops = el.querySelectorAll("linearGradient stop");
    expect(stops.length).toBe(3);
    expect(el.textContent).toContain("Resumir");
  });

  it("relleno grad: pinta el degradado vertical de dos paradas con sus opacidades", () => {
    const el = mount(
      <Squircle
        radius={16}
        exponent={3.7}
        fill="grad:#2C5642:0.94|#224434:0.98"
        shadow="card-l"
      />,
    );
    const [fillPath] = paths(el);
    expect(fillPath?.getAttribute("fill")).toContain("url(#fg-");
    expect(fillPath?.getAttribute("filter")).toContain("url(#sf-");
    const stops = Array.from(el.querySelectorAll("linearGradient stop"));
    expect(stops.map((s) => (s as SVGStopElement).style.stopOpacity)).toEqual([
      "0.94",
      "0.98",
    ]);
  });

  it("trazo de un solo color: sale sólido con su opacidad, sin degradado", () => {
    const el = mount(
      <Squircle radius={10} exponent={3.6} fill="#1A332C" stroke="rgba(133,215,174,0.36)" />,
    );
    const [, strokePath] = paths(el);
    expect(strokePath?.style.stroke).toBe("rgb(133,215,174)");
    expect(strokePath?.style.strokeOpacity).toBe("0.36");
    expect(el.querySelectorAll("linearGradient").length).toBe(0);
  });

  it("sin relleno ni trazo solo queda el camino de relleno transparente", () => {
    const el = mount(<Squircle radius={16} exponent={3.7} fill="none" />);
    const all = paths(el);
    expect(all.length).toBe(1);
    expect(all[0]?.getAttribute("fill")).toBe("none");
    expect(all[0]?.getAttribute("filter")).toBeNull();
  });

  it("el motor pinta en la capa negativa: bajo todo el contenido", () => {
    // Guarda del bug del cierre visual (PR #154): con el SVG del
    // motor en z-0, su relleno tapaba los hijos <svg> y los nodos
    // de texto (marca sin glifo, pastilla sin texto, CTA sin
    // etiqueta) con el DOM correcto. Los tests de render no pintan
    // píxeles; esta aserción de clase es la guarda barata.
    const el = mount(<Squircle radius={16} exponent={3.7} fill="#224434" />);
    const motor = el.querySelector("svg");
    expect(motor?.getAttribute("class")).toContain("z-[-1]");
  });

  it("la raíz lleva el radio y la corner-shape de su silueta: el contorno de foco sigue la Lamé", () => {
    // La raíz no pinta fondo (lo pinta el SVG), así que el radio y
    // la corner-shape que recibe solo moldean su outline de foco.
    // El parámetro CSS es la mitad del exponente (la curva CSS usa
    // exponente 2k): n3.7 → superellipse(1.85).
    const el = mount(
      <Squircle radius={13} exponent={3.7} fill="#224434">
        Foco
      </Squircle>,
    );
    const rootEl = el.firstElementChild as HTMLElement;
    expect(rootEl.style.borderRadius).toBe("13px");
    // happy-dom no conoce corner-shape como propiedad CSS: React
    // la deja asignada sobre el objeto style y así se comprueba.
    const applied = rootEl.style as unknown as Record<string, string>;
    expect(applied.cornerShape).toBe("superellipse(1.85)");
  });

  it("como botón: el elemento es un BUTTON y conserva el contenido", () => {
    const el = mount(
      <Squircle as="button" type="button" radius={13} exponent={3.7} fill="#224434">
        Guardar
      </Squircle>,
    );
    const btn = el.querySelector("button");
    expect(btn).not.toBeNull();
    expect(btn?.textContent).toContain("Guardar");
    expect(btn?.querySelector("svg")).not.toBeNull();
  });
});

describe("GlassSquircle", () => {
  it("nav: superficie con el tinte del asiento, blur 18 y borde luminoso recortado por el camino", () => {
    const el = mount(
      <GlassSquircle variant="nav">
        <span>destinos</span>
      </GlassSquircle>,
    );
    const surface = el.firstElementChild?.firstElementChild as HTMLDivElement;
    expect(surface.className).toContain("glass-bg-nav");
    expect(surface.style.backdropFilter).toContain("blur(18px)");
    expect(surface.style.clipPath).toContain("path('M");
    const rim = el.querySelector("svg path");
    expect(rim?.getAttribute("stroke")).toContain("url(#gr-");
    expect(el.textContent).toContain("destinos");
  });

  it("header y modal usan su propio asiento", () => {
    const header = mount(<GlassSquircle variant="header">cabecera</GlassSquircle>);
    const hSurface = header.firstElementChild?.firstElementChild as HTMLDivElement;
    expect(hSurface.className).toContain("glass-bg-header");
    const modal = mount(<GlassSquircle variant="modal">hoja</GlassSquircle>);
    const mSurface = modal.firstElementChild?.firstElementChild as HTMLDivElement;
    expect(mSurface.className).toContain("glass-bg-modal");
  });
});

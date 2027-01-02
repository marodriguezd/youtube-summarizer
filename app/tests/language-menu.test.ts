import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  interpolateIndicator,
  type IndicatorRect,
} from "../components/language-menu";

const FROM: IndicatorRect = { y: 4, height: 40 };
const TO: IndicatorRect = { y: 124, height: 40 };

describe("interpolateIndicator", () => {
  it("starts exactly on the source rect", () => {
    expect(interpolateIndicator(FROM, TO, 0)).toEqual(FROM);
  });

  it("lands exactly on the target rect", () => {
    expect(interpolateIndicator(FROM, TO, 1)).toEqual(TO);
  });

  it("blends position and height linearly mid-flight", () => {
    expect(interpolateIndicator(FROM, TO, 0.5)).toEqual({ y: 64, height: 40 });
    expect(interpolateIndicator(FROM, { y: 124, height: 48 }, 0.25)).toEqual({
      y: 34,
      height: 42,
    });
  });

  it("follows the spring past the target on overshoot", () => {
    const past = interpolateIndicator(FROM, TO, 1.1);
    expect(past.y).toBeGreaterThan(TO.y);
  });
});

const source = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), "utf-8");

describe("language menu — house component wiring", () => {
  it("rides the themed dropdown with the accent pill and the spring", () => {
    const menu = source("../components/language-menu.tsx");
    expect(menu).toContain("DropdownMenuRadioItem");
    expect(menu).toContain("bg-accent");
    expect(menu).toContain("springTo");
    // La pastilla viajera lleva su clase propia: la regla de
    // tailwind.css bajo .language-menu-content le da la geometría
    // de chip Lamé (radio 10, superellipse(1.8)) sin tocar el
    // primitivo ni su animación (transform/height intactos).
    expect(menu).toContain("language-menu-highlight");
  });

  it("main.ts no longer wires the vanilla menu elements", () => {
    const main = source("../ui/main.ts");
    expect(main).not.toContain('"language-button"');
    expect(main).not.toContain('"language-menu"');
    expect(main).not.toContain('"language-indicator"');
    // Desde la P6 el menú vive dentro de la vista Ajustes (React):
    // main.ts monta la vista y esta renderiza el menú de la casa.
    expect(main).toContain("mountSettings");
    expect(source("../components/settings-view.tsx")).toContain(
      "LanguageMenu",
    );
  });

  it("the app header wears the Lamé brand mark instead of the catalog emoji", () => {
    // Rediseño Wonder (2 ene 2027): la cabecera monta BrandMark (la
    // pastilla Lamé con el play), no el ChartColumn heredado.
    expect(source("../ui/pilot.tsx")).toContain("BrandMark");
    expect(source("../ui/pilot.tsx")).not.toContain("ChartColumn");
  });
});

// Tests del motor Lamé (components/ui/lame): la geometría contra las
// cifras verificadas de la ficha del rediseño (2 ene 2027) — en el
// botón de navegación (60×54, r16·n3.7) el punto diagonal de la
// esquina queda a 3,87 px de la esquina; un arco circular lo dejaba
// a 11,18 px (r27) y la elipse (n=2) también llena menos la esquina.

import { describe, expect, it } from "vitest";
import { lamePath, parseStopColor } from "../components/ui/lame";

function points(path: string): Array<[number, number]> {
  return path
    .replace(/^M/, "")
    .replace(/ Z$/, "")
    .split(" L")
    .map((pair) => {
      const [x, y] = pair.trim().split(" ").map(Number);
      return [x ?? 0, y ?? 0] as [number, number];
    });
}

function cornerDistance(w: number, h: number, r: number, n: number): number {
  const pts = points(lamePath(w, h, r, n));
  return Math.min(...pts.map(([x, y]) => Math.hypot(w - x, y)));
}

describe("lamePath", () => {
  it("botón de navegación 60×54 r16·n3.7: la esquina queda a ≈3,87 px", () => {
    const d = cornerDistance(60, 54, 16, 3.7);
    expect(d).toBeGreaterThan(3.6);
    expect(d).toBeLessThan(4.1);
  });

  it("con n=2 (elipse) la esquina queda más vacía que con n=3.7", () => {
    expect(cornerDistance(60, 54, 16, 3.7)).toBeLessThan(
      cornerDistance(60, 54, 16, 2),
    );
  });

  it("el camino es cerrado, con 13 puntos por esquina", () => {
    const p = lamePath(100, 80, 18, 3.8);
    expect(p.startsWith("M")).toBe(true);
    expect(p.endsWith(" Z")).toBe(true);
    expect(points(p)).toHaveLength(52);
  });

  it("el radio se limita a la mitad del lado y el camino no sale de la caja", () => {
    const pts = points(lamePath(30, 20, 999, 3.7));
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(30);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(20);
    }
  });
});

describe("parseStopColor", () => {
  it("descompone rgba() en color rgb + opacidad", () => {
    expect(parseStopColor("rgba(165,212,139,0.44)")).toEqual({
      color: "rgb(165,212,139)",
      opacity: "0.44",
    });
  });

  it("deja pasar un hex con opacidad 1", () => {
    expect(parseStopColor("#224434")).toEqual({
      color: "#224434",
      opacity: "1",
    });
  });
});

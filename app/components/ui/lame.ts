// Motor Lamé — la matemática de la superelipse, portada tal cual de
// la preview de Zen (el hermano mayor de esta webapp): la silueta se
// DIBUJA como camino SVG, no se aproxima con border-radius. Una
// superelipse de exponente n llena la esquina mucho más que un arco
// circular: en el botón de navegación (60×54, r16·n3.7) el punto
// diagonal de la esquina queda a 3,87 px de la esquina, donde el
// arco circular de r27 quedaba a 11,18 px (verificado en la ficha
// del rediseño, 2 ene 2027, y fijado por test en tests/squircle).

/**
 * Camino SVG de una superelipse de Lamé de ancho w, alto h, radio r
 * y exponente n, con margen interior `inset` (para centrar el trazo
 * sobre el borde). 12 pasos por esquina, como el motor de Zen.
 */
export function lamePath(
  w: number,
  h: number,
  r: number,
  n: number,
  inset = 0,
): string {
  const x0 = inset;
  const y0 = inset;
  const iw = Math.max(2, w - inset * 2);
  const ih = Math.max(2, h - inset * 2);
  const rx = Math.min(r, iw / 2);
  const ry = Math.min(r, ih / 2);
  const exp = 2 / n;
  const steps = 12;
  const pts: Array<[number, number]> = [];
  const cxTR = x0 + iw - rx;
  const cyTR = y0 + ry;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    pts.push([
      cxTR + rx * Math.pow(Math.sin(t), exp),
      cyTR - ry * Math.pow(Math.cos(t), exp),
    ]);
  }
  const cxBR = x0 + iw - rx;
  const cyBR = y0 + ih - ry;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    pts.push([
      cxBR + rx * Math.pow(Math.cos(t), exp),
      cyBR + ry * Math.pow(Math.sin(t), exp),
    ]);
  }
  const cxBL = x0 + rx;
  const cyBL = y0 + ih - ry;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    pts.push([
      cxBL - rx * Math.pow(Math.sin(t), exp),
      cyBL + ry * Math.pow(Math.cos(t), exp),
    ]);
  }
  const cxTL = x0 + rx;
  const cyTL = y0 + ry;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    pts.push([
      cxTL - rx * Math.pow(Math.cos(t), exp),
      cyTL - ry * Math.pow(Math.sin(t), exp),
    ]);
  }
  return (
    "M" +
    pts.map((p) => p[0].toFixed(2) + " " + p[1].toFixed(2)).join(" L") +
    " Z"
  );
}

/** Hairline neutra de la ficha, por esquema (tokens en tailwind.css). */
export const HAIRLINE: readonly [string, string, string] = [
  "var(--hairline-top)",
  "var(--hairline-mid)",
  "var(--hairline-bottom)",
];

/** Hairline de la familia coral (destructivos tonales), por esquema. */
export const HAIRLINE_ERROR: readonly [string, string, string] = [
  "var(--hairline-error-top)",
  "var(--hairline-error-mid)",
  "var(--hairline-error-bottom)",
];

/** Hairline de la familia menta (chips sobre el contenedor menta). */
export const HAIRLINE_MINT: readonly [string, string, string] = [
  "var(--hairline-mint-top)",
  "var(--hairline-mint-mid)",
  "var(--hairline-mint-bottom)",
];

/** Hairline de la familia CTA (botones y marca), por esquema. */
export const HAIRLINE_CTA: readonly [string, string, string] = [
  "var(--hairline-cta-top)",
  "var(--hairline-cta-mid)",
  "var(--hairline-cta-bottom)",
];

/** La pastilla viajera: degradado y hairline por esquema (ronda 3). */
export const PILL_FILL = "grad:var(--pill-grad-top)|var(--pill-grad-bottom)";
export const PILL_HAIRLINE: readonly [string, string, string] = [
  "var(--pill-hairline-top)",
  "var(--pill-hairline-mid)",
  "var(--pill-hairline-bottom)",
];

/**
 * Un color de parada del trazo: `rgba(r,g,b,a)` se descompone en
 * color + opacidad (SVG no acepta rgba() en stop-color en todos los
 * motores); cualquier otro formato pasa tal cual con opacidad 1.
 */
export function parseStopColor(raw: string): {
  color: string;
  opacity: string;
} {
  const m =
    /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/i.exec(
      raw.trim(),
    );
  if (m) {
    return { color: `rgb(${m[1]},${m[2]},${m[3]})`, opacity: m[4] ?? "1" };
  }
  return { color: raw.trim(), opacity: "1" };
}

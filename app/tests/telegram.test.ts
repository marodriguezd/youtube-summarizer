import { describe, expect, it } from "vitest";

import { toTelegramFormat } from "../core/telegram";

// La misma forma canónica del test de WhatsApp (la del vídeo que
// Miguel convirtió a mano el 16 dic 2026) y su equivalente de Telegram:
// mismos títulos en negrita y mismas viñetas «•» que en WhatsApp, pero
// el enlace final se conserva en línea porque Telegram sí lo pinta.
const CANONICAL = [
  "📊 **Los siete principios del Kybalión**",
  "",
  "### 🚨 Punto principal",
  "",
  "- El **mentalismo** no consiste en silenciar la mente, sino en dejar de obedecer a la voz *interna*.",
  "- La **correspondencia** indica que los patrones se repiten.",
  "",
  "### 🎯 Conclusión",
  "",
  "- Los siete principios actúan a la vez.",
  "",
  "[Video completo](https://youtu.be/BzHk8HtCYrw)",
].join("\n");

const TELEGRAM = [
  "📊 *Los siete principios del Kybalión*",
  "",
  "🚨 *Punto principal*",
  "",
  "• El *mentalismo* no consiste en silenciar la mente, sino en dejar de obedecer a la voz _interna_.",
  "• La *correspondencia* indica que los patrones se repiten.",
  "",
  "🎯 *Conclusión*",
  "",
  "• Los siete principios actúan a la vez.",
  "",
  "[Video completo](https://youtu.be/BzHk8HtCYrw)",
].join("\n");

describe("toTelegramFormat", () => {
  it("convierte el resumen canónico al Markdown clásico de Telegram", () => {
    expect(toTelegramFormat(CANONICAL)).toBe(TELEGRAM);
  });

  it("no deja markdown que Telegram no pinte: ni **, ni ###, ni viñetas con guion", () => {
    const out = toTelegramFormat(CANONICAL);
    expect(out).not.toContain("**");
    expect(out).not.toContain("###");
    expect(out).not.toMatch(/^- /m);
  });

  it("un enlace dentro de una línea se conserva en línea (Telegram lo renderiza)", () => {
    expect(toTelegramFormat("Mira [esto](https://example.com) ahora")).toBe(
      "Mira [esto](https://example.com) ahora",
    );
  });

  it("la URL de un enlace queda intacta aunque lleve guiones bajos", () => {
    expect(
      toTelegramFormat("Ver [la lista](https://example.com/mi_lista_2026)"),
    ).toBe("Ver [la lista](https://example.com/mi_lista_2026)");
  });

  it("una cabecera sin emoji se envuelve entera en negrita", () => {
    expect(toTelegramFormat("## Notas")).toBe("*Notas*");
  });

  it("lo que el clásico no tiene pierde las marcas y conserva el texto", () => {
    expect(toTelegramFormat("Un ~~tachado~~ y un ||spoiler||")).toBe(
      "Un tachado y un spoiler",
    );
    expect(toTelegramFormat("> Una cita citada")).toBe("Una cita citada");
  });
});

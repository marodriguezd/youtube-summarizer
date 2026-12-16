import { describe, expect, it } from "vitest";

import { toWhatsAppFormat } from "../core/whatsapp";

// La forma canónica real (la del vídeo que Miguel convirtió a mano el
// 16 dic 2026) y su equivalente de WhatsApp según su propio ejemplo.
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

const WHATSAPP = [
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
  "🎥 *Video completo:*",
  "https://youtu.be/BzHk8HtCYrw",
].join("\n");

describe("toWhatsAppFormat", () => {
  it("convierte el resumen canónico como en el ejemplo de Miguel", () => {
    expect(toWhatsAppFormat(CANONICAL)).toBe(WHATSAPP);
  });

  it("no deja markdown de Discord: ni **, ni ###, ni viñetas con guion", () => {
    const out = toWhatsAppFormat(CANONICAL);
    expect(out).not.toContain("**");
    expect(out).not.toContain("###");
    expect(out).not.toMatch(/^- /m);
    expect(out).not.toContain("](");
  });

  it("un enlace dentro de una línea se vuelve «etiqueta: url»", () => {
    expect(toWhatsAppFormat("Mira [esto](https://example.com) ahora")).toBe(
      "Mira esto: https://example.com ahora",
    );
  });

  it("una cabecera sin emoji se envuelve entera en negrita", () => {
    expect(toWhatsAppFormat("## Notas")).toBe("*Notas*");
  });
});

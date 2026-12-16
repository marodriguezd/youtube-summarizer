// Conversión determinista del resumen canónico (markdown pensado para
// Discord) al formato de WhatsApp, al momento de copiar (decisión de
// Miguel, 16 dic 2026: la hacía a mano vía Gemini; es mecánica pura y
// no gasta ni una llamada). Reglas extraídas de su propio ejemplo:
//   📊 **Título**            → 📊 *Título*
//   ### 🚨 Punto principal   → 🚨 *Punto principal*
//   - El **mentalismo** no…  → • El *mentalismo* no…
//   *cursiva*                → _cursiva_
//   [Video completo](url)    → 🎥 *Video completo:* + url en su línea
// El resumen guardado sigue siendo siempre el canónico; esto es solo
// una vista de copia.

const BOLD_OPEN = "\u0001";
const BOLD_CLOSE = "\u0002";

function inlineFormat(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, `${BOLD_OPEN}$1${BOLD_CLOSE}`)
    .replace(/\*([^*]+)\*/g, "_$1_")
    .replaceAll(BOLD_OPEN, "*")
    .replaceAll(BOLD_CLOSE, "*");
}

/** «🚨 Punto principal» → «🚨 *Punto principal*»: el emoji queda fuera. */
function headerText(content: string): string {
  const formatted = inlineFormat(content);
  const match = /^(\S+)\s+(.*)$/.exec(formatted);
  if (match && !/[\p{L}\p{N}]/u.test(match[1] as string)) {
    return `${match[1]} *${match[2]}*`;
  }
  return `*${formatted}*`;
}

export function toWhatsAppFormat(summary: string): string {
  const out: string[] = [];
  for (const rawLine of summary.split("\n")) {
    const line = rawLine.trimEnd();
    const linkOnly = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(line.trim());
    if (linkOnly) {
      out.push(`🎥 *${linkOnly[1]}:*`);
      out.push(linkOnly[2] as string);
      continue;
    }
    const withLinks = line.replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      "$1: $2",
    );
    const header = /^#{1,6}\s+(.*)$/.exec(withLinks);
    if (header) {
      out.push(headerText(header[1] as string));
      continue;
    }
    const bullet = /^-\s+(.*)$/.exec(withLinks);
    if (bullet) {
      out.push(`• ${inlineFormat(bullet[1] as string)}`);
      continue;
    }
    out.push(inlineFormat(withLinks));
  }
  return out.join("\n");
}

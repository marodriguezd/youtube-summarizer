// Conversión determinista del resumen canónico (markdown pensado para
// Discord) al formato de WhatsApp, solo al copiar: el texto guardado
// sigue siendo siempre el canónico. Reglas (del ejemplo de Miguel):
//   📊 **Título**            → 📊 *Título*
//   ### 🚨 Punto principal   → 🚨 *Punto principal*
//   - El **mentalismo** no…  → • El *mentalismo* no…
//   *cursiva*                → _cursiva_
//   [Video completo](url)    → 🎥 *Video completo:* y la url en su línea

const BOLD_OPEN = "\u0001";
const BOLD_CLOSE = "\u0002";
const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
const LINK_ONLY = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/;

// La negrita se protege antes de tocar la cursiva: si no, el `*` simple
// rompería los pares `**` que deben sobrevivir como `*` único.
function inline(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, `${BOLD_OPEN}$1${BOLD_CLOSE}`)
    .replace(/\*([^*]+)\*/g, "_$1_")
    .replaceAll(BOLD_OPEN, "*")
    .replaceAll(BOLD_CLOSE, "*");
}

// «🚨 Punto principal» → «🚨 *Punto principal*»: el emoji queda fuera de
// la negrita; sin emoji inicial, se envuelve la cabecera entera.
function header(content: string): string {
  const text = inline(content);
  const first = /^(\S+)\s+(.*)$/.exec(text);
  return first && !/[\p{L}\p{N}]/u.test(first[1] as string)
    ? `${first[1]} *${first[2]}*`
    : `*${text}*`;
}

export function toWhatsAppFormat(summary: string): string {
  const out: string[] = [];
  for (const raw of summary.split("\n")) {
    const line = raw.trimEnd();
    const solo = LINK_ONLY.exec(line.trim());
    if (solo) {
      out.push(`🎥 *${solo[1]}:*`, solo[2] as string);
      continue;
    }
    const linked = line.replace(LINK, "$1: $2");
    const heading = /^#{1,6}\s+(.*)$/.exec(linked);
    if (heading) {
      out.push(header(heading[1] as string));
      continue;
    }
    const bullet = /^-\s+(.*)$/.exec(linked);
    out.push(bullet ? `• ${inline(bullet[1] as string)}` : inline(linked));
  }
  return out.join("\n");
}

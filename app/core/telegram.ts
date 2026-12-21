// Conversión determinista del resumen canónico (markdown pensado para
// Discord) al formato de Telegram, solo al copiar: el texto guardado
// sigue siendo siempre el canónico.
//
// Dialecto destino: el Markdown clásico de Telegram (el parse_mode
// "Markdown" de la API de Bots), NO MarkdownV2. MarkdownV2 obliga a
// escapar con «\» cada carácter especial de la prosa (., ¡, !, -, los
// paréntesis…): un resumen entero escapado se lee fatal cuando el
// pegado no llega a parsearse, y este texto es para PEGAR — tiene que
// leerse bien en los dos casos, que es lo que el hermano de WhatsApp
// consigue con su dialecto. El clásico no pide escapes en la prosa y
// sus marcas son las que Telegram renderiza de verdad:
//
//   📊 **Título**            → 📊 *Título*
//   ### 🚨 Punto principal   → 🚨 *Punto principal*
//   - El **mentalismo** no…  → • El *mentalismo* no…
//   *cursiva*                → _cursiva_
//   [Video completo](url)    → [Video completo](url)
//
// Diferencias con el hermano de WhatsApp, dictadas por lo que cada
// plataforma renderiza: Telegram SÍ pinta los enlaces en línea, así que
// se conservan como [etiqueta](url) (WhatsApp los expande a
// «etiqueta: url» y la línea del vídeo a «🎥 *Video completo:*» porque
// no puede). Los títulos pasan a negrita (corrección de Miguel: las
// almohadillas no funcionan en Telegram como en Discord) y las viñetas
// a «•», como en WhatsApp, porque Telegram tampoco pinta listas
// markdown. Lo que el clásico no tiene — tachado, subrayado y spoiler
// — pierde las marcas y conserva el texto, y las citas pierden el «>»:
// legible siempre, sin símbolos mudos.

const BOLD_OPEN = "\u0001";
const BOLD_CLOSE = "\u0002";
const SLOT_OPEN = "\u0003";
const SLOT_CLOSE = "\u0004";
const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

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

// Los enlaces se apartan a ranuras antes de cualquier otra pasada y se
// restauran al final: su URL (guiones, guiones bajos, paréntesis de
// cierre) no es prosa y ninguna regla debe tocarla; la etiqueta sí pasa
// por inline() antes de apartarse, como el resto del texto.
function convertLine(raw: string): string {
  const slots: string[] = [];
  const protect = (label: string, url: string): string => {
    slots.push(`[${inline(label)}](${url})`);
    return `${SLOT_OPEN}${slots.length - 1}${SLOT_CLOSE}`;
  };
  let line = raw
    .trimEnd()
    .replace(/^>\s?/, "")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\|\|([^|]+)\|\|/g, "$1")
    .replace(LINK, (_m, label: string, url: string) => protect(label, url));
  const heading = /^#{1,6}\s+(.*)$/.exec(line);
  if (heading) {
    line = header(heading[1] as string);
  } else {
    const bullet = /^-\s+(.*)$/.exec(line);
    line = bullet ? `• ${inline(bullet[1] as string)}` : inline(line);
  }
  return line.replace(
    new RegExp(`${SLOT_OPEN}(\\d+)${SLOT_CLOSE}`, "g"),
    (_m, i: string) => slots[Number(i)] as string,
  );
}

export function toTelegramFormat(summary: string): string {
  return summary.split("\n").map(convertLine).join("\n");
}

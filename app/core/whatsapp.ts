// Conversión determinista del resumen canónico (markdown pensado para
// Discord) al formato de WhatsApp, solo al copiar: el texto guardado
// sigue siendo siempre el canónico.
//
// Dialecto destino: el de WhatsApp según su Centro de ayuda («Cómo
// formatear tus mensajes», faq.whatsapp.com): *negrita*, _cursiva_,
// ~tachado~, ```monoespaciado```, `código en línea`, listas con «- » o
// «1. » y citas con «> » al inicio de línea (estas tres últimas desde
// 2024). WhatsApp no tiene encabezados, ni enlaces con texto (las URLs
// van desnudas y él las enlaza), ni subrayado, ni spoiler — y no tiene
// mecanismo de escape: una marca que no se puede representar se retira
// y se conserva el texto. Sí anida énfasis (*_así_* es negrita y
// cursiva a la vez). Reglas (del ejemplo de Miguel):
//   📊 **Título**            → 📊 *Título*
//   ### 🚨 Punto principal   → 🚨 *Punto principal*
//   - El **mentalismo** no…  → • El *mentalismo* no…
//   *cursiva*                → _cursiva_
//   [Video completo](url)    → 🎥 *Video completo:* y la url en su línea
//
// Lo que la auditoría del 23 dic 2026 fijó aquí:
// - El tachado de Discord ~~x~~ pasa a ~x~ (el de WhatsApp es simple);
//   el subrayado __x__ y el spoiler ||x|| pierden las marcas.
// - El contenido de código (en línea o cercado) es literal: ninguna
//   pasada lo toca, como en el hermano de Telegram.
// - Una negrita cuyo contenido lleva un asterisco literal (**2 * 3**)
//   no se puede pintar sin romperla: sale el texto sin marcas, que se
//   lee exacto. Lo mismo para una cursiva con «_» dentro (*snake_case*
//   se queda como snake_case, porque el «_» interior la cerraría).
// - Las viñetas sangradas también pasan a «•», conservando el sangrado.
// - Limitación de la plataforma, no del conversor: sin escapes, dos
//   identificadores con «_» en la misma línea (fecha_actual y
//   hora_actual) los emparejará WhatsApp como cursiva; no hay forma de
//   evitarlo sin alterar el texto.

const BOLD_OPEN = "\u0001";
const BOLD_CLOSE = "\u0002";
const SLOT_OPEN = "\u0003";
const SLOT_CLOSE = "\u0004";
// URL con un nivel de paréntesis equilibrados, como en el hermano de
// Telegram: sin él, el enlace de Wikipedia se capturaba truncado.
const LINK = /\[([^\]]+)\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)/g;
const LINK_ONLY = /^\[([^\]]+)\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)$/;

// Un tramo *…* solo es cursiva si el contenido no empieza ni acaba en
// espacio: «a * b * c» son asteriscos literales, no énfasis.
const ITALIC_SPAN = /\*(\S(?:[^*]*\S)?)\*/g;

class Slots {
  private items: string[] = [];

  put(value: string): string {
    this.items.push(value);
    return `${SLOT_OPEN}${this.items.length - 1}${SLOT_CLOSE}`;
  }

  restore(text: string): string {
    const pattern = new RegExp(`${SLOT_OPEN}(\\d+)${SLOT_CLOSE}`, "g");
    let out = text;
    for (let round = 0; round <= this.items.length; round++) {
      const next = out.replace(
        pattern,
        (_m, i: string) => this.items[Number(i)] as string,
      );
      if (next === out) break;
      out = next;
    }
    return out;
  }
}

// La negrita se protege antes de tocar la cursiva: si no, el `*` simple
// rompería los pares `**` que deben sobrevivir como `*` único.
function inline(text: string): string {
  // Triple énfasis: WhatsApp sí anida, ***x*** → *_x_*.
  let out = text.replace(
    /\*\*\*([^*]+)\*\*\*/g,
    `${BOLD_OPEN}_$1_${BOLD_CLOSE}`,
  );
  // Negrita: admite asteriscos simples dentro si forman una cursiva
  // anidada válida; si queda un asterisco literal, la negrita no se
  // puede pintar y sale el texto sin marcas.
  out = out.replace(/\*\*((?:[^*]|\*(?!\*))+)\*\*/g, (_m, content: string) => {
    const converted = content.replace(ITALIC_SPAN, "_$1_");
    return converted.includes("*")
      ? content
      : `${BOLD_OPEN}${converted}${BOLD_CLOSE}`;
  });
  // Cursiva: con un «_» dentro se cerraría a mitad; sin escape posible,
  // sale el texto sin marcas.
  out = out.replace(ITALIC_SPAN, (_m, content: string) =>
    content.includes("_") ? content : `_${content}_`,
  );
  return out.replaceAll(BOLD_OPEN, "*").replaceAll(BOLD_CLOSE, "*");
}

// La negrita convertida no se envuelve dos veces: si el texto ya es un
// único tramo *…*, se queda como está.
function wrapBold(text: string): string {
  return /^\*[^*]+\*$/.test(text) ? text : `*${text}*`;
}

// «🚨 Punto principal» → «🚨 *Punto principal*»: el emoji queda fuera de
// la negrita; sin emoji inicial, se envuelve la cabecera entera.
function header(content: string): string {
  const text = inline(content);
  const first = /^(\S+)\s+(.*)$/.exec(text);
  return first && !/[\p{L}\p{N}]/u.test(first[1] as string)
    ? `${first[1]} ${wrapBold(first[2] as string)}`
    : wrapBold(text);
}

function convertLine(raw: string): string {
  const slots = new Slots();
  const line = raw.trimEnd();
  const solo = LINK_ONLY.exec(line.trim());
  if (solo) {
    return `🎥 *${solo[1] as string}:*\n${solo[2] as string}`;
  }
  // El código en línea se aparta: su contenido es literal.
  let out = line.replace(/`([^`\n]+)`/g, (_m, code: string) =>
    slots.put(`\`${code}\``),
  );
  out = out
    .replace(/~~([^~]+)~~/g, "~$1~")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\|\|([^|]+)\|\|/g, "$1")
    .replace(LINK, "$1: $2");
  const heading = /^#{1,6}\s+(.*)$/.exec(out);
  if (heading) {
    out = header(heading[1] as string);
  } else {
    const bullet = /^(\s*)-\s+(.*)$/.exec(out);
    out = bullet
      ? `${bullet[1] as string}• ${inline(bullet[2] as string)}`
      : inline(out);
  }
  return slots.restore(out);
}

export function toWhatsAppFormat(summary: string): string {
  // Los bloques cercados son literales enteros, como en Telegram.
  const out: string[] = [];
  let fenced = false;
  for (const raw of summary.split("\n")) {
    if (raw.trimStart().startsWith("```")) {
      fenced = !fenced;
      out.push(raw);
    } else {
      out.push(fenced ? raw : convertLine(raw));
    }
  }
  return out.join("\n");
}

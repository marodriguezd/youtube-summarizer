// Conversión determinista del resumen canónico (markdown pensado para
// Discord) al formato de Telegram, solo al copiar: el texto guardado
// sigue siendo siempre el canónico.
//
// Dialecto destino: el Markdown clásico de Telegram (el parse_mode
// "Markdown" de la API de Bots, sección «Markdown style» de
// core.telegram.org/bots/api#formatting-options), NO MarkdownV2.
// MarkdownV2 obliga a escapar con «\» cada carácter especial de la
// prosa (., ¡, !, -, los paréntesis…): un resumen entero escapado se
// lee fatal cuando el pegado no llega a parsearse, y este texto es
// para PEGAR — tiene que leerse bien en los dos casos, que es lo que
// el hermano de WhatsApp consigue con su dialecto.
//
// Lo que el clásico SÍ pinta, y esta conversión produce:
//   📊 **Título**            → 📊 *Título*
//   ### 🚨 Punto principal   → 🚨 *Punto principal*
//   - El **mentalismo** no…  → • El *mentalismo* no…
//   *cursiva*                → _cursiva_
//   [Video completo](url)    → [Video completo](url)
//   `código` y bloques ```   → intactos (el clásico los pinta)
//
// Reglas del clásico que la auditoría del 23 dic 2026 fijó aquí:
// - Las entidades NO se anidan: la cursiva dentro de una negrita se
//   aplana a texto y el triple énfasis ***x*** se queda en negrita.
// - No existen tachado, subrayado, spoiler ni citas: pierden las
//   marcas y conservan el texto, y las citas pierden el «>».
// - Telegram tampoco pinta listas markdown: las viñetas pasan a «•»
//   (también las sangradas, conservando el sangrado).
// - Fuera de una entidad, los caracteres '_', '*', '`' y '[' se
//   escapan con «\» (la spec lo prescribe): sin eso, un identificador
//   como fecha_actual empareja cursivas falsas con el siguiente
//   guion bajo y un «[» suelto abre un enlace fantasma. Dentro de una
//   entidad no se puede escapar: se cierra y se reabre, con los dos
//   ejemplos de la propia spec — *snake_case* → _snake_\__case_ y
//   **2 * 3 = 6** → *2 *\** 3 = 6*.
// - Las URLs (enlaces y desnudas) no son prosa: se apartan a ranuras
//   antes de cualquier pasada y se restauran al final, intactas,
//   incluidos los paréntesis equilibrados de una URL de Wikipedia.
// - El contenido de código (en línea o cercado) es literal: ninguna
//   regla lo toca.

const BOLD_OPEN = "\u0001";
const BOLD_CLOSE = "\u0002";
const ITALIC_OPEN = "\u0005";
const ITALIC_CLOSE = "\u0006";
const ESCAPED_UNDERSCORE = "\u0007";
const ESCAPED_ASTERISK = "\u0008";
const SLOT_OPEN = "\u0003";
const SLOT_CLOSE = "\u0004";
// URL con un nivel de paréntesis equilibrados: sin él, el enlace de
// Wikipedia «…/Función_(matemáticas)» se capturaba truncado en el
// primer «)» y el destino perdía el paréntesis de cierre.
const LINK = /\[([^\]]+)\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)/g;
const LINK_ONLY = /^\[([^\]]+)\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)$/;

// Ranuras: lo que no es prosa (código, enlaces, URLs desnudas y los
// tramos de énfasis ya convertidos) se aparta y se restaura al final;
// la restauración itera porque una ranura puede contener otra (una
// negrita con una URL dentro).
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

// Énfasis de una etiqueta de enlace: dentro de una entidad no se
// escapa ni se anida, así que basta la conversión simple de siempre.
function inlineLabel(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, `${BOLD_OPEN}$1${BOLD_CLOSE}`)
    .replace(/\*([^*]+)\*/g, "_$1_")
    .replaceAll(BOLD_OPEN, "*")
    .replaceAll(BOLD_CLOSE, "*");
}

// Un tramo *…* solo es cursiva si el contenido no empieza ni acaba en
// espacio: «a * b * c» son asteriscos literales, no énfasis.
const ITALIC_SPAN = /\*(\S(?:[^*]*\S)?)\*/g;

// La negrita convertida no se envuelve dos veces: si el texto ya es un
// único tramo *…*, se queda como está.
function wrapBold(text: string): string {
  if (text.includes(SLOT_OPEN)) return text;
  return /^\*[^*]+\*$/.test(text) ? text : `*${text}*`;
}

// Los centinelas se materializan antes de apartar un tramo a una
// ranura: la restauración final devuelve el contenido tal cual, así
// que dentro de una ranura ya va el texto definitivo.
function materialize(text: string): string {
  return text
    .replaceAll(BOLD_OPEN, "*")
    .replaceAll(BOLD_CLOSE, "*")
    .replaceAll(ITALIC_OPEN, "_")
    .replaceAll(ITALIC_CLOSE, "_")
    .replaceAll(ESCAPED_UNDERSCORE, "\\_")
    .replaceAll(ESCAPED_ASTERISK, "\\*");
}

// Énfasis + escapado de la prosa de una línea (los enlaces ya van en
// ranuras cuando llega aquí si pasan por emphasisLinks).
function emphasis(text: string, slots: Slots): string {
  // Las URLs desnudas se protegen: ni el énfasis ni el escapado las
  // tocan (un «_» de la URL escapado la rompería).
  let out = text.replace(/https?:\/\/[^\s]+/g, (url) => slots.put(url));
  // Triple énfasis ***x***: el clásico no anida, se queda la negrita.
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, (_m, content: string) =>
    slots.put(materialize(`${BOLD_OPEN}${content}${BOLD_CLOSE}`)),
  );
  // Negrita: admite asteriscos simples dentro. La cursiva anidada se
  // aplana (el clásico no anida) y los asteriscos que queden son
  // literales: la entidad se cierra y se reabre a su alrededor, como
  // en el ejemplo de la spec.
  out = out.replace(
    /\*\*((?:[^*]|\*(?!\*))+)\*\*/g,
    (_m, content: string) => {
      const flat = content.replace(ITALIC_SPAN, "$1");
      const parts = flat.split("*").filter((part) => part.length > 0);
      const joined = parts
        .map((part) => `${BOLD_OPEN}${part}${BOLD_CLOSE}`)
        .join(ESCAPED_ASTERISK);
      return slots.put(materialize(joined));
    },
  );
  // Cursiva: un «_» dentro cierra y reabre la entidad (ejemplo de la
  // spec: _snake_\__case_).
  out = out.replace(ITALIC_SPAN, (_m, content: string) => {
    const parts = content.split("_").filter((part) => part.length > 0);
    const joined = parts
      .map((part) => `${ITALIC_OPEN}${part}${ITALIC_CLOSE}`)
      .join(ESCAPED_UNDERSCORE);
    return slots.put(materialize(joined));
  });
  // Escapado de las marcas sueltas que quedan en la prosa (los tramos
  // convertidos ya van en ranuras, con sus marcas materializadas).
  return out.replace(/[*_`[]/g, (mark) => `\\${mark}`);
}

function emphasisLinks(text: string, slots: Slots): string {
  const linked = text.replace(LINK, (_m, label: string, url: string) =>
    slots.put(`[${inlineLabel(label)}](${url})`),
  );
  return emphasis(linked, slots);
}

// «🚨 Punto principal» → «🚨 *Punto principal*»: el emoji queda fuera de
// la negrita; sin emoji inicial, se envuelve la cabecera entera.
function header(content: string, slots: Slots): string {
  const text = emphasisLinks(content, slots);
  const first = /^(\S+)\s+(.*)$/.exec(text);
  return first && !/[\p{L}\p{N}]/u.test(first[1] as string)
    ? `${first[1]} ${wrapBold(first[2] as string)}`
    : wrapBold(text);
}

function convertLine(raw: string): string {
  const slots = new Slots();
  let line = raw.trimEnd().replace(/^>\s?/, "");
  // El código en línea se aparta antes que nada: su contenido es
  // literal y ninguna pasada (ni el tachado, ni el énfasis) lo toca.
  line = line.replace(/`([^`\n]+)`/g, (_m, code: string) =>
    slots.put(`\`${code}\``),
  );
  line = line
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\|\|([^|]+)\|\|/g, "$1");
  const heading = /^#{1,6}\s+(.*)$/.exec(line);
  if (heading) {
    const content = heading[1] as string;
    // Una cabecera que es solo un enlace se queda en enlace: envolverla
    // en negrita anidaría entidades, y el clásico no anida.
    const lone = LINK_ONLY.exec(content.trim());
    if (lone) {
      return slots.restore(
        slots.put(`[${inlineLabel(lone[1] as string)}](${lone[2] as string})`),
      );
    }
    line = header(content, slots);
  } else {
    const bullet = /^(\s*)-\s+(.*)$/.exec(line);
    line = bullet
      ? `${bullet[1] as string}• ${emphasisLinks(bullet[2] as string, slots)}`
      : emphasisLinks(line, slots);
  }
  return slots.restore(line);
}

export function toTelegramFormat(summary: string): string {
  // Los bloques cercados son literales enteros: ni el énfasis ni el
  // escapado entran en ellos.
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

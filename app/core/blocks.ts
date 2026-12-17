// Divisor determinista de transcripciones en bloques para la vía
// jerárquica (plan 0.4.0 §7). Sin estado ni azar: la misma entrada
// produce siempre los mismos bloques.
//
// Especificación:
// - Palabra: tramo maximal de caracteres que no son blanco; el conteo
//   trocea por /\s+/u y descarta los tramos vacíos.
// - El disparador de la vía jerárquica es el conteo de palabras de la
//   transcripción limpia: HIERARCHICAL_MIN_WORDS (4.000).
// - Bloque objetivo: BLOCK_TARGET_WORDS (2.000) palabras, con corte
//   blando: nunca se corta a mitad de frase ni de párrafo.
//   - Si el corte cae dentro de una frase, se retrocede al final de
//     la frase anterior y el resto pasa al bloque siguiente (las
//     frases son las unidades de empaquetado).
//   - Si al párrafo en curso le quedan ≤ PARAGRAPH_STRETCH_WORDS
//     (250) palabras para acabar, se incluye entero y el bloque se
//     alarga hasta ese margen.
// - Frase: texto hasta un tramo de puntuación terminal [.!?…] (con
//   comillas/corchetes de cierre opcionales) seguido de blanco o de
//   fin de párrafo. Un punto sin blanco detrás (decimales, «3.5»)
//   no es frontera.
// - Párrafo: tramos separados por líneas en blanco.
// - Única excepción al corte blando: una frase que por sí sola
//   supera el objetivo se trocea por palabras en piezas de ≤
//   objetivo (una transcripción sin puntuación no tiene otro corte).
// - El texto de cada bloque normaliza los blancos internos de cada
//   frase a un espacio; las frases se unen con « » y los párrafos
//   con «\n\n». La unión de los bloques conserva todas las palabras
//   de la entrada, en orden, sin duplicar ninguna.

export const HIERARCHICAL_MIN_WORDS = 4000;
export const BLOCK_TARGET_WORDS = 2000;
export const PARAGRAPH_STRETCH_WORDS = 250;

/** Conteo de palabras de la especificación: tramos sin blanco. */
export function countWords(text: string): number {
  return text.split(/\s+/u).filter((w) => w !== "").length;
}

const SENTENCE_END_RE = /[.!?…]+["'»”’)\]]*(?=\s|$)/g;

function splitSentences(paragraph: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  for (const m of paragraph.matchAll(SENTENCE_END_RE)) {
    const end = m.index + m[0].length;
    const sentence = paragraph.slice(start, end).replace(/\s+/g, " ").trim();
    if (sentence !== "") sentences.push(sentence);
    start = end;
  }
  const tail = paragraph.slice(start).replace(/\s+/g, " ").trim();
  if (tail !== "") sentences.push(tail);
  return sentences;
}

interface Unit {
  paragraph: number;
  text: string;
  words: number;
}

function toUnits(text: string): Unit[] {
  const units: Unit[] = [];
  const paragraphs = text
    .split(/\n\s*\n/u)
    .map((p) => p.trim())
    .filter((p) => p !== "");
  paragraphs.forEach((paragraph, pi) => {
    for (const sentence of splitSentences(paragraph)) {
      units.push({ paragraph: pi, text: sentence, words: countWords(sentence) });
    }
  });
  return units;
}

function renderBlock(units: readonly Unit[]): string {
  let out = "";
  units.forEach((u, i) => {
    if (i === 0) {
      out = u.text;
    } else {
      out += (u.paragraph === (units[i - 1] as Unit).paragraph ? " " : "\n\n") + u.text;
    }
  });
  return out;
}

/**
 * Trocea la transcripción en bloques de ~targetWords palabras con la
 * especificación de corte blando de la cabecera. Texto vacío o solo
 * blancos → sin bloques.
 */
export function splitIntoBlocks(
  text: string,
  targetWords: number = BLOCK_TARGET_WORDS,
  stretchWords: number = PARAGRAPH_STRETCH_WORDS,
): string[] {
  const units = toUnits(text);
  const blocks: Unit[][] = [];
  let current: Unit[] = [];
  let currentWords = 0;
  const flush = (): void => {
    if (current.length > 0) {
      blocks.push(current);
      current = [];
      currentWords = 0;
    }
  };

  let i = 0;
  while (i < units.length) {
    const u = units[i] as Unit;
    if (u.words > targetWords) {
      flush();
      const words = u.text.split(/\s+/u).filter((w) => w !== "");
      let j = 0;
      while (words.length - j > targetWords) {
        blocks.push([
          { paragraph: u.paragraph, text: words.slice(j, j + targetWords).join(" "), words: targetWords },
        ]);
        j += targetWords;
      }
      current = [
        { paragraph: u.paragraph, text: words.slice(j).join(" "), words: words.length - j },
      ];
      currentWords = words.length - j;
      i++;
      continue;
    }
    if (currentWords + u.words <= targetWords) {
      current.push(u);
      currentWords += u.words;
      i++;
      continue;
    }
    const last = current[current.length - 1];
    if (last !== undefined && last.paragraph === u.paragraph) {
      let remaining = 0;
      let k = i;
      while (k < units.length && (units[k] as Unit).paragraph === u.paragraph) {
        remaining += (units[k] as Unit).words;
        k++;
      }
      if (remaining <= stretchWords) {
        while (i < k) {
          const next = units[i] as Unit;
          current.push(next);
          currentWords += next.words;
          i++;
        }
        flush();
        continue;
      }
    }
    flush();
  }
  flush();
  return blocks.map(renderBlock);
}

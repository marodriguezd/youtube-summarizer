// Divisor determinista de transcripciones en bloques para la vía
// jerárquica (plan 0.4.0 §7; contabilidad por tokens de la decisión
// de Miguel del 2 ene 2027). Sin estado ni azar: la misma entrada
// produce siempre los mismos bloques. Espejo de src/blocks.py; la
// especificación es la de allí:
//
// - Palabra: tramo maximal de caracteres que no son blanco; el conteo
//   trocea por /\s+/u y descarta los tramos vacíos.
// - La unidad de decisión es el TOKEN ESTIMADO, no la palabra:
//   estimateTokens(texto) = ceil(len(texto) / CHARS_PER_TOKEN), con
//   CHARS_PER_TOKEN = 3.6 (medición real con countTokens sobre
//   gemini-3.5-flash-lite, 2 ene 2027: transcripción hablada ≈ 1,8
//   tokens/palabra ≈ 3,6 caracteres/token). Las puertas de la
//   orquestación cuentan exacto con la API (countTokens) y degradan
//   a este estimador; el divisor y el agrupador trabajan siempre con
//   el estimador, que es determinista y no necesita red.
// - El disparador de la vía jerárquica es el conteo de tokens de la
//   transcripción limpia: por encima de SINGLE_PASS_MAX_TOKENS
//   (12.000) se trocea; por debajo, pase único. El mismo techo acota
//   la entrada de cada síntesis de la vía jerárquica (la recursión
//   por niveles vive en summarize.ts y agrupa con groupSummaries).
// - Bloque objetivo: BLOCK_TARGET_TOKENS (8.000) tokens estimados,
//   con corte blando: nunca se corta a mitad de frase ni de párrafo.
//   La contabilidad de un bloque es la del texto RENDERIZADO (las
//   frases unidas con " " y los párrafos con "\n\n"): el coste de
//   un bloque es estimateTokens de su texto final, separadores
//   incluidos.
//   - Si el corte cae dentro de una frase, se retrocede al final de
//     la frase anterior y el resto pasa al bloque siguiente (las
//     frases son las unidades de empaquetado).
//   - Si al párrafo en curso le quedan ≤ PARAGRAPH_STRETCH_TOKENS
//     (450) tokens estimados para acabar (su cola renderizada
//     sola), se incluye entero y el bloque se alarga hasta ese
//     margen.
// - Frase: texto hasta un tramo de puntuación terminal [.!?…] (con
//   comillas/corchetes de cierre opcionales) seguido de blanco o de
//   fin de párrafo. Un punto sin blanco detrás (decimales, "3.5")
//   no es frontera.
// - Párrafo: tramos separados por líneas en blanco.
// - Única excepción al corte blando: una frase que por sí sola
//   supera el objetivo se trocea por palabras en piezas de ≤
//   objetivo en tokens estimados (una transcripción sin puntuación
//   no tiene otro corte); una palabra que sola ya supera el
//   objetivo forma pieza por sí misma, es el mínimo troceable.
// - El texto de cada bloque normaliza los blancos internos de cada
//   frase a un espacio; las frases se unen con " " y los párrafos
//   con "\n\n". La unión de los bloques conserva todas las palabras
//   de la entrada, en orden, sin duplicar ninguna.

export const SINGLE_PASS_MAX_TOKENS = 12000;
export const BLOCK_TARGET_TOKENS = 8000;
export const PARAGRAPH_STRETCH_TOKENS = 450;
export const CHARS_PER_TOKEN = 3.6;

/** Conteo de palabras de la especificación: tramos sin blanco. */
export function countWords(text: string): number {
  return text.split(/\s+/u).filter((w) => w !== "").length;
}

/**
 * Tokens estimados de un texto: ceil(caracteres / CHARS_PER_TOKEN).
 * Función pura y determinista, idéntica en ambos espejos; es la
 * unidad de contabilidad del divisor y del agrupador, y la
 * degradación de las puertas cuando countTokens no responde.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(charCount(text) / CHARS_PER_TOKEN);
}

/**
 * Caracteres Unicode de un texto (puntos de código, como el len()
 * de Python): el estimador cuenta igual en ambos espejos, también
 * con caracteres astrales (emoji), donde length daría 2.
 */
function charCount(text: string): number {
  return [...text].length;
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
  chars: number;
}

function toUnits(text: string): Unit[] {
  const units: Unit[] = [];
  const paragraphs = text
    .split(/\n\s*\n/u)
    .map((p) => p.trim())
    .filter((p) => p !== "");
  paragraphs.forEach((paragraph, pi) => {
    for (const sentence of splitSentences(paragraph)) {
      units.push({ paragraph: pi, text: sentence, chars: charCount(sentence) });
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

/** Caracteres del separador al renderizar `unit` tras `previous`. */
function separatorChars(previous: Unit, unit: Unit): number {
  return unit.paragraph === previous.paragraph ? 1 : 2;
}

/**
 * Trocea la transcripción en bloques de ~targetTokens tokens
 * estimados con la especificación de corte blando de la cabecera.
 * Texto vacío o solo blancos → sin bloques.
 */
export function splitIntoBlocks(
  text: string,
  targetTokens: number = BLOCK_TARGET_TOKENS,
  stretchTokens: number = PARAGRAPH_STRETCH_TOKENS,
): string[] {
  const units = toUnits(text);
  const blocks: Unit[][] = [];
  let current: Unit[] = [];
  let currentChars = 0;
  const flush = (): void => {
    if (current.length > 0) {
      blocks.push(current);
      current = [];
      currentChars = 0;
    }
  };

  let i = 0;
  while (i < units.length) {
    const u = units[i] as Unit;
    if (estimateTokens(u.text) > targetTokens) {
      flush();
      const words = u.text.split(/\s+/u).filter((w) => w !== "");
      const pieces: Array<{ text: string; chars: number }> = [];
      let pieceWords: string[] = [];
      let pieceChars = 0;
      for (const w of words) {
        const wChars = charCount(w);
        const added = pieceWords.length === 0 ? wChars : pieceChars + 1 + wChars;
        if (pieceWords.length > 0 && Math.ceil(added / CHARS_PER_TOKEN) > targetTokens) {
          pieces.push({ text: pieceWords.join(" "), chars: pieceChars });
          pieceWords = [w];
          pieceChars = wChars;
        } else {
          pieceWords.push(w);
          pieceChars = added;
        }
      }
      if (pieceWords.length > 0) {
        pieces.push({ text: pieceWords.join(" "), chars: pieceChars });
      }
      for (const piece of pieces.slice(0, -1)) {
        blocks.push([{ paragraph: u.paragraph, text: piece.text, chars: piece.chars }]);
      }
      const last = pieces[pieces.length - 1] as { text: string; chars: number };
      current = [{ paragraph: u.paragraph, text: last.text, chars: last.chars }];
      currentChars = last.chars;
      i++;
      continue;
    }
    let added = u.chars;
    if (current.length > 0) {
      added += separatorChars(current[current.length - 1] as Unit, u);
    }
    if (Math.ceil((currentChars + added) / CHARS_PER_TOKEN) <= targetTokens) {
      current.push(u);
      currentChars += added;
      i++;
      continue;
    }
    const lastUnit = current[current.length - 1];
    if (lastUnit !== undefined && lastUnit.paragraph === u.paragraph) {
      let tailChars = 0;
      let count = 0;
      let k = i;
      while (k < units.length && (units[k] as Unit).paragraph === u.paragraph) {
        tailChars += (units[k] as Unit).chars + (count > 0 ? 1 : 0);
        count++;
        k++;
      }
      if (Math.ceil(tailChars / CHARS_PER_TOKEN) <= stretchTokens) {
        while (i < k) {
          const unit = units[i] as Unit;
          const sep = separatorChars(current[current.length - 1] as Unit, unit);
          current.push(unit);
          currentChars += sep + unit.chars;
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

/**
 * Agrupa resúmenes consecutivos en grupos cuyo texto unido
 * ("\n\n") no supere maxTokens tokens estimados, conservando el
 * orden. Lo usa la recursión de la síntesis: cada grupo se
 * sintetiza y los resultados forman el nivel siguiente. Un
 * resumen que solo ya supera el techo forma grupo por sí mismo
 * (no hay troceo menor). Lista vacía → sin grupos.
 */
export function groupSummaries(
  summaries: readonly string[],
  maxTokens: number = SINGLE_PASS_MAX_TOKENS,
): string[][] {
  const groups: string[][] = [];
  let current: string[] = [];
  for (const summary of summaries) {
    const candidate = [...current, summary];
    if (current.length > 0 && estimateTokens(candidate.join("\n\n")) > maxTokens) {
      groups.push(current);
      current = [summary];
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) {
    groups.push(current);
  }
  return groups;
}

// Verificación de resúmenes: especificación propia de la app.
//
// Contrato:
// - Banda de longitud: 1780–1980 caracteres (89–99 % del límite de 2000
//   de un mensaje de Discord).
// - Toda longitud cuenta puntos de código Unicode (un emoji cuenta 1),
//   nunca unidades UTF-16.
// - El recorte de extremos usa el conjunto de blancos de esta
//   especificación: \t, \n, \v, \f, \r, espacio, U+001C–U+001F, U+0085,
//   U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F y
//   U+3000. U+FEFF no se recorta.
// - El troceado en líneas corta en \n, \r, \r\n, \v, \f, U+001C–U+001E,
//   U+0085, U+2028 y U+2029; un corte al final no produce línea vacía.
// - Las clases de caracteres son las categorías generales de Unicode
//   (\p{P}, \p{S}, \p{N}, \p{L}); «carácter de palabra» = letra, número
//   o «_».
// La conformidad con esta especificación la fijan las fixtures de
// fixtures/verify_fixtures.json.

export const SUMMARY_MIN_CHARS = 1780;
export const SUMMARY_MAX_CHARS = 1980;

const WHITESPACE =
  "\\t\\n\\u000b\\f\\r \\u001c-\\u001f\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const STRIP_RE = new RegExp(`^[${WHITESPACE}]+|[${WHITESPACE}]+$`, "g");
const LINE_SPLIT_RE = /\r\n|[\n\r\u000b\f\u001c\u001d\u001e\u0085\u2028\u2029]/;

/** Recorta los blancos de la especificación en ambos extremos. */
export function pyStrip(s: string): string {
  return s.replace(STRIP_RE, "");
}

/** Longitud en puntos de código Unicode. */
export function pyLen(s: string): number {
  return [...s].length;
}

/** Trocea en líneas por los cortes de la especificación. */
export function pySplitlines(s: string): string[] {
  if (s === "") return [];
  const parts = s.split(LINE_SPLIT_RE);
  if (parts[parts.length - 1] === "") parts.pop();
  return parts;
}

function countOccurrences(s: string, needle: string): number {
  return s.split(needle).length - 1;
}

/** Elimina el cercado Markdown exterior (``` o ```markdown) del resumen. */
export function cleanResult(result: string): string {
  if (!result) return "";
  let s = pyStrip(result);
  if (s.startsWith("```markdown") && s.endsWith("```") && pyLen(s) >= 14) {
    s = pyStrip(s.slice("```markdown".length, -3));
  } else if (s.startsWith("```") && s.endsWith("```") && pyLen(s) >= 6) {
    s = pyStrip(s.slice(3, -3));
  } else if (s.startsWith("```markdown")) {
    s = pyStrip(s.slice("```markdown".length));
    if (s.endsWith("```")) {
      s = pyStrip(s.slice(0, -3));
    }
  } else if (s.startsWith("```") && countOccurrences(s, "```") % 2 === 1) {
    const lines = pySplitlines(s);
    if (lines.length > 0 && (lines[0] as string).startsWith("```")) {
      s = pyStrip(lines.slice(1).join("\n"));
    }
  }
  return pyStrip(s);
}

const KEY_POINTS_RE =
  /^\s*(?:###|##|\*\*)\s*.*(?:🚨|💡|📌|🧠|🔑|⚡|🔍|📑|Punto|Puntos|Clave|Claves|Principal|Principales|Idea|Ideas|Implicaciones|An[aá]lisis|Hallazgos|Destacados|Contenido|Informaci[oó]n|Insight|Insights|Aspecto|Aspectos|Tema|Temas|Lecci[oó]n|Lecciones|Concepto|Conceptos|Nota|Notas|Detalle|Detalles|Importante|Importantes)/imu;

const CONCLUSION_RE =
  /^\s*(?:###|##|\*\*)\s*.*(?:🎯|🏁|📝|🎬|Conclusi[oó]n|Conclusiones|Resumen|S[ií]ntesis|Final|Finales|Cierre|Concluir|Definitiv[oa]|Resultado|Resultados|Takeaway|Takeaways|Recomendaci[oó]n|Recomendaciones|Balance|Moraleja)/imu;

const FOOTER_RE = /V[ií]deo\s+completo|link_placeholder|https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)/i;

const ENDING_URL_RE = /https?:\/\/[^\s)]+$/;

const VALID_END_CATEGORY_RE = /[\p{P}\p{S}\p{N}]/u;

const VALID_END_CHARS: ReadonlySet<string> = new Set([
  ".", "!", "?", ")", "]", '"', "'", "*", "_", "~", "`", ">", "/", "}", ":", "%", "$", "€", ";", "-",
  "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
]);

const LAST_WORD_RE = /([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)([^\p{L}\p{N}_\s]*)$/u;
const WORD_CHAR_RE = /[\p{L}\p{N}_]/u;

const TRUNCATED_CONNECTORS: ReadonlySet<string> = new Set([
  "y", "o", "e", "u", "de", "del", "el", "la", "los", "las", "un", "una", "unos", "unas",
  "con", "para", "por", "que", "como", "sin", "sobre", "tras",
]);

/**
 * Verifica un resumen contra la especificación.
 * Devuelve [es_válido, errores] con los textos de error exactos.
 */
export function verifySummary(summary: string): [boolean, string[]] {
  const errors: string[] = [];
  const cleaned = cleanResult(summary);

  const charCount = pyLen(cleaned);
  if (charCount > SUMMARY_MAX_CHARS) {
    errors.push(
      `Excede el límite de ${SUMMARY_MAX_CHARS} caracteres (${charCount} > ${SUMMARY_MAX_CHARS})`,
    );
  }
  if (charCount < SUMMARY_MIN_CHARS) {
    errors.push(
      `Demasiado corto: ${charCount} caracteres, por debajo del mínimo de ${SUMMARY_MIN_CHARS}. ` +
        "Desarrolla más cada punto con datos y contexto de la transcripción, sin inventar.",
    );
  }

  const lines = pySplitlines(cleaned)
    .map((l) => pyStrip(l))
    .filter((l) => l !== "");
  const firstLine = lines.length > 0 ? (lines[0] as string) : "";
  const hasTitle =
    firstLine !== "" &&
    !firstLine.startsWith("###") &&
    !firstLine.startsWith("- ") &&
    !firstLine.startsWith("* ") &&
    !firstLine.startsWith("1.");
  if (!hasTitle) {
    errors.push("Falta el título descriptivo o encabezado principal (ej. 📊 **Título**)");
  }

  if (!KEY_POINTS_RE.test(cleaned)) {
    errors.push("Falta la sección de puntos principales (ej. ### 🚨 Punto principal)");
  }

  if (!CONCLUSION_RE.test(cleaned)) {
    errors.push("Falta la sección de conclusión (ej. ### 🎯 Conclusión)");
  }

  if (!FOOTER_RE.test(cleaned)) {
    errors.push("Falta el enlace final de 'Video completo'");
  }

  if (countOccurrences(cleaned, "```") % 2 !== 0) {
    errors.push("Bloque de código sin cerrar (número impar de ```)");
  }

  const stripped = pyStrip(cleaned);
  if (stripped !== "") {
    if (stripped.endsWith("...") || stripped.endsWith("…")) {
      errors.push("El resumen finaliza con puntos suspensivos (truncado)");
    } else if (!ENDING_URL_RE.test(stripped)) {
      const chars = [...stripped];
      const lastChar = chars[chars.length - 1] as string;
      if (!VALID_END_CATEGORY_RE.test(lastChar) && !VALID_END_CHARS.has(lastChar)) {
        errors.push(
          `Oración final truncada o incompleta (termina en '${lastChar}' en lugar de puntuación válida)`,
        );
      }

      const lastWordMatch = LAST_WORD_RE.exec(stripped);
      if (lastWordMatch) {
        // La palabra final solo cuenta si el carácter anterior no es de
        // palabra (o no hay anterior): es el borde de palabra de la
        // especificación.
        const beforeChars = [...stripped.slice(0, lastWordMatch.index)];
        const before = beforeChars.length > 0 ? beforeChars[beforeChars.length - 1] : undefined;
        if (before === undefined || !WORD_CHAR_RE.test(before)) {
          const lastWord = (lastWordMatch[1] as string).toLowerCase();
          if (
            TRUNCATED_CONNECTORS.has(lastWord) &&
            lastChar !== ")" &&
            lastChar !== "]" &&
            lastChar !== '"' &&
            lastChar !== "'"
          ) {
            errors.push(`El resumen termina abruptamente con el conector '${lastWord}'`);
          }
        }
      }
    }
  }

  return [errors.length === 0, errors];
}

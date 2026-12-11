// Faithful port of verify_summary / clean_result from src/summarizer.py.
// Same band (1780-1980), same checks, same Spanish error texts — conformance
// is enforced by fixtures/verify_fixtures.json, generated from the Python
// implementation (tools/gen_fixtures.py) and run against both sides.
//
// Python↔JS divergences handled here:
// - Lengths: Python len() counts Unicode code points; JS .length counts
//   UTF-16 code units (an emoji counts 2). Everything uses pyLen().
// - str.strip(): Python strips \x1c-\x1f and \x85 (JS trim() does not) and
//   does not strip \ufeff (JS trim() does). pyStrip() uses Python's set.
// - str.splitlines(): Python also splits on \v, \f, \x1c-\x1e, \x85,
//   \u2028 and \u2029. pySplitlines() mirrors that.
// - unicodedata.category(): replaced by Unicode property escapes
//   (\p{P}/\p{S}/\p{N}), which are the same general categories.
// - \b in the last-word regex is ASCII-only in JS even with the u flag,
//   while Python's is Unicode-aware; the check is emulated manually with
//   \p{L}/\p{N} classes (Python \w == letters + numbers + '_', verified).

export const SUMMARY_MIN_CHARS = 1780; // banda de longitud (89-99 % de 2000, límite de Discord)
export const SUMMARY_MAX_CHARS = 1980;

const VALID_END_CHARS: ReadonlySet<string> = new Set([
  ".", "!", "?", ")", "]", '"', "'", "*", "_", "~", "`", ">", "/", "}", ":", "%", "$", "€", ";", "-",
  "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
]);

const TRUNCATED_CONNECTORS: ReadonlySet<string> = new Set([
  "y", "o", "e", "u", "de", "del", "el", "la", "los", "las", "un", "una", "unos", "unas",
  "con", "para", "por", "que", "como", "sin", "sobre", "tras",
]);

// Python whitespace for str.strip(): \t\n\v\f\r, space, \x1c-\x1f, \x85,
// \xa0, U+1680, U+2000-U+200A, U+2028, U+2029, U+202F, U+205F, U+3000.
const PY_WS_CLASS =
  "\\t\\n\\u000b\\f\\r \\u001c-\\u001f\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PY_STRIP_RE = new RegExp(`^[${PY_WS_CLASS}]+|[${PY_WS_CLASS}]+$`, "g");
const SPLITLINES_RE = /\r\n|[\n\r\u000b\f\u001c\u001d\u001e\u0085\u2028\u2029]/;

/** Python str.strip() equivalent. */
export function pyStrip(s: string): string {
  return s.replace(PY_STRIP_RE, "");
}

/** Python len() equivalent: Unicode code points. */
export function pyLen(s: string): number {
  return [...s].length;
}

/** Python str.splitlines() equivalent. */
export function pySplitlines(s: string): string[] {
  if (s === "") return [];
  const parts = s.split(SPLITLINES_RE);
  if (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

function countOccurrences(s: string, needle: string): number {
  return s.split(needle).length - 1;
}

/** Elimina delimitadores markdown exteriores del resumen. */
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

// Python: \b([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)[^\w\s]*$ — with Python \w == [\p{L}\p{N}_].
const LAST_WORD_RE = /([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)([^\p{L}\p{N}_\s]*)$/u;
const WORD_CHAR_RE = /[\p{L}\p{N}_]/u;

/**
 * Harness de verificación para resúmenes (port de verify_summary).
 * Devuelve la misma tupla que Python: [es_válido, errores].
 */
export function verifySummary(summary: string): [boolean, string[]] {
  const errors: string[] = [];
  const cleaned = cleanResult(summary);

  // Length gate: banda 1780-1980 (89-99 % del límite de Discord, 2000)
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

  // Title check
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

  // Key points section check
  if (!KEY_POINTS_RE.test(cleaned)) {
    errors.push("Falta la sección de puntos principales (ej. ### 🚨 Punto principal)");
  }

  // Conclusion section check
  if (!CONCLUSION_RE.test(cleaned)) {
    errors.push("Falta la sección de conclusión (ej. ### 🎯 Conclusión)");
  }

  // Footer link check
  if (!FOOTER_RE.test(cleaned)) {
    errors.push("Falta el enlace final de 'Video completo'");
  }

  // Code block closure check
  if (countOccurrences(cleaned, "```") % 2 !== 0) {
    errors.push("Bloque de código sin cerrar (número impar de ```)");
  }

  // Truncated sentence check
  const stripped = pyStrip(cleaned);
  if (stripped !== "") {
    if (stripped.endsWith("...") || stripped.endsWith("…")) {
      errors.push("El resumen finaliza con puntos suspensivos (truncado)");
    } else {
      const isEndingUrl = ENDING_URL_RE.test(stripped);
      if (!isEndingUrl) {
        const chars = [...stripped];
        const lastChar = chars[chars.length - 1] as string;
        const isValidEnd = VALID_END_CATEGORY_RE.test(lastChar) || VALID_END_CHARS.has(lastChar);
        if (!isValidEnd) {
          errors.push(
            `Oración final truncada o incompleta (termina en '${lastChar}' en lugar de puntuación válida)`,
          );
        }

        const lastWordMatch = LAST_WORD_RE.exec(stripped);
        if (lastWordMatch) {
          // Emulate Python's Unicode-aware \b: the match only counts if the
          // character before the word is not a word char (or there is none).
          const start = lastWordMatch.index;
          const beforeChars = [...stripped.slice(0, start)];
          const before = beforeChars.length > 0 ? beforeChars[beforeChars.length - 1] : undefined;
          const beforeIsWordChar = before !== undefined && WORD_CHAR_RE.test(before);
          if (!beforeIsWordChar) {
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
  }

  return [errors.length === 0, errors];
}

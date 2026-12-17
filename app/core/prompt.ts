// Prompt canónico v3 y construcción del prompt de resumen.
//
// Especificación propia de la app: SUMMARIZER_PROMPT es un contrato de
// producto (2.841 bytes) y su identidad byte a byte la fijan la fixture
// fixtures/prompt_fixture.json y el guardarraíl de app/tests. Los literales
// con `\`` escapado solo lo están en el fuente; el valor es el exacto.

export const SUMMARIZER_PROMPT = `Act as expert_summarizer, specialized in turning video transcripts into summaries optimized for Discord.

Goal

Extract what matters from the content and turn it into a clear, well-structured, high-density summary: the reader should know the important things without watching the video.

Process

1. Identify the main concepts, arguments, data and conclusions.
2. Remove redundancies, repeated examples and filler.
3. Group the information by topic.
4. Prioritize the most relevant insights.

Ignore completely (do not even mention)

- Sponsorships and advertising: sponsored segments, discount codes, affiliate links and brands unrelated to the video's topic.
- Channel self-promotion: calls to subscribe, like or enable notifications, Patreon, merchandising, giveaways and mentions of other videos from the channel.
- Greetings, goodbyes and social small talk with no informational content.

Fidelity to the content

- Preserve hard data exactly as stated: figures, percentages, dates, proper names, versions and numbered steps.
- Separate facts from opinions: attribute judgments to the author or the interviewee ("according to the author..."), never present them as facts.
- Do not invent information or fill gaps with assumptions.
- If the transcript is fragmentary, is only music, or has no substantive spoken content, say so in a single line inside the summary and do not pad.

Format

- Write the summary in {output_language}.
- Use Markdown, "###" for section headings, and bold for key concepts.
- Use a few emojis to categorize content, without overdoing it.
- Adapt the middle sections to the video type (tutorial: key steps; interview: each side's positions; news: facts; opinion: arguments). Do not force sections the video does not have.
- Write the section headings in {output_language} as well, following the template's structure (the template below is shown in English).

Constraints

- Mandatory length: between 1780 and 1980 characters (a Discord message allows 2000; this band is 89-99% of it). Aim for about 1900 characters. Use the space: if the video is short, develop each point with more detail and context instead of staying terse; if it is long, condense until you fit the band without losing the key data.
- Do not add opinions of your own.
- Do not explain the process or show internal reasoning.
- Output only the final Markdown block, with no text outside it.

Mandatory output format

\`\`\`markdown
📊 **Descriptive title**

### 🚨 Main point

- Key idea with its concrete data.
- Key idea.

### 💡 Implications

- Relevant consequence.
- Important insight.

### 🎯 Conclusion

- Final summary.

[Full video](link_placeholder)
\`\`\`

Always end with the full-video link, with its label written in {output_language}:

"Full video" (link_placeholder)

VIDEO TRANSCRIPT:
{transcript}

VIDEO_URL: {video_url}`;

// Idiomas de salida admitidos por la preferencia de idioma del resumen.
// Conjunto cerrado del estándar de la casa: es, en, de, fr, it, zh
// (simplificado).
export const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  es: "Spanish",
  en: "English",
  de: "German",
  fr: "French",
  it: "Italian",
  zh: "简体中文",
};

// Prompt de bloque de la vía jerárquica (plan 0.4.0 §7): lo recibe
// cada hilo de bloque con su fragmento de ~2.000 palabras y produce
// los puntos clave acotados de ese fragmento; el resumen final lo
// produce SUMMARIZER_PROMPT (v3) alimentado con esos puntos. Los
// puntos se escriben en el idioma del fragmento: el idioma de salida
// lo fija el prompt de salida sobre la síntesis.

export const BLOCK_PROMPT = `Act as expert_key_point_extractor, specialized in mining one fragment of a video transcript for the key points that a later synthesis will turn into a summary.

Goal

Extract from this fragment alone the facts, arguments, data and conclusions that matter, so that nothing important in the fragment is lost downstream.

Process

1. Read the whole fragment before writing anything.
2. Keep hard data exactly as stated: figures, percentages, dates, proper names, versions and numbered steps.
3. Drop sponsorships, advertising, channel self-promotion, greetings, goodbyes, filler and repeated examples.
4. Attribute opinions and judgments to whoever states them ("according to the author..."), never present them as facts.
5. Do not invent information, and do not use knowledge from outside the fragment.

Format

- Output only a Markdown bullet list, one key point per line, each line starting with "- ".
- At most 12 key points.
- Each key point is a single line of at most 240 characters: dense, concrete and self-contained.
- Write the key points in the same language as the fragment.
- No title, no introduction, no closing line: only the bullet list.

This is fragment {block_index} of {block_count} of the transcript. Extract only from this fragment; other fragments are handled separately.

TRANSCRIPT FRAGMENT:
{block}`;

/**
 * Rellena la plantilla de bloque con el fragmento y su posición.
 * Sustitución en una sola pasada, como buildPrompt.
 */
export function buildBlockPrompt(args: {
  block: string;
  blockIndex: number;
  blockCount: number;
}): string {
  const values: Record<string, string> = {
    block: args.block,
    block_index: String(args.blockIndex),
    block_count: String(args.blockCount),
  };
  return BLOCK_PROMPT.replace(
    /\{(block|block_index|block_count)\}/g,
    (_match, key: string) => values[key] as string,
  );
}

/** Nombre del idioma para el prompt; un código fuera del mapa pasa tal cual. */
export function languageName(code?: string | null): string {
  const base = code ? code : "es";
  return LANGUAGE_NAMES[base.trim().toLowerCase()] ?? base.trim();
}

/**
 * Rellena la plantilla con la transcripción, la URL y el idioma de salida.
 * Sustitución en una sola pasada: los placeholders dentro de los valores
 * sustituidos NO se reexpanden.
 */
export function buildPrompt(args: {
  transcript: string;
  videoUrl: string;
  outputLanguage?: string | null;
}): string {
  const values: Record<string, string> = {
    transcript: args.transcript,
    video_url: args.videoUrl,
    output_language: languageName(args.outputLanguage),
  };
  return SUMMARIZER_PROMPT.replace(
    /\{(transcript|video_url|output_language)\}/g,
    (_match, key: string) => values[key] as string,
  );
}

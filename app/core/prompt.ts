// Canonical prompt v3 — verbatim port of SUMMARIZER_PROMPT in
// src/summarizer.py. Byte-identity with the Python original is enforced by
// the conformance fixture (fixtures/prompt_fixture.json, generated from
// Python by tools/gen_fixtures.py). Do not edit one side without the other.
//
// The template literals' backticks are escaped (\`) only in source; the
// string value is exactly the Python one.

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

// Output languages admitted by the SUMMARY_LANGUAGE preference (same map as
// src/summarizer.py LANGUAGE_NAMES). CLOSED set of the languages standard:
// es, en, de, fr, it, zh (simplified).
export const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  es: "Spanish",
  en: "English",
  de: "German",
  fr: "French",
  it: "Italian",
  zh: "简体中文",
};

/** Language name for the prompt; codes outside the map pass through as-is. */
export function languageName(code?: string | null): string {
  const base = code ? code : "es";
  return LANGUAGE_NAMES[base.trim().toLowerCase()] ?? base.trim();
}

/**
 * Equivalent of Python's
 * SUMMARIZER_PROMPT.format(transcript=..., video_url=...,
 * output_language=language_name(output_language)).
 * Single-pass substitution, like str.format: placeholders inside the
 * substituted values are NOT re-expanded.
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

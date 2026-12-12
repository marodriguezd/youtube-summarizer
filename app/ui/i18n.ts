// UI string catalogs (mirror of src/i18n.py on the Python side): plain
// dictionaries per language and a t() with fallback lang -> en -> es -> key.
//
// CLOSED language set: es, en, de, fr, it, zh (simplified). Phase 1 ships
// the es (source) and en catalogs complete; de/fr/it/zh arrive in phase 2
// — until then their catalogs are empty and the fallback lands on en/es,
// so the UI keeps working in those languages' selections.

export const UI_LANGUAGES = ["es", "en", "de", "fr", "it", "zh"] as const;
export const DEFAULT_UI_LANGUAGE = "es";

const ES: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.hint":
    "Pega un enlace de YouTube y obtén el mismo resumen verificado del bot (banda 1780-1980 caracteres, listo para Discord).",
  "ui.urlLabel": "URL de YouTube",
  "ui.summarize": "Resumir",
  "ui.resultTitle": "Resumen",
  "ui.charCountTitle": "Caracteres (puntos de código Unicode)",
  "ui.charCount": "{count} caracteres (banda {min}-{max})",
  "ui.copy": "Copiar para Discord",
  "ui.settings": "⚙️ Ajustes",
  "ui.ngEmail": "NoteGPT — email",
  "ui.ngPassword": "NoteGPT — contraseña",
  "ui.geminiKey": "Gemini — API key",
  "ui.language": "Idioma (resumen e interfaz)",
  "ui.saveSettings": "Guardar ajustes",
  "ui.settingsHint":
    "Las claves se guardan solo en este dispositivo (ver README de la app para el detalle por plataforma) y solo se envían a NoteGPT y a Google.",
  "ui.copied": "Resumen copiado al portapapeles.",
  "ui.copyFallback":
    "No se pudo copiar automáticamente: el texto está seleccionado, cópialo manualmente.",
  "ui.settingsSaved": "Ajustes guardados.",
  "ui.stageTranscript": "Obteniendo la transcripción de NoteGPT…",
  "ui.stageSummary": "Generando el resumen con Gemini…",
  "ui.readyInBand": "Resumen listo, dentro de la banda.",
  "ui.readyOutBand":
    "Resumen listo (fuera de banda tras los reintentos; se entregó el intento más cercano).",
  "ui.unexpectedError": "Error inesperado: {message}",
  "ui.missingElement": "Falta el elemento #{id} en index.html",
  "ui.error.invalidUrl":
    "La URL no parece de YouTube. Pega un enlace válido (youtube.com/watch?v=… o youtu.be/…).",
  "ui.error.missingGeminiKey": "Falta la clave de Gemini: añádela en Ajustes.",
  "ui.error.missingNoteGpt":
    "Faltan las credenciales de NoteGPT (email y contraseña) en Ajustes: sin ellas no hay transcripción.",
  "ui.error.noTranscript":
    "NoteGPT no devolvió transcripción para este vídeo. Comprueba las credenciales o prueba con otro vídeo.",
  "ui.error.geminiFailed": "Gemini no pudo generar el resumen: {message}",
};

const EN: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.hint":
    "Paste a YouTube link and get the same verified summary as the bot (1780-1980 character band, ready for Discord).",
  "ui.urlLabel": "YouTube URL",
  "ui.summarize": "Summarize",
  "ui.resultTitle": "Summary",
  "ui.charCountTitle": "Characters (Unicode code points)",
  "ui.charCount": "{count} characters (band {min}-{max})",
  "ui.copy": "Copy for Discord",
  "ui.settings": "⚙️ Settings",
  "ui.ngEmail": "NoteGPT — email",
  "ui.ngPassword": "NoteGPT — password",
  "ui.geminiKey": "Gemini — API key",
  "ui.language": "Language (summary and interface)",
  "ui.saveSettings": "Save settings",
  "ui.settingsHint":
    "Keys are stored only on this device (see the app README for the per-platform detail) and are only sent to NoteGPT and Google.",
  "ui.copied": "Summary copied to the clipboard.",
  "ui.copyFallback":
    "Could not copy automatically: the text is selected, copy it manually.",
  "ui.settingsSaved": "Settings saved.",
  "ui.stageTranscript": "Fetching the transcript from NoteGPT…",
  "ui.stageSummary": "Generating the summary with Gemini…",
  "ui.readyInBand": "Summary ready, within the band.",
  "ui.readyOutBand":
    "Summary ready (out of band after retries; the closest attempt was delivered).",
  "ui.unexpectedError": "Unexpected error: {message}",
  "ui.missingElement": "Element #{id} is missing from index.html",
  "ui.error.invalidUrl":
    "The URL doesn't look like a YouTube URL. Paste a valid link (youtube.com/watch?v=… or youtu.be/…).",
  "ui.error.missingGeminiKey": "The Gemini key is missing: add it in Settings.",
  "ui.error.missingNoteGpt":
    "NoteGPT credentials (email and password) are missing in Settings: without them there is no transcript.",
  "ui.error.noTranscript":
    "NoteGPT returned no transcript for this video. Check the credentials or try another video.",
  "ui.error.geminiFailed": "Gemini could not generate the summary: {message}",
};

export type UiLanguage = (typeof UI_LANGUAGES)[number];

export const UI_CATALOGS: Readonly<Record<UiLanguage, Readonly<Record<string, string>>>> = {
  es: ES,
  en: EN,
  // Phase 2: de/fr/it/zh catalogs. Empty on purpose — t()'s fallback
  // chain lands on en/es in the meantime.
  de: {},
  fr: {},
  it: {},
  zh: {},
};

/** Normalizes a code ('en-US', 'ZH_cn'...) into the closed set. */
export function normalizeUiLanguage(code?: string | null): UiLanguage {
  const base = (code ?? "").trim().toLowerCase().replace("_", "-").split("-")[0] ?? "";
  return (UI_LANGUAGES as readonly string[]).includes(base)
    ? (base as UiLanguage)
    : DEFAULT_UI_LANGUAGE;
}

/** Translates `key` into `lang` (default es) with fallback en -> es -> key. */
export function t(
  key: string,
  lang?: string | null,
  params: Record<string, string | number> = {},
): string {
  const code = normalizeUiLanguage(lang ?? DEFAULT_UI_LANGUAGE);
  const en = UI_CATALOGS.en;
  const es = UI_CATALOGS.es;
  let text = UI_CATALOGS[code][key];
  if (text === undefined && code !== "en") text = en[key];
  if (text === undefined && code !== "es") text = es[key];
  if (text === undefined) text = key;
  for (const [name, value] of Object.entries(params)) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

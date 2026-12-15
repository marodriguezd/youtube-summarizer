// UI string catalogs (mirror of src/i18n.py on the Python side): plain
// dictionaries per language and a t() with fallback lang -> en -> es -> key.
//
// CLOSED language set: es, en, de, fr, it, zh (simplified). All six
// catalogs are complete; the fallback chain only kicks in for keys
// missing from a catalog.

export const UI_LANGUAGES = ["es", "en", "de", "fr", "it", "zh"] as const;
export const DEFAULT_UI_LANGUAGE = "es";

const ES: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.hint":
    "Pega un enlace de YouTube y obtén el mismo resumen verificado del bot (banda de 1780-1980 caracteres, listo para Discord).",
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
  "ui.settingsSaveFailed": "No se pudieron guardar los ajustes.",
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
  "ui.settingsSaveFailed": "The settings could not be saved.",
  "ui.stageTranscript": "Fetching the transcript from NoteGPT…",
  "ui.stageSummary": "Generating the summary with Gemini…",
  "ui.readyInBand": "Summary ready, within the band.",
  "ui.readyOutBand":
    "Summary ready (out of band after retries; the closest attempt was delivered).",
  "ui.unexpectedError": "Unexpected error: {message}",
  "ui.missingElement": "Element #{id} is missing from index.html",
  "ui.error.invalidUrl":
    "That doesn't look like a YouTube URL. Paste a valid link (youtube.com/watch?v=… or youtu.be/…).",
  "ui.error.missingGeminiKey": "The Gemini key is missing: add it in Settings.",
  "ui.error.missingNoteGpt":
    "NoteGPT credentials (email and password) are missing in Settings: without them there is no transcript.",
  "ui.error.noTranscript":
    "NoteGPT returned no transcript for this video. Check the credentials or try another video.",
  "ui.error.geminiFailed": "Gemini could not generate the summary: {message}",
};

const DE: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.hint":
    "Füge einen YouTube-Link ein und erhalte die gleiche verifizierte Zusammenfassung wie vom Bot (Band 1780-1980 Zeichen, bereit für Discord).",
  "ui.urlLabel": "YouTube-URL",
  "ui.summarize": "Zusammenfassen",
  "ui.resultTitle": "Zusammenfassung",
  "ui.charCountTitle": "Zeichen (Unicode-Codepunkte)",
  "ui.charCount": "{count} Zeichen (Band {min}-{max})",
  "ui.copy": "Für Discord kopieren",
  "ui.settings": "⚙️ Einstellungen",
  "ui.ngEmail": "NoteGPT — E-Mail",
  "ui.ngPassword": "NoteGPT — Passwort",
  "ui.geminiKey": "Gemini — API-Schlüssel",
  "ui.language": "Sprache (Zusammenfassung und Oberfläche)",
  "ui.saveSettings": "Einstellungen speichern",
  "ui.settingsHint":
    "Die Schlüssel werden nur auf diesem Gerät gespeichert (Details pro Plattform siehe App-README) und nur an NoteGPT und Google gesendet.",
  "ui.copied": "Zusammenfassung in die Zwischenablage kopiert.",
  "ui.copyFallback":
    "Automatisches Kopieren war nicht möglich: Der Text ist markiert, kopiere ihn manuell.",
  "ui.settingsSaved": "Einstellungen gespeichert.",
  "ui.settingsSaveFailed": "Die Einstellungen konnten nicht gespeichert werden.",
  "ui.stageTranscript": "Transkript wird von NoteGPT abgerufen…",
  "ui.stageSummary": "Zusammenfassung wird mit Gemini erstellt…",
  "ui.readyInBand": "Zusammenfassung fertig, innerhalb des Bandes.",
  "ui.readyOutBand":
    "Zusammenfassung fertig (nach den Wiederholungen außerhalb des Bandes; der nächstgelegene Versuch wurde übernommen).",
  "ui.unexpectedError": "Unerwarteter Fehler: {message}",
  "ui.missingElement": "Das Element #{id} fehlt in index.html",
  "ui.error.invalidUrl":
    "Die URL sieht nicht nach YouTube aus. Füge einen gültigen Link ein (youtube.com/watch?v=… oder youtu.be/…).",
  "ui.error.missingGeminiKey": "Der Gemini-Schlüssel fehlt: Trage ihn in den Einstellungen ein.",
  "ui.error.missingNoteGpt":
    "Die NoteGPT-Zugangsdaten (E-Mail und Passwort) fehlen in den Einstellungen: Ohne sie gibt es kein Transkript.",
  "ui.error.noTranscript":
    "NoteGPT hat für dieses Video kein Transkript zurückgegeben. Prüfe die Zugangsdaten oder versuche ein anderes Video.",
  "ui.error.geminiFailed": "Gemini konnte die Zusammenfassung nicht erstellen: {message}",
};

const FR: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.hint":
    "Colle un lien YouTube et obtiens le même résumé vérifié que le bot (plage de 1780 à 1980 caractères, prêt pour Discord).",
  "ui.urlLabel": "URL YouTube",
  "ui.summarize": "Résumer",
  "ui.resultTitle": "Résumé",
  "ui.charCountTitle": "Caractères (points de code Unicode)",
  "ui.charCount": "{count} caractères (plage {min}-{max})",
  "ui.copy": "Copier pour Discord",
  "ui.settings": "⚙️ Réglages",
  "ui.ngEmail": "NoteGPT — e-mail",
  "ui.ngPassword": "NoteGPT — mot de passe",
  "ui.geminiKey": "Gemini — clé API",
  "ui.language": "Langue (résumé et interface)",
  "ui.saveSettings": "Enregistrer les réglages",
  "ui.settingsHint":
    "Les clés sont conservées uniquement sur cet appareil (voir le README de l'app pour le détail par plateforme) et ne sont envoyées qu'à NoteGPT et à Google.",
  "ui.copied": "Résumé copié dans le presse-papiers.",
  "ui.copyFallback":
    "Copie automatique impossible : le texte est sélectionné, copie-le manuellement.",
  "ui.settingsSaved": "Réglages enregistrés.",
  "ui.settingsSaveFailed": "Impossible d'enregistrer les paramètres.",
  "ui.stageTranscript": "Récupération de la transcription depuis NoteGPT…",
  "ui.stageSummary": "Génération du résumé avec Gemini…",
  "ui.readyInBand": "Résumé prêt, dans la plage.",
  "ui.readyOutBand":
    "Résumé prêt (hors plage après les tentatives ; la tentative la plus proche a été livrée).",
  "ui.unexpectedError": "Erreur inattendue : {message}",
  "ui.missingElement": "L'élément #{id} est absent de index.html",
  "ui.error.invalidUrl":
    "L'URL ne ressemble pas à une URL YouTube. Colle un lien valide (youtube.com/watch?v=… ou youtu.be/…).",
  "ui.error.missingGeminiKey": "La clé Gemini est manquante : ajoute-la dans les Réglages.",
  "ui.error.missingNoteGpt":
    "Les identifiants NoteGPT (e-mail et mot de passe) manquent dans les Réglages : sans eux, pas de transcription.",
  "ui.error.noTranscript":
    "NoteGPT n'a renvoyé aucune transcription pour cette vidéo. Vérifie les identifiants ou essaie une autre vidéo.",
  "ui.error.geminiFailed": "Gemini n'a pas pu générer le résumé : {message}",
};

const IT: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.hint":
    "Incolla un link di YouTube e ottieni lo stesso riassunto verificato del bot (intervallo 1780-1980 caratteri, pronto per Discord).",
  "ui.urlLabel": "URL di YouTube",
  "ui.summarize": "Riassumi",
  "ui.resultTitle": "Riassunto",
  "ui.charCountTitle": "Caratteri (punti di codice Unicode)",
  "ui.charCount": "{count} caratteri (intervallo {min}-{max})",
  "ui.copy": "Copia per Discord",
  "ui.settings": "⚙️ Impostazioni",
  "ui.ngEmail": "NoteGPT — email",
  "ui.ngPassword": "NoteGPT — password",
  "ui.geminiKey": "Gemini — chiave API",
  "ui.language": "Lingua (riassunto e interfaccia)",
  "ui.saveSettings": "Salva impostazioni",
  "ui.settingsHint":
    "Le chiavi vengono salvate solo su questo dispositivo (vedi il README dell'app per i dettagli per piattaforma) e vengono inviate solo a NoteGPT e a Google.",
  "ui.copied": "Riassunto copiato negli appunti.",
  "ui.copyFallback":
    "Impossibile copiare automaticamente: il testo è selezionato, copialo manualmente.",
  "ui.settingsSaved": "Impostazioni salvate.",
  "ui.settingsSaveFailed": "Impossibile salvare le impostazioni.",
  "ui.stageTranscript": "Recupero della trascrizione da NoteGPT…",
  "ui.stageSummary": "Generazione del riassunto con Gemini…",
  "ui.readyInBand": "Riassunto pronto, entro l'intervallo.",
  "ui.readyOutBand":
    "Riassunto pronto (fuori intervallo dopo i tentativi; è stato consegnato il tentativo più vicino).",
  "ui.unexpectedError": "Errore imprevisto: {message}",
  "ui.missingElement": "L'elemento #{id} manca in index.html",
  "ui.error.invalidUrl":
    "L'URL non sembra di YouTube. Incolla un link valido (youtube.com/watch?v=… o youtu.be/…).",
  "ui.error.missingGeminiKey": "Manca la chiave di Gemini: aggiungila nelle Impostazioni.",
  "ui.error.missingNoteGpt":
    "Mancano le credenziali di NoteGPT (email e password) nelle Impostazioni: senza di esse non c'è trascrizione.",
  "ui.error.noTranscript":
    "NoteGPT non ha restituito alcuna trascrizione per questo video. Controlla le credenziali o prova con un altro video.",
  "ui.error.geminiFailed": "Gemini non è riuscito a generare il riassunto: {message}",
};

const ZH: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.hint":
    "粘贴一个 YouTube 链接,即可获得与机器人相同的已验证摘要(1780-1980 字符区间,可直接用于 Discord)。",
  "ui.urlLabel": "YouTube URL",
  "ui.summarize": "生成摘要",
  "ui.resultTitle": "摘要",
  "ui.charCountTitle": "字符数(Unicode 码点)",
  "ui.charCount": "{count} 个字符(区间 {min}-{max})",
  "ui.copy": "复制(用于 Discord)",
  "ui.settings": "⚙️ 设置",
  "ui.ngEmail": "NoteGPT — 邮箱",
  "ui.ngPassword": "NoteGPT — 密码",
  "ui.geminiKey": "Gemini — API 密钥",
  "ui.language": "语言(摘要和界面)",
  "ui.saveSettings": "保存设置",
  "ui.settingsHint":
    "密钥仅保存在此设备上(各平台的详情见应用 README),且仅发送给 NoteGPT 和 Google。",
  "ui.copied": "摘要已复制到剪贴板。",
  "ui.copyFallback": "无法自动复制:文本已选中,请手动复制。",
  "ui.settingsSaved": "设置已保存。",
  "ui.settingsSaveFailed": "无法保存设置。",
  "ui.stageTranscript": "正在从 NoteGPT 获取字幕…",
  "ui.stageSummary": "正在用 Gemini 生成摘要…",
  "ui.readyInBand": "摘要已就绪,在区间内。",
  "ui.readyOutBand": "摘要已就绪(重试后仍超出区间;已交付最接近的尝试结果)。",
  "ui.unexpectedError": "意外错误:{message}",
  "ui.missingElement": "index.html 中缺少元素 #{id}",
  "ui.error.invalidUrl":
    "该 URL 看起来不是 YouTube 链接。请粘贴有效的链接(youtube.com/watch?v=… 或 youtu.be/…)。",
  "ui.error.missingGeminiKey": "缺少 Gemini 密钥:请在设置中添加。",
  "ui.error.missingNoteGpt":
    "设置中缺少 NoteGPT 凭据(邮箱和密码):没有它们就无法获取字幕。",
  "ui.error.noTranscript": "NoteGPT 未返回该视频的字幕。请检查凭据或换一个视频重试。",
  "ui.error.geminiFailed": "Gemini 无法生成摘要:{message}",
};

export type UiLanguage = (typeof UI_LANGUAGES)[number];

export const UI_CATALOGS: Readonly<Record<UiLanguage, Readonly<Record<string, string>>>> = {
  es: ES,
  en: EN,
  de: DE,
  fr: FR,
  it: IT,
  zh: ZH,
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

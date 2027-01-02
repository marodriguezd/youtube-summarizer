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
  "ui.bandPill": "Banda 1780–1980",
  "ui.hint":
    "Pega un enlace de YouTube y obtén el mismo resumen verificado del bot (banda de 1780-1980 caracteres, listo para Discord).",
  "ui.urlLabel": "URL de YouTube",
  "ui.summarize": "Resumir",
  "ui.resultTitle": "Resumen",
  "ui.charCountTitle": "Caracteres (puntos de código Unicode)",
  "ui.charCount": "{count} caracteres (banda {min}-{max})",
  "ui.copy": "Discord",
  "ui.navSummarize": "🎬 Resumir",
  "ui.navHistory": "🕘 Historial",
  "ui.navSettings": "⚙️ Ajustes",
  "ui.navMain": "Navegación principal",
  "ui.copyWhatsApp": "WhatsApp",
  "ui.copiedWhatsApp": "Resumen copiado en formato WhatsApp.",
  "ui.copyTelegram": "Telegram",
  "ui.copiedTelegram": "Resumen copiado en formato Telegram.",
  "ui.historyEmpty": "Aún no hay resúmenes guardados.",
  "ui.historyTitle": "Tus resúmenes",
  "ui.historyCount": "{count} guardados",
  "ui.historyEmptyHint":
    "Cuando resumas un vídeo, su resumen verificado se guardará aquí para copiarlo cuando quieras: Discord, WhatsApp o Telegram.",
  "ui.historyEmptyCta": "Resumir mi primer vídeo",
  "ui.historyClear": "Vaciar historial",
  "ui.historyClearConfirm": "¿Borrar todo el historial de resúmenes?",
  "ui.cancel": "Cancelar",
  "ui.historyDelete": "Borrar",
  "ui.back": "Volver",
  "ui.settings": "⚙️ Ajustes",
  "ui.settingsTitle": "Credenciales e idioma",
  "ui.settingsGroupCredentials": "Credenciales",
  "ui.settingsGroupPreferences": "Preferencias",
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
  "ui.stageNoteGpt": "Obteniendo la transcripción de NoteGPT…",
  "ui.stageCaptions": "Obteniendo los subtítulos de YouTube…",
  "ui.stageSummary": "Generando el resumen con Gemini…",
  "ui.viewSummarizeTitle": "Pega un enlace y resume",
  "ui.viewSummarizeNote": "El mismo resumen verificado del bot",
  "ui.latestTitle": "Último resumen",
  "ui.stepNoteGpt": "Transcripción · NoteGPT",
  "ui.stepCaptions": "Subtítulos · respaldo",
  "ui.stepSummary": "Resumen · Gemini",
  "ui.workingNoteGpt": "Obteniendo la transcripción",
  "ui.workingCaptions": "Obteniendo los subtítulos",
  "ui.workingSummary": "Generando el resumen",
  "ui.longSummaryNote": "Esto puede tardar un poco más de lo habitual.",
  "ui.readyInBand": "Resumen listo, dentro de la banda.",
  "ui.readyOutBand":
    "No se entregó ningún resumen (ningún intento entró en la banda tras los reintentos).",
  "ui.unexpectedError": "Error inesperado: {message}",
  "ui.missingElement": "Falta el elemento #{id} en index.html",
  "ui.error.invalidUrl":
    "La URL no parece de YouTube. Pega un enlace válido (youtube.com/watch?v=… o youtu.be/…).",
  "ui.error.missingGeminiKey": "Falta la clave de Gemini: añádela en Ajustes.",
  "ui.error.noTranscript":
    "No se pudo obtener la transcripción de este vídeo (ni de NoteGPT ni de los subtítulos de YouTube). Prueba con otro vídeo.",
  "ui.error.geminiFailed": "Gemini no pudo generar el resumen: {message}",
};

const EN: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.bandPill": "Band 1780–1980",
  "ui.hint":
    "Paste a YouTube link and get the same verified summary as the bot (1780-1980 character band, ready for Discord).",
  "ui.urlLabel": "YouTube URL",
  "ui.summarize": "Summarize",
  "ui.resultTitle": "Summary",
  "ui.charCountTitle": "Characters (Unicode code points)",
  "ui.charCount": "{count} characters (band {min}-{max})",
  "ui.copy": "Discord",
  "ui.navSummarize": "🎬 Summarize",
  "ui.navHistory": "🕘 History",
  "ui.navSettings": "⚙️ Settings",
  "ui.navMain": "Main navigation",
  "ui.copyWhatsApp": "WhatsApp",
  "ui.copiedWhatsApp": "Summary copied in WhatsApp format.",
  "ui.copyTelegram": "Telegram",
  "ui.copiedTelegram": "Summary copied in Telegram format.",
  "ui.historyEmpty": "No saved summaries yet.",
  "ui.historyTitle": "Your summaries",
  "ui.historyCount": "{count} saved",
  "ui.historyEmptyHint":
    "When you summarize a video, its verified summary will be saved here so you can copy it whenever you like: Discord, WhatsApp or Telegram.",
  "ui.historyEmptyCta": "Summarize my first video",
  "ui.historyClear": "Clear history",
  "ui.historyClearConfirm": "Delete the whole summary history?",
  "ui.cancel": "Cancel",
  "ui.historyDelete": "Delete",
  "ui.back": "Back",
  "ui.settings": "⚙️ Settings",
  "ui.settingsTitle": "Credentials and language",
  "ui.settingsGroupCredentials": "Credentials",
  "ui.settingsGroupPreferences": "Preferences",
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
  "ui.stageNoteGpt": "Fetching the transcript from NoteGPT…",
  "ui.stageCaptions": "Fetching the captions from YouTube…",
  "ui.stageSummary": "Generating the summary with Gemini…",
  "ui.viewSummarizeTitle": "Paste a link and summarize",
  "ui.viewSummarizeNote": "The same verified summary as the bot",
  "ui.latestTitle": "Latest summary",
  "ui.stepNoteGpt": "Transcript · NoteGPT",
  "ui.stepCaptions": "Captions · fallback",
  "ui.stepSummary": "Summary · Gemini",
  "ui.workingNoteGpt": "Fetching the transcript",
  "ui.workingCaptions": "Fetching the captions",
  "ui.workingSummary": "Generating the summary",
  "ui.longSummaryNote": "This may take a little longer than usual.",
  "ui.readyInBand": "Summary ready, within the band.",
  "ui.readyOutBand":
    "No summary delivered (no attempt entered the band after retries).",
  "ui.unexpectedError": "Unexpected error: {message}",
  "ui.missingElement": "Element #{id} is missing from index.html",
  "ui.error.invalidUrl":
    "That doesn't look like a YouTube URL. Paste a valid link (youtube.com/watch?v=… or youtu.be/…).",
  "ui.error.missingGeminiKey": "The Gemini key is missing: add it in Settings.",
  "ui.error.noTranscript":
    "Could not get this video's transcript (neither from NoteGPT nor from YouTube captions). Try another video.",
  "ui.error.geminiFailed": "Gemini could not generate the summary: {message}",
};

const DE: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.bandPill": "Band 1780–1980",
  "ui.hint":
    "Füge einen YouTube-Link ein und erhalte die gleiche verifizierte Zusammenfassung wie vom Bot (Band 1780-1980 Zeichen, bereit für Discord).",
  "ui.urlLabel": "YouTube-URL",
  "ui.summarize": "Zusammenfassen",
  "ui.resultTitle": "Zusammenfassung",
  "ui.charCountTitle": "Zeichen (Unicode-Codepunkte)",
  "ui.charCount": "{count} Zeichen (Band {min}-{max})",
  "ui.copy": "Discord",
  "ui.navSummarize": "🎬 Zusammenfassen",
  "ui.navHistory": "🕘 Verlauf",
  "ui.navSettings": "⚙️ Einstellungen",
  "ui.navMain": "Hauptnavigation",
  "ui.copyWhatsApp": "WhatsApp",
  "ui.copiedWhatsApp": "Zusammenfassung im WhatsApp-Format kopiert.",
  "ui.copyTelegram": "Telegram",
  "ui.copiedTelegram": "Zusammenfassung im Telegram-Format kopiert.",
  "ui.historyEmpty": "Noch keine gespeicherten Zusammenfassungen.",
  "ui.historyTitle": "Deine Zusammenfassungen",
  "ui.historyCount": "{count} gespeichert",
  "ui.historyEmptyHint":
    "Wenn du ein Video zusammenfasst, wird seine geprüfte Zusammenfassung hier gespeichert, damit du sie jederzeit kopieren kannst: Discord, WhatsApp oder Telegram.",
  "ui.historyEmptyCta": "Mein erstes Video zusammenfassen",
  "ui.historyClear": "Verlauf leeren",
  "ui.historyClearConfirm": "Den gesamten Verlauf der Zusammenfassungen löschen?",
  "ui.cancel": "Abbrechen",
  "ui.historyDelete": "Löschen",
  "ui.back": "Zurück",
  "ui.settings": "⚙️ Einstellungen",
  "ui.settingsTitle": "Zugangsdaten und Sprache",
  "ui.settingsGroupCredentials": "Zugangsdaten",
  "ui.settingsGroupPreferences": "Allgemein",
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
  "ui.stageNoteGpt": "Transkript wird von NoteGPT abgerufen…",
  "ui.stageCaptions": "Untertitel werden von YouTube abgerufen…",
  "ui.stageSummary": "Zusammenfassung wird mit Gemini erstellt…",
  "ui.viewSummarizeTitle": "Link einfügen und zusammenfassen",
  "ui.viewSummarizeNote": "Dieselbe verifizierte Zusammenfassung wie der Bot",
  "ui.latestTitle": "Letzte Zusammenfassung",
  "ui.stepNoteGpt": "Transkript · NoteGPT",
  "ui.stepCaptions": "Untertitel · Fallback",
  "ui.stepSummary": "Zusammenfassung · Gemini",
  "ui.workingNoteGpt": "Transkript wird abgerufen",
  "ui.workingCaptions": "Untertitel werden abgerufen",
  "ui.workingSummary": "Zusammenfassung wird erstellt",
  "ui.longSummaryNote": "Das kann etwas länger als üblich dauern.",
  "ui.readyInBand": "Zusammenfassung fertig, innerhalb des Bandes.",
  "ui.readyOutBand":
    "Keine Zusammenfassung übernommen (kein Versuch lag nach den Wiederholungen innerhalb des Bandes).",
  "ui.unexpectedError": "Unerwarteter Fehler: {message}",
  "ui.missingElement": "Das Element #{id} fehlt in index.html",
  "ui.error.invalidUrl":
    "Die URL sieht nicht nach YouTube aus. Füge einen gültigen Link ein (youtube.com/watch?v=… oder youtu.be/…).",
  "ui.error.missingGeminiKey": "Der Gemini-Schlüssel fehlt: Trage ihn in den Einstellungen ein.",
  "ui.error.noTranscript":
    "Das Transkript dieses Videos konnte nicht geladen werden (weder von NoteGPT noch aus den YouTube-Untertiteln). Versuche ein anderes Video.",
  "ui.error.geminiFailed": "Gemini konnte die Zusammenfassung nicht erstellen: {message}",
};

const FR: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.bandPill": "Plage 1780–1980",
  "ui.hint":
    "Colle un lien YouTube et obtiens le même résumé vérifié que le bot (plage de 1780 à 1980 caractères, prêt pour Discord).",
  "ui.urlLabel": "URL YouTube",
  "ui.summarize": "Résumer",
  "ui.resultTitle": "Résumé",
  "ui.charCountTitle": "Caractères (points de code Unicode)",
  "ui.charCount": "{count} caractères (plage {min}-{max})",
  "ui.copy": "Discord",
  "ui.navSummarize": "🎬 Résumer",
  "ui.navHistory": "🕘 Historique",
  "ui.navSettings": "⚙️ Réglages",
  "ui.navMain": "Navigation principale",
  "ui.copyWhatsApp": "WhatsApp",
  "ui.copiedWhatsApp": "Résumé copié au format WhatsApp.",
  "ui.copyTelegram": "Telegram",
  "ui.copiedTelegram": "Résumé copié au format Telegram.",
  "ui.historyEmpty": "Aucun résumé enregistré pour le moment.",
  "ui.historyTitle": "Vos résumés",
  "ui.historyCount": "{count} enregistrés",
  "ui.historyEmptyHint":
    "Lorsque vous résumerez une vidéo, son résumé vérifié sera enregistré ici pour que vous puissiez le copier quand vous voudrez : Discord, WhatsApp ou Telegram.",
  "ui.historyEmptyCta": "Résumer ma première vidéo",
  "ui.historyClear": "Vider l'historique",
  "ui.historyClearConfirm": "Supprimer tout l'historique des résumés ?",
  "ui.cancel": "Annuler",
  "ui.historyDelete": "Supprimer",
  "ui.back": "Retour",
  "ui.settings": "⚙️ Réglages",
  "ui.settingsTitle": "Identifiants et langue",
  "ui.settingsGroupCredentials": "Identifiants",
  "ui.settingsGroupPreferences": "Préférences",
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
  "ui.stageNoteGpt": "Récupération de la transcription depuis NoteGPT…",
  "ui.stageCaptions": "Récupération des sous-titres depuis YouTube…",
  "ui.stageSummary": "Génération du résumé avec Gemini…",
  "ui.viewSummarizeTitle": "Colle un lien et résume",
  "ui.viewSummarizeNote": "Le même résumé vérifié que le bot",
  "ui.latestTitle": "Dernier résumé",
  "ui.stepNoteGpt": "Transcription · NoteGPT",
  "ui.stepCaptions": "Sous-titres · secours",
  "ui.stepSummary": "Résumé · Gemini",
  "ui.workingNoteGpt": "Récupération de la transcription",
  "ui.workingCaptions": "Récupération des sous-titres",
  "ui.workingSummary": "Génération du résumé",
  "ui.longSummaryNote": "Cela peut prendre un peu plus de temps que d'habitude.",
  "ui.readyInBand": "Résumé prêt, dans la plage.",
  "ui.readyOutBand":
    "Aucun résumé livré (aucune tentative n'est entrée dans la plage après les tentatives).",
  "ui.unexpectedError": "Erreur inattendue : {message}",
  "ui.missingElement": "L'élément #{id} est absent de index.html",
  "ui.error.invalidUrl":
    "L'URL ne ressemble pas à une URL YouTube. Colle un lien valide (youtube.com/watch?v=… ou youtu.be/…).",
  "ui.error.missingGeminiKey": "La clé Gemini est manquante : ajoute-la dans les Réglages.",
  "ui.error.noTranscript":
    "Impossible d'obtenir la transcription de cette vidéo (ni via NoteGPT ni via les sous-titres YouTube). Essaie une autre vidéo.",
  "ui.error.geminiFailed": "Gemini n'a pas pu générer le résumé : {message}",
};

const IT: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.bandPill": "Fascia 1780–1980",
  "ui.hint":
    "Incolla un link di YouTube e ottieni lo stesso riassunto verificato del bot (intervallo 1780-1980 caratteri, pronto per Discord).",
  "ui.urlLabel": "URL di YouTube",
  "ui.summarize": "Riassumi",
  "ui.resultTitle": "Riassunto",
  "ui.charCountTitle": "Caratteri (punti di codice Unicode)",
  "ui.charCount": "{count} caratteri (intervallo {min}-{max})",
  "ui.copy": "Discord",
  "ui.navSummarize": "🎬 Riassumi",
  "ui.navHistory": "🕘 Cronologia",
  "ui.navSettings": "⚙️ Impostazioni",
  "ui.navMain": "Navigazione principale",
  "ui.copyWhatsApp": "WhatsApp",
  "ui.copiedWhatsApp": "Riepilogo copiato in formato WhatsApp.",
  "ui.copyTelegram": "Telegram",
  "ui.copiedTelegram": "Riepilogo copiato in formato Telegram.",
  "ui.historyEmpty": "Nessun riepilogo salvato.",
  "ui.historyTitle": "I tuoi riepiloghi",
  "ui.historyCount": "{count} salvati",
  "ui.historyEmptyHint":
    "Quando riepiloghi un video, il suo riepilogo verificato viene salvato qui per poterlo copiare quando vuoi: Discord, WhatsApp o Telegram.",
  "ui.historyEmptyCta": "Riassumi il mio primo video",
  "ui.historyClear": "Svuota cronologia",
  "ui.historyClearConfirm": "Eliminare tutta la cronologia dei riepiloghi?",
  "ui.cancel": "Annulla",
  "ui.historyDelete": "Elimina",
  "ui.back": "Indietro",
  "ui.settings": "⚙️ Impostazioni",
  "ui.settingsTitle": "Credenziali e lingua",
  "ui.settingsGroupCredentials": "Credenziali",
  "ui.settingsGroupPreferences": "Preferenze",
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
  "ui.stageNoteGpt": "Recupero della trascrizione da NoteGPT…",
  "ui.stageCaptions": "Recupero dei sottotitoli da YouTube…",
  "ui.stageSummary": "Generazione del riassunto con Gemini…",
  "ui.viewSummarizeTitle": "Incolla un link e riassumi",
  "ui.viewSummarizeNote": "Lo stesso riepilogo verificato del bot",
  "ui.latestTitle": "Ultimo riepilogo",
  "ui.stepNoteGpt": "Trascrizione · NoteGPT",
  "ui.stepCaptions": "Sottotitoli · riserva",
  "ui.stepSummary": "Riepilogo · Gemini",
  "ui.workingNoteGpt": "Recupero della trascrizione",
  "ui.workingCaptions": "Recupero dei sottotitoli",
  "ui.workingSummary": "Generazione del riepilogo",
  "ui.longSummaryNote": "Potrebbe richiedere un po' più di tempo del solito.",
  "ui.readyInBand": "Riassunto pronto, entro l'intervallo.",
  "ui.readyOutBand":
    "Nessun riassunto consegnato (nessun tentativo è rientrato nell'intervallo dopo i tentativi).",
  "ui.unexpectedError": "Errore imprevisto: {message}",
  "ui.missingElement": "L'elemento #{id} manca in index.html",
  "ui.error.invalidUrl":
    "L'URL non sembra di YouTube. Incolla un link valido (youtube.com/watch?v=… o youtu.be/…).",
  "ui.error.missingGeminiKey": "Manca la chiave di Gemini: aggiungila nelle Impostazioni.",
  "ui.error.noTranscript":
    "Impossibile ottenere la trascrizione di questo video (né da NoteGPT né dai sottotitoli di YouTube). Prova con un altro video.",
  "ui.error.geminiFailed": "Gemini non è riuscito a generare il riassunto: {message}",
};

const ZH: Readonly<Record<string, string>> = {
  "ui.appTitle": "📊 YouTube Summarizer",
  "ui.bandPill": "区间 1780–1980",
  "ui.hint":
    "粘贴一个 YouTube 链接,即可获得与机器人相同的已验证摘要(1780-1980 字符区间,可直接用于 Discord)。",
  "ui.urlLabel": "YouTube URL",
  "ui.summarize": "生成摘要",
  "ui.resultTitle": "摘要",
  "ui.charCountTitle": "字符数(Unicode 码点)",
  "ui.charCount": "{count} 个字符(区间 {min}-{max})",
  "ui.copy": "Discord",
  "ui.navSummarize": "🎬 摘要",
  "ui.navHistory": "🕘 历史",
  "ui.navSettings": "⚙️ 设置",
  "ui.navMain": "主导航",
  "ui.copyWhatsApp": "WhatsApp",
  "ui.copiedWhatsApp": "已按 WhatsApp 格式复制摘要。",
  "ui.copyTelegram": "Telegram",
  "ui.copiedTelegram": "已按 Telegram 格式复制摘要。",
  "ui.historyEmpty": "暂无已保存的摘要。",
  "ui.historyTitle": "你的摘要",
  "ui.historyCount": "已保存 {count} 条",
  "ui.historyEmptyHint":
    "当你总结某个视频时，经核验的摘要会保存在这里，方便你随时复制到 Discord、WhatsApp 或 Telegram。",
  "ui.historyEmptyCta": "总结我的第一个视频",
  "ui.historyClear": "清空历史",
  "ui.historyClearConfirm": "删除全部摘要历史？",
  "ui.cancel": "取消",
  "ui.historyDelete": "删除",
  "ui.back": "返回",
  "ui.settings": "⚙️ 设置",
  "ui.settingsTitle": "凭据与语言",
  "ui.settingsGroupCredentials": "凭据",
  "ui.settingsGroupPreferences": "偏好设置",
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
  "ui.stageNoteGpt": "正在从 NoteGPT 获取字幕…",
  "ui.stageCaptions": "正在从 YouTube 获取字幕…",
  "ui.stageSummary": "正在用 Gemini 生成摘要…",
  "ui.viewSummarizeTitle": "粘贴链接并生成摘要",
  "ui.viewSummarizeNote": "与机器人相同的已验证摘要",
  "ui.latestTitle": "最新摘要",
  "ui.stepNoteGpt": "转录 · NoteGPT",
  "ui.stepCaptions": "字幕 · 备用",
  "ui.stepSummary": "摘要 · Gemini",
  "ui.workingNoteGpt": "正在获取转录文本",
  "ui.workingCaptions": "正在获取字幕",
  "ui.workingSummary": "正在生成摘要",
  "ui.longSummaryNote": "这可能比平时需要多一点时间。",
  "ui.readyInBand": "摘要已就绪,在区间内。",
  "ui.readyOutBand": "未交付摘要(重试后仍无尝试进入区间)。",
  "ui.unexpectedError": "意外错误:{message}",
  "ui.missingElement": "index.html 中缺少元素 #{id}",
  "ui.error.invalidUrl":
    "该 URL 看起来不是 YouTube 链接。请粘贴有效的链接(youtube.com/watch?v=… 或 youtu.be/…)。",
  "ui.error.missingGeminiKey": "缺少 Gemini 密钥:请在设置中添加。",
  "ui.error.noTranscript": "无法获取此视频的转录（NoteGPT 和 YouTube 字幕均失败）。请换一个视频重试。",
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

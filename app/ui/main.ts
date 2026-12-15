// DOM wiring for the single-page UI. All logic lives in controller.ts and
// core/; this file only moves data between the page and the controller.
// Every visible string comes from ui/i18n.ts: the single language
// preference (settings.outputLanguage) drives BOTH the summary language
// and the UI language.

import { LANGUAGE_NAMES } from "../core/prompt";
import { SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "../core/verify";
import { SummarizeError, summarizeVideo } from "./controller";
import { createHttpClient } from "./http";
import { normalizeUiLanguage, t } from "./i18n";
import {
  DEFAULT_SETTINGS,
  createSettingsStore,
  type AppSettings,
  type SettingsStore,
} from "./settings";

let store: SettingsStore | null = null;
let settings: AppSettings = { ...DEFAULT_SETTINGS };

function currentLang(): string {
  return normalizeUiLanguage(settings.outputLanguage);
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(t("ui.missingElement", currentLang(), { id }));
  return node as T;
}

const urlInput = el<HTMLInputElement>("url");
const summarizeForm = el<HTMLFormElement>("summarize-form");
const summarizeButton = el<HTMLButtonElement>("summarize");
const statusEl = el<HTMLParagraphElement>("status");
const errorEl = el<HTMLParagraphElement>("error");
const resultSection = el<HTMLElement>("result-section");
const resultEl = el<HTMLPreElement>("result");
const charCountEl = el<HTMLSpanElement>("char-count");
const copyButton = el<HTMLButtonElement>("copy");
const settingsForm = el<HTMLFormElement>("settings-form");
const ngEmailInput = el<HTMLInputElement>("ng-email");
const ngPasswordInput = el<HTMLInputElement>("ng-password");
const geminiKeyInput = el<HTMLInputElement>("gemini-key");
const languageSelect = el<HTMLSelectElement>("language");

for (const [code, name] of Object.entries(LANGUAGE_NAMES)) {
  const option = document.createElement("option");
  option.value = code;
  option.textContent = name;
  languageSelect.append(option);
}

/** Re-renders every static string of the page in the current language. */
function applyLanguage(): void {
  const lang = currentLang();
  document.documentElement.lang = lang;
  el("app-title").textContent = t("ui.appTitle", lang);
  el("app-hint").textContent = t("ui.hint", lang);
  el("url-label").textContent = t("ui.urlLabel", lang);
  summarizeButton.textContent = t("ui.summarize", lang);
  el("result-title").textContent = t("ui.resultTitle", lang);
  charCountEl.title = t("ui.charCountTitle", lang);
  copyButton.textContent = t("ui.copy", lang);
  el("settings-summary").textContent = t("ui.settings", lang);
  el("ng-email-label").textContent = t("ui.ngEmail", lang);
  el("ng-password-label").textContent = t("ui.ngPassword", lang);
  el("gemini-key-label").textContent = t("ui.geminiKey", lang);
  el("language-label").textContent = t("ui.language", lang);
  el<HTMLButtonElement>("save-settings").textContent = t("ui.saveSettings", lang);
  el("settings-hint").textContent = t("ui.settingsHint", lang);
}

function fillSettingsForm(): void {
  ngEmailInput.value = settings.ngEmail;
  ngPasswordInput.value = settings.ngPassword;
  geminiKeyInput.value = settings.geminiApiKey;
  languageSelect.value = settings.outputLanguage;
}

function readSettingsForm(): AppSettings {
  return {
    ngEmail: ngEmailInput.value.trim(),
    ngPassword: ngPasswordInput.value,
    geminiApiKey: geminiKeyInput.value.trim(),
    outputLanguage: languageSelect.value || DEFAULT_SETTINGS.outputLanguage,
  };
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function setError(text: string): void {
  errorEl.textContent = text;
}

async function copySummary(): Promise<void> {
  const text = resultEl.textContent ?? "";
  const lang = currentLang();
  try {
    await navigator.clipboard.writeText(text);
    setStatus(t("ui.copied", lang));
  } catch {
    // WebViews without clipboard permission: fall back to manual selection.
    const range = document.createRange();
    range.selectNodeContents(resultEl);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    setStatus(t("ui.copyFallback", lang));
  }
}

function persistSettings(announce = false): void {
  if (!store) return;
  // Sin promesas flotantes (M-T4): un fallo al guardar se muestra,
  // no se pierde como rechazo sin manejar.
  void store
    .save(settings)
    .then(() => {
      if (announce) setStatus(t("ui.settingsSaved", currentLang()));
    })
    .catch(() => setError(t("ui.settingsSaveFailed", currentLang())));
}

async function init(): Promise<void> {
  store = await createSettingsStore();
  settings = await store.load();
  fillSettingsForm();
  applyLanguage();

  languageSelect.addEventListener("change", () => {
    settings = readSettingsForm();
    applyLanguage();
    persistSettings();
  });

  settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    settings = readSettingsForm();
    applyLanguage();
    persistSettings(true);
  });

  summarizeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void run();
  });

  copyButton.addEventListener("click", () => {
    void copySummary();
  });
}

async function run(): Promise<void> {
  setError("");
  resultSection.hidden = true;
  summarizeButton.disabled = true;
  // Settings may have been edited without pressing "Guardar ajustes".
  settings = readSettingsForm();
  applyLanguage();
  persistSettings();
  const lang = currentLang();
  try {
    const http = await createHttpClient();
    const result = await summarizeVideo(
      {
        http,
        settings,
        onStage: (stage) =>
          setStatus(
            stage === "transcript"
              ? t("ui.stageTranscript", lang)
              : t("ui.stageSummary", lang),
          ),
      },
      urlInput.value,
    );
    resultEl.textContent = result.summary;
    charCountEl.textContent = t("ui.charCount", lang, {
      count: result.charCount,
      min: SUMMARY_MIN_CHARS,
      max: SUMMARY_MAX_CHARS,
    });
    charCountEl.className = result.inBand ? "in-band" : "out-of-band";
    resultSection.hidden = false;
    setStatus(t(result.inBand ? "ui.readyInBand" : "ui.readyOutBand", lang));
  } catch (e) {
    setStatus("");
    setError(
      e instanceof SummarizeError
        ? e.message
        : t("ui.unexpectedError", lang, {
            message: e instanceof Error ? e.message : String(e),
          }),
    );
  } finally {
    summarizeButton.disabled = false;
  }
}

// Si el almacén falla al arrancar, la página lo dice (M-T3): antes
// moría en silencio, sin listeners ni error visible.
void init().catch((e: unknown) => {
  setError(e instanceof Error ? e.message : String(e));
});

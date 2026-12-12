// DOM wiring for the single-page UI. All logic lives in controller.ts and
// core/; this file only moves data between the page and the controller.

import { LANGUAGE_NAMES } from "../core/prompt";
import { SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "../core/verify";
import { SummarizeError, summarizeVideo } from "./controller";
import { createHttpClient } from "./http";
import {
  DEFAULT_SETTINGS,
  createSettingsStore,
  type AppSettings,
  type SettingsStore,
} from "./settings";

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Falta el elemento #${id} en index.html`);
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

let store: SettingsStore | null = null;
let settings: AppSettings = { ...DEFAULT_SETTINGS };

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
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Resumen copiado al portapapeles.");
  } catch {
    // WebViews without clipboard permission: fall back to manual selection.
    const range = document.createRange();
    range.selectNodeContents(resultEl);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    setStatus("No se pudo copiar automáticamente: el texto está seleccionado, cópialo manualmente.");
  }
}

async function init(): Promise<void> {
  store = await createSettingsStore();
  settings = await store.load();
  fillSettingsForm();

  settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    settings = readSettingsForm();
    void store?.save(settings).then(() => setStatus("Ajustes guardados."));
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
  void store?.save(settings);
  try {
    const http = await createHttpClient();
    const result = await summarizeVideo(
      {
        http,
        settings,
        onStage: (stage) =>
          setStatus(
            stage === "transcript"
              ? "Obteniendo la transcripción de NoteGPT…"
              : "Generando el resumen con Gemini…",
          ),
      },
      urlInput.value,
    );
    resultEl.textContent = result.summary;
    charCountEl.textContent = `${result.charCount} caracteres (banda ${SUMMARY_MIN_CHARS}-${SUMMARY_MAX_CHARS})`;
    charCountEl.className = result.inBand ? "in-band" : "out-of-band";
    resultSection.hidden = false;
    setStatus(
      result.inBand
        ? "Resumen listo, dentro de la banda."
        : "Resumen listo (fuera de banda tras los reintentos; se entregó el intento más cercano).",
    );
  } catch (e) {
    setStatus("");
    setError(
      e instanceof SummarizeError
        ? e.message
        : `Error inesperado: ${e instanceof Error ? e.message : String(e)}`,
    );
  } finally {
    summarizeButton.disabled = false;
  }
}

void init();

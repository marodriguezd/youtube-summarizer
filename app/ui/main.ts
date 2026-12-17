// DOM wiring for the UI. All logic lives in controller.ts and core/;
// this file only moves data between the page and the controller.
// Every visible string comes from ui/i18n.ts: the single language
// preference (settings.outputLanguage) drives BOTH the summary language
// and the UI language.
//
// Interfaz v2 (decisiones de Miguel, 16 dic 2026): barra flotante de
// cristal con tres destinos (Resumir / Historial / Ajustes) e
// indicador viajero con muelle, al estilo de Project Mountain;
// historial local de resúmenes; copia en formato WhatsApp además de
// la de Discord; paleta verde Mountain en ui/style.css.

import "./tailwind.css";

import { LANGUAGE_NAMES } from "../core/prompt";
import { SUMMARY_MAX_CHARS, SUMMARY_MIN_CHARS } from "../core/verify";
import { toWhatsAppFormat } from "../core/whatsapp";
import { SummarizeError, summarizeVideo } from "./controller";
import { tapHaptic } from "./haptics";
import {
  createHistoryStore,
  newHistoryId,
  type HistoryEntry,
  type HistoryStore,
} from "./history";
import { createHttpClient } from "./http";
import { normalizeUiLanguage, t } from "./i18n";
import { mountPilot, type PilotHandle } from "./pilot";
import {
  DEFAULT_SETTINGS,
  createSettingsStore,
  type AppSettings,
  type SettingsStore,
} from "./settings";
import { springTo, type SpringHandle } from "./spring";

let store: SettingsStore | null = null;
let settings: AppSettings = { ...DEFAULT_SETTINGS };
/** Language chosen in the menu; readSettingsForm() folds it into settings. */
let languageChoice: string = DEFAULT_SETTINGS.outputLanguage;

let historyStore: HistoryStore | null = null;
let historyEntries: HistoryEntry[] = [];
let openHistoryId: string | null = null;

function currentLang(): string {
  return normalizeUiLanguage(settings.outputLanguage);
}

function el<T extends Element>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(t("ui.missingElement", currentLang(), { id }));
  return node as unknown as T;
}

const urlInput = el<HTMLInputElement>("url");
const summarizeForm = el<HTMLFormElement>("summarize-form");
// Piloto 0.4.0 (P0.3): la cabecera y el botón primario viven en React;
// main.ts los gobierna por esta API (textos i18n y estado disabled).
const pilot: PilotHandle = mountPilot(
  el<HTMLElement>("pilot-header"),
  el<HTMLElement>("pilot-summarize"),
);
const statusEl = el<HTMLParagraphElement>("status");
const errorEl = el<HTMLParagraphElement>("error");
const loaderEl = el<SVGElement>("loader");
const resultSection = el<HTMLElement>("result-section");
const resultEl = el<HTMLPreElement>("result");
const charCountEl = el<HTMLSpanElement>("char-count");
const copyButton = el<HTMLButtonElement>("copy");
const copyWhatsAppButton = el<HTMLButtonElement>("copy-whatsapp");
const settingsForm = el<HTMLFormElement>("settings-form");
const ngEmailInput = el<HTMLInputElement>("ng-email");
const ngPasswordInput = el<HTMLInputElement>("ng-password");
const geminiKeyInput = el<HTMLInputElement>("gemini-key");
const languageButton = el<HTMLButtonElement>("language-button");
const languageMenu = el<HTMLDivElement>("language-menu");
const languageIndicator = el<HTMLSpanElement>("language-indicator");
const historyListEl = el<HTMLUListElement>("history-list");
const historyEmptyEl = el<HTMLParagraphElement>("history-empty");
const historyClearButton = el<HTMLButtonElement>("history-clear");
const historyListWrap = el<HTMLElement>("history-list-wrap");
const historyDetailEl = el<HTMLElement>("history-detail");
const historyDetailMeta = el<HTMLParagraphElement>("history-detail-meta");
const historyDetailText = el<HTMLPreElement>("history-detail-text");

// --- Barra flotante (D1): tres destinos, indicador viajero con muelle. ---

type ViewName = "summarize" | "history" | "settings";
const VIEW_NAMES: ViewName[] = ["summarize", "history", "settings"];
const tabButtons = new Map<ViewName, HTMLButtonElement>();
for (const button of document.querySelectorAll<HTMLButtonElement>(".tab")) {
  const name = button.dataset.view as ViewName;
  if (VIEW_NAMES.includes(name)) tabButtons.set(name, button);
}
const tabIndicator = el<HTMLSpanElement>("tab-indicator");
let currentView: ViewName = "summarize";
let tabSpring: SpringHandle | null = null;
let tabX = 0;
let tabW = 0;

function applyTabIndicator(): void {
  tabIndicator.style.transform = `translateX(${tabX}px)`;
  tabIndicator.style.width = `${tabW}px`;
}

function placeTabIndicator(name: ViewName, animate: boolean): void {
  const button = tabButtons.get(name);
  if (!button) return;
  const targetX = button.offsetLeft;
  const targetW = button.offsetWidth;
  tabSpring?.cancel();
  if (!animate) {
    tabX = targetX;
    tabW = targetW;
    applyTabIndicator();
    return;
  }
  const fromX = tabX;
  const fromW = tabW;
  tabSpring = springTo(0, 1, (p) => {
    tabX = fromX + (targetX - fromX) * p;
    tabW = fromW + (targetW - fromW) * p;
    applyTabIndicator();
  });
}

function showView(name: ViewName, animate = true): void {
  currentView = name;
  for (const view of VIEW_NAMES) {
    el<HTMLElement>(`view-${view}`).hidden = view !== name;
    const button = tabButtons.get(view);
    if (button) {
      if (view === name) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  }
  placeTabIndicator(name, animate);
}

// --- Language menu (D5 de la pasada anterior): panel flotante con
// muelle e indicador que viaja entre opciones. ---

const optionButtons = new Map<string, HTMLButtonElement>();
for (const [code, name] of Object.entries(LANGUAGE_NAMES)) {
  const option = document.createElement("button");
  option.type = "button";
  option.className = "option";
  option.dataset.code = code;
  option.setAttribute("role", "option");
  option.textContent = name;
  option.addEventListener("click", () => selectLanguage(code, true));
  languageMenu.append(option);
  optionButtons.set(code, option);
}

let menuOpen = false;
let indicatorSpring: SpringHandle | null = null;
let indicatorY = 0;

function placeIndicator(code: string, animate: boolean): void {
  const option = optionButtons.get(code);
  if (!option) return;
  const target = option.offsetTop;
  indicatorSpring?.cancel();
  if (!animate) {
    indicatorY = target;
    languageIndicator.style.transform = `translateY(${target}px)`;
    return;
  }
  indicatorSpring = springTo(indicatorY, target, (value) => {
    indicatorY = value;
    languageIndicator.style.transform = `translateY(${value}px)`;
  });
}

function refreshLanguageMenu(): void {
  languageButton.textContent =
    LANGUAGE_NAMES[languageChoice as keyof typeof LANGUAGE_NAMES] ??
    languageChoice;
  for (const [code, option] of optionButtons) {
    option.setAttribute(
      "aria-selected",
      code === languageChoice ? "true" : "false",
    );
  }
  if (menuOpen) placeIndicator(languageChoice, false);
}

function openMenu(): void {
  menuOpen = true;
  languageMenu.hidden = false;
  languageMenu.classList.remove("opening");
  // Restart the opening animation on every open.
  void languageMenu.offsetWidth;
  languageMenu.classList.add("opening");
  languageButton.setAttribute("aria-expanded", "true");
  placeIndicator(languageChoice, false);
  document.addEventListener("pointerdown", onOutsidePointerDown);
  document.addEventListener("keydown", onMenuKeyDown);
}

function closeMenu(): void {
  menuOpen = false;
  languageMenu.hidden = true;
  languageButton.setAttribute("aria-expanded", "false");
  document.removeEventListener("pointerdown", onOutsidePointerDown);
  document.removeEventListener("keydown", onMenuKeyDown);
}

function onOutsidePointerDown(event: PointerEvent): void {
  if (!languageMenu.contains(event.target as Node) &&
      event.target !== languageButton) {
    closeMenu();
  }
}

function onMenuKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    closeMenu();
    languageButton.focus();
    return;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const codes = [...optionButtons.keys()];
  const current = codes.indexOf(languageChoice);
  const delta = event.key === "ArrowDown" ? 1 : -1;
  const next = codes[
    (current + delta + codes.length) % codes.length
  ] as string;
  event.preventDefault();
  selectLanguage(next, false);
}

function selectLanguage(code: string, closeAfter: boolean): void {
  languageChoice = code;
  refreshLanguageMenu();
  placeIndicator(code, true);
  settings = readSettingsForm();
  applyLanguage();
  persistSettings();
  if (closeAfter) {
    window.setTimeout(closeMenu, 160);
  }
}

// --- Rest of the page wiring. ---

/** Re-renders every static string of the page in the current language. */
function applyLanguage(): void {
  const lang = currentLang();
  document.documentElement.lang = lang;
  pilot.setHeader(t("ui.appTitle", lang), t("ui.hint", lang));
  el("url-label").textContent = t("ui.urlLabel", lang);
  pilot.setSummarizeLabel(t("ui.summarize", lang));
  el("result-title").textContent = t("ui.resultTitle", lang);
  charCountEl.title = t("ui.charCountTitle", lang);
  copyButton.textContent = t("ui.copy", lang);
  copyWhatsAppButton.textContent = t("ui.copyWhatsApp", lang);
  const navKeys: Record<ViewName, string> = {
    summarize: "ui.navSummarize",
    history: "ui.navHistory",
    settings: "ui.navSettings",
  };
  for (const [view, key] of Object.entries(navKeys)) {
    const button = tabButtons.get(view as ViewName);
    if (button) button.textContent = t(key, lang);
  }
  historyEmptyEl.textContent = t("ui.historyEmpty", lang);
  historyClearButton.textContent = t("ui.historyClear", lang);
  el<HTMLButtonElement>("history-back").textContent = t("ui.back", lang);
  el<HTMLButtonElement>("history-copy").textContent = t("ui.copy", lang);
  el<HTMLButtonElement>("history-copy-whatsapp").textContent = t(
    "ui.copyWhatsApp",
    lang,
  );
  el<HTMLButtonElement>("history-delete").textContent = t(
    "ui.historyDelete",
    lang,
  );
  el("group-credentials-label").textContent = t(
    "ui.settingsGroupCredentials",
    lang,
  );
  el("group-preferences-label").textContent = t(
    "ui.settingsGroupPreferences",
    lang,
  );
  el("ng-email-label").textContent = t("ui.ngEmail", lang);
  el("ng-password-label").textContent = t("ui.ngPassword", lang);
  el("gemini-key-label").textContent = t("ui.geminiKey", lang);
  el("language-label").textContent = t("ui.language", lang);
  el<HTMLButtonElement>("save-settings").textContent = t(
    "ui.saveSettings",
    lang,
  );
  el("settings-hint").textContent = t("ui.settingsHint", lang);
  refreshLanguageMenu();
  renderHistory();
}

function fillSettingsForm(): void {
  ngEmailInput.value = settings.ngEmail;
  ngPasswordInput.value = settings.ngPassword;
  geminiKeyInput.value = settings.geminiApiKey;
  languageChoice = settings.outputLanguage;
  refreshLanguageMenu();
}

function readSettingsForm(): AppSettings {
  return {
    ngEmail: ngEmailInput.value.trim(),
    ngPassword: ngPasswordInput.value,
    geminiApiKey: geminiKeyInput.value.trim(),
    outputLanguage: languageChoice || DEFAULT_SETTINGS.outputLanguage,
  };
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function setError(text: string): void {
  errorEl.textContent = text;
}

async function copyText(text: string, statusKey: string): Promise<void> {
  const lang = currentLang();
  try {
    await navigator.clipboard.writeText(text);
    setStatus(t(statusKey, lang));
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

// --- Historial (D2). ---

function entryTitle(entry: HistoryEntry): string {
  const first = entry.summary.split("\n").find((line) => line.trim()) ?? "";
  return first.replace(/\*\*/g, "").trim() || entry.url;
}

function renderHistory(): void {
  const lang = currentLang();
  historyListEl.replaceChildren();
  historyEmptyEl.hidden = historyEntries.length > 0;
  historyClearButton.hidden = historyEntries.length === 0;
  for (const entry of historyEntries) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "history-item";
    const title = document.createElement("span");
    title.className = "h-title";
    title.textContent = entryTitle(entry);
    const meta = document.createElement("span");
    meta.className = "h-meta";
    meta.textContent = new Date(entry.createdAt).toLocaleString(lang);
    item.append(title, meta);
    item.addEventListener("click", () => {
      void tapHaptic();
      openHistoryDetail(entry.id);
    });
    const li = document.createElement("li");
    li.append(item);
    historyListEl.append(li);
  }
  if (openHistoryId && !historyEntries.some((e) => e.id === openHistoryId)) {
    closeHistoryDetail();
  }
}

function openHistoryDetail(id: string): void {
  const entry = historyEntries.find((e) => e.id === id);
  if (!entry) return;
  openHistoryId = id;
  const lang = currentLang();
  historyDetailMeta.textContent =
    `${new Date(entry.createdAt).toLocaleString(lang)} · ${entry.url}`;
  historyDetailText.textContent = entry.summary;
  historyListWrap.hidden = true;
  historyDetailEl.hidden = false;
}

function closeHistoryDetail(): void {
  openHistoryId = null;
  historyDetailEl.hidden = true;
  historyListWrap.hidden = false;
}

function openEntry(): HistoryEntry | undefined {
  return historyEntries.find((e) => e.id === openHistoryId);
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
  historyStore = await createHistoryStore();
  historyEntries = await historyStore.load();
  fillSettingsForm();
  applyLanguage();
  showView("summarize", false);
  requestAnimationFrame(() => placeTabIndicator(currentView, false));
  window.addEventListener("resize", () =>
    placeTabIndicator(currentView, false),
  );

  for (const [name, button] of tabButtons) {
    button.addEventListener("click", () => {
      void tapHaptic();
      showView(name);
    });
  }

  languageButton.addEventListener("click", () => {
    void tapHaptic();
    if (menuOpen) closeMenu();
    else openMenu();
  });

  settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void tapHaptic();
    settings = readSettingsForm();
    applyLanguage();
    persistSettings(true);
  });

  summarizeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void tapHaptic();
    void run();
  });

  copyButton.addEventListener("click", () => {
    void tapHaptic();
    void copyText(resultEl.textContent ?? "", "ui.copied");
  });

  copyWhatsAppButton.addEventListener("click", () => {
    void tapHaptic();
    void copyText(
      toWhatsAppFormat(resultEl.textContent ?? ""),
      "ui.copiedWhatsApp",
    );
  });

  historyClearButton.addEventListener("click", () => {
    void tapHaptic();
    if (!historyStore) return;
    if (!window.confirm(t("ui.historyClearConfirm", currentLang()))) return;
    void historyStore.clear().then(() => {
      historyEntries = [];
      closeHistoryDetail();
      renderHistory();
    });
  });

  el<HTMLButtonElement>("history-back").addEventListener("click", () => {
    void tapHaptic();
    closeHistoryDetail();
  });

  el<HTMLButtonElement>("history-copy").addEventListener("click", () => {
    void tapHaptic();
    const entry = openEntry();
    if (entry) void copyText(entry.summary, "ui.copied");
  });

  el<HTMLButtonElement>("history-copy-whatsapp").addEventListener(
    "click",
    () => {
      void tapHaptic();
      const entry = openEntry();
      if (entry) {
        void copyText(toWhatsAppFormat(entry.summary), "ui.copiedWhatsApp");
      }
    },
  );

  el<HTMLButtonElement>("history-delete").addEventListener("click", () => {
    void tapHaptic();
    const entry = openEntry();
    if (!entry || !historyStore) return;
    void historyStore.remove(entry.id).then(() => {
      historyEntries = historyEntries.filter((e) => e.id !== entry.id);
      closeHistoryDetail();
      renderHistory();
    });
  });
}

async function run(): Promise<void> {
  setError("");
  resultSection.hidden = true;
  pilot.setSummarizeDisabled(true);
  loaderEl.toggleAttribute("hidden", false);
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
    // Al historial (D2): si el guardado falla, el resumen ya está en
    // pantalla; queda el aviso en consola, no un error al usuario.
    if (historyStore) {
      const entry: HistoryEntry = {
        id: newHistoryId(result.videoId),
        url: `https://www.youtube.com/watch?v=${result.videoId}`,
        videoId: result.videoId,
        createdAt: new Date().toISOString(),
        summary: result.summary,
      };
      historyStore
        .add(entry)
        .then(async () => {
          if (historyStore) historyEntries = await historyStore.load();
          renderHistory();
        })
        .catch((e: unknown) => console.warn("historial no guardado:", e));
    }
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
    pilot.setSummarizeDisabled(false);
    loaderEl.toggleAttribute("hidden", true);
  }
}

// Si el almacén falla al arrancar, la página lo dice (M-T3): antes
// moría en silencio, sin listeners ni error visible.
void init().catch((e: unknown) => {
  setError(e instanceof Error ? e.message : String(e));
});

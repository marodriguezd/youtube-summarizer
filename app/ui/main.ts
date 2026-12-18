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

import { tapHaptic } from "./haptics";
import {
  createHistoryStore,
  type HistoryEntry,
  type HistoryStore,
} from "./history";
import { createHttpClient } from "./http";
import { normalizeUiLanguage, t } from "./i18n";
import {
  mountHistory,
  mountLanguageMenu,
  mountPilot,
  mountSummarize,
  type HistoryHandle,
  type LanguageMenuHandle,
  type PilotHandle,
  type SummarizeHandle,
} from "./pilot";
import {
  DEFAULT_SETTINGS,
  createSettingsStore,
  type AppSettings,
  type SettingsStore,
} from "./settings";
import type { TabView } from "../components/tab-bar";

let store: SettingsStore | null = null;
let settings: AppSettings = { ...DEFAULT_SETTINGS };
/** Language chosen in the menu; readSettingsForm() folds it into settings. */
let languageChoice: string = DEFAULT_SETTINGS.outputLanguage;

let historyStore: HistoryStore | null = null;
let historyEntries: HistoryEntry[] = [];

function currentLang(): string {
  return normalizeUiLanguage(settings.outputLanguage);
}

function el<T extends Element>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(t("ui.missingElement", currentLang(), { id }));
  return node as unknown as T;
}

// La cabecera y la barra viven en React (ui/pilot.tsx); main.ts las
// gobierna por esta API (textos i18n y navegación).
const pilot: PilotHandle = mountPilot(
  el<HTMLElement>("pilot-header"),
  el<HTMLElement>("pilot-nav"),
  (view) => {
    void tapHaptic();
    showView(view);
  },
);
// El menú de idioma también vive en React (components/language-menu.tsx);
// aquí solo se aplica la elección, con la háptica al pulsar el botón.
const languageMenu: LanguageMenuHandle = mountLanguageMenu(
  el<HTMLElement>("pilot-language"),
  languageChoice,
  (code) => selectLanguage(code),
  () => {
    void tapHaptic();
  },
);
// La vista Resumir entera vive en React
// (components/summarize-view.tsx); main.ts le pasa los ajustes
// vivos, el transporte HTTP y el guardado en el historial, y le
// empuja su idioma y su último resumen.
const summarize: SummarizeHandle = mountSummarize(
  el<HTMLElement>("pilot-summarize-view"),
  {
    getSettings: () => settings,
    createHttp: createHttpClient,
    onBeforeRun: () => {
      // Los ajustes pueden haberse editado sin «Guardar ajustes»:
      // se pliegan, se re-renderiza la interfaz y se persisten,
      // como hacía el run() vanilla.
      settings = readSettingsForm();
      applyLanguage();
      persistSettings();
    },
    onSaved: (entry) => saveToHistory(entry),
    onHaptic: () => {
      void tapHaptic();
    },
  },
);
// La vista Historial entera vive en React
// (components/history-view.tsx); main.ts le empuja el idioma y las
// entradas, y ejecuta el borrado y el vaciado contra el almacén.
const history: HistoryHandle = mountHistory(
  el<HTMLElement>("pilot-history-view"),
  {
    onRemove: (id) => {
      if (!historyStore) return;
      void historyStore.remove(id).then(() => {
        historyEntries = historyEntries.filter((e) => e.id !== id);
        pushHistory();
      });
    },
    onClear: () => {
      if (!historyStore) return;
      void historyStore.clear().then(() => {
        historyEntries = [];
        pushHistory();
      });
    },
    notifyStatus: (text) => setStatus(text),
    onHaptic: () => {
      void tapHaptic();
    },
  },
);
const settingsForm = el<HTMLFormElement>("settings-form");
const ngEmailInput = el<HTMLInputElement>("ng-email");
const ngPasswordInput = el<HTMLInputElement>("ng-password");
const geminiKeyInput = el<HTMLInputElement>("gemini-key");

// --- Barra flotante: el componente React (components/tab-bar.tsx)
// gobierna los destinos; aquí solo se conmutan las vistas. ---

type ViewName = TabView;
const VIEW_NAMES: ViewName[] = ["summarize", "history", "settings"];
let currentView: ViewName = "summarize";

function showView(name: ViewName): void {
  currentView = name;
  for (const view of VIEW_NAMES) {
    el<HTMLElement>(`view-${view}`).hidden = view !== name;
  }
}

// --- Menú de idioma: el componente React gobierna el panel flotante
// y su indicador viajero; aquí solo se aplica la elección (la misma
// semántica de siempre: se pliega en los ajustes, se re-renderiza la
// interfaz y se persiste al momento). ---

function refreshLanguageMenu(): void {
  languageMenu.setLanguage(languageChoice);
}

function selectLanguage(code: string): void {
  languageChoice = code;
  refreshLanguageMenu();
  settings = readSettingsForm();
  applyLanguage();
  persistSettings();
}

// --- Rest of the page wiring. ---

/** Re-renders every static string of the page in the current language. */
function applyLanguage(): void {
  const lang = currentLang();
  document.documentElement.lang = lang;
  // Las claves de cabecera y navegación traen el emoji heredado al
  // principio; los componentes nuevos ponen el icono lucide y solo
  // reciben el texto (los diccionarios no se tocan, son datos).
  const plainText = (key: string): string =>
    t(key, lang).replace(/^[^\p{L}]+/u, "");
  pilot.setHeader(plainText("ui.appTitle"), t("ui.hint", lang));
  summarize.setLanguage(lang);
  pilot.setNavLabels({
    summarize: plainText("ui.navSummarize"),
    history: plainText("ui.navHistory"),
    settings: plainText("ui.navSettings"),
  });
  history.setLanguage(lang);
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
  pushHistory();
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

// La línea de estado vive dentro de la vista Resumir (React): el
// feedback de copiado del historial y los errores de guardado o de
// arranque se le empujan por el handle, como antes se escribían en
// su #status/#error.
function setStatus(text: string): void {
  summarize.setStatusMessage(text);
}

function setError(text: string): void {
  summarize.setStatusMessage(text);
}

// --- Historial (D2): la vista React pinta la lista y el detalle;
// aquí viven las entradas y su almacén. ---

/** Empuja las entradas a la vista y el último resumen a Resumir. */
function pushHistory(): void {
  history.setEntries(historyEntries);
  // La tarjeta «último resumen» de la vista Resumir se alimenta de
  // la entrada más reciente, si la hay.
  summarize.setLatest(historyEntries[0] ?? null);
}

/** Guardado de un resumen recién generado (lo invoca la vista). */
function saveToHistory(entry: HistoryEntry): void {
  if (!historyStore) return;
  // Si el guardado falla, el resumen ya está en pantalla; queda el
  // aviso en consola, no un error al usuario.
  historyStore
    .add(entry)
    .then(async () => {
      if (historyStore) historyEntries = await historyStore.load();
      pushHistory();
    })
    .catch((e: unknown) => console.warn("historial no guardado:", e));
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
  showView("summarize");

  settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void tapHaptic();
    settings = readSettingsForm();
    applyLanguage();
    persistSettings(true);
  });
}

// Si el almacén falla al arrancar, la página lo dice (M-T3): antes
// moría en silencio, sin listeners ni error visible.
void init().catch((e: unknown) => {
  setError(e instanceof Error ? e.message : String(e));
});

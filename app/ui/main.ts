// DOM wiring for the UI. All logic lives in controller.ts and core/;
// this file only moves data between the page and the controller.
// Every visible string comes from ui/i18n.ts: the single language
// preference (settings.outputLanguage) drives BOTH the summary language
// and the UI language.
//
// Interfaz v2 (decisiones de Miguel, 16 dic 2026): barra flotante de
// cristal con tres destinos (Resumir / Historial / Ajustes), hoy el
// módulo de navegación compartido de la flota (estándar Mountain);
// historial local de resúmenes; copia en formato WhatsApp además de
// la de Discord; paleta Verdigrís en ui/tailwind.css (@theme).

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
  mountPilot,
  mountSettings,
  mountStatus,
  mountSummarize,
  type HistoryHandle,
  type PilotHandle,
  type SettingsHandle,
  type StatusHandle,
  type SummarizeHandle,
  type TabView,
} from "./pilot";
import {
  DEFAULT_SETTINGS,
  createSettingsStore,
  isTauriRuntime,
  type AppSettings,
  type SettingsStore,
} from "./settings";
import { checkForUpdatesOnStartup } from "./updater";

let store: SettingsStore | null = null;
let settings: AppSettings = { ...DEFAULT_SETTINGS };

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
// La vista Ajustes entera vive en React
// (components/settings-view.tsx, con el menú de idioma de la casa
// dentro); main.ts le empuja el idioma y los ajustes cargados, lee
// su formulario vivo y ejecuta el guardado contra el almacén.
const settingsView: SettingsHandle = mountSettings(
  el<HTMLElement>("pilot-settings-view"),
  {
    onSave: () => {
      settings = readSettingsForm();
      applyLanguage();
      persistSettings(true);
    },
    onLanguageSelect: (code) => selectLanguage(code),
    onHaptic: () => {
      void tapHaptic();
    },
  },
);
// La línea de estado vive a nivel de app (components/status-line,
// montada por ui/pilot.tsx fuera de las vistas): es la única región
// role="status" y recibe el feedback de las tres vistas.
const statusLine: StatusHandle = mountStatus(
  el<HTMLElement>("pilot-status"),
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
    onStatus: (text) => setStatus(text),
    onWorkingChange: (working) => statusLine.setWorking(working),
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
    // El CTA del vacío del Historial navega a Resumir.
    onEmptyCta: () => {
      showView("summarize");
    },
  },
);
// --- Barra flotante: el módulo canónico FleetNavBar
// (components/nav/), adaptado en ui/pilot.tsx, gobierna los
// destinos; aquí solo se conmutan las vistas. ---

type ViewName = TabView;
const VIEW_NAMES: ViewName[] = ["summarize", "history", "settings"];
let currentView: ViewName = "summarize";

function showView(name: ViewName): void {
  currentView = name;
  for (const view of VIEW_NAMES) {
    el<HTMLElement>(`view-${view}`).classList.toggle(
      "hidden",
      view !== name,
    );
  }
}

// --- Menú de idioma: vive dentro de la vista Ajustes (componente
// React con su panel flotante y su indicador viajero); aquí solo se
// aplica la elección (la misma semántica de siempre: se pliega en
// los ajustes, se re-renderiza la interfaz y se persiste al
// momento). ---

function selectLanguage(code: string): void {
  settings = { ...readSettingsForm(), outputLanguage: code };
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
  pilot.setHeader(
    plainText("ui.appTitle"),
    t("ui.hint", lang),
    t("ui.bandPill", lang),
  );
  summarize.setLanguage(lang);
  pilot.setNavLabels(
    {
      summarize: plainText("ui.navSummarize"),
      history: plainText("ui.navHistory"),
      settings: plainText("ui.navSettings"),
    },
    t("ui.navMain", lang),
  );
  history.setLanguage(lang);
  settingsView.setLanguage(lang);
  pushHistory();
}

/** Pliega el formulario vivo de Ajustes en unos AppSettings. */
function readSettingsForm(): AppSettings {
  const form = settingsView.readForm();
  return {
    ngEmail: form.ngEmail.trim(),
    ngPassword: form.ngPassword,
    geminiApiKey: form.geminiApiKey.trim(),
    outputLanguage: form.outputLanguage || DEFAULT_SETTINGS.outputLanguage,
  };
}

// Todo el feedback de la app — el flujo de Resumir, el copiado del
// historial y los errores de guardado o de arranque — se escribe en
// la línea de estado a nivel de app, visible y anunciable esté la
// vista que esté activa (WCAG 4.1.3).
function setStatus(text: string): void {
  statusLine.setStatus(text);
}

function setError(text: string): void {
  statusLine.setStatus(text);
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
  settingsView.setSettings(settings);
  applyLanguage();
  showView("summarize");
  // En la carcasa Tauri, búsqueda de actualizaciones al arrancar
  // (docs §5); la función nunca rechaza ni bloquea el arranque.
  if (isTauriRuntime()) void checkForUpdatesOnStartup();
}

// Si el almacén falla al arrancar, la página lo dice (M-T3): antes
// moría en silencio, sin listeners ni error visible.
void init().catch((e: unknown) => {
  setError(e instanceof Error ? e.message : String(e));
});

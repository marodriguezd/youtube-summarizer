// Settings storage behind a single interface, one implementation per shell.
//
// - Plain web build: sessionStorage — SESSION-ONLY BY DESIGN. The web
//   build is deployed publicly (GitHub Pages), so credentials typed there
//   must never persist: sessionStorage dies with the tab/session, and
//   nothing is stored on any server (the browser calls NoteGPT and
//   Google directly).
// - Tauri (desktop): @tauri-apps/plugin-store (a JSON file in the app's
//   config directory, managed by the Rust side).
// - Capacitor (Android): @capacitor/preferences (Android SharedPreferences).
//
// NONE of these is encrypted OS storage: Preferences is plain storage
// and plugin-store writes a plain JSON file. Real OS secure storage
// (keychain / Android Keystore via a plugin) is a later hardening
// step — see app/README.md. The credentials are the user's own keys, kept
// on their own device, and nothing is sent anywhere except to NoteGPT and
// Google, exactly like the Python bot's .env model.

import { LANGUAGE_NAMES } from "../core/prompt";

export interface AppSettings {
  ngEmail: string;
  ngPassword: string;
  geminiApiKey: string;
  /**
   * Single language preference: an ISO code from core's LANGUAGE_NAMES
   * (closed set es/en/de/fr/it/zh). Drives BOTH the summary language and
   * the UI language (ui/i18n.ts). Default "es".
   */
  outputLanguage: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  ngEmail: "",
  ngPassword: "",
  geminiApiKey: "",
  outputLanguage: "es",
};

export interface SettingsStore {
  load(): Promise<AppSettings>;
  save(settings: AppSettings): Promise<void>;
}

const STORAGE_KEY = "youtube-summarizer.settings";

export function parseSettings(raw: string | null | undefined): AppSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const data = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ngEmail: typeof data.ngEmail === "string" ? data.ngEmail : "",
      ngPassword: typeof data.ngPassword === "string" ? data.ngPassword : "",
      geminiApiKey: typeof data.geminiApiKey === "string" ? data.geminiApiKey : "",
      // Validado contra el conjunto cerrado (M-T9, paridad con
      // Python): un idioma corrupto en el almacén cae al por defecto.
      outputLanguage:
        typeof data.outputLanguage === "string" &&
        Object.hasOwn(LANGUAGE_NAMES, data.outputLanguage)
          ? data.outputLanguage
          : DEFAULT_SETTINGS.outputLanguage,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

class SessionStorageSettingsStore implements SettingsStore {
  async load(): Promise<AppSettings> {
    return parseSettings(sessionStorage.getItem(STORAGE_KEY));
  }
  async save(settings: AppSettings): Promise<void> {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }
}

async function createTauriSettingsStore(): Promise<SettingsStore> {
  const { load } = await import("@tauri-apps/plugin-store");
  const store = await load("settings.json", { autoSave: true });
  return {
    async load(): Promise<AppSettings> {
      return parseSettings(await store.get<string>(STORAGE_KEY));
    },
    async save(settings: AppSettings): Promise<void> {
      // Sin save() explícito (S-3): el store se cargó con
      // autoSave: true, que ya persiste cada set.
      await store.set(STORAGE_KEY, JSON.stringify(settings));
    },
  };
}

async function createCapacitorSettingsStore(): Promise<SettingsStore> {
  const { Preferences } = await import("@capacitor/preferences");
  return {
    async load(): Promise<AppSettings> {
      const { value } = await Preferences.get({ key: STORAGE_KEY });
      return parseSettings(value);
    },
    async save(settings: AppSettings): Promise<void> {
      await Preferences.set({ key: STORAGE_KEY, value: JSON.stringify(settings) });
    },
  };
}

/** Picks the settings store for the shell the UI is currently running in. */
export async function createSettingsStore(): Promise<SettingsStore> {
  if (isTauriRuntime()) return createTauriSettingsStore();
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) return createCapacitorSettingsStore();
  return new SessionStorageSettingsStore();
}

// Settings storage behind a single interface, one implementation per shell.
//
// - Plain web build: sessionStorage — SESSION-ONLY BY DESIGN. The web
//   build is deployed publicly (GitHub Pages), so credentials typed there
//   must never persist: sessionStorage dies with the tab/session, and
//   nothing is stored on any server (the browser calls NoteGPT and
//   Google directly).
// - Tauri (desktop) and Capacitor (Android): the two SECRETS (NoteGPT
//   password and Gemini API key) live in the OS keychain — the Rust
//   `keyring` crate via the keychain_* commands on desktop, an
//   EncryptedSharedPreferences store backed by the Android Keystore
//   via the local Keychain plugin on Android. Only the non-secret
//   fields (email, language) stay in the plain store
//   (@tauri-apps/plugin-store / @capacitor/preferences). If the OS
//   keychain is unavailable (e.g. a Linux desktop with no secret
//   service running), the secrets fall back to the plain store with a
//   console warning rather than losing the user's settings — the
//   behaviour is documented per platform in app/README.md.
//   A legacy plain store that still holds secrets is migrated on
//   first load: secrets move to the keychain and are scrubbed from
//   the plain JSON.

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

export const STORAGE_KEY = "youtube-summarizer.settings";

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

/**
 * The OS keychain for the two secret fields. Implementations are thin
 * bridges to the native side; every method may reject when the
 * platform keychain is unavailable.
 */
export interface SecretsVault {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface PlainStore {
  get(): Promise<string | null | undefined>;
  set(value: string): Promise<void>;
}

const SECRET_KEYS = ["ngPassword", "geminiApiKey"] as const;

/**
 * A SettingsStore split in two: secrets in the OS keychain, the rest
 * in the plain store. Legacy plain JSON that still contains secrets
 * is migrated on load. If the keychain rejects, the affected secret
 * falls back to the plain store (with a console warning) so settings
 * are never lost on a machine without a secret service.
 */
export function createVaultBackedStore(
  plain: PlainStore,
  vault: SecretsVault,
): SettingsStore {
  async function savePlain(settings: AppSettings): Promise<void> {
    const scrubbed: AppSettings = {
      ...settings,
      ngPassword: "",
      geminiApiKey: "",
    };
    await plain.set(JSON.stringify(scrubbed));
  }

  return {
    async load(): Promise<AppSettings> {
      const raw = await plain.get();
      const parsed = parseSettings(raw);
      let migrated = false;
      for (const key of SECRET_KEYS) {
        const legacy = parsed[key];
        if (legacy) {
          try {
            await vault.set(key, legacy);
            migrated = true;
          } catch {
            // Sin keychain no hay migración: el secreto se queda
            // donde estaba (en claro) y manda él al fusionar abajo.
          }
        }
      }
      if (migrated) await savePlain(parsed);
      for (const key of SECRET_KEYS) {
        try {
          const fromVault = await vault.get(key);
          if (fromVault) parsed[key] = fromVault;
        } catch {
          // Sin keychain: vale lo que hubiera en el almacén plano.
        }
      }
      return parsed;
    },
    async save(settings: AppSettings): Promise<void> {
      let allInVault = true;
      for (const key of SECRET_KEYS) {
        try {
          if (settings[key]) await vault.set(key, settings[key]);
          else await vault.delete(key);
        } catch (e) {
          allInVault = false;
          console.warn(`keychain no disponible para ${key}:`, e);
        }
      }
      if (allInVault) {
        await savePlain(settings);
      } else {
        // Respaldo en claro SOLO si el keychain falló: perder los
        // ajustes sería peor; queda registrado en consola.
        await plain.set(JSON.stringify(settings));
      }
    },
  };
}

interface SessionBacking {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * The web store: the full settings JSON in sessionStorage under
 * STORAGE_KEY — session-only by design (see the header), so the
 * secrets travel inside the JSON here and nowhere else.
 */
export function createSessionSettingsStore(
  backing: SessionBacking = sessionStorage,
): SettingsStore {
  return {
    async load(): Promise<AppSettings> {
      return parseSettings(backing.getItem(STORAGE_KEY));
    },
    async save(settings: AppSettings): Promise<void> {
      backing.setItem(STORAGE_KEY, JSON.stringify(settings));
    },
  };
}

async function createTauriVault(): Promise<SecretsVault> {
  const { invoke } = await import("@tauri-apps/api/core");
  return {
    get: (key) => invoke<string | null>("keychain_get", { key }),
    set: (key, value) => invoke<void>("keychain_set", { key, value }),
    delete: (key) => invoke<void>("keychain_delete", { key }),
  };
}

async function createTauriSettingsStore(): Promise<SettingsStore> {
  const { load } = await import("@tauri-apps/plugin-store");
  const store = await load("settings.json", { autoSave: true });
  const plain: PlainStore = {
    get: () => store.get<string>(STORAGE_KEY),
    // Sin save() explícito (S-3): autoSave ya persiste cada set.
    set: (value) => store.set(STORAGE_KEY, value),
  };
  return createVaultBackedStore(plain, await createTauriVault());
}

async function createCapacitorSettingsStore(): Promise<SettingsStore> {
  const { Preferences } = await import("@capacitor/preferences");
  const { registerPlugin } = await import("@capacitor/core");
  const plain: PlainStore = {
    get: async () => (await Preferences.get({ key: STORAGE_KEY })).value,
    set: (value) => Preferences.set({ key: STORAGE_KEY, value }),
  };
  // Plugin local de la app Android (KeychainPlugin.java): almacén
  // cifrado con Android Keystore vía EncryptedSharedPreferences.
  const Keychain = registerPlugin<{
    get(options: { key: string }): Promise<{ value: string | null }>;
    set(options: { key: string; value: string }): Promise<void>;
    delete(options: { key: string }): Promise<void>;
  }>("Keychain");
  const vault: SecretsVault = {
    get: async (key) => (await Keychain.get({ key })).value,
    set: (key, value) => Keychain.set({ key, value }),
    delete: (key) => Keychain.delete({ key }),
  };
  return createVaultBackedStore(plain, vault);
}

/** Picks the settings store for the shell the UI is currently running in. */
export async function createSettingsStore(): Promise<SettingsStore> {
  if (isTauriRuntime()) return createTauriSettingsStore();
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) return createCapacitorSettingsStore();
  return createSessionSettingsStore();
}

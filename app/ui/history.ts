// Historial de resúmenes (decisión de Miguel, 16 dic 2026): cada
// resumen generado se guarda EN LOCAL — URL, fecha y texto canónico
// completo — hasta un máximo de entradas, sin cuentas ni nube.
// Almacenamiento con la misma postura que ui/settings.ts: en la web
// pública vive en sessionStorage (muere con la sesión); en Tauri y
// Capacitor persiste en el almacén plano de la plataforma (no es un
// secreto: el keychain queda para las credenciales).

import { isTauriRuntime } from "./settings";

export interface HistoryEntry {
  id: string;
  url: string;
  videoId: string;
  /** Fecha ISO de creación. */
  createdAt: string;
  /** El resumen canónico (formato Discord), tal como se generó. */
  summary: string;
}

export const HISTORY_LIMIT = 100;
export const HISTORY_KEY = "youtube-summarizer.history";

export function parseHistory(raw: string | null | undefined): HistoryEntry[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const entries: HistoryEntry[] = [];
    for (const item of data) {
      if (typeof item !== "object" || item === null) continue;
      const e = item as Partial<HistoryEntry>;
      if (
        typeof e.id === "string" &&
        typeof e.url === "string" &&
        typeof e.videoId === "string" &&
        typeof e.createdAt === "string" &&
        typeof e.summary === "string"
      ) {
        entries.push({
          id: e.id,
          url: e.url,
          videoId: e.videoId,
          createdAt: e.createdAt,
          summary: e.summary,
        });
      }
    }
    return entries.slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

/** La más reciente primero; una entrada con el mismo id se sustituye. */
export function addToHistory(
  list: HistoryEntry[],
  entry: HistoryEntry,
): HistoryEntry[] {
  return [entry, ...list.filter((e) => e.id !== entry.id)].slice(
    0,
    HISTORY_LIMIT,
  );
}

export function removeFromHistory(
  list: HistoryEntry[],
  id: string,
): HistoryEntry[] {
  return list.filter((e) => e.id !== id);
}

export function newHistoryId(videoId: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `${videoId}-${random}`;
}

export interface HistoryStore {
  load(): Promise<HistoryEntry[]>;
  add(entry: HistoryEntry): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

interface PlainStore {
  get(): Promise<string | null | undefined>;
  set(value: string): Promise<void>;
}

function createPlainBackedHistoryStore(plain: PlainStore): HistoryStore {
  async function persist(list: HistoryEntry[]): Promise<void> {
    await plain.set(JSON.stringify(list));
  }
  return {
    async load() {
      return parseHistory(await plain.get());
    },
    async add(entry) {
      await persist(addToHistory(await this.load(), entry));
    },
    async remove(id) {
      await persist(removeFromHistory(await this.load(), id));
    },
    async clear() {
      await persist([]);
    },
  };
}

class SessionStorageHistoryStore implements HistoryStore {
  private readonly plain: PlainStore = {
    get: async () => sessionStorage.getItem(HISTORY_KEY),
    set: async (value) => {
      sessionStorage.setItem(HISTORY_KEY, value);
    },
  };
  private readonly inner = createPlainBackedHistoryStore(this.plain);
  load = () => this.inner.load();
  add = (entry: HistoryEntry) => this.inner.add(entry);
  remove = (id: string) => this.inner.remove(id);
  clear = () => this.inner.clear();
}

async function createTauriHistoryStore(): Promise<HistoryStore> {
  const { load } = await import("@tauri-apps/plugin-store");
  const store = await load("settings.json", { autoSave: true });
  return createPlainBackedHistoryStore({
    get: () => store.get<string>(HISTORY_KEY),
    set: (value) => store.set(HISTORY_KEY, value),
  });
}

async function createCapacitorHistoryStore(): Promise<HistoryStore> {
  const { Preferences } = await import("@capacitor/preferences");
  return createPlainBackedHistoryStore({
    get: async () => (await Preferences.get({ key: HISTORY_KEY })).value,
    set: (value) => Preferences.set({ key: HISTORY_KEY, value }),
  });
}

/** Picks the history store for the shell the UI is currently running in. */
export async function createHistoryStore(): Promise<HistoryStore> {
  if (isTauriRuntime()) return createTauriHistoryStore();
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) return createCapacitorHistoryStore();
  return new SessionStorageHistoryStore();
}

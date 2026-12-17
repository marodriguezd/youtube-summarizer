import { describe, expect, it } from "vitest";

import {
  HISTORY_LIMIT,
  addToHistory,
  createPlainBackedHistoryStore,
  newHistoryId,
  parseHistory,
  removeFromHistory,
  type HistoryEntry,
} from "../ui/history";

function entry(id: string, videoId = "abc123XYZ_-"): HistoryEntry {
  return {
    id,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    videoId,
    createdAt: "2026-12-16T01:30:00.000Z",
    summary: "📊 **Título**\n\n- Idea.",
  };
}

describe("parseHistory", () => {
  it("vacío o corrupto → lista vacía", () => {
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory("no es json")).toEqual([]);
    expect(parseHistory("{}")).toEqual([]);
  });

  it("descarta entradas con campos inválidos y conserva las buenas", () => {
    const raw = JSON.stringify([entry("1"), { id: 2 }, null, entry("3")]);
    expect(parseHistory(raw).map((e) => e.id)).toEqual(["1", "3"]);
  });
});

describe("addToHistory / removeFromHistory", () => {
  it("la nueva va primera y sustituye a la de su mismo id", () => {
    const list = addToHistory([entry("a"), entry("b")], entry("c"));
    expect(list.map((e) => e.id)).toEqual(["c", "a", "b"]);
    const replaced = addToHistory(list, { ...entry("a"), summary: "otro" });
    expect(replaced.map((e) => e.id)).toEqual(["a", "c", "b"]);
    expect(replaced[0]?.summary).toBe("otro");
  });

  it("respeta el límite recortando por el final", () => {
    let list: HistoryEntry[] = [];
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      list = addToHistory(list, entry(`e${i}`));
    }
    expect(list).toHaveLength(HISTORY_LIMIT);
    expect(list[0]?.id).toBe(`e${HISTORY_LIMIT + 4}`);
  });

  it("borra por id sin tocar al resto", () => {
    const list = [entry("a"), entry("b")];
    expect(removeFromHistory(list, "a").map((e) => e.id)).toEqual(["b"]);
    expect(removeFromHistory(list, "zzz")).toHaveLength(2);
  });
});

describe("newHistoryId", () => {
  it("prefija el id del vídeo", () => {
    expect(newHistoryId("abc123XYZ_-")).toMatch(/^abc123XYZ_--.+$/);
  });
});

// El contrato de datos: la 0.4.0 abre el historial que escribió la
// 0.3.5 sin migración — misma clave, mismo JSON, mismas cinco
// propiedades por entrada, mismo límite.
const LEGACY_RAW =
  '[{"id":"abc123XYZ_--x1","url":"https://www.youtube.com/watch?v=abc123XYZ_-","videoId":"abc123XYZ_-","createdAt":"2026-12-16T01:30:00.000Z","summary":"📊 **Título**\\n\\n- Idea."}]';

function fakePlain(initial: string | null = null) {
  return {
    value: initial,
    async get() {
      return this.value;
    },
    async set(v: string) {
      this.value = v;
    },
  };
}

describe("createPlainBackedHistoryStore (formato 0.3.5)", () => {
  it("lee el JSON tal como lo escribió la 0.3.5", async () => {
    const store = createPlainBackedHistoryStore(fakePlain(LEGACY_RAW));
    await expect(store.load()).resolves.toEqual([
      {
        id: "abc123XYZ_--x1",
        url: "https://www.youtube.com/watch?v=abc123XYZ_-",
        videoId: "abc123XYZ_-",
        createdAt: "2026-12-16T01:30:00.000Z",
        summary: "📊 **Título**\n\n- Idea.",
      },
    ]);
  });

  it("escribe el mismo formato: array JSON con las cinco claves", async () => {
    const plain = fakePlain(LEGACY_RAW);
    const store = createPlainBackedHistoryStore(plain);
    await store.add(entry("nueva"));
    const written = JSON.parse(plain.value ?? "") as HistoryEntry[];
    expect(written.map((e) => e.id)).toEqual(["nueva", "abc123XYZ_--x1"]);
    expect(Object.keys(written[0] ?? {})).toEqual([
      "id",
      "url",
      "videoId",
      "createdAt",
      "summary",
    ]);
  });

  it("remove y clear persisten sobre el mismo almacén", async () => {
    const plain = fakePlain(LEGACY_RAW);
    const store = createPlainBackedHistoryStore(plain);
    await store.remove("abc123XYZ_--x1");
    await expect(store.load()).resolves.toEqual([]);
    await store.add(entry("a"));
    await store.clear();
    expect(plain.value).toBe("[]");
  });

  it("el límite de 100 manda también a través del store", async () => {
    const seed = Array.from({ length: HISTORY_LIMIT }, (_, i) =>
      entry(`e${i}`),
    );
    const store = createPlainBackedHistoryStore(
      fakePlain(JSON.stringify(seed)),
    );
    await store.add(entry("nueva"));
    const loaded = await store.load();
    expect(loaded).toHaveLength(HISTORY_LIMIT);
    expect(loaded[0]?.id).toBe("nueva");
  });
});

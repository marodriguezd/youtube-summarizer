import { describe, expect, it } from "vitest";

import {
  HISTORY_LIMIT,
  addToHistory,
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

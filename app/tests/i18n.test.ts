// Parity tests for the languages standard: the core's LANGUAGE_NAMES
// must be exactly the closed set, and the UI catalogs must have
// identical keys in all six languages with working fallback — mirroring
// tests/test_i18n.py on the Python side.

import { describe, expect, it } from "vitest";

import { LANGUAGE_NAMES, languageName } from "../core/prompt";
import { UI_CATALOGS, normalizeUiLanguage, t } from "../ui/i18n";

const CLOSED_SET = ["de", "en", "es", "fr", "it", "zh"];

describe("core LANGUAGE_NAMES closed set", () => {
  it("contains exactly es, en, de, fr, it, zh", () => {
    expect(Object.keys(LANGUAGE_NAMES).sort()).toEqual(CLOSED_SET);
  });

  it("maps zh to Simplified Chinese", () => {
    expect(LANGUAGE_NAMES.zh).toBe("简体中文");
    expect(languageName("zh")).toBe("简体中文");
  });

  it("passes removed codes through (pt/ca left the map)", () => {
    expect(languageName("pt")).toBe("pt");
    expect(languageName("ca")).toBe("ca");
  });
});

describe("UI catalogs parity", () => {
  it("all six languages have exactly the same keys", () => {
    for (const lang of CLOSED_SET) {
      expect(Object.keys(UI_CATALOGS[lang as keyof typeof UI_CATALOGS]).sort()).toEqual(
        Object.keys(UI_CATALOGS.es).sort(),
      );
    }
  });

  it("no empty strings in any language", () => {
    for (const lang of CLOSED_SET) {
      for (const [key, value] of Object.entries(
        UI_CATALOGS[lang as keyof typeof UI_CATALOGS],
      )) {
        expect(value.trim(), `${lang}:${key}`).not.toBe("");
      }
    }
  });

  it("placeholders match across all six languages", () => {
    const placeholders = (s: string) =>
      [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(UI_CATALOGS.es)) {
      for (const lang of CLOSED_SET) {
        expect(
          placeholders(UI_CATALOGS[lang as keyof typeof UI_CATALOGS][key] ?? ""),
          `${lang}:${key}`,
        ).toEqual(placeholders(UI_CATALOGS.es[key] ?? ""));
      }
    }
  });

  it("catalogs cover the closed set", () => {
    expect(Object.keys(UI_CATALOGS).sort()).toEqual(CLOSED_SET);
  });
});

describe("UI t() fallback", () => {
  it("translates to en fully", () => {
    expect(t("ui.summarize", "en")).toBe("Summarize");
    expect(t("ui.error.invalidUrl", "en")).toBe(UI_CATALOGS.en["ui.error.invalidUrl"]);
  });

  it("defaults to es", () => {
    expect(t("ui.summarize")).toBe("Resumir");
  });

  it("phase-2 languages use their own catalogs", () => {
    for (const lang of ["de", "fr", "it", "zh"] as const) {
      expect(t("ui.summarize", lang)).toBe(UI_CATALOGS[lang]["ui.summarize"]);
      expect(UI_CATALOGS[lang]["ui.summarize"]).not.toBe(UI_CATALOGS.en["ui.summarize"]);
    }
    expect(t("ui.summarize", "de")).toBe("Zusammenfassen");
    expect(t("ui.summarize", "zh")).toBe("生成摘要");
  });

  it("unknown key returns the key itself", () => {
    expect(t("ui.does.not.exist", "en")).toBe("ui.does.not.exist");
  });

  it("substitutes params", () => {
    expect(t("ui.charCount", "en", { count: 1900, min: 1780, max: 1980 })).toBe(
      "1900 characters (band 1780-1980)",
    );
    expect(t("ui.charCount", "es", { count: 1900, min: 1780, max: 1980 })).toBe(
      "1900 caracteres (banda 1780-1980)",
    );
  });

  it("normalizes regional codes and rejects codes outside the set", () => {
    expect(normalizeUiLanguage("en-US")).toBe("en");
    expect(normalizeUiLanguage("ZH_cn")).toBe("zh");
    expect(normalizeUiLanguage("pt")).toBe("es");
    expect(normalizeUiLanguage(null)).toBe("es");
  });
});

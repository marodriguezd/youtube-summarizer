// Parity tests for the languages standard (phase 1): the core's
// LANGUAGE_NAMES must be exactly the closed set, and the UI catalogs must
// have identical es/en keys with working fallback — mirroring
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
  it("es and en have exactly the same keys", () => {
    expect(Object.keys(UI_CATALOGS.es).sort()).toEqual(
      Object.keys(UI_CATALOGS.en).sort(),
    );
  });

  it("no empty strings in es/en", () => {
    for (const lang of ["es", "en"] as const) {
      for (const [key, value] of Object.entries(UI_CATALOGS[lang])) {
        expect(value.trim(), `${lang}:${key}`).not.toBe("");
      }
    }
  });

  it("placeholders match between es and en", () => {
    const placeholders = (s: string) =>
      [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(UI_CATALOGS.es)) {
      expect(placeholders(UI_CATALOGS.es[key] ?? ""), key).toEqual(
        placeholders(UI_CATALOGS.en[key] ?? ""),
      );
    }
  });

  it("catalogs cover the closed set (de/fr/it/zh empty until phase 2)", () => {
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

  it("phase-2 languages fall back to en", () => {
    for (const lang of ["de", "fr", "it", "zh"]) {
      expect(t("ui.summarize", lang)).toBe("Summarize");
    }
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

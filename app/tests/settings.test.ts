// parseSettings: el idioma guardado se valida contra el conjunto
// cerrado (M-T9); cualquier valor corrupto cae al por defecto.
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "../ui/settings";

describe("parseSettings", () => {
  it("keeps a valid closed-set language", () => {
    const parsed = parseSettings(JSON.stringify({ outputLanguage: "de" }));
    expect(parsed.outputLanguage).toBe("de");
  });

  it("falls back to the default for a language outside the closed set", () => {
    const parsed = parseSettings(JSON.stringify({ outputLanguage: "pt" }));
    expect(parsed.outputLanguage).toBe(DEFAULT_SETTINGS.outputLanguage);
  });

  it("falls back to defaults on corrupt JSON", () => {
    expect(parseSettings("{not json")).toEqual({ ...DEFAULT_SETTINGS });
    expect(parseSettings(null)).toEqual({ ...DEFAULT_SETTINGS });
  });
});

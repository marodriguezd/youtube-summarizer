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

import { createVaultBackedStore, type SecretsVault } from "../ui/settings";

describe("createVaultBackedStore (keychain del SO)", () => {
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
  function fakeVault(fail = false): SecretsVault & { data: Map<string, string> } {
    const data = new Map<string, string>();
    const guard = () => {
      if (fail) throw new Error("no secret service");
    };
    return {
      data,
      async get(key) {
        guard();
        return data.get(key) ?? null;
      },
      async set(key, value) {
        guard();
        data.set(key, value);
      },
      async delete(key) {
        guard();
        data.delete(key);
      },
    };
  }
  const FULL = {
    ngEmail: "user@example.com",
    ngPassword: "pw",
    geminiApiKey: "key",
    outputLanguage: "es",
  };

  it("save: los secretos van al keychain y el JSON plano queda limpio", async () => {
    const plain = fakePlain();
    const vault = fakeVault();
    const store = createVaultBackedStore(plain, vault);
    await store.save(FULL);
    expect(vault.data.get("ngPassword")).toBe("pw");
    expect(vault.data.get("geminiApiKey")).toBe("key");
    const plainJson = JSON.parse(plain.value!) as Record<string, string>;
    expect(plainJson.ngPassword).toBe("");
    expect(plainJson.geminiApiKey).toBe("");
    expect(plainJson.ngEmail).toBe("user@example.com");
  });

  it("load: fusiona lo plano con los secretos del keychain", async () => {
    const plain = fakePlain(
      JSON.stringify({ ngEmail: "user@example.com", outputLanguage: "de" }),
    );
    const vault = fakeVault();
    vault.data.set("ngPassword", "pw");
    const store = createVaultBackedStore(plain, vault);
    const loaded = await store.load();
    expect(loaded.ngPassword).toBe("pw");
    expect(loaded.outputLanguage).toBe("de");
  });

  it("load: migra un almacén plano heredado con secretos y lo limpia", async () => {
    const plain = fakePlain(JSON.stringify(FULL));
    const vault = fakeVault();
    const store = createVaultBackedStore(plain, vault);
    const loaded = await store.load();
    expect(loaded.ngPassword).toBe("pw");
    expect(vault.data.get("geminiApiKey")).toBe("key");
    const plainJson = JSON.parse(plain.value!) as Record<string, string>;
    expect(plainJson.ngPassword).toBe("");
    expect(plainJson.geminiApiKey).toBe("");
  });

  it("sin keychain disponible, save cae al almacén plano sin perder nada", async () => {
    const plain = fakePlain();
    const vault = fakeVault(true);
    const store = createVaultBackedStore(plain, vault);
    await store.save(FULL);
    const plainJson = JSON.parse(plain.value!) as Record<string, string>;
    expect(plainJson.ngPassword).toBe("pw");
    const loaded = await store.load();
    expect(loaded.ngPassword).toBe("pw");
    expect(loaded.geminiApiKey).toBe("key");
  });
});

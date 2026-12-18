// Settings store (P6, recreado sobre la misma capa de plataforma):
// los mismos casos de siempre — parseSettings valida el idioma
// contra el conjunto cerrado (M-T9) y el almacén con keychain
// separa los secretos del JSON plano — más el contrato de formato
// 0.3.5 por almacén, con fixtures literales del JSON tal como lo
// escribió la 0.3.5: se abre sin migración en las tres cáscaras.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  createSessionSettingsStore,
  createVaultBackedStore,
  parseSettings,
  type SecretsVault,
} from "../ui/settings";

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

describe("createVaultBackedStore (keychain del SO)", () => {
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

// Contrato de formato 0.3.5: el JSON literal que la 0.3.5 escribió
// en cada cáscara se abre sin migración y se reescribe con la misma
// forma (mismas claves, mismo sitio para cada secreto).
describe("contrato de formato 0.3.5", () => {
  // Web pública: JSON completo (secretos dentro) en sessionStorage
  // bajo STORAGE_KEY — solo-de-sesión por diseño.
  const WEB_035 =
    '{"ngEmail":"user@example.com","ngPassword":"pw","geminiApiKey":"key","outputLanguage":"de"}';

  function fakeSession(initial: string | null = null) {
    const data = new Map<string, string>();
    if (initial !== null) data.set(STORAGE_KEY, initial);
    return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    };
  }

  it("web: la clave del almacén es la de la 0.3.5", () => {
    expect(STORAGE_KEY).toBe("youtube-summarizer.settings");
  });

  it("web: load abre el JSON de la 0.3.5 sin migración", async () => {
    const store = createSessionSettingsStore(fakeSession(WEB_035));
    expect(await store.load()).toEqual({
      ngEmail: "user@example.com",
      ngPassword: "pw",
      geminiApiKey: "key",
      outputLanguage: "de",
    });
  });

  it("web: save reescribe el JSON completo bajo la misma clave", async () => {
    const backing = fakeSession();
    const store = createSessionSettingsStore(backing);
    await store.save(FULL);
    expect(backing.data.get(STORAGE_KEY)).toBe(JSON.stringify(FULL));
  });

  it("nativa: el JSON plano de la 0.3.5 (secretos limpios) + keychain se abre entero", async () => {
    const PLAIN_035 =
      '{"ngEmail":"user@example.com","ngPassword":"","geminiApiKey":"","outputLanguage":"de"}';
    const plain = fakePlain(PLAIN_035);
    const vault = fakeVault();
    vault.data.set("ngPassword", "pw");
    vault.data.set("geminiApiKey", "key");
    const store = createVaultBackedStore(plain, vault);
    expect(await store.load()).toEqual({
      ngEmail: "user@example.com",
      ngPassword: "pw",
      geminiApiKey: "key",
      outputLanguage: "de",
    });
    // Sin secretos en claro no hay migración: el plano no se toca.
    expect(plain.value).toBe(PLAIN_035);
  });

  it("nativa: un idioma fuera del conjunto cerrado cae al por defecto también vía almacén", async () => {
    const plain = fakePlain(
      '{"ngEmail":"","ngPassword":"","geminiApiKey":"","outputLanguage":"pt"}',
    );
    const store = createVaultBackedStore(plain, fakeVault());
    expect((await store.load()).outputLanguage).toBe(
      DEFAULT_SETTINGS.outputLanguage,
    );
  });
});

// @vitest-environment happy-dom
// Copia en la tarjeta del último resumen (pieza de la v0.6.1, pedida
// por Miguel el 24 dic 2026): la tarjeta «último» de la pantalla
// Resumir no ofrecía copiar, y el detalle del Historial sí — para
// recuperar el resumen anterior antes de pedir uno nuevo había que
// cambiar de pantalla. La tarjeta gana la misma fila de copia que la
// del resultado fresco (Discord tal cual, WhatsApp y Telegram con
// sus formatos), sin tocar nada más: copiar no altera el resumen,
// y un resumen nuevo sigue reemplazando al último en la tarjeta y
// conservándolo en el Historial.
//
// Fijado aquí sobre la vista montada de verdad: los tres botones
// existen en la tarjeta del último y cada uno escribe en el
// portapapeles exactamente lo que escribe en la tarjeta del
// resultado fresco.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SummarizeView } from "../components/summarize-view";
import type { HttpClient } from "../core/http";
import { toTelegramFormat } from "../core/telegram";
import { toWhatsAppFormat } from "../core/whatsapp";
import type { HistoryEntry } from "../ui/history";
import { DEFAULT_SETTINGS, type AppSettings } from "../ui/settings";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const noop = (): void => {};

const settings: AppSettings = {
  ...DEFAULT_SETTINGS,
  geminiApiKey: "clave-de-prueba",
};

const unusedHttp: HttpClient = {
  postJson: async (): Promise<never> => {
    throw new Error("sin red en el test");
  },
  getJson: async (): Promise<never> => {
    throw new Error("sin red en el test");
  },
};

const latest: HistoryEntry = {
  id: "video-1",
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  videoId: "dQw4w9WgXcQ",
  createdAt: "2026-12-20T21:00:00.000Z",
  summary:
    "📊 **Resumen de prueba**\n\n### 🚨 Punto principal\n\n- La **RAM** importa: 2 * 3 = 6 módulos _snake_case_ bastan.",
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;
const statuses: string[] = [];

async function mount(): Promise<void> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      createElement(SummarizeView, {
        lang: "es",
        latest,
        getSettings: () => settings,
        createHttp: async () => unusedHttp,
        onBeforeRun: noop,
        onSaved: noop,
        onHaptic: noop,
        onStatus: (text: string) => {
          statuses.push(text);
        },
        onWorkingChange: noop,
      }),
    );
  });
}

function buttonByLabel(label: string): HTMLButtonElement {
  const found = [...(container?.querySelectorAll("button") ?? [])].find(
    (b) => b.textContent?.trim() === label,
  );
  if (!found) throw new Error(`botón no encontrado: ${label}`);
  return found;
}

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container?.remove();
  container = null;
  root = null;
  statuses.length = 0;
  vi.restoreAllMocks();
});

describe("summarize view — copy on the latest card (v0.6.1)", () => {
  it("the latest card offers the same three copies as the fresh result", async () => {
    const writeText = vi.fn(async (_text: string): Promise<void> => {});
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    await mount();

    await act(async () => {
      buttonByLabel("Copiar para Discord").click();
    });
    expect(writeText).toHaveBeenLastCalledWith(latest.summary);
    expect(statuses.at(-1)).toBe("Resumen copiado al portapapeles.");

    await act(async () => {
      buttonByLabel("Copiar para WhatsApp").click();
    });
    expect(writeText).toHaveBeenLastCalledWith(
      toWhatsAppFormat(latest.summary),
    );
    expect(statuses.at(-1)).toBe("Resumen copiado en formato WhatsApp.");

    await act(async () => {
      buttonByLabel("Copiar para Telegram").click();
    });
    expect(writeText).toHaveBeenLastCalledWith(
      toTelegramFormat(latest.summary),
    );
    expect(statuses.at(-1)).toBe("Resumen copiado en formato Telegram.");

    expect(writeText).toHaveBeenCalledTimes(3);
  });
});

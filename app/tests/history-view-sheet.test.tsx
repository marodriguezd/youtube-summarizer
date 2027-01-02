// @vitest-environment happy-dom
// La hoja «Vaciar historial» y la regla de cesión (rediseño Wonder,
// R5): al abrirse, la vista declara <body data-sheet-open="true">
// para que la cabecera ceda su cristal; al cerrarse — o al desmontar
// la vista con la hoja abierta — el atributo se retira. También se
// ejercita el viaje lista → detalle → lista sobre la gramática
// nueva (las filas y las acciones son botones Lamé de verdad).

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { HistoryView } from "../components/history-view";
import type { HistoryEntry } from "../ui/history";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

// happy-dom no hace layout: la caja medida es la que el motor lee.
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => 120,
  });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => 48,
  });
});

const entry: HistoryEntry = {
  id: "dQw4w9WgXcQ",
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  videoId: "dQw4w9WgXcQ",
  createdAt: "2026-12-20T10:00:00.000Z",
  summary: "**Título del vídeo**\nResumen de ejemplo.",
};

const deps = {
  onRemove: vi.fn(),
  onClear: vi.fn(),
  notifyStatus: vi.fn(),
  onHaptic: vi.fn(),
};

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  delete document.body.dataset.sheetOpen;
});

function mount(node: ReactNode): HTMLDivElement {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(createElement(() => node)));
  return host;
}

const renderView = (entries: HistoryEntry[]): HTMLDivElement =>
  mount(
    createElement(HistoryView, { lang: "es", entries, ...deps }),
  );

const buttonByText = (text: string): HTMLButtonElement => {
  const found = Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.includes(text),
  );
  if (!found) throw new Error(`button not found: ${text}`);
  return found as HTMLButtonElement;
};

describe("HistoryView — hoja de vaciado y cesión del cristal", () => {
  it("abrir declara data-sheet-open en body; cancelar lo retira", () => {
    renderView([entry]);
    expect(document.body.dataset.sheetOpen).toBeUndefined();
    act(() => buttonByText("Vaciar historial").click());
    expect(document.body.dataset.sheetOpen).toBe("true");
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    act(() => buttonByText("Cancelar").click());
    expect(document.body.dataset.sheetOpen).toBeUndefined();
  });

  it("vaciar llama a onClear, cierra y retira el atributo", () => {
    renderView([entry]);
    act(() => buttonByText("Vaciar historial").click());
    expect(document.body.dataset.sheetOpen).toBe("true");
    const actions = Array.from(
      document.querySelectorAll('[role="alertdialog"] button'),
    );
    const confirm = actions.find((b) =>
      b.textContent?.includes("Vaciar historial"),
    ) as HTMLButtonElement;
    act(() => confirm.click());
    expect(deps.onClear).toHaveBeenCalledTimes(1);
    expect(document.body.dataset.sheetOpen).toBeUndefined();
  });

  it("desmontar con la hoja abierta retira el atributo", () => {
    renderView([entry]);
    act(() => buttonByText("Vaciar historial").click());
    expect(document.body.dataset.sheetOpen).toBe("true");
    act(() => root?.unmount());
    root = null;
    expect(document.body.dataset.sheetOpen).toBeUndefined();
  });

  it("lista → detalle → lista con los botones Lamé", () => {
    renderView([entry]);
    act(() => buttonByText("Título del vídeo").click());
    expect(buttonByText("Volver")).toBeDefined();
    expect(buttonByText("WhatsApp")).toBeDefined();
    expect(buttonByText("Telegram")).toBeDefined();
    act(() => buttonByText("Borrar").click());
    expect(deps.onRemove).toHaveBeenCalledWith("dQw4w9WgXcQ");
  });

  it("el vacío pinta la tarjeta que enseña, sin caja de guiones", () => {
    const el = renderView([]);
    expect(el.textContent).toContain("Aún no hay resúmenes guardados.");
    expect(el.textContent).toContain("Cuando resumas un vídeo");
    // Con la lista vacía, la cabecera lleva la nota de dispositivo
    // de la preview en vez del chip contador (ronda de cierre C1).
    expect(el.textContent).toContain("En este dispositivo");
    expect(el.textContent).not.toContain("0 guardados");
  });
});

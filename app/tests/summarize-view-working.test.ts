// @vitest-environment happy-dom
// La tarjeta «trabajando» del rediseño Wonder (2 ene 2027): el
// estado en curso vive DENTRO de la vista, en su tarjeta monolito
// — palabra de estado en Syne, línea de detalle de la etapa, chip
// de % (la fracción de etapas completadas: el controlador no
// expone un progreso más fino), barra sobre el well y el stepper
// de etapas como chips (hecha = menta con check, en curso = CTA
// con su número, pendiente = monolito atenuado).
//
// Fijado sobre la vista montada de verdad con un transporte que
// nunca responde: sin credenciales de NoteGPT el pipeline es
// [subtítulos, resumen] — la misma cadena que compone
// ui/controller — y la primera etapa anunciada es la de subtítulos.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { SummarizeView } from "../components/summarize-view";
import type { HttpClient } from "../core/http";
import { DEFAULT_SETTINGS, type AppSettings } from "../ui/settings";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const noop = (): void => {};

const settings: AppSettings = {
  ...DEFAULT_SETTINGS,
  geminiApiKey: "clave-de-prueba",
};

/** Transport that never answers: the run stays in flight. */
const hangingHttp: HttpClient = {
  postJson: (): Promise<never> => new Promise<never>(() => {}),
  getJson: (): Promise<never> => new Promise<never>(() => {}),
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function mountAndSubmit(): Promise<void> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      createElement(SummarizeView, {
        lang: "es",
        latest: null,
        getSettings: () => settings,
        createHttp: async () => hangingHttp,
        onBeforeRun: noop,
        onSaved: noop,
        onHaptic: noop,
        onStatus: noop,
        onWorkingChange: noop,
      }),
    );
  });
  const input = container.querySelector<HTMLInputElement>("input#url");
  const form = container.querySelector<HTMLFormElement>("form");
  if (!input || !form) throw new Error("la vista no renderizó el formulario");
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setter?.call(input, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await act(async () => {
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  // Flush the run() chain until the first stage is announced.
  await act(async () => {});
  await act(async () => {});
}

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container?.remove();
  container = null;
  root = null;
});

describe("summarize view — working card (Wonder redesign)", () => {
  it("shows the current stage word, its detail line and the stepper", async () => {
    await mountAndSubmit();
    const text = container?.textContent ?? "";
    // Palabra de estado en Syne + la línea de detalle de la etapa
    // (la misma cadena que anuncia la línea de estado de la app).
    expect(text).toContain("Obteniendo los subtítulos");
    expect(text).toContain("Obteniendo los subtítulos de YouTube…");
    // El stepper enseña el pipeline sin NoteGPT: subtítulos en
    // curso (chip 1) y resumen pendiente (chip 2).
    expect(text).toContain("Subtítulos · respaldo");
    expect(text).toContain("Resumen · Gemini");
    expect(text).not.toContain("Transcripción · NoteGPT");
    // Ninguna etapa completada todavía: 0 %.
    expect(text).toContain("0 %");
    // El botón de envío queda deshabilitado mientras trabaja.
    const submit = container?.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    );
    expect(submit?.disabled).toBe(true);
  });
});

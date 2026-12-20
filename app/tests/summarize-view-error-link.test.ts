// @vitest-environment happy-dom
// Error identification linked to its field (wcag B-5): the vendored
// wcag-audit-patterns skill (references/details.md, 3.3.1 Error
// Identification) prescribes that an error caused by a field is
// linked to it programmatically — its example pairs aria-invalid on
// the input with aria-describedby pointing at the role="alert"
// message. The Field family piece (shadcn B-1) already marked the
// URL field (data-invalid + aria-invalid) when the controller
// reports the invalid-url error, and the Alert piece (shadcn B-3)
// gave the error Alert its stable id "summarize-error"; what was
// missing is the link itself.
//
// Pinned here, over the view's real rendered markup (the component
// is mounted and driven through an actual form submit, not rendered
// statically): the link exists exactly in the field-error state.
// System errors (credentials, transcript, Gemini) are NOT the
// field's error — the input must not reference them; they live only
// in the generic Alert. The happy-dom environment is confined to
// this file by the docblock above, like a11y-axe.test.ts; the rest
// of the suite keeps the node environment from vite.config.ts.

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

/** Transport that always fails: every provider yields no transcript. */
const failingHttp: HttpClient = {
  postJson: async (): Promise<never> => {
    throw new Error("sin red en el test");
  },
  getJson: async (): Promise<never> => {
    throw new Error("sin red en el test");
  },
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function mount(): Promise<{
  input: HTMLInputElement;
  form: HTMLFormElement;
}> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      createElement(SummarizeView, {
        lang: "es",
        latest: null,
        getSettings: () => settings,
        createHttp: async () => failingHttp,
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
  return { input, form };
}

async function typeAndSubmit(
  input: HTMLInputElement,
  form: HTMLFormElement,
  text: string,
): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setter?.call(input, text);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await act(async () => {
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  // Flush the run() promise chain (createHttp → summarizeVideo → catch).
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

describe("summarize view — error linked to its field (WCAG 3.3.1)", () => {
  it("no error: the input carries neither aria-invalid nor aria-describedby", async () => {
    const { input } = await mount();
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(input.getAttribute("aria-describedby")).toBeNull();
    expect(document.getElementById("summarize-error")).toBeNull();
  });

  it("field error (invalid URL): aria-invalid plus aria-describedby to the Alert", async () => {
    const { input, form } = await mount();
    await typeAndSubmit(input, form, "esto no es una url de YouTube");

    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("summarize-error");
    const alert = document.getElementById("summarize-error");
    expect(alert).not.toBeNull();
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent?.trim()).not.toBe("");
  });

  it("system error (no transcript): the Alert shows but the input stays unlinked", async () => {
    const { input, form } = await mount();
    await typeAndSubmit(
      input,
      form,
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );

    const alert = document.getElementById("summarize-error");
    expect(alert).not.toBeNull();
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(input.getAttribute("aria-describedby")).toBeNull();
  });
});

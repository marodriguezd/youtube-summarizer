import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { SummarizeView, type SummarizeViewDeps } from "./summarize-view";
import { AppMain } from "../.storybook/preview";
import {
  LANG,
  VIDEO_URL,
  SUMMARY_IN_BAND,
  SUMMARY_OUT_BAND,
  failingHttp,
  geminiFailHttp,
  hangingHttp,
  historyEntries,
  longRunHttp,
  noop,
  settingsEmpty,
  settingsGeminiOnly,
  summarizeHttp,
} from "./storybook/fixtures";
import type { HttpClient } from "@/core/http";
import type { AppSettings } from "@/ui/settings";

// Pantalla Resumir: la vista de producción con dependencias falsas
// tipadas (SummarizeViewDeps). Los estados asíncronos se alcanzan
// conduciendo la vista de verdad (play: teclear la URL y enviar) con
// el transporte falso adecuado de storybook/fixtures — sin red.

function deps(settings: AppSettings, http: HttpClient): SummarizeViewDeps {
  return {
    getSettings: () => settings,
    createHttp: async () => http,
    onBeforeRun: noop,
    onSaved: noop,
    onHaptic: noop,
    onStatus: noop,
    onWorkingChange: noop,
  };
}

const meta = {
  title: "Pantallas/Resumir",
  component: SummarizeView,
  decorators: [
    (Story) => (
      <AppMain>
        <Story />
      </AppMain>
    ),
  ],
  args: {
    lang: LANG,
    latest: null,
    ...deps(settingsGeminiOnly, failingHttp),
  },
} satisfies Meta<typeof SummarizeView>;

export default meta;
type Story = StoryObj<typeof meta>;

async function typeAndSubmit(
  canvasElement: HTMLElement,
  url: string,
): Promise<void> {
  const canvas = within(canvasElement);
  await userEvent.type(
    canvas.getByPlaceholderText("https://www.youtube.com/watch?v=…"),
    url,
  );
  await userEvent.click(canvas.getByRole("button", { name: "Resumir" }));
}

/** Estado inicial, sin historial: solo el formulario. */
export const Inicial: Story = {};

/** Estado inicial con historial: la tarjeta «último resumen». */
export const ConUltimoResumen: Story = {
  args: { latest: historyEntries[0] ?? null },
};

/** En curso: el transporte nunca responde y el botón queda
 *  deshabilitado. El estado «trabajando» vive en su tarjeta
 *  monolito dentro de la vista (rediseño Wonder: palabra de estado
 *  en Syne, stepper de etapas y barra sobre el well); la línea de
 *  estado de la app conserva su loader en paralelo (ver
 *  Componentes/Línea de estado, «Trabajando»). */
export const EnCurso: Story = {
  args: { ...deps(settingsGeminiOnly, hangingHttp) },
  play: async ({ canvasElement }) => {
    await typeAndSubmit(canvasElement, VIDEO_URL);
    const canvas = within(canvasElement);
    await waitFor(
      () =>
        expect(
          (canvas.getByRole("button", { name: "Resumir" }) as HTMLButtonElement)
            .disabled,
        ).toBe(true),
      { timeout: 5000 },
    );
  },
};

/** En curso con transcripción larga (≥4.000 palabras): la vista
 *  avisa de que puede tardar más de lo habitual. */
export const EnCursoTranscripcionLarga: Story = {
  args: { ...deps(settingsGeminiOnly, longRunHttp) },
  play: async ({ canvasElement }) => {
    await typeAndSubmit(canvasElement, VIDEO_URL);
    const canvas = within(canvasElement);
    await canvas.findByText(
      "Esto puede tardar un poco más de lo habitual.",
      {},
      { timeout: 5000 },
    );
  },
};

/** Resultado dentro de la banda: chip de banda menta con check y
 *  el conteo 1818 (banda 1780-1980); el titular de la tarjeta es
 *  el título del vídeo (la etiqueta «Resumen» es el kicker). */
export const ResultadoEnBanda: Story = {
  args: { ...deps(settingsGeminiOnly, summarizeHttp(SUMMARY_IN_BAND)) },
  play: async ({ canvasElement }) => {
    await typeAndSubmit(canvasElement, VIDEO_URL);
    const canvas = within(canvasElement);
    await canvas.findByRole(
      "heading",
      { name: /Cómo funciona la memoria RAM/ },
      { timeout: 15000 },
    );
  },
};

/** Sin resultado fuera de banda: NO existe story de «resultado con
 *  Badge warning» porque ese estado de la vista es inalcanzable a
 *  través del controlador real — callGemini es puerta dura (solo
 *  devuelve resúmenes verificados en banda o lanza tras agotar
 *  intentos y modelos), así que SummarizeResult.inBand siempre es
 *  true al entregar. La rama warning de la vista es defensiva; el
 *  Badge warning sí se cataloga en UI/Badge. Lo que sí ocurre con
 *  un resumen fuera de banda es este error (kind «gemini»): */
export const ErrorNingunIntentoEnBanda: Story = {
  args: { ...deps(settingsGeminiOnly, summarizeHttp(SUMMARY_OUT_BAND)) },
  play: async ({ canvasElement }) => {
    await typeAndSubmit(canvasElement, VIDEO_URL);
    const canvas = within(canvasElement);
    await canvas.findByRole("alert", {}, { timeout: 60000 });
  },
};

/** Error de campo: la URL no es de YouTube — el Alert se vincula al
 *  input (aria-invalid + aria-describedby, WCAG 3.3.1). */
export const ErrorDeCampo: Story = {
  play: async ({ canvasElement }) => {
    await typeAndSubmit(canvasElement, "esto-no-es-una-url");
    const canvas = within(canvasElement);
    await canvas.findByRole("alert", {}, { timeout: 5000 });
  },
};

/** Error de sistema: falta la clave de Gemini (kind «credentials»). */
export const ErrorSinCredenciales: Story = {
  args: { ...deps(settingsEmpty, failingHttp) },
  play: async ({ canvasElement }) => {
    await typeAndSubmit(canvasElement, VIDEO_URL);
    const canvas = within(canvasElement);
    await canvas.findByRole("alert", {}, { timeout: 5000 });
  },
};

/** Error de sistema: ningún proveedor da transcripción (kind
 *  «transcript») — Alert genérico, el input NO se marca. */
export const ErrorSinTranscripcion: Story = {
  play: async ({ canvasElement }) => {
    await typeAndSubmit(canvasElement, VIDEO_URL);
    const canvas = within(canvasElement);
    await canvas.findByRole("alert", {}, { timeout: 5000 });
  },
};

/** Error de sistema: Gemini responde 500 en todos los modelos e
 *  intentos (kind «gemini»). Tarda en asentarse lo que tardan los
 *  reintentos reales del core — es el ritmo de producción. */
export const ErrorDeGemini: Story = {
  args: { ...deps(settingsGeminiOnly, geminiFailHttp) },
  play: async ({ canvasElement }) => {
    await typeAndSubmit(canvasElement, VIDEO_URL);
    const canvas = within(canvasElement);
    await canvas.findByRole("alert", {}, { timeout: 180000 });
  },
};

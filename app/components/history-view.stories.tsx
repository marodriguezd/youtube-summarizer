import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";

import { HistoryView, type HistoryViewDeps } from "./history-view";
import { AppMain } from "../.storybook/preview";
import { LANG, historyEntries, noop } from "./storybook/fixtures";

// Pantalla Historial: la vista de producción con sus tres estados —
// vacío (tarjeta monolito que enseña), lista y detalle de un
// elemento, en la gramática del rediseño Wonder.

const deps: HistoryViewDeps = {
  onRemove: noop,
  onClear: noop,
  notifyStatus: noop,
  onHaptic: noop,
};

const meta = {
  title: "Pantallas/Historial",
  component: HistoryView,
  decorators: [
    (Story) => (
      <AppMain>
        <Story />
      </AppMain>
    ),
  ],
  args: { lang: LANG, entries: [], ...deps },
} satisfies Meta<typeof HistoryView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sin entradas: la tarjeta monolito del vacío, con su texto que
 *  enseña y el CTA «Resumir mi primer vídeo» que la app real pinta
 *  (la dep de navegación llega, como en producción). */
export const Vacio: Story = {
  args: { onEmptyCta: noop },
};

/** Lista con tres resúmenes guardados. */
export const Lista: Story = {
  args: { entries: historyEntries },
};

/** Hoja «Vaciar historial»: el asiento de cristal modal sobre la
 *  lista (y la cabecera cediendo el suyo, por la regla de cesión). */
export const Vaciar: Story = {
  args: { entries: historyEntries },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: /Vaciar historial/ }),
    );
    await canvas.findByRole("alertdialog");
  },
};

/** Detalle de un elemento: se llega pulsando la primera entrada,
 *  como en la app (Volver / Copiar / WhatsApp / Borrar). */
export const Detalle: Story = {
  args: { entries: historyEntries },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", {
        name: /Cómo funciona la memoria RAM/,
      }),
    );
    await canvas.findByRole("button", { name: /Volver/ });
  },
};

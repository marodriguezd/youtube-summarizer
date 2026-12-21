import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";

import { HistoryView, type HistoryViewDeps } from "./history-view";
import { AppMain } from "../.storybook/preview";
import { LANG, historyEntries, noop } from "./storybook/fixtures";

// Pantalla Historial: la vista de producción con sus tres estados —
// vacío (Empty), lista y detalle de un elemento.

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

/** Sin entradas: el estado vacío (Empty) de la casa. */
export const Vacio: Story = {};

/** Lista con tres resúmenes guardados. */
export const Lista: Story = {
  args: { entries: historyEntries },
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

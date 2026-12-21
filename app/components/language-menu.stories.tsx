import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";

import { LanguageMenu } from "./language-menu";
import { noop } from "./storybook/fixtures";

// Menú de idioma (el selector de Ajustes, con su pastilla viajera):
// cerrado y abierto. Vive dentro de un ancho de formulario, como en
// la pantalla real.

const meta = {
  title: "Componentes/Menú de idioma",
  component: LanguageMenu,
  decorators: [
    (Story) => (
      <div className="w-full max-w-[44rem] p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    value: "es",
    onSelect: noop,
    onToggle: noop,
  },
} satisfies Meta<typeof LanguageMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Cerrado: el botón muestra el idioma elegido. */
export const Cerrado: Story = {};

/** Abierto: la lista de idiomas con el indicador sobre el actual. */
export const Abierto: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Spanish" }),
    );
    await canvas.findByRole("menu", {}, { timeout: 5000 });
  },
};

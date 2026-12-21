import type { Meta, StoryObj } from "@storybook/react-vite";

import { Input } from "./input";
import { Label } from "./label";

// Label: la etiqueta base de Radix tal como la usa la casa —
// asociada por htmlFor a su control (la asociación que fija la
// suite wcag) y en la métrica de los formularios.

const meta = {
  title: "UI/Label",
  component: Label,
  decorators: [
    (Story) => (
      <div className="w-full max-w-[44rem] p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Label>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Etiqueta asociada a su input: pulsar la etiqueta enfoca el
 *  campo. */
export const Asociada: Story = {
  render: () => (
    <div className="flex flex-col gap-1.5">
      <Label
        htmlFor="story-label-email"
        className="text-base leading-none font-semibold"
      >
        NoteGPT — email
      </Label>
      <Input
        id="story-label-email"
        type="email"
        size="field"
        placeholder="nombre@ejemplo.es"
      />
    </div>
  ),
};

/** La etiqueta sola, en su tipografía base. */
export const Simple: Story = {
  render: () => <Label>Idioma (resumen e interfaz)</Label>,
};

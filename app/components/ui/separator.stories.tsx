import type { Meta, StoryObj } from "@storybook/react-vite";

import { Separator } from "./separator";

// Separator: horizontal (el divisor de los grupos de Ajustes, con
// el tinte bg-border/50 de la casa) y vertical.

const meta = {
  title: "UI/Separator",
  component: Separator,
  decorators: [
    (Story) => (
      <div className="w-full max-w-[44rem] p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Horizontal, como entre los campos de Ajustes. */
export const Horizontal: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <p className="m-0">NoteGPT — email</p>
      <Separator className="bg-border/50" />
      <p className="m-0">NoteGPT — contraseña</p>
      <Separator className="bg-border/50" />
      <p className="m-0">Gemini — API key</p>
    </div>
  ),
};

/** Vertical, entre dos textos en fila. */
export const Vertical: Story = {
  render: () => (
    <div className="flex h-6 items-center gap-3">
      <span>Resumir</span>
      <Separator orientation="vertical" />
      <span>Historial</span>
      <Separator orientation="vertical" />
      <span>Ajustes</span>
    </div>
  ),
};

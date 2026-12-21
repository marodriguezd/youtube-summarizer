import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check, TriangleAlert } from "lucide-react";

import { Badge } from "./badge";

// Badge: las tres variantes de la casa — default (acento, «dentro
// de la banda»), warning (contenedor terciario, «fuera de banda») y
// outline (el contador de caracteres del historial).

const meta = {
  title: "UI/Badge",
  component: Badge,
  decorators: [
    (Story) => (
      <div className="flex flex-wrap items-center gap-3 p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Las tres variantes, lado a lado. */
export const Variantes: Story = {
  render: () => (
    <>
      <Badge>Default</Badge>
      <Badge variant="warning">Warning</Badge>
      <Badge variant="outline">Outline</Badge>
    </>
  ),
};

/** Como en el resultado: dentro de la banda, con check. */
export const EnBanda: Story = {
  render: () => (
    <Badge>
      <Check />
      1818 caracteres (banda 1780-1980)
    </Badge>
  ),
};

/** Como en el resultado: fuera de la banda, con aviso. */
export const FueraDeBanda: Story = {
  render: () => (
    <Badge variant="warning">
      <TriangleAlert />
      640 caracteres (banda 1780-1980)
    </Badge>
  ),
};

/** Como en el historial: el contador de caracteres de una entrada. */
export const ContadorHistorial: Story = {
  render: () => <Badge variant="outline">1818</Badge>,
};

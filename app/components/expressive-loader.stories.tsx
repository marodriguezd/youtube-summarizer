import type { Meta, StoryObj } from "@storybook/react-vite";

import { ExpressiveLoader } from "./expressive-loader";

// Loader expresivo de la casa: el cuadrado redondeado que muta su
// radio y gira mientras un resumen trabaja (animación
// --animate-loader-morph de ui/tailwind.css).

const meta = {
  title: "Componentes/Loader expresivo",
  component: ExpressiveLoader,
  decorators: [
    (Story) => (
      <div className="p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ExpressiveLoader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** El loader en marcha, a su tamaño de uso (22 px). */
export const EnMarcha: Story = {};

import type { Meta, StoryObj } from "@storybook/react-vite";

import { SummaryText } from "./summary-text";
import { AppMain } from "../.storybook/preview";

// El bloque del texto del resumen (components/summary-text): la
// receta es una sola y lo que cambia entre usos es la altura máxima
// — completa en el resultado de Resumir y en el detalle del
// Historial, compacta en la tarjeta de «último».

const TEXTO = `**Cómo funciona la memoria RAM en tu ordenador**

La memoria RAM guarda los datos que el procesador necesita ahora mismo: es su mesa de trabajo, no su archivador.

- Al apagar, su contenido se pierde: es memoria volátil.
- Más capacidad permite tener más programas abiertos a la vez.
- La velocidad (MHz) y la latencia marcan cuánto tarda cada acceso.

En resumen: la RAM no almacena tus archivos, hace que todo lo que usas se mueva sin esperas.`;

const meta = {
  title: "Componentes/Texto del resumen",
  component: SummaryText,
  decorators: [
    (Story) => (
      <AppMain>
        <Story />
      </AppMain>
    ),
  ],
} satisfies Meta<typeof SummaryText>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Altura completa: el resultado de Resumir y el detalle del Historial. */
export const Completo: Story = {
  args: { className: "max-h-[50vh]", children: TEXTO },
};

/** Altura compacta: la tarjeta de «último» en Resumir. */
export const Compacto: Story = {
  args: { className: "max-h-40", children: TEXTO },
};

import type { Meta, StoryObj } from "@storybook/react-vite";

import { StatusLine } from "./status-line";
import { AppMain } from "../.storybook/preview";

// Línea de estado de la app (la única región role="status", fuera de
// las vistas): vacía, con feedback, trabajando con el loader
// expresivo, y con el error de arranque — que NO es una pantalla
// aparte: ui/main.ts lo escribe en esta misma línea (M-T3) cuando el
// almacén falla al iniciar, con las vistas en su estado inicial.

const meta = {
  title: "Componentes/Línea de estado",
  component: StatusLine,
  decorators: [
    (Story) => (
      <AppMain>
        <Story />
      </AppMain>
    ),
  ],
} satisfies Meta<typeof StatusLine>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Recién arrancada: existe vacía desde el primer render (ARIA22). */
export const Vacia: Story = {
  args: { text: "", working: false },
};

/** Feedback de una acción terminada. */
export const ConTexto: Story = {
  args: { text: "Resumen listo, dentro de la banda.", working: false },
};

/** Mientras un resumen trabaja: el loader acompaña al texto. */
export const Trabajando: Story = {
  args: { text: "Generando el resumen con Gemini…", working: true },
};

/** Error de arranque (M-T3): el mensaje del fallo del almacén, en
 *  esta misma línea — así se ve la app cuando init() rechaza. */
export const ErrorDeArranque: Story = {
  args: {
    text: "No se pudo abrir el almacén de ajustes del dispositivo.",
    working: false,
  },
};

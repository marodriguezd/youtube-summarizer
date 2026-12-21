import type { Meta, StoryObj } from "@storybook/react-vite";
import { Info, TriangleAlert } from "lucide-react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "./alert";
import { Button } from "./button";

// Alert: las dos variantes — default (tarjeta) y destructive (el
// error de la vista Resumir) — con su anatomía completa (título,
// descripción, icono y acción).

const meta = {
  title: "UI/Alert",
  component: Alert,
  decorators: [
    (Story) => (
      <div className="w-full max-w-[44rem] p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Variante default, con título y descripción. */
export const Default: Story = {
  render: () => (
    <Alert>
      <Info />
      <AlertTitle>Ajustes guardados</AlertTitle>
      <AlertDescription>
        Las claves se guardan solo en este dispositivo.
      </AlertDescription>
    </Alert>
  ),
};

/** Variante destructive: el error de Resumir, tal como lo pinta la
 *  vista (solo descripción, con saltos de línea conservados). */
export const Destructive: Story = {
  render: () => (
    <Alert variant="destructive">
      <AlertDescription className="whitespace-pre-wrap">
        No se pudo obtener la transcripción del vídeo. Comprueba que
        tiene subtítulos y vuelve a intentarlo.
      </AlertDescription>
    </Alert>
  ),
};

/** Anatomía completa: icono, título, descripción y acción. */
export const ConAccion: Story = {
  render: () => (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>Falta la clave de Gemini</AlertTitle>
      <AlertDescription>
        Añádela en Ajustes para poder resumir.
      </AlertDescription>
      <AlertAction>
        <Button size="sm" variant="outline">
          Ir a Ajustes
        </Button>
      </AlertAction>
    </Alert>
  ),
};

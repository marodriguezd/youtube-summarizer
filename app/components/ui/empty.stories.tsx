import type { Meta, StoryObj } from "@storybook/react-vite";
import { History } from "lucide-react";

import { Button } from "./button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./empty";

// Empty: el estado vacío del catálogo — el del historial (icono,
// título) y la anatomía completa con descripción y acción.

const meta = {
  title: "UI/Empty",
  component: Empty,
  decorators: [
    (Story) => (
      <div className="w-full max-w-[44rem] p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Empty>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Como en el historial vacío: media con icono y título. */
export const DelHistorial: Story = {
  render: () => (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <History />
        </EmptyMedia>
        <EmptyTitle>Aún no hay resúmenes guardados.</EmptyTitle>
      </EmptyHeader>
    </Empty>
  ),
};

/** Anatomía completa: título, descripción y acción. */
export const Completo: Story = {
  render: () => (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <History />
        </EmptyMedia>
        <EmptyTitle>Sin resúmenes todavía</EmptyTitle>
        <EmptyDescription>
          Cuando resumas un vídeo, su resumen quedará guardado aquí,
          en este dispositivo.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="action">Resumir un vídeo</Button>
      </EmptyContent>
    </Empty>
  ),
};

/** Media por defecto (sin caja de icono): solo el glifo. */
export const MediaSimple: Story = {
  render: () => (
    <Empty>
      <EmptyHeader>
        <EmptyMedia>
          <History className="size-8" />
        </EmptyMedia>
        <EmptyTitle>Nada por aquí</EmptyTitle>
      </EmptyHeader>
    </Empty>
  ),
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Copy, Plus, Sparkles } from "lucide-react";

import { Button } from "./button";

// Button: las 6 variantes y los 9 tamaños del catálogo, con el
// tamaño `action` de la casa (la pastilla de las acciones
// principales de la app) en su propio foco.

const meta = {
  title: "UI/Button",
  component: Button,
  decorators: [
    (Story) => (
      <div className="flex flex-wrap items-center gap-3 p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Las seis variantes: default, outline, secondary, ghost,
 *  destructive y link. */
export const Variantes: Story = {
  render: () => (
    <>
      <Button>Default</Button>
      <Button variant="outline">Outline</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="destructive">Destructive</Button>
      <Button variant="link">Link</Button>
    </>
  ),
};

/** Los tamaños de texto: default, xs, sm y lg. */
export const Tamanos: Story = {
  render: () => (
    <>
      <Button size="xs">XS</Button>
      <Button size="sm">SM</Button>
      <Button size="default">Default</Button>
      <Button size="lg">LG</Button>
    </>
  ),
};

/** El tamaño `action` de la casa: la pastilla (h-auto, rounded-full,
 *  px-[1.1rem] py-[0.6rem], text-base semibold) de «Resumir»,
 *  «Guardar ajustes» y las acciones de tarjeta. */
export const TamanoAction: Story = {
  render: () => (
    <>
      <Button size="action">
        <Sparkles data-icon="inline-start" />
        Resumir
      </Button>
      <Button size="action" variant="outline">
        <Copy data-icon="inline-start" />
        Copiar para WhatsApp
      </Button>
    </>
  ),
};

/** Los tamaños de icono: icon, icon-xs, icon-sm e icon-lg. */
export const TamanosIcono: Story = {
  render: () => (
    <>
      <Button size="icon-xs" aria-label="Añadir (xs)">
        <Plus />
      </Button>
      <Button size="icon-sm" aria-label="Añadir (sm)">
        <Plus />
      </Button>
      <Button size="icon" aria-label="Añadir">
        <Plus />
      </Button>
      <Button size="icon-lg" aria-label="Añadir (lg)">
        <Plus />
      </Button>
    </>
  ),
};

/** Con icono en línea (data-icon) y en su estado deshabilitado,
 *  como el botón «Resumir» mientras trabaja. */
export const ConIconoYDeshabilitado: Story = {
  render: () => (
    <>
      <Button size="action">
        <Copy data-icon="inline-start" />
        Copiar para Discord
      </Button>
      <Button size="action" disabled>
        Resumir
      </Button>
    </>
  ),
};

/** asChild: el botón presta su receta a un enlace (Slot). */
export const ComoEnlace: Story = {
  render: () => (
    <Button asChild variant="outline">
      <a href="https://www.youtube.com" target="_blank" rel="noreferrer">
        Abrir YouTube
      </a>
    </Button>
  ),
};

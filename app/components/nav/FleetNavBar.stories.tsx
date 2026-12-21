import type { CSSProperties } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Clapperboard, History, Settings } from "lucide-react";

import { FleetNavBar } from "./FleetNavBar";
import { noop } from "../storybook/fixtures";

// La barra de navegación de la flota tal como la monta esta app:
// ui/pilot.tsx le pasa sus tokens Verdigrís por las variables
// --fleetnav-* (las mismas de este decorador) y los tres destinos
// con sus etiquetas sin emoji. La barra es `fixed`: las stories le
// dan un lienzo alto para verla flotando como en el móvil.

const fleetNavTheme = {
  "--fleetnav-surface": "color-mix(in srgb, var(--bar) 82%, transparent)",
  "--fleetnav-border": "var(--border)",
  "--fleetnav-selected-bg": "var(--accent)",
  "--fleetnav-selected-fg": "var(--accent-foreground)",
  "--fleetnav-fg": "var(--muted-foreground)",
} as CSSProperties;

const meta = {
  title: "Componentes/FleetNavBar",
  component: FleetNavBar,
  decorators: [
    (Story) => (
      <div style={fleetNavTheme} className="min-h-[16rem]">
        <Story />
      </div>
    ),
  ],
  args: {
    items: [
      { id: "summarize", icon: Clapperboard, label: "Resumir" },
      { id: "history", icon: History, label: "Historial" },
      { id: "settings", icon: Settings, label: "Ajustes" },
    ],
    onSelect: noop,
    ariaLabel: "Navegación principal",
  },
} satisfies Meta<typeof FleetNavBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Destino activo: Resumir (el arranque de la app). */
export const ResumirActivo: Story = {
  args: { activeId: "summarize" },
};

/** Destino activo: Historial. */
export const HistorialActivo: Story = {
  args: { activeId: "history" },
};

/** Destino activo: Ajustes. */
export const AjustesActivo: Story = {
  args: { activeId: "settings" },
};

/** Variante del módulo `hideFromMd` (la usa Zen, que tiene su
 *  propia navegación de escritorio; esta app no la activa): la
 *  barra se oculta desde el breakpoint md. */
export const OcultaEnEscritorio: Story = {
  args: { activeId: "summarize", hideFromMd: true },
};

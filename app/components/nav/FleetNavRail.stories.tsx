import type { CSSProperties } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Clapperboard, History, Settings } from "lucide-react";

import { FleetNavRail } from "./FleetNavRail";
import { noop } from "../storybook/fixtures";

// El rail de escritorio de esta app: la misma botonera que la
// barra flotante, como losa lateral izquierda compacta y centrada
// en vertical desde md (ui/pilot.tsx monta ambos sobre los mismos
// destinos y tokens --fleetnav-*). El rail es `fixed` y solo
// visible desde md: las stories fijan el viewport de escritorio y
// le dan un lienzo alto para verlo flotando como en la app. Su
// superficie es la propia del rail (--fleetnav-rail-surface, la
// del piloto): el cristal abierto del Frosted Glass de la casa.

const fleetNavTheme = {
  "--fleetnav-surface": "color-mix(in srgb, var(--bar) 82%, transparent)",
  "--fleetnav-rail-surface":
    "color-mix(in srgb, var(--bar) 55%, transparent)",
  "--fleetnav-border": "var(--border)",
  "--fleetnav-selected-bg": "var(--accent)",
  "--fleetnav-selected-fg": "var(--accent-foreground)",
  "--fleetnav-fg": "var(--muted-foreground)",
} as CSSProperties;

const meta = {
  title: "Componentes/FleetNavRail",
  component: FleetNavRail,
  decorators: [
    (Story) => (
      <div style={fleetNavTheme} className="min-h-[36rem]">
        <Story />
      </div>
    ),
  ],
  globals: { viewport: { value: "escritorio" } },
  args: {
    items: [
      { id: "summarize", icon: Clapperboard, label: "Resumir" },
      { id: "history", icon: History, label: "Historial" },
      { id: "settings", icon: Settings, label: "Ajustes" },
    ],
    onSelect: noop,
    ariaLabel: "Navegación principal",
  },
} satisfies Meta<typeof FleetNavRail>;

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

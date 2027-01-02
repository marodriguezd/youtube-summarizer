import type { CSSProperties } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Clapperboard, History, Settings } from "lucide-react";

import { FleetNavRail } from "./FleetNavRail";
import { noop } from "../storybook/fixtures";

// El rail de escritorio de esta app: la misma botonera que la
// barra flotante, como la columna de cristal de Zen a altura
// completa (rediseño Wonder, 2 ene 2027)
// en vertical desde md (ui/pilot.tsx monta ambos sobre los mismos
// destinos y tokens --fleetnav-*). El rail es `fixed` y solo
// visible desde md: las stories fijan el viewport de escritorio y
// le dan un lienzo alto para verlo flotando como en la app. Su
// superficie es el asiento g-nav del motor Lamé (tokens
// --glass-nav en ui/tailwind.css); el rail ya no consume las
// variables --fleetnav-* — el tema de abajo es el que el piloto
// entrega a la barra, por paridad visual de la story.

const fleetNavTheme = {
  "--fleetnav-surface": "var(--glass-header)",
  "--fleetnav-border": "var(--border)",
  "--fleetnav-selected-bg": "var(--cta)",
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

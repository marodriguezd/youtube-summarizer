import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check } from "lucide-react";

import { GlassSquircle, Squircle } from "./squircle";

// Squircle Lamé: la silueta de la familia dibujada por el motor SVG
// (tarjetas r18·n3.8, botones r13·n3.7, chips r10–11·n3.6, campos
// r14·n3.7, destinos r16·n3.7/r14·n3.7) y los tres asientos de
// cristal de GlassSquircle (nav, cabecera, modal). Las hairlines son
// las de la ficha: blanco/primario en degradado de tres paradas.

const HAIR: [string, string, string] = [
  "rgba(255,255,255,0.09)",
  "rgba(255,255,255,0.06)",
  "rgba(255,255,255,0.06)",
];
const HAIR_CTA: [string, string, string] = [
  "rgba(165,212,139,0.44)",
  "rgba(133,215,174,0.16)",
  "rgba(133,215,174,0.16)",
];

const meta = {
  title: "UI/Squircle",
  component: Squircle,
  args: { radius: 18, exponent: 3.8 },
  decorators: [
    (Story) => (
      <div className="flex flex-wrap items-start gap-4 bg-background p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Squircle>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Tarjeta monolito y tarjeta elevada, las dos superficies base. */
export const Tarjetas: Story = {
  render: () => (
    <>
      <Squircle radius={18} exponent={3.8} fill="#1A1B23" stroke={HAIR} className="p-4">
        <p className="text-sm font-semibold text-foreground">Tarjeta · #1A1B23</p>
        <p className="text-xs text-muted-foreground">r18 · n3.8, hairline blanca</p>
      </Squircle>
      <Squircle radius={18} exponent={3.8} fill="#22242F" stroke={HAIR} className="p-4">
        <p className="text-sm font-semibold text-foreground">Elevada · #22242F</p>
        <p className="text-xs text-muted-foreground">La superficie del formulario</p>
      </Squircle>
    </>
  ),
};

/** El botón afirmativo (CTA profundo) y el chip de banda. */
export const Controles: Story = {
  render: () => (
    <>
      <Squircle
        as="button"
        type="button"
        radius={13}
        exponent={3.7}
        fill="#224434"
        stroke={HAIR_CTA}
        className="min-h-[46px] px-5 text-[13px] font-semibold text-[#C4EEB2]"
      >
        Resumir
      </Squircle>
      <Squircle
        radius={10}
        exponent={3.6}
        fill="#1A332C"
        stroke={[
          "rgba(133,215,174,0.36)",
          "rgba(133,215,174,0.14)",
          "rgba(133,215,174,0.14)",
        ]}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] font-semibold text-[#85D7AE]"
      >
        <Check size={11} />
        <span className="tabular-nums">1.912 caracteres · banda 1780-1980</span>
      </Squircle>
    </>
  ),
};

/** La pastilla viajera de la navegación: degradado dentro de la silueta. */
export const PastillaViajera: Story = {
  render: () => (
    <>
      <Squircle
        radius={16}
        exponent={3.7}
        fill="grad:#2C5642:0.94|#224434:0.98"
        stroke={HAIR_CTA}
        shadow="card"
        className="flex h-[54px] w-[60px] flex-col items-center justify-center gap-1 text-[9.5px] font-semibold text-[#C4EEB2]"
      >
        <Check size={19} />
        Resumir
      </Squircle>
      <Squircle
        radius={16}
        exponent={3.7}
        fill="none"
        className="flex h-[54px] w-[60px] flex-col items-center justify-center gap-1 text-[9.5px] font-semibold text-muted-foreground"
      >
        <Check size={19} />
        Reposo
      </Squircle>
    </>
  ),
};

/** Los asientos de cristal: nav (r22) y cabecera (r18). */
export const Cristal: Story = {
  render: () => (
    <>
      <GlassSquircle variant="nav" className="w-56">
        <div className="flex flex-col items-center gap-2 p-3">
          <span className="text-xs font-semibold text-foreground">g-nav</span>
          <span className="text-[10px] text-muted-foreground">blur 18 · saturate 1.45</span>
        </div>
      </GlassSquircle>
      <GlassSquircle variant="header" className="w-72">
        <div className="flex items-center justify-between p-3">
          <span className="text-xs font-semibold text-foreground">g-header</span>
          <span className="text-[10px] text-muted-foreground">tinte plano</span>
        </div>
      </GlassSquircle>
    </>
  ),
};

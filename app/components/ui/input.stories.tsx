import type { Meta, StoryObj } from "@storybook/react-vite";

import { Input } from "./input";

// Input: los dos tamaños — default y el `field` de la casa (el de
// los formularios: h-auto, px-3 py-[0.6rem], text-base) — y sus
// estados: con valor, deshabilitado e inválido.

const meta = {
  title: "UI/Input",
  component: Input,
  decorators: [
    (Story) => (
      <div className="flex w-full max-w-[44rem] flex-col gap-4 p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Tamaño por defecto. */
export const PorDefecto: Story = {
  args: { placeholder: "Escribe aquí…" },
};

/** Tamaño `field` de la casa, el de Ajustes y el formulario de
 *  Resumir. */
export const TamanoField: Story = {
  args: {
    size: "field",
    placeholder: "https://www.youtube.com/watch?v=…",
  },
};

/** Con valor y tipo email, como el campo de NoteGPT. */
export const ConValor: Story = {
  args: {
    size: "field",
    type: "email",
    defaultValue: "miguel@ejemplo.es",
  },
};

/** Tipo password, como las claves de Ajustes. */
export const Password: Story = {
  args: {
    size: "field",
    type: "password",
    defaultValue: "contraseña-de-ejemplo",
  },
};

/** Deshabilitado. */
export const Deshabilitado: Story = {
  args: { size: "field", placeholder: "No editable", disabled: true },
};

/** Inválido (aria-invalid): el anillo destructive de WCAG 3.3.1. */
export const Invalido: Story = {
  args: {
    size: "field",
    defaultValue: "esto-no-es-una-url",
    "aria-invalid": true,
  },
};

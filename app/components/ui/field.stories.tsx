import type { Meta, StoryObj } from "@storybook/react-vite";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
} from "./field";
import { Input } from "./input";

// Field: la familia de formularios de la casa (shadcn B-1) — grupo
// con etiqueta y descripción, el estado inválido vinculado (wcag
// B-5), FieldSet con su Legend, separador y orientación horizontal.

const meta = {
  title: "UI/Field",
  component: Field,
  decorators: [
    (Story) => (
      <div className="w-full max-w-[44rem] p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Grupo básico: etiqueta + input + descripción, como en Ajustes. */
export const GrupoBasico: Story = {
  render: () => (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="story-email">NoteGPT — email</FieldLabel>
        <Input
          id="story-email"
          type="email"
          size="field"
          placeholder="nombre@ejemplo.es"
        />
        <FieldDescription>
          Solo se envía a NoteGPT, nunca a terceros.
        </FieldDescription>
      </Field>
    </FieldGroup>
  ),
};

/** Estado inválido: Field con data-invalid, input con aria-invalid
 *  y FieldError vinculado por aria-describedby (WCAG 3.3.1). */
export const ConError: Story = {
  render: () => (
    <FieldGroup>
      <Field data-invalid>
        <FieldLabel htmlFor="story-url">URL de YouTube</FieldLabel>
        <Input
          id="story-url"
          size="field"
          defaultValue="esto-no-es-una-url"
          aria-invalid
          aria-describedby="story-url-error"
        />
        <FieldError id="story-url-error">
          La URL no parece de YouTube: pega el enlace completo del
          vídeo.
        </FieldError>
      </Field>
    </FieldGroup>
  ),
};

/** FieldSet con Legend y separador entre campos. */
export const FieldSetConLegend: Story = {
  render: () => (
    <FieldSet>
      <FieldLegend>Credenciales</FieldLegend>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="story-user">Usuario</FieldLabel>
          <Input id="story-user" size="field" />
        </Field>
        <FieldSeparator />
        <Field>
          <FieldLabel htmlFor="story-pass">Contraseña</FieldLabel>
          <Input id="story-pass" type="password" size="field" />
        </Field>
      </FieldGroup>
    </FieldSet>
  ),
};

/** Orientación horizontal: etiqueta y campo en fila, con el
 *  contenido (título + descripción) que usa la variante. */
export const Horizontal: Story = {
  render: () => (
    <FieldGroup>
      <Field orientation="horizontal">
        <FieldLabel>Idioma del resumen</FieldLabel>
        <FieldContent>
          <FieldTitle>Español</FieldTitle>
          <FieldDescription>
            El idioma del resumen y de la interfaz.
          </FieldDescription>
        </FieldContent>
      </Field>
    </FieldGroup>
  ),
};

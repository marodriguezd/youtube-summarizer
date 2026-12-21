import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "./button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card";

// Card: la composición completa del catálogo (Header con Title,
// Description y Action, Content y Footer) y las formas que la app
// usa de verdad (formulario de Resumir y tarjeta de resultado).

const meta = {
  title: "UI/Card",
  component: Card,
  decorators: [
    (Story) => (
      <div className="w-full max-w-[44rem] p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Composición completa: las siete piezas. */
export const Completa: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Credenciales</CardTitle>
        <CardDescription>
          Se guardan solo en este dispositivo.
        </CardDescription>
        <CardAction>
          <span className="text-sm text-muted-foreground">
            19 dic 2026, 18:24
          </span>
        </CardAction>
      </CardHeader>
      <CardContent>
        <p className="m-0">
          El contenido principal de la tarjeta, con el espaciado
          --card-spacing de la casa.
        </p>
      </CardContent>
      <CardFooter>
        <Button size="action">Guardar ajustes</Button>
      </CardFooter>
    </Card>
  ),
};

/** Solo contenido: la forma del formulario de Resumir. */
export const SoloContenido: Story = {
  render: () => (
    <Card>
      <CardContent>
        <p className="m-0">
          Una tarjeta sin cabecera ni pie: solo el cuerpo.
        </p>
      </CardContent>
    </Card>
  ),
};

/** Título de grupo como encabezado real (CardTitle asChild → h2),
 *  la forma de los grupos de Ajustes tras la pieza wcag B-2. */
export const TituloComoEncabezado: Story = {
  render: () => (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle
          asChild
          className="text-xs font-semibold tracking-widest text-primary uppercase"
        >
          <h2>Preferencias</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="m-0">El título es un h2 de verdad (WCAG 1.3.1).</p>
      </CardContent>
    </Card>
  ),
};

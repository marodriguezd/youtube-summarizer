import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { ChevronDown } from "lucide-react";

import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./dropdown-menu";

// DropdownMenu: el menú del catálogo (el cristal de la barra) —
// cerrado y abierto con su anatomía completa: etiqueta, grupo,
// items, checkbox, radio, separador, atajo y submenú. En la app lo
// usa el selector de idioma (ver Componentes/Menú de idioma).

const meta = {
  title: "UI/DropdownMenu",
  component: DropdownMenu,
  decorators: [
    (Story) => (
      <div className="min-h-[22rem] p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DropdownMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

function DemoMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          Opciones
          <ChevronDown data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Resumen</DropdownMenuLabel>
        <DropdownMenuGroup>
          <DropdownMenuItem>
            Copiar para Discord
            <DropdownMenuShortcut>⌘C</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem>Copiar para WhatsApp</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked>
          Guardar en el historial
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem>
          Avisar al terminar
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value="es">
          <DropdownMenuRadioItem value="es">Spanish</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="en">English</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="de">German</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Compartir…</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem>Como texto</DropdownMenuItem>
            <DropdownMenuItem>Como fichero</DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Cerrado: solo el disparador. */
export const Cerrado: Story = {
  render: () => <DemoMenu />,
};

/** Abierto: se pulsa el disparador, como en la app. */
export const Abierto: Story = {
  render: () => <DemoMenu />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: /Opciones/ }),
    );
    await canvas.findByRole("menu", {}, { timeout: 5000 });
  },
};

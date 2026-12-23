import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";

import { Button } from "./button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";

// AlertDialog: la confirmación del sistema (primitivo nº 11) —
// cerrado (solo el disparador) y abierto con la anatomía completa:
// título, descripción y las dos acciones (cancelar en outline y la
// destructiva con la variante del propio Button). En la app lo usa
// «Vaciar historial» de la vista Historial, con estos mismos textos.

const meta = {
  title: "UI/AlertDialog",
  component: AlertDialog,
  decorators: [
    (Story) => (
      <div className="min-h-[22rem] p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AlertDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

function DemoDialog() {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="action">
          Vaciar historial
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Vaciar historial</AlertDialogTitle>
          <AlertDialogDescription>
            ¿Borrar todo el historial de resúmenes?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="action">Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" size="action">
            Vaciar historial
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Cerrado: solo el disparador. */
export const Cerrado: Story = {
  render: () => <DemoDialog />,
};

/** Abierto: se pulsa el disparador, como en la app. */
export const Abierto: Story = {
  render: () => <DemoDialog />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: /Vaciar historial/ }),
    );
    await canvas.findByRole("alertdialog", {}, { timeout: 5000 });
  },
};

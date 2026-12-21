import type { Preview } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { INITIAL_VIEWPORTS } from "storybook/viewport";

import "../ui/tailwind.css";

// Esquema de color: la app NO tiene conmutador de tema — ni en
// producción ni aquí. ui/tailwind.css define la variante `dark`
// sobre `@media (prefers-color-scheme: dark)` y los tokens oscuros
// viven bajo esa misma media, así que las stories se ven en el
// esquema que tenga el navegador de quien las abre, exactamente
// como la app. No hay decorador que lo fuerce: ningún mecanismo
// dentro de la página (ni `color-scheme`, ni la meta homónima)
// puede voltear prefers-color-scheme en Chrome — solo la
// preferencia del sistema/navegador, que es justo la fuente real.
// Duplicar los tokens oscuros bajo una clase para simularlo sería
// un sucedáneo condenado a derivar: se descarta a propósito. Las
// capturas de evidencia de la pieza se tomaron con la emulación de
// navegador (CDP Emulation.setEmulatedMedia), que actúa en ese
// mismo nivel del sistema.
const preview: Preview = {
  decorators: [
    (Story) => (
      <div className="min-h-screen bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    // Los viewports de serie son dispositivos; la app tiene dos
    // formatos propios (móvil con barra flotante, escritorio con
    // rail desde el breakpoint md de Tailwind, 768px), así que se
    // añade el de escritorio que las escenas del marco fijan con
    // globals.viewport. Sin viewport fijado, la story se abre al
    // ancho del lienzo, como hasta ahora.
    viewport: {
      options: {
        ...INITIAL_VIEWPORTS,
        escritorio: {
          name: "Escritorio",
          type: "desktop",
          styles: { width: "1280px", height: "800px" },
        },
        // El mismo formato escritorio en ventana estrecha
        // (800px): la columna centrada se desliza bajo el
        // cristal del rail y el texto de las tarjetas pasa tras
        // el vidrio al hacer scroll — la escena que verifica el
        // esmerilado (efecto Mountain completo).
        escritorioEstrecho: {
          name: "Escritorio estrecho",
          type: "desktop",
          styles: { width: "800px", height: "800px" },
        },
        // El formato escritorio en ventana baja (800×600): al
        // rodar la vista Resumir corrida hasta el final, su fila
        // de acciones — el botón primario verde incluido —
        // cruza la zona del rail, que en la ventana alta queda
        // fuera del recorrido posible. Es la escena de contraste
        // del cristal del rail (MarcoEscritorioResumir).
        escritorioBajo: {
          name: "Escritorio bajo",
          type: "desktop",
          styles: { width: "800px", height: "600px" },
        },
      },
    },
    a11y: {
      // El panel de accesibilidad corre en la UI de desarrollo; la
      // puerta automática de la app sigue siendo su suite axe.
      test: "todo",
    },
  },
};

export default preview;

/** Columna <main> de index.html, para las stories de pantalla. */
export function AppMain({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[44rem] flex-col gap-3 px-4 pt-4 pb-28">
      {children}
    </main>
  );
}

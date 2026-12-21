import type { FleetNavItem } from "./FleetNavBar";

// FleetNavRail — la botonera de escritorio de ESTA app: la misma
// navegación que la barra flotante (el módulo canónico FleetNavBar,
// que no se edita), transpuesta a un rail lateral izquierdo visible
// solo desde el breakpoint md. Es composición propia de la app, no
// parte del módulo: en Zen la navegación de escritorio también vive
// en el lado de la app, y el módulo se limita a ofrecer `hideFromMd`
// para que la barra ceda el sitio desde md.
//
// Mismo lenguaje visual que la barra, girado 90°: una losa de
// cristal flotante despegada de los bordes (aquí, de arriba, abajo
// y la izquierda), radio moderado (1.5rem, nunca óvalo), la misma
// superficie y borde por las variables --fleetnav-* que el piloto
// inyecta, y cada destino como bloque squircle (radio 1rem) que
// llena su segmento — en el rail, el ancho de la columna — con el
// icono sobre la etiqueta, igual que en la barra.
//
// Accesibilidad: barra y rail son LA MISMA navegación con dos
// presentaciones; por eso comparten el nombre accesible (el
// ariaLabel que llega del catálogo i18n). Nunca coexisten en el
// árbol de accesibilidad: la barra se retira con `md:hidden` y el
// rail con `hidden md:flex`, y `display:none` excluye al oculto del
// árbol en cada ancho — en cada viewport hay exactamente un
// landmark de navegación expuesto, con un solo nombre coherente.
//
// Foco: el anillo usa --ring, el token de foco de la casa (el que
// usan botones e inputs), no el color de selección — la decisión de
// Miguel para el foco de la navegación (wcag B-4) se aplica aquí
// desde el nacimiento; la barra canónica adoptará el mismo anillo
// cuando el módulo se actualice en su casa (Zen).

export interface FleetNavRailProps {
  items: FleetNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
}

export function FleetNavRail({
  items,
  activeId,
  onSelect,
  ariaLabel = "Main navigation",
}: FleetNavRailProps) {
  return (
    <nav
      className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-[calc(0.75rem+env(safe-area-inset-left,0px))] z-[1000] hidden w-[5.75rem] flex-col items-stretch gap-1 rounded-[1.5rem] border p-1 shadow-[0_12px_36px_rgba(0,0,0,0.5)] backdrop-blur-xl md:flex"
      style={{
        backgroundColor: "var(--fleetnav-surface, rgb(36 40 43 / 0.8))",
        borderColor: "var(--fleetnav-border, #33343D)",
      }}
      aria-label={ariaLabel}
    >
      {items.map(({ id, icon: Icon, label }) => {
        const active = activeId === id;
        return (
          <button
            key={id}
            type="button"
            className="flex min-h-12 w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-[0.15rem] rounded-[1rem] px-1 py-[0.4rem] transition-all duration-200 outline-none focus-visible:outline-2 focus-visible:[outline-color:var(--ring)] active:scale-92 motion-reduce:transition-none"
            style={
              active
                ? {
                    backgroundColor:
                      "var(--fleetnav-selected-bg, #295017)",
                    color: "var(--fleetnav-selected-fg, #C0F0A5)",
                  }
                : { color: "var(--fleetnav-fg, #C4C5D6)" }
            }
            onClick={() => onSelect(id)}
            aria-label={label}
            aria-current={active ? "page" : undefined}
          >
            <Icon
              size={22}
              className="h-[clamp(18px,4.5vmin,22px)] w-[clamp(18px,4.5vmin,22px)] shrink-0"
            />
            <span className="max-w-[95%] overflow-hidden text-[0.72rem] font-medium text-ellipsis whitespace-nowrap">
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

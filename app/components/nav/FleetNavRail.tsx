import type { FleetNavItem } from "./FleetNavBar";

// FleetNavRail — la botonera de escritorio de ESTA app: la misma
// navegación que la barra flotante (el módulo canónico FleetNavBar,
// que no se edita), transpuesta a un rail lateral izquierdo visible
// solo desde el breakpoint md. Es composición propia de la app, no
// parte del módulo: en Zen la navegación de escritorio también vive
// en el lado de la app, y el módulo se limita a ofrecer `hideFromMd`
// para que la barra ceda el sitio desde md.
//
// La barra transpuesta tal cual, no una barra lateral: una losa de
// cristal flotante y COMPACTA — solo tan alta como sus destinos
// piden — despegada del borde izquierdo (0,75rem, como la barra de
// sus bordes) y centrada en vertical, como la barra lo está en
// horizontal (mx-auto). Radio moderado (1.5rem, nunca óvalo) y cada
// destino como bloque squircle (radio 1rem) que llena su segmento —
// en el rail, el ancho de la columna — con el icono sobre la
// etiqueta, igual que en la barra.
//
// El cristal es la receta MEDIDA de Project Mountain, no una
// imitación: la primera versión (--bar al 55 %, blur 24 y
// saturate 1.4, heredados de la cabecera) se leía prácticamente
// sólida sobre los tonos planos de Ajustes — veredicto de Miguel
// (21 dic 2026): «no se ve la transparencia». La receta real,
// muestreada de su render y de su código
// (skills/mountain-frosted-glass/references/glass-parameters.md
// y lib/core/theme/frosted_glass_theme.dart de Mountain):
// tinte = la superficie mezclada con el primario (0,08 en
// oscuro, 0,04 en claro) a opacidad 0,60 oscuro / 0,76 claro,
// borde hairline ESPECULAR en degradado (oscuro: blanco
// 0,22 → contorno 0,08; claro: 0,85 → 0,34) y ruido sobre el
// tinte (0,03 oscuro / 0,014 claro). Traducción a CSS: los
// tokens por esquema viven en ui/tailwind.css
// (--fleetnav-rail-surface, --glass-border-*, --glass-noise-image)
// y aquí se componen en capas de fondo — ruido y tinte en
// padding-box, el degradado especular en border-box tras un
// borde transparente. Sin saturación: la receta de Mountain
// no la lleva (el 1.4 de la cabecera y los menús era la
// desviación, y sale).
//
// Una desviación declarada, dentro del propio lenguaje de
// Mountain: el blur es su sigma 32 (blurSigmaHigh, el de las
// superficies de «alta separación»), no el 20 de su rail. Con
// sigma 20 las manchas de los glifos que pasan tras la losa —
// en esta app la columna solo se solapa ~40px con el rail —
// no llegaban a levantar el interior de la losa y el cristal
// seguía sin leerse (medido sobre la escena de contraste,
// MarcoEscritorioResumir); con 32 el esmerilado se lee y el
// texto sigue siendo ilegible. Este rail es justo el caso de
// alta separación de Mountain: contenido en scroll continuo
// bajo la superficie.
//
// El rail flota SOBRE el contenido — la columna no reserva su
// franja en ningún ancho (la geometría vive en index.html) y
// su borde izquierdo se desliza bajo la losa al hacer scroll:
// lo que pasa detrás se vislumbra como manchas de color sin
// diferenciarse, el efecto Mountain completo que Miguel
// decidió el 21 dic 2026, con su precio aceptado y declarado
// (texto tras el vidrio mientras se mueve, nunca legible a
// través de la losa).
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
      className="fixed top-1/2 left-[calc(0.75rem+env(safe-area-inset-left,0px))] z-[1000] hidden w-[5.75rem] -translate-y-1/2 flex-col items-stretch gap-1 rounded-[1.5rem] p-1 shadow-[0_12px_36px_rgba(0,0,0,0.5)] backdrop-blur-[32px] md:flex"
      style={{
        // Las capas del cristal de Mountain, en orden: el ruido
        // sobre el tinte (padding-box), el tinte (padding-box) y
        // el degradado especular del borde (border-box, tras el
        // borde transparente de 1px). Los valores por esquema
        // viven en ui/tailwind.css; los literales de reserva son
        // la receta oscura medida (tinte #252A2B al 0,60, borde
        // blanco 0,22 → #BABAC2 0,08).
        background:
          "var(--glass-noise-image) padding-box, linear-gradient(var(--fleetnav-rail-surface, rgb(37 42 43 / 0.6)), var(--fleetnav-rail-surface, rgb(37 42 43 / 0.6))) padding-box, linear-gradient(to bottom right, var(--glass-border-start, rgb(255 255 255 / 0.22)), var(--glass-border-end, rgb(186 186 194 / 0.08))) border-box",
        border: "1px solid transparent",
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

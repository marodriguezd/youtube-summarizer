import { useEffect, useRef, useState } from "react";

import { BrandMark } from "@/components/brand-mark";
import { GlassSquircle, Squircle } from "@/components/ui/squircle";
import { PILL_FILL, PILL_HAIRLINE } from "@/components/ui/lame";
import { springTo } from "@/ui/spring";
import type { FleetNavItem } from "./FleetNavBar";

// FleetNavRail — la presentación de escritorio de la navegación,
// rehecha con el rediseño Wonder (ficha del 2 ene 2027, aprobada por
// Miguel): la columna de cristal de Zen, no la losa compacta de
// diciembre. Rail de 92 px a altura completa (despegado 0,75rem de
// los bordes) con el asiento de cristal g-nav del motor Lamé
// (GlassSquircle: degradado de la familia, blur 18 + saturate 1.45,
// silueta r22·n3.8 y borde luminoso), la marca arriba y los destinos
// de 60×54 debajo.
//
// La pastilla viajera es un squircle Lamé del motor (r16·n3.7,
// ronda 3: la geometría la dibuja el SVG, no un border-radius), una
// capa separada que se desplaza con el muelle de la casa
// (ui/spring) hasta el destino activo; en reposo el destino no
// pinta nada (la silueta existe sin relleno, como en Zen) y al pasar
// el ratón gana un relleno tenue dentro de la misma silueta. Los
// botones no llevan fondo propio: el color del activo es el de la
// pastilla (--accent-foreground sobre su degradado).
//
// Es composición de esta app (el módulo canónico FleetNavBar no se
// edita): barra y rail son la misma navegación con dos
// presentaciones y el mismo nombre accesible; `md:hidden` en la
// barra y `hidden md:block` aquí hacen que solo una esté expuesta
// en el árbol de accesibilidad en cada ancho. El foco usa --ring,
// el token de la casa (decisión wcag B-4 de Miguel).

export interface FleetNavRailProps {
  items: FleetNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
}

const ITEM_H = 54;
const GAP = 10;

export function FleetNavRail({
  items,
  activeId,
  onSelect,
  ariaLabel = "Main navigation",
}: FleetNavRailProps) {
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeId),
  );
  const targetY = activeIndex * (ITEM_H + GAP);
  const [pillY, setPillY] = useState(targetY);
  const pillYRef = useRef(targetY);
  useEffect(() => {
    const handle = springTo(pillYRef.current, targetY, (value) => {
      pillYRef.current = value;
      setPillY(value);
    });
    return () => handle.cancel();
  }, [targetY]);
  const [hoverId, setHoverId] = useState<string | null>(null);

  return (
    <nav
      className="fixed top-3 bottom-3 left-3 z-[1000] hidden w-[92px] md:block"
      aria-label={ariaLabel}
    >
      <GlassSquircle variant="nav" className="h-full">
        <div className="flex h-full flex-col items-center gap-[10px] px-[10px] py-[14px]">
          <BrandMark size={42} />
          <div className="relative flex flex-col gap-[10px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 h-[54px] w-[60px]"
              style={{ transform: `translateY(${pillY}px)` }}
            >
              <Squircle
                radius={16}
                exponent={3.7}
                fill={PILL_FILL}
                stroke={PILL_HAIRLINE}
                shadow="card"
                className="h-full w-full"
              />
            </div>
            {items.map(({ id, icon: Icon, label }) => {
              const active = id === activeId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelect(id)}
                  onMouseEnter={() => setHoverId(id)}
                  onMouseLeave={() => setHoverId(null)}
                  onFocus={() => setHoverId(id)}
                  onBlur={() => setHoverId(null)}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  className="relative flex h-[54px] w-[60px] cursor-pointer flex-col items-center justify-center gap-[4px] text-[9.5px] font-semibold outline-none focus-visible:outline-2 focus-visible:[outline-color:var(--ring)]"
                  style={{
                    color: active
                      ? "var(--accent-foreground)"
                      : "var(--muted-foreground)",
                  }}
                >
                  {hoverId === id && !active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0"
                    >
                      <Squircle
                        radius={16}
                        exponent={3.7}
                        fill="var(--nav-hover-fill)"
                        className="h-full w-full"
                      />
                    </span>
                  )}
                  <Icon
                    size={19}
                    className="relative z-[1] h-[19px] w-[19px] shrink-0"
                  />
                  <span className="relative z-[1] max-w-[95%] overflow-hidden text-ellipsis whitespace-nowrap">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex-1" />
        </div>
      </GlassSquircle>
    </nav>
  );
}

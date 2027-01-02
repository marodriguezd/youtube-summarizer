// Squircle Lamé y GlassSquircle — los dos cuerpos del motor de Zen
// portados a React (ficha del rediseño, 2 ene 2027).
//
// Squircle: un elemento cuya silueta dibuja un SVG absoluto con el
// camino de lamePath (relleno sólido, «none» o degradado vertical
// `grad:#HEX[:op]|#HEX[:op]`; trazo hairline en degradado de tres
// paradas 0/55/100 % o en color único; sombra «card»/«card-l» como
// feDropShadow del propio SVG). El tamaño se mide con ResizeObserver
// y la silueta se redibuja al cambiar — el mismo contrato que el
// motor de la preview (.sq + data-sq). Especificaciones de la casa
// por componente: tarjetas r18·n3.8, botones r13·n3.7, chips
// r10–11·n3.6, campos r14·n3.7, destinos de navegación r16·n3.7
// (rail) y r14·n3.7 (cápsula).
//
// GlassSquircle: los tres asientos de cristal (nav, cabecera,
// modal). La superficie lleva el tinte de --glass-<variante>, blur
// 18 + saturate 1.45 y se RECORTA con el camino Lamé (clip-path);
// encima, un SVG dibuja el borde luminoso en degradado con los
// colores del esquema (--glass-rim-*). Presupuesto de la ficha:
// máximo 2 desenfoques en vivo por pantalla; la regla de cesión
// (la cabecera se vuelve monolito con la hoja abierta) la aplica
// quien compone, no este primitivo.

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { lamePath, parseStopColor } from "./lame";

function useMeasured<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.offsetWidth, h: el.offsetHeight });
    });
    ro.observe(el);
    setSize({ w: el.offsetWidth, h: el.offsetHeight });
    return () => ro.disconnect();
  }, []);
  return { ref, size };
}

export type SquircleShadow = "none" | "card" | "card-l";

export interface SquircleProps extends HTMLAttributes<HTMLElement> {
  radius: number;
  exponent: number;
  /** Color, "none" o "grad:#HEX[:op]|#HEX[:op]" (degradado vertical). */
  fill?: string;
  /** "none", un color, o [superior, medio, inferior] para el degradado. */
  stroke?: string | readonly [string, string, string];
  strokeWidth?: number;
  shadow?: SquircleShadow;
  as?: "div" | "span" | "button";
  type?: "button" | "submit";
  disabled?: boolean;
  children?: ReactNode;
}

export function Squircle({
  radius,
  exponent,
  fill = "none",
  stroke = "none",
  strokeWidth = 1.05,
  shadow = "none",
  as = "div",
  className,
  style,
  children,
  ...rest
}: SquircleProps) {
  const { ref, size } = useMeasured<HTMLElement>();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { w, h } = size;
  const Tag = as as ElementType;

  // La raíz no pinta fondo (lo pinta el SVG del motor), así que
  // darle el radio y la corner-shape de su propia silueta solo
  // moldea el contorno de foco: sin esto, el outline de los
  // botones del motor se dibuja rectangular sobre la Lamé. El
  // parámetro CSS es la mitad del exponente (la curva CSS usa
  // exponente 2k; ver la nota en ui/tailwind.css): n3.7 → 1.85.
  // cornerShape no está en el CSSProperties de React: entra por
  // cast. En motores sin corner-shape queda el radio como
  // reserva. El style del consumidor se aplica después y manda.
  const rootStyle = {
    borderRadius: radius,
    cornerShape: `superellipse(${exponent / 2})`,
    ...style,
  } as CSSProperties;

  let fillRef = fill;
  let fillGradient: Array<{ offset: string; color: string; opacity: string }> | null =
    null;
  if (fill.startsWith("grad:")) {
    const parts = fill.slice(5).split("|");
    fillGradient = parts.map((raw, idx) => {
      const [col, op] = raw.split(":");
      return {
        offset:
          (parts.length > 1 ? (idx / (parts.length - 1)) * 100 : 0) + "%",
        color: col ?? "",
        opacity: op || "1",
      };
    });
    fillRef = `url(#fg-${uid})`;
  }

  const strokeStops: Array<{ offset: string; color: string; opacity: string }> | null =
    Array.isArray(stroke)
      ? (stroke as readonly string[]).map((raw, idx) => {
          const p = parseStopColor(raw);
          return {
            offset: idx === 0 ? "0%" : idx === 1 ? "55%" : "100%",
            color: p.color,
            opacity: p.opacity,
          };
        })
      : null;
  const singleStroke =
    typeof stroke === "string" && stroke !== "none"
      ? parseStopColor(stroke)
      : null;

  return (
    <Tag
      ref={ref as Ref<HTMLElement>}
      className={`relative isolate [&>*:not(svg)]:relative [&>*:not(svg)]:z-[1] ${className ?? ""}`}
      // El SVG del motor va en la capa -1 (ver su className): dentro
      // del contexto de apilamiento que crea `isolate`, pinta sobre
      // el fondo del propio elemento pero DEBAJO de todo el
      // contenido en flujo. La primera versión lo dejaba en z-0
      // (capa de posicionados) y tapaba a los hijos que la regla de
      // arriba no puede levantar: los <svg> (excluidos del selector
      // para no levantar al propio motor) y los nodos de texto
      // sueltos — la marca sin glifo, la pastilla de banda sin texto
      // y las etiquetas de los botones CTA salían invisibles en las
      // capturas reales del cierre visual (2 ene 2027), aunque el
      // DOM era correcto. Los tests de render no pintan píxeles y
      // no lo cazaron; las capturas sí.
      style={rootStyle}
      {...rest}
    >
      {w >= 2 && h >= 2 && (
        <svg
          className="pointer-events-none absolute inset-0 z-[-1] h-full w-full"
          viewBox={`0 0 ${w} ${h}`}
          width={w}
          height={h}
          aria-hidden="true"
        >
          <defs>
            {shadow !== "none" && (
              <filter
                id={`sf-${uid}`}
                x="-25%"
                y="-25%"
                width="150%"
                height="165%"
              >
                {shadow === "card-l" ? (
                  <feDropShadow
                    dx="0"
                    dy="2"
                    stdDeviation="2.5"
                    floodColor="#102018"
                    floodOpacity="0.06"
                  />
                ) : (
                  <feDropShadow
                    dx="0"
                    dy="8"
                    stdDeviation="7"
                    floodColor="#090C12"
                    floodOpacity="0.38"
                  />
                )}
              </filter>
            )}
            {fillGradient && (
              <linearGradient
                id={`fg-${uid}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                {fillGradient.map((s, i) => (
                  <stop
                    key={i}
                    offset={s.offset}
                    style={{ stopColor: s.color, stopOpacity: s.opacity }}
                  />
                ))}
              </linearGradient>
            )}
            {strokeStops && (
              <linearGradient
                id={`sg-${uid}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                {strokeStops.map((s, i) => (
                  <stop
                    key={i}
                    offset={s.offset}
                    style={{ stopColor: s.color, stopOpacity: s.opacity }}
                  />
                ))}
              </linearGradient>
            )}
          </defs>
          <path
            d={lamePath(w, h, radius, exponent, 0)}
            fill={fillRef}
            filter={shadow !== "none" ? `url(#sf-${uid})` : undefined}
          />
          {(strokeStops || singleStroke) && (
            <path
              d={lamePath(w, h, radius, exponent, strokeWidth / 2)}
              fill="none"
              stroke={strokeStops ? `url(#sg-${uid})` : undefined}
              style={
                singleStroke
                  ? { stroke: singleStroke.color, strokeOpacity: singleStroke.opacity }
                  : undefined
              }
              strokeWidth={strokeWidth}
            />
          )}
        </svg>
      )}
      {children}
    </Tag>
  );
}

export type GlassVariant = "nav" | "header" | "modal";

const GLASS_SPECS: Record<GlassVariant, { radius: number; exponent: number }> = {
  nav: { radius: 22, exponent: 3.8 },
  header: { radius: 18, exponent: 3.8 },
  modal: { radius: 24, exponent: 3.8 },
};

/* La sombra del asiento vive en un token por esquema (--glass-shadow
   en tailwind.css): la del oscuro y la del claro difieren. */
const GLASS_SHADOWS: Record<GlassVariant, CSSProperties> = {
  nav: { filter: "var(--glass-shadow)" },
  header: {},
  modal: { filter: "var(--glass-shadow)" },
};

export interface GlassSquircleProps extends HTMLAttributes<HTMLDivElement> {
  variant: GlassVariant;
  children?: ReactNode;
}

export function GlassSquircle({
  variant,
  className,
  style,
  children,
  ...rest
}: GlassSquircleProps) {
  const { ref, size } = useMeasured<HTMLDivElement>();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { radius, exponent } = GLASS_SPECS[variant];
  const { w, h } = size;
  const clip =
    w >= 2 && h >= 2
      ? `path('${lamePath(w, h, radius, exponent, 0)}')`
      : undefined;
  return (
    <div
      className={`relative isolate ${className ?? ""}`}
      style={{ ...GLASS_SHADOWS[variant], ...style }}
      {...rest}
    >
      <div
        ref={ref}
        className={`glass-bg-${variant} relative h-full overflow-hidden`}
        style={{
          backdropFilter: "blur(18px) saturate(1.45)",
          WebkitBackdropFilter: "blur(18px) saturate(1.45)",
          borderRadius: 20,
          clipPath: clip,
          WebkitClipPath: clip,
        }}
      >
        {children}
      </div>
      {w >= 2 && h >= 2 && (
        <svg
          className="pointer-events-none absolute inset-0 z-[4] h-full w-full"
          viewBox={`0 0 ${w} ${h}`}
          width={w}
          height={h}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`gr-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "var(--glass-rim-top)" }} />
              <stop offset="55%" style={{ stopColor: "var(--glass-rim-mid)" }} />
              <stop
                offset="100%"
                style={{ stopColor: "var(--glass-rim-bottom)" }}
              />
            </linearGradient>
          </defs>
          <path
            d={lamePath(w, h, radius, exponent, 0.6)}
            fill="none"
            stroke={`url(#gr-${uid})`}
            strokeWidth="1.15"
          />
        </svg>
      )}
    </div>
  );
}

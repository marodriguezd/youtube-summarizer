import { Squircle } from "@/components/ui/squircle";
import { HAIRLINE_CTA } from "@/components/ui/lame";

// La marca de la app (ficha del rediseño): pastilla Lamé en el tono
// CTA con el play y los tres puntos del resumen en degradé menta —
// la misma en el rail (42 px), la cabecera (32 px) y donde aparezca.
// El play toma --cta-foreground (el «sobre CTA» de cada esquema) y
// los puntos son la menta constante de la preview (#85D7AE).

export function BrandMark({ size = 32 }: { size?: number }) {
  const glyph = Math.round(size * 0.55);
  return (
    <Squircle
      radius={12}
      exponent={3.7}
      fill="var(--cta)"
      stroke={HAIRLINE_CTA}
      className="grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        width={glyph}
        height={glyph}
        aria-hidden="true"
        className="block"
      >
        <path d="M8 7.4v9.2L15.6 12z" fill="var(--cta-foreground)" />
        <rect x="18" y="7.2" width="2.6" height="2.6" rx="1.3" fill="#85D7AE" />
        <rect
          x="18"
          y="10.7"
          width="2.6"
          height="2.6"
          rx="1.3"
          fill="#85D7AE"
          opacity="0.6"
        />
        <rect
          x="18"
          y="14.2"
          width="2.6"
          height="2.6"
          rx="1.3"
          fill="#85D7AE"
          opacity="0.32"
        />
      </svg>
    </Squircle>
  );
}

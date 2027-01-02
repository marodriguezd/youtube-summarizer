import type { ReactNode, Ref } from "react";

import { HAIRLINE } from "@/components/ui/lame";
import { Squircle } from "@/components/ui/squircle";

// El bloque del texto del resumen: un pozo Lamé del motor (r16·n3.8
// sobre --well, el cambio nº 7 de la ficha: los bloques de lectura
// se rehunden en el well de Zen) con el <pre> transparente dentro —
// sin borde ni radio propios, que la silueta la dibuja el motor — y
// la receta tipográfica de la casa (la fuente mono de 13px declarada
// aquí desde la retirada del global `pre` de la base en la pieza de
// globales). Vive en un solo sitio porque lo consumen tres: el
// resultado de Resumir, su tarjeta de «último» y el detalle del
// Historial — antes cada vista copiaba la cadena de clases a mano.
// La altura máxima es la única variación entre usos y entra por
// className sobre el pozo (max-h-[50vh] en resultado y detalle;
// max-h-40 en «último»); el <pre> la hereda y es quien desplaza. El
// ref sostiene el respaldo de copiado por selección manual de las
// vistas cuando el portapapeles no está disponible.
export function SummaryText({
  ref,
  className,
  children,
}: {
  ref?: Ref<HTMLPreElement>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Squircle
      radius={16}
      exponent={3.8}
      fill="var(--well)"
      stroke={HAIRLINE}
      className={className}
    >
      <pre
        ref={ref}
        className="m-0 max-h-[inherit] overflow-auto bg-transparent p-3 text-[13px] whitespace-pre-wrap break-words [font-family:monospace]"
      >
        {children}
      </pre>
    </Squircle>
  );
}

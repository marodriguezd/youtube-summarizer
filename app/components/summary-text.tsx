import type { ReactNode, Ref } from "react";
import { cn } from "cn";

// El bloque del texto del resumen: un <pre> con la receta de la casa
// (superficie de fondo, borde suave, radio xl, monoespaciada por la
// base de ui/tailwind.css). Vive en un solo sitio porque lo consumen
// tres: el resultado de Resumir, su tarjeta de «último» y el detalle
// del Historial — antes cada vista copiaba la cadena de clases a mano.
// La altura máxima es la única variación entre usos y entra por
// className (max-h-[50vh] en resultado y detalle; max-h-40 en
// «último»). El ref sostiene el respaldo de copiado por selección
// manual de las vistas cuando el portapapeles no está disponible.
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
    <pre
      ref={ref}
      className={cn(
        "m-0 overflow-auto rounded-xl border border-border/50 bg-background p-3 whitespace-pre-wrap break-words",
        className,
      )}
    >
      {children}
    </pre>
  );
}

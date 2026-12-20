import { ExpressiveLoader } from "@/components/expressive-loader";

// Línea de estado de la app (WCAG 4.1.3): la ÚNICA región
// role="status" vive a este nivel, fuera de las vistas conmutables,
// para que todo feedback — el flujo de Resumir, el copiado del
// Historial y el guardado de Ajustes — se vea y se anuncie esté la
// vista que esté activa. Existe vacía desde el render inicial
// (técnica ARIA22): ui/pilot.tsx la monta antes que ninguna vista
// escriba en ella. El loader acompaña al texto mientras un resumen
// trabaja, como cuando la línea vivía dentro de la vista Resumir.
export function StatusLine({
  text,
  working,
}: {
  text: string;
  working: boolean;
}) {
  return (
    <div className="flex min-h-[1.2em] items-center gap-2">
      {working && <ExpressiveLoader />}
      <p role="status" aria-live="polite" className="m-0">
        {text}
      </p>
    </div>
  );
}

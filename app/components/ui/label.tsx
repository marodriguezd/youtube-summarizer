import * as React from "react"
import { cn } from "cn"
import { Label as LabelPrimitive } from "radix-ui"

function Label({
  className,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        // mt-2 es la métrica de la casa (0,5rem sobre la etiqueta):
        // vivía como global `label` en @layer base hasta la auditoría
        // de finura §4.4 (23 dic 2026) y pasa a poseerla el primitivo,
        // que es quien renderiza todo <label> de la app.
        "mt-2 flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Label }

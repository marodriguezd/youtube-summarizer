import * as React from "react"
import { cn } from "cn"

function Input({
  className,
  type,
  size = "default",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & {
  size?: "default" | "field";
}) {
  return (
    <input
      type={type}
      data-slot="input"
      data-size={size}
      className={cn(
        // Squircle de la casa, en la misma escala que Button: el input
        // estándar (h-8) comparte el radio del botón default y el de
        // campo (~2,7rem) el del botón action.
        // mt-1 es la métrica de la casa (0,25rem sobre el campo):
        // vivía como global `input` en @layer base hasta la auditoría
        // de finura §4.4 (23 dic 2026) y pasa a poseerla el primitivo,
        // que es quien renderiza todo <input> de la app.
        "mt-1 h-8 w-full min-w-0 rounded-[0.625rem] border border-input bg-card px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm",
        size === "field" && "h-auto rounded-[0.875rem] px-3 py-[0.6rem] text-base",
        className
      )}
      {...props}
    />
  )
}

export { Input }

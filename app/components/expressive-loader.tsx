// Loader expresivo de la casa (D5): el mismo cuadrado redondeado de
// la interfaz vanilla, que muta su radio y gira mientras un resumen
// trabaja. La animación vive en ui/tailwind.css (--animate-loader-
// morph); la geometría SVG (rx) se degrada a rotación donde el
// WebView no anima propiedades geométricas, como antes.

export function ExpressiveLoader() {
  return (
    <svg
      className="shrink-0"
      viewBox="0 0 40 40"
      width="22"
      height="22"
      aria-hidden="true"
    >
      <rect
        className="animate-loader-morph fill-primary motion-reduce:animate-none"
        style={{ transformBox: "fill-box", transformOrigin: "center" }}
        x="6"
        y="6"
        width="28"
        height="28"
        rx="14"
      />
    </svg>
  );
}

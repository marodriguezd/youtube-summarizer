import { defineConfig } from "vite";

// One Vite build feeds all three shells: the plain web build, Tauri's
// frontendDist and Capacitor's webDir both point at dist/.
export default defineConfig({
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});

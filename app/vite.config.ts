/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// One Vite build feeds all three shells: the plain web build, Tauri's
// frontendDist and Capacitor's webDir both point at dist/.
//
// The GitHub Pages deployment lives under /youtube-summarizer/, so its
// build sets VITE_BASE=/youtube-summarizer/; the shells keep the default
// "/" (their webviews serve the app from the root).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  base: process.env.VITE_BASE ?? "/",
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  // The suite's behaviour is pinned explicitly instead of relying on
  // Vitest's implicit defaults: node environment, no global APIs (every
  // test file imports from "vitest"), and the default include pattern,
  // which collects exactly the files under tests/.
  test: {
    environment: "node",
    globals: false,
    include: ["**/*.{test,spec}.?(c|m)[jt]s?(x)"],
  },
});

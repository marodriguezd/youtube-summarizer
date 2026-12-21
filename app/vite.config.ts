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
    // Coverage (skill vitest, features-coverage.md): v8 provider over the
    // app's own source — the recreated core, the UI wiring and the React
    // components. The gate lives in CI (see .github/workflows/ci.yml),
    // not in the local gauntlet. Thresholds are global and were set
    // 2–5 points below the coverage measured on 2026-12-20 (see the
    // comment at thresholds below), so the gate is born green and bites
    // on regression.
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "json-summary"],
      include: [
        "core/**/*.{ts,tsx}",
        "ui/**/*.{ts,tsx}",
        "components/**/*.{ts,tsx}",
      ],
      // Stories excluded (2026-12-21): they are prototype/catalog
      // infrastructure rendered by Storybook, not production code —
      // the same principle as the .d.ts exclusion. Without this they
      // sat at 0% and dragged every global below threshold.
      exclude: ["**/*.d.ts", "**/*.stories.tsx"],
      // Measured 2026-12-20 on this suite: statements 66.51,
      // branches 72.69, functions 50.84, lines 67.49. Thresholds sit
      // ~3.5 points below the measurement on every metric.
      thresholds: {
        statements: 63,
        branches: 69,
        functions: 47,
        lines: 64,
      },
    },
  },
});

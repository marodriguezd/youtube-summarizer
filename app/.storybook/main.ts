import type { StorybookConfig } from "@storybook/react-vite";

// Storybook — infraestructura @preview de la parte web (pasada de
// flota, 21 dic 2026): los prototipos son renders reales del código
// de producción, nunca maquetas. El framework react-vite fusiona la
// vite.config.ts real de la app (React + Tailwind 4 + alias «@»), así
// que cada story se compila con la misma cadena que la build.
const config: StorybookConfig = {
  stories: ["../components/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y"],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
};

export default config;

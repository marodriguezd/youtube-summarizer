import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";

import { SettingsView, type SettingsViewDeps } from "./settings-view";
import { AppMain } from "../.storybook/preview";
import {
  LANG,
  noop,
  settingsEmpty,
  settingsFilled,
} from "./storybook/fixtures";

// Pantalla Ajustes: la vista de producción — formulario vacío (tal
// como arranca la app), con credenciales guardadas, y con el menú
// de idioma desplegado.

const deps: SettingsViewDeps = {
  onSave: noop,
  onLanguageSelect: noop,
  onHaptic: noop,
};

const meta = {
  title: "Pantallas/Ajustes",
  component: SettingsView,
  decorators: [
    (Story) => (
      <AppMain>
        <Story />
      </AppMain>
    ),
  ],
  args: {
    lang: LANG,
    settings: settingsEmpty,
    formRef: { current: settingsEmpty },
    ...deps,
  },
} satisfies Meta<typeof SettingsView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sin credenciales: el formulario tal como lo encuentra quien
 *  abre la app por primera vez. */
export const Vacio: Story = {};

/** Con las credenciales de ejemplo ya guardadas. */
export const ConCredenciales: Story = {
  args: {
    settings: settingsFilled,
    formRef: { current: settingsFilled },
  },
};

/** El menú de idioma desplegado (grupo Preferencias). */
export const MenuIdiomaAbierto: Story = {
  args: {
    settings: settingsFilled,
    formRef: { current: settingsFilled },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Spanish" }),
    );
    await canvas.findByRole("menu", {}, { timeout: 5000 });
  },
};

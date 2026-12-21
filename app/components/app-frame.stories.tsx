import { useEffect, useRef } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { mountPilot } from "@/ui/pilot";
import { t } from "@/ui/i18n";
import { AppMain } from "../.storybook/preview";
import { SettingsView, type SettingsViewDeps } from "./settings-view";
import { LANG, noop, settingsFilled } from "./storybook/fixtures";

// El marco de la app tal como lo monta ui/pilot.tsx en index.html:
// cabecera (h1 + pista) y barra flotante, con los textos del
// catálogo i18n sin el emoji heredado — el mismo plainText que
// aplica ui/main.ts. mountPilot monta raíces React propias sobre
// los dos contenedores; no expone desmontaje, así que la story lo
// monta una sola vez por iframe (guardia por ref).

function plainText(key: string): string {
  return t(key, "es").replace(/^[^\p{L}]+/u, "");
}

function AppFrame() {
  const headerRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (mounted.current || !headerRef.current || !navRef.current) return;
    mounted.current = true;
    const pilot = mountPilot(headerRef.current, navRef.current, () => {});
    pilot.setHeader(plainText("ui.appTitle"), t("ui.hint", "es"));
    pilot.setNavLabels(
      {
        summarize: plainText("ui.navSummarize"),
        history: plainText("ui.navHistory"),
        settings: plainText("ui.navSettings"),
      },
      t("ui.navMain", "es"),
    );
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-[color-mix(in_srgb,var(--bar)_90%,transparent)] px-4 pt-3 pb-3 shadow-[0_0.5rem_1.5rem_rgb(0_0_0/0.08)] backdrop-blur-[24px] backdrop-saturate-[1.4]">
        <div ref={headerRef} className="contents" />
      </header>
      <div ref={navRef} className="contents" />
    </>
  );
}

const settingsDeps: SettingsViewDeps = {
  onSave: noop,
  onLanguageSelect: noop,
  onHaptic: noop,
};

/** El marco con una pantalla real debajo (Ajustes): al hacer
 *  scroll, el contenido pasa bajo la cabecera esmerilada — así se
 *  verifica que la banda se lee como vidrio y que nada queda
 *  atrapado ni choca bajo ella. */
function AppFrameScroll() {
  return (
    <>
      <AppFrame />
      <AppMain>
        <SettingsView
          lang={LANG}
          settings={settingsFilled}
          formRef={{ current: settingsFilled }}
          {...settingsDeps}
        />
      </AppMain>
    </>
  );
}

const meta = {
  title: "Pantallas/Marco de la app",
  component: AppFrame,
} satisfies Meta<typeof AppFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Cabecera y barra flotante sobre el fondo de la app: el cromo
 *  común de las tres pantallas. */
export const CabeceraYBarra: Story = {};

/** La cabecera sobre el contenido de Ajustes al hacer scroll. */
export const CabeceraAlHacerScroll: StoryObj<typeof AppFrameScroll> = {
  render: () => <AppFrameScroll />,
};

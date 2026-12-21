import { useEffect, useRef } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { mountPilot } from "@/ui/pilot";
import { t } from "@/ui/i18n";
import { AppMain } from "../.storybook/preview";
import { SettingsView, type SettingsViewDeps } from "./settings-view";
import {
  SummarizeView,
  type SummarizeViewDeps,
} from "./summarize-view";
import {
  LANG,
  SUMMARY_IN_BAND,
  VIDEO_URL,
  noop,
  settingsFilled,
  settingsGeminiOnly,
  summarizeHttp,
} from "./storybook/fixtures";

// El marco de la app tal como lo monta ui/pilot.tsx en index.html:
// cabecera (h1 + pista) y la navegación — barra flotante en móvil,
// rail lateral desde md —, con los textos del catálogo i18n sin el
// emoji heredado — el mismo plainText que aplica ui/main.ts.
// mountPilot monta raíces React propias sobre los dos contenedores;
// no expone desmontaje, así que la story lo monta una sola vez por
// iframe (guardia por ref).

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

const summarizeDeps: SummarizeViewDeps = {
  getSettings: () => settingsGeminiOnly,
  createHttp: async () => summarizeHttp(SUMMARY_IN_BAND),
  onBeforeRun: noop,
  onSaved: noop,
  onHaptic: noop,
  onStatus: noop,
  onWorkingChange: noop,
};

/** El marco con la pantalla Resumir ya corrida debajo: el
 *  piloto nace en Resumir (el arranque real), así que la escena
 *  es coherente sin conducirlo — el play corre la vista por su
 *  camino real (teclear la URL y enviar) y rueda hasta el
 *  final. Es la escena de CONTRASTE del cristal del rail: la de
 *  Ajustes (MarcoEscritorioEstrecho) es de tonos planos y ahí
 *  hasta el cristal de Mountain se lee casi sólido; aquí el
 *  botón primario verde y el texto del resultado pasan tras la
 *  losa y tienen que vislumbrarse como manchas sin que se lea
 *  una sola letra. */
function AppFrameSummarize() {
  return (
    <>
      <AppFrame />
      <AppMain>
        <SummarizeView lang={LANG} latest={null} {...summarizeDeps} />
      </AppMain>
    </>
  );
}

/** El marco con una pantalla real debajo (Ajustes): al hacer
 *  scroll, el contenido pasa bajo la cabecera esmerilada — así se
 *  verifica que la banda se lee como vidrio y que nada queda
 *  atrapado ni choca bajo ella. La escena conduce el piloto
 *  montado hasta la pestaña Ajustes (ver el play de la story):
 *  es el único camino que la app real tiene para enseñar esta
 *  pantalla, así que la barra marca Ajustes, como en la app. */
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

/** El marco en formato escritorio: sin envoltorio ni
 *  desplazamiento — el <body> de index.html ya no reserva la
 *  franja del rail en ningún ancho (efecto Mountain completo,
 *  decisión de Miguel del 21 dic 2026), así que la escena es el
 *  marco tal cual, con la columna a su ancho natural. La barra
 *  flotante no existe en este ancho (hideFromMd); quien manda es
 *  el rail lateral del piloto, con los mismos destinos. */
function AppFrameDesktop() {
  return <AppFrameScroll />;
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

/** La cabecera sobre el contenido de Ajustes al hacer scroll.
 *  El piloto nace con «Resumir» activa (el arranque real) y la
 *  escena monta Ajustes debajo: sin conducirlo, la barra
 *  enseñaría un estado que la app no puede producir (contenido
 *  de Ajustes con Resumir activa). El play pulsa la pestaña
 *  Ajustes de la barra montada — el mismo gesto que en la app
 *  lleva a esta pantalla — y la barra queda marcando Ajustes. */
export const CabeceraAlHacerScroll: StoryObj<typeof AppFrameScroll> = {
  render: () => <AppFrameScroll />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tab = await canvas.findByRole("button", { name: "Ajustes" });
    await userEvent.click(tab);
    await waitFor(() =>
      expect(tab.getAttribute("aria-current")).toBe("page"),
    );
  },
};

/** El marco en escritorio (viewport 1280×800): el rail lateral
 *  con la pantalla de Ajustes, la escena real de la app en este
 *  formato — la barra flotante está oculta por hideFromMd porque
 *  hay rail, no como variante suelta del módulo. El play pulsa
 *  «Ajustes» en la navegación visible (el rail; la barra está en
 *  display:none y fuera del árbol accesible) y el rail queda
 *  marcando la pantalla que se ve, como en la app. */
export const MarcoEscritorio: StoryObj<typeof AppFrameDesktop> = {
  render: () => <AppFrameDesktop />,
  globals: { viewport: { value: "escritorio" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tab = await canvas.findByRole("button", { name: "Ajustes" });
    await userEvent.click(tab);
    await waitFor(() =>
      expect(tab.getAttribute("aria-current")).toBe("page"),
    );
  },
};

/** El marco en escritorio estrecho (viewport 800×800): la misma
 *  escena real en una ventana donde la columna centrada alcanza
 *  la zona del rail — sin reserva en ningún ancho (efecto
 *  Mountain completo, decisión de Miguel del 21 dic 2026), el
 *  borde izquierdo de las tarjetas de Ajustes se desliza bajo el
 *  cristal y su texto pasa tras la losa. El play conduce el
 *  piloto a Ajustes, como la escena ancha, y rueda la página
 *  hasta el final (en esta ventana la vista apenas sobrepasa el
 *  alto, así que el recorrido es el que la app da: la tarjeta
 *  tras el rail es la misma en cualquier punto del scroll): lo
 *  que queda tras la losa se lee a través del esmerilado solo
 *  como mancha indiferenciada, ningún texto legible bajo el
 *  vidrio. Es la verificación permanente del Frosted Glass del
 *  rail, como CabeceraAlHacerScroll lo es del de la cabecera. */
export const MarcoEscritorioEstrecho: StoryObj<typeof AppFrameDesktop> = {
  render: () => <AppFrameDesktop />,
  globals: { viewport: { value: "escritorioEstrecho" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tab = await canvas.findByRole("button", { name: "Ajustes" });
    await userEvent.click(tab);
    await waitFor(() =>
      expect(tab.getAttribute("aria-current")).toBe("page"),
    );
    const doc = canvasElement.ownerDocument;
    doc.defaultView?.scrollTo(0, doc.documentElement.scrollHeight);
    await waitFor(() =>
      expect(doc.defaultView?.scrollY).toBeGreaterThan(0),
    );
  },
};

/** La verificación del cristal del rail con contraste de
 *  verdad (viewport 800×600, ventana baja): la vista Resumir
 *  corrida por su camino real y la página rodada hasta que la
 *  tarjeta del resultado cruza la losa — su cabecera con la
 *  insignia verde y el bloque de texto del resumen tras el
 *  cristal. (Medido: los botones de acción empiezan a la
 *  derecha del borde del rail y nunca pasan tras él; lo que
 *  cruza de verdad es la tarjeta, como en la app.) El play no
 *  da la escena por buena: rueda por geometría (el borde
 *  superior de la tarjeta a la altura del rail) y comprueba
 *  que el bloque del resumen cruza la losa en ambos ejes con
 *  recorrido de sobra. A través del cristal, el verde de la
 *  insignia y el texto se vislumbran como manchas; ninguna
 *  letra se lee. */
export const MarcoEscritorioResumir: StoryObj<typeof AppFrameSummarize> = {
  render: () => <AppFrameSummarize />,
  globals: { viewport: { value: "escritorioBajo" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = within(canvasElement.querySelector("main")!);
    await userEvent.type(
      canvas.getByPlaceholderText("https://www.youtube.com/watch?v=…"),
      VIDEO_URL,
    );
    await userEvent.click(
      main.getByRole("button", { name: "Resumir" }),
    );
    await main.findByRole(
      "button",
      { name: "Copiar para Discord" },
      { timeout: 10000 },
    );
    const rail = canvas.getByRole("navigation");
    const pre = canvasElement.querySelector("main pre")!;
    const doc = canvasElement.ownerDocument;
    const win = doc.defaultView!;
    const railTop = rail.getBoundingClientRect().top;
    const card = pre.closest("div[data-slot='card']") ?? pre;
    win.scrollTo(
      0,
      win.scrollY + card.getBoundingClientRect().top - railTop + 10,
    );
    await waitFor(() => {
      const r = rail.getBoundingClientRect();
      const b = pre.getBoundingClientRect();
      expect(b.left).toBeLessThan(r.right);
      expect(b.right).toBeGreaterThan(r.left);
      expect(Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top)).toBeGreaterThan(60);
    });
  },
};

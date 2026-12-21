import type { CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import {
  ChartColumn,
  Clapperboard,
  History,
  Settings,
  type LucideIcon,
} from "lucide-react";

import {
  HistoryView,
  type HistoryViewDeps,
} from "@/components/history-view";
import {
  SettingsView,
  type SettingsViewDeps,
} from "@/components/settings-view";
import { StatusLine } from "@/components/status-line";
import {
  SummarizeView,
  type SummarizeViewDeps,
} from "@/components/summarize-view";
import { FleetNavBar } from "@/components/nav/FleetNavBar";
import { FleetNavRail } from "@/components/nav/FleetNavRail";
import type { HistoryEntry } from "@/ui/history";
import { DEFAULT_UI_LANGUAGE } from "@/ui/i18n";
import { DEFAULT_SETTINGS, type AppSettings } from "@/ui/settings";

export type TabView = "summarize" | "history" | "settings";

const TABS: { view: TabView; Icon: LucideIcon }[] = [
  { view: "summarize", Icon: Clapperboard },
  { view: "history", Icon: History },
  { view: "settings", Icon: Settings },
];

// Adaptador fino sobre el módulo de navegación compartido de la flota
// (components/nav/FleetNavBar: la geometría y el estándar viven ahí).
// Este fichero solo conoce esta app: sus tres destinos y sus tokens
// Verdigrís, que entrega al módulo por sus variables --fleetnav-*
// (cada var() se resuelve por esquema desde el @theme).
//
// Navegación responsive canónica (decisión de Miguel, 21 dic 2026,
// como en Zen): en móvil manda la barra flotante; desde md la barra
// se oculta (hideFromMd, la prop que el módulo ofrece para esto) y
// la misma botonera vive como rail lateral izquierdo
// (components/nav/FleetNavRail, composición de esta app, no del
// módulo). Las dos presentaciones comparten destinos, etiquetas,
// tokens y camino de navegación (el onSelect de abajo), y el mismo
// nombre accesible: son una sola navegación, y el CSS responsive
// (md:hidden / hidden md:flex) hace que solo una esté expuesta en
// el árbol de accesibilidad en cada ancho.
const fleetNavTheme = {
  "--fleetnav-surface": "color-mix(in srgb, var(--bar) 82%, transparent)",
  // La superficie del rail NO se inyecta aquí: su cristal es la
  // receta medida de Mountain y cambia por esquema (tinte con el
  // primario al 0,08/0,04, opacidad 0,60/0,76), así que vive como
  // token por esquema en ui/tailwind.css (--fleetnav-rail-surface),
  // junto a --glass-border-* y --glass-noise-image.
  "--fleetnav-border": "var(--border)",
  "--fleetnav-selected-bg": "var(--accent)",
  "--fleetnav-selected-fg": "var(--accent-foreground)",
  "--fleetnav-fg": "var(--muted-foreground)",
} as CSSProperties;

export interface PilotHandle {
  setHeader(title: string, hint: string): void;
  setNavLabels(labels: Record<TabView, string>, ariaLabel: string): void;
}

export function mountPilot(
  headerRoot: HTMLElement,
  navRoot: HTMLElement,
  onNavigate: (view: TabView) => void,
): PilotHandle {
  let header = { title: "", hint: "" };
  let nav: {
    view: TabView;
    labels: Record<TabView, string>;
    ariaLabel: string;
  } = {
    view: "summarize",
    labels: { summarize: "", history: "", settings: "" },
    ariaLabel: "",
  };
  const headerReact = createRoot(headerRoot);
  const navReact = createRoot(navRoot);

  const renderHeader = (): void => {
    headerReact.render(
      <>
        <h1
          id="app-title"
          className="mx-auto flex max-w-[44rem] items-center gap-2 text-[1.4rem]"
        >
          <ChartColumn
            className="size-6 shrink-0 text-primary"
            aria-hidden="true"
          />
          {header.title}
        </h1>
        <p
          id="app-hint"
          className="mx-auto mt-1 max-w-[44rem] text-[0.9rem] text-muted-foreground"
        >
          {header.hint}
        </p>
      </>,
    );
  };
  const renderNav = (): void => {
    const items = TABS.map(({ view, Icon }) => ({
      id: view,
      icon: Icon,
      label: nav.labels[view],
    }));
    const onSelect = (id: string): void => {
      const view = id as TabView;
      nav = { ...nav, view };
      renderNav();
      onNavigate(view);
    };
    navReact.render(
      <div style={fleetNavTheme}>
        <FleetNavBar
          items={items}
          activeId={nav.view}
          onSelect={onSelect}
          ariaLabel={nav.ariaLabel}
          hideFromMd
        />
        <FleetNavRail
          items={items}
          activeId={nav.view}
          onSelect={onSelect}
          ariaLabel={nav.ariaLabel}
        />
      </div>,
    );
  };

  renderHeader();
  renderNav();
  return {
    setHeader(title: string, hint: string): void {
      header = { title, hint };
      renderHeader();
    },
    setNavLabels(labels: Record<TabView, string>, ariaLabel: string): void {
      nav = { ...nav, labels, ariaLabel };
      renderNav();
    },
  };
}

export interface SettingsHandle {
  setLanguage(lang: string): void;
  setSettings(settings: AppSettings): void;
  /** El formulario vivo, tal como lo dejó el usuario (sin plegar). */
  readForm(): AppSettings;
}

export function mountSettings(
  root: HTMLElement,
  deps: SettingsViewDeps,
): SettingsHandle {
  let lang: string = DEFAULT_UI_LANGUAGE;
  let pushed: AppSettings = { ...DEFAULT_SETTINGS };
  const formRef: { current: AppSettings } = {
    current: { ...DEFAULT_SETTINGS },
  };
  const react = createRoot(root);
  const render = (): void => {
    react.render(
      <SettingsView
        lang={lang}
        settings={pushed}
        formRef={formRef}
        {...deps}
      />,
    );
  };
  render();
  return {
    setLanguage(next: string): void {
      lang = next;
      render();
    },
    setSettings(next: AppSettings): void {
      pushed = next;
      formRef.current = next;
      render();
    },
    readForm(): AppSettings {
      return formRef.current;
    },
  };
}

export interface HistoryHandle {
  setLanguage(lang: string): void;
  setEntries(entries: HistoryEntry[]): void;
}

export function mountHistory(
  root: HTMLElement,
  deps: HistoryViewDeps,
): HistoryHandle {
  let lang: string = DEFAULT_UI_LANGUAGE;
  let entries: HistoryEntry[] = [];
  const react = createRoot(root);
  const render = (): void => {
    react.render(<HistoryView lang={lang} entries={entries} {...deps} />);
  };
  render();
  return {
    setLanguage(next: string): void {
      lang = next;
      render();
    },
    setEntries(next: HistoryEntry[]): void {
      entries = next;
      render();
    },
  };
}

export interface StatusHandle {
  setStatus(text: string): void;
  setWorking(working: boolean): void;
}

// La línea de estado se monta una sola vez, fuera de las vistas
// (index.html la aloja en <main>, antes de las secciones): existe
// vacía desde el arranque y recibe el feedback de las tres vistas.
export function mountStatus(root: HTMLElement): StatusHandle {
  let text = "";
  let working = false;
  const react = createRoot(root);
  const render = (): void => {
    react.render(<StatusLine text={text} working={working} />);
  };
  render();
  return {
    setStatus(next: string): void {
      text = next;
      render();
    },
    setWorking(next: boolean): void {
      working = next;
      render();
    },
  };
}

export interface SummarizeHandle {
  setLanguage(lang: string): void;
  setLatest(entry: HistoryEntry | null): void;
}

export function mountSummarize(
  root: HTMLElement,
  deps: SummarizeViewDeps,
): SummarizeHandle {
  let lang: string = DEFAULT_UI_LANGUAGE;
  let latest: HistoryEntry | null = null;
  const react = createRoot(root);
  const render = (): void => {
    react.render(
      <SummarizeView lang={lang} latest={latest} {...deps} />,
    );
  };
  render();
  return {
    setLanguage(next: string): void {
      lang = next;
      render();
    },
    setLatest(entry: HistoryEntry | null): void {
      latest = entry;
      render();
    },
  };
}

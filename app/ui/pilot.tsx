import type { CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import {
  Check,
  Clapperboard,
  History,
  Settings,
  type LucideIcon,
} from "lucide-react";

import { BrandMark } from "@/components/brand-mark";
import { GlassSquircle, Squircle } from "@/components/ui/squircle";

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
  // La cápsula móvil toma el tinte plano del asiento de cabecera de
  // Zen (el degradado completo del asiento nav vive en el rail, que
  // sí es composición propia): es el color de la familia g-nav sin
  // fingir un degradado que background-color no puede pintar.
  "--fleetnav-surface": "var(--glass-header)",
  "--fleetnav-border": "var(--border)",
  // El fondo del activo es solo la base: la pastilla Lamé de la
  // cápsula la pinta la CSS de la app sobre el botón activo
  // (ui/tailwind.css, regla de aria-current) con el degradado
  // --pill-gradient y su silueta; --cta es su tono de reserva.
  "--fleetnav-selected-bg": "var(--cta)",
  "--fleetnav-selected-fg": "var(--accent-foreground)",
  "--fleetnav-fg": "var(--muted-foreground)",
} as CSSProperties;

export interface PilotHandle {
  setHeader(title: string, hint: string, bandLabel: string): void;
  setNavLabels(labels: Record<TabView, string>, ariaLabel: string): void;
}

export function mountPilot(
  headerRoot: HTMLElement,
  navRoot: HTMLElement,
  onNavigate: (view: TabView) => void,
): PilotHandle {
  let header = { title: "", hint: "", bandLabel: "" };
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

  // La cabecera tiene las dos presentaciones de la preview
  // aprobada (rediseño Wonder), como la navegación de abajo: en
  // md+ es el asiento de cristal g-header — una losa Lamé flotante
  // con la marca, el título en Syne, el hint y la pastilla de la
  // banda verificada; con la hoja modal abierta cede el cristal y
  // pasa a monolito (regla de cesión en ui/tailwind.css, vía
  // body[data-sheet-open]). Bajo md (marcos 12/13) NO hay losa: una
  // fila de marca simple sobre el lienzo — marca y título en una
  // línea, pista truncada en una línea, sin pastilla de banda ni
  // superficie de cristal. Las dos presentaciones salen del mismo
  // estado (setHeader las actualiza a la vez) y el CSS responsive
  // expone solo una en cada ancho, como en la navegación. El h1
  // vive solo en la losa: la fila móvil es un lockup de marca, no
  // un segundo encabezado (invariante de headings: un solo h1).
  const renderHeader = (): void => {
    headerReact.render(
      <>
        <div className="flex items-center gap-[9px] md:hidden">
          <BrandMark size={34} />
          <div className="min-w-0">
            <p className="font-display truncate text-[15.5px] leading-tight font-bold tracking-[-0.025em]">
              {header.title}
            </p>
            <p className="truncate text-[10px] text-muted-foreground">
              {header.hint}
            </p>
          </div>
        </div>
        <div className="hidden md:block">
          <GlassSquircle variant="header" className="app-header">
            <div className="flex items-center gap-[10px] px-4 py-[10px]">
              <BrandMark size={32} />
              <div className="min-w-0">
                <h1
                  id="app-title"
                  className="font-display text-[15px] leading-tight font-bold tracking-[-0.025em]"
                >
                  {header.title}
                </h1>
                <p
                  id="app-hint"
                  className="truncate text-xs text-muted-foreground"
                >
                  {header.hint}
                </p>
              </div>
              <div className="flex-1" />
              <Squircle
                as="span"
                radius={10}
                exponent={3.6}
                fill="var(--accent)"
                stroke="var(--hairline-primary)"
                className="inline-flex items-center gap-[5px] px-[10px] py-[5px] text-[10px] font-bold whitespace-nowrap text-accent-foreground"
              >
                <Check size={11} aria-hidden="true" />
                {header.bandLabel}
              </Squircle>
            </div>
          </GlassSquircle>
        </div>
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
    setHeader(title: string, hint: string, bandLabel: string): void {
      header = { title, hint, bandLabel };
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

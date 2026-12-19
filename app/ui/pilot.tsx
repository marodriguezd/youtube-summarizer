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
import {
  SummarizeView,
  type StatusSignal,
  type SummarizeViewDeps,
} from "@/components/summarize-view";
import { TabBar } from "@/components/tab-bar";
import type { HistoryEntry } from "@/ui/history";
import { DEFAULT_UI_LANGUAGE } from "@/ui/i18n";
import { DEFAULT_SETTINGS, type AppSettings } from "@/ui/settings";

export type TabView = "summarize" | "history" | "settings";

const TABS: { view: TabView; Icon: LucideIcon }[] = [
  { view: "summarize", Icon: Clapperboard },
  { view: "history", Icon: History },
  { view: "settings", Icon: Settings },
];

export interface PilotHandle {
  setHeader(title: string, hint: string): void;
  setNavLabels(labels: Record<TabView, string>): void;
}

export function mountPilot(
  headerRoot: HTMLElement,
  navRoot: HTMLElement,
  onNavigate: (view: TabView) => void,
): PilotHandle {
  let header = { title: "", hint: "" };
  let nav: { view: TabView; labels: Record<TabView, string> } = {
    view: "summarize",
    labels: { summarize: "", history: "", settings: "" },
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
    navReact.render(
      <TabBar
        items={TABS.map(({ view, Icon }) => ({
          id: view,
          Icon,
          label: nav.labels[view],
        }))}
        value={nav.view}
        onValueChange={(id) => {
          const view = id as TabView;
          nav = { ...nav, view };
          renderNav();
          onNavigate(view);
        }}
      />,
    );
  };

  renderHeader();
  renderNav();
  return {
    setHeader(title: string, hint: string): void {
      header = { title, hint };
      renderHeader();
    },
    setNavLabels(labels: Record<TabView, string>): void {
      nav = { ...nav, labels };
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

export interface SummarizeHandle {
  setLanguage(lang: string): void;
  setLatest(entry: HistoryEntry | null): void;
  setStatusMessage(text: string): void;
}

export function mountSummarize(
  root: HTMLElement,
  deps: SummarizeViewDeps,
): SummarizeHandle {
  let lang: string = DEFAULT_UI_LANGUAGE;
  let latest: HistoryEntry | null = null;
  let statusSignal: StatusSignal | null = null;
  const react = createRoot(root);
  const render = (): void => {
    react.render(
      <SummarizeView
        lang={lang}
        latest={latest}
        statusSignal={statusSignal}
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
    setLatest(entry: HistoryEntry | null): void {
      latest = entry;
      render();
    },
    setStatusMessage(text: string): void {
      statusSignal = { text, seq: (statusSignal?.seq ?? 0) + 1 };
      render();
    },
  };
}

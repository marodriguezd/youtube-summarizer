import { createRoot } from "react-dom/client";
import { ChartColumn } from "lucide-react";

import { LanguageMenu } from "@/components/language-menu";
import { TabBar, type TabView } from "@/components/tab-bar";
import { Button } from "@/components/ui/button";

export interface PilotHandle {
  setHeader(title: string, hint: string): void;
  setSummarizeLabel(label: string): void;
  setSummarizeDisabled(disabled: boolean): void;
  setNavLabels(labels: Record<TabView, string>): void;
}

export function mountPilot(
  headerRoot: HTMLElement,
  summarizeRoot: HTMLElement,
  navRoot: HTMLElement,
  onNavigate: (view: TabView) => void,
): PilotHandle {
  let header = { title: "", hint: "" };
  let button = { label: "", disabled: false };
  let nav: { view: TabView; labels: Record<TabView, string> } = {
    view: "summarize",
    labels: { summarize: "", history: "", settings: "" },
  };
  const headerReact = createRoot(headerRoot);
  const summarizeReact = createRoot(summarizeRoot);
  const navReact = createRoot(navRoot);

  const renderHeader = (): void => {
    headerReact.render(
      <>
        <h1 id="app-title" className="flex items-center gap-2">
          <ChartColumn
            className="size-6 shrink-0 text-primary"
            aria-hidden="true"
          />
          {header.title}
        </h1>
        <p className="hint" id="app-hint">
          {header.hint}
        </p>
      </>,
    );
  };
  const renderButton = (): void => {
    summarizeReact.render(
      <Button
        id="summarize"
        type="submit"
        disabled={button.disabled}
        className="h-auto rounded-full px-[1.1rem] py-[0.6rem] text-base leading-normal font-semibold hover:bg-primary disabled:pointer-events-auto disabled:opacity-60"
      >
        {button.label}
      </Button>,
    );
  };
  const renderNav = (): void => {
    navReact.render(
      <TabBar
        value={nav.view}
        labels={nav.labels}
        onValueChange={(view) => {
          nav = { ...nav, view };
          renderNav();
          onNavigate(view);
        }}
      />,
    );
  };

  renderHeader();
  renderButton();
  renderNav();
  return {
    setHeader(title: string, hint: string): void {
      header = { title, hint };
      renderHeader();
    },
    setSummarizeLabel(label: string): void {
      button = { ...button, label };
      renderButton();
    },
    setSummarizeDisabled(disabled: boolean): void {
      button = { ...button, disabled };
      renderButton();
    },
    setNavLabels(labels: Record<TabView, string>): void {
      nav = { ...nav, labels };
      renderNav();
    },
  };
}

export interface LanguageMenuHandle {
  setLanguage(code: string): void;
}

export function mountLanguageMenu(
  root: HTMLElement,
  initial: string,
  onSelect: (code: string) => void,
  onToggle: () => void,
): LanguageMenuHandle {
  let value = initial;
  const react = createRoot(root);
  const render = (): void => {
    react.render(
      <LanguageMenu value={value} onSelect={onSelect} onToggle={onToggle} />,
    );
  };
  render();
  return {
    setLanguage(code: string): void {
      value = code;
      render();
    },
  };
}

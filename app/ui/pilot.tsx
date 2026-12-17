import { createRoot } from "react-dom/client";

import { Button } from "@/components/ui/button";

export interface PilotHandle {
  setHeader(title: string, hint: string): void;
  setSummarizeLabel(label: string): void;
  setSummarizeDisabled(disabled: boolean): void;
}

export function mountPilot(
  headerRoot: HTMLElement,
  summarizeRoot: HTMLElement,
): PilotHandle {
  let header = { title: "", hint: "" };
  let button = { label: "", disabled: false };
  const headerReact = createRoot(headerRoot);
  const summarizeReact = createRoot(summarizeRoot);

  const renderHeader = (): void => {
    headerReact.render(
      <>
        <h1 id="app-title">{header.title}</h1>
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

  renderHeader();
  renderButton();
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
  };
}

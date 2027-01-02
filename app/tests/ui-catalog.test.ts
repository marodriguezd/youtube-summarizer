// Catalog theming invariants (P3.2): the shadcn components speak the
// house language — Verdigrís tokens and solid surfaces, with no
// factory-gray washes left (translucent input fills, foreground
// rings, scheme-specific dark: overrides from the template).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "../components/ui/button";

const uiSource = (name: string): string =>
  readFileSync(
    new URL(`../components/ui/${name}.tsx`, import.meta.url),
    "utf-8",
  );

describe("ui catalog — house theming", () => {
  it("button variants resolve on house tokens", () => {
    expect(buttonVariants({ variant: "default" })).toContain("bg-primary");
    expect(buttonVariants({ variant: "default" })).toContain(
      "text-primary-foreground",
    );
    expect(buttonVariants({ variant: "outline" })).toContain("bg-card");
    expect(buttonVariants({ variant: "secondary" })).toContain("bg-secondary");
    expect(buttonVariants({ variant: "destructive" })).toContain(
      "text-destructive",
    );
    expect(buttonVariants({ variant: "ghost" })).toContain("bg-transparent");
    expect(buttonVariants({ variant: "link" })).toContain("bg-transparent");
    expect(buttonVariants()).toContain("focus-visible:ring-ring/50");
  });

  it("the house action size carries the squircle recipe in one place", () => {
    // La pastilla quedó atrás por feedback de Miguel (21 dic 2026):
    // el tamaño action es squircle de la casa (0,875rem, ≈⅓ de su
    // altura), como el resto de clicables — rounded-full no vuelve.
    const action = buttonVariants({ size: "action" });
    expect(action).toContain("h-auto");
    expect(action).toContain("rounded-[0.875rem]");
    expect(action).not.toContain("rounded-full");
    expect(action).toContain("px-[1.1rem]");
    expect(action).toContain("py-[0.6rem]");
    expect(action).toContain("text-base");
    expect(action).toContain("leading-normal");
    expect(action).toContain("font-semibold");
  });

  it("no factory washes survive in any catalog component", () => {
    for (const name of [
      "button",
      "input",
      "label",
      "card",
      "separator",
      "dropdown-menu",
      "alert-dialog",
    ]) {
      const src = uiSource(name);
      expect(src, name).not.toContain("ring-foreground");
      expect(src, name).not.toContain("bg-input/");
      expect(src, name).not.toContain("dark:bg-");
      expect(src, name).not.toContain("dark:hover:bg-");
    }
  });

  it("input rests on the card surface; the dropdown is an opaque monolith", () => {
    // La ficha del rediseño Wonder prohíbe cristal en menús: el
    // primitivo nace opaco (popover pleno, sin blur) y la silueta
    // Lamé del menú de idioma la pone la app por CSS.
    expect(uiSource("input")).toContain("bg-card");
    const menu = uiSource("dropdown-menu");
    expect(menu).toContain("border-border");
    expect(menu).toContain("bg-popover");
    expect(menu).not.toContain("bg-popover/90");
    expect(menu).not.toContain("backdrop-blur");
  });

  it("the alert dialog rests on the popover surface and composes the house Button", () => {
    // Primitivo nº 11 (D1, 23 dic 2026): la confirmación es del
    // sistema — superficie popover de Verdigrís y acciones con el
    // Button de la casa, no estilos propios duplicados.
    const dialog = uiSource("alert-dialog");
    expect(dialog).toContain("bg-popover");
    expect(dialog).toContain("border-border");
    expect(dialog).toContain('from "@/components/ui/button"');
  });
});

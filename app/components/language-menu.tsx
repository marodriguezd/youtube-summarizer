import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import { LANGUAGE_NAMES } from "@/core/prompt";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HAIRLINE } from "@/components/ui/lame";
import { Squircle } from "@/components/ui/squircle";
import { springTo, type SpringHandle } from "@/ui/spring";

export interface IndicatorRect {
  y: number;
  height: number;
}

/** Indicator geometry mid-flight: linear blend driven by the spring's progress. */
export function interpolateIndicator(
  from: IndicatorRect,
  to: IndicatorRect,
  progress: number,
): IndicatorRect {
  return {
    y: from.y + (to.y - from.y) * progress,
    height: from.height + (to.height - from.height) * progress,
  };
}

const CODES = Object.keys(LANGUAGE_NAMES);

/** Items render in CODES order inside the (single) menu content. */
function itemOf(code: string): HTMLElement | null {
  const content = document.querySelector(
    '[data-slot="dropdown-menu-content"]',
  );
  const nodes = content?.querySelectorAll(
    '[data-slot="dropdown-menu-radio-item"]',
  );
  return (nodes?.[CODES.indexOf(code)] as HTMLElement) ?? null;
}

export function LanguageMenu({
  value,
  onSelect,
  onToggle,
}: {
  value: string;
  onSelect: (code: string) => void;
  onToggle: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pill = useRef<HTMLSpanElement>(null);
  const rect = useRef<IndicatorRect>({ y: 0, height: 0 });
  const spring = useRef<SpringHandle | null>(null);

  const apply = (next: IndicatorRect): void => {
    rect.current = next;
    if (pill.current) {
      pill.current.style.transform = `translateY(${next.y}px)`;
      pill.current.style.height = `${next.height}px`;
    }
  };

  const moveIndicator = (code: string, animate: boolean): void => {
    const item = itemOf(code);
    if (!item) return;
    const target: IndicatorRect = {
      y: item.offsetTop,
      height: item.offsetHeight,
    };
    spring.current?.cancel();
    if (!animate) {
      apply(target);
      return;
    }
    const from = { ...rect.current };
    spring.current = springTo(0, 1, (p) =>
      apply(interpolateIndicator(from, target, p)),
    );
  };

  // The portaled content reaches the document a commit after `open`
  // flips, so the initial placement waits one frame. The same frame
  // lands focus on the current language (Radix would focus the first
  // item) so its focus highlight sits under the indicator pill.
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      moveIndicator(value, false);
      itemOf(value)?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open ]);

  useEffect(() => {
    return () => spring.current?.cancel();
  }, []);

  const handleSelect = (code: string) => (event: Event): void => {
    // Keep the menu open briefly so the indicator is seen travelling,
    // like the vanilla menu did, then close.
    event.preventDefault();
    moveIndicator(code, true);
    onSelect(code);
    window.setTimeout(() => setOpen(false), 160);
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      {/* El disparador es un pozo más de la vista (r14·n3.7 sobre
          --well, como los campos de texto): el botón lo pone Radix y
          la silueta Lamé va en una capa absoluta dentro, para no
          pelear con su gestión de foco y referencias. */}
      <DropdownMenuTrigger
        id="output-language"
        type="button"
        onClick={onToggle}
        className="relative w-full cursor-pointer rounded-[14px] text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span aria-hidden="true" className="absolute inset-0">
          <Squircle
            as="span"
            radius={14}
            exponent={3.7}
            fill="var(--well)"
            stroke={HAIRLINE}
            className="block h-full w-full"
          />
        </span>
        <span className="relative z-[1] flex items-center justify-between px-3 py-[0.6rem] text-base">
          {LANGUAGE_NAMES[value] ?? value}
          <ChevronDown
            aria-hidden="true"
            className="size-[15px] shrink-0 text-muted-foreground"
          />
        </span>
      </DropdownMenuTrigger>
      {/* El menú es monolito opaco (la ficha prohíbe cristal en
          menús): la opacidad nace en el primitivo y aquí solo entra
          la silueta Lamé de la preview (r16) por la regla CSS de
          tailwind.css, sin tocar el posicionamiento de Radix. */}
      <DropdownMenuContent className="language-menu-content">
        <DropdownMenuRadioGroup value={value} className="relative">
          <span
            ref={pill}
            aria-hidden="true"
            className="language-menu-highlight pointer-events-none absolute top-0 right-0 left-0 h-0 rounded-lg bg-accent will-change-[transform,height]"
          />
          {CODES.map((code) => (
            <DropdownMenuRadioItem
              key={code}
              value={code}
              onSelect={handleSelect(code)}
              className="h-10 rounded-lg px-3 pr-3 text-base data-[state=checked]:font-semibold data-[state=checked]:text-accent-foreground [&_[data-slot=dropdown-menu-radio-item-indicator]]:hidden"
            >
              {LANGUAGE_NAMES[code]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

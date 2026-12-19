import { useEffect, useLayoutEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { Tabs } from "radix-ui";

import { springTo, type SpringHandle } from "@/ui/spring";

export interface PillRect {
  x: number;
  width: number;
}

/** Pill geometry mid-flight: linear blend driven by the spring's progress. */
export function interpolatePill(
  from: PillRect,
  to: PillRect,
  progress: number,
): PillRect {
  return {
    x: from.x + (to.x - from.x) * progress,
    width: from.width + (to.width - from.width) * progress,
  };
}

export interface TabBarItem {
  id: string;
  Icon: LucideIcon;
  label: string;
}

export function TabBar({
  items,
  value,
  onValueChange,
}: {
  items: readonly TabBarItem[];
  value: string;
  onValueChange: (id: string) => void;
}) {
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const pill = useRef<HTMLSpanElement>(null);
  const rect = useRef<PillRect>({ x: 0, width: 0 });
  const spring = useRef<SpringHandle | null>(null);
  const current = useRef(value);
  current.current = value;

  const apply = (next: PillRect): void => {
    rect.current = next;
    if (pill.current) {
      pill.current.style.transform = `translateX(${next.x}px)`;
      pill.current.style.width = `${next.width}px`;
    }
  };

  const movePill = (id: string, animate: boolean): void => {
    const trigger = triggers.current.get(id);
    if (!trigger) return;
    const target: PillRect = {
      x: trigger.offsetLeft,
      width: trigger.offsetWidth,
    };
    spring.current?.cancel();
    if (!animate) {
      apply(target);
      return;
    }
    const from = { ...rect.current };
    spring.current = springTo(0, 1, (p) =>
      apply(interpolatePill(from, target, p)),
    );
  };

  useLayoutEffect(() => {
    movePill(current.current, false);
  }, []);

  useEffect(() => {
    const onResize = (): void => movePill(current.current, false);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      spring.current?.cancel();
    };
  }, []);

  const handleChange = (next: string): void => {
    movePill(next, true);
    onValueChange(next);
  };

  return (
    <nav
      aria-label="main"
      className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-1/2 z-30 w-[min(44rem,calc(100%-1.5rem))] -translate-x-1/2"
    >
      <Tabs.Root value={value} onValueChange={handleChange}>
        <Tabs.List className="relative flex gap-1 rounded-2xl border border-border bg-bar/82 p-[0.35rem] shadow-[0_0.75rem_2rem_rgb(0_0_0/0.25)] backdrop-blur-[16px] backdrop-saturate-[1.4]">
          <span
            ref={pill}
            aria-hidden="true"
            className="absolute top-[0.35rem] bottom-[0.35rem] left-0 w-0 rounded-xl bg-accent will-change-[transform,width]"
          />
          {items.map(({ id, Icon, label }) => (
            <Tabs.Trigger
              key={id}
              value={id}
              ref={(el) => {
                if (el) triggers.current.set(id, el);
                else triggers.current.delete(id);
              }}
              className="relative z-10 flex flex-1 flex-col items-center gap-[0.15rem] rounded-xl bg-transparent px-1 py-[0.45rem] text-xs font-semibold text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:text-accent-foreground"
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </Tabs.Root>
    </nav>
  );
}

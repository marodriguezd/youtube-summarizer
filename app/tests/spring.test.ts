import { describe, expect, it } from "vitest";

import { springSettled, stepSpring, type SpringState } from "../ui/spring";

function run(
  from: number,
  target: number,
  steps: number,
  options?: Parameters<typeof stepSpring>[3],
): SpringState[] {
  const states: SpringState[] = [{ value: from, velocity: 0 }];
  for (let i = 0; i < steps; i++) {
    states.push(stepSpring(states[i], target, 1 / 120, options));
  }
  return states;
}

describe("stepSpring", () => {
  it("converges to the target and settles", () => {
    const states = run(0, 100, 600);
    const last = states[states.length - 1];
    expect(last.value).toBeCloseTo(100, 0);
    expect(springSettled(last, 100)).toBe(true);
  });

  it("overshoots with the expressive default damping", () => {
    const states = run(0, 100, 600);
    const peak = Math.max(...states.map((s) => s.value));
    expect(peak).toBeGreaterThan(100);
  });

  it("does not overshoot when critically damped", () => {
    const states = run(0, 100, 600, { stiffness: 380, damping: 60 });
    const peak = Math.max(...states.map((s) => s.value));
    expect(peak).toBeLessThanOrEqual(100.5);
  });

  it("moves toward the target from the first step", () => {
    const [first] = run(0, 100, 1);
    const next = stepSpring(first, 100, 1 / 120);
    expect(next.value).toBeGreaterThan(0);
  });
});

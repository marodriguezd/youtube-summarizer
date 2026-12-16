// Minimal spring physics for UI motion (decision D3 of the Mountain
// UI/UX pass, 16 Dec 2026): the same feel as Material 3 Expressive
// springs, resolved with a tiny integrator over requestAnimationFrame.
// No dependencies. The pure stepper is exported so the physics is
// unit-testable without a browser clock.

export interface SpringOptions {
  /** Spring constant; higher is snappier. M3 Expressive spatial springs live around 300-500. */
  stiffness?: number;
  /** Damping; lower values overshoot more. ~30 gives a slight, expressive overshoot. */
  damping?: number;
  mass?: number;
}

export interface SpringState {
  value: number;
  velocity: number;
}

const DEFAULTS: Required<SpringOptions> = {
  stiffness: 380,
  damping: 30,
  mass: 1,
};

/** One semi-implicit Euler step of the spring toward `target`. Pure. */
export function stepSpring(
  state: SpringState,
  target: number,
  dtSeconds: number,
  options: SpringOptions = {},
): SpringState {
  const { stiffness, damping, mass } = { ...DEFAULTS, ...options };
  const force = -stiffness * (state.value - target) - damping * state.velocity;
  const velocity = state.velocity + (force / mass) * dtSeconds;
  const value = state.value + velocity * dtSeconds;
  return { value, velocity };
}

/** True when the spring is close enough to rest to snap to the target. */
export function springSettled(
  state: SpringState,
  target: number,
  epsilon = 0.1,
): boolean {
  return (
    Math.abs(state.value - target) < epsilon && Math.abs(state.velocity) < 1
  );
}

export interface SpringHandle {
  cancel: () => void;
}

/**
 * Animates `from` toward `to`, calling onUpdate with each intermediate
 * value. Respects prefers-reduced-motion by jumping straight to `to`.
 */
export function springTo(
  from: number,
  to: number,
  onUpdate: (value: number) => void,
  options: SpringOptions = {},
): SpringHandle {
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    onUpdate(to);
    return { cancel: () => undefined };
  }
  let state: SpringState = { value: from, velocity: 0 };
  let raf = 0;
  let last = performance.now();
  let cancelled = false;
  const frame = (now: number) => {
    if (cancelled) return;
    // Clamp dt: a backgrounded tab must not teleport the spring.
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    state = stepSpring(state, to, dt, options);
    if (springSettled(state, to)) {
      onUpdate(to);
      return;
    }
    onUpdate(state.value);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return {
    cancel: () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    },
  };
}

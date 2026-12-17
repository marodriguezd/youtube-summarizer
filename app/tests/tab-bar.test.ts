import { describe, expect, it } from "vitest";

import { interpolatePill, type PillRect } from "../components/tab-bar";

const FROM: PillRect = { x: 6, width: 120 };
const TO: PillRect = { x: 262, width: 120 };

describe("interpolatePill", () => {
  it("starts exactly on the source rect", () => {
    expect(interpolatePill(FROM, TO, 0)).toEqual(FROM);
  });

  it("lands exactly on the target rect", () => {
    expect(interpolatePill(FROM, TO, 1)).toEqual(TO);
  });

  it("blends position and width linearly mid-flight", () => {
    expect(interpolatePill(FROM, TO, 0.5)).toEqual({ x: 134, width: 120 });
    expect(interpolatePill(FROM, { x: 262, width: 200 }, 0.25)).toEqual({
      x: 70,
      width: 140,
    });
  });

  it("follows the spring past the target on overshoot", () => {
    const past = interpolatePill(FROM, TO, 1.1);
    expect(past.x).toBeGreaterThan(TO.x);
  });
});

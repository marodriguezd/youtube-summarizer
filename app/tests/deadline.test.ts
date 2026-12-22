// Unit tests for the operation deadline: it must cut even a promise
// that never settles, and pass through results that arrive in time.

import { describe, expect, it } from "vitest";
import { DeadlineExceededError, withDeadline } from "../core/deadline";

describe("withDeadline", () => {
  it("resuelve con el valor si la promesa llega a tiempo", async () => {
    await expect(withDeadline(Promise.resolve(42), 1_000, "prueba")).resolves.toBe(42);
  });

  it("propaga el rechazo original si llega antes del plazo", async () => {
    const boom = new Error("boom");
    await expect(
      withDeadline(Promise.reject(boom), 1_000, "prueba"),
    ).rejects.toBe(boom);
  });

  it("corta una promesa que nunca se resuelve", async () => {
    const never = new Promise<string>(() => undefined);
    const started = Date.now();
    await expect(withDeadline(never, 30, "la prueba")).rejects.toBeInstanceOf(
      DeadlineExceededError,
    );
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("el error lleva la etiqueta y el plazo", async () => {
    const never = new Promise<string>(() => undefined);
    const err = await withDeadline(never, 2_500, "la cadena").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DeadlineExceededError);
    expect((err as DeadlineExceededError).timeoutMs).toBe(2_500);
    expect((err as Error).message).toContain("la cadena");
  });
});

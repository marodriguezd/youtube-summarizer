// Deadline duro para operaciones largas: la promesa envuelta o se
// resuelve dentro del plazo o la operación entera se corta con
// DeadlineExceededError. Es una carrera deliberada: si una promesa
// interna nunca se resuelve (p. ej. un cliente HTTP nativo que no
// obedece a su AbortSignal), el corte en el nivel de la operación
// basta para liberar la vista con el error de siempre; la petición
// huérfana queda abandonada, no esperada.

export class DeadlineExceededError extends Error {
  readonly timeoutMs: number;

  constructor(label: string, timeoutMs: number) {
    super(`Tiempo agotado en ${label} tras ${Math.round(timeoutMs / 1000)} s`);
    this.name = "DeadlineExceededError";
    this.timeoutMs = timeoutMs;
  }
}

export function withDeadline<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new DeadlineExceededError(label, timeoutMs)),
      timeoutMs,
    );
  });
  // Promise.race ya se suscribe a `promise`: si el deadline gana, una
  // resolución o rechazo tardío de la promesa perdedora no queda sin
  // handler. El temporizador se limpia al asentarse la carrera.
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

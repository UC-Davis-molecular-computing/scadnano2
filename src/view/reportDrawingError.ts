/**
 * For errors that leave something out of a drawing, so that the rest is still drawn. Also makes an 'error' event of the
 * window, so that the page can say that something is missing.
 */
export function reportDrawingError(error: unknown, ...details: unknown[]): void {
  console.error(...details, error);
  // Node has no such function
  globalThis.reportError?.(error);
}

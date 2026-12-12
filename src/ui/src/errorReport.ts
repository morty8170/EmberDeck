// Interface errors go to the host's log (command "ui.error"), so a diagnosis is possible without developer tools.
// Only a short message, the first lines of the stack and where it happened; never profile contents. At most ten
// reports a minute, and the same message only once a minute, so a widget failing on every update cannot flood the log.
export type UiErrorKind = "render" | "error" | "promise" | "listener";
export interface UiErrorReport { kind: UiErrorKind; message: string; stack: string; component: string }

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** The parts of an error that may be sent: message, at most five stack lines, at most 300 characters each part. */
export function describeError(kind: UiErrorKind, error: unknown, component = ""): UiErrorReport {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === "string" ? error : "Unbekannter Fehler";
  const stack = error instanceof Error && error.stack ? error.stack.split("\n").slice(1, 6).map((line) => line.trim()).join(" | ") : "";
  return { kind, message: clip(message, 300), stack: clip(stack, 300), component: clip(component.trim().split("\n")[0]?.trim() ?? "", 120) };
}

export function createReporter(send: (report: UiErrorReport) => void, options: { limit?: number; windowMs?: number; now?: () => number } = {}) {
  const { limit = 10, windowMs = 60_000, now = Date.now } = options;
  let sent: number[] = [];
  const recent = new Map<string, number>();
  return (kind: UiErrorKind, error: unknown, component?: string): boolean => {
    const at = now();
    sent = sent.filter((time) => at - time < windowMs);
    const report = describeError(kind, error, component);
    const key = `${report.kind}|${report.message}`;
    if (sent.length >= limit || at - (recent.get(key) ?? -Infinity) < windowMs) return false;
    sent.push(at);
    recent.set(key, at);
    try { send(report); } catch { /* reporting must never throw itself */ }
    return true;
  };
}

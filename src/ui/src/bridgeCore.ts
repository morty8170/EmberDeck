// Handling of one message from the host, without the WebView (testable). Only objects are read; an event goes to every
// listener on its own, so one that throws neither stops the others nor the answers to pending requests.
export type Listener = (data: never) => void;
export interface Pending { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }

export function handleHostMessage(
  message: unknown,
  listeners: Map<string, Set<Listener>>,
  pending: Map<string, Pending>,
  onListenerError: (error: unknown, event: string) => void,
): void {
  if (!message || typeof message !== "object") return;
  const m = message as { event?: unknown; data?: unknown; id?: unknown; error?: unknown; result?: unknown };
  if (m.event !== undefined) {
    if (typeof m.event !== "string") return;
    for (const listener of [...(listeners.get(m.event) ?? [])]) {
      try { listener(m.data as never); }
      catch (error) { onListenerError(error, m.event); }
    }
    return;
  }
  if (typeof m.id !== "string") return;
  const request = pending.get(m.id);
  if (!request) return;
  pending.delete(m.id);
  clearTimeout(request.timer);
  if (m.error) request.reject(new Error(String(m.error)));
  else request.resolve(m.result);
}

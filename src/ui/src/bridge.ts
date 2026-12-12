import { msg } from "./i18n";
import { timeoutFor } from "./layoutRules";
import { messageTooLarge } from "./sizeLimits";

type WebView = {
  postMessage: (data: unknown) => void;
  addEventListener: (
    name: string,
    handler: (event: MessageEvent) => void,
  ) => void;
};
declare global {
  interface Window {
    chrome?: { webview?: WebView };
  }
}
const pending = new Map<
  string,
  {
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();
const listeners = new Map<string, Set<(data: never) => void>>();
window.chrome?.webview?.addEventListener("message", (event) => {
  const message = event.data;
  if (message.event) {
    listeners
      .get(message.event)
      ?.forEach((listener) => listener(message.data as never));
    return;
  }
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  clearTimeout(request.timer);
  if (message.error) request.reject(new Error(message.error));
  else request.resolve(message.result);
});
export const nativeAvailable = () => Boolean(window.chrome?.webview);
export function call<T = unknown>(
  method: string,
  args: unknown = {},
): Promise<T> {
  if (!nativeAvailable())
    return Promise.reject(
      new Error(msg("Windows-Host ist nicht verbunden. EmberDeck.exe starten.")),
    );
  const id = crypto.randomUUID();
  // The host does not read messages over its limit; say so at once instead of waiting for the timeout.
  if (messageTooLarge({ id, method, args }))
    return Promise.reject(new Error(msg("Die Daten sind zu groß für EmberDeck (höchstens 2,5 MB je Aktion).")));
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => {
        pending.delete(id);
        reject(
          new Error(
            msg("Windows-Aktion hat nicht rechtzeitig geantwortet. Status vor erneutem Ausführen prüfen."),
          ),
        );
      },
      timeoutFor(method),
    );
    pending.set(id, {
      resolve: resolve as (value: unknown) => void,
      reject,
      timer,
    });
    window.chrome!.webview!.postMessage({ id, method, args });
  });
}
export function subscribe<T>(name: string, listener: (value: T) => void) {
  const set = listeners.get(name) ?? new Set();
  set.add(listener as (value: never) => void);
  listeners.set(name, set);
  return () => {
    set.delete(listener as (value: never) => void);
  };
}

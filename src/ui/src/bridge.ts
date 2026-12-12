import { msg } from "./i18n";
import { timeoutFor } from "./layoutRules";
import { messageTooLarge } from "./sizeLimits";
import { handleHostMessage, type Listener, type Pending } from "./bridgeCore";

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
const pending = new Map<string, Pending>();
const listeners = new Map<string, Set<Listener>>();
let onListenerError: (error: unknown, event: string) => void = (error) => console.error(error);
/** Where errors of event listeners go (main.tsx: the host's log). */
export function setListenerErrorHandler(handler: (error: unknown, event: string) => void) { onListenerError = handler; }
window.chrome?.webview?.addEventListener("message", (event) => handleHostMessage(event.data, listeners, pending, (error, name) => onListenerError(error, name)));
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

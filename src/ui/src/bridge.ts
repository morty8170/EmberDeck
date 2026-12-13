import { msg } from "./i18n";
import { timeoutFor } from "./layoutRules";
import { messageTooLarge } from "./sizeLimits";
import { handleHostMessage, type Listener, type Pending } from "./bridgeCore";
import { getTransport, newId, type HostTransport, type TransportState } from "./transport";
import type { Command, CommandArgs, CommandResult, Events, Exact, OptionalArgsCommand, RemoteEvents, ResultOf } from "./commands";

/** Every event a page can get: the host's (Events) and, on a phone, tablet or the preview, the device-only ones. */
type AnyEvents = Events & RemoteEvents;

const pending = new Map<string, Pending>();
const listeners = new Map<string, Set<Listener>>();
const reinitListeners = new Set<(init: CommandResult<"init">) => void>();
let onListenerError: (error: unknown, event: string) => void = (error) => console.error(error);
/** Where errors of event listeners go (main.tsx: the host's log). */
export function setListenerErrorHandler(handler: (error: unknown, event: string) => void) { onListenerError = handler; }

let boundTo: HostTransport | null = null;
let linkState: TransportState | undefined;
let wasOpen = false;
let lost = false;

const down = (s: TransportState | undefined) => s === "closed" || s === "unpaired" || s === "outdated";

function rejectAll(text: string) {
  for (const [id, request] of [...pending]) {
    pending.delete(id);
    clearTimeout(request.timer);
    request.reject(new Error(text));
  }
}

/** Binds to the transport in use (the entry point may have set another one since the last call). */
function bind(): HostTransport {
  const t = getTransport();
  if (boundTo === t) return t;
  boundTo = t;
  linkState = undefined; wasOpen = false; lost = false;
  t.onMessage((data) => handleHostMessage(data, listeners, pending, (error, name) => onListenerError(error, name)));
  t.onState((s) => {
    if (boundTo !== t) return;
    linkState = s;
    if (down(s)) {
      if (wasOpen) lost = true;
      rejectAll(msg("Verbindung zum PC getrennt."));
    } else if (s === "open") {
      wasOpen = true;
      if (lost) { lost = false; reinit(); }
    }
  });
  return t;
}
bind();

/** After a lost link came back the page asks `init` again: everything may have changed on the PC in the meantime. */
function reinit() {
  call("init").then((result) => { for (const l of [...reinitListeners]) l(result); }, () => undefined);
}
/** Gets the answer of the `init` that follows every reconnect; returns the function that stops listening. */
export function onReconnectInit(listener: (init: CommandResult<"init">) => void) {
  bind();
  reinitListeners.add(listener);
  return () => { reinitListeners.delete(listener); };
}

export const nativeAvailable = () => bind().ready();
/** Sends a command to the host and waits for its answer. Only commands of the host's allowlist (commands.ts), with
 * their arguments; the answer has the command's type. */
export function call<K extends OptionalArgsCommand>(method: K): Promise<CommandResult<K>>;
export function call<K extends Command, A extends CommandArgs<K>>(method: K, args: Exact<A, CommandArgs<K>>): Promise<ResultOf<K, A>>;
export function call(
  method: Command,
  args: unknown = {},
): Promise<unknown> {
  const transport = bind();
  if (!transport.ready())
    return Promise.reject(
      new Error(msg("Windows-Host ist nicht verbunden. EmberDeck.exe starten.")),
    );
  if (down(linkState)) return Promise.reject(new Error(msg("Verbindung zum PC getrennt.")));
  const id = newId();
  // The host does not read messages over its limit; say so at once instead of waiting for the timeout.
  if (messageTooLarge({ id, method, args }))
    return Promise.reject(new Error(msg("Die Daten sind zu groß für EmberDeck (höchstens 2,5 MB je Aktion).")));
  return new Promise<unknown>((resolve, reject) => {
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
      resolve,
      reject,
      timer,
    });
    transport.send({ id, method, args });
  });
}
/** Listens to a host event (commands.ts: Events, RemoteEvents); returns the function that stops listening. */
export function subscribe<E extends keyof AnyEvents>(name: E, listener: (value: AnyEvents[E]) => void) {
  bind();
  const set = listeners.get(name) ?? new Set();
  set.add(listener as (value: never) => void);
  listeners.set(name, set);
  return () => {
    set.delete(listener as (value: never) => void);
  };
}

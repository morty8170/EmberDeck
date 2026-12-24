import { msg } from "./i18n";
import { timeoutFor } from "./layoutRules";
import { messageTooLarge } from "./sizeLimits";
import { handleHostMessage, LINK_LOST, type Listener, type Pending } from "./bridgeCore";
import { keeping } from "./lastAnswers";
import { getTransport, newId, type HostTransport, type TransportState } from "./transport";
import type { Command, CommandArgs, CommandResult, Events, Exact, OptionalArgsCommand, PreviewEvents, RemoteEvents, ResultOf } from "./commands";

/** Every event a page can get: the host's (Events), on a phone, tablet or the preview the device-only ones, and the
 * preview's own. */
type AnyEvents = Events & RemoteEvents & PreviewEvents;

const pending = new Map<string, Pending>();
const listeners = new Map<string, Set<Listener>>();
const reinitListeners = new Set<(init: CommandResult<"init">) => void>();
const readyListeners = new Set<() => void>();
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

/** What the PC takes from a device: so many commands at once, and so many more in a second (RemoteServer.cs CommandBurst,
 * CommandsPerSecond; one count for each session). What comes on top it drops without a word. */
const BURST = 40, PER_SECOND = 20;
let left = BURST, counted = 0;
/** How many it still takes at this moment, for who has many to send (widgets/deviceCovers.tsx). `sent`: so many go now. */
export function commandsLeft(sent = 0): number {
  const now = Date.now();
  left = Math.max(0, Math.min(BURST, left + Math.max(0, now - counted) * PER_SECOND / 1000) - sent);
  counted = now;
  return left;
}

/** Binds to the transport in use (the entry point may have set another one since the last call). */
function bind(): HostTransport {
  const t = getTransport();
  if (boundTo === t) return t;
  boundTo = t;
  linkState = undefined; wasOpen = false; lost = false; left = BURST;
  t.onMessage((data) => handleHostMessage(data, listeners, pending, (error, name) => onListenerError(error, name)));
  t.onState((s) => {
    if (boundTo !== t) return;
    linkState = s;
    if (down(s)) {
      if (wasOpen) lost = true;
      rejectAll(LINK_LOST);
    } else if (s === "open") {
      wasOpen = true;
      if (lost) { lost = false; reinit(); }
      linkReady();
    }
  });
  t.onSession?.(() => {
    if (boundTo !== t || !wasOpen) return;
    // A new session on the host without a drop: the old one's picture addresses and handles are void, so the page asks
    // init again as after a reconnect.
    reinit();
    linkReady();
  });
  return t;
}
bind();

function linkReady() {
  for (const listener of [...readyListeners]) {
    try { listener(); }
    catch (error) { onListenerError(error, "linkReady"); }
  }
}

/** Called whenever the link is ready on a session: every "open" after a time without it, and a move to a new session
 * (the phone page's switch between socket and HTTP). For what a new session does not know yet and the page does not
 * renew by itself (the Home Assistant interest). Returns the function that stops listening. */
export function onLinkReady(listener: () => void) {
  bind();
  readyListeners.add(listener);
  return () => { readyListeners.delete(listener); };
}

/** After a lost link came back the page asks `init` again: everything may have changed on the PC in the meantime. */
function reinit() {
  left = BURST;
  call("init").then((result) => { for (const l of [...reinitListeners]) l(result); }, () => undefined);
}
/** Gets the answer of the `init` that follows every reconnect; returns the function that stops listening. */
export function onReconnectInit(listener: (init: CommandResult<"init">) => void) {
  bind();
  reinitListeners.add(listener);
  return () => { reinitListeners.delete(listener); };
}

export const nativeAvailable = () => bind().ready();
/** Whether the link to the PC is there at this moment. */
export const linkOpen = () => linkState === "open";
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
  if (down(linkState)) return Promise.reject(new Error(LINK_LOST));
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
      resolve: keeping(method, args, resolve),
      reject,
      timer,
    });
    commandsLeft(1);
    transport.send({ id, method, args });
  });
}
/** Listens to a host event (commands.ts: Events, RemoteEvents, PreviewEvents); returns the function that stops listening. */
export function subscribe<E extends keyof AnyEvents>(name: E, listener: (value: AnyEvents[E]) => void) {
  bind();
  const set = listeners.get(name) ?? new Set();
  set.add(listener as (value: never) => void);
  listeners.set(name, set);
  return () => {
    set.delete(listener as (value: never) => void);
  };
}

// A phone or tablet for the component tests (happy-dom): the real deck and the real bridge over a link that goes away and
// comes back, as an iPhone's does whenever it sleeps or changes its network. The PC at its other end is a stand-in that says
// what the test tells it. Invented data only.
import { act, type ReactNode } from "react";
import { vi } from "vitest";
import { DeckProvider, useDeckStatus, useToastState } from "../DeckContext";
import { timeoutFor } from "../layoutRules";
import { defaultProfile, newWidget } from "../profile";
import { RemoteGate } from "../remote/RemoteWidgets";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { scopeNames, type Scope } from "../remote/scopes";
import { RemoteLinkContext } from "../remote/useLink";
import { setTransport, webviewTransport, type HostRequest, type TransportState } from "../transport";
import type { Profile, Widget } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { cleanup, render, settle } from "./dom";

/** What the PC says to a command: its answer, an error, nothing at all, or the link is gone before it says anything. */
export type Said = { result: unknown } | { error: string } | "silent" | "gone";
const nothing = () => undefined;
export const pc = {
  /** Told by the test; without a word of it the PC says `true`. */
  says: nothing as (method: string) => Said | undefined,
  /** The commands it was asked, in order (without init). */
  asked: [] as string[],
  profile: defaultProfile(),
  /** The live data the device gets with init. */
  snapshot: {} as Record<string, unknown>,
  link: nothing as (state: TransportState) => void,
  tell: nothing as (message: unknown) => void,
};
export const asked = (method: string) => pc.asked.filter((m) => m === method).length;

/** A new PC with an open link (beforeEach); the test's own clock starts at `now`, a card is 490 × 250 px. */
export function connect(now: number) {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(490);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(250);
  clearRefused();
  Object.assign(pc, { says: nothing, asked: [], profile: defaultProfile(), snapshot: {} });
  let hear: (message: unknown) => void = nothing, state: TransportState = "open";
  const listeners = new Set<(s: TransportState) => void>();
  /** As the device's transport (remote/httpTransport.ts): what is asked while the link is being built goes out once it is
   * open, unless the bridge has given up on it or the link goes away first. */
  let queue: { request: HostRequest; until: number }[] = [];
  pc.link = (next) => {
    state = next;
    if (next !== "open" && next !== "connecting") queue = [];
    for (const listener of [...listeners]) listener(next);
    if (next !== "open") return;
    const waited = queue.filter(({ until }) => until > Date.now());
    queue = [];
    for (const { request } of waited) send(request);
  };
  pc.tell = (message) => hear(message);
  const answer = ({ method }: HostRequest): Said => {
    if (method === "init") return { result: { profile: structuredClone(pc.profile), snapshot: structuredClone(pc.snapshot), requests: [], notifications: [], version: "9.9.9", app: null, profileError: null, profileRecovered: null } };
    pc.asked.push(method);
    return pc.says(method) ?? { result: true };
  };
  const send = (request: HostRequest) => {
    const said = answer(request);
    void Promise.resolve().then(() => { if (said === "gone") pc.link("closed"); else if (typeof said === "object") hear(structuredClone({ id: request.id, ...said })); });
  };
  setTransport({
    kind: "socket", ready: () => true, onMessage: (handler) => { hear = handler; },
    onState: (fn) => { listeners.add(fn); fn(state); return () => { listeners.delete(fn); }; },
    send: (request) => { if (state === "open") send(request); else queue.push({ request, until: Date.now() + timeoutFor(request.method) }); },
  }, "remote");
}
/** afterEach. No question goes on into the next test: none waits for the link, and the moment they were asked in is over
 * (askAgain.ts). */
export function disconnect() {
  cleanup();
  pc.link("open");
  vi.advanceTimersByTime(1);
  vi.useRealTimers();
  vi.restoreAllMocks();
  setTransport(webviewTransport(), "panel");
}

export const link = async (state: TransportState) => { await act(async () => { pc.link(state); }); await settle(); };
export const later = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await settle(); };
/** The person changed something on the PC: the device gets its profile anew. */
export const change = async (edit: (settings: Profile["settings"]) => void) => {
  edit(pc.profile.settings);
  await act(async () => { pc.tell({ event: "profile", data: { profile: structuredClone(pc.profile), layout: null } }); });
  await settle();
};

/** A phone that may do everything, with these data areas. */
function phone(scopes: readonly Scope[]): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier: "launch",
    lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
/** Nothing is drawn before the PC's first data, as on the device (App.tsx). */
const Page = ({ children }: { children: ReactNode }) => (useDeckStatus().ready ? children : null);
const Messages = () => useToastState().toasts.map((toast) => <p key={toast.id}>{toast.text}</p>);
/** `node` on the device's page, its messages below. */
export const show = async (node: ReactNode, scopes: readonly Scope[] = scopeNames) => {
  const current = phone(scopes);
  await render(<RemoteLinkContext.Provider value={current}><WidgetGateContext.Provider value={RemoteGate}><DeckProvider><Page>
    <div className="app"><div className="grid-stack-item-content">{node}</div></div>
  </Page><Messages /></DeckProvider></WidgetGateContext.Provider></RemoteLinkContext.Provider>, { strict: false });
  await settle();
};
export const card = (kind: Widget["kind"], config: Widget["config"] = {}) => {
  const widget: Widget = { ...newWidget(kind), id: `w-${kind}`, config };
  return <WidgetFrame widget={widget}><WidgetContent widget={widget} /></WidgetFrame>;
};
/** Everything the page says. */
export const said = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

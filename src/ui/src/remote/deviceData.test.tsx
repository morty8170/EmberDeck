// Notifications, Steam friends, AI usage limits and AI approvals on a phone or tablet (Android app plan, lane L8c). Each
// is live with its data area or right; the device asks the host itself (plain commands over its own connection, so the
// same works in Safari on an iPhone or iPad without the app), sends only the widget's id and handles, and never edits
// anything of the PC's profile. The host is a stand-in (fakeDeck); invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render, settle } from "../test/dom";
import { setTransport, webviewTransport } from "../transport";
import type { Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import type { Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

function fakeLink(scopes: Scope[] | null, rights: Partial<LinkState> = {}): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier: "control",
    name: "Demo-Pixel", haScripts: false, pcActions: false, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 3, config });
const onPhone = (w: Widget, scopes: Scope[] | null, rights: Partial<LinkState> = {}) => render(
  <RemoteLinkContext.Provider value={fakeLink(scopes, rights)}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame></WidgetGateContext.Provider>
  </RemoteLinkContext.Provider>);
const placeholder = () => document.querySelector<HTMLElement>(".remote-placeholder");
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method);
const remote = () => setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");

const notifications = [
  { id: "hA0000000000000001", source: "Hardware", title: "Akku fast leer: Maus", message: "Noch 5 %. Bald aufladen.", priority: "high", time: "2026-12-15T09:30:00.0000000+00:00", read: false },
  { id: "hA0000000000000002", source: null, title: null, message: null, priority: "normal", time: null, read: true },
  { id: "hA0000000000000003", source: "Codex", title: "Aufgabe beendet", message: null, priority: "normal", time: null, read: false },
  { id: "hA0000000000000004", source: "Windows", title: "Vierte", message: "Nicht mehr im Bild", priority: "normal", time: null, read: false },
];

beforeEach(() => {
  fakeDeck.reset();
  clearRefused();
  remote();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("notifications on a device (data area “Mitteilungen”)", () => {
  it("asks the host for its list with the widget's id only and shows the newest three", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "notifications.list" ? notifications : undefined));
    await onPhone(widget("notifications"), ["system", "notifications"]);
    await settle();
    expect(placeholder()).toBeNull();
    // Only the widget's id (the host checks it against the dashboard), quietly in the background.
    expect(calls("notifications.list")[0]).toEqual(["notifications.list", { widget: "w-notifications" }, { quiet: true }]);
    const rows = [...document.querySelectorAll(".notification-preview > div")];
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toBe("Akku fast leer: MausNoch 5 %. Bald aufladen.Hardware");
    expect(rows[0].querySelector(".status-dot.amber")).not.toBeNull();
    // A title the host kept on the PC (it carried a path or an address) still shows that something is there.
    expect(rows[1].textContent).toBe("Mitteilung am PC");
    expect(rows[2].textContent).toBe("Aufgabe beendetCodex");
    // Read-only: no button, nothing that deletes or marks.
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("is calm while the list is on its way and when there is none", async () => {
    let answer: (value: unknown) => void = () => undefined;
    fakeDeck.actions.run.mockImplementation((method: string) => (method === "notifications.list" ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve(undefined)));
    await onPhone(widget("notifications"), ["notifications"]);
    expect(document.body.textContent).toContain("Mitteilungen werden geladen …");
    answer([]);
    await settle();
    expect(document.body.textContent).toContain("Alles entspannt");
  });

  it("without the data area shows the way to it instead (R43), and asks nothing", async () => {
    await onPhone(widget("notifications"), ["system", "media"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Geräte & Layouts → „Demo-Pixel“ → Datenbereiche → Mitteilungen freigeben.");
    expect(calls("notifications.list")).toHaveLength(0);
  });

  it("on the panel keeps its own list and never asks for one", async () => {
    setTransport(webviewTransport(), "panel");
    await render(<WidgetContent widget={widget("notifications")} />);
    expect(calls("notifications.list")).toHaveLength(0);
    expect(document.body.textContent).toContain("Alles entspannt");
  });
});

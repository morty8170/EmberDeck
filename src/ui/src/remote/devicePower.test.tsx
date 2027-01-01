// The PC actions widget on a phone or tablet (ruling R42): live only with the device's own grant "PC-Aktionen" (and
// "Bedienen"); there it asks the same questions as on the panel (everything but "Bildschirme aus" first, the confirmation
// armed only after a moment), sends exactly the action and says that the PC got it. Without the grant it names the way to
// the switch on the PC (R43); the device centre's preview shows the tiles but never sends one. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { cleanup, render } from "../test/dom";
import { setTransport } from "../transport";
import type { Widget } from "../types";
import { confirmArmMs } from "../twoStep";
import { WidgetContent } from "../widgets";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { RemoteLinkContext } from "./useLink";

function fakeLink(rights: Partial<LinkState>): RemoteLink {
  const state: LinkState = { role: "remote", pcControl: null, discordControl: null, agentApprovals: null, state: "open", paired: true, pairing: false, compare: null, problem: null,
    scopes: ["system", "media"], secure: false, tier: "control", name: "Testgerät", haScripts: false, pcActions: true,
    lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null, ...rights };
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const power = (config: Widget["config"] = {}): Widget => ({ id: "w-power", kind: "power", x: 0, y: 0, w: 4, h: 2, config });
const onDevice = (rights: Partial<LinkState> = {}, widget = power()) => render(
  <RemoteLinkContext.Provider value={fakeLink(rights)}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={widget}><WidgetContent widget={widget} /></WidgetFrame></WidgetGateContext.Provider>
  </RemoteLinkContext.Provider>);
const role = (name: "remote" | "preview") => setTransport({ kind: name === "remote" ? "socket" : "preview", send: () => undefined, onMessage: () => undefined,
  ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, name);
const tile = (action: string) => document.querySelector<HTMLButtonElement>(`.power-${action}`)!;
const click = (element: Element) => act(async () => { (element as HTMLElement).click(); });
const dialogTitle = () => document.querySelector('[role="dialog"] h2')?.textContent ?? null;
const confirmButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent === label)!;
/** Past the moment in which a confirmation is not armed yet (ConfirmActions). */
const arm = () => act(async () => { vi.advanceTimersByTime(confirmArmMs); });
const sentActions = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "power.action").map(([, args]) => args);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  fakeDeck.reset();
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "power.action" ? true : undefined);
  clearRefused();
  role("remote");
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("PC actions on a device", () => {
  it("shows the tiles only with the grant and “Bedienen”, otherwise the way to it", async () => {
    await onDevice({ pcActions: false });
    expect(tile("lock")).toBeNull();
    expect(document.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → PC-Aktionen freigeben.");
    cleanup();
    await onDevice({ tier: "view", pcActions: true });
    expect(tile("lock")).toBeNull();
    expect(document.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Bedienen, PC-Aktionen freigeben.");
    cleanup();
    await onDevice();
    expect(document.querySelector(".remote-placeholder")).toBeNull();
    // The group of the panel: six tiles (hibernate only as a single tile).
    expect([...document.querySelectorAll(".deck-tile")].map((b) => b.className.match(/power-(\w+)/)?.[1])).toEqual(["lock", "sleep", "displayoff", "logoff", "restart", "shutdown"]);
  });

  it("ignores a hold started during the guard but accepts a new press once it is over", async () => {
    await onDevice();
    await click(tile("shutdown"));
    const button = confirmButton("Herunterfahren");
    await act(async () => { vi.advanceTimersByTime(confirmArmMs - 1); });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(button.getAttribute("aria-disabled")).toBe("false");
    await act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
    expect(sentActions()).toEqual([]);
    await click(button);
    expect(sentActions()).toEqual([{ action: "shutdown" }]);
  });

  it("asks first on the device as on the panel, then sends exactly the action and says so", async () => {
    await onDevice();
    await click(tile("restart"));
    expect(dialogTitle()).toBe("Neu starten?");
    expect(sentActions()).toEqual([]);
    // Not armed in the first moment: a tap that was meant for the tile does not confirm.
    await click(confirmButton("Neu starten"));
    expect(sentActions()).toEqual([]);
    await arm();
    await click(confirmButton("Neu starten"));
    expect(sentActions()).toEqual([{ action: "restart" }]);
    expect(dialogTitle()).toBeNull();
    expect(fakeDeck.actions.worked).toHaveBeenLastCalledWith("„Neu starten“ am PC ausgelöst.");
    // Cancelled: nothing goes out.
    await click(tile("shutdown"));
    expect(dialogTitle()).toBe("Herunterfahren?");
    await click(confirmButton("Abbrechen"));
    expect(dialogTitle()).toBeNull();
    // Locking asks too (as on the panel); "Bildschirme aus" runs at once.
    await click(tile("lock"));
    expect(dialogTitle()).toBe("Sperren?");
    await click(confirmButton("Abbrechen"));
    await click(tile("displayoff"));
    expect(sentActions()).toEqual([{ action: "restart" }, { action: "displayoff" }]);
  });

  it("asks first for a single tile too (hibernate), and says when Windows refused it", async () => {
    // Windows answers false (hibernate switched off): the device says so instead of nothing (review M1).
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "power.action" ? false : undefined);
    await onDevice({}, power({ powerAction: "hibernate" }));
    await click(tile("hibernate"));
    expect(dialogTitle()).toBe("Ruhezustand?");
    await arm();
    await click(confirmButton("Ruhezustand"));
    expect(sentActions()).toEqual([{ action: "hibernate" }]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Aktion fehlgeschlagen.");
    expect(fakeDeck.actions.worked).not.toHaveBeenCalled();
  });

  it("never sends from the device centre's preview", async () => {
    role("preview");
    await onDevice();
    await click(tile("displayoff"));
    await click(tile("restart"));
    await arm();
    await click(confirmButton("Neu starten"));
    expect(sentActions()).toEqual([]);
    expect([fakeDeck.actions.toast, fakeDeck.actions.worked].flatMap((said) => said.mock.calls)).toEqual([]);
  });
});

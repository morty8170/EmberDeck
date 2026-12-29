// The capture card on a phone or tablet and in the PC's picture of one (DeviceCapture.tsx): it asks for its own keys only, sends one
// tap at a time, never without the right, and says what became of it.
import { act } from "react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteGate } from "../remote/RemoteWidgets";
import { RemoteLinkContext } from "../remote/useLink";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, nameOf, render, settle } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { Widget } from "../types";
import { clearRefused, RefusalTextContext, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { WidgetContent } from "../widgets";
import type { DeviceCaptures } from "./captureTypes";

const LEFT = "screen:0123456789abcdef";
const widget = (captureKeys?: string[]): Widget => ({ id: "w-cap", kind: "capture", x: 0, y: 0, w: 6, h: 3, config: captureKeys ? { captureKeys } : {} });
const read = (more: Partial<DeviceCaptures> = {}): DeviceCaptures => ({ now: Date.now(), screens: { [LEFT]: { place: "left", number: 2 }, "screen:main": { place: "right", number: 1 } }, shots: "ok", clips: "ok", locked: false,
  replay: { state: "running", holds: 30, since: Date.now() - 60_000 }, ...more });
let answers: Record<string, (args: Record<string, unknown>) => unknown>;
const sent = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const refusal = (method: string) => `Für dieses Gerät nicht freigegeben – ${method}`;

async function show(card: Widget, role: HostRole = "remote", rights: Partial<LinkState> = {}) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.((args ?? {}) as Record<string, unknown>));
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(420);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(220);
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: false, tier: "control",
    name: "Demo", haScripts: false, pcActions: false, pcControl: true, discordControl: false, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
  await render(<RemoteLinkContext.Provider value={link}><RefusalTextContext.Provider value={refusal}><WidgetGateContext.Provider value={RemoteGate}>
    <div className="app" data-role="device"><div className="grid-stack-item-content"><div className="widget-body"><WidgetFrame widget={card}><WidgetContent widget={card} /></WidgetFrame></div></div></div>
  </WidgetGateContext.Provider></RefusalTextContext.Provider></RemoteLinkContext.Provider>);
  await settle();
}
const names = () => allByRole("button").map(nameOf);
const key = (text: string) => allByRole("button").find((b) => nameOf(b).includes(text))!;
const text = () => document.querySelector(".widget-body")?.textContent ?? "";
const status = () => document.querySelector("[role=status]")?.textContent;

beforeEach(() => { localStorage.clear(); clearRefused(); setLanguage("de"); answers = { "capture.read": () => read() }; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); asRole("panel"); });

describe("the capture card on a device", () => {
  it("has a tile for every key of the card, the area not among them, and names only its widget to the PC", async () => {
    await show(widget(["clip:30", "area", "screen:main", LEFT]));
    expect(names()).toEqual(["Screenshot von Monitor 2", "Screenshot von Monitor 1", "Letzte 30 s, Letzte 30 Sekunden speichern, Hebt 30 s auf"]);
    expect(sent("capture.read")[0]).toEqual({ widget: "w-cap" });
    expect(fakeDeck.actions.run.mock.calls.every((call) => ((call as unknown[])[2] as { quiet?: boolean } | undefined)?.quiet)).toBe(true);
    // One screen: where the picture goes instead of what everybody knows.
    cleanup();
    await show(widget(["screen:main"]));
    expect(text()).toContain("ScreenshotMonitor 1 am PC");
    cleanup();
    answers["capture.read"] = () => read({ screens: { "screen:main": { place: "only", number: 1 } } });
    await show(widget(["screen:main"]));
    expect(text()).toContain("ScreenshotAm PC");
  });

  it("sends exactly the tapped key, one at a time, and says that it was saved at the PC", async () => {
    let done!: (value: unknown) => void;
    answers["capture.shot"] = () => new Promise((resolve) => { done = resolve; });
    const buzz = vi.fn();
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { vibrate: buzz }));
    await show(widget(["screen:main", LEFT, "clip:30"]));
    await click(key("Monitor 1"));
    await click(key("Monitor 1"));
    await click(key("30 Sekunden"));
    expect([sent("capture.shot"), sent("capture.clip"), buzz.mock.calls]).toEqual([[{ widget: "w-cap", key: "screen:main" }], [], []]);
    await act(async () => { done({ ok: true }); });
    expect(nameOf(key("Monitor 1"))).toContain("Am PC gespeichert");
    expect([status(), buzz.mock.calls]).toEqual(["Am PC gespeichert", [[20]]]);
    answers["capture.clip"] = () => ({ ok: true, seconds: 30 });
    await click(key("30 Sekunden"));
    expect(sent("capture.clip")).toEqual([{ widget: "w-cap", seconds: 30 }]);
    vi.unstubAllGlobals();
  });

  it("has a key for a length of the person's own like for every other one", async () => {
    answers["capture.read"] = () => read({ replay: { state: "running", holds: 90, since: Date.now() - 60_000 } });
    answers["capture.clip"] = () => ({ ok: true, seconds: 45 });
    await show(widget(["screen:main", "clip:90", "clip:45"]));
    expect(names().slice(1)).toEqual(["Letzte 45 s, Letzte 45 Sekunden speichern, Hebt 45 s auf", "Letzte 1:30 Min, Letzte 90 Sekunden speichern, Erst 60 s"]);
    await click(key("45 Sekunden"));
    expect(sent("capture.clip")).toEqual([{ widget: "w-cap", seconds: 45 }]);
    expect(nameOf(key("45 Sekunden"))).toContain("Am PC gespeichert");
  });

  /** A screen reader hears what stands on the key, not a failure that is none. */
  it.each([["often", "Später wieder"], ["tooFast", "Einen Moment …"], ["notReady", "Einen Moment …"], ["slow", "Einen Moment …"], ["unsaved", "Hat nicht geklappt"], ["failed", "Hat nicht geklappt"]])("says for a screen reader what the key says: %s", async (error, words) => {
    await show(widget(["clip:30"]));
    answers["capture.clip"] = () => ({ ok: false, error });
    await click(key("30 Sekunden"));
    expect([status(), nameOf(key("30 Sekunden")).includes(words)]).toEqual([words, true]);
  });

  it("says why nothing was saved", async () => {
    await show(widget(["clip:30"]));
    answers["capture.clip"] = () => ({ ok: false, error: "unsaved" });
    await click(key("30 Sekunden"));
    expect(nameOf(key("30 Sekunden"))).toContain("Hat nicht geklappt");
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Nicht gespeichert. Am PC wartet noch eine Aufnahme.");
    // Refused, or no connection: the PC's own words came as a message already, the key stands as before.
    answers["capture.clip"] = () => undefined;
    await click(key("30 Sekunden"));
    expect(nameOf(key("30 Sekunden"))).toContain("Hebt 30 s auf");
  });

  it("switches nothing on and sends nothing while a key rests", async () => {
    answers["capture.read"] = () => read({ replay: { state: "off", holds: 30 } });
    await show(widget(["screen:main", "clip:30"]));
    await click(key("30 Sekunden"));
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Clips schaltest du am PC ein.");
    expect(key("30 Sekunden").getAttribute("aria-disabled")).toBe("true");
    expect(new Set(fakeDeck.actions.run.mock.calls.map(([method]) => method))).toEqual(new Set(["capture.read"]));
  });

  it("does not go on counting seconds nobody has confirmed", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    await show(widget(["clip:30"]));
    expect(text()).toContain("Hebt 30 s auf");
    answers["capture.read"] = () => undefined;
    await act(async () => { await vi.advanceTimersByTimeAsync(15_100); });
    expect(text()).toContain("PC antwortet nicht");
    expect(allByRole("button")).toEqual([]);
    answers["capture.read"] = () => read();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(text()).toContain("Hebt 30 s auf");
  });

  it("with an area only has nothing to tap and asks nobody", async () => {
    await show(widget(["area"]));
    expect(text()).toContain("Nur am PC");
    expect([allByRole("button"), sent("capture.read")]).toEqual([[], []]);
  });

  it("without the right shows the way to it, and the PC's picture of a device sends no capture", async () => {
    await show(widget(["screen:main"]), "remote", { pcControl: false });
    expect([document.querySelector(".even-tiles"), sent("capture.read")]).toEqual([null, []]);
    cleanup();
    await show(widget(["screen:main"]), "preview");
    expect(sent("capture.read")[0]).toEqual({ keys: ["screen:main"] });
    await click(key("Screenshot"));
    expect(sent("capture.shot")).toEqual([]);
  });

  it("uses only the three commands a device has", () => {
    const code = readFileSync("src/capture/DeviceCapture.tsx", "utf8");
    expect([...new Set([...code.matchAll(/run\("([\w.]+)"/g)].map(([, method]) => method))].sort()).toEqual(["capture.clip", "capture.read", "capture.shot"]);
  });
});

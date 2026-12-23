// "PC-Steuerung" on a phone or tablet (lane L8a of the Android app plan): with the device's right the kitchen timer,
// "Nicht stören", OLED protection, the brightness of the PC's monitors, the power plan and the window switcher work on the
// device as on the PC. The device names its widget and the session's handles only (the PC takes everything else from its
// profile), rings itself for a timer it shows – visibly, a tone only where the browser allows it (Safari: after a touch) –
// and never depends on the Android app's bridge. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { forgetTimers } from "../kitchenTimer";
import { defaultProfile } from "../profile";
import { emptySnapshot, normalizeSnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { setTransport } from "../transport";
import type { Monitor, Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { MicTile } from "../widgets/Controls";
import { clearRefused, RefusalTextContext, WidgetFrame } from "../widgetContext";
import type { LinkState, RemoteLink } from "./remoteLink";
import { rightFor, supportOf, widgetAvailability } from "./remoteSupport";
import { defaultScopes } from "./scopes";
import { RemoteLinkContext } from "./useLink";

const NOW = new Date(2026, 11, 16, 18, 0, 0).getTime();
const widget = (kind: WidgetKind, config: Widget["config"] = {}, id = `w-${kind}`): Widget => ({ id, kind, x: 0, y: 0, w: 4, h: 3, config });
const role = (name: "remote" | "preview" | "panel") => setTransport({ kind: name === "remote" ? "socket" : name === "preview" ? "preview" : "webview",
  send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, name);
const show = (w: Widget) => render(<WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame>);
/** The device's rights as its ready frame says them, and the refusal text the phone page words (grants.ts). */
function link(rights: Partial<LinkState>): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: [...defaultScopes], secure: false,
    tier: "control", name: "Demo-Pixel", haScripts: false, pcActions: false, pcControl: true, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const refusalText = (method: string) => `Für dieses Gerät nicht freigegeben – ${method}`;
const showWith = (w: Widget, rights: Partial<LinkState>) => render(
  <RemoteLinkContext.Provider value={link(rights)}><RefusalTextContext.Provider value={refusalText}>
    <WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame>
  </RefusalTextContext.Provider></RemoteLinkContext.Provider>);
const sent = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const advance = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
/** What the host answers, per command (each test sets its own). */
let answers: Record<string, (args: Record<string, unknown>) => unknown>;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  fakeDeck.reset();
  answers = {};
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.((args ?? {}) as Record<string, unknown>));
  forgetTimers();
  clearRefused();
  role("remote");
});
afterEach(() => { cleanup(); vi.useRealTimers(); role("panel"); });

describe("the right “PC-Steuerung” on a device", () => {
  it("makes the PC's control widgets live, the window switcher with the data area “Fenster” only", () => {
    for (const kind of ["controls", "oled", "dnd", "timer", "windows", "powerplan"] as const) {
      expect([kind, rightFor(widget(kind))]).toEqual([kind, "pcControl"]);
      expect([kind, widgetAvailability(widget(kind), [...defaultScopes, "windows"], { pcControl: false, launch: true, pcActions: true })]).toEqual([kind, "not-shared"]);
      expect([kind, widgetAvailability(widget(kind), [...defaultScopes, "windows"], { pcControl: true })]).toEqual([kind, "live"]);
    }
    expect(widgetAvailability(widget("windows"), defaultScopes, { pcControl: true })).toBe("not-shared");
    expect(widgetAvailability(widget("powerplan"), ["media"], { pcControl: true })).toBe("not-shared");
    // Moving windows stays on the PC; the sleep timer keeps its own entry (tier "Bedienen", data area media).
    expect(supportOf(widget("windows"), { pcControl: true })).toMatchObject({ commands: ["windows.list", "windows.focus"] });
    expect(supportOf(widget("timer", { timerMode: "sleep" }), { pcControl: true })).toMatchObject({ scopes: ["media"] });
  });
});

describe("the kitchen timer on a device", () => {
  const timer = widget("timer", { timerDnd: true }, "w-timer");
  const state = (over: Record<string, unknown> = {}) => ({ duration: 60, end: null, remaining: 60, dndSet: false, rang: null, ...over });
  const phase = () => document.querySelector(".timer-stage")?.getAttribute("data-phase");

  it("shows the PC's timer and sends only its widget, the length or the minutes", async () => {
    answers["timer.read"] = () => ({ now: NOW, timers: { "w-timer": state({ duration: 300, remaining: 300 }) } });
    answers["timer.start"] = () => ({ now: NOW, timers: { "w-timer": state({ duration: 300, end: NOW + 300_000, remaining: 300 }) } });
    await showWith(timer, {});
    expect(document.body.textContent).toContain("5:00");
    await click(getByRole("button", "Timer starten"));
    // Not the id, not "Nicht stören": the PC takes both from its own profile.
    expect(sent("timer.start")).toEqual([{ widget: "w-timer" }]);
    expect(document.body.textContent).toContain("Läuft");
    await click(getByRole("button", "+1 min"));
    await click(getByRole("button", "Zurücksetzen"));
    expect(sent("timer.extend")).toEqual([{ widget: "w-timer", minutes: 1 }]);
    expect(sent("timer.reset")).toEqual([{ widget: "w-timer" }]);
  });

  it("follows the PC's clock, not its own", async () => {
    // The device's clock is 90 s behind the PC: the PC's 60 s still show as 60 s.
    answers["timer.read"] = () => ({ now: NOW + 90_000, timers: { "w-timer": state({ end: NOW + 90_000 + 60_000 }) } });
    await show(timer);
    expect(document.body.textContent).toContain("1:00");
  });

  it("rings itself, visibly and once, when the timer it shows runs out – without the Android app or a tone", async () => {
    expect((globalThis as { EmberDeckApp?: unknown }).EmberDeckApp).toBeUndefined();
    answers["timer.read"] = () => ({ now: NOW, timers: { "w-timer": state({ end: NOW + 2000 }) } });
    await show(timer);
    expect(document.body.textContent).toContain("0:02");
    // The PC resets it after it rang (rang ≈ its end): the next read must not ring a second time.
    answers["timer.read"] = () => ({ now: Date.now(), timers: { "w-timer": state({ rang: NOW + 2050 }) } });
    await advance(2100);
    await settle();
    expect(phase()).toBe("ringing");
    expect(getByRole("alert").textContent).toBe("Abgelaufen");
    expect(fakeDeck.actions.toast.mock.calls.filter(([text]) => text === "Timer abgelaufen")).toHaveLength(1);
    await advance(3100);
    await settle();
    expect(fakeDeck.actions.toast.mock.calls.filter(([text]) => text === "Timer abgelaufen")).toHaveLength(1);
    // A touch ends the alarm.
    await click(getByRole("button", "Alarm beenden"));
    expect(phase()).toBe("ready");
    expect(queryByRole("alert")).toBeNull();
    expect(sent("timer.start")).toEqual([]);
  });

  it("rings when the PC rang while it was shown, never for an older ring", async () => {
    answers["timer.read"] = () => ({ now: NOW, timers: { "w-timer": state({ rang: NOW - 600_000 }) } });
    await show(timer);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    answers["timer.read"] = () => ({ now: Date.now(), timers: { "w-timer": state({ rang: Date.now() }) } });
    await advance(3000);
    await settle();
    expect(fakeDeck.actions.toast.mock.calls.filter(([text]) => text === "Timer abgelaufen")).toHaveLength(1);
  });

  it("counts “while shown” from the PC's clock of its first answer, not its own", async () => {
    // The PC's clock is 90 s ahead; the timer rang there 30 s before this page first heard from the PC: old news. On the
    // device's own clock that ring would lie after the page opened.
    answers["timer.read"] = () => ({ now: NOW + 90_000, timers: { "w-timer": state({ rang: NOW + 60_000 }) } });
    await show(timer);
    await advance(3100);
    await settle();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    // A ring after that first answer is news.
    answers["timer.read"] = () => ({ now: NOW + 96_000, timers: { "w-timer": state({ rang: NOW + 95_000 }) } });
    await advance(3000);
    await settle();
    expect(fakeDeck.actions.toast.mock.calls.filter(([text]) => text === "Timer abgelaufen")).toHaveLength(1);
  });

  it("never rings in the device centre's preview", async () => {
    role("preview");
    answers["timer.read"] = () => ({ now: NOW, timers: { "w-timer": state({ end: NOW + 1000 }) } });
    await show(timer);
    await advance(1500);
    // At 0:00 until the PC's next answer, without an alarm.
    expect(phase()).toBe("running");
    expect(queryByRole("alert")).toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the PC controls on a device", () => {
  const displays = { monitors: [{ id: "hA", label: "Display 1", primary: true, panel: false }, { id: "hB", label: "Display 2", primary: false, panel: false },
    { id: "hP", label: "Display 3", primary: false, panel: true }], oledActive: false, oledTarget: "hB" };

  it("asks the PC for “Nicht stören” and shows it until the PC's profile answers", async () => {
    answers["dnd.set"] = () => true;
    await showWith(widget("dnd", {}, "w-dnd"), {});
    expect(getByRole("button", /Nicht stören/).getAttribute("aria-pressed")).toBe("false");
    await click(getByRole("button", /Nicht stören/));
    expect(sent("dnd.set")).toEqual([{ widget: "w-dnd", on: true }]);
    expect(getByRole("button", /Nicht stören/).getAttribute("aria-pressed")).toBe("true");
    // The PC never confirmed it (no profile came): the tile shows what the PC has again.
    await advance(8100);
    expect(getByRole("button", /Nicht stören/).getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps “Nicht stören” still and names the way without the right, and in the preview sends nothing", async () => {
    // The phone page hides the card without the right; a right taken away meanwhile meets the tile itself.
    await showWith(widget("dnd", {}, "w-dnd"), { pcControl: false });
    await click(getByRole("button", /Nicht stören/));
    expect(getByRole("button", /Nicht stören/).getAttribute("aria-pressed")).toBe("false");
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusalText("dnd.set"));
    cleanup();
    fakeDeck.actions.toast.mockClear();
    role("preview");
    await show(widget("dnd", {}, "w-dnd"));
    await click(getByRole("button", /Nicht stören/));
    expect(getByRole("button", /Nicht stören/).getAttribute("aria-pressed")).toBe("false");
    expect(sent("dnd.set")).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("switches the microphone only with “Bedienen”: no flip, the way to the right instead", async () => {
    fakeDeck.reset({ snapshot: normalizeSnapshot({ audio: { devices: [{ id: "mic-1", name: "Testmikrofon", flow: "Capture", active: true, volume: 1, mute: false }], sessions: [] } } as unknown as Partial<Snapshot>) });
    const tile = (tier: LinkState["tier"]) => <RemoteLinkContext.Provider value={link({ tier })}><RefusalTextContext.Provider value={refusalText}>
      <MicTile /></RefusalTextContext.Provider></RemoteLinkContext.Provider>;
    await render(tile("view"));
    await click(getByRole("button", "Mikrofon, Offen"));
    expect(getByRole("button", "Mikrofon, Offen").getAttribute("aria-pressed")).toBe("false");
    expect(sent("audio.set")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusalText("audio.set"));
    cleanup();
    role("preview");
    await render(tile("control"));
    await click(getByRole("button", "Mikrofon, Offen"));
    expect(getByRole("button", "Mikrofon, Offen").getAttribute("aria-pressed")).toBe("false");
    expect(sent("audio.set")).toEqual([]);
    cleanup();
    role("remote");
    fakeDeck.actions.run.mockImplementation(async () => true);
    await render(tile("control"));
    await click(getByRole("button", "Mikrofon, Offen"));
    expect(getByRole("button", "Mikrofon, Stumm").getAttribute("aria-pressed")).toBe("true");
    expect(sent("audio.set")).toEqual([{ deviceId: "mic-1", mute: true }]);
  });

  it("switches the OLED cover with the PC's own monitor and key, and shows where", async () => {
    answers["display.list"] = () => displays;
    answers["oled.toggle"] = () => true;
    await show(widget("oled", { hotkey: 75 }, "w-oled"));
    expect(sent("display.list")).toContainEqual({ widget: "w-oled" });
    expect(document.body.textContent).toContain("Display 2");
    // The emergency key belongs to the PC's keyboard: not shown on the phone.
    expect(document.body.textContent).not.toContain("Notfalltaste");
    await click(getByRole("button", /OLED-Schutz/));
    expect(sent("oled.toggle")).toEqual([{ widget: "w-oled" }]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("OLED-Schutz am PC eingeschaltet.");
  });

  it("sets each monitor's brightness by its handle", async () => {
    answers["display.list"] = () => displays;
    answers["display.brightness"] = (args) => (typeof args.value === "number" ? args.value : args.id === "hB" ? null : 40);
    await show(widget("controls", { controlTiles: ["brightness"] }, "w-controls"));
    expect(sent("display.brightness")).toContainEqual({ widget: "w-controls", id: "hA" });
    expect(getByRole("button", /^Helligkeit 40 %/)).toBeTruthy();
    await click(getByRole("button", /^Helligkeit 40 %/));
    // One slider per monitor, the main one first; a monitor without DDC/CI says so.
    expect(getByRole("slider", "Helligkeit von Display 1 · Hauptmonitor").getAttribute("aria-valuenow")).toBe("40");
    expect(getByRole("group", "Display 2").textContent).toContain("Dieser Monitor lässt die Helligkeit nicht per DDC/CI einstellen.");
    expect(queryByRole("slider", "Helligkeit von Display 2")).toBeNull();
    expect(queryByRole("button", "Display 2 erhöhen")).toBeNull();
    expect(getByRole("group", "Display 3 · EmberDeck")).toBeTruthy();
    await click(getByRole("button", "Display 1 · Hauptmonitor erhöhen"));
    expect(sent("display.brightness")).toContainEqual({ widget: "w-controls", id: "hA", value: 50 });
    expect(sent("display.brightness").filter((args) => (args as { id: string }).id === "hB" && "value" in (args as object))).toEqual([]);
  });

  it("reads the brightness again while the tile shows", async () => {
    answers["display.list"] = () => displays;
    let level = 40;
    answers["display.brightness"] = (args) => (typeof args.value === "number" ? args.value : args.id === "hA" ? level : null);
    await show(widget("controls", { controlTiles: ["brightness"] }, "w-controls"));
    expect(getByRole("button", /^Helligkeit 40 %/)).toBeTruthy();
    // Changed at the PC (or with the monitor's own buttons): the tile follows within the monitor list's cadence.
    level = 65;
    await advance(5000);
    await settle();
    expect(getByRole("button", /^Helligkeit 65 %/)).toBeTruthy();
  });

  it("shows the PC actions among the tiles unavailable without “PC-Aktionen”, and says where to allow them", async () => {
    const controls = widget("controls", { controlTiles: ["lock", "restart", "dnd"] }, "w-controls");
    await showWith(controls, { pcActions: false });
    const lock = getByRole("button", /^Sperren/);
    expect(lock.getAttribute("aria-disabled")).toBe("true");
    expect(lock.textContent).toContain("Nicht freigegeben");
    await click(lock);
    // No question that would end in a refusal: only the way to the grant, and nothing goes to the PC.
    expect(queryByRole("dialog")).toBeNull();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Für dieses Gerät nicht freigegeben – power.action");
    expect(sent("power.action")).toEqual([]);
    // "Nicht stören" of the same card works with "PC-Steuerung".
    expect(getByRole("button", /Nicht stören/).getAttribute("aria-disabled")).toBeNull();
    cleanup();
    // With the grant the tiles ask first, as on the panel.
    await showWith(controls, { pcActions: true });
    expect(getByRole("button", /^Sperren/).getAttribute("aria-disabled")).toBeNull();
    await click(getByRole("button", /^Sperren/));
    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe("Sperren?");
  });

  it("switches the power plan by its handle", async () => {
    const snapshot: Snapshot = { ...emptySnapshot, powerPlan: { active: "p1", plans: [{ id: "p1", name: "Ausbalanciert", builtIn: true }, { id: "p2", name: "Leise", builtIn: false }] } } as Snapshot;
    fakeDeck.reset({ snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.((args ?? {}) as Record<string, unknown>));
    await showWith(widget("powerplan", {}, "w-plan"), {});
    await click(getByRole("radio", "Leise"));
    expect(sent("power.setPlan")).toEqual([{ widget: "w-plan", id: "p2" }]);
  });
});

describe("the window switcher on a device", () => {
  it("brings a window forward by its handle and never offers to move it", async () => {
    const monitors: Monitor[] = [{ id: "M1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1920, height: 1080 }];
    fakeDeck.reset({ snapshot: { ...emptySnapshot, monitors } as Snapshot, profile: defaultProfile() });
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.((args ?? {}) as Record<string, unknown>));
    answers["windows.list"] = () => [{ id: "hW1", title: "Bericht", process: "editor", minimized: false, icon: null }];
    answers["windows.focus"] = () => true;
    const sizes = [vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320), vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(180)];
    try {
      await showWith(widget("windows", {}, "w-windows"), {});
      await settle();
      await click(getByRole("button", "Bericht nach vorne holen. Editor"));
      expect(sent("windows.focus")).toEqual([{ widget: "w-windows", id: "hW1" }]);
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith("„Bericht“ am PC nach vorne geholt.");
      expect(queryByRole("button", /maximieren/)).toBeNull();
    } finally { for (const size of sizes) size.mockRestore(); }
  });
});

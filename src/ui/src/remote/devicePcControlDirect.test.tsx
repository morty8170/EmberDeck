// The PC controls with the direct controls (lane L9p): on a phone the brightness is dragged on its tile, "Nicht stören"
// and the OLED protection switch with a tap, a tap on the power plan goes to the next one (its name stays visible) and a
// long press lists them all, the PC actions keep their question and what does not fit a card becomes "+N" with a sheet.
// The PC's panel is unchanged, a tablet card with room keeps the normal controls, a tablet card too small switches
// (safety net), the rights are checked before anything is sent and the preview never sends. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { cssRules } from "../test/cssRules";
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, RefusalTextContext, WidgetFrame } from "../widgetContext";

const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 3, config });
const displays = { monitors: [{ id: "hA", label: "Display 1", primary: true, panel: false }, { id: "hB", label: "Display 2", primary: false, panel: false }],
  oledActive: false, oledTarget: "hB" };
const plans = { active: "p1", plans: [{ id: "p1", name: "Ausbalanciert", builtIn: true }, { id: "p2", name: "Leise", builtIn: false }, { id: "p3", name: "Höchstleistung", builtIn: true }] };
const link = (rights: Partial<LinkState>): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: false, tier: "control",
    name: "Demo-Pixel", haScripts: false, pcActions: true, pcControl: true, discordControl: false, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const refusal = (method: string) => `Für dieses Gerät nicht freigegeben – ${method}`;
let answers: Record<string, (args: Record<string, unknown>) => unknown>;

/** `w` in a card of `width` × `height` px on the panel or a device with a layout of `form`. */
async function show(w: Widget, { role = "remote", form = "phone", width = 150, height = 100, rights = {}, controlMode, extra = {}, noLink = false }:
  { role?: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number; rights?: Partial<LinkState>; controlMode?: DeviceLayout["controlMode"];
    extra?: Partial<Snapshot>; noLink?: boolean } = {}) {
  asRole(role);
  const profile = defaultProfile();
  if (role !== "panel") profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, powerPlan: plans, ...extra } as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.((args ?? {}) as Record<string, unknown>));
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={role === "panel" || noLink ? null : link(rights)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : refusal}>
      <div className="app"><div className="grid-stack-item-content"><WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame></div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
  await settle();
}
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const sent = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const sets = (method: string, key: string) => sent(method).filter((args) => key in (args as object));
const touch = (el: Element, type: string, x: number, y: number) => act(async () => {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 3, isPrimary: true, pointerType: "touch", button: 0 }));
});
const hold = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
const noDirect = () => {
  expect(card().dataset.controlStyle).toBeUndefined();
  expect(document.querySelector(".direct-level, .direct-plan, .direct-tiles, .plus-chip")).toBeNull();
  expect(document.querySelector(".hint-chip")).toBeNull();
};

beforeEach(() => {
  localStorage.clear();
  clearRefused();
  answers = { "display.list": () => displays, "display.brightness": (args) => (typeof args.value === "number" ? args.value : 40),
    "dnd.set": () => true, "oled.toggle": () => true, "power.setPlan": (args) => ({ ...plans, active: args.id }), "power.action": () => true };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); asRole("panel"); });

describe("the PC controls on the PC's panel", () => {
  it("are unchanged: no mark on the card, no dragged value, no \"+N\", the tiles as before", async () => {
    for (const w of [widget("controls", { controlTiles: ["brightness", "dnd", "powerplan", "oled"] }), widget("dnd"), widget("oled"), widget("powerplan"), widget("power")]) {
      await show(w, { role: "panel", width: 160, height: 120 });
      noDirect();
      expect(allByRole("slider")).toEqual([]);
      cleanup();
    }
  });
});

describe("the brightness with the direct controls on a phone", () => {
  const controls = widget("controls", { controlTiles: ["brightness"] });

  it("is dragged on the tile: up raises the main monitor's brightness, sent on release", async () => {
    await show(controls);
    expect(card().dataset.controlStyle).toBe("direct");
    const slider = getByRole("slider", "Helligkeit von Display 1");
    expect(slider.getAttribute("aria-valuenow")).toBe("40");
    const tile = document.querySelector<HTMLElement>(".direct-level")!;
    vi.spyOn(tile, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, toJSON: () => ({}) } as DOMRect);
    await touch(tile, "pointerdown", 50, 80);
    await touch(tile, "pointermove", 50, 60);
    await touch(tile, "pointermove", 50, 50);
    expect(sets("display.brightness", "value")).toEqual([]);
    await touch(tile, "pointerup", 50, 50);
    expect(sets("display.brightness", "value")).toEqual([{ widget: "w-controls", id: "hA", value: 70 }]);
  });

  it("follows the monitor's real level after a change from either side (the PC's own buttons, a second device)", async () => {
    let real = 40;
    answers["display.brightness"] = (args) => (typeof args.value === "number" ? (real = args.value) : real);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await show(controls);
    const slider = getByRole("slider", "Helligkeit von Display 1");
    expect(slider.getAttribute("aria-valuenow")).toBe("40");
    await act(async () => { slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(getByRole("slider", "Helligkeit von Display 1").getAttribute("aria-valuenow")).toBe("45");
    real = 20; // changed on the PC meanwhile
    await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
    expect(getByRole("slider", "Helligkeit von Display 1").getAttribute("aria-valuenow")).toBe("20");
  });

  it("keeps the keys of a real slider and opens every monitor with a tap", async () => {
    await show(controls);
    const slider = getByRole("slider", "Helligkeit von Display 1");
    await act(async () => { slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(sets("display.brightness", "value")).toEqual([{ widget: "w-controls", id: "hA", value: 45 }]);
    await click(getByRole("button", /^Helligkeit .*für jeden Monitor einstellen/));
    expect(getByRole("dialog", "Helligkeit")).toBeTruthy();
  });

  it("says where to allow it instead of sending without “PC-Steuerung”", async () => {
    await show(controls, { rights: { pcControl: false } });
    const slider = getByRole("slider", "Helligkeit von Display 1");
    await act(async () => { slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(sets("display.brightness", "value")).toEqual([]);
    expect(fakeDeck.actions.toast.mock.calls).toEqual([[refusal("display.brightness")]]);
  });

  it("says it as soon as the drag starts, and the fill does not move without the right", async () => {
    await show(controls, { rights: { pcControl: false } });
    const tile = document.querySelector<HTMLElement>(".direct-level")!;
    vi.spyOn(tile, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, toJSON: () => ({}) } as DOMRect);
    await touch(tile, "pointerdown", 50, 80);
    await touch(tile, "pointermove", 50, 60);
    await touch(tile, "pointermove", 50, 40);
    // Before the finger is lifted: once, not per step.
    expect(fakeDeck.actions.toast.mock.calls).toEqual([[refusal("display.brightness")]]);
    expect(tile.style.getPropertyValue("--level")).toBe("40%");
    await touch(tile, "pointerup", 50, 40);
    expect(sets("display.brightness", "value")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(1);
  });

  it("reads the brightness once per round while the \"+N\" sheet shows the same tile", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await show(widget("controls", { controlTiles: ["brightness", "dnd", "powerplan", "oled", "mic", "lock"] }), { width: 160, height: 140 });
    await click(getByRole("button", "3 weitere anzeigen"));
    fakeDeck.actions.run.mockClear();
    await act(async () => { vi.advanceTimersByTime(5000); });
    await settle();
    // The tile under the sheet rests; the one in the sheet reads (no second DDC/CI request, no second monitor list).
    expect(sent("display.brightness").filter((args) => !("value" in (args as object)))).toEqual([{ widget: "w-controls", id: "hA" }]);
    expect(sent("display.list")).toHaveLength(2); // the sheet's brightness and OLED tiles, not the card's
  });

  it("never sends from the device centre's preview", async () => {
    await show(controls, { role: "preview" });
    const slider = getByRole("slider", "Helligkeit von Display 1");
    await act(async () => { slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(sets("display.brightness", "value")).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the volume in the PC controls with the direct controls on a phone", () => {
  const controls = widget("controls", { controlTiles: ["volume"] });
  const audio = (mute: boolean) => ({ audio: { devices: [{ id: "spk", name: "Lautsprecher", flow: "Render", active: true, volume: 0.6, mute }] } } as unknown as Partial<Snapshot>);
  const up = async () => {
    const slider = getByRole("slider", "Lautstärke");
    await act(async () => { slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
  };

  it("is dragged on the tile and sets the default output (tier „Bedienen“)", async () => {
    await show(controls, { extra: audio(false) });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-valuenow")).toBe("60");
    const tile = document.querySelector<HTMLElement>(".direct-level")!;
    vi.spyOn(tile, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, toJSON: () => ({}) } as DOMRect);
    await touch(tile, "pointerdown", 50, 80);
    await touch(tile, "pointermove", 50, 60);
    await touch(tile, "pointermove", 50, 50);
    await touch(tile, "pointerup", 50, 50);
    expect(sent("audio.set")).toEqual([{ deviceId: "spk", volume: 0.9 }]);
    // Until Windows answers, the tile keeps the new level.
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-valuenow")).toBe("90");
  });

  it("unmutes a muted output as Windows does", async () => {
    await show(controls, { extra: audio(true) });
    await up();
    expect(sent("audio.set")).toEqual([{ deviceId: "spk", volume: 0.65, mute: false }]);
  });

  it("says where to allow it on a device that may only look, or whose rights are not known yet", async () => {
    await show(controls, { extra: audio(false), rights: { tier: "view" } });
    await up();
    expect(sent("audio.set")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusal("audio.set"));
    cleanup();
    await show(controls, { extra: audio(false), noLink: true });
    await up();
    expect(sent("audio.set")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusal("audio.set"));
  });

  it("never sends from the device centre's preview", async () => {
    await show(controls, { role: "preview", extra: audio(false) });
    await up();
    expect(sent("audio.set")).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("„Nicht stören“ and the OLED protection with the direct controls", () => {
  it("switch with a tap, the card says it uses the direct controls", async () => {
    await show(widget("dnd"), { width: 150, height: 150 });
    expect(card().dataset.controlStyle).toBe("direct");
    await click(getByRole("button", /Nicht stören/));
    expect(sent("dnd.set")).toEqual([{ widget: "w-dnd", on: true }]);
    expect(getByRole("button", /Nicht stören/).getAttribute("aria-pressed")).toBe("true");
    cleanup();
    await show(widget("oled"), { width: 150, height: 150 });
    expect(card().dataset.controlStyle).toBe("direct");
    await click(getByRole("button", /OLED-Schutz/));
    expect(sent("oled.toggle")).toEqual([{ widget: "w-oled" }]);
  });

  it("say where to allow them without “PC-Steuerung”, and the preview never sends", async () => {
    await show(widget("dnd"), { width: 150, height: 150, rights: { pcControl: false } });
    await click(getByRole("button", /Nicht stören/));
    expect(sent("dnd.set")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusal("dnd.set"));
    expect(getByRole("button", /Nicht stören/).getAttribute("aria-pressed")).toBe("false");
    cleanup();
    await show(widget("oled"), { width: 150, height: 150, rights: { pcControl: false } });
    await click(getByRole("button", /OLED-Schutz/));
    expect(sent("oled.toggle")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusal("oled.toggle"));
    cleanup();
    await show(widget("dnd"), { role: "preview", width: 150, height: 150 });
    await click(getByRole("button", /Nicht stören/));
    expect(sent("dnd.set")).toEqual([]);
  });

  it("keep the normal tile on a tablet card with room (and the normal tile sends as before)", async () => {
    await show(widget("dnd"), { form: "tablet", width: 300, height: 200 });
    expect(card().dataset.controlStyle).toBe("normal");
    await click(getByRole("button", /Nicht stören/));
    expect(sent("dnd.set")).toEqual([{ widget: "w-dnd", on: true }]);
  });
});

describe("the power plan with the direct controls", () => {
  it("goes to the next plan with a tap, its name visible", async () => {
    await show(widget("powerplan"), { width: 110, height: 70 });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(queryByRole("radio")).toBeNull();
    const next = getByRole("button", "Energieplan: Ausbalanciert. Zum nächsten wechseln");
    expect(next.textContent).toContain("Ausbalanciert");
    await click(next);
    expect(sent("power.setPlan")).toEqual([{ widget: "w-powerplan", id: "p2" }]);
    expect(getByRole("button", "Energieplan: Leise. Zum nächsten wechseln").textContent).toContain("Leise");
  });

  it("lists every plan on a long press and with its own button", async () => {
    await show(widget("powerplan"), { width: 110, height: 70 });
    await hold(document.querySelector(".direct-plan")!);
    expect(getByRole("dialog", "Energiesparplan")).toBeTruthy();
    expect(allByRole("radio").map((r) => r.textContent)).toEqual(["Ausbalanciert", "Leise", "Höchstleistung"]);
    await click(getByRole("radio", "Höchstleistung"));
    expect(sent("power.setPlan")).toEqual([{ widget: "w-powerplan", id: "p3" }]);
    expect(queryByRole("dialog")).toBeNull();
    await click(getByRole("button", "Alle Energiepläne"));
    expect(getByRole("dialog", "Energiesparplan")).toBeTruthy();
  });

  it("opens the list with a tap when the card has only one plan to choose (never a tap that does nothing)", async () => {
    await show(widget("powerplan", { powerPlans: ["p1"] }), { width: 110, height: 70 });
    await click(getByRole("button", "Energieplan: Ausbalanciert. Alle Energiepläne zeigen"));
    expect(getByRole("dialog", "Energiesparplan")).toBeTruthy();
    expect(sent("power.setPlan")).toEqual([]);
  });

  it("says where to allow it without “PC-Steuerung”", async () => {
    await show(widget("powerplan"), { width: 110, height: 70, rights: { pcControl: false } });
    await click(getByRole("button", /Zum nächsten wechseln/));
    expect(sent("power.setPlan")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(refusal("power.setPlan"));
  });

  it("keeps the list on a tablet card with room", async () => {
    await show(widget("powerplan"), { form: "tablet", width: 320, height: 200 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(allByRole("radio")).toHaveLength(3);
  });
});

describe("the PC actions with the direct controls", () => {
  it("show what fits, \"+N\" opens all of them, and restarting still asks first", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await show(widget("power"), { width: 160, height: 140 });
    expect(card().dataset.controlStyle).toBe("direct");
    // 2 × 2 places of 64 px: three tiles and "+3".
    expect(document.querySelectorAll(".direct-tiles .deck-tile")).toHaveLength(3);
    await click(getByRole("button", "3 weitere anzeigen"));
    const sheet = getByRole("dialog", "PC-Aktionen");
    expect(sheet.querySelectorAll(".deck-tile")).toHaveLength(6);
    await click(sheet.querySelector(".power-restart")!);
    // The question lies over the sheet; nothing is sent before it is answered.
    expect(getByRole("dialog", "Neu starten?")).toBeTruthy();
    expect(sent("power.action")).toEqual([]);
  });

  it("show finger-high tiles in a flat card instead of \"+6\" alone (fit fix FF4)", async () => {
    // Phone fit bench: a PC actions card 776 × 56 px (a phone turned in a browser) showed only "+6" at zoom .7 – no row of
    // 64 px places fits 44 px. A box lower than one place gets rows of 44 px (icons; the names stay the tiles' names).
    await show(widget("power"), { width: 776, height: 44 });
    expect(document.querySelectorAll(".direct-tiles .deck-tile")).toHaveLength(6);
    expect(queryByRole("button", /weitere anzeigen/)).toBeNull();
    cleanup();
    // Narrow and flat: one tile beside "+5".
    await show(widget("power"), { width: 107, height: 44 });
    expect(document.querySelectorAll(".direct-tiles .deck-tile")).toHaveLength(1);
    expect(getByRole("button", "5 weitere anzeigen")).toBeTruthy();
    // The flat card's body gives its padding to the tiles (the device's flat-card rule took 20 px of the 56).
    const rules = cssRules(readFileSync(join(__dirname, "../widgets/pcControlDirect.css"), "utf8"));
    const flat = rules.filter((r) => r.context.some((c) => /deck-widget \(max-height: 72px\)/.test(c)));
    const body = flat.find((r) => r.selector.replace(/\s+/g, "").includes(".widget-body:has(>.direct-tiles)"));
    expect(body?.declarations).toContainEqual({ prop: "padding", value: "0", important: false });
    // It outweighs remote.css's flat-card padding (.app[data-role=device] … .grid-stack-item:not([data-widget-kind=clock]) .widget-body).
    expect(body?.selector).toMatch(/^\.app\[data-role="device"\] \.grid-stack:not\(\.editing\) \.grid-stack-item\[data-widget-kind\] /);
    expect(flat.find((r) => r.selector.endsWith(".direct-fit"))?.declarations).toContainEqual({ prop: "padding", value: "6px", important: false });
  });

  it("keep the group on a tablet card with room, and switch a too small tablet card (safety net)", async () => {
    await show(widget("power"), { form: "tablet", width: 400, height: 240 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".plus-chip")).toBeNull();
    cleanup();
    await show(widget("power"), { form: "tablet", width: 150, height: 110 });
    expect(card().dataset.controlStyle).toBe("direct");
  });
});

describe("the PC controls card with the direct controls", () => {
  it("puts the direct tiles in the card and the rest behind \"+N\"", async () => {
    await show(widget("controls", { controlTiles: ["brightness", "dnd", "powerplan", "oled", "mic", "lock"] }), { width: 160, height: 140 });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(getByRole("slider", "Helligkeit von Display 1")).toBeTruthy();
    expect(getByRole("button", /Zum nächsten wechseln/)).toBeTruthy();
    await click(getByRole("button", "3 weitere anzeigen"));
    const sheet = getByRole("dialog", "PC-Steuerung");
    // In the sheet a value goes sideways (the sheet scrolls up and down).
    expect(getByRole("slider", "Helligkeit von Display 1", sheet).getAttribute("aria-orientation")).toBe("horizontal");
    expect(sheet.querySelector(".power-lock")).not.toBeNull();
  });

  it("keeps the normal tiles on a tablet card with room", async () => {
    await show(widget("controls", { controlTiles: ["brightness", "dnd"] }), { form: "tablet", width: 400, height: 240 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(allByRole("slider")).toEqual([]);
    expect(getByRole("button", /^Helligkeit 40 %/)).toBeTruthy();
  });
});

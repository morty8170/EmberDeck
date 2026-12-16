// The audio widgets with the direct controls (lane L9x, "Das Ding selbst ist der Knopf"): on a phone the volume tile,
// the mixer, the microphone switch and the audio devices are controlled on their content – drag on a tile = volume, the
// app's symbol = mute, "+N" opens the sheet with everything, the microphone tile is the switch, a tap on a device makes
// it the default. The PC's panel is unchanged; a tablet card with room keeps the normal controls; a tablet card that is
// too small switches (the safety net). Without "Bedienen" a touch names the way to it; the preview never sends.
// Invented devices and apps, handles like the host's.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { cssRules } from "../test/cssRules";
import type { RemoteTierName } from "../commands";
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import { commandWay, refusedText } from "./grants";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";
import { normalizeSnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Snapshot, Widget, WidgetKind } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { WidgetContent } from "../widgets";
import { forgetHintsForTests } from "../widgets/direct/OnceHint";
import { PICK_TIMEOUT_MS } from "../widgets/AudioDirect";

const OUT = "hOUTPUT000000000a", HEAD = "hHEADSET00000000c", MIC = "hMICROPHONE00000b";
const snapshot = (): Snapshot => normalizeSnapshot({
  audio: {
    devices: [
      { id: OUT, name: "Lautsprecher (Testgerät)", flow: "Render", active: true, volume: 0.5, mute: false },
      { id: HEAD, name: "Kopfhörer (Demo Headset)", flow: "Render", active: false, volume: 0.3, mute: false },
      { id: "hMONITOR00000000d", name: "Monitor (Demo Display)", flow: "Render", active: false, volume: 0.7, mute: false },
      { id: MIC, name: "Mikrofon (Testgerät)", flow: "Capture", active: true, volume: 0.8, mute: false },
    ],
    sessions: [
      { id: "hSESSIONSPIEL0001", name: "Testspiel", deviceId: OUT, volume: 1, mute: false, playing: true },
      { id: "hSESSIONMUSIK0002", name: "Spotify", deviceId: OUT, volume: 0.6, mute: false, playing: true },
      { id: "hSESSIONCHAT00003", name: "Discord", deviceId: OUT, volume: 0.9, mute: false, playing: false },
      { id: "hSESSIONWEB000004", name: "Firefox", deviceId: OUT, volume: 0.4, mute: false, playing: true },
    ],
  },
} as unknown as Partial<Snapshot>);

const controlHint = "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Testgerät“ → Rechte → Bedienen freigeben.";
function fakeLink(tier: RemoteTierName): RemoteLink {
  const state = { role: "remote", pcControl: null, discordControl: null, agentApprovals: null, state: "open", paired: true, pairing: false, compare: null, problem: null,
    scopes: ["system", "media"], secure: false, tier, name: "Testgerät", haScripts: false, pcActions: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
function onPage(link: RemoteLink, children: ReactNode) {
  const refusal = (method: string) => refusedText(link.get(), commandWay(method, link.get()));
  return <RemoteLinkContext.Provider value={link}><RefusalTextContext.Provider value={refusal}>{children}</RefusalTextContext.Provider></RemoteLinkContext.Provider>;
}
const widget = (kind: WidgetKind): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 2, h: 2, config: {} });

/** A widget in a card of `width` × `height` px, on a page of `role` (a device with a layout of `form`). */
async function show(kind: WidgetKind, { role = "remote", form = "phone", tier = "control", width = 150, height = 150, controlMode }:
  { role?: HostRole; form?: DeviceLayout["form"]; tier?: RemoteTierName; width?: number; height?: number; controlMode?: DeviceLayout["controlMode"] } = {}) {
  asRole(role);
  const profile = defaultProfile();
  if (role !== "panel") profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: snapshot() });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  const content = <div className="app"><div className="grid-stack-item-content"><div className="widget-body"><WidgetContent widget={widget(kind)} onOpen={onOpen} /></div></div></div>;
  await render(role === "panel" ? content : onPage(fakeLink(tier), content));
}
const onOpen = vi.fn();
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const sets = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.set").map(([, args]) => args);
const defaults = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.default").map(([, args]) => args);
const sheet = (name: string) => queryByRole("dialog", name);
/** A finger dragging on `el` from y 150 up to `toY` (the element 100 px high). */
async function dragUp(el: HTMLElement, toY: number) {
  el.getBoundingClientRect = () => ({ left: 0, top: 50, width: 100, height: 100, right: 100, bottom: 150, x: 0, y: 50, toJSON: () => ({}) });
  const at = (type: string, y: number) => act(async () => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: y, pointerId: 4, isPrimary: true, pointerType: "touch", button: 0 }));
  });
  await at("pointerdown", 150); await at("pointermove", 135); await at("pointermove", toY); await at("pointerup", toY);
}

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); onOpen.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the audio widgets on the PC's panel", () => {
  it.each(["volume", "mixer", "micmute", "audiodevices"] as const)("%s is unchanged: no direct control, no mark on the card, no hint", async (kind) => {
    await show(kind, { role: "panel", width: 120, height: 100 });
    expect(card().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".volume-direct, .mix-tile, .mic-direct, .audio-direct-list, .hint-chip")).toBeNull();
  });

  it("keeps the normal look of each: − and +, the faders, the switch, the device list", async () => {
    await show("volume", { role: "panel" });
    expect(getByRole("button", "Lautstärke erhöhen")).toBeTruthy();
    cleanup();
    await show("mixer", { role: "panel" });
    expect(document.querySelectorAll(".mix-strip").length).toBeGreaterThan(0);
    cleanup();
    await show("micmute", { role: "panel" });
    expect(document.querySelector(".deck-tile")?.textContent).toContain("Mikro stumm");
    cleanup();
    await show("audiodevices", { role: "panel" });
    expect(document.querySelector(".audio-devices")).not.toBeNull();
  });
});

describe("the volume tile with the direct controls on a phone", () => {
  it("drag on the tile sets the volume, the speaker mutes, a tap opens the mixer sheet", async () => {
    await show("volume");
    expect(card().dataset.controlStyle).toBe("direct");
    expect(queryByRole("button", "Lautstärke erhöhen")).toBeNull();
    const slider = getByRole("slider", "Lautstärke");
    expect(slider.getAttribute("aria-orientation")).toBe("vertical");
    await key(slider, "ArrowUp");
    expect(sets()).toEqual([{ deviceId: OUT, volume: 0.51 }]);
    // The finger moves up a quarter of the tile: +25 % from the 51 % just set, shown at once (before Windows confirms).
    await dragUp(document.querySelector<HTMLElement>(".volume-direct")!, 125);
    expect(sets().at(-1)).toEqual({ deviceId: OUT, volume: 0.76 });
    expect(getByRole("slider", "Lautstärke").getAttribute("aria-valuenow")).toBe("76");
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(sets().at(-1)).toEqual({ deviceId: OUT, mute: true });
    await click(getByRole("button", /^Lautstärke .*, Mixer öffnen$/));
    expect(sheet("Dein Audiomixer")).not.toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("says once in its state line how it works, until the volume was dragged", async () => {
    await show("volume");
    const chip = getByRole("button", "Zum Einstellen auf der Kachel hoch oder runter ziehen.");
    expect(chip.closest(".volume-direct")).not.toBeNull();
    await key(getByRole("slider", "Lautstärke"), "ArrowDown");
    expect(queryByRole("button", "Zum Einstellen auf der Kachel hoch oder runter ziehen.")).toBeNull();
    cleanup();
    await show("volume");
    expect(document.querySelector(".hint-chip")).toBeNull();
  });

  it("with “Nur ansehen” sends nothing and names the way to the right", async () => {
    await show("volume", { tier: "view" });
    await key(getByRole("slider", "Lautstärke"), "ArrowUp");
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    expect(document.querySelector(".hint-chip")).toBeNull();
  });

  it("shows it in the device centre's preview but never sends", async () => {
    await show("volume", { role: "preview" });
    await key(getByRole("slider", "Lautstärke"), "ArrowUp");
    await click(getByRole("button", "Ausgabe stummschalten"));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the mixer with the direct controls on a phone", () => {
  it("shows the tiles that fit and “+N” for the rest; drag = volume, the symbol = mute", async () => {
    await show("mixer", { width: 300, height: 150, controlMode: "direct" });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".mix-strip")).toBeNull();
    // 300 px hold four places: the output first, one app, the microphone last and "+N".
    expect([...document.querySelectorAll(".mix-tiles .mix-tile-name")].map((n) => n.textContent)).toEqual(["Ausgabe", "Testspiel", "Mikro"]);
    const game = getByRole("slider", "Testspiel Lautstärke");
    expect(game.getAttribute("aria-orientation")).toBe("vertical");
    await key(game, "ArrowDown");
    expect(sets()).toEqual([{ deviceId: OUT, sessionId: "hSESSIONSPIEL0001", volume: 0.99 }]);
    await click(getByRole("button", "Testspiel stummschalten"));
    expect(sets().at(-1)).toEqual({ deviceId: OUT, sessionId: "hSESSIONSPIEL0001", mute: true });
    // Muted at once, before the PC answers.
    expect(getByRole("button", "Testspiel: Stummschaltung aufheben").getAttribute("aria-pressed")).toBe("true");
  });

  it("“+N” opens the sheet with every channel, sideways, with the same gestures", async () => {
    await show("mixer", { width: 300, height: 150, controlMode: "direct" });
    await click(getByRole("button", "3 weitere anzeigen"));
    const open = sheet("Dein Audiomixer")!;
    expect([...open.querySelectorAll(".mix-tile-name")].map((n) => n.textContent)).toEqual(["Ausgabe", "Testspiel", "Spotify", "Discord", "Firefox", "Mikro"]);
    const spotify = getByRole("slider", "Spotify Lautstärke", open);
    expect(spotify.getAttribute("aria-orientation")).toBe("horizontal");
    await key(spotify, "ArrowRight");
    await click(getByRole("button", "Firefox stummschalten", open));
    expect(sets()).toEqual([{ deviceId: OUT, sessionId: "hSESSIONMUSIK0002", volume: 0.61 }, { deviceId: OUT, sessionId: "hSESSIONWEB000004", mute: true }]);
    await click(getByRole("button", "Schließen", open));
    expect(sheet("Dein Audiomixer")).toBeNull();
  });

  it("with “Nur ansehen” sends nothing and names the way to the right", async () => {
    await show("mixer", { width: 300, height: 150, tier: "view", controlMode: "direct" });
    await key(getByRole("slider", "Testspiel Lautstärke"), "ArrowDown");
    await click(getByRole("button", "Testspiel stummschalten"));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
  });

  it("with one place only the output tile and “+N” share it, so the chip stays in the card (fitCount, lane L9l)", async () => {
    // 80 × 110 px hold one tile of 64 × 96.
    await show("mixer", { width: 80, height: 110 });
    const last = document.querySelector(".mix-tiles > .mix-tiles-last")!;
    expect([...last.querySelectorAll(".mix-tile-name")].map((n) => n.textContent)).toEqual(["Ausgabe"]);
    expect(last.querySelector(".plus-chip")?.getAttribute("aria-label")).toBe("5 weitere anzeigen");
    expect(document.querySelectorAll(".mix-tiles > li")).toHaveLength(1);
  });

  it("a flat card's tiles shrink to its height: the name yields before the 44 px mute button (fit fix FF4)", async () => {
    // Phone fit bench: a mixer card 152 × 108 px (a phone turned in a browser, text 1.4) has 86 px for its tiles; the rows
    // stayed 96 px and the mute button reached 2 px out at zoom .7. One output tile and "+N" still share the place.
    // A box lower than a tile (96 px) counts flat places of 72 px: 150 × 86 holds the output and "+5".
    await show("mixer", { width: 150, height: 86, controlMode: "direct" });
    const names = () => [...document.querySelectorAll(".mix-tiles .mix-tile-name")].map((n) => n.textContent);
    expect(names()).toEqual(["Ausgabe"]);
    expect(getByRole("button", "5 weitere anzeigen")).toBeTruthy();
    cleanup();
    // A wide flat card (a phone turned in a browser, 382 × 101): a row of five places instead of one squeezed tile.
    await show("mixer", { width: 358, height: 81, controlMode: "direct" });
    expect(names()).toEqual(["Ausgabe", "Testspiel", "Spotify", "Mikro"]);
    cleanup();
    // Lower than even a flat tile: the output and "+N" share the place across the whole row (never a 15 px tile).
    await show("mixer", { width: 358, height: 60, controlMode: "direct" });
    expect([...document.querySelectorAll(".mix-tiles > .mix-tiles-last .mix-tile-name")].map((n) => n.textContent)).toEqual(["Ausgabe"]);
    const rules = cssRules(readFileSync(join(__dirname, "../widgets/audioDirect.css"), "utf8"));
    const own = (selector: string, prop: string, query?: string) => rules.find((r) => r.selector === selector
      && (query ? r.context.some((c) => c.includes(query)) : !r.context.length) && r.declarations.some((d) => d.prop === prop))?.declarations.find((d) => d.prop === prop)?.value;
    // Rows of 96 px, or the whole height when the card is lower.
    expect(own(".mix-tiles", "grid-auto-rows")).toBe("minmax(min(100%, 96px), 1fr)");
    expect(own(".mix-tiles > .mix-tiles-last", "grid-column")).toBe("1 / -1");
    // Each card place measures itself; below 96 px the name goes (the symbol, the tooltip and the names stay) and the
    // padding gets smaller, so value, mute button and fill keep the tile.
    expect(own(".mix-tiles > li", "container")).toBe("mix-tile / size");
    expect(own(".mix-tile-name", "display", "mix-tile (max-height: 95px)")).toBe("none");
    expect(own(".mix-tile", "padding", "mix-tile (max-height: 95px)")).toBe("4px");
  });

  it("never sends from the preview", async () => {
    await show("mixer", { width: 300, height: 150, role: "preview", controlMode: "direct" });
    await key(getByRole("slider", "Testspiel Lautstärke"), "ArrowDown");
    await click(getByRole("button", "Testspiel stummschalten"));
    expect(sets()).toEqual([]);
  });
});

describe("the microphone switch with the direct controls on a phone", () => {
  it("the whole tile mutes the microphone, flipped at once", async () => {
    await show("micmute", { width: 100, height: 90 });
    expect(card().dataset.controlStyle).toBe("direct");
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    const tile = getByRole("button", "Mikro stumm");
    expect(tile.classList.contains("mic-direct")).toBe(true);
    await click(tile);
    expect(sets()).toEqual([{ deviceId: MIC, mute: true }]);
    expect(getByRole("button", "Mikro stumm").getAttribute("aria-pressed")).toBe("true");
  });

  it("with “Nur ansehen” names the way; the preview never sends", async () => {
    await show("micmute", { tier: "view" });
    await click(getByRole("button", "Mikro stumm"));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    cleanup();
    await show("micmute", { role: "preview" });
    await click(getByRole("button", "Mikro stumm"));
    expect(sets()).toEqual([]);
  });

  it("flips nothing in the preview: it sends nothing, so nothing would ever take the flip back (review L9x, 1)", async () => {
    await show("micmute", { role: "preview" });
    await click(getByRole("button", "Mikro stumm"));
    expect(getByRole("button", "Mikro stumm").getAttribute("aria-pressed")).toBe("false");
    expect(sets()).toEqual([]);
  });
});

describe("the audio devices with the direct controls on a phone", () => {
  it("a tap makes a device the default; what does not fit opens with “+N”", async () => {
    await show("audiodevices", { width: 140, height: 112 });
    expect(card().dataset.controlStyle).toBe("direct");
    // Two places: one device and "+3".
    expect(document.querySelectorAll(".audio-direct-list .audio-direct-device")).toHaveLength(1);
    await click(getByRole("button", "3 weitere anzeigen"));
    const open = sheet("Audiogeräte")!;
    expect([...open.querySelectorAll('[role="radio"]')].map((b) => b.getAttribute("aria-label")))
      .toEqual(["Lautsprecher (Testgerät)", "Kopfhörer (Demo Headset)", "Monitor (Demo Display)", "Mikrofon (Testgerät)"]);
    await click(getByRole("radio", "Kopfhörer (Demo Headset)", open));
    expect(defaults()).toEqual([{ deviceId: HEAD }]);
    // The active one stays as it is.
    await click(getByRole("radio", "Lautsprecher (Testgerät)", open));
    expect(defaults()).toHaveLength(1);
  });

  it("with room for one device only shows it with “+N” beside it in the same row (fitCount, lane L9l)", async () => {
    // 150 × 60 px hold one place of 132 × 52.
    await show("audiodevices", { width: 150, height: 60 });
    const list = document.querySelector(".audio-direct-list")!;
    expect(list.classList.contains("shared")).toBe(true);
    expect(list.querySelectorAll(".audio-direct-device")).toHaveLength(1);
    expect(getByRole("button", "3 weitere anzeigen")).toBeTruthy();
    cleanup();
    // Two places: the device and "+N" each have their own.
    await show("audiodevices", { width: 140, height: 112 });
    expect(document.querySelector(".audio-direct-list")!.classList.contains("shared")).toBe(false);
  });

  it("with “Nur ansehen” names the way; the preview never sends", async () => {
    await show("audiodevices", { width: 280, height: 200, tier: "view", controlMode: "direct" });
    await click(getByRole("radio", "Kopfhörer (Demo Headset)"));
    expect(defaults()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
    cleanup();
    await show("audiodevices", { width: 280, height: 200, role: "preview", controlMode: "direct" });
    await click(getByRole("radio", "Kopfhörer (Demo Headset)"));
    expect(defaults()).toEqual([]);
  });

  it("frees the devices again when the PC never answers a switch (review L9x, 2)", async () => {
    await show("audiodevices", { width: 280, height: 200, controlMode: "direct" });
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await click(getByRole("radio", "Kopfhörer (Demo Headset)"));
      expect(defaults()).toEqual([{ deviceId: HEAD }]);
      expect(getByRole("radio", "Monitor (Demo Display)").hasAttribute("disabled")).toBe(true);
      await act(async () => { vi.advanceTimersByTime(PICK_TIMEOUT_MS + 10); });
      // Usable again, with the state the PC last pushed: the speakers still the default.
      expect(getByRole("radio", "Monitor (Demo Display)").hasAttribute("disabled")).toBe(false);
      expect(getByRole("radio", "Lautsprecher (Testgerät)").getAttribute("aria-checked")).toBe("true");
      expect(getByRole("radio", "Kopfhörer (Demo Headset)").getAttribute("aria-checked")).toBe("false");
    } finally { vi.useRealTimers(); }
  });

  it("moves between the devices of a group with the arrow keys; only the checked one is in the tab order (review L9x, 3)", async () => {
    await show("audiodevices", { width: 280, height: 200, controlMode: "direct" });
    const outputs = getByRole("radiogroup", "Ausgabegerät");
    const radios = () => [...outputs.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    radios()[0].focus();
    await key(document.activeElement!, "ArrowDown");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Kopfhörer (Demo Headset)");
    await key(document.activeElement!, "End");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Monitor (Demo Display)");
    await key(document.activeElement!, "ArrowRight");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Lautsprecher (Testgerät)");
    await key(document.activeElement!, "ArrowUp");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Monitor (Demo Display)");
    // Moving the focus switches nothing (each switch changes the Windows default device); Space/Enter do.
    expect(defaults()).toEqual([]);
    // The microphones are a group of their own.
    expect(getByRole("radiogroup", "Mikrofon").querySelectorAll('[role="radio"]')).toHaveLength(1);
  });
});

describe("the audio devices with the normal controls on a device (review L9x, 4)", () => {
  it("checks the right before switching: “Nur ansehen” names the way and sends nothing", async () => {
    await show("audiodevices", { form: "tablet", width: 400, height: 300, tier: "view" });
    expect(card().dataset.controlStyle).toBe("normal");
    await click(getByRole("radio", "Kopfhörer (Demo Headset)"));
    expect(defaults()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(controlHint);
  });

  it("switches with “Bedienen”, and on the PC's panel as before", async () => {
    await show("audiodevices", { form: "tablet", width: 400, height: 300 });
    await click(getByRole("radio", "Kopfhörer (Demo Headset)"));
    expect(defaults()).toEqual([{ deviceId: HEAD }]);
    cleanup();
    await show("audiodevices", { role: "panel" });
    await click(getByRole("radio", "Monitor (Demo Display)"));
    expect(defaults()).toEqual([{ deviceId: "hMONITOR00000000d" }]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the audio widgets with the normal controls on a device", () => {
  it.each([["volume", 400, 300], ["mixer", 500, 400], ["micmute", 300, 300], ["audiodevices", 400, 300]] as const)(
    "%s keeps a tablet card with room as on the PC", async (kind, width, height) => {
      await show(kind, { form: "tablet", width, height });
      expect(card().dataset.controlStyle).toBe("normal");
      expect(document.querySelector(".volume-direct, .mix-tile, .mic-direct, .audio-direct-list")).toBeNull();
    });

  it.each(["volume", "mixer", "micmute", "audiodevices"] as const)("%s switches a too small tablet card to the direct controls (the safety net)", async (kind) => {
    await show(kind, { form: "tablet", width: 90, height: 80 });
    expect(card().dataset.controlStyle).toBe("direct");
  });

  it("follows „Knöpfe wie am PC“ on a phone card with room", async () => {
    await show("volume", { controlMode: "buttons", width: 400, height: 300 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(getByRole("button", "Lautstärke erhöhen")).toBeTruthy();
  });
});

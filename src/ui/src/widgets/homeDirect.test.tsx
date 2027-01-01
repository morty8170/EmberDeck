// Home-Schalter with the direct controls (lane L9h): on a phone (and a tablet card too small for the switch tiles) every
// Home Assistant device is a tile – tap = on/off, drag up/down = brightness or position (sideways in a sheet), long press
// = details sheet, "+N" opens a sheet with everything. Rights as everywhere on a device, the preview never sends, and the
// PC's panel keeps its switch tiles. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cssRules, deadDeclarations } from "../test/cssRules";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { controlStates, HomeControlsWidget } from "../extraWidgets";
import type { HaControl } from "../haControls";
import { defaultProfile, newWidget } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, key, queryByRole, render, type } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Snapshot, Widget } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { forgetHintsForTests } from "./direct/OnceHint";

const lamp: HaControl = { id: "light.desk", domain: "light", state: "on", name: "Schreibtischlampe", attributes: { brightness: 153, supported_color_modes: ["brightness"] } };
const fan: HaControl = { id: "switch.fan", domain: "switch", state: "off", name: "Ventilator" };
const blinds: HaControl = { id: "cover.blinds", domain: "cover", state: "open", name: "Rollladen", attributes: { current_position: 40, supported_features: 15 } };
const scene: HaControl = { id: "scene.evening", domain: "scene", state: "scening", name: "Abendlicht" };
const heating: HaControl = { id: "climate.living", domain: "climate", state: "heat", name: "Heizung", attributes: { temperature: 21, min_temp: 7, max_temp: 30, supported_features: 1 } };
const demo = [lamp, fan, blinds, scene, heating];

const link = ({ tier = "control", haScripts = false }: { tier?: string; haScripts?: boolean } = {}): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["homeAssistant"], secure: false,
    tier, name: "Demo-Pixel", haScripts, lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Bedienen freigeben.";
const widget = (controls: HaControl[]): Widget => ({ ...newWidget("homecontrols"), config: { haEntities: controls.map((c) => c.id) } });

/** The widget in a card of `width` × `height` px on a device with a layout of `form`. */
async function home({ role, form = "phone", width = 320, height = 200, controls = demo, tier, haScripts, controlMode, haStatus = "Verbunden" }:
  { role: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number; controls?: HaControl[]; tier?: string; haScripts?: boolean; controlMode?: DeviceLayout["controlMode"]; haStatus?: string }) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, haStatus, haControls: controls } as Snapshot });
  if (role !== "panel") {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  }
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link({ tier, haScripts })}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <div className="app"><div className="grid-stack-item-content"><HomeControlsWidget widget={widget(controls)} /></div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const tileOf = (element: Element) => element.closest<HTMLElement>(".home-tile")!;
const pointer = (target: Element, type: string, x: number, y: number) =>
  act(async () => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 3, isPrimary: true, pointerType: "touch", button: 0 })); });
/** A finger from (50, from) to (50, to) on a tile 100 px high, in steps of 10 px. */
async function dragY(tile: Element, from: number, to: number) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, toJSON: () => ({}) } as DOMRect);
  await pointer(tile, "pointerdown", 50, from);
  const step = to > from ? 10 : -10;
  for (let y = from + step; step > 0 ? y <= to : y >= to; y += step) await pointer(tile, "pointermove", 50, y);
  await pointer(tile, "pointerup", 50, to);
}
const hintText = "Ziehen · Halten für Details. Ziehen stellt den Wert ein, lange drücken zeigt Details.";

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("Home-Schalter on the PC's panel", () => {
  it("is unchanged: switch tiles, nothing measured or marked, no slider and no hint", async () => {
    await home({ role: "panel" });
    expect(document.querySelectorAll(".home-controls > .home-control")).toHaveLength(5);
    expect(document.querySelector(".home-tile")).toBeNull();
    expect(allByRole("slider")).toEqual([]);
    expect(card().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".hint-chip")).toBeNull();
  });
});

describe("Home-Schalter with the direct controls on a phone", () => {
  it("makes every device a tile; a tap switches the lamp and shows it at once", async () => {
    await home({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined)); // the PC has not answered yet
    expect(card().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".home-controls")).toBeNull();
    expect(document.querySelectorAll(".even-tiles > .home-tile")).toHaveLength(5);
    const button = getByRole("button", "Schreibtischlampe schalten");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    await click(button);
    expect(calls("ha.toggle")).toEqual([{ entity: "light.desk" }]);
    expect(getByRole("button", "Schreibtischlampe schalten").getAttribute("aria-pressed")).toBe("false");
    expect(tileOf(button).style.getPropertyValue("--fill")).toBe("0%");
  });

  it("dims the lamp by dragging up on it (fill like the control centre) and turns it off at 0", async () => {
    await home({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => true);
    const slider = getByRole("slider", "Helligkeit Schreibtischlampe");
    expect(slider.getAttribute("aria-orientation")).toBe("vertical");
    expect(slider.getAttribute("aria-valuenow")).toBe("60");
    const tile = tileOf(slider);
    expect(tile.style.getPropertyValue("--fill")).toBe("60%");
    await dragY(tile, 80, 60); // 20 px up on 100 px = +20
    expect(calls("ha.call").at(-1)).toEqual({ entity: "light.desk", action: "brightness", value: 80 });
    expect(calls("ha.toggle")).toEqual([]); // a drag is no tap
    expect(tile.style.getPropertyValue("--fill")).toBe("80%");
    await dragY(tile, 10, 100);
    expect(calls("ha.call").at(-1)).toEqual({ entity: "light.desk", action: "off" });
  });

  it("sets a cover's position by drag or arrow keys; a tap opens or closes it", async () => {
    await home({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => true);
    const slider = getByRole("slider", "Position Rollladen");
    await key(slider, "ArrowUp");
    expect(calls("ha.call").at(-1)).toEqual({ entity: "cover.blinds", action: "position", value: 41 });
    await click(getByRole("button", "Rollladen öffnen oder schließen"));
    expect(calls("ha.toggle")).toEqual([{ entity: "cover.blinds" }]);
  });

  it("opens the details in a sheet on a long press, and through the screen-reader button", async () => {
    await home({ role: "remote" });
    const button = getByRole("button", "Schreibtischlampe schalten");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    await act(async () => { button.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
    const sheet = getByRole("dialog", "Schreibtischlampe");
    expect(sheet.textContent).toContain("Helligkeit");
    expect(calls("ha.toggle")).toEqual([]);
    await click(getByRole("button", "Schließen", sheet));
    expect(queryByRole("dialog", "Schreibtischlampe")).toBeNull();
    await click(getByRole("button", "Details zu Schreibtischlampe"));
    expect(getByRole("dialog", "Schreibtischlampe")).not.toBeNull();
  });

  it("checks the right in the details sheet too: without „Bedienen“ its switch and slider show the way and send nothing", async () => {
    await home({ role: "remote", tier: "view" });
    await click(getByRole("button", "Details zu Schreibtischlampe"));
    const sheet = getByRole("dialog", "Schreibtischlampe");
    await click(getByRole("button", "Ausschalten", sheet));
    await type(sheet.querySelector<HTMLInputElement>('input[type="range"]')!, "80");
    expect(calls("ha.toggle")).toEqual([]);
    expect(calls("ha.call")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
  });

  it("puts what does not fit behind +N; the sheet lists everything and its values go sideways", async () => {
    const many = Array.from({ length: 8 }, (_, i): HaControl => ({ ...lamp, id: `light.demo_${i}`, name: `Lampe ${i + 1}` }));
    await home({ role: "remote", controls: many, width: 160, height: 150 }); // 2 × 3 places, the last one for "+N"
    expect(document.querySelectorAll(".even-tiles > .home-tile")).toHaveLength(5);
    await click(getByRole("button", "3 weitere anzeigen"));
    const sheet = getByRole("dialog", "Home-Schalter");
    expect(sheet.querySelectorAll(".home-tile")).toHaveLength(8);
    const slider = getByRole("slider", "Helligkeit Lampe 8", sheet);
    expect(slider.getAttribute("aria-orientation")).toBe("horizontal");
    expect(tileOf(slider).dataset.axis).toBe("x");
  });

  it("shows at least one device beside +N on a narrow card (a 390 px iPhone at three columns: about 80 px inside)", async () => {
    await home({ role: "remote", width: 80, height: 200 }); // too narrow for "Schreibtischlampe": its tile has the card's whole width
    const tiles = document.querySelectorAll(".even-tiles > .home-tile");
    expect(tiles.length).toBeGreaterThanOrEqual(1);
    expect(getByRole("button", `${5 - tiles.length} weitere anzeigen`)).not.toBeNull();
    expect(getByRole("button", "Schreibtischlampe schalten")).not.toBeNull();
  });

  it("with room for one button only the card is that button, with its own name, and opens every device", async () => {
    await home({ role: "remote", width: 80, height: 50 }); // one place of 80 × 50
    expect(document.querySelector(".even-tiles > :is(.home-tile, .plus-chip)")).toBeNull();
    await click(getByRole("button", "Home-Schalter · Alle zeigen"));
    expect(getByRole("dialog", "Home-Schalter").querySelectorAll(".home-tile")).toHaveLength(5);
  });

  it("names the way to the right instead of sending without „Bedienen“", async () => {
    await home({ role: "remote", tier: "view" });
    await click(getByRole("button", "Schreibtischlampe schalten"));
    await key(getByRole("slider", "Position Rollladen"), "ArrowUp");
    expect(calls("ha.toggle")).toEqual([]);
    expect(calls("ha.call")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
    expect(document.querySelector(".hint-chip")).toBeNull();
  });

  it("starts a scene only with the right for scripts and scenes; a thermostat stays read-only", async () => {
    await home({ role: "remote" });
    await click(getByRole("button", "Abendlicht starten"));
    expect(calls("ha.toggle")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
    // Read-only: its name promises no switching.
    expect(queryByRole("button", "Heizung schalten")).toBeNull();
    const heating = getByRole("button", "Heizung (nur Anzeige)") as HTMLButtonElement;
    expect(heating.disabled).toBe(true);
    expect(queryByRole("slider", /Heizung/)).toBeNull();
    cleanup();
    await home({ role: "remote", haScripts: true });
    await click(getByRole("button", "Abendlicht starten"));
    expect(calls("ha.toggle")).toEqual([{ entity: "scene.evening" }]);
  });

  it("fills only what can be switched here: a running thermostat keeps a calm tile", async () => {
    await home({ role: "remote" });
    const fill = (name: string) => tileOf(getByRole("button", name)).style.getPropertyValue("--fill");
    expect([fill("Schreibtischlampe schalten"), fill("Heizung (nur Anzeige)")]).toEqual(["60%", "0%"]);
  });

  it("says a state in the panel's words, with fewer letters for a narrow tile", () => {
    const states = (change: Partial<HaControl>) => controlStates({ ...blinds, ...change });
    expect([states({}), states({ state: "closed", attributes: {} }), states({ state: "unavailable" }), controlStates(heating), controlStates(lamp)]).toEqual([
      ["40\u202f% offen", "40\u202f%"], ["Geschlossen", "Zu"], ["Nicht erreichbar", "Offline"], ["Ziel 21 °C", "21 °C"], ["An"]]);
  });

  it("says what is missing and sets nothing up: Home Assistant away, no switch chosen", async () => {
    await home({ role: "remote", haStatus: "Nicht verbunden" });
    expect(card().textContent).toBe("Home Assistant nicht verbundenEmberDeck versucht es von selbst wieder.");
    cleanup();
    await home({ role: "remote", controls: [] });
    expect(card().textContent).toBe("Noch keine SchalterAm PC einrichten.");
    expect(allByRole("button")).toEqual([]);
  });

  it("says once, in the first dimmable tile's state line, how to drag – until a value was dragged", async () => {
    await home({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => true);
    const chip = getByRole("button", hintText);
    const tile = tileOf(chip);
    expect(tile.querySelector('[role="slider"]')?.getAttribute("aria-label")).toBe("Helligkeit Schreibtischlampe");
    expect(chip.closest(".home-tile-face")).toBeNull();
    // The state line makes room for it (homeDirect.css hides it where the chip shows).
    expect(tile.querySelector(".home-tile-state")!.classList.contains("hint-due")).toBe(true);
    await dragY(tile, 80, 60);
    expect(queryByRole("button", hintText)).toBeNull();
    expect(tile.querySelector(".home-tile-state")!.classList.contains("hint-due")).toBe(false);
    expect(tile.querySelector(".home-tile-state")?.textContent).toBe("80\u202f%");
  });
});

describe("Home-Schalter tiles in small cards", () => {
  const own = cssRules(readFileSync(join(__dirname, "homeDirect.css"), "utf8"), "homeDirect.css");
  const device = cssRules(readFileSync(join(__dirname, "../remote/deviceTiles.css"), "utf8"), "deviceTiles.css");
  const shows = (rules: typeof own, end: string) => rules.filter((r) => r.selector.endsWith(end)).flatMap((r) => r.declarations.filter((d) => d.prop === "display").map((d) => [r.context.join(), d.value]));

  it("show the state line or the one-time hint, never both and never neither", () => {
    expect(deadDeclarations(own)).toEqual([]);
    expect(shows(own, "> .hint-chip")).toEqual([["", "none"]]);
    const [[query, chip]] = shows(device, "> .hint-chip");
    expect([query, chip]).toEqual([expect.stringMatching(/^@container home-tile \(height > ?= \d+px\)$/), "inline-flex"]);
    expect(shows(device, ".home-tile-state.hint-due")).toEqual([[query, "none"]]);
  });
});

describe("Home-Schalter in the preview and on a tablet", () => {
  it("shows the direct controls in the preview but never sends – the details sheet neither", async () => {
    await home({ role: "preview" });
    await click(getByRole("button", "Schreibtischlampe schalten"));
    await click(getByRole("button", "Details zu Schreibtischlampe"));
    const sheet = getByRole("dialog", "Schreibtischlampe");
    await click(getByRole("button", "Ausschalten", sheet));
    await type(sheet.querySelector<HTMLInputElement>('input[type="range"]')!, "80");
    expect(fakeDeck.actions.run.mock.calls.filter(([m]) => m === "ha.toggle" || m === "ha.call")).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("keeps the switch tiles on a tablet card with room, and turns direct when the card gets too small", async () => {
    await home({ role: "remote", form: "tablet", width: 420, height: 260 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(document.querySelectorAll(".even-tiles > .home-control")).toHaveLength(5);
    cleanup();
    await home({ role: "remote", form: "tablet", width: 260, height: 150 });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".home-tile")).not.toBeNull();
  });
});

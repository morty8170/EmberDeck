// One place on the shelf shows one device after the other (the lab that makes the pictures is played by the test). A
// picture made for one screen is never drawn for another one, and the size of its cells counts for its own screen only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lab = vi.hoisted(() => ({ wishes: [] as { order: { key: string; room: string }; tell: (still: object) => void }[], kept: new Map<string, object>() }));
vi.mock("./stillLab", () => ({
  FRESH_MS: 10_000,
  holdLab: () => () => undefined,
  keepFresh: () => () => undefined,
  stillNow: (key: string) => lab.kept.get(key) ?? null,
  wantStill: (_from: unknown, order: { key: string; room: string }, tell: (still: object) => void) => {
    const wish = { order, tell };
    lab.wishes.push(wish);
    return () => { lab.wishes = lab.wishes.filter((other) => other !== wish); };
  },
}));
vi.mock("../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));

import { act } from "react";
import { cleanup, render } from "../../test/dom";
import { fakeDeck } from "../../test/fakeDeck";
import { presetOf, type PresetId } from "../layout/sizes";
import { usualSide } from "../layout/types";
import type { StudioDevice } from "./contract";
import { StillWidget, useCell } from "./Still";

const phone: StudioDevice = { info: null, name: "Handy", form: "phone", width: 390, height: 844 };
const tablet: StudioDevice = { info: null, name: "Tablet", form: "tablet", width: 820, height: 1180 };
function Place({ device, preset = "medium" }: { device: StudioDevice; preset?: PresetId }) {
  const side = usualSide(device.form), { w, h } = useCell(device, side);
  return <><output>{`${w.toFixed(1)} ${h.toFixed(1)}`}</output><StillWidget device={device} kind="clock" size={presetOf("clock", device.form, preset)[side]} side={side} scale={.5} /></>;
}
let near: (() => void)[] = [];
const show = async (device: StudioDevice, preset?: PresetId) => {
  const shown = await render(<Place device={device} preset={preset} />);
  await act(async () => { for (const tell of near) tell(); });
  return { cell: () => shown.querySelector("output")!.textContent, picture: () => shown.querySelector<HTMLElement>(".still-paper"), calm: () => !!shown.querySelector(".still-wait") };
};
/** The picture asked for last is there, with the cells it was measured with. */
const draw = async (w: number, h: number) => act(async () => {
  const { order, tell } = lab.wishes.at(-1)!, still = { tree: document.createElement("div"), width: 3 * w - 12, height: 3 * h - 12, body: null, taken: Date.now(), room: order.room, cell: { width: w, height: h }, sheets: [] };
  lab.kept.set(order.key, still);
  tell(still);
});

beforeEach(() => {
  fakeDeck.reset();
  near = [];
  lab.wishes = [];
  lab.kept.clear();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private tell: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() { near.push(() => this.tell([{ isIntersecting: true }])); }
    disconnect() { /* nothing to end */ }
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("another device in the same place", () => {
  it("never shows the other one's picture and never takes over its cells, also when it is left before its own is there", async () => {
    let shown = await show(phone);
    await draw(61, 63);
    expect(shown.picture()).not.toBeNull();
    expect(shown.cell()).toBe("61.0 63.0");

    // The tablet's picture is not there yet: the calm card, and the size a tablet's cells usually have.
    shown = await show(tablet);
    expect(shown.picture()).toBeNull();
    expect(shown.calm()).toBe(true);
    const usual = shown.cell();
    expect(usual).not.toBe("61.0 63.0");

    // Back before it came: the phone's own picture at once, and its own cells.
    shown = await show(phone);
    expect(shown.picture()).not.toBeNull();
    expect(shown.cell()).toBe("61.0 63.0");

    shown = await show(tablet);
    expect(shown.picture()).toBeNull();
    expect(shown.cell()).toBe(usual);
    await draw(97, 121);
    expect(shown.picture()).not.toBeNull();
    expect(shown.cell()).toBe("97.0 121.0");
    expect((await show(phone)).cell()).toBe("61.0 63.0");
  });

  it("does not stretch the picture of one size over another one either, but keeps it while only the look changes", async () => {
    let shown = await show(phone, "medium");
    await draw(61, 63);
    shown = await show(phone, "large");
    expect(shown.picture()).toBeNull();
    shown = await show(phone, "medium");
    expect(shown.picture()).not.toBeNull();
    // Another accent: the card before stays until the new one is there.
    fakeDeck.reset({ profile: { ...fakeDeck.profile, settings: { ...fakeDeck.profile.settings, accent: "#3a86ff" } } });
    shown = await show(phone, "medium");
    expect(lab.wishes).not.toHaveLength(0);
    expect(shown.picture()).not.toBeNull();
  });
});

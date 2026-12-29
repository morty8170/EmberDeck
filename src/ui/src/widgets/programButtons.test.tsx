// Buttons of its own for the program in front (WidgetConfig.programs): off by default, nothing is looked up or shown while it is off,
// and the tiles never change under a finger. happy-dom, no host; programs are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, nameOf, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Shortcut, Snapshot, WidgetConfig } from "../types";
import { SketchContext } from "../widgetContext";
import { ShortcutsWidget } from "./Shortcuts";

const page = (id: string, label: string, over: Partial<Shortcut> = {}): Shortcut => ({ id, label, type: "url", target: `https://example.com/${id}`, ...over });
const programs = [{ exe: "editor", name: "Editor", shortcuts: ["x", "y"] }, { exe: "leer", name: "Leer", shortcuts: [] }];
const front = (name: string | null) => act(async () => { fakeDeck.actions.patchSnapshot({ activity: { foreground: "", idleSeconds: 0, processes: [], front: name } } as Partial<Snapshot>); });
const names = () => allByRole("button").map(nameOf), follows = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "programs.follow").map(([, args]) => (args as { shown: boolean }).shown), wait = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const show = async (config: WidgetConfig) => { await render(<ShortcutsWidget expanded config={config} />); await wait(30); };

beforeEach(() => {
  const profile = defaultProfile();
  profile.shortcuts = [page("a", "Wetter"), page("x", "Speichern", { own: true }), page("y", "Suchen", { own: true })];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot } });
});
afterEach(cleanup);

describe("while it is off", () => {
  it.each([["never set", {}], ["switched off again", { programs, programsOff: true as const }], ["without a program", { programs: [] }]])("nothing is looked up, and the card is the usual one (%s)", async (_name, config) => {
    await show(config);
    await front("editor");
    expect([names(), follows()]).toEqual([["Wetter"], []]);
  });
});
describe("while it is on", () => {
  it("the card shows the program's buttons while it is in front, and the usual ones for every other", async () => {
    await show({ programs });
    expect([names(), follows().at(-1)]).toEqual([["Wetter"], true]);
    await front("editor");
    expect(names()).toEqual(["Speichern", "Suchen"]);
    await front("browser");
    expect(names()).toEqual(["Wetter"]);
    // One without buttons shows the usual ones, never an empty card.
    await front("leer");
    expect(names()).toEqual(["Wetter"]);
  });
  it("says for which program the buttons are, and nothing while the usual ones show", async () => {
    await show({ programs });
    expect(document.querySelector(".program-name")).toBeNull();
    await front("editor");
    expect(document.querySelector(".program-name")!.textContent).toBe("Editor");
    await front("browser");
    expect(document.querySelector(".program-name")).toBeNull();
  });
  it("the PC looks only while such a card is on the screen, however many there are", async () => {
    await render(<><ShortcutsWidget expanded config={{ programs }} /><ShortcutsWidget expanded config={{ programs }} /></>);
    await wait(30);
    expect(follows().at(-1)).toBe(true);
    const before = follows().length;
    cleanup();
    expect(follows().slice(before)).toEqual([false]);
  });
  it("a picture of the card in its editor stays as it is and asks for nothing", async () => {
    await render(<SketchContext.Provider value={true}><ShortcutsWidget expanded config={{ programs }} /></SketchContext.Provider>);
    await front("editor");
    expect([names(), follows()]).toEqual([["Wetter"], []]);
  });
  it("the picture of a program's page has its name, as the card will, and asks for nothing", async () => {
    await render(<SketchContext.Provider value="Editor"><ShortcutsWidget expanded config={{ programs, shortcutIds: ["y", "x"] }} /></SketchContext.Provider>);
    await wait(30);
    await front("leer");
    expect([names(), document.querySelector(".program-name")!.textContent, follows()]).toEqual([["Suchen", "Speichern"], "Editor", []]);
  });
  it("never changes under a finger, and a tap right after a change starts nothing", async () => {
    await show({ programs });
    const tile = getByRole("button", "Wetter");
    await act(async () => { tile.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
    await front("editor");
    await wait(80);
    expect(names()).toEqual(["Wetter"]);
    await act(async () => { window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); });
    await click(tile);
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "shortcut.run")).toHaveLength(1);
    await wait(750);
    expect(names()).toEqual(["Speichern", "Suchen"]);
    // The finger was on its way to what stood there before.
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "shortcut.run")).toHaveLength(1);
    await wait(400);
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "shortcut.run")).toHaveLength(2);
  });
});

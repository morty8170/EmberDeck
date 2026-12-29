// "Shortcuts" in the settings: every card with shortcuts leads into its editor, and a button that stands on no card is still there.
// happy-dom, no host; names are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { editWidgetEvent, type EditRequest } from "../editor/entrances";
import { defaultProfile, newWidget } from "../profile";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Shortcut, WidgetConfig } from "../types";
const studio: unknown[] = [];
vi.mock("../devices/studio/openAt", async (original) => ({ ...(await original<object>()), openStudioAt: (place: unknown) => { studio.push(place); } }));
import { ShortcutPlaces } from "./ShortcutPlaces";

const page = (id: string, label: string, over: Partial<Shortcut> = {}): Shortcut => ({ id, label, type: "url", target: `https://example.com/${id}`, ...over });
const asked: string[] = [], listen = (event: Event) => { asked.push((event as CustomEvent<EditRequest>).detail.id); };
async function show(configs: WidgetConfig[], shortcuts = [page("a", "Wetter"), page("b", "Karte")]) {
  const profile = defaultProfile();
  profile.shortcuts = shortcuts;
  profile.layouts.standard = [...configs.map((config, i) => ({ id: `p${i}`, name: `Raum ${i + 1}`, widgets: [{ ...newWidget("shortcuts"), id: `w${i}`, config }] })), { id: "rest", name: "Rest", widgets: [{ ...newWidget("clock"), id: "clock" }] }];
  fakeDeck.reset({ profile });
  await render(<ShortcutPlaces />);
}
beforeEach(() => { asked.length = 0; studio.length = 0; window.addEventListener(editWidgetEvent, listen); });
afterEach(() => { cleanup(); window.removeEventListener(editWidgetEvent, listen); });
const text = () => document.body.textContent!;

describe("the cards", () => {
  it("each says what it shows and where it lies, and opens in its editor", async () => {
    await show([{}, { shortcutIds: ["b"] }]);
    expect(allByRole("button").map(nameOf)).toEqual([expect.stringMatching(/^Wetter, Karte.*Raum 1.*2 Shortcuts/), expect.stringMatching(/^Karte.*Raum 2.*1 Shortcut$/)]);
    await click(allByRole("button")[1]!);
    expect(asked).toEqual(["w1"]);
    expect(text()).not.toContain("Auf keiner Karte");
  });
  it("those of the other views and of a device are listed too, each with its way there", async () => {
    await show([{ shortcutIds: ["a"] }]);
    const card = (id: string) => ({ ...newWidget("shortcuts"), id, config: { shortcutIds: ["b"] } });
    fakeDeck.profile.layouts.gaming = [{ id: "g", name: "Spiele", widgets: [card("w-game")] }];
    fakeDeck.profile.deviceLayouts = [{ id: "dl", name: "Küche", form: "tablet", mode: "custom", hidden: [], pages: [{ id: "x", name: "Seite", widgets: [card("w-dev")] }] }, { id: "d2", name: "Flur", form: "phone", mode: "auto", hidden: [], pages: [{ id: "y", name: "Alt", widgets: [card("w-old")] }] }] as unknown as typeof fakeDeck.profile.deviceLayouts;
    cleanup();
    await render(<ShortcutPlaces />);
    expect(allByRole("button").map((one) => one.querySelector("small")?.textContent)).toEqual([expect.stringMatching(/^Seite „Raum 1“/), expect.stringMatching(/^Gaming · Seite „Spiele“/), expect.stringMatching(/^Küche · Seite „Seite“/)]);
    await click(allByRole("button")[1]!);
    expect(asked).toEqual(["w-game"]);
    await click(allByRole("button")[2]!);
    expect([asked, studio]).toEqual([["w-game"], [{ half: "design" }]]);
  });
  it("without one it says how to get one", async () => {
    await show([], []);
    expect(text()).toContain("„Layout anpassen“, dann „Widget“");
  });
});
describe("a shortcut on no card", () => {
  it("is listed, can be put on a card, and can be deleted with a way back", async () => {
    await show([{ shortcutIds: ["b"] }]);
    expect(text()).toContain("Auf keiner Karte");
    await click(getByRole("button", "„Wetter“ auf eine Karte legen"));
    expect([fakeDeck.profile.layouts.standard[0]!.widgets[0]!.config.shortcutIds, asked]).toEqual([["b", "a"], ["w0"]]);
    expect(text()).not.toContain("Auf keiner Karte");
    await act(async () => { fakeDeck.actions.undo(); });
    await click(getByRole("button", "„Wetter“ löschen"));
    expect(fakeDeck.profile.shortcuts.map(({ id }) => id)).toEqual(["b"]);
    await act(async () => { fakeDeck.actions.toast.mock.calls.at(-1)![1]!.run(); });
    expect(fakeDeck.profile.shortcuts.map(({ id }) => id)).toEqual(["a", "b"]);
  });
  it("opens in the editor without a card: a change counts, and what still starts from somewhere cannot be removed", async () => {
    await show([{ shortcutIds: ["b"], longPress: { kind: "shortcut", id: "a" } }]);
    await click(getByRole("button", /^Wetter/));
    for (let i = 0; i < 40 && !document.querySelector(".we-layer"); i++) await act(async () => { await new Promise((done) => setTimeout(done, 25)); });
    expect([document.querySelector<HTMLInputElement>(".we-layer .we-name input")!.value, queryByRole("button", "Ganze Karte einstellen")]).toEqual(["Wetter", null]);
    await click(getByRole("button", "Knopf löschen"));
    expect(document.querySelector(".we-notice")!.textContent).toContain("startet noch");
    await click(getByRole("button", "Symbol ändern"));
    await click(getByRole("radio", "Stern"));
    expect([fakeDeck.profile.shortcuts.find(({ id }) => id === "a")!.sign, fakeDeck.profile.layouts.standard[0]!.widgets[0]!.config.shortcutIds]).toEqual(["star", ["b"]]);
  });
  it("one a widget still starts says so and cannot be deleted here; one that only belongs to such a widget is not listed", async () => {
    await show([{ shortcutIds: ["b"], longPress: { kind: "shortcut", id: "a" } }], [page("a", "Wetter"), page("b", "Karte")]);
    expect(text()).toContain("Startet aus einem eigenen Widget oder beim langen Drücken.");
    expect(queryByRole("button", "„Wetter“ löschen")).toBeNull();
    cleanup();
    await show([{ shortcutIds: ["b"], longPress: { kind: "shortcut", id: "a" } }], [page("a", "Wetter", { own: true }), page("b", "Karte")]);
    expect(text()).not.toContain("Wetter");
  });
});

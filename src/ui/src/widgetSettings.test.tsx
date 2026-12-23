// Component tests (happy-dom, no host): duplicating or moving a widget in its settings keeps what was just changed in
// the dialog, names a smaller size when free room made the widget smaller, and a move shows the target page.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, focus, getByRole, queryByRole, render, type } from "./test/dom";
import { WidgetSettings } from "./dialogs";
import { defaultProfile, newWidget, uid } from "./profile";
import { confirmArmMs } from "./twoStep";
import type { Profile, Widget } from "./types";

const clock = (x: number, y: number, w: number, h: number, extra: Partial<Widget> = {}): Widget => ({ ...newWidget("clock", x, y), w, h, ...extra });
/** Start with the given pages (each a list of widgets); the first widget of the first page is the one being set up. */
function start(...pages: Widget[][]): { profile: Profile; widget: Widget } {
  const profile = defaultProfile();
  profile.layouts.standard = pages.map((widgets, i) => ({ id: uid(), name: ["Erste", "Zweite"][i], widgets }));
  fakeDeck.reset({ profile });
  return { profile: fakeDeck.profile, widget: fakeDeck.profile.layouts.standard[0].widgets[0] };
}
const page = (index: number) => fakeDeck.profile.layouts.standard[index];
const onClose = vi.fn();
const onPage = vi.fn();
const open = (pageId: string, widget: Widget) =>
  render(<WidgetSettings mode="standard" pageId={pageId} widget={widget} onClose={onClose} onPage={onPage} />);

beforeEach(() => { onClose.mockReset(); onPage.mockReset(); });
afterEach(cleanup);

describe("duplicating a widget", () => {
  it("copies the label typed just before, also onto the original, and names the smaller size of the copy", async () => {
    const { profile, widget } = start([clock(0, 0, 6, 6), clock(6, 0, 6, 3)]);
    await open(profile.layouts.standard[0].id, widget);
    await type(getByRole("textbox", "Beschriftung"), "Küchenuhr");
    await click(getByRole("button", "Duplizieren"));
    const [original, , copy] = page(0).widgets;
    expect(copy).toMatchObject({ kind: "clock", x: 6, y: 3, w: 6, h: 3, config: { title: "Küchenuhr" } });
    expect(copy.id).not.toBe(original.id);
    expect(original.config.title).toBe("Küchenuhr");
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringMatching(/Kopie.*6 × 3/));
    expect(onClose).toHaveBeenCalled();
  });

  it("says nothing about the size when the copy has the full size", async () => {
    const { profile, widget } = start([clock(0, 0, 4, 3)]);
    await open(profile.layouts.standard[0].id, widget);
    await click(getByRole("button", "Duplizieren"));
    expect(page(0).widgets[1]).toMatchObject({ x: 4, y: 0, w: 4, h: 3 });
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("position and size", () => {
  const more = (field: string) => click(getByRole("button", `${field} erhöhen`));
  const offer = () => queryByRole("button", "Plätze tauschen");
  const taken = "Dort liegt schon ein anderes Widget. Erst dieses verschieben oder verkleinern.";
  const places = () => page(0).widgets.map(({ x, y, w, h }) => [x, y, w, h]);
  const between = () => start([clock(0, 0, 4, 3), clock(4, 0, 8, 3, { config: { title: "Küchenuhr" } }), clock(0, 4, 12, 2)]);

  it("offers to change places with the one widget in the way, as one step to undo", async () => {
    const { profile, widget } = between();
    await open(profile.layouts.standard[0].id, widget);
    expect(offer()).toBeNull();
    await more("Spalte");
    expect(places()[0]).toEqual([0, 0, 4, 3]);
    expect(getByRole("status", "Dort liegt „Küchenuhr“.")).toBeTruthy();
    // In the window itself: Tab does not reach a note beside it, and that is gone after a moment.
    expect(getByRole("dialog").contains(offer())).toBe(true);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    await focus(offer()!);
    await click(offer()!);
    expect(places()).toEqual([[4, 0, 8, 3], [0, 0, 4, 3], [0, 4, 12, 2]]);
    // The button is gone; the keyboard goes on at the top of its section.
    expect(offer()).toBeNull();
    expect(document.activeElement?.textContent).toBe("Position und Größe");
    await act(async () => { fakeDeck.actions.undo(); });
    expect(places()).toEqual([[0, 0, 4, 3], [4, 0, 8, 3], [0, 4, 12, 2]]);
  });

  it("takes the offer back once the widget lies elsewhere", async () => {
    const { profile, widget } = between();
    await open(profile.layouts.standard[0].id, widget);
    await more("Spalte");
    expect(offer()).not.toBeNull();
    await more("Zeile");
    expect(offer()).toBeNull();
    expect(places()[0]).toEqual([0, 1, 4, 3]);
  });

  it("only says that the place is taken where more size is wanted, or where the two cannot change places", async () => {
    const roomy = between();
    await open(roomy.profile.layouts.standard[0].id, roomy.widget);
    await more("Breite");
    expect(offer()).toBeNull();
    expect(fakeDeck.actions.toast).toHaveBeenCalledExactlyOnceWith(taken);
    cleanup();
    const { profile, widget } = start([clock(0, 0, 2, 3), { ...newWidget("controls", 2, 0), w: 6, h: 3 }]);
    await open(profile.layouts.standard[0].id, widget);
    await more("Spalte");
    expect(offer()).toBeNull();
    expect(fakeDeck.actions.toast).toHaveBeenCalledExactlyOnceWith(taken);
  });
});

describe("removing a widget", () => {
  const dialog = () => getByRole("dialog", "Widget „Küchenuhr“ entfernen?");
  const confirm = async () => {
    await act(async () => { await new Promise((done) => setTimeout(done, confirmArmMs + 30)); });
    await click(getByRole("button", "Entfernen", dialog()));
  };

  it("asks with the card's name; a double tap or Cancel removes nothing", async () => {
    const { profile, widget } = start([clock(0, 0, 4, 3, { config: { title: "Küchenuhr" } })]);
    await open(profile.layouts.standard[0].id, widget);
    await click(getByRole("button", "Entfernen"));
    await click(getByRole("button", "Entfernen", dialog()));
    expect(page(0).widgets).toHaveLength(1);
    await click(getByRole("button", "Abbrechen", dialog()));
    expect(page(0).widgets).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers Undo afterwards, which brings the card back as it was, with what was just changed", async () => {
    const { profile, widget } = start([clock(0, 0, 4, 3, { config: { title: "Küchenuhr" } }), clock(4, 0, 4, 3)]);
    await open(profile.layouts.standard[0].id, widget);
    await click(getByRole("switch", "Titelzeile ausblenden"));
    await click(getByRole("button", "Entfernen"));
    await confirm();
    expect(page(0).widgets.map((w) => w.x)).toEqual([4]);
    expect(onClose).toHaveBeenCalledTimes(1);
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect([text, action?.label]).toEqual(["Widget „Küchenuhr“ entfernt.", "Rückgängig"]);
    await act(async () => action!.run());
    expect(page(0).widgets[0]).toMatchObject({ id: widget.id, x: 0, w: 4, h: 3, config: { title: "Küchenuhr", hideTitle: true } });
    // Pressed again or with the place taken meanwhile: nothing doubles, nothing overlaps.
    await act(async () => action!.run());
    expect(page(0).widgets).toHaveLength(2);
    await act(async () => fakeDeck.actions.update((p) => { p.layouts.standard[0].widgets = [clock(2, 0, 4, 3)]; }));
    await act(async () => action!.run());
    expect(page(0).widgets).toHaveLength(1);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Der Platz ist inzwischen belegt. Das Widget kommt nicht zurück.");
  });
});

describe("moving a widget to another page", () => {
  it("shows the target page, names the smaller size and keeps the change made in the dialog", async () => {
    const { profile, widget } = start([clock(0, 0, 6, 6, { portrait: { x: 0, y: 0, w: 6, h: 6 } })], [clock(0, 0, 12, 3)]);
    await open(profile.layouts.standard[0].id, widget);
    await type(getByRole("textbox", "Beschriftung"), "Wanduhr");
    await click(getByRole("radio", "Zweite", getByRole("radiogroup", "Auf andere Seite verschieben")));
    await click(getByRole("button", "Verschieben"));
    expect(page(0).widgets).toHaveLength(0);
    const moved = page(1).widgets.find((w) => w.id === widget.id)!;
    expect(moved).toMatchObject({ x: 0, y: 3, w: 6, h: 3, config: { title: "Wanduhr" } });
    // The portrait place belonged to the old page.
    expect(moved.portrait).toBeUndefined();
    expect(onPage).toHaveBeenCalledWith(1);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringMatching(/Zielseite.*6 × 3/));
  });

  it("shows the target page without a size note when the widget keeps its size", async () => {
    const { profile, widget } = start([clock(0, 0, 4, 3)], []);
    await open(profile.layouts.standard[0].id, widget);
    await click(getByRole("radio", "Zweite"));
    await click(getByRole("button", "Verschieben"));
    expect(page(1).widgets[0]).toMatchObject({ id: widget.id, w: 4, h: 3 });
    expect(onPage).toHaveBeenCalledWith(1);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

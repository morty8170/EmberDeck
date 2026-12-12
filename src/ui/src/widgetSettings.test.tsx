// Component tests (happy-dom, no host): duplicating or moving a widget in its settings keeps what was just changed in
// the dialog, names a smaller size when free room made the widget smaller, and a move shows the target page.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, render, type } from "./test/dom";
import { WidgetSettings } from "./dialogs";
import { defaultProfile, newWidget, uid } from "./profile";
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

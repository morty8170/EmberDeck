// Component tests (happy-dom, no host) for usePages: page changes with their direction, adding and removing pages in the
// layout editor (limits, second tap for a page with widgets), the first page after a change of view, and the grid's
// stable layout handler. DeckContext is a fake. Pages are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { useProfile } from "../DeckContext";
import { defaultProfile, newWidget } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import type { Mode, Profile } from "../types";
import { usePages } from "./usePages";

function threePages(): Profile {
  const p = defaultProfile();
  const first = p.layouts.standard[0];
  p.layouts.standard = [first, { id: "p2", name: "Zwei", widgets: [newWidget("clock")] }, { id: "p3", name: "Drei", widgets: [] }];
  return p;
}
let pages: ReturnType<typeof usePages>;
function Probe({ mode = "standard" }: { mode?: Mode }) { pages = usePages(useProfile(), mode); return null; }
const ids = () => fakeDeck.profile.layouts.standard.map((p) => p.id);

beforeEach(() => fakeDeck.reset({ profile: threePages() }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("usePages", () => {
  it("changes pages within the view and remembers the direction", async () => {
    await render(<Probe />);
    expect([pages.pageIndex, pages.pageSwipe]).toEqual([0, undefined]);
    await act(async () => pages.goToPage(2));
    expect([pages.pageIndex, pages.pageSwipe, pages.page.id]).toEqual([2, "next", "p3"]);
    await act(async () => pages.goToPage(99));
    expect(pages.pageIndex).toBe(2);
    await act(async () => pages.goToPage(-5));
    expect([pages.pageIndex, pages.pageSwipe]).toEqual([0, "prev"]);
  });

  it("starts a new view on its first page", async () => {
    await render(<Probe />);
    await act(async () => pages.goToPage(1));
    await render(<Probe mode="gaming" />);
    expect([pages.pageIndex, pages.pageSwipe]).toEqual([0, undefined]);
    expect(pages.pages).toBe(fakeDeck.profile.layouts.gaming);
  });

  it("opens the page inserted by the library in the same update", async () => {
    await render(<Probe />);
    await act(async () => {
      fakeDeck.actions.update((profile: Profile) => {
        profile.layouts.standard.push({ id: "p4", name: "Vier", widgets: [newWidget("clock")] });
      });
      pages.goToInsertedPage(3);
    });
    expect([pages.pageIndex, pages.pageSwipe, pages.page.id]).toEqual([3, "next", "p4"]);
  });

  it("adds a page at the end and shows it, at most twelve", async () => {
    await render(<Probe />);
    await act(async () => pages.addPage());
    expect(fakeDeck.profile.layouts.standard).toHaveLength(4);
    expect(fakeDeck.profile.layouts.standard[3].name).toBe("Seite 4");
    expect([pages.pageIndex, pages.pageSwipe]).toEqual([3, "next"]);
    for (let i = 0; i < 10; i++) await act(async () => pages.addPage());
    expect(fakeDeck.profile.layouts.standard).toHaveLength(12);
  });

  it("removes the page shown and goes to the one before, never the last page", async () => {
    await render(<Probe />);
    await act(async () => pages.goToPage(2));
    await act(async () => pages.removePage());
    expect(ids()).toHaveLength(2);
    expect(ids()).not.toContain("p3");
    expect([pages.pageIndex, pages.pageSwipe]).toEqual([1, "prev"]);
    await act(async () => pages.removePage());
    await act(async () => pages.removePage());
    expect(ids()).toHaveLength(1);
  });

  it("asks for a second tap within 3.5 s before removing a page with widgets", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(<Probe />);
    await act(async () => pages.goToPage(1));
    await act(async () => pages.askRemovePage());
    expect(pages.confirmRemove).toBe(true);
    expect(ids()).toContain("p2");
    await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
    expect(pages.confirmRemove).toBe(false);
    await act(async () => pages.askRemovePage());
    await act(async () => pages.askRemovePage());
    expect(ids()).not.toContain("p2");
    expect(pages.confirmRemove).toBe(false);
    // An empty page goes at the first tap.
    await act(async () => pages.goToPage(1));
    await act(async () => pages.askRemovePage());
    expect(ids()).toHaveLength(1);
  });

  it("writes a new layout to the page shown, with a handler that stays the same while the page does", async () => {
    await render(<Probe />);
    await act(async () => pages.goToPage(2));
    const handler = pages.onLayout;
    const widget = newWidget("notes");
    await act(async () => handler([widget]));
    expect(fakeDeck.profile.layouts.standard[2].widgets.map((w) => w.id)).toEqual([widget.id]);
    expect(pages.onLayout).toBe(handler);
    await act(async () => pages.goToPage(0));
    expect(pages.onLayout).not.toBe(handler);
  });
});

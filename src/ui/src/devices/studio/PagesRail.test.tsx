// Component tests (happy-dom, no host) of the pages at the right of "Handy & Tablet": what a screen reader hears, showing and
// sorting pages with the keys, the mouse and a finger, the menu of a page and its name, and what stands there when a page
// has no room, is the last one or the twelfth.
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../../i18n";
import { allByRole, blur, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, type } from "../../test/dom";
import type { WidgetKind } from "../../types";
import { addPage, addWidget, movePage, newPage, removePage, renamePage, tidyPage, widgetOf } from "../layout/model";
import type { PageSet } from "../layout/types";
import { lineWidth, pageLabel, PagesRail, picturesOf } from "./PagesRail";
import { reveal } from "./pageSort";
import { StudioRoomContext, type StudioRoom } from "./store";

// The pictures come from a phone page of their own (Still.test.tsx).
vi.mock("./Still", () => ({ StillPage: () => null }));

const device = { info: null, name: "Handy", form: "phone", width: 390, height: 844 } as const;
/** Pages with these names; each holds the kinds given for it. */
function pagesWith(...entries: [name: string, ...kinds: WidgetKind[]][]): PageSet {
  let set: PageSet = { form: "phone", pages: [newPage(0, false)] };
  entries.forEach(([name, ...kinds], index) => {
    if (index) set = addPage(set)!.set;
    for (const kind of kinds) set = addWidget(set, index, { kind }, "portrait")!.set;
    if (name) set = renamePage(set, index, name);
  });
  return set;
}
const three = () => pagesWith(["Start", "clock", "weather"], ["Medien", "media"], ["Zuhause"]);

interface RoomProps { pages: PageSet; half?: "design" | "settings"; ready?: boolean; hand?: { kind: WidgetKind; name: string; id: string | null } | null; over?: number | null; full?: number }
/** Stands in for the studio's store: pages that change the way the layout core says. */
function Room({ pages, half = "design", ready = true, hand = null, over = null, full = -1 }: RoomProps) {
  const [set, setSet] = useState(pages), [page, showPage] = useState(0);
  const change = (next: PageSet | null, to = page) => { if (next) { setSet(next); showPage(to); } };
  const room = {
    half, hand, dropPage: over, dropRoom: over !== full, choice: ready ? { kind: "sample", form: "phone" } : null,
    studio: { device, set, page, side: "portrait", showPage, hasRoom: (_kind: WidgetKind, index: number) => index !== full },
    addPage: () => { const added = addPage(set); if (added) change(added.set, added.page); },
    renamePage: (index: number, name: string) => change(renamePage(set, index, name)),
    movePage: (from: number, to: number) => { const next = movePage(set, from, to); change(next, next.pages.findIndex((p) => p.id === set.pages[page].id)); },
    removePage: (index: number) => change(removePage(set, index), Math.min(page, set.pages.length - 2)),
    tidyPage: (index: number) => change(tidyPage(set, index, "portrait")),
  } as unknown as StudioRoom;
  return <div className="app"><div className="phone-studio"><StudioRoomContext.Provider value={room}><PagesRail /></StudioRoomContext.Provider></div></div>;
}

const list = () => document.querySelector("ol")!;
const items = () => [...document.querySelectorAll<HTMLElement>("li[data-page]")];
const buttons = () => items().map((item) => item.querySelector("button")!);
/** The names as they stand below the pictures. */
const names = () => items().map((item) => item.querySelector(".st-page-name")!.textContent);
const shown = () => document.querySelector('[aria-current="page"]')!;
const said = () => document.querySelector(".st-pages [role=status]")!.textContent;
const press = (element: Element, value: string, init: KeyboardEventInit = {}) =>
  act(async () => { element.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true, ...init })); });
const openMenu = async () => { await click(shown()); return getByRole("dialog"); };
/** What a screen reader says after the name of an entry. */
const why = (entry: Element) => document.getElementById(entry.getAttribute("aria-describedby")!)!.textContent;

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); setLanguage("de"); });

describe("the pages", () => {
  it("are buttons with their name, their place and what they hold, and one stop for Tab", async () => {
    await render(<Room pages={pagesWith(["Start", "clock", "weather"], ["Medien", "media"], [""])} />);
    expect(buttons().map(nameOf)).toEqual(["Start, Seite 1 von 3, 2 Widgets", "Medien, Seite 2 von 3, 1 Widget", "Seite 3 von 3, leer"]);
    expect(buttons().map((button) => button.tabIndex)).toEqual([0, -1, -1]);
    expect(shown()).toBe(buttons()[0]);
    expect(getByRole("button", "Neue Seite")).toBeTruthy();
    // Every page tells the studio's gesture which one it is; "Neue Seite" is the one after the last.
    expect([...list().querySelectorAll("[data-drop-page]")].map((item) => item.getAttribute("data-drop-page"))).toEqual(["0", "1", "2", "3"]);
  });

  it("say the same in English", async () => {
    setLanguage("en");
    await render(<Room pages={pagesWith(["Home", "clock", "weather"], ["Media", "media"], [""])} />);
    expect(buttons().map(nameOf)).toEqual(["Home, Page 1 of 3, 2 widgets", "Media, Page 2 of 3, 1 widget", "Page 3 of 3, empty"]);
    expect(getByRole("button", "Add page")).toBeTruthy();
    const menu = await openMenu();
    expect(nameOf(menu)).toBe("Page “Home”");
    expect(allByRole("button", menu).map(nameOf)).toEqual(["Rename", "Move up", "Move down", "Close gaps", "Delete page"]);
    await press(menu.querySelector("button")!, "Escape");
    await focus(shown());
    await press(shown(), "ArrowDown", { shiftKey: true });
    expect(said()).toBe("“Home” is now page 2 of 3.");
  });

  it("stay empty until the device's pages are known", async () => {
    await render(<Room pages={three()} ready={false} />);
    expect(list().children).toHaveLength(0);
  });

  it("keep one place for both sides, and pictures that fit into the column", () => {
    for (const column of [{ width: 118, height: 560 }, { width: 92, height: 340 }, { width: 128, height: 900 }]) for (const [width, height] of [[390, 844], [820, 1180]]) {
      const { portrait, landscape, room } = picturesOf({ width, height }, column);
      expect(portrait.height).toBe(room);
      expect(landscape.height).toBeLessThanOrEqual(room);
      for (const picture of [portrait, landscape]) expect(picture.width).toBeLessThanOrEqual(column.width - 5);
      expect(landscape.width / landscape.height).toBeCloseTo(height / width, 1);
    }
  });

  it("have names of whole words in up to two lines, which know how wide they are: a long one gets smaller before it ends in dots", async () => {
    await render(<Room pages={pagesWith(["Start"], ["Arbeitsplatz oben"], ["PC-Steuerung und Küche"])} />);
    const lines = items().map((item) => item.querySelector<HTMLElement>(".st-page-name")!), wide = lines.map((line) => Number(line.style.getPropertyValue("--em")));
    expect(lines.map((line) => [...line.children].map((word) => word.textContent))).toEqual([["Start"], ["Arbeitsplatz", "oben"], ["PC-", "Steuerung", "und", "Küche"]]);
    expect(names()).toEqual(["Start", "Arbeitsplatz oben", "PC-Steuerung und Küche"]);
    // The longer one of the two lines counts.
    expect(wide[0]).toBeLessThan(wide[1]);
    expect(wide[1]).toBeCloseTo(lineWidth("Arbeitsplatz"), 1);
    expect(wide[2]).toBeCloseTo(lineWidth("PC-") + .29 + lineWidth("Steuerung"), 1);
  });

  it("say a name in a hint only while its lines do not show all of it", async () => {
    await render(<Room pages={pagesWith(["Start"], ["Benachrichtigungen"], ["Arbeitsplatz im Dachgeschoss links"])} />);
    const over = (index: number) => act(async () => { items()[index].querySelector(".st-page-body")!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
    const hints = () => items().map((item) => item.querySelector<HTMLElement>(".st-page-body")!.title);
    // happy-dom has no layout: one word is wider than its line, one name longer than its two lines.
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) { return this.textContent === "Benachrichtigungen" ? 109 : 0; });
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) { return this.textContent!.endsWith("links") && this.className === "st-page-name" ? 47 : 0; });
    for (const index of [0, 1, 2]) await over(index);
    expect(hints()).toEqual(["", "Benachrichtigungen", "Arbeitsplatz im Dachgeschoss links"]);
  });

  it("are called by their number only once", () => {
    expect(pageLabel("Seite 2", 1, 3, 0)).toBe("Seite 2 von 3, leer");
    // Moved elsewhere it keeps its name, so both are said.
    expect(pageLabel("Seite 2", 2, 3, 0)).toBe("Seite 2, Seite 3 von 3, leer");
  });
});

describe("a tap", () => {
  it("shows a page, and opens the menu of the one shown", async () => {
    await render(<Room pages={three()} />);
    await click(buttons()[1]);
    expect(shown()).toBe(buttons()[1]);
    expect(queryByRole("dialog")).toBeNull();
    expect(nameOf(await openMenu())).toBe("Seite „Medien“");
    expect(shown().getAttribute("aria-expanded")).toBe("true");
    await click(shown());
    expect(queryByRole("dialog")).toBeNull();
  });

  it("twice in a row only shows it", async () => {
    await render(<Room pages={three()} />);
    await click(buttons()[1]);
    await act(async () => { buttons()[1].dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 })); });
    expect(queryByRole("dialog")).toBeNull();
  });

  it("on the three dots of another page opens its menu at once; they come with the mouse, a finger there only shows it", async () => {
    await render(<Room pages={three()} />);
    const dots = (index: number) => items()[index].querySelector(".st-page-more")!;
    const tap = (index: number, pointerType: string) => act(async () => { dots(index).dispatchEvent(new PointerEvent("click", { bubbles: true, cancelable: true, detail: 1, pointerType })); });
    await tap(1, "touch");
    expect(shown()).toBe(buttons()[1]);
    expect(queryByRole("dialog")).toBeNull();
    await tap(2, "mouse");
    expect(shown()).toBe(buttons()[2]);
    expect(nameOf(getByRole("dialog"))).toBe("Seite „Zuhause“");
    // They are part of the page's button: no name, no stop of their own.
    expect(nameOf(buttons()[2])).toBe("Zuhause, Seite 3 von 3, leer");
    expect(allByRole("button", items()[2])).toHaveLength(1);
  });

  it("with the right button shows a page and its menu", async () => {
    await render(<Room pages={three()} />);
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    await act(async () => { buttons()[2].dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(shown()).toBe(buttons()[2]);
    expect(nameOf(getByRole("dialog"))).toBe("Seite „Zuhause“");
  });
});

describe("the keys", () => {
  it("go from page to page, to the first and the last, and not past the ends", async () => {
    await render(<Room pages={three()} />);
    await focus(buttons()[0]);
    for (const [name, index] of [["ArrowDown", 1], ["ArrowRight", 2], ["ArrowDown", 2], ["ArrowUp", 1], ["End", 2], ["Home", 0], ["ArrowLeft", 0]] as const) {
      await press(document.activeElement!, name);
      expect(shown()).toBe(buttons()[index]);
      expect(document.activeElement).toBe(buttons()[index]);
    }
    expect(names()).toEqual(["Start", "Medien", "Zuhause"]);
  });

  it("sort with Shift; the page keeps the focus, stays the one shown, and its new place is said", async () => {
    await render(<Room pages={three()} />);
    await focus(buttons()[0]);
    await press(buttons()[0], "ArrowDown", { shiftKey: true });
    expect(names()).toEqual(["Medien", "Start", "Zuhause"]);
    expect(shown()).toBe(buttons()[1]);
    expect(document.activeElement).toBe(buttons()[1]);
    expect(said()).toBe("„Start“ ist jetzt Seite 2 von 3.");
    await press(document.activeElement!, "End", { shiftKey: true });
    expect(names()).toEqual(["Medien", "Zuhause", "Start"]);
    // At the end nothing moves and nothing is said again.
    await press(document.activeElement!, "ArrowDown", { shiftKey: true });
    expect(names()).toEqual(["Medien", "Zuhause", "Start"]);
    expect(said()).toBe("„Start“ ist jetzt Seite 3 von 3.");
  });

  it("leave other shortcuts alone", async () => {
    await render(<Room pages={three()} />);
    await press(buttons()[0], "ArrowDown", { ctrlKey: true });
    await press(buttons()[0], "z", { ctrlKey: true });
    expect(shown()).toBe(buttons()[0]);
  });
});

describe("the name of a page", () => {
  const field = () => getByRole("textbox", "Seitenname") as HTMLInputElement;
  it("is written in its place: Enter keeps it, and the focus goes back", async () => {
    await render(<Room pages={three()} />);
    await focus(buttons()[1]);
    await press(buttons()[1], "F2");
    expect(field().value).toBe("Medien");
    expect(document.activeElement).toBe(field());
    await type(field(), "  Musik  ");
    // The arrows move in the text, not from page to page.
    await key(field(), "ArrowDown");
    expect(shown()).toBe(buttons()[0]);
    await key(field(), "Enter");
    expect(names()).toEqual(["Start", "Musik", "Zuhause"]);
    expect(queryByRole("textbox")).toBeNull();
    expect(document.activeElement).toBe(buttons()[1]);
  });

  it("stays as it was with Escape, and nothing behind it closes", async () => {
    const behind = vi.fn();
    document.addEventListener("keydown", behind);
    await render(<Room pages={three()} />);
    await focus(buttons()[0]);
    await press(buttons()[0], "F2");
    await type(field(), "Weg");
    behind.mockClear();
    await key(field(), "Escape");
    expect(names()[0]).toBe("Start");
    expect(document.activeElement).toBe(buttons()[0]);
    expect(behind).not.toHaveBeenCalled();
    document.removeEventListener("keydown", behind);
  });

  it("is kept when one goes on elsewhere; without one the page is called by its number", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    await render(<Room pages={three()} />);
    await focus(buttons()[2]);
    await press(buttons()[2], "F2");
    await type(field(), "Küche");
    await blur(field());
    expect(names()[2]).toBe("Küche");
    await press(buttons()[2], "F2");
    await type(field(), " ");
    await key(field(), "Enter");
    expect(names()[2]).toBe("Seite 3");
  });

  it("stays open while another window is in front, and waits for a composed character", async () => {
    await render(<Room pages={three()} />);
    await press(buttons()[0], "F2");
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    await blur(field());
    expect(field()).toBeTruthy();
    await press(field(), "Enter", { isComposing: true });
    expect(field()).toBeTruthy();
  });
});

describe("the menu", () => {
  it("renames, sorts, and gives the focus to its first entry", async () => {
    await render(<Room pages={three()} />);
    let menu = await openMenu();
    expect(getByRole("heading", "Start", menu)).toBeTruthy();
    expect(nameOf(document.activeElement!)).toBe("Umbenennen");
    expect(getByRole("button", "Nach oben", menu).getAttribute("aria-disabled")).toBe("true");
    await click(getByRole("button", "Nach unten", menu));
    expect(names()).toEqual(["Medien", "Start", "Zuhause"]);
    expect(queryByRole("dialog")).toBeNull();
    menu = await openMenu();
    await press(document.activeElement!, "ArrowDown");
    expect(nameOf(document.activeElement!)).toBe("Nach oben");
    await press(document.activeElement!, "ArrowUp");
    await press(document.activeElement!, "ArrowUp");
    expect(nameOf(document.activeElement!)).toBe("Seite löschen");
    await click(getByRole("button", "Umbenennen", menu));
    expect(document.activeElement).toBe(getByRole("textbox", "Seitenname"));
  });

  it("closes gaps where there are some, and says so where there are none", async () => {
    const pages = pagesWith(["Start", "clock", "weather"]), id = pages.pages[0].widgets[1].id, before = structuredClone(widgetOf(pages, id)!.portrait);
    // Arranged by hand with a free row above the second card.
    const page = structuredClone(pages.pages[0]);
    delete page.follow;
    page.widgets[1].portrait!.y += 1;
    await render(<Room pages={{ form: "phone", pages: [page] }} />);
    let menu = await openMenu();
    const tidy = getByRole("button", "Lücken schließen", menu);
    expect(tidy.getAttribute("aria-disabled")).toBeNull();
    await click(tidy);
    expect(before).toBeTruthy();
    menu = await openMenu();
    expect(getByRole("button", "Lücken schließen", menu).getAttribute("aria-disabled")).toBe("true");
    expect(why(getByRole("button", "Lücken schließen", menu))).toBe("Hier sind keine Lücken.");
  });

  it("deletes a page and puts the focus on the one shown then; the last one stays, and it says why", async () => {
    await render(<Room pages={pagesWith(["Start"], ["Medien"])} />);
    await click(getByRole("button", "Seite löschen", await openMenu()));
    expect(names()).toEqual(["Medien"]);
    expect(document.activeElement).toBe(shown());
    const menu = await openMenu(), last = getByRole("button", "Seite löschen", menu);
    expect(last.getAttribute("aria-disabled")).toBe("true");
    expect(why(last)).toBe("Eine Seite bleibt immer.");
    expect(queryByRole("button", "Nach oben", menu)).toBeNull();
    await click(last);
    expect(names()).toEqual(["Medien"]);
  });
});

describe("a new page", () => {
  it("is shown and said; the twelfth takes the place of the button", async () => {
    await render(<Room pages={pagesWith(...Array.from({ length: 11 }, (_, i): [string] => [`Raum ${i + 1}`]))} />);
    await focus(getByRole("button", "Neue Seite"));
    await click(getByRole("button", "Neue Seite"));
    expect(items()).toHaveLength(12);
    expect(said()).toBe("Seite 12 von 12, leer");
    expect(shown()).toBe(buttons()[11]);
    expect(queryByRole("button", "Neue Seite")).toBeNull();
    expect(list().lastElementChild!.textContent).toBe("Mehr als zwölf Seiten gehen nicht.");
    expect(document.activeElement).toBe(shown());
  });
});

describe("a widget in the hand", () => {
  const clock = { kind: "clock", name: "Uhr & Datum", id: null } as const;
  it("shows the page it is held over, and which ones have no room", async () => {
    const pages = three();
    await render(<Room pages={pages} hand={clock} over={1} full={2} />);
    expect(items().map((item) => [item.dataset.over, item.dataset.full])).toEqual([[undefined, undefined], ["true", undefined], [undefined, "true"]]);
    expect(names()).toEqual(["Start", "Medien", "Zuhause"]);
    await render(<Room pages={pages} hand={clock} over={2} full={2} />);
    expect(names()).toEqual(["Start", "Medien", "Kein Platz"]);
    await render(<Room pages={pages} hand={clock} over={3} full={2} />);
    expect(document.querySelector<HTMLElement>(".st-page-add")!.dataset.over).toBe("true");
    await render(<Room pages={pages} />);
    expect(names()).toEqual(["Start", "Medien", "Zuhause"]);
    expect(document.querySelector("[data-over], [data-full]")).toBeNull();
  });

  it("always has room on the page it comes from", async () => {
    const pages = three();
    await render(<Room pages={pages} hand={{ ...clock, id: pages.pages[0].widgets[0].id }} over={1} full={0} />);
    expect(items().map((item) => item.dataset.full)).toEqual([undefined, undefined, undefined]);
  });
});

describe("in the settings half", () => {
  it("the pages are only looked at", async () => {
    await render(<Room pages={three()} half="settings" />);
    expect(queryByRole("button", "Neue Seite")).toBeNull();
    await click(shown());
    expect(queryByRole("dialog")).toBeNull();
    await focus(buttons()[0]);
    await press(buttons()[0], "ArrowDown", { shiftKey: true });
    await press(buttons()[0], "F2");
    expect(names()).toEqual(["Start", "Medien", "Zuhause"]);
    expect(queryByRole("textbox")).toBeNull();
    await press(buttons()[0], "ArrowDown");
    expect(shown()).toBe(buttons()[1]);
  });
});

describe("showing a page in the list", () => {
  /** Two places of 140 px and the way to a new page, in a list that is `over` px higher than its room: where it scrolls to. */
  const scrolls = (index: number, over: number, scrollTop = 0): number | undefined => {
    const own = document.createElement("ol"), scrollTo = vi.fn();
    const give = (target: Element, values: object) => Object.entries(values).forEach(([name, value]) => Object.defineProperty(target, name, { value }));
    own.innerHTML = "<li data-page></li><li data-page></li><li></li>";
    [...own.children].forEach((item, i) => give(item, { offsetTop: 6 + 140 * i, offsetHeight: 140 }));
    give(own, { scrollHeight: 440, clientHeight: 440 - over, scrollTop, scrollTo });
    reveal(own, index, false);
    return scrollTo.mock.calls[0]?.[0].top;
  };
  it("scrolls to it, but leaves a list alone that hides nothing but the room at its end", () => {
    expect([scrolls(1, 90), scrolls(0, 90, 90)]).toEqual([90, 0]);
    expect([scrolls(1, 3), scrolls(0, 3, 3)]).toEqual([undefined, undefined]);
  });
});

describe("dragging a page", () => {
  const STEP = 140;
  /** happy-dom has no layout: every place is 140 px high. */
  const layout = () => vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return 4 + STEP * [...(this.parentElement?.children ?? [])].indexOf(this); });
  const pointer = (type: string, target: EventTarget, y: number, init: PointerEventInit = {}) =>
    act(async () => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerId: 1, pointerType: "mouse", clientX: 50, clientY: y, ...init })); });
  const clicked = (element: Element) => act(async () => { element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
  const wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
  const transforms = () => items().map((item) => item.style.transform);
  const start = async (props: Partial<RoomProps> = {}) => {
    layout();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(<Room pages={three()} {...props} />);
  };

  it("sorts with the mouse after 5 px: the others make room, and it stays where it is let go", async () => {
    await start();
    await pointer("pointerdown", buttons()[0], 60);
    await pointer("pointermove", window, 63);
    expect(list().dataset.sorting).toBeUndefined();
    await pointer("pointermove", window, 60 + 1.6 * STEP);
    expect(items()[0].dataset.lifted).toBe("");
    expect(transforms()).toEqual([`translate3d(0, ${1.6 * STEP}px, 0)`, `translate3d(0, ${-STEP}px, 0)`, `translate3d(0, ${-STEP}px, 0)`]);
    await pointer("pointermove", window, 60 + 1.2 * STEP);
    expect(transforms()[2]).toBe("");
    await pointer("pointerup", window, 60 + 1.2 * STEP);
    // It glides to its place first.
    expect(names()).toEqual(["Start", "Medien", "Zuhause"]);
    await wait(180);
    expect(names()).toEqual(["Medien", "Start", "Zuhause"]);
    expect(transforms()).toEqual(["", "", ""]);
    expect(list().dataset.sorting).toBeUndefined();
    expect(said()).toBe("„Start“ ist jetzt Seite 2 von 3.");
    // The click the browser sends after it opens nothing; the next one does.
    await clicked(shown());
    expect(queryByRole("dialog")).toBeNull();
    await clicked(shown());
    expect(queryByRole("dialog")).toBeTruthy();
  });

  it("picks up the page under the hand while the last one still glides to its place", async () => {
    await start();
    await pointer("pointerdown", buttons()[0], 60);
    await pointer("pointermove", window, 60 + 2 * STEP);
    await pointer("pointerup", window, 60 + 2 * STEP);
    // "Medien" lies where the first page was, before the list knows the new order.
    await pointer("pointerdown", buttons()[1], 60);
    expect(names()).toEqual(["Medien", "Zuhause", "Start"]);
    await pointer("pointermove", window, 60 + STEP);
    expect(items().map((item) => item.dataset.lifted)).toEqual(["", undefined, undefined]);
    await pointer("pointerup", window, 60 + STEP);
    await wait(180);
    expect(names()).toEqual(["Zuhause", "Medien", "Start"]);
  });

  it("goes back with Escape, and nothing behind it closes", async () => {
    await start();
    const behind = vi.fn();
    document.addEventListener("keydown", behind);
    await pointer("pointerdown", buttons()[2], 300);
    await pointer("pointermove", window, 300 - 2 * STEP);
    expect(transforms()[0]).toBe(`translate3d(0, ${STEP}px, 0)`);
    await press(document.body, "Escape");
    expect(transforms().slice(0, 2)).toEqual(["", ""]);
    await wait(180);
    expect(names()).toEqual(["Start", "Medien", "Zuhause"]);
    expect(document.querySelector("[data-lifted]")).toBeNull();
    expect(behind).not.toHaveBeenCalled();
    document.removeEventListener("keydown", behind);
  });

  it("with a finger waits 250 ms; one that moves before that scrolls", async () => {
    await start();
    const finger = { pointerType: "touch" };
    await pointer("pointerdown", buttons()[0], 60, finger);
    await pointer("pointermove", window, 80, finger);
    await wait(400);
    expect(document.querySelector("[data-lifted]")).toBeNull();
    await pointer("pointerup", window, 80, finger);
    await pointer("pointerdown", buttons()[0], 60, finger);
    await wait(249);
    expect(document.querySelector("[data-lifted]")).toBeNull();
    await wait(1);
    expect(items()[0].dataset.lifted).toBe("");
    await pointer("pointermove", window, 60 + STEP, finger);
    await pointer("pointerup", window, 60 + STEP, finger);
    await wait(180);
    expect(names()).toEqual(["Medien", "Start", "Zuhause"]);
  });

  it("held by a finger and let go in its place, it is a tap", async () => {
    await start();
    await pointer("pointerdown", buttons()[1], 200, { pointerType: "touch" });
    await wait(300);
    await pointer("pointerup", window, 200, { pointerType: "touch" });
    expect(shown()).toBe(buttons()[1]);
    // The click that may follow does not open its menu as well.
    await clicked(buttons()[1]);
    expect(queryByRole("dialog")).toBeNull();
  });

  it("is put back when the pages change under the hand, and does not start in the settings half", async () => {
    await start();
    await pointer("pointerdown", buttons()[0], 60);
    await pointer("pointermove", window, 60 + STEP);
    await focus(buttons()[1]);
    await press(buttons()[1], "ArrowDown", { shiftKey: true });
    expect(transforms()).toEqual(["", "", ""]);
    expect(document.querySelector("[data-lifted]")).toBeNull();
    await pointer("pointerup", window, 60 + STEP);
    await wait(180);
    expect(names()).toEqual(["Start", "Zuhause", "Medien"]);
    cleanup();
    await render(<Room pages={three()} half="settings" />);
    await pointer("pointerdown", buttons()[0], 60);
    await pointer("pointermove", window, 60 + STEP);
    expect(document.querySelector("[data-lifted]")).toBeNull();
  });
});

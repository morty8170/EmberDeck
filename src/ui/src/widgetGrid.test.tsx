// Component tests (happy-dom, no host): the Home raster. A widget that fails to draw only replaces its own card, a
// touch the system cancels does not count as a drop, and in portrait edit mode the widgets that do not fit stay
// reachable. Real GridStack runs, but happy-dom has no layout (every size is 0), so dragging itself is not simulated.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
// Widget content stands in as a line of text; a widget titled "Kaputt" throws while it draws as long as `broken` is set.
const content = vi.hoisted(() => ({ broken: true }));
vi.mock("./widgets", async (original) => {
  const { createElement } = await import("react");
  return {
    ...(await original<object>()),
    WidgetContent: ({ widget }: { widget: { kind: string; config: { title?: string } } }) => {
      if (widget.config.title === "Kaputt" && content.broken) throw new Error("broken widget");
      return createElement("p", null, `Inhalt ${widget.config.title ?? widget.kind}`);
    },
  };
});

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render } from "./test/dom";
import { labelsMissingInName } from "./test/labelInName";
import { WidgetGrid } from "./Grid";
import { newWidget, uid } from "./profile";
import type { Page, Widget } from "./types";

const clock = (title: string, x: number, y: number, w: number, h: number, extra: Partial<Widget> = {}): Widget =>
  ({ ...newWidget("clock", x, y), w, h, config: { title }, ...extra });
const pageOf = (...widgets: Widget[]): Page => ({ id: uid(), name: "Erste", widgets });
const onConfigure = vi.fn();
/** A press on a card in the editor, by mouse or finger: it gets the tools. */
const press = async (title: string) => { await act(async () => { getByRole("article", title).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); }); };
const toolsOf = () => [...document.querySelectorAll(".widget-edit-tools")].map((el) => el.getAttribute("aria-label"));
const grid = (page: Page, editing: boolean, orientation: "landscape" | "portrait" = "landscape") =>
  render(<WidgetGrid page={page} editing={editing} gap={12} columns={12} orientation={orientation}
    onLayout={vi.fn()} onConfigure={onConfigure} onOpenWidget={vi.fn()} />);

beforeEach(() => { fakeDeck.reset(); onConfigure.mockReset(); content.broken = true; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("a widget that fails to draw", () => {
  it("shows a notice on its own card only; the other cards stay, and Try again draws it anew", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await grid(pageOf(clock("Kaputt", 0, 0, 4, 3), clock("Heil", 4, 0, 4, 3)), false);
    const broken = getByRole("article", "Kaputt");
    expect(getByRole("alert", undefined, broken).textContent).toContain("Widget konnte nicht angezeigt werden.");
    expect(getByRole("article", "Heil").textContent).toContain("Inhalt Heil");
    content.broken = false;
    await click(getByRole("button", "Erneut versuchen", broken));
    expect(queryByRole("alert", undefined, broken)).toBeNull();
    expect(broken.textContent).toContain("Inhalt Kaputt");
  });
});

describe("removing a card in the editor", () => {
  it("requests confirmation for the selected card without changing the layout", async () => {
    const first = clock("Berlin", 0, 0, 4, 3), second = clock("London", 4, 0, 4, 3);
    const page = pageOf(first, second);
    const ask = vi.fn(), layout = vi.fn();
    await render(<WidgetGrid page={page} editing gap={12} columns={12} orientation="landscape"
      onLayout={layout} onConfigure={onConfigure} onAskRemove={ask} onOpenWidget={vi.fn()} />);
    await press("London");
    await click(getByRole("button", "London entfernen"));
    expect(ask).toHaveBeenCalledExactlyOnceWith(second);
    expect(onConfigure).not.toHaveBeenCalled();
    expect(layout).not.toHaveBeenCalled();
    expect(getByRole("article", "London")).not.toBeNull();
  });

  it("offers no removal button in a grid without a confirmation handler", async () => {
    await grid(pageOf(clock("Berlin", 0, 0, 4, 3)), true);
    expect(queryByRole("button", "Berlin entfernen")).toBeNull();
    expect(getByRole("button", "Berlin konfigurieren")).not.toBeNull();
  });
});

describe("the tools of a card in the editor", () => {
  const editor = (page: Page, editing = true) => render(<WidgetGrid page={page} editing={editing} gap={12} columns={12} orientation="landscape"
    onLayout={vi.fn()} onConfigure={onConfigure} onAskRemove={vi.fn()} onOpenWidget={vi.fn()} />);
  const berlin = clock("Berlin", 0, 0, 4, 3), london = clock("London", 4, 0, 4, 3);

  it("belong to one card at a time: the first from the start, then the one pressed or focused", async () => {
    const page = pageOf(berlin, london);
    await editor(page);
    expect(toolsOf()).toEqual(["Berlin"]);
    await press("London");
    expect(toolsOf()).toEqual(["London"]);
    // The keyboard gets to every card, then to its two buttons.
    expect(getByRole("article", "Berlin").tabIndex).toBe(0);
    await act(async () => { getByRole("article", "Berlin").focus(); });
    expect(toolsOf()).toEqual(["Berlin"]);
    // Beside the cards nothing is chosen.
    await act(async () => { document.querySelector(".grid-stack")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
    expect(toolsOf()).toEqual([]);
    await editor(page, false);
    expect(toolsOf()).toEqual([]);
    expect(getByRole("article", "Berlin").hasAttribute("tabindex")).toBe(false);
  });

  it("go to a card just added", async () => {
    const page = pageOf(berlin);
    await editor(page);
    await editor({ ...page, widgets: [berlin, london] });
    expect(toolsOf()).toEqual(["London"]);
  });

  it("lie outside the card, whose title and content stay as on the dashboard", async () => {
    const page = pageOf(berlin);
    await editor(page, false);
    const content = () => [...getByRole("article", "Berlin").children].map((el) => `${el.tagName}.${el.className}`);
    const normal = content();
    await editor(page);
    expect(content()).toEqual(normal);
    expect(getByRole("article", "Berlin").contains(document.querySelector(".widget-edit-tools"))).toBe(false);
  });
});

describe("touch in edit mode", () => {
  // The whole card is GridStack's drag handle.
  const handleOf = (title: string) => getByRole("article", title);
  const touch = (target: EventTarget, x: number, y: number) => new Touch({ identifier: 1, target, clientX: x, clientY: y });
  const send = (target: EventTarget, type: string, point: Touch) => act(() => {
    target.dispatchEvent(new TouchEvent(type, { touches: type === "touchend" || type === "touchcancel" ? [] : [point], changedTouches: [point], bubbles: true, cancelable: true }));
  });
  /** What GridStack gets: the mouse events replayed from the touch, and keys on the document; keys on the window too. */
  function record() {
    const seen: string[] = [];
    const windowKeys: string[] = [];
    const mouse = (event: Event) => seen.push(event.type);
    const keyOnDocument = (event: KeyboardEvent) => seen.push(`key ${event.key}`);
    const keyOnWindow = (event: KeyboardEvent) => windowKeys.push(event.key);
    for (const type of ["mousedown", "mousemove", "mouseup"]) document.addEventListener(type, mouse, true);
    document.addEventListener("keydown", keyOnDocument);
    window.addEventListener("keydown", keyOnWindow);
    return { seen, windowKeys, stop: () => {
      for (const type of ["mousedown", "mousemove", "mouseup"]) document.removeEventListener(type, mouse, true);
      document.removeEventListener("keydown", keyOnDocument);
      window.removeEventListener("keydown", keyOnWindow);
    } };
  }

  it("cancels the move with Escape before the release when the system cancels the touch", async () => {
    await grid(pageOf(clock("Uhr", 0, 0, 4, 3)), true);
    const handle = handleOf("Uhr");
    const log = record();
    await send(handle, "touchstart", touch(handle, 40, 20));
    await send(document, "touchmove", touch(handle, 140, 20));
    await send(document, "touchcancel", touch(handle, 160, 20));
    log.stop();
    expect(log.seen).toEqual(["mousedown", "mousemove", "key Escape", "mouseup"]);
    // Not bubbling: the window handler that ends edit mode on Escape does not get it.
    expect(log.windowKeys).toEqual([]);
  });

  it("drops normally when the finger is lifted", async () => {
    await grid(pageOf(clock("Uhr", 0, 0, 4, 3)), true);
    const handle = handleOf("Uhr");
    const log = record();
    await send(handle, "touchstart", touch(handle, 40, 20));
    await send(document, "touchmove", touch(handle, 140, 20));
    await send(document, "touchend", touch(handle, 140, 20));
    log.stop();
    expect(log.seen).toEqual(["mousedown", "mousemove", "mouseup"]);
  });
});

describe("portrait edit mode", () => {
  // "Groß" fills the whole portrait raster (6 × 12), so "Klein" has no place there.
  const dense = () => pageOf(clock("Groß", 0, 0, 6, 6, { portrait: { x: 0, y: 0, w: 6, h: 12 } }), clock("Klein", 6, 0, 4, 3));

  it("lists the widgets that do not fit, each with its settings", async () => {
    const page = dense();
    await grid(page, true, "portrait");
    expect(queryByRole("article", "Klein")).toBeNull();
    const note = getByRole("status", /Hochformat/);
    expect(note.textContent).toContain("1");
    expect(labelsMissingInName()).toEqual([]);
    await click(getByRole("button", "Klein: Einstellen", note));
    expect(onConfigure).toHaveBeenCalledWith(page.widgets[1].id);
  });

  it("shows no list outside edit mode", async () => {
    await grid(dense(), false, "portrait");
    expect(queryByRole("status", /Hochformat/)).toBeNull();
    expect(queryByRole("button", "Klein: Einstellen")).toBeNull();
  });
});

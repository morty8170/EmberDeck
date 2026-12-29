// The ways into the editor of an own widget on the PC's dashboard, and what the dashboard does meanwhile (happy-dom; real
// GridStack, no layout): a long press or right click opens a small menu, the pencil stands only while the layout is arranged,
// a card in its editor is drawn once, and a phone knows none of it.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const drawn = vi.hoisted(() => ({ mounts: 0, now: 0, renders: {} as Record<string, number> }));
vi.mock("../widgets", async (original) => {
  const { createElement, useEffect } = await import("react");
  return { ...(await original<object>()), WidgetContent: ({ widget }: { widget: { id: string; config: { custom?: { blocks: { longAction?: unknown }[] } } } }) => {
    drawn.renders[widget.id] = (drawn.renders[widget.id] ?? 0) + 1;
    useEffect(() => { if (widget.id !== "own") return; drawn.mounts++; drawn.now++; return () => { drawn.now--; }; }, [widget.id]);
    if (widget.id === "bare") return createElement("div", { className: "empty-begin" }, createElement("button", { className: "setup-cta" }, "Los"));
    return createElement("p", { "data-hold": widget.id === "held" ? "" : undefined }, widget.id);
  } };
});

import { WidgetGrid } from "../Grid";
import { newWidget } from "../profile";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { setTransport, webviewTransport } from "../transport";
import type { Page, Widget, WidgetConfig, WidgetKind } from "../types";
import { editorKind, editWidgetEvent, showsPencil, type EditRequest } from "./entrances";

const widget = (kind: WidgetKind, id: string, x: number, config: WidgetConfig = {}): Widget => ({ ...newWidget(kind, x, 0), id, w: 3, h: 3, config: { ...newWidget(kind).config, title: id, ...config } });
const page = (...widgets: Widget[]): Page => ({ id: "one", name: "Eins", widgets }), onConfigure = vi.fn(), asked: EditRequest[] = [];
const grid = (on: Page, { editing = false, lifted, quiet }: { editing?: boolean; lifted?: string; quiet?: boolean } = {}) =>
  render(<WidgetGrid page={on} editing={editing} gap={12} columns={12} onLayout={vi.fn()} onConfigure={onConfigure} onOpenWidget={vi.fn()} lifted={lifted} quiet={quiet} />, { strict: false });
const card = (id: string) => document.querySelector<HTMLElement>(`[gs-id="${id}"] p`)!;
const fire = (type: string, id: string, init: PointerEventInit = {}) => act(async () => { card(id).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerType: "touch", clientX: 40, clientY: 40, ...init })); });
const hold = async (id: string, ms = 650) => { await fire("pointerdown", id); await act(async () => { await new Promise((done) => setTimeout(done, ms)); }); await fire("pointerup", id); await settle(); };
const menu = () => queryByRole("dialog"), pencils = () => allByRole("button").filter((b) => b.classList.contains("card-pencil")).map(nameOf);

const listen = (event: Event) => { asked.push((event as CustomEvent<EditRequest>).detail); };
beforeEach(() => { fakeDeck.reset(); onConfigure.mockReset(); asked.length = 0; Object.assign(drawn, { mounts: 0, now: 0, renders: {} }); window.addEventListener(editWidgetEvent, listen); });
afterEach(() => { cleanup(); window.removeEventListener(editWidgetEvent, listen); setTransport(webviewTransport(), "panel"); });

describe("who may edit", () => {
  it("the pencil stands only on own widgets, only while the layout is arranged, only on the PC", () => {
    const where = { kind: "custom", role: "panel", editing: true } as const;
    expect(showsPencil(where)).toBe(true);
    expect([{ ...where, editing: false }, { ...where, role: "remote" as const }, { ...where, role: "preview" as const }, { ...where, kind: "clock" as const }].map(showsPencil)).toEqual([false, false, false, false]);
    expect((["custom", "shortcuts", "clock", "notes"] as const).map(editorKind)).toEqual(["custom", "shortcuts", null, null]);
  });
});

describe("a long press on an own widget", () => {
  it("opens a menu with the editor and the settings of the card", async () => {
    await grid(page(widget("custom", "own", 0), widget("clock", "clock", 3)));
    await hold("own");
    expect(allByRole("button", menu()!).map(nameOf)).toEqual(["Widget bearbeiten", "Einstellungen dieser Karte"]);
    await click(getByRole("button", "Widget bearbeiten"));
    expect(asked.map(({ id }) => id)).toEqual(["own"]);
    expect(menu()).toBeNull();
    await hold("own");
    await click(getByRole("button", "Einstellungen dieser Karte"));
    expect(onConfigure).toHaveBeenCalledExactlyOnceWith("own");
  });
  it("does nothing when it is short, on another card, in the Standby view, or where a part has a long press of its own", async () => {
    await grid(page(widget("custom", "own", 0), widget("clock", "clock", 3), widget("custom", "held", 6)));
    await hold("own", 200);
    await hold("clock");
    await hold("held");
    expect(menu()).toBeNull();
    await grid(page(widget("custom", "own", 0)), { quiet: true });
    await hold("own");
    expect(menu()).toBeNull();
  });
  it("still runs what the person gave it, without a menu", async () => {
    await grid(page(widget("custom", "own", 0, { longPress: { kind: "deck", action: "nextView" } })));
    await hold("own");
    expect(fakeDeck.actions.run.mock.calls).toEqual([["shortcut.run", { type: "view", target: "next", id: "builder-own/long", label: "own" }]]);
    expect(menu()).toBeNull();
  });
  it("neither does the right mouse button open one there", async () => {
    await grid(page(widget("custom", "own", 0, { longPress: { kind: "deck", action: "nextView" } }), widget("custom", "held", 6)));
    for (const id of ["own", "held"]) await fire("contextmenu", id, { pointerType: "mouse", button: 2 });
    await settle();
    expect(menu()).toBeNull();
  });
  it("is the right mouse button and the menu key, too", async () => {
    await grid(page(widget("custom", "own", 0)));
    await fire("contextmenu", "own", { pointerType: "mouse", button: 2 });
    await settle();
    expect(menu()).not.toBeNull();
  });
  it("does nothing on a phone or tablet", async () => {
    setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, "remote");
    await grid(page(widget("custom", "own", 0)));
    await hold("own");
    await fire("contextmenu", "own", { pointerType: "mouse", button: 2 });
    expect(menu()).toBeNull();
  });
});

describe("a shortcuts card", () => {
  it("has the same menu, with words of its own", async () => {
    await grid(page(widget("shortcuts", "own", 0)));
    await hold("own");
    expect(allByRole("button", menu()!).map(nameOf)).toEqual(["Shortcuts bearbeiten", "Einstellungen dieser Karte"]);
    await click(getByRole("button", "Shortcuts bearbeiten"));
    expect(asked.map(({ id }) => id)).toEqual(["own"]);
  });
});
describe("while the layout is arranged", () => {
  it("the first tap on the pencil counts, also after a long press whose own click never came", async () => {
    const on = page(widget("custom", "own", 0)), draw = (editing: boolean) => <WidgetGrid page={on} editing={editing} gap={12} columns={12} onLayout={vi.fn()} onConfigure={onConfigure} onOpenWidget={vi.fn()} />;
    let edit: (editing: boolean) => void = () => undefined;
    const Card = () => { const [editing, set] = useState(false); edit = set; return draw(editing); };
    await render(<Card />, { strict: false });
    await hold("own");
    await act(async () => { edit(true); });
    await settle();
    const pencil = allByRole("button").find((b) => b.classList.contains("card-pencil"))!;
    await act(async () => { pencil.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerType: "touch" })); });
    await click(pencil);
    expect(asked.map(({ id }) => id)).toEqual(["own"]);
  });
  it("the large button of an empty card leads into its editor then, too", async () => {
    for (const kind of ["shortcuts", "custom"] as const) {
      asked.length = 0;
      await grid(page(widget(kind, "bare", 0, { custom: undefined })), { editing: true });
      // The card itself takes no taps meanwhile: it can be moved. A button of its own lies over the one that is seen.
      const plus = document.querySelector<HTMLElement>('[gs-id="bare"] > .card-plus')!;
      expect(plus.hidden).toBe(false);
      await click(plus);
      expect(asked.map(({ id }) => id)).toEqual(["bare"]);
      cleanup();
    }
  });
  it("own widgets carry a pencil, others do not, and in everyday use there is none", async () => {
    const both = page(widget("custom", "own", 0), widget("clock", "clock", 3));
    await grid(both, { editing: true });
    expect(pencils()).toEqual(["own bearbeiten"]);
    await click(getByRole("button", "own bearbeiten"));
    expect(asked.map(({ id }) => id)).toEqual(["own"]);
    await grid(both);
    expect(pencils()).toEqual([]);
  });
});

describe("a card in its editor", () => {
  it("leaves its place empty: it is drawn once at any time, and the others are not drawn again", async () => {
    const both = page(widget("custom", "own", 0), widget("clock", "clock", 3));
    await grid(both);
    expect([drawn.mounts, drawn.now]).toEqual([1, 1]);
    const place = document.querySelector('[gs-id="own"]')!, before = ["gs-x", "gs-y", "gs-w", "gs-h"].map((name) => place.getAttribute(name));
    await grid(both, { lifted: "own" });
    expect(drawn.now).toBe(0);
    expect(document.querySelector('[gs-id="own"]')).toBe(place);
    expect(["gs-x", "gs-y", "gs-w", "gs-h"].map((name) => place.getAttribute(name))).toEqual(before);
    expect(place.querySelector(".widget-lifted")).not.toBeNull();
    await grid(both);
    expect([drawn.mounts, drawn.now]).toEqual([2, 1]);
  });
});

describe("the press that closes the menu", () => {
  const press = async (on: Element) => {
    await act(async () => { on.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true })); });
    // The surface stays until the finger is up, so nothing below it gets the rest of the press.
    const still = !!document.querySelector(".menu-shield");
    await act(async () => { on.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true })); (on as HTMLElement).click(); });
    await settle();
    return still;
  };
  it("lies on a surface of its own over the whole dashboard, and is over with it", async () => {
    await grid(page(widget("custom", "own", 0)));
    await hold("own");
    const shield = document.querySelector(".menu-shield")!;
    // Below the menu, above everything else.
    expect(shield.compareDocumentPosition(menu()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await press(shield)).toBe(true);
    expect([menu(), document.querySelector(".menu-shield"), asked]).toEqual([null, null, []]);
  });
  it("is over too when the finger slides away, and Escape closes the menu at once", async () => {
    await grid(page(widget("custom", "own", 0)));
    await hold("own");
    const shield = document.querySelector(".menu-shield")!;
    await act(async () => { shield.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 })); shield.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); await new Promise((done) => setTimeout(done, 120)); });
    expect(document.querySelector(".menu-shield")).toBeNull();
    await hold("own");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect([menu(), document.querySelector(".menu-shield")]).toEqual([null, null]);
  });
});

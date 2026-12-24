// WidgetSheet (lane L9a): the one place a phone's or tablet's widget may scroll ("+N" opens it, E8). From the bottom on
// a phone, a side panel on a tablet held across; a modal dialog that keeps Tab inside, closes with Escape, the close
// button, a tap beside it, the phone's back (browser history, and the Android app's "emberdeck-back" event), and gives
// the focus back to what opened it. Its taps never reach the card under it; its layer lies below the dialogs; it keeps to
// the safe area and the text size and moves only without "reduce motion".
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// The confirmation dialog in the back tests needs the deck (its error boundary).
vi.mock("../../DeckContext", async (original) => ({ ...(await original()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
import { cssRules } from "../../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../../test/dom";
import { asRole } from "../../test/roles";
import { Dialog } from "../../dialogs/Dialog";
import { SHEET_BACK_EVENT, sheetPlacement, useInSheet, WidgetSheet } from "./WidgetSheet";

let onCardClick = vi.fn();
let closed = vi.fn();
/** A card with a "+5" button that opens the sheet with five entries (each a button) inside the page's root (.app). */
function Card() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return <div className="card" onClick={onCardClick} onTouchStart={onCardClick} onPointerDown={onCardClick}>
    <button ref={opener} onClick={() => setOpen(true)}>+5</button>
    {open && <WidgetSheet title="Im Sprachkanal" subtitle="7 Personen" onClose={() => { closed(); setOpen(false); }}>
      <ul>{["Alex", "Bea", "Cem", "Dana", "Eli"].map((name) => <li key={name}><button>{name}</button></li>)}</ul>
    </WidgetSheet>}
  </div>;
}
async function openSheet() {
  const app = document.createElement("div");
  app.className = "app";
  document.body.append(app);
  // The card lives in the page's root like the real dashboard: the rendered host moves into .app.
  app.append(await render(<Card />));
  const plus = getByRole("button", "+5");
  plus.focus();
  await click(plus);
  return { app, plus, sheet: () => queryByRole("dialog", "Im Sprachkanal") };
}
const key = (value: string, shift = false) => act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: value, shiftKey: shift, bubbles: true, cancelable: true })); });
const css = cssRules(readFileSync(join(__dirname, "sheet.css"), "utf8"));
const rule = (selector: string, context?: string) => css.find((r) => r.selector === selector && (context === undefined ? r.context.length === 0 : r.context.some((c) => c.includes(context))));
const decl = (selector: string, prop: string, context?: string) => rule(selector, context)?.declarations.find((d) => d.prop === prop)?.value;

beforeEach(() => { onCardClick = vi.fn(); closed = vi.fn(); asRole("panel"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("WidgetSheet", () => {
  it("is a modal dialog named by its title, drawn in the page's root, with the focus inside", async () => {
    const { app, sheet } = await openSheet();
    const dialog = sheet()!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(app.querySelector(".widget-sheet-backdrop")).not.toBeNull();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(dialog.querySelector(".widget-sheet-subtitle")?.textContent).toBe("7 Personen");
    expect(getByRole("button", "Schließen", dialog)).toBeTruthy();
  });

  describe("with a field to type in", () => {
    /** What an on-screen keyboard leaves of the page (iOS, Chrome for Android: the page itself keeps its height). */
    const view = Object.assign(new EventTarget(), { height: 640, offsetTop: 0, scale: 1 });
    const showView = (part: Partial<{ height: number; offsetTop: number; scale: number }>) => act(async () => { Object.assign(view, part); view.dispatchEvent(new Event("resize")); });
    const backdrop = () => document.querySelector<HTMLElement>(".widget-sheet-backdrop")!;
    const covered = () => ["--covered-top", "--covered-bottom"].map((name) => backdrop().style.getPropertyValue(name));
    const before = window.innerHeight;
    beforeEach(() => { Object.defineProperty(window, "innerHeight", { configurable: true, value: 640 }); Object.assign(view, { height: 640, offsetTop: 0, scale: 1 }); vi.stubGlobal("visualViewport", view); });
    afterEach(() => { vi.unstubAllGlobals(); Object.defineProperty(window, "innerHeight", { configurable: true, value: before }); });
    const open = () => render(<div className="app"><WidgetSheet title="Einkaufen" onClose={closed} foot={<form><input autoFocus aria-label="Neue Aufgabe" /></form>}><ul><li>Brot</li></ul></WidgetSheet></div>);

    it("keeps the field below the part that scrolls, and the focus in it", async () => {
      await open();
      const dialog = getByRole("dialog", "Einkaufen"), foot = dialog.querySelector<HTMLElement>(".widget-sheet-foot")!;
      expect(dialog.lastElementChild).toBe(foot);
      expect(foot.contains(getByRole("textbox", "Neue Aufgabe"))).toBe(true);
      expect(dialog.querySelector(".widget-sheet-body")!.contains(foot)).toBe(false);
      expect(document.activeElement).toBe(getByRole("textbox", "Neue Aufgabe"));
      expect(decl(".widget-sheet-foot", "flex")).toBe("none");
    });

    it("stays above the on-screen keyboard while somebody types", async () => {
      await open();
      expect(covered()).toEqual(["0px", "0px"]);
      // The keyboard takes 300 px; iOS may have moved the visible part down, too.
      await showView({ height: 340 });
      expect(covered()).toEqual(["0px", "300px"]);
      await showView({ height: 340, offsetTop: 120 });
      expect(covered()).toEqual(["120px", "180px"]);
      expect(backdrop().dataset.low).toBeUndefined();
      // A phone held sideways: little is left, so the sheet's head gets low.
      await showView({ height: 150, offsetTop: 0 });
      expect(backdrop().dataset.low).toBe("");
      await showView({ height: 640 });
      expect(covered()).toEqual(["0px", "0px"]);
      expect(backdrop().dataset.low).toBeUndefined();
      expect(decl(".widget-sheet-backdrop", "inset")).toBe("var(--covered-top, 0px) 0 var(--covered-bottom, 0px)");
    });

    it("leaves messages room above its field and the keyboard", async () => {
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(58);
      const kept = () => document.documentElement.style.getPropertyValue("--sheet-covers");
      await open();
      expect(kept()).toBe("58px");
      await showView({ height: 340 });
      expect(kept()).toBe("358px");
      cleanup();
      expect(kept()).toBe("");
      expect(decl(":root:has(.widget-sheet-backdrop) .toast-stack:not(.timer-alarm-banner)", "bottom")).toContain("var(--sheet-covers, 0px)");
    });

    it("does not follow a page enlarged with two fingers, nor the browser's own bars", async () => {
      await open();
      await showView({ height: 320, offsetTop: 100, scale: 2 });
      expect(covered()).toEqual(["0px", "0px"]);
      (document.activeElement as HTMLElement).blur();
      await showView({ height: 580, offsetTop: 0, scale: 1 });
      expect(covered()).toEqual(["0px", "0px"]);
    });
  });

  it("closes with Escape and gives the focus back to the button that opened it", async () => {
    const { plus, sheet } = await openSheet();
    await key("Escape");
    expect(closed).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(plus);
  });

  it("keeps Tab inside: from the last entry back to the first stop", async () => {
    const { sheet } = await openSheet();
    const buttons = [...sheet()!.querySelectorAll<HTMLElement>("button")];
    // happy-dom lays nothing out: every stop counts as shown.
    for (const b of buttons) Object.defineProperty(b, "offsetParent", { configurable: true, get: () => document.body });
    buttons.at(-1)!.focus();
    await key("Tab");
    expect(document.activeElement).toBe(buttons[0]);
    await key("Tab", true);
    expect(document.activeElement).toBe(buttons.at(-1));
  });

  it("closes with its button and with a tap beside it, not with a tap inside; no tap reaches the card under it", async () => {
    const { sheet } = await openSheet();
    onCardClick.mockClear();
    await click(getByRole("button", "Eli", sheet()!));
    await act(async () => { sheet()!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); sheet()!.dispatchEvent(new TouchEvent("touchstart", { bubbles: true })); });
    expect(onCardClick).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
    await click(getByRole("button", "Schließen", sheet()!));
    expect(closed).toHaveBeenCalledTimes(1);
    // A tap beside it, after the first moment (the second tap of a double tap on "+5" must not close it at once).
    const now = vi.spyOn(performance, "now");
    now.mockReturnValue(1_000);
    await click(getByRole("button", "+5"));
    onCardClick.mockClear();
    const backdrop = () => document.querySelector<HTMLElement>(".widget-sheet-backdrop")!;
    await act(async () => { backdrop().dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(closed).toHaveBeenCalledTimes(1);
    now.mockReturnValue(2_000);
    await act(async () => { backdrop().dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(closed).toHaveBeenCalledTimes(2);
    expect(onCardClick).not.toHaveBeenCalled();
  });

  it("comes from the bottom on a phone (also turned) and is a side panel on a tablet held across", () => {
    expect(sheetPlacement(390, 844)).toBe("bottom");
    expect(sheetPlacement(844, 390)).toBe("bottom");
    expect(sheetPlacement(820, 1180)).toBe("bottom");
    expect(sheetPlacement(1180, 820)).toBe("side");
    expect(sheetPlacement(1280, 800)).toBe("side");
  });

  it("follows the device when it is turned", async () => {
    const size = (w: number, h: number) => { Object.defineProperty(window, "innerWidth", { configurable: true, value: w }); Object.defineProperty(window, "innerHeight", { configurable: true, value: h }); };
    const before = [window.innerWidth, window.innerHeight];
    try {
      size(820, 1180);
      await openSheet();
      const placed = () => document.querySelector<HTMLElement>(".widget-sheet-backdrop")!.dataset.placement;
      expect(placed()).toBe("bottom");
      size(1180, 820);
      await act(async () => { window.dispatchEvent(new Event("resize")); });
      expect(placed()).toBe("side");
    } finally { size(before[0], before[1]); }
  });

  it("closes with the phone's back: one history entry while open, taken back when closed otherwise", async () => {
    asRole("remote");
    vi.useFakeTimers();
    const push = vi.spyOn(history, "pushState");
    const back = vi.spyOn(history, "back").mockImplementation(() => undefined);
    const { sheet } = await openSheet();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(push).toHaveBeenCalledTimes(1);
    const token = (push.mock.calls[0][0] as { emberdeckSheet?: string }).emberdeckSheet;
    expect(token).toBeTruthy();
    // Back: the browser leaves the sheet's entry.
    history.replaceState(null, "");
    await act(async () => { window.dispatchEvent(new PopStateEvent("popstate", { state: null })); });
    expect(closed).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
    expect(back).not.toHaveBeenCalled();
    // Opened again and closed with its button: its entry goes again.
    await click(getByRole("button", "+5"));
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(push).toHaveBeenCalledTimes(2);
    await click(getByRole("button", "Schließen", sheet()!));
    expect(back).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("adds no history entry on the PC's panel or in the device centre's preview", async () => {
    for (const role of ["panel", "preview"] as const) {
      asRole(role);
      vi.useFakeTimers();
      const push = vi.spyOn(history, "pushState");
      await openSheet();
      await act(async () => { vi.advanceTimersByTime(5); });
      expect([role, push.mock.calls.length]).toEqual([role, 0]);
      vi.useRealTimers();
      cleanup();
      push.mockRestore();
    }
  });

  it("answers the Android app's back (the event it dispatches) and says it handled it", async () => {
    asRole("remote");
    await openSheet();
    vi.spyOn(history, "back").mockImplementation(() => undefined);
    const event = new Event(SHEET_BACK_EVENT, { cancelable: true });
    await act(async () => { window.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(closed).toHaveBeenCalledTimes(1);
    // Nothing open: the app goes on with its own back (the event stays unhandled).
    const again = new Event(SHEET_BACK_EVENT, { cancelable: true });
    window.dispatchEvent(again);
    expect(again.defaultPrevented).toBe(false);
  });

  it("is true for the Android app's own script while a sheet is open, false without (contract with BackPress.java)", async () => {
    // The very script the app evaluates on a back press (android/src/.../BackPress.java ASK_PAGE); "true" = handled.
    const java = readFileSync(join(__dirname, "../../../../../android/src/io/github/morty8170/emberdeck/BackPress.java"), "utf8");
    const script = /ASK_PAGE = "([^"]+)";/.exec(java)?.[1] ?? "";
    expect(script).toContain(`'${SHEET_BACK_EVENT}'`);
    const ask = () => new Function(`return ${script};`)() as boolean;
    asRole("remote");
    await openSheet();
    vi.spyOn(history, "back").mockImplementation(() => undefined);
    let answer = false;
    await act(async () => { answer = ask(); });
    expect(answer).toBe(true);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(ask()).toBe(false);
  });
});

describe("back with a dialog over the sheet", () => {
  /** A sheet with a row that asks first (a confirmation dialog over the sheet). */
  function Asking() {
    const [open, setOpen] = useState(true);
    const [asking, setAsking] = useState(false);
    return <>{open && <WidgetSheet title="Alle" onClose={() => { closed(); setOpen(false); }}>
      <button onClick={() => setAsking(true)}>Neu starten</button>
      {asking && <Dialog title="Wirklich neu starten?" onClose={() => setAsking(false)}><p>Rückfrage</p></Dialog>}
    </WidgetSheet>}</>;
  }
  async function openAsking() {
    asRole("remote");
    vi.useFakeTimers();
    const app = document.createElement("div");
    app.className = "app";
    document.body.append(app);
    app.append(await render(<Asking />));
    await act(async () => { vi.advanceTimersByTime(1); });
    await click(getByRole("button", "Neu starten"));
    expect(queryByRole("dialog", "Wirklich neu starten?")).not.toBeNull();
  }
  afterEach(() => { vi.useRealTimers(); });

  it("closes the dialog, not the sheet, and keeps the sheet's history entry for the next back", async () => {
    const push = vi.spyOn(history, "pushState");
    vi.spyOn(history, "back").mockImplementation(() => undefined);
    await openAsking();
    const pushes = push.mock.calls.length;
    history.replaceState(null, "");
    await act(async () => { window.dispatchEvent(new PopStateEvent("popstate", { state: null })); });
    expect(queryByRole("dialog", "Wirklich neu starten?")).toBeNull();
    expect(queryByRole("dialog", "Alle")).not.toBeNull();
    expect(closed).not.toHaveBeenCalled();
    expect(push.mock.calls.length).toBe(pushes + 1);
    // The next back closes the sheet.
    history.replaceState(null, "");
    await act(async () => { window.dispatchEvent(new PopStateEvent("popstate", { state: null })); });
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("closes the dialog first with the Android app's back as well", async () => {
    vi.spyOn(history, "back").mockImplementation(() => undefined);
    await openAsking();
    const event = new Event(SHEET_BACK_EVENT, { cancelable: true });
    await act(async () => { window.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(queryByRole("dialog", "Wirklich neu starten?")).toBeNull();
    expect(queryByRole("dialog", "Alle")).not.toBeNull();
    expect(closed).not.toHaveBeenCalled();
  });
});

describe("a second level in the same sheet", () => {
  let back = vi.fn();
  /** A list whose entry leads to a second level, as a server of the Discord menu does (remote/DiscordSheet.tsx). */
  function Levels() {
    const [open, setOpen] = useState(true), [server, setServer] = useState("");
    return <>{open && <WidgetSheet title={server || "Discord"} onBack={server ? () => { back(); setServer(""); } : undefined} onClose={() => { closed(); setOpen(false); }}>
      {server ? <button>Lobby</button> : <button onClick={() => setServer("Werkstatt")}>Werkstatt</button>}
    </WidgetSheet>}</>;
  }
  const title = () => document.querySelector(".widget-sheet-title")?.textContent;
  const wait = () => act(async () => { vi.advanceTimersByTime(1); });
  const popped = () => act(async () => { window.dispatchEvent(new PopStateEvent("popstate", { state: history.state })); });
  /** The page's root is there before a sheet opens, as on the real page. */
  async function openFirst() {
    const app = document.createElement("div");
    app.className = "app";
    document.body.append(app);
    app.append(await render(<Levels />));
  }
  async function openSecond() {
    await openFirst();
    await wait();
    await click(getByRole("button", "Werkstatt"));
    await wait();
    expect(title()).toBe("Werkstatt");
  }
  beforeEach(() => { back = vi.fn(); asRole("remote"); vi.useFakeTimers(); history.replaceState(null, ""); });
  afterEach(() => { vi.useRealTimers(); });

  it("begins with a back button that has the focus; Escape and the Android app's back lead there first, then they close", async () => {
    vi.spyOn(history, "back").mockImplementation(() => undefined);
    const appBack = () => act(async () => { window.dispatchEvent(new Event(SHEET_BACK_EVENT, { cancelable: true })); });
    await openFirst();
    expect(queryByRole("button", "Zurück")).toBeNull();
    for (const leave of [() => click(getByRole("button", "Zurück")), () => key("Escape"), appBack]) {
      await click(getByRole("button", "Werkstatt"));
      const button = getByRole("button", "Zurück");
      expect(document.querySelector(".widget-sheet-head")!.firstElementChild).toBe(button);
      expect(document.activeElement).toBe(button);
      await leave();
      expect([title(), back.mock.calls.length, closed.mock.calls.length]).toEqual(["Discord", 1, 0]);
      // The focus is still in the sheet, though its button is gone.
      expect(getByRole("dialog").contains(document.activeElement)).toBe(true);
      back.mockClear();
    }
    await appBack();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("has a history entry of its own: the phone's back leads to the first level, the next one closes the sheet", async () => {
    const push = vi.spyOn(history, "pushState"), left = [vi.spyOn(history, "back"), vi.spyOn(history, "go")];
    for (const spy of left) spy.mockImplementation(() => undefined);
    await openSecond();
    expect(push).toHaveBeenCalledTimes(2);
    const [first, second] = push.mock.calls.map(([state]) => state as { emberdeckSheet?: string; emberdeckSheetLevel?: string });
    expect([second.emberdeckSheet, second.emberdeckSheetLevel]).toEqual([first.emberdeckSheet, first.emberdeckSheet]);
    // The browser leaves the second entry, then the first one: nothing is taken back a second time.
    history.replaceState(first, "");
    await popped();
    expect([title(), closed.mock.calls.length]).toEqual(["Discord", 0]);
    history.replaceState(null, "");
    await popped();
    expect(closed).toHaveBeenCalledTimes(1);
    for (const spy of left) expect(spy).not.toHaveBeenCalled();
  });

  it("takes its entry back when it is left with the button, and both when the sheet closes from there", async () => {
    const step = vi.spyOn(history, "back").mockImplementation(() => undefined), both = vi.spyOn(history, "go").mockImplementation(() => undefined);
    const push = vi.spyOn(history, "pushState");
    await openSecond();
    await click(getByRole("button", "Zurück"));
    expect([step.mock.calls.length, title()]).toEqual([1, "Discord"]);
    history.replaceState(push.mock.calls[0][0], "");
    await popped();
    expect(closed).not.toHaveBeenCalled();
    // Once more, and closed from the second level.
    await click(getByRole("button", "Werkstatt"));
    await wait();
    await click(getByRole("button", "Schließen"));
    expect([step.mock.calls.length, both.mock.calls]).toEqual([1, [[-2]]]);
  });

  it("adds no history entry in the device centre's preview", async () => {
    asRole("preview");
    const push = vi.spyOn(history, "pushState");
    await openSecond();
    await click(getByRole("button", "Zurück"));
    expect([push.mock.calls.length, title()]).toEqual([0, "Discord"]);
  });
});

describe("values inside a sheet", () => {
  it("say so (useInSheet): a value dragged there goes sideways, since the sheet scrolls up and down", async () => {
    function Axis({ name }: { name: string }) { return <span className="axis" data-name={name}>{useInSheet() ? "x" : "y"}</span>; }
    await render(<><Axis name="card" /><WidgetSheet title="Alle" onClose={() => undefined}><Axis name="sheet" /></WidgetSheet></>);
    const axis = (name: string) => document.querySelector(`.axis[data-name="${name}"]`)?.textContent;
    expect([axis("card"), axis("sheet")]).toEqual(["y", "x"]);
  });
});

describe("WidgetSheet styles", () => {
  it("lies below the dialogs (its own token) and above the hints", () => {
    const base = cssRules(readFileSync(join(__dirname, "..", "..", "styles", "base.css"), "utf8")).find((r) => r.selector === ":root")!.declarations;
    const layer = (name: string) => Number(base.find((d) => d.prop === name)?.value);
    expect(layer("--z-sheet")).toBeGreaterThan(layer("--z-hint"));
    expect(layer("--z-sheet")).toBeLessThan(layer("--z-dialog"));
    expect(decl(".widget-sheet-backdrop", "z-index")).toBe("var(--z-sheet)");
  });

  it("scrolls only in its body, kept inside (no scroll chaining to the page)", () => {
    expect(decl(".widget-sheet-body", "overflow-y")).toBe("auto");
    expect(decl(".widget-sheet-body", "overscroll-behavior")).toBe("contain");
    expect(decl(".widget-sheet-body", "touch-action")).toBe("pan-y");
    const scrollers = css.filter((r) => r.declarations.some((d) => /^overflow/.test(d.prop) && /auto|scroll/.test(d.value)));
    expect(scrollers.map((r) => r.selector)).toEqual([".widget-sheet-body"]);
  });

  it("keeps to the safe area and the text size, with a finger-sized close and back button", () => {
    expect(decl(".widget-sheet[data-placement=\"bottom\"]", "padding-bottom")).toContain("--safe-bottom");
    expect(decl(".widget-sheet[data-placement=\"side\"]", "padding-right")).toContain("--safe-right");
    expect(decl(".widget-sheet[data-placement=\"side\"]", "padding-top")).toContain("--safe-top");
    expect(decl(".widget-sheet-title", "font-size")).toContain("var(--font-scale)");
    for (const side of ["min-width", "min-height"]) expect(decl(":is(.widget-sheet-close,.widget-sheet-back)", side)).toBe("44px");
  });

  it("moves only without „reduce motion“ (the system's and EmberDeck's own)", () => {
    const animated = css.filter((r) => r.declarations.some((d) => d.prop === "animation" || d.prop === "animation-name"));
    expect(animated.length).toBeGreaterThan(0);
    for (const r of animated) {
      expect(r.context).toContain("@media (prefers-reduced-motion: no-preference)");
      expect(r.selector).toContain(".app:not(.reduce-motion)");
    }
  });

  it("uses nothing Chromium-only (Safari 17 on iPhone and iPad)", () => {
    expect(css.flatMap((r) => r.declarations.map((d) => d.prop)).filter((p) => p.startsWith("-webkit-") || p.startsWith("-ms-"))).toEqual([]);
  });
});

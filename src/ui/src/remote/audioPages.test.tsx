// The audio devices on the panel's card (user test 1, finding 10; user report: the second device was cut off): only whole
// entries, never a cut-off rest; what does not fit is on the next page behind "+N weitere", the page with the active
// device first. A phone or tablet has tiles instead (widgets/audioDevicesDirect.test.tsx). happy-dom lays nothing out, so
// the sizes of the rows and the card are given here. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { AudioDevicesWidget } from "../extraWidgets";
import { setLanguage } from "../i18n";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { Snapshot, Widget } from "../types";
import { activePage, audioPages, entriesAfter, MORE_GAP, MORE_HEIGHT, type AudioRow } from "./audioPages";

const entry = (top: number, height = 62, active = false): AudioRow => ({ top, height, heading: false, active });
const heading = (top: number): AudioRow => ({ top, height: 20, heading: true });

describe("pages of whole entries", () => {
  it("keeps everything on one page when it fits, without the button", () => {
    const rows = [entry(0), entry(70)];
    expect(audioPages(rows, 132)).toEqual([{ start: 0, end: 2, top: 0, height: 132 }]);
    expect(audioPages([], 100)).toEqual([]);
  });

  it("never cuts an entry: each page takes the entries that fit whole beside the button", () => {
    // The card from the user's screenshot: room for one and a half entries.
    const rows = [entry(0), entry(70), entry(140, 82)];
    const pages = audioPages(rows, 150);
    expect(pages.map((p) => [p.start, p.end])).toEqual([[0, 1], [1, 2], [2, 3]]);
    for (const page of pages) expect(page.height).toBeLessThanOrEqual(150 - MORE_HEIGHT - MORE_GAP);
    expect(entriesAfter(rows, pages[0])).toBe(2);
    expect(entriesAfter(rows, pages[2])).toBe(0);
    // A taller card: two per page.
    expect(audioPages([entry(0), entry(70), entry(140), entry(210)], 180).map((p) => [p.start, p.end])).toEqual([[0, 2], [2, 4]]);
  });

  it("takes a heading to the next page with its first entry, and counts entries only", () => {
    const rows = [entry(0), entry(70), heading(140), entry(168), entry(238)];
    const pages = audioPages(rows, 210);
    // The heading would still fit on the first page, but alone at its end: it starts the second one.
    expect(pages.map((p) => [p.start, p.end])).toEqual([[0, 2], [2, 5]]);
    expect(entriesAfter(rows, pages[0])).toBe(2);
  });

  it("puts at least one entry on a page, even a very tall one", () => {
    expect(audioPages([entry(0, 300), entry(308)], 200).map((p) => [p.start, p.end])).toEqual([[0, 1], [1, 2]]);
  });

  it("starts on the page with the active device", () => {
    const rows = [entry(0), entry(70), entry(140, 62, true)];
    expect(activePage(rows, audioPages(rows, 150))).toBe(2);
    expect(activePage([entry(0), entry(70)], audioPages([entry(0), entry(70)], 150))).toBe(0);
  });
});

describe("the card and its pages", () => {
  // Layout stand-in: every row is 62 px (headings 20 px) with the card's 8 px gap, the card 150 px tall.
  const card = { height: 150 };
  const isRow = (el: Element) => el.matches(".audio-devices > button, .audio-devices-list > h4, .audio-devices-list > p");
  const rowsOf = (el: Element) => [...(el.closest(".audio-devices-list")?.querySelectorAll(".audio-devices > button, :scope > h4, :scope > p") ?? [])];
  const heightOf = (el: Element) => el.tagName === "H4" ? 20 : 62;
  const saved: Record<string, PropertyDescriptor | undefined> = {};
  beforeAll(() => {
    for (const name of ["offsetTop", "offsetHeight", "offsetParent", "clientHeight"]) saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get(this: HTMLElement) { return isRow(this) ? heightOf(this) : 0; } });
    Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get(this: HTMLElement) { return isRow(this) ? this.closest(".audio-devices-list") : null; } });
    Object.defineProperty(HTMLElement.prototype, "offsetTop", { configurable: true, get(this: HTMLElement) {
      if (!isRow(this)) return 0;
      const rows = rowsOf(this);
      return rows.slice(0, rows.indexOf(this)).reduce((sum, row) => sum + heightOf(row) + 8, 0);
    } });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return this.classList.contains("audio-devices-widget") ? card.height : 0; } });
  });
  afterAll(() => { for (const [name, descriptor] of Object.entries(saved)) if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor); });

  const widget: Widget = { id: "w-devices", kind: "audiodevices", x: 0, y: 0, w: 3, h: 3, config: {} };
  const devices = (active: string) => ["a1", "a2", "a3"].map((id, i) => ({ id, name: [`Lautsprecher (Demo Headset)`, "Demo Digital Output (2- Demo(R) Audio)", "Kopfhörer (Demo USB Audio)"][i], flow: "Render", volume: .5, mute: false, active: id === active }));
  const buttons = () => [...document.querySelectorAll<HTMLButtonElement>(".audio-devices > button")];
  const more = () => document.querySelector<HTMLButtonElement>(".audio-devices-more");
  const shown = () => buttons().filter((b) => !b.inert).map((b) => b.getAttribute("aria-label"));

  beforeEach(() => { fakeDeck.reset({ snapshot: { ...emptySnapshot, audio: { sessions: [], devices: devices("a2") } } as unknown as Snapshot }); card.height = 150; });
  afterEach(() => cleanup());

  it("shows the active device's page, whole entries only, and the rest behind +N weitere", async () => {
    asRole("panel");
    await render(<AudioDevicesWidget widget={widget} />);
    const list = document.querySelector<HTMLElement>(".audio-devices-list")!;
    expect(document.querySelector(".audio-devices-widget")?.hasAttribute("data-paged")).toBe(true);
    // One whole entry fits beside the button: the active one (second), the others are scrolled away and inert.
    expect(shown()).toEqual(["Demo Digital Output (2- Demo(R) Audio)"]);
    expect(list.style.height).toBe("62px");
    expect(list.scrollTop).toBe(70);
    expect(more()?.textContent).toBe("+1 weitere");
    expect(more()?.getAttribute("aria-label")).toBe("+1 weitere Audiogeräte");
    await act(async () => { more()!.click(); });
    expect(shown()).toEqual(["Kopfhörer (Demo USB Audio)"]);
    expect(more()?.textContent).toBe("Zum Anfang");
    await act(async () => { more()!.click(); });
    expect(shown()).toEqual(["Lautsprecher (Demo Headset)"]);
    expect(more()?.textContent).toBe("+2 weitere");
  });

  it("needs no pages when everything fits", async () => {
    card.height = 300;
    asRole("panel");
    await render(<AudioDevicesWidget widget={widget} />);
    expect(more()).toBeNull();
    expect(shown()).toHaveLength(3);
    expect(document.querySelector(".audio-devices-widget")?.hasAttribute("data-paged")).toBe(false);
  });

  it("uses compact rows only when the normal ones need pages, and drops them again on a taller card", async () => {
    asRole("panel");
    await render(<AudioDevicesWidget widget={widget} />);
    expect(document.querySelector(".audio-devices-widget")?.hasAttribute("data-compact")).toBe(true);
    cleanup();
    card.height = 300;
    await render(<AudioDevicesWidget widget={widget} />);
    expect(document.querySelector(".audio-devices-widget")?.hasAttribute("data-compact")).toBe(false);
  });

  it("the panel pages as well: a row is never cut off at the card's edge (user report: second device)", async () => {
    asRole("panel");
    card.height = 150;
    await render(<AudioDevicesWidget widget={widget} />);
    expect(document.querySelector(".audio-devices-widget")?.hasAttribute("data-paged")).toBe(true);
    expect(shown()).toHaveLength(1);
    expect(more()?.textContent).toBe("+1 weitere");
    expect(more()?.getAttribute("aria-label")).toBe("+1 weitere Audiogeräte");
    await act(async () => { more()!.click(); });
    expect(shown()).toHaveLength(1);
    cleanup();
    card.height = 300;
    await render(<AudioDevicesWidget widget={widget} />);
    expect(more()).toBeNull();
    expect(shown()).toHaveLength(3);
  });

  it("sizes the button as the pages reckon with it, and lays no fade over a stub any more", () => {
    const rules = cssRules(readFileSync(join(__dirname, "..", "styles", "new-widgets.css"), "utf8"));
    const more = rules.find((r) => r.selector === ".audio-devices-more")!.declarations;
    expect(more).toContainEqual({ prop: "height", value: `${MORE_HEIGHT}px`, important: false });
    // The gap above the button is the card's own (styles/new-widgets.css).
    const card = cssRules(readFileSync(join(__dirname, "..", "styles", "new-widgets.css"), "utf8")).find((r) => r.selector === ".audio-devices-widget")!;
    expect(card.declarations).toContainEqual({ prop: "gap", value: `${MORE_GAP}px`, important: false });
    expect(rules.filter((r) => r.selector.includes("audio-devices") && r.declarations.some((d) => d.prop.includes("mask")))).toEqual([]);
  });

  it("compact rows keep a 44 px touch target and the active marker", () => {
    const rules = cssRules(readFileSync(join(__dirname, "..", "styles", "new-widgets.css"), "utf8"));
    const row = rules.find((r) => r.selector.includes("[data-compact]") && r.selector.endsWith(".audio-devices > button"))!.declarations;
    expect(row).toContainEqual({ prop: "min-height", value: "44px", important: false });
    expect(rules.some((r) => r.selector.includes("[data-compact]") && r.selector.endsWith("> .status-dot"))).toBe(true);
  });
});

describe("the microphones a card is too low for", () => {
  // Layout stand-in: a title line of 200 px, the sign 40 px wide. Invented data.
  const size = { height: 300, title: 120, line: 200 };
  const given: Record<string, (el: HTMLElement) => number> = {
    clientHeight: (el) => (el.matches(".widget") ? size.height : 0), clientWidth: (el) => (el.matches(".widget-title-bar") ? size.line : 0),
    scrollWidth: (el) => (el.matches(".widget-heading-text") ? size.title : 0), offsetWidth: (el) => (el.matches(".audio-devices-mics") ? 40 : 0),
  };
  const saved = Object.keys(given).map((name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const);
  beforeAll(() => { for (const [name, value] of Object.entries(given)) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return value(this); } }); });
  afterAll(() => { for (const [name, descriptor] of saved) if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor); else Reflect.deleteProperty(HTMLElement.prototype, name); });
  beforeEach(() => { Object.assign(size, { height: 300, title: 120, line: 200 }); asRole("panel"); });
  afterEach(() => { cleanup(); setLanguage("de"); });

  const output = { id: "a1", name: "Lautsprecher (Demo Audio)", flow: "Render", volume: .5, mute: false, active: true };
  const show = async (count: number) => {
    const microphones = Array.from({ length: count }, (_, i) => ({ ...output, id: `m${i}`, name: `Mikrofon ${i + 1} (Demo Audio)`, flow: "Capture", active: !i }));
    fakeDeck.reset({ snapshot: { ...emptySnapshot, audio: { sessions: [], devices: [output, ...microphones] } } as unknown as Snapshot });
    const open = vi.fn();
    await render(<div className="grid-stack-item-content widget"><header className="widget-title-bar"><span className="widget-heading"><span className="widget-heading-text">Audiogerät</span></span></header>
      <div className="widget-body"><AudioDevicesWidget widget={{ id: "w-devices", kind: "audiodevices", x: 0, y: 0, w: 3, h: 3, config: {} }} onOpen={open} /></div></div>);
    return open;
  };
  const sign = () => document.querySelector<HTMLElement>(".audio-devices-mics");
  const rows = () => [...document.querySelectorAll(".audio-devices > button")].map((el) => el.getAttribute("aria-label"));

  it("are counted in the title line, which opens the large mixer; the rows stay as they are", async () => {
    const open = await show(2);
    const button = getByRole("button", "+2 Mikrofone, Mixer öffnen", document.querySelector<HTMLElement>(".widget-title-bar")!);
    expect([button.textContent, button.title, button.hasAttribute("data-fits")]).toEqual(["+2", "2 Mikrofone", true]);
    expect(rows()).toEqual(["Lautsprecher (Demo Audio)"]);
    await click(button);
    expect(open).toHaveBeenCalledTimes(1);
    cleanup();
    setLanguage("en");
    await show(1);
    expect(getByRole("button", "+1 microphone, Open mixer").textContent).toBe("+1");
  });

  it("without room beside the whole title the line stays as it was", async () => {
    size.title = 161;
    await show(2);
    expect(sign()!.hasAttribute("data-fits")).toBe(false);
    const rules = cssRules(readFileSync(join(__dirname, "..", "styles", "new-widgets.css"), "utf8")).filter((r) => r.selector.includes("audio-devices-mics"));
    expect(rules.find((r) => r.selector === ".audio-devices-mics:not([data-fits])")!.declarations).toContainEqual({ prop: "visibility", value: "hidden", important: false });
    cleanup();
    size.title = 160;
    await show(2);
    expect(sign()!.hasAttribute("data-fits")).toBe(true);
  });

  it("no sign without a microphone, nor where the card shows them itself, nor on a phone or tablet", async () => {
    await show(0);
    expect(sign()).toBeNull();
    cleanup();
    size.height = 400;
    await show(2);
    expect(sign()).toBeNull();
    expect(rows()).toEqual(["Lautsprecher (Demo Audio)", "Mikrofon 1 (Demo Audio)", "Mikrofon 2 (Demo Audio)"]);
    cleanup();
    size.height = 300;
    asRole("remote");
    await show(2);
    expect(sign()).toBeNull();
    expect(queryByRole("button", /Mixer öffnen/)).toBeNull();
  });
});

describe("the card on the panel", () => {
  // Discord report: two or more outputs on a small card showed a scroll bar. The list still scrolls (wheel, touch,
  // keyboard, focus), only the bar is hidden – in Firefox/standard engines and in WebView2/Chromium alike.
  it("scrolls without a visible scroll bar, and lays no fade over the list", () => {
    const rules = cssRules(readFileSync(join(__dirname, "..", "styles", "new-widgets.css"), "utf8"));
    const card = rules.find((r) => r.selector === ".audio-devices-widget")!.declarations;
    expect(card).toContainEqual({ prop: "overflow-y", value: "auto", important: false });
    expect(card).toContainEqual({ prop: "scrollbar-width", value: "none", important: false });
    const webkit = rules.find((r) => r.selector === ".audio-devices-widget::-webkit-scrollbar")!.declarations;
    expect(webkit).toContainEqual({ prop: "display", value: "none", important: false });
    expect(rules.filter((r) => r.selector.includes("audio-devices") && r.declarations.some((d) => d.prop.includes("mask")))).toEqual([]);
  });
});

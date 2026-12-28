// Still pictures (happy-dom: no frame loads, so the phone page is played by the test). What counts: the page out of sight
// gets the widget as the device would show it, whatever it asks for is answered right here with what the PC's window knows
// or not at all, and nothing ever reaches the host. That the pictures look like the device is checked in the real window.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({ call: vi.fn(async () => undefined), subscribe: vi.fn(() => () => undefined) }));
vi.mock("../../bridge", async (original) => ({ ...(await original<object>()), call: host.call, subscribe: host.subscribe }));
vi.mock("../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));

import { act } from "react";
import { keeping } from "../../lastAnswers";
import { previewReads, PREVIEW_ORIGIN } from "../../preview/previewHost";
import { newWidget, widgetCatalog } from "../../profile";
import { cleanup, render } from "../../test/dom";
import { fakeDeck } from "../../test/fakeDeck";
import type { Page, Profile, WidgetKind } from "../../types";
import { presetOf } from "../layout/sizes";
import type { StudioDevice } from "./contract";
import { partsLoading } from "../../lazyPart";
import { cellOf, StillPage, StillWidget } from "./Still";
import { readNearby } from "./stillAnswers";
import { copyAgain, renewCopy } from "./stillCopy";
import { drawUnknown } from "./stillSketch";

const phone: StudioDevice = { info: null, name: "Handy", form: "phone", width: 390, height: 844 };
type Sent = { id?: string; result?: { profile: Profile; layoutId: string }; error?: string; event?: string; t?: string; scopes?: string[]; tier?: string };
/** The phone page out of sight: what the PC window sends it, and how it asks. */
const page = { sent: [] as Sent[], postMessage(data: Sent | Sent[]) { this.sent.push(...[data].flat()); } };
const ask = (method: string, args: unknown = {}) => act(async () => {
  window.dispatchEvent(Object.assign(new Event("message"), { source: page, origin: PREVIEW_ORIGIN, data: { id: `m-${method}`, method, args } }));
});
const answer = (method: string) => page.sent.filter((message) => message.id === `m-${method}`).at(-1);
/** Something the PC's window asked for a moment ago, for a widget of its own. */
const known = (method: string, args: unknown, result: unknown) => keeping(method, args, () => undefined)(result);
const frames = () => [...document.querySelectorAll("iframe")];

let seen: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
  fakeDeck.reset();
  host.call.mockClear();
  page.sent = [];
  seen = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private tell: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() { seen.push(() => this.tell([{ isIntersecting: true }])); }
    disconnect() { /* nothing to end */ }
  });
  // The frame is only looked at, never loaded.
  vi.spyOn(HTMLIFrameElement.prototype, "src", "set").mockImplementation(() => undefined);
  vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue(page as never);
  vi.spyOn(HTMLIFrameElement.prototype, "contentDocument", "get").mockReturnValue(null);
});
afterEach(async () => {
  cleanup();
  // The page goes some time after the last picture.
  await pass(60_000);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const comeNear = async () => { await act(async () => { for (const tell of seen) tell(); }); await pass(40); };

describe("a still picture", () => {
  it("keeps the room of the card and shows a calm card until the picture is there, and loads nothing before it is near", async () => {
    const shown = await render(<StillWidget device={phone} kind="clock" size={{ w: 3, h: 3 }} side="portrait" scale={.5} />);
    const still = shown.querySelector<HTMLElement>(".still")!, cell = cellOf(phone, "portrait");
    expect(Number.parseFloat(still.style.width)).toBeCloseTo((3 * cell.w - 12) / 2, 3);
    expect(Number.parseFloat(still.style.height)).toBeCloseTo((3 * cell.h - 12) / 2, 3);
    expect(still.hasAttribute("inert")).toBe(true);
    expect(still.getAttribute("aria-hidden")).toBe("true");
    expect(shown.querySelector(".still-wait svg")).not.toBeNull();
    expect(frames()).toHaveLength(0);
  });

  it("shows the widgets on one phone page out of sight, with everything they can show and the device's own look", async () => {
    await render(<>{(["clock", "mixer"] as WidgetKind[]).map((kind) => <StillWidget key={kind} device={phone} kind={kind} size={presetOf(kind, "phone", "medium").portrait} side="portrait" scale={1} />)}</>);
    await comeNear();
    expect(frames()).toHaveLength(1);
    const frame = frames()[0];
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin");
    expect(frame.hasAttribute("data-emberdeck-preview")).toBe(true);
    expect(frame.closest<HTMLElement>(".still-lab")!.inert).toBe(true);
    expect([frame.style.width, frame.style.height]).toEqual(["390px", "844px"]);
    await ask("init");
    const sent = answer("init")!.result!, layouts = sent.profile.deviceLayouts!;
    expect(layouts).toHaveLength(1);
    expect(sent.layoutId).toBe(layouts[0].id);
    expect(layouts[0].form).toBe("phone");
    // Both widgets at once, each in its cells.
    const [clock, mixer] = layouts[0].pages![0].widgets;
    expect([clock.kind, mixer.kind]).toEqual(["clock", "mixer"]);
    expect(clock.portrait).toMatchObject(presetOf("clock", "phone", "medium").portrait);
    expect(mixer.portrait).toMatchObject(presetOf("mixer", "phone", "medium").portrait);
    // The PC's own pages stay out of it, and nothing moves in there.
    expect(Object.values(sent.profile.layouts).flat().flatMap((p) => p.widgets)).toEqual([]);
    expect(sent.profile.settings.reducedMotion).toBe(true);
    const rights = page.sent.find((message) => message.t === "scopes")!;
    expect(rights.tier).toBe("launch");
    expect(rights.scopes).toEqual(expect.arrayContaining(["system", "media", "windows", "friends"]));
  });

  it("begins a new picture only once the list it stands in rests", async () => {
    // Behind the real clock: what is noted here is long past for the tests after this one.
    let now = performance.now() - 5000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const shown = await render(<><ul><li><StillWidget device={phone} kind="clock" size={{ w: 3, h: 3 }} side="portrait" scale={1} /></li></ul><ol /></>);
    const scroll = (list: string) => act(async () => { shown.querySelector(list)!.dispatchEvent(new Event("scroll")); });
    await scroll("ul");
    await comeNear();
    now += 100;
    await scroll("ul");
    now += 100;
    await pass(40);
    expect(frames()).toHaveLength(0);
    now += 60;
    // A list without pictures may move all the time.
    await scroll("ol");
    await pass(40);
    expect(frames()).toHaveLength(1);
  });

  it.each([["a card moved by hand lies in its place", 60, 400, 4000], ["a tap is over", 2, 0, 2000]])("begins a new picture only once %s", async (_what, way, after, back) => {
    // Each one later than what the test before noted.
    let now = performance.now() - back;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    await render(<StillWidget device={phone} kind="clock" size={{ w: 3, h: 3 }} side="portrait" scale={1} />);
    const point = (type: string, clientX: number) => act(async () => { window.dispatchEvent(new PointerEvent(type, { clientX, bubbles: true })); });
    await point("pointerdown", 0);
    await comeNear();
    expect(frames()).toHaveLength(0);
    await point("pointerup", way);
    if (after) {
      now += after - 20;
      await pass(40);
      expect(frames()).toHaveLength(0);
      now += 20;
    }
    await pass(40);
    expect(frames()).toHaveLength(1);
  });

  describe("whose widget loads a part of its own meanwhile", () => {
    let now = 0;
    /** Time goes by for the page, too. */
    const run = async (ms: number) => { for (let i = 0; i < ms; i += 16) { now += 16; await pass(16); } };
    /** The phone page as a document: its card, its stylesheets and their texts come when the test says so. What was read once stays known. */
    async function drawn(loading: string[] = [], name = "page") {
      now = performance.now();
      vi.spyOn(performance, "now").mockImplementation(() => now);
      const page = document.implementation.createHTMLDocument(""), texts = new Map<string, (ok?: boolean) => void>();
      Object.defineProperty(page, "defaultView", { value: window });
      vi.spyOn(HTMLIFrameElement.prototype, "contentDocument", "get").mockReturnValue(page);
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
      const failed = vi.fn();
      vi.stubGlobal("reportError", failed);
      vi.stubGlobal("fetch", (address: string) => new Promise((go) => { const name = address.match(/(\w+)\.css/)![1]; texts.set(name, (ok = true) => go({ ok, text: async () => `.${name}{color:red}` })); }));
      const style = (name: string, there = true) => {
        const link = page.createElement("link"), sheet = { there };
        link.rel = "stylesheet";
        Object.defineProperties(link, { href: { value: `https://example.com/${name}.css` }, sheet: { get: () => (sheet.there ? { cssRules: [] } : null) } });
        page.head.append(link);
        return sheet;
      };
      style(name);
      const parts = Object.fromEntries(loading.map((name) => [name, style(name, false)]));
      const shown = await render(<StillWidget device={phone} kind="clock" size={{ w: 3, h: 3 }} side="portrait" scale={1} />);
      await comeNear();
      await ask("init");
      page.body.innerHTML = `<div class="app"><div class="grid-stack"><div class="grid-stack-item" gs-id="${answer("init")!.result!.profile.deviceLayouts![0].pages![0].widgets[0].id}"><div class="grid-stack-item-content"><p></p></div></div></div></div>`;
      return { texts, style, parts, come: () => { page.querySelector("p")!.className = "late"; }, fit: (toCome: boolean) => { page.querySelector("p")!.toggleAttribute("data-fit-pending", toCome); },
        picture: () => {
          expect(failed.mock.calls).toEqual([]);
          const root = shown.querySelector(".still-paper")?.shadowRoot;
          return root ? { late: !!root.querySelector(".late"), styles: root.adoptedStyleSheets.flatMap((sheet) => [...sheet.cssRules].map((rule) => (rule as CSSStyleRule).selectorText)).filter((name) => /^\.(page|late|other)$/.test(name)) } : null;
        } };
    }

    it("never shows it without its styles", async () => {
      const { texts, style, come, picture } = await drawn();
      await run(200);
      expect([picture(), [...texts.keys()]]).toEqual([null, ["page"]]);
      // While the styles of the page are read the part is there.
      style("late");
      come();
      await run(60);
      texts.get("page")!();
      await run(60);
      const { late, styles } = picture()!;
      expect(styles).toEqual(late ? [".page", ".late"] : [".page"]);
    });

    it("waits for a part that is on its way, and shows it with its styles", async () => {
      const { texts, parts, come, picture } = await drawn(["late"]);
      await run(400);
      texts.get("page")?.();
      await run(60);
      expect(picture()).toBeNull();
      parts.late.there = true;
      await run(32);
      come();
      await run(100);
      for (const read of texts.values()) read();
      await run(60);
      expect(picture()).toEqual({ late: true, styles: [".page", ".late"] });
    });

    it("waits for a part whose styles came before it", async () => {
      expect((window as unknown as { partsLoading: unknown }).partsLoading).toBe(partsLoading);
      let coming = true;
      vi.stubGlobal("partsLoading", () => (coming ? Promise.resolve() : null));
      const { texts, come, picture } = await drawn();
      await run(400);
      for (const read of texts.values()) read();
      await run(60);
      expect(picture()).toBeNull();
      coming = false;
      await run(16);
      come();
      await run(100);
      expect(picture()?.late).toBe(true);
    });

    it("waits for a card that is still to be fitted to its size", async () => {
      const { texts, fit, come, picture } = await drawn();
      fit(true);
      await run(400);
      for (const read of texts.values()) read();
      await run(60);
      expect(picture()).toBeNull();
      come();
      fit(false);
      await run(100);
      expect(picture()?.late).toBe(true);
    });

    it("stays a calm card while a stylesheet cannot be read, and is made the next time", async () => {
      const first = await drawn([], "other");
      await run(200);
      first.texts.get("other")!(false);
      await run(60);
      expect(first.picture()).toBeNull();
      cleanup();
      await pass(60_000);
      const next = await drawn([], "other");
      await run(200);
      next.texts.get("other")!();
      await run(60);
      expect(next.picture()).toEqual({ late: false, styles: [".other"] });
    });
  });

  it("begins with those that can be seen, not with those the list went past", async () => {
    let now = performance.now() - 5000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const pageWith = (kind: WidgetKind): Page => ({ id: kind, name: "", widgets: [{ ...newWidget(kind), id: kind, x: 0, y: 0, w: 6, h: 3, portrait: { x: 0, y: 0, w: 6, h: 3 } }] });
    const shown = await render(<ul>{(["clock", "mixer", "timer"] as WidgetKind[]).map((kind) => <li key={kind}><StillPage device={phone} page={pageWith(kind)} side="portrait" width={100} /></li>)}</ul>);
    await act(async () => { shown.querySelector("ul")!.dispatchEvent(new Event("scroll")); });
    await comeNear();
    // The list rests with the last one in sight.
    await act(async () => { seen.at(-1)!(); });
    now += 200;
    await pass(40);
    await ask("init");
    expect(answer("init")!.result!.profile.deviceLayouts![0].pages![0].widgets.map((widget) => widget.kind)).toEqual(["timer"]);
  });

  it("tells that page what the PC's window knows already, and nothing else", async () => {
    await render(<StillWidget device={phone} kind="news" size={{ w: 6, h: 4 }} side="portrait" scale={1} />);
    await comeNear();
    await ask("init");
    const feeds = [{ id: "a", url: "https://example.com/feed" }], item = { id: "i", feedId: "a", title: "Demo", link: "", imagePending: true };
    await ask("feeds.read", { feeds, refresh: 30, images: true, force: false });
    expect(answer("feeds.read")).toMatchObject({ error: expect.any(String) });
    known("feeds.read", { feeds, refresh: 60, images: true, force: true }, { items: [item], feeds: [] });
    known("feeds.images", { ids: ["i"] }, { i: "https://example.com/picture" });
    await ask("feeds.read", { feeds, refresh: 30, images: true, force: false });
    expect(answer("feeds.read")!.result).toMatchObject({ items: [{ title: "Demo", image: "https://example.com/picture", imagePending: false }] });
    // Other feeds are another question.
    await ask("feeds.read", { feeds: [], refresh: 30, images: true, force: false });
    expect(answer("feeds.read")).toMatchObject({ error: expect.any(String) });
    // The messages are the window's own list.
    await ask("notifications.list");
    expect(answer("notifications.list")!.result).toEqual([]);
    expect(host.call).not.toHaveBeenCalled();
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
  });

  it("asks the PC once for what lies on it or at home, and shows that", async () => {
    // Nothing here is changed, held or fetched from the internet (MainWindow.Bridge.cs), and a device may read all of it.
    expect([...readNearby].sort()).toEqual(["display.list", "games.library", "ha.events", "photos.list", "windows.list"]);
    expect(readNearby.filter((method) => !previewReads.has(method))).toEqual([]);
    await render(<StillWidget device={phone} kind="calendar" size={{ w: 6, h: 4 }} side="portrait" scale={1} />);
    await comeNear();
    await ask("init");
    const events = { events: [{ title: "Demo" }] };
    host.call.mockResolvedValueOnce(events as never);
    await ask("ha.events", { days: 7 });
    expect(answer("ha.events")!.result).toEqual(events);
    await ask("ha.events", { days: 7 });
    expect(answer("ha.events")!.result).toEqual(events);
    expect(host.call.mock.calls).toEqual([["ha.events", { days: 7 }]]);
    // What the PC cannot say stays open, and it is not asked again at once.
    host.call.mockRejectedValueOnce(new Error("offline"));
    for (let i = 0; i < 3; i++) await ask("photos.list", { id: "folder" });
    expect(answer("photos.list")).toMatchObject({ error: expect.any(String) });
    expect(host.call).toHaveBeenCalledTimes(2);
  });

  it("refuses whatever else that page asks and never asks the host for it", async () => {
    await render(<>{(Object.keys(widgetCatalog) as WidgetKind[]).map((kind) => <StillWidget key={kind} device={phone} kind={kind} size={{ w: 6, h: 4 }} side="portrait" scale={1} />)}</>);
    await comeNear();
    await ask("init");
    const others = [...previewReads].filter((read) => read !== "notifications.list" && !(readNearby as readonly string[]).includes(read));
    for (const method of [...others, "audio.set", "power.run"]) {
      await ask(method, { enabled: true, topic: "sensors", entities: ["light.example"] });
      expect(answer(method), method).toMatchObject({ error: expect.any(String) });
    }
    expect(host.call).not.toHaveBeenCalled();
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
    // The page goes with its last picture; no lease is given back, because the host never gave one.
    cleanup();
    await pass(60_000);
    expect(frames()).toHaveLength(0);
    expect(host.call).not.toHaveBeenCalled();
  });

  it("shows a whole page as calm blocks first, each card in its place on the side shown", async () => {
    const start: Page = { id: "p", name: "", widgets: [{ ...newWidget("clock"), id: "c", x: 0, y: 0, w: 6, h: 3, portrait: { x: 3, y: 6, w: 3, h: 3 } }] };
    const shown = await render(<StillPage device={phone} page={start} side="portrait" width={110} />);
    const box = shown.querySelector<HTMLElement>(".still-page")!, block = shown.querySelector<HTMLElement>(".still-blocks > i")!;
    expect(Number.parseFloat(box.style.height)).toBeCloseTo(110 * 844 / 390, 2);
    expect([block.style.left, block.style.top, block.style.width, block.style.height]).toEqual(["50%", "50%", "50%", "25%"]);
  });

  it("draws a shape only where the PC does not know the content yet or a new widget is empty", () => {
    const kinds = ["news", "weather", "notes", "discord", "storage", "clock"] as WidgetKind[], widgets = kinds.map((kind) => ({ ...newWidget(kind), id: `w-${kind}` })), copy = document.createElement("div");
    const drawn = (snapshot: object, ...told: string[]) => {
      copy.innerHTML = widgets.map(({ id }) => `<div gs-id="${id}"><div class="widget-body"><p>Inhalt</p></div></div>`).join("");
      drawUnknown(copy, widgets, { sensors: [], ...snapshot } as never, new Set(told));
      return kinds.filter((kind) => copy.querySelector(`[gs-id="w-${kind}"] .widget-body > svg`));
    };
    expect(drawn({})).toEqual(["news", "weather", "notes", "discord", "storage"]);
    // Told what they asked for, or with their part in the live data, they are the real ones.
    expect(drawn({ storage: {}, discord: { ready: true } }, "weather.read")).toEqual(["news", "notes"]);
    widgets[2].config = { notes: [{ id: "n", title: "", text: "Milch" }] };
    expect(drawn({ storage: {}, discord: { ready: true } }, "weather.read", "feeds.read")).toEqual([]);
  });

  it("leaves a card that stays on the PC as the device shows it, and draws no shape over it", () => {
    const card = (kind: string) => `<div gs-id="w-${kind}"><div class="widget-body"><button class="remote-placeholder" data-kind="${kind === "phone" ? "pc-only" : "not-shared"}">Hinweis</button></div></div>`;
    const copy = document.createElement("div"), widgets = (["phone", "storage"] as const).map((kind) => ({ ...newWidget(kind), id: `w-${kind}` }));
    copy.innerHTML = card("phone") + card("storage");
    drawUnknown(copy, widgets, { sensors: [] } as never, new Set());
    expect(copy.querySelector('[gs-id="w-phone"]')?.textContent).toBe("Hinweis");
    expect(copy.querySelector('[gs-id="w-storage"] .widget-body > svg')).not.toBeNull();
  });

  it("changes only what is different when it is taken anew", () => {
    const tree = (time: string, more = "") => { const made = document.createElement("div"); made.innerHTML = `<div class="card" data-at="${time}"><img src="https://example.com/cover"><b>${time}</b>${more}</div>`; return made; };
    const shown = copyAgain(tree("15:22")), cover = shown.querySelector("img"), hours = shown.querySelector("b")!.firstChild;
    renewCopy(shown, tree("15:23", "<i>neu</i>"));
    expect(shown.innerHTML).toBe(tree("15:23", "<i>neu</i>").innerHTML);
    // The loaded cover is still the same element, so it does not flash.
    expect(shown.querySelector("img")).toBe(cover);
    expect(shown.querySelector("b")!.firstChild).toBe(hours);
    renewCopy(shown, tree("15:24"));
    expect(shown.innerHTML).toBe(tree("15:24").innerHTML);
  });
});

// The studio's two bars: what each control is called, does and says when it cannot do it, with taps and with the keys.
// Where they stand, and that nothing moves when the device turns, is measured in the real window
// (showcase/bars.showcase.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import type { CaptureState } from "../../capture/captureTypes";
import type { RemoteDeviceInfo } from "../../commands";
import { openSettingsEvent } from "../../IntegrationGuide";
import { displayOf } from "../displayOf";
import { arrangesItself } from "../layout/follow";
import { addPage, addWidget, newPage, widgetOf } from "../layout/model";
import type { PageSet, Side } from "../layout/types";
import { deviceSizes } from "../../preview/deviceSizes";
import { cleanup, click, getByRole, key, queryByRole, render, settle } from "../../test/dom";
import { fakeDeck } from "../../test/fakeDeck";
import { labelsMissingInName } from "../../test/labelInName";
import { openPairingEvent } from "../openDeviceCenter";
import { BottomBar } from "./BottomBar";
import { placesFor } from "./places";
import { StudioRoomContext, type StudioRoom } from "./store";
import { TopBar } from "./TopBar";

vi.mock("../../DeckContext", async (original) => ({ ...(await original<typeof import("../../DeckContext")>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));

const device = (id: string, name: string, change: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id, name, form: "phone", tier: "control", scopes: [], haScripts: false, pcActions: false, layoutId: null, viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "", lastSeen: "", ...change });
const phone = device("d-phone", "Handy"), tablet = device("d-tablet", "Tablet am Bett", { form: "tablet", viewport: { w: 820, h: 1180, dpr: 2 }, connected: false });

/** Two pages: the first with a clock and one more card, the second without any. */
function pages() {
  let set: PageSet = { form: "phone", pages: [newPage(0, false)] };
  for (const kind of ["clock", "weather"] as const) set = addWidget(set, 0, { kind, preset: "small" }, "portrait")!.set;
  return addPage(set)!.set;
}
const calls = { turn: vi.fn(), select: vi.fn(), configure: vi.fn(), resize: vi.fn(), duplicate: vi.fn(), moveToPage: vi.fn(), remove: vi.fn(), setFollows: vi.fn(), setHalf: vi.fn(), choose: vi.fn(), setSize: vi.fn(), undo: vi.fn(), redo: vi.fn(), discard: vi.fn(), backToPc: vi.fn(), onSettings: vi.fn() };
let set: PageSet;
type Change = Partial<Omit<StudioRoom, "studio">> & { studio?: Partial<StudioRoom["studio"]> };
const room = ({ studio, ...change }: Change = {}): StudioRoom => {
  const shown = change.device === undefined ? phone : change.device, display = displayOf(shown), page = studio?.page ?? 0, all = studio?.set ?? set;
  return {
    studio: { device: { info: shown, name: shown?.name ?? "Handy", form: shown?.form ?? "phone", width: 393, height: 852 }, set: all, own: true, page: 0, side: "portrait", selected: null, configuring: null, preset: "medium",
      turn: calls.turn, select: calls.select, configure: calls.configure, resize: calls.resize, duplicate: calls.duplicate, moveToPage: calls.moveToPage, remove: calls.remove, hasRoom: () => true, ...studio },
    devices: [phone, tablet], device: shown, choice: { kind: "device", id: phone.id }, half: "design", display, size: display.reported ?? deviceSizes.iphone, sizeChoice: null, paused: false, withPc: true,
    canUndo: false, canRedo: false, canDiscard: false, backToPc: null, onSettings: undefined, sideBy: (side: Side) => arrangesItself(all.pages[page], side) ? "itself" : "you",
    setFollows: calls.setFollows, setHalf: calls.setHalf, choose: calls.choose, setSize: calls.setSize, undo: calls.undo, redo: calls.redo, discard: calls.discard, ...change,
  } as unknown as StudioRoom;
};
const show = (change?: Change) => render(<StudioRoomContext.Provider value={room(change)}><TopBar /><BottomBar /></StudioRoomContext.Provider>);
/** The panel of a small menu finds its place first (requestAnimationFrame), then it takes the focus. */
const open = async (name: string | RegExp) => { const button = getByRole("button", name); button.focus(); await click(button); await act(async () => { await new Promise((r) => setTimeout(r, 40)); }); };
const card = (index = 0) => set.pages[0].widgets[index].id;

beforeEach(() => { fakeDeck.reset(); set = pages(); Object.values(calls).forEach((call) => call.mockClear()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("upright or turned", () => {
  it("is one group with a picture, the name and who arranges it; a tap or an arrow key turns the device", async () => {
    await show();
    const group = getByRole("radiogroup", "Lage des Geräts"), upright = getByRole("radio", /^Hochformat/), turned = getByRole("radio", /^Querformat/);
    expect([upright.getAttribute("aria-checked"), turned.getAttribute("aria-checked")]).toEqual(["true", "false"]);
    expect(group.querySelectorAll("svg.st-blocks")).toHaveLength(2);
    // Both words keep their room, one of them is there for the eye and for screen readers.
    expect([...upright.querySelectorAll("small > span:not([hidden])")].map((e) => e.textContent)).toEqual(["Von selbst"]);
    await click(upright);
    expect(calls.turn).not.toHaveBeenCalled();
    await click(turned);
    expect(calls.turn).toHaveBeenLastCalledWith("landscape");
    upright.focus();
    await key(upright, "ArrowRight");
    expect(calls.turn).toHaveBeenCalledTimes(2);
  });
  it("says at each side who arranges it", async () => {
    set = { ...set, pages: set.pages.map((page) => ({ ...page, follow: "landscape" as const })) };
    await show();
    expect(["Hochformat", "Querformat"].map((name) => getByRole("radio", new RegExp(`^${name}`)).querySelector("small > span:not([hidden])")!.textContent)).toEqual(["Von dir", "Von selbst"]);
  });
  it("explains it in a small menu with a switch for the side shown", async () => {
    set = { ...set, pages: set.pages.map((page) => ({ ...page, follow: "landscape" as const })) };
    await show({ studio: { side: "landscape" } });
    await open("Wer ordnet die Karten an?");
    const itself = getByRole("switch", "Ordnet sich von selbst");
    expect([itself.getAttribute("aria-checked"), document.activeElement === itself]).toEqual(["true", true]);
    expect(document.getElementById(itself.getAttribute("aria-describedby")!)!.textContent).toMatch(/^Richtet sich nach dem Hochformat\./);
    await click(itself);
    expect(calls.setFollows).toHaveBeenLastCalledWith("landscape", false);
    // The other side is by hand: turned on it follows this one.
    await show();
    expect(getByRole("switch").getAttribute("aria-checked")).toBe("false");
    await click(getByRole("switch"));
    expect(calls.setFollows).toHaveBeenLastCalledWith("portrait", true);
    await key(getByRole("switch"), "Escape");
    expect(queryByRole("switch")).toBeNull();
    expect(document.activeElement).toBe(getByRole("button", "Wer ordnet die Karten an?"));
  });
  it("stands there with the device's settings too", async () => {
    await show({ half: "settings" });
    expect(getByRole("radio", /^Querformat/)).toBeTruthy();
    expect(getByRole("button", "Wer ordnet die Karten an?")).toBeTruthy();
    expect(document.querySelector(".st-tip")!.textContent).toBe("Hier siehst du jede Änderung sofort.");
  });
});

describe("how much the bar below says", () => {
  /** The step of the bar in windows of these widths, where its copy needs so much room. */
  const steps = async (needs: Record<string, number>, ...windows: number[]) => {
    // No layout here: the window and its bar are as wide as places.ts makes them.
    let width = 0;
    const barWidth = () => { const { side, pad } = placesFor(width, 900); return width - side - 2 * pad - 4; };
    const client = Object.hasOwn(HTMLElement.prototype, "clientWidth") ? HTMLElement.prototype : Element.prototype;
    vi.spyOn(client, "clientWidth", "get").mockImplementation(function (this: Element) { return this.matches(".phone-studio") ? width : this.matches(".st-foot-row") ? barWidth() : 0; });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) { return this.matches(".st-copy > .st-foot-row") ? needs[this.dataset.less!] ?? 0 : 0; });
    const seen: string[] = [];
    for (width of windows) {
      cleanup();
      await render(<div className="phone-studio"><StudioRoomContext.Provider value={room()}><BottomBar /></StudioRoomContext.Provider></div>);
      seen.push(`${barWidth()}: ${document.querySelector<HTMLElement>(".st-foot-row")!.dataset.less}`);
    }
    return seen;
  };
  it("has less air before it leaves anything out", async () => {
    // From 1280 px on the widgets' column grows faster than the window, so the bar is narrower at 1440 than at 1280.
    expect(await steps({ "": 1100, "words": 830, "words snug": 780 }, 1280, 1440, 1920)).toEqual(["836: words", "784: words snug", "1160: "]);
  });
  it("is never less in a wider window", async () => {
    // It would fit at 1280, but not at 1440: so it is not there at 1280 either.
    expect(await steps({ "": 1100, "words": 850, "words snug": 810 }, 1024, 1200, 1280, 1440, 1540, 1600, 1920)).toEqual(
      ["644: words states", "775: words states", "836: words states", "784: words states", "784: words states", "840: words snug", "1160: "]);
  });
});

describe("the chosen card", () => {
  it("says what to do while none is chosen", async () => {
    const host = await show();
    expect(host.querySelector(".st-tip-long")!.textContent).toBe("Tippe auf eine Karte oder zieh ein Widget auf das Gerät.");
    expect(host.querySelector(".st-tip-short")!.textContent).toBe("Tippe auf eine Karte, um sie zu ändern.");
    expect(queryByRole("radiogroup", "Größe")).toBeNull();
  });
  it("has its name, three sizes, its settings and removing", async () => {
    await show({ studio: { selected: card() } });
    const tools = getByRole("group", "Karte „Uhr & Datum“"), sizes = getByRole("radiogroup", "Größe", tools);
    expect([...sizes.querySelectorAll("button")].map((b) => `${b.textContent} ${b.getAttribute("aria-checked")}`)).toEqual(["Klein true", "Mittel false", "Groß false"]);
    await click(getByRole("radio", "Klein"));
    expect(calls.resize).not.toHaveBeenCalled();
    await click(getByRole("radio", "Groß"));
    expect(calls.resize).toHaveBeenLastCalledWith(card(), "large");
    await click(getByRole("button", "Einstellen"));
    expect(calls.configure).toHaveBeenLastCalledWith(card());
    await show({ studio: { selected: card(), configuring: card() } });
    expect(getByRole("button", "Einstellen").getAttribute("aria-pressed")).toBe("true");
    await click(getByRole("button", "Einstellen"));
    expect(calls.configure).toHaveBeenLastCalledWith(null);
    getByRole("button", "Entfernen").focus();
    await click(getByRole("button", "Entfernen"));
    expect(calls.remove).toHaveBeenLastCalledWith(card());
    // Its tools go with it, the focus stays in the bar.
    expect((document.activeElement as HTMLElement).dataset.tour).toBe("device-tools");
  });
  it("says as much of the name as its room holds", async () => {
    // No layout here: letters 8 px wide in lines of 20 px, two of them at most, and the symbol takes 30 px. As in the window
    // the letters stand a little out of their line: that is no line more.
    let room = 0;
    const measure = (words: HTMLElement) => {
      const box = words.parentElement!, wide = room - (box.dataset.face === "both" ? 30 : 0), lines = words.textContent!.split(" ").reduce<number[]>((all, word) => {
        const last = all[all.length - 1] ?? 0, longer = last ? last + (word.length + 1) * 8 : word.length * 8;
        return last && longer <= wide ? [...all.slice(0, -1), longer] : [...all, word.length * 8];
      }, []);
      return { clientWidth: wide, scrollWidth: Math.max(wide, ...lines), clientHeight: Math.min(2, lines.length) * 20, scrollHeight: lines.length * 20 + 3 };
    };
    for (const size of ["clientWidth", "scrollWidth", "clientHeight", "scrollHeight"] as const) vi.spyOn(Object.hasOwn(HTMLElement.prototype, size) ? HTMLElement.prototype : Element.prototype, size, "get").mockImplementation(function (this: Element) {
      return this.matches(".st-card-name > strong") ? measure(this as HTMLElement)[size] : this.matches(".st-card-name") ? room : 0;
    });
    vi.stubGlobal("getComputedStyle", () => ({ fontSize: "16px" }));
    const face = async (title: string, px: number) => {
      room = px;
      set = { ...set, pages: set.pages.map((page) => ({ ...page, widgets: page.widgets.map((w) => w.id === card() ? { ...w, config: { ...w.config, title } } : w) })) };
      cleanup();
      await show({ studio: { selected: card() } });
      const named = document.querySelector<HTMLElement>(".st-card-name")!;
      expect([named.title, named.textContent]).toEqual([title, title]);
      return named.dataset.face;
    };
    expect([
      await face("TV", 100), await face("Licht im Bad", 100), await face("Licht im Wohnzimmer", 100), await face("Licht und Heizung im Bad", 100), await face("Wohnzimmerlicht", 100),
      await face("Wohnzimmerlicht", 80), await face("Bad", 80), await face("Bad", 60), await face("Bad", 10),
    ]).toEqual(["both", "both", "name", "name", "line", "sign", "both", "sign", "none"]);
    vi.unstubAllGlobals();
  });
  it("has removing under “Mehr” where the bar has no room for it", async () => {
    // No layout here: the unseen copy of the bar only fits without everything it can leave out.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) { return this.className === "st-foot-row" && !this.dataset.less?.includes("remove") ? 900 : 0; });
    await show({ studio: { selected: card() } });
    expect(document.querySelector<HTMLElement>(".st-foot-row")!.dataset.less).toBe("words states sizes remove");
    // The copy was there for that moment only.
    expect([document.querySelectorAll(".st-foot-row").length, document.querySelectorAll(".st-card").length]).toEqual([1, 1]);
    expect(queryByRole("button", "Entfernen")).toBeNull();
    await open("Mehr");
    await click(getByRole("button", "Entfernen"));
    expect(calls.remove).toHaveBeenLastCalledWith(card());
    expect((document.activeElement as HTMLElement).dataset.tour).toBe("device-tools");
  });
  it("says why a size is not possible; the arrow keys pass it", async () => {
    // A page so full that nothing can get larger.
    let full: PageSet = { form: "phone", pages: [newPage(0, false)] };
    for (let i = 0; i < 30; i++) { const next = addWidget(full, 0, { kind: "clock", preset: "small" }, "portrait"); if (!next || next.page) break; full = next.set; }
    set = full;
    await show({ studio: { selected: card() } });
    const large = getByRole("radio", "Groß");
    expect([large.getAttribute("aria-disabled"), large.title]).toEqual(["true", "Groß: Dafür ist auf dieser Seite kein Platz."]);
  });
  it("has a copy and the way to another page under “Mehr”; a full page says so", async () => {
    const hasRoom = (_kind: string, page = 0) => page !== 1;
    set = addPage(set)!.set;
    await show({ studio: { selected: card(), hasRoom } });
    await open("Mehr");
    const menu = getByRole("dialog", "Karte „Uhr & Datum“");
    expect(document.activeElement).toBe(getByRole("button", "Duplizieren", menu));
    // Not the page it is on.
    expect(queryByRole("button", /^Seite 1/, menu)).toBeNull();
    const second = getByRole("button", /^Seite 2/, menu);
    expect([second.getAttribute("aria-disabled"), second.textContent]).toEqual(["true", "Seite 2Kein Platz"]);
    await click(second);
    expect(calls.moveToPage).not.toHaveBeenCalled();
    await click(getByRole("button", "Seite 3", menu));
    expect(calls.moveToPage).toHaveBeenLastCalledWith(card(), 2);
    expect(queryByRole("dialog")).toBeNull();
    await open("Mehr");
    await click(getByRole("button", "Neue Seite"));
    expect(calls.moveToPage).toHaveBeenLastCalledWith(card(), 3);
    await open("Mehr");
    await click(getByRole("button", "Duplizieren"));
    expect(calls.duplicate).toHaveBeenLastCalledWith(card());
  });
});

describe("the top bar", () => {
  it("shows every device with its state, and the way to a new one", async () => {
    const pair = vi.fn();
    window.addEventListener(openPairingEvent, pair);
    await show();
    const chips = [...document.querySelectorAll<HTMLElement>("nav[aria-label='Geräte'] .st-device")];
    expect(chips.map((chip) => `${chip.title} ${chip.getAttribute("aria-pressed")}`)).toEqual(["Handy · Verbunden true", "Tablet am Bett · Nicht verbunden false"]);
    await click(chips[1]);
    expect(calls.choose).toHaveBeenLastCalledWith({ kind: "device", id: "d-tablet" });
    await click(getByRole("button", "Gerät koppeln"));
    expect(pair).toHaveBeenCalledTimes(1);
    window.removeEventListener(openPairingEvent, pair);
  });
  it("becomes the chosen device with a list when they do not all fit completely", async () => {
    // No layout here: the unseen copy of the row is said to be wider than the bar.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) { return this.className === "st-devices-row" && !this.dataset.less ? 900 : 0; });
    await show();
    const button = document.querySelector<HTMLElement>(".st-device")!;
    expect([document.querySelectorAll(".st-device").length, button.querySelector(".st-chip-words:not([hidden])")!.textContent, button.querySelector(".st-chip-more")!.textContent, button.title]).toEqual([1, "HandyVerbunden", "+1", "Handy · Verbunden\nAlle Geräte zeigen"]);
    await click(button);
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    const rows = [...getByRole("dialog", "Geräte").querySelectorAll<HTMLElement>("button")];
    expect(rows.map((row) => `${row.textContent} ${row.getAttribute("aria-pressed")}`)).toEqual(["HandyVerbunden true", "Tablet am BettNicht verbunden false"]);
    await click(rows[1]);
    expect(calls.choose).toHaveBeenLastCalledWith({ kind: "device", id: "d-tablet" });
    expect(queryByRole("dialog")).toBeNull();
  });
  it("measures them again when one of them says only later what it is", async () => {
    // No layout here: with a tablet's wider sign the unseen copy of the row is said to be wider than the bar.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.className === "st-devices-row" && !this.dataset.less && [...this.querySelectorAll("svg.device-sign")].some((sign) => Number(sign.getAttribute("width")) > 16) ? 900 : 0;
    });
    const other = device("d-other", "Gerät in der Küche");
    await show({ devices: [phone, other] });
    expect(document.querySelectorAll(".st-device")).toHaveLength(2);
    await show({ devices: [phone, { ...other, form: "tablet" }] });
    expect(document.querySelectorAll(".st-device")).toHaveLength(1);
  });
  it("offers a phone and a tablet to try things out while none is paired", async () => {
    await show({ devices: [], device: null, choice: { kind: "sample", form: "phone" } });
    expect([...document.querySelectorAll<HTMLElement>(".st-device")].map((chip) => chip.title)).toEqual(["Handy · Zum Ausprobieren", "Tablet · Zum Ausprobieren"]);
    expect(getByRole("button", "Gerät koppeln").textContent).toBe("Gerät koppeln");
    // Neither is connected or not: the row says so to bars.css, which draws the dots.
    expect(document.querySelector("nav[aria-label='Geräte']")!.hasAttribute("data-samples")).toBe(true);
  });
  it("has the two halves, undo and redo, and says whether everything is saved", async () => {
    await show({ canUndo: true });
    await click(getByRole("radio", "Einstellungen"));
    expect(calls.setHalf).toHaveBeenLastCalledWith("settings");
    await click(getByRole("button", "Rückgängig"));
    expect(calls.undo).toHaveBeenCalledTimes(1);
    expect((getByRole("button", "Wiederholen") as HTMLButtonElement).disabled).toBe(true);
    const saved = () => { const status = getByRole("status"); return `${status.dataset.state} ${status.title} ${status.querySelector(":scope > span:not([hidden])")!.textContent}`; };
    // Nothing was changed yet: nothing is being saved.
    expect(saved()).toBe("saved Gespeichert Gespeichert");
    for (const [text, state] of [["Speichert …", "saving"], ["Nicht gespeichert", "failed"], ["Gespeichert", "saved"]]) {
      await act(async () => fakeDeck.setSaving(text));
      expect(saved()).toBe(`${state} ${text} ${text}`);
    }
  });
  it("leads to the app's settings only as the main view", async () => {
    await show();
    expect(queryByRole("button", "EmberDeck-Einstellungen")).toBeNull();
    await show({ onSettings: calls.onSettings });
    await click(getByRole("button", "EmberDeck-Einstellungen"));
    expect(calls.onSettings).toHaveBeenCalledTimes(1);
  });
  /** With the usage "devices" this window stands in place of the dashboard and its menu bar (App.tsx): the sign of shell/Dock.test.tsx. */
  it("shows as the main view that the last seconds are kept, and leads to the switch", async () => {
    const opened: string[] = [], listen = (event: Event) => opened.push((event as CustomEvent<string>).detail);
    window.addEventListener(openSettingsEvent, listen);
    const replay = async (more: Partial<CaptureState["replay"]>) => { await act(async () => fakeDeck.actions.patchSnapshot({ capture: { shots: "ok", clips: "ok", screens: [], missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0,
      replay: { mode: "games", asked: true, state: "waiting", holds: 30, memory: 200, ...more } } as CaptureState })); await settle(); };
    const sign = () => queryByRole("button", "Die letzten Sekunden werden bereitgehalten. Zu den Einstellungen „Aufnahme“"), place = () => !!document.querySelector(".st-top-end > .st-clips");
    await show({ onSettings: calls.onSettings });
    expect([sign(), place()]).toEqual([null, false]);
    for (const [state, reason, kept] of [["waiting", undefined, false], ["running", undefined, true], ["held", undefined, true], ["failed", "noPicture", true], ["paused", "battery", false]] as const) {
      await replay({ state, reason });
      // Its place stays while clips are switched on, so nothing in the bar moves when it comes and goes.
      expect([state, !!sign(), place()]).toEqual([state, kept, true]);
    }
    await replay({ state: "running" });
    await click(sign()!);
    expect(opened).toEqual(["capture"]);
    await replay({ mode: "off", state: "off" });
    expect([sign(), place()]).toEqual([null, false]);
    // Over the dashboard the menu bar has it.
    await replay({ state: "running" });
    await show();
    expect([sign(), place()]).toEqual([null, false]);
    window.removeEventListener(openSettingsEvent, listen);
  });
});

describe("“Weitere Aktionen”", () => {
  it("changes the screen size of the preview among the sizes of this form", async () => {
    await show();
    await open("Weitere Aktionen");
    const sizes = getByRole("radiogroup", "Bildschirmgröße der Vorschau"), rows = [...sizes.querySelectorAll<HTMLElement>("button")];
    expect(rows.map((row) => row.textContent)).toEqual(["Wie das Gerät393 × 852", "iPhone390 × 844", "Großes iPhone430 × 932", "Android412 × 915", "Kleines Android360 × 800"]);
    expect([rows[0].getAttribute("aria-checked"), document.activeElement === rows[0]]).toEqual(["true", true]);
    await click(rows[3]);
    expect(calls.setSize).toHaveBeenLastCalledWith("android");
    // It stays open: one looks at one size after the other.
    expect(getByRole("dialog", "Weitere Aktionen")).toBeTruthy();
  });
  it("marks the typical screen while nothing is paired, and has nothing for a device that is not there", async () => {
    await show({ devices: [], device: null, choice: { kind: "sample", form: "phone" }, size: deviceSizes.iphone });
    await open("Weitere Aktionen");
    expect(getByRole("radio", /^iPhone/).getAttribute("aria-checked")).toBe("true");
    expect(queryByRole("radio", /^Wie das Gerät/)).toBeNull();
    expect(queryByRole("button", "Name am Gerät zeigen")).toBeNull();
  });
  it("shows the device's name on its own screen while it is connected, else says why not", async () => {
    fakeDeck.actions.run.mockResolvedValue(true);
    await show();
    await open("Weitere Aktionen");
    await click(getByRole("button", "Name am Gerät zeigen"));
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("remote.device.identify", { id: "d-phone" });
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("„Handy“ zeigt jetzt 5 Sekunden lang seinen Namen.");
    for (const [change, reason] of [[{ device: tablet }, "Nur wenn das Gerät verbunden ist."], [{ paused: true }, "Pausiert, solange Handy & Tablet aus ist."]] as const) {
      fakeDeck.actions.run.mockClear();
      await show(change);
      await open("Weitere Aktionen");
      const name = getByRole("button", "Name am Gerät zeigen");
      expect([name.getAttribute("aria-disabled"), document.getElementById(name.getAttribute("aria-describedby")!)!.textContent]).toEqual(["true", reason]);
      await click(name);
      expect(fakeDeck.actions.run).not.toHaveBeenCalled();
      await open("Weitere Aktionen");
    }
  });
  it("goes back to the start and to the PC's pages, only where there is a way back", async () => {
    await show();
    await open("Weitere Aktionen");
    expect(getByRole("button", "Änderungen verwerfen").getAttribute("aria-disabled")).toBe("true");
    await click(getByRole("button", "Änderungen verwerfen"));
    expect(calls.discard).not.toHaveBeenCalled();
    expect(queryByRole("button", "Wieder wie am PC")).toBeNull();
    // Without a dashboard on the PC there is nothing to be like.
    await show({ backToPc: calls.backToPc, withPc: false });
    expect(queryByRole("button", "Wieder wie am PC")).toBeNull();
    await show({ backToPc: calls.backToPc, canDiscard: true });
    await click(getByRole("button", "Änderungen verwerfen"));
    expect(calls.discard).toHaveBeenCalledTimes(1);
    await open("Weitere Aktionen");
    await click(getByRole("button", "Wieder wie am PC"));
    expect(calls.backToPc).toHaveBeenCalledTimes(1);
  });
});

it("says in its name what every control shows", async () => {
  await show({ studio: { selected: card() }, onSettings: calls.onSettings });
  expect(labelsMissingInName()).toEqual([]);
  expect(widgetOf(set, card())!.kind).toBe("clock");
});

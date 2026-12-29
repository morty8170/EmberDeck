// The capture card on the PC as a person uses it: a tap does what the key says, the picture comes to its place, words and check mark
// only when the file exists, nothing lies open after a lock. The host is a spy; screens and captures are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { setLanguage } from "../i18n";
import { bringBack, deleteLater, undoWindowMs } from "../pendingDeletes";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Widget } from "../types";
import { StillPreviewContext } from "../widgetContext";
import { CaptureCard } from "./CaptureCard";
import { SAID } from "./captureKeys";
import type { CaptureItem, CaptureState } from "./captureTypes";

const NOW = 1_800_000_000_000, hex = (n: number) => `${n}`.padStart(16, "0"), id = (n: number) => n.toString(16).padStart(32, "0");
const item = (n: number, more: Partial<CaptureItem> = {}): CaptureItem => ({ id: id(n), kind: "shot", at: NOW - n * 60_000, width: 1920, height: 1080, bytes: 3_420_000, bin: true, ...more });
const base = (more: Partial<CaptureState> = {}): CaptureState => ({ shots: "ok", clips: "unchecked", missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: NOW - 3_600_000, count: 0,
  screens: [{ monitor: "a", place: "left", number: 1, key: hex(1), main: true }, { monitor: "b", place: "right", number: 2, key: hex(2), main: false }],
  replay: { mode: "off", asked: false, state: "off", holds: 0, memory: 0 }, ...more });

const card = (captureKeys?: string[], widgetId = "w"): Widget => ({ id: widgetId, kind: "capture", x: 0, y: 0, w: 8, h: 6, config: captureKeys ? { captureKeys } : {} });
const two = ["screen:main", `screen:${hex(2)}`];
/** The card's room: happy-dom has no layout. */
function room(width: number, height: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.className === "cap-room" ? width : 400; });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.className === "cap-room" ? height : 60; });
}
const tell = async (more: Partial<CaptureState>) => { await act(async () => { fakeDeck.actions.patchSnapshot({ capture: base(more) }); }); await settle(); };
const start = (more: Partial<CaptureState> = {}, answers: Record<string, unknown> = {}) => {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, capture: base(more) } });
  fakeDeck.actions.run.mockImplementation(async (method) => answers[method]);
};
const asked = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method).map(([, args]) => args);
const names = () => allByRole("button").map(nameOf);
const pictures = () => [...document.querySelectorAll("img")].map((img) => img.getAttribute("src"));
const url = (n: number, more = "") => `https://captures.emberdeck.local/${id(n)}${more}`;

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"], now: NOW }); setLanguage("de"); room(494, 196); });
afterEach(() => { cleanup(); [1, 2, 3].forEach((n) => bringBack(id(n))); vi.useRealTimers(); vi.restoreAllMocks(); setLanguage("de"); });
const later = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); await settle(); };

describe("the keys", () => {
  it("take a screenshot of the screen they name, with one tap and nothing else", async () => {
    start();
    await render(<CaptureCard widget={card(two)} />);
    expect(names()).toEqual(["Links, Screenshot vom linken Bildschirm", "Rechts, Screenshot vom rechten Bildschirm"]);
    await click(getByRole("button", /linken/));
    await click(getByRole("button", /rechten/));
    expect(asked("capture.shot")).toEqual([{ key: "screen:main" }, { key: `screen:${hex(2)}` }]);
    expect(document.querySelector(".quiet-layer, [role=dialog]")).toBeNull();
  });

  it("are a screenshot and the last 30 seconds before anybody has chosen; what a newer version brought is left out", async () => {
    start({ screens: [{ ...base().screens[0], place: "only" }] });
    await render(<><CaptureCard widget={card()} /><CaptureCard widget={card(["screen:main", "later:1"], "two")} /></>);
    expect(names()).toEqual(["Screenshot aufnehmen, Ganzer Bildschirm", "Letzte 30 s, Letzte 30 Sekunden speichern, Aus · Einschalten", "Screenshot aufnehmen, Ganzer Bildschirm"]);
  });

  it("let choose an area at the PC, and end that with a second tap", async () => {
    start();
    await render(<CaptureCard widget={card(["screen:main", "area"])} />);
    const area = () => allByRole("button").find((b) => nameOf(b).includes("Bereich oder Fenster"))!;
    await click(area());
    await tell({ busy: { kind: "area", key: "area", at: NOW } });
    expect(nameOf(area())).toContain("Tippen bricht ab");
    expect(pictures()).toEqual([]);
    await click(area());
    expect([asked("capture.area"), asked("capture.cancel"), asked("capture.shot")]).toEqual([[undefined], [undefined], []]);
  });

  it("say what became of the capture, once more for a screen reader, and are quiet again after a moment", async () => {
    start();
    await render(<CaptureCard widget={card(two)} />);
    await tell({ busy: { kind: "shot", key: "screen:main", at: NOW } });
    expect(names()[0]).toBe("Links, Screenshot vom linken Bildschirm");
    await later(400);
    expect(names()[0]).toContain("Speichert …");
    await tell({ result: { key: "screen:main", at: NOW + 400, id: id(1), copied: true }, last: item(1, { at: NOW }), count: 1 });
    expect(names()[0]).toBe("Links, Screenshot vom linken Bildschirm, Gespeichert · Kopiert");
    expect(allByRole("status").map((e) => e.textContent)).toEqual(["Screenshot gespeichert und kopiert"]);
    expect(names()[1]).toBe("Rechts, Screenshot vom rechten Bildschirm");
    await later(SAID + 50);
    expect(names()[0]).toBe("Links, Screenshot vom linken Bildschirm");
  });

  it("do not repeat what was said before the card came", async () => {
    start({ result: { key: "screen:main", at: NOW - 100, id: id(1), copied: true }, last: item(1), count: 1 });
    await render(<CaptureCard widget={card(two)} />);
    expect(allByRole("status")[0].textContent).toBe("");
  });

  it("show the picture themselves where the card has no place for it, with a check mark only once it is saved", async () => {
    room(118, 84);
    start();
    await render(<CaptureCard widget={card(two)} />);
    await tell({ busy: { kind: "shot", key: "screen:main", at: NOW, id: id(1) } });
    const key = () => allByRole("button")[0];
    expect(pictures()).toEqual([url(1)]);
    expect(key().querySelector(".lucide-check")).toBeNull();
    await tell({ result: { key: "screen:main", at: NOW, id: id(1), copied: true }, last: item(1), count: 1 });
    expect(key().querySelector(".lucide-check")).not.toBeNull();
    expect(nameOf(key())).toContain("Gespeichert · Kopiert");
    await later(SAID + 50);
    expect(pictures()).toEqual([]);
  });

  it("never let a check mark alone stand for a picture with a flaw", async () => {
    room(118, 84);
    start();
    await render(<CaptureCard widget={card(two)} />);
    const symbols = () => [...allByRole("button")[0].querySelectorAll(".cap-strip svg")].map((svg) => /lucide-(check|triangle-alert)/.exec(svg.getAttribute("class")!)![1]);
    await tell({ result: { key: "screen:main", at: NOW, id: id(1), copied: false }, last: item(1), count: 1 });
    expect(symbols()).toEqual(["triangle-alert"]);
    await tell({ result: { key: "screen:main", at: NOW, id: id(1), copied: true }, last: item(1, { black: true }), count: 1 });
    expect(symbols()).toEqual(["triangle-alert"]);
    await tell({ result: { key: "screen:main", at: NOW, id: id(1), copied: true }, last: item(1), count: 1 });
    expect(symbols()).toEqual(["check"]);
    cleanup();
    // Where the picture has a place of its own the key has only its line, whose shortest word is "Fertig".
    room(494, 196);
    await render(<CaptureCard widget={card(two)} />);
    const warns = () => allByRole("button")[0].querySelector(".lucide-triangle-alert") !== null;
    expect(warns()).toBe(false);
    await tell({ result: { key: "screen:main", at: NOW, id: id(1), copied: false }, last: item(1), count: 1 });
    expect(warns()).toBe(true);
  });

  it("answer for a shortcut's capture only where no key on the page is the right one", async () => {
    start();
    await render(<><CaptureCard widget={card(["screen:main"], "one")} /><CaptureCard widget={card([`screen:${hex(2)}`], "two")} /></>);
    const lit = () => allByRole("button").map((b) => /Gespeichert/.test(nameOf(b)));
    await tell({ result: { key: `screen:${hex(2)}`, at: NOW, id: id(1) } });
    expect(lit()).toEqual([false, true]);
    await tell({ result: { key: "shot", at: NOW, id: id(1) } });
    expect(lit()).toEqual([true, false]);
  });

  it("explain in a quiet layer why nothing works here", async () => {
    start({ shots: "remoteSession" });
    await render(<CaptureCard widget={card(two)} />);
    await click(getByRole("button", /linken/));
    expect(asked("capture.shot")).toEqual([]);
    expect(getByRole("region", "Nicht über Remotedesktop.").textContent).toContain("Direkt am PC geht es wieder.");
  });

  it("stand all in a layer behind +N on a small card, and a tap there takes the picture", async () => {
    room(118, 84);
    const many = Array.from({ length: 5 }, (_, i) => ({ monitor: `m${i}`, place: "number" as const, number: i + 1, key: hex(i + 1), main: !i }));
    start({ screens: many });
    await render(<CaptureCard widget={card(many.map(({ key }, i) => (i ? `screen:${key}` : "screen:main")))} />);
    await click(getByRole("button", /Alle zeigen/));
    const layer = getByRole("region", "Aufnahme");
    expect(allByRole("button", layer).map(nameOf).slice(1)).toEqual([1, 2, 3, 4, 5].map((n) => `Screenshot von Bildschirm ${n}`));
    await click(getByRole("button", "Screenshot von Bildschirm 4", layer));
    expect(asked("capture.shot")).toEqual([{ key: `screen:${hex(4)}` }]);
    expect(queryByRole("region", "Aufnahme")).toBeNull();
  });

  describe("that stand behind another tile", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ monitor: `m${i}`, place: "number" as const, number: i + 1, key: hex(i + 1), main: !i })), fifth = `screen:${hex(5)}`;
    const more = () => allByRole("button").at(-1)!;
    const show = async (width: number, height: number) => { room(width, height); start({ screens: many }); await render(<CaptureCard widget={card(many.map(({ key }, i) => (i ? `screen:${key}` : "screen:main")))} />); };

    it("let the tile that hides them answer: the picture, its words, what went wrong", async () => {
      await show(118, 118);
      expect(nameOf(more())).toMatch(/^Alle zeigen: 5 Tasten/);
      await tell({ screens: many, busy: { kind: "shot", key: fifth, at: NOW, id: id(1) } });
      expect(pictures()).toEqual([url(1)]);
      expect(more().querySelector("img")).not.toBeNull();
      await tell({ screens: many, result: { key: fifth, at: NOW, id: id(1), copied: true }, last: item(1), count: 1 });
      expect(nameOf(more())).toContain("Bildschirm 5, Gespeichert · Kopiert");
      expect(more().querySelector(".cap-strip .lucide-check")).not.toBeNull();
      await later(SAID + 50);
      expect(more().querySelector("img")).toBeNull();
      await tell({ screens: many, result: { key: fifth, at: NOW + 5000, error: "failed" } });
      expect([more().dataset.tone, more().querySelector(".lucide-triangle-alert") !== null]).toEqual(["wrong", true]);
      expect(nameOf(more())).toContain("Bildschirm 5, Hat nicht geklappt");
      // What only is so (a screen that is not there) is no answer.
      await tell({ screens: many.slice(0, 4), missing: [hex(5)] });
      expect([more().dataset.tone, nameOf(more())]).toEqual([undefined, "Alle zeigen: 5 Tasten, 2 weitere"]);
    });

    it("also where the whole card is a door to them", async () => {
      await show(86, 61);
      expect(allByRole("button").map(nameOf)).toEqual(["Aufnahme · Alle zeigen"]);
      await click(more());
      await click(getByRole("button", "Screenshot von Bildschirm 1", getByRole("region", "Aufnahme")));
      await tell({ screens: many, result: { key: "screen:main", at: NOW, error: "failed" } });
      expect([more().dataset.tone, nameOf(more())]).toEqual(["wrong", "Aufnahme · Alle zeigen, Bildschirm 1, Hat nicht geklappt"]);
    });
  });

  it("do nothing in a still picture of the card (the widget library)", async () => {
    start({ last: item(1), count: 3 });
    await render(<StillPreviewContext value={true}><CaptureCard widget={card(two)} /></StillPreviewContext>);
    for (const button of allByRole("button")) await click(button);
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
    expect(queryByRole("region")).toBeNull();
  });
});

describe("a clip key", () => {
  const replay = (more: Partial<CaptureState["replay"]> = {}) => ({ clips: "ok" as const, replay: { mode: "always" as const, asked: true, state: "running" as const, since: NOW - 45_000, holds: 30, memory: 200, place: "left" as const, number: 1, ...more } });
  const key = () => allByRole("button").find((b) => nameOf(b).includes("Letzte 30 Sekunden"))!;

  it("asks once at the first tap; nothing is kept before a yes, and no is no answer for ever", async () => {
    start({ replay: { ...replay().replay, mode: "off", asked: false, state: "off", since: undefined, memory: 200 } });
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    await click(key());
    const layer = getByRole("region", "Die letzten Sekunden bereithalten?");
    // What is on it, how long "in games" is, what is heard, where it is, and how it ends: before the yes.
    expect([...layer.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["Dann speichert ein Tipp, was gerade passiert ist.",
      "Im Clip ist der ganze Bildschirm, auch private Fenster und Nachrichten. „Nur in Spielen“ gilt, solange das Spiel läuft, auch wenn es minimiert ist.",
      "Mit Ton vom PC, auch mit Stimmen aus Gesprächen: Sag den anderen Bescheid. Dein Mikrofon wird nicht aufgenommen.",
      "Bis du tippst, bleibt alles im Arbeitsspeicher, etwa 200 MB. EmberDeck lädt nichts hoch.",
      "Ein Zeichen in der Leiste unten zeigt, wann Sekunden bereitliegen. Tipp darauf, um es auszuschalten."]);
    expect(allByRole("button", layer).map(nameOf)).toEqual(["Schließen", "Nicht jetzt", "Immer", "Nur in Spielen"]);
    expect(getByRole("button", "Nur in Spielen", layer).className).toBe("main");
    await click(getByRole("button", "Nicht jetzt", layer));
    expect([queryByRole("region"), asked("capture.replay"), asked("capture.clip")]).toEqual([null, [], []]);
    await click(key());
    await click(getByRole("button", "Nur in Spielen"));
    expect([queryByRole("region"), asked("capture.replay")]).toEqual([null, [{ mode: "games" }]]);
  });

  it("fills in front of one's eyes, then saves with one tap, and shows that it is on", async () => {
    start(replay({ since: NOW - 27_500 }));
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    const level = () => key().style.getPropertyValue("--level");
    expect([key().classList.contains("on"), level(), nameOf(key())]).toEqual([false, "80%", "Letzte 30 s, Letzte 30 Sekunden speichern, Erst 27 s"]); // five steps where little is to move
    await later(600);
    expect(nameOf(key())).toContain("Erst 28 s");
    await later(2100);
    expect([key().classList.contains("on"), level(), nameOf(key())]).toEqual([true, "", "Letzte 30 s, Letzte 30 Sekunden speichern, Hebt 30 s auf · Links"]);
    const timers = vi.getTimerCount();
    await later(5000);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(timers); // full: nothing ticks any more
    await click(key());
    expect([asked("capture.clip"), asked("capture.shot")]).toEqual([[{ seconds: 30 }], []]);
    // The picture of the moment, then the length; the key of the screen says nothing about it.
    await tell({ ...replay(), busy: { kind: "clip", key: "clip:30", at: NOW, id: id(1) } });
    expect(pictures()).toEqual([url(1)]);
    await tell({ ...replay(), result: { key: "clip:30", at: Date.now(), id: id(1), seconds: 30 }, last: item(1, { kind: "clip", seconds: 30, at: NOW }), count: 1 });
    expect([nameOf(key()), names()[0], allByRole("status").at(-1)!.textContent]).toEqual(["Letzte 30 s, Letzte 30 Sekunden speichern, 30 s gespeichert", "Screenshot vom linken Bildschirm, Links", "Clip gespeichert, 30 Sekunden"]);
    expect(names().at(-1)).toBe("Letzte Aufnahme ansehen: Clip · 30 s, 09:00 · 3,4 MB".replace("09:00", new Date(NOW).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })));
  });

  it("rises in steps of a second where the person wants things to move", async () => {
    start(replay({ since: NOW - 27_500 }));
    fakeDeck.actions.update((p) => { p.settings.reducedMotion = false; });
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    expect(key().style.getPropertyValue("--level")).toBe("90%");
  });

  it("says why nothing is kept, and the one thing that helps", async () => {
    start(replay({ mode: "games", state: "waiting", since: undefined }));
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    expect(nameOf(key())).toContain("Wartet auf ein Spiel");
    await click(key());
    await click(getByRole("button", "Immer bereithalten", getByRole("region", "Gerade läuft kein Spiel.")));
    expect(asked("capture.replay")).toEqual([{ mode: "always" }]);
    await tell(replay({ state: "off", reason: "crashed", since: undefined }));
    await click(key());
    await click(getByRole("button", "Nochmal versuchen", getByRole("region", "Clips sind aus.")));
    expect(asked("capture.replay")).toEqual([{ mode: "always" }, { mode: "last" }]);
    await tell({ ...replay(), clips: "windows11" });
    await click(key());
    expect(allByRole("button", getByRole("region", "Clips brauchen Windows 11.")).map(nameOf)).toEqual(["Schließen", "Schließen"]);
    expect(asked("capture.clip")).toEqual([]);
  });

  it("switches on again with one tap what the person had before", async () => {
    start(replay({ mode: "off", state: "off", since: undefined }));
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    await click(key());
    expect([asked("capture.replay"), queryByRole("region")]).toEqual([[{ mode: "last" }], null]);
  });

  it("answers for a clip of another length that has no key on the page, and leaves screenshots to the screen's key", async () => {
    start(replay());
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    await tell({ ...replay(), result: { key: "clip:300", at: NOW, id: id(1), seconds: 300 } });
    expect(names().slice(0, 2).map((name) => /gespeichert/.test(name))).toEqual([false, true]);
    await tell({ ...replay(), result: { key: "shot", at: NOW, id: id(1) } });
    expect(names().slice(0, 2).map((name) => /[Gg]espeichert/.test(name))).toEqual([true, false]);
  });

  it("can be switched off in the view of the last captures, without leaving a game", async () => {
    start({ ...replay(), last: item(1, { kind: "clip", seconds: 30 }), count: 1, game: true }, { "capture.list": { items: [item(1, { kind: "clip", seconds: 30 })] } });
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    await click(getByRole("button", /Letzte Aufnahme ansehen/));
    const layer = getByRole("region", "Clip · 30 s"), keep = () => getByRole("switch", "Letzte Sekunden bereithalten", layer);
    expect(allByRole("button", layer).map(nameOf)).toContain("Abspielen, verlässt das Spiel");
    expect(layer.textContent).toContain("Abspielen und Ordner verlassen das Spiel");
    expect(keep().getAttribute("aria-checked")).toBe("true");
    await click(keep());
    await tell({ ...replay({ mode: "off", state: "off", since: undefined }), last: item(1, { kind: "clip", seconds: 30 }), count: 1 });
    await click(keep());
    expect(asked("capture.replay")).toEqual([{ mode: "off" }, { mode: "last" }]);
    // Never asked: the question comes first.
    await tell({ ...replay({ mode: "off", state: "off", asked: false, since: undefined }), last: item(1, { kind: "clip", seconds: 30 }), count: 1 });
    await click(keep());
    expect(getByRole("region", "Die letzten Sekunden bereithalten?")).toBeTruthy();
    expect(asked("capture.replay")).toHaveLength(2);
  });

  it("reaches the switch before there is any capture: the empty place leads to it, but only where clips can be kept", async () => {
    start(replay(), { "capture.list": { items: [] } });
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    await click(getByRole("button", "Noch nichts aufgenommen, Letzte Sekunden bereithalten: ein- oder ausschalten"));
    const layer = getByRole("region", "Letzte Aufnahmen");
    await click(getByRole("switch", "Letzte Sekunden bereithalten", layer));
    expect(asked("capture.replay")).toEqual([{ mode: "off" }]);
    cleanup();
    room(748, 300); // a page of its own
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    await click(getByRole("button", "Noch nichts aufgenommen, Letzte Sekunden bereithalten: ein- oder ausschalten"));
    expect(queryByRole("switch")).not.toBeNull();
  });

  it("reaches the switch from a card without a place for pictures: a clip key that is held opens it", async () => {
    room(230, 70);
    start(replay(), { "capture.list": { items: [] } });
    const hold = async (button: HTMLElement) => {
      await act(async () => { button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerId: 1, button: 0, pointerType: "touch" })); });
      await later(700);
      await act(async () => { button.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, isPrimary: true, pointerId: 1, pointerType: "touch" })); button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    };
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    expect(document.querySelector(".cap-last, .cap-page")).toBeNull();
    expect(key().getAttribute("aria-description")).toBe("Gedrückt halten: ein- oder ausschalten");
    await hold(key());
    await click(getByRole("switch", "Letzte Sekunden bereithalten", getByRole("region", "Letzte Aufnahmen")));
    expect([asked("capture.replay"), asked("capture.clip")]).toEqual([[{ mode: "off" }], []]); // holding saves nothing
    await click(getByRole("button", "Schließen", getByRole("region", "Letzte Aufnahmen")));
    await click(key());
    expect(asked("capture.clip")).toEqual([{ seconds: 30 }]);
    // What the person has given the card for a long press stays theirs, and a key for a screen has none.
    cleanup();
    await render(<CaptureCard widget={{ ...card(["screen:main", "clip:30"]), config: { captureKeys: ["screen:main", "clip:30"], longPress: { kind: "url", url: "https://example.com" } } } as unknown as Widget} />);
    await hold(key());
    expect([queryByRole("region"), key().hasAttribute("aria-description")]).toEqual([null, false]);
  });

  it("is no part of the view where nothing can ask for clips", async () => {
    start({ last: item(1), count: 1 }, { "capture.list": { items: [item(1)] } });
    await render(<CaptureCard widget={card(two)} />);
    await click(getByRole("button", /Letzte Aufnahme ansehen/));
    expect(queryByRole("switch")).toBeNull();
  });

  it("keeps the seconds of a clip that could not be saved, and says it is a clip", async () => {
    start({ ...replay(), waiting: { kind: "clip", key: "clip:30", until: NOW + 9 * 60_000 - 5000, error: "gone" } });
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    await click(key());
    const layer = getByRole("region", "Noch nicht gespeichert");
    expect(layer.textContent).toContain("Dein Clip bleibt noch 9 Minuten da.");
    // The next moment is not lost to the trouble with the one before.
    expect(asked("capture.clip")).toEqual([{ seconds: 30 }]);
    await tell({ ...replay(), waiting: { kind: "clip", key: "clip:30", until: NOW + 10 * 60_000, error: "gone", more: 1 } });
    expect(layer.textContent).toContain("2 Aufnahmen bleiben noch 10 Minuten da.");
    await click(getByRole("button", "Anderer Ordner", layer));
    expect(asked("capture.folder")).toEqual([{ kind: "clip" }]);
  });

  it("does not push the oldest one out just because somebody looks why nothing is saved", async () => {
    start({ ...replay(), waiting: { kind: "clip", key: "clip:30", until: NOW + 60_000, error: "gone", more: 2 } });
    await render(<CaptureCard widget={card(["screen:main", "clip:30"])} />);
    await click(key());
    expect([asked("capture.clip"), getByRole("region", "Noch nicht gespeichert").textContent!.includes("3 Aufnahmen bleiben noch eine Minute da.")]).toEqual([[], true]);
  });
});

describe("the place of the last picture", () => {
  it("waits with a word, shows a picture as soon as there is one, and never moves the keys", async () => {
    start();
    await render(<CaptureCard widget={card(two)} />);
    const where = () => document.querySelector<HTMLElement>(".cap-keys")!.style.cssText, before = where();
    expect(getByRole("img", "Noch nichts aufgenommen")).toBeTruthy();
    await tell({ busy: { kind: "shot", key: "screen:main", at: NOW, id: id(1) } });
    expect(pictures()).toEqual([url(1)]);
    await tell({ last: item(1), count: 1 });
    expect(getByRole("button", "Letzte Aufnahme ansehen: Screenshot, 08:59 · 3,4 MB".replace("08:59", new Date(NOW - 60_000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })))).toBeTruthy();
    expect(where()).toBe(before);
  });

  it("shows the one before it when the newest is deleted, but never one from before a lock", async () => {
    const list = [item(1), item(2), item(90)];
    start({ last: item(1), count: 3 }, { "capture.list": { items: list }, "capture.delete": true });
    await render(<CaptureCard widget={card(two)} />);
    const undo: (() => void)[] = [];
    for (const [n, then] of [[1, [[url(2)], expect.stringContaining("Letzte Aufnahme ansehen")]], [2, [[], "Letzte Aufnahmen"]]] as const) {
      await act(async () => { undo.push(deleteLater(id(n), () => undefined)); });
      await settle();
      expect([pictures(), names().at(-1)]).toEqual(then);
    }
    await act(async () => { undo.forEach((back) => back()); });
    await settle();
    expect(pictures()).toEqual([url(1)]);
  });

  it("only leads to earlier ones after a lock, beside it too", async () => {
    room(1507, 144);
    start({ last: item(1), count: 3 }, { "capture.list": { items: [item(1), item(2), item(3)] } });
    await render(<CaptureCard widget={card(two)} />);
    expect(pictures()).toEqual([url(1), url(2), url(3)]);
    await tell({ since: NOW, last: null, count: 3 });
    expect(pictures()).toEqual([]);
    expect(names()).toContain("Letzte Aufnahmen");
  });

  it("is a page with actions on a large card; they rest until there is something to do them with", async () => {
    room(1507, 612);
    start({}, { "capture.list": { items: [item(1), item(2)] }, "capture.copy": true, "capture.open": true });
    await render(<CaptureCard widget={card(two)} />);
    const actions = () => ["Kopieren", "Öffnen", "Im Ordner zeigen", "Löschen"].map((name) => getByRole("button", name) as HTMLButtonElement);
    expect(actions().map((b) => b.disabled)).toEqual([true, true, true, true]);
    await tell({ last: item(1), count: 2 });
    expect(actions().map((b) => b.disabled)).toEqual([false, false, false, false]);
    expect(pictures()).toEqual([url(1, "/large"), url(1), url(2)]);
    // An earlier one from the strip: the actions belong to it now.
    await click(allByRole("button").filter((b) => nameOf(b).startsWith("Aufnahme zeigen"))[1]);
    expect(pictures()[0]).toBe(url(2, "/large"));
    await click(getByRole("button", "Kopieren"));
    await click(getByRole("button", "Öffnen"));
    await click(getByRole("button", "Im Ordner zeigen"));
    expect(asked("capture.copy")).toEqual([{ id: id(2) }]);
    expect(asked("capture.open")).toEqual([{ id: id(2), how: "open" }, { id: id(2), how: "folder" }]);
    // A new capture is shown at once.
    await tell({ last: item(0, { at: NOW }), count: 3 });
    expect(pictures()[0]).toBe(url(0, "/large"));
  });

  it("a page shows no earlier ones from before a lock either", async () => {
    room(1507, 612);
    start({ last: item(1), count: 3, since: NOW - 3 * 60_000 + 1 }, { "capture.list": { items: [item(1), item(2), item(3)] } });
    await render(<CaptureCard widget={card(two)} />);
    await settle();
    expect(pictures()).toEqual([url(1, "/large"), url(1), url(2)]);
    await tell({ since: NOW, count: 3 });
    expect(pictures()).toEqual([]);
  });

  it("keeps the look of its actions while a picture is on its way, unless it takes long", async () => {
    room(1507, 612);
    start({ last: item(1), count: 1 }, { "capture.list": { items: [item(1)] } });
    await render(<CaptureCard widget={card(two)} />);
    const actions = () => document.querySelector<HTMLElement>(".cap-actions")!, copy = () => getByRole("button", "Kopieren") as HTMLButtonElement;
    await tell({ last: item(1), count: 1, busy: { kind: "shot", key: "screen:main", at: NOW, id: id(0) } });
    // They belong to no picture right now and do nothing, but nothing blinks.
    expect([copy().disabled, actions().dataset.soon]).toEqual([true, ""]);
    await later(400);
    expect([copy().disabled, actions().dataset.soon]).toEqual([true, undefined]);
  });

  it("rests when its drive is gone, and says so", async () => {
    room(748, 300);
    start({ last: item(1, { away: true }), count: 1 });
    await render(<CaptureCard widget={card(two)} />);
    expect(document.querySelector(".cap-info")!.textContent).toBe("ScreenshotOrdner nicht erreichbar");
    expect((getByRole("button", "Löschen") as HTMLButtonElement).disabled).toBe(true);
    expect(pictures()).toEqual([url(1, "/large")]);
  });

  it("says which buttons leave a game", async () => {
    room(748, 300);
    start({ last: item(1), count: 1, game: true });
    await render(<CaptureCard widget={card(two)} />);
    expect(names().slice(3)).toEqual(["Kopieren", "Öffnen, verlässt das Spiel", "Im Ordner zeigen, verlässt das Spiel", "Löschen"]);
    // Once for both, beside the picture's words: under two of four names there was no room for it on small screens, and those stood higher.
    expect(document.querySelector(".cap-info")!.textContent).toContain("Öffnen und Ordner verlassen das Spiel");
    const acts = () => [...document.querySelectorAll(".cap-act")].map((b) => b.innerHTML.replace(/<svg.*?<\/svg>/g, "")), style = () => document.querySelector(".cap-actions")!.getAttribute("style"), during = [acts(), style()];
    await tell({ last: item(1), count: 1 });
    expect([acts(), style()]).toEqual(during); // a game that comes to the front moves nothing
    expect(document.querySelector(".cap-info")!.textContent).not.toContain("Spiel");
  });
});

describe("the view of the last captures", () => {
  const list = [item(1), item(2, { black: true }), item(3, { bin: false })];
  const open = async (answers: Record<string, unknown> = {}) => {
    start({ last: item(1), count: 3 }, { "capture.list": { items: list }, "capture.delete": true, "capture.copy": true, ...answers });
    await render(<CaptureCard widget={card(two)} />);
    await click(getByRole("button", /Letzte Aufnahme ansehen/));
  };
  const layer = () => getByRole("region", "Screenshot");
  const press = (key: string) => act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
  const shown = () => layer().querySelector("img")!.getAttribute("src");

  it("begins with the one that was tapped and goes through them with arrows and keys", async () => {
    await open();
    expect(shown()).toBe(url(1, "/large"));
    expect(layer().textContent).toContain("1 von 3");
    expect(layer().textContent).toContain("Heute");
    expect((getByRole("button", "Neuere Aufnahme") as HTMLButtonElement).disabled).toBe(true);
    await click(getByRole("button", "Ältere Aufnahme"));
    expect(shown()).toBe(url(2, "/large"));
    expect(layer().textContent).toContain("Das Bild ist schwarz. Geschützte Inhalte lassen sich nicht aufnehmen.");
    await press("ArrowRight");
    expect(shown()).toBe(url(3, "/large"));
    await press("ArrowRight");
    await press("ArrowLeft");
    expect(shown()).toBe(url(2, "/large"));
  });

  it("copies, and says for two seconds whether that worked", async () => {
    await open({ "capture.copy": false });
    const copy = () => layer().querySelector<HTMLButtonElement>(".cap-act")!;
    await click(copy());
    expect(copy().textContent).toBe("Nicht kopiert");
    await later(2000);
    expect(copy().textContent).toBe("Kopieren");
  });

  it("deletes at once and for real only when nobody took it back", async () => {
    await open();
    await click(getByRole("button", "Löschen", layer()));
    expect(shown()).toBe(url(2, "/large"));
    const [text, action] = fakeDeck.actions.toast.mock.calls[0];
    expect([text, action?.label]).toEqual(["Aufnahme gelöscht.", "Rückgängig"]);
    await act(async () => action!.run());
    expect([shown(), layer().textContent!.includes("1 von 3")]).toEqual([url(1, "/large"), true]);
    await later(undoWindowMs + 10);
    expect(asked("capture.delete")).toEqual([]);
    await press("Delete");
    await later(undoWindowMs + 10);
    expect(asked("capture.delete")).toEqual([{ id: id(1) }]);
  });

  it("brings one back that Windows could not put into the recycle bin", async () => {
    await open({ "capture.delete": false });
    await click(getByRole("button", "Löschen", layer()));
    await later(undoWindowMs + 10);
    expect(fakeDeck.actions.toast.mock.calls.map(([text]) => text)).toEqual(["Aufnahme gelöscht.", "Für diese Aufnahme gibt es keinen Papierkorb. Sie ist noch da."]);
    expect(layer().textContent).toContain("von 3");
  });

  it("asks before it deletes for good where there is no recycle bin", async () => {
    await open();
    await press("ArrowRight"); await press("ArrowRight");
    await click(getByRole("button", "Löschen", layer()));
    expect(layer().textContent).toContain("Hier gibt es keinen Papierkorb. Endgültig löschen?");
    // The answer that harms nothing is the lit one.
    expect(allByRole("button", layer()).slice(-2).map((b) => [nameOf(b), b.className])).toEqual([["Löschen", ""], ["Behalten", "main"]]);
    await click(getByRole("button", "Behalten", layer()));
    expect(asked("capture.delete")).toEqual([]);
    await click(getByRole("button", "Löschen", layer()));
    await click(getByRole("button", "Löschen", layer()));
    expect(asked("capture.delete")).toEqual([{ id: id(3), permanent: true }]);
  });

  it("has nothing between the question and its answers", async () => {
    const keeps = { clips: "ok" as const, replay: { mode: "always" as const, asked: true, state: "running" as const, since: NOW, holds: 30, memory: 200 } };
    start({ ...keeps, last: item(3, { bin: false }), count: 1 }, { "capture.list": { items: [item(3, { bin: false })] } });
    await render(<CaptureCard widget={card(two)} />);
    await click(getByRole("button", /Letzte Aufnahme ansehen/));
    expect(queryByRole("switch", undefined, layer())).not.toBeNull();
    await click(getByRole("button", "Löschen", layer()));
    expect([queryByRole("switch", undefined, layer()), layer().querySelector(".quiet-body")!.lastElementChild!.textContent]).toEqual([null, "Hier gibt es keinen Papierkorb. Endgültig löschen?"]);
    await click(getByRole("button", "Behalten", layer()));
    expect(queryByRole("switch", undefined, layer())).not.toBeNull();
  });

  it("closes when Windows is locked, and says calmly that there is nothing", async () => {
    await open();
    await tell({ since: NOW, last: null, count: 3 });
    expect(queryByRole("region")).toBeNull();
    fakeDeck.actions.run.mockImplementation(async () => ({ items: [] }));
    await click(getByRole("button", "Letzte Aufnahmen"));
    expect(getByRole("region", "Letzte Aufnahmen").textContent).toContain("Noch nichts aufgenommen");
  });
});

describe("a picture that is not saved yet", () => {
  const waiting = { kind: "shot" as const, key: "screen:main", until: NOW + 9 * 60_000 - 5000, error: "refused" as const };

  it("says why and how long it is still there, and can be saved again or somewhere else", async () => {
    start({ waiting, result: { key: "screen:main", at: NOW, error: "refused" } }, { "capture.retry": false });
    await render(<CaptureCard widget={card(two)} />);
    expect(names()[0]).toContain("Nicht gespeichert");
    await click(getByRole("button", /Nicht gespeichert/));
    const layer = getByRole("region", "Noch nicht gespeichert");
    expect(layer.textContent).toContain("Windows lässt EmberDeck in diesen Ordner nicht speichern.");
    expect(layer.textContent).toContain("Dein Bild bleibt noch 9 Minuten da.");
    await click(getByRole("button", "Nochmal", layer));
    expect(layer.textContent).toContain("Es hat wieder nicht geklappt.");
    await click(getByRole("button", "Anderer Ordner", layer));
    expect([asked("capture.retry").length, asked("capture.folder")]).toEqual([1, [{ kind: "shot" }]]);
    expect(asked("capture.shot")).toEqual([{ key: "screen:main" }]); // the tap that opened it
    await tell({ result: { key: "screen:main", at: NOW, id: id(1), copied: true }, last: item(1), count: 1 });
    expect(queryByRole("region")).toBeNull();
  });

  it("can be thrown away, with a second tap", async () => {
    start({ waiting });
    await render(<CaptureCard widget={card(two)} />);
    await click(getByRole("button", /Nicht gespeichert/));
    await click(getByRole("button", "Verwerfen"));
    expect(asked("capture.discard")).toEqual([]);
    await later(3600); // thought better of it
    await click(getByRole("button", "Verwerfen"));
    await click(getByRole("button", "Wirklich?"));
    expect(asked("capture.discard")).toEqual([undefined]);
  });

  it("leaves an area to the PC: nothing lies over the choosing", async () => {
    start({ waiting: { ...waiting, key: "area" } });
    await render(<CaptureCard widget={card(["screen:main", "area"])} />);
    await click(getByRole("button", /Nicht gespeichert/));
    expect([asked("capture.area"), !!queryByRole("region", "Noch nicht gespeichert")]).toEqual([[], true]);
  });

  it("says that another folder leaves the game, and nothing else does", async () => {
    start({ waiting, game: true });
    await render(<CaptureCard widget={card(two)} />);
    await click(getByRole("button", /Nicht gespeichert/));
    expect(allByRole("button", getByRole("region", "Noch nicht gespeichert")).map((b) => b.textContent)).toEqual(["", "Verwerfen", "Nochmal", "Anderer Ordnerverlässt das Spiel"]);
  });
});

it("says calmly that it does not know the screens yet", async () => {
  fakeDeck.reset();
  await render(<CaptureCard widget={card(two)} />);
  expect(document.querySelector(".empty-state strong")!.textContent).toBe("Wird gelesen …");
});

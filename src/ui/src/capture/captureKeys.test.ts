// What a key of the capture card is called, which screen it stands for and what it says in every state (capture-design 5.2, 6.1,
// 6.3): the whole table, first match wins. Invented screens.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { cardCaptureKeys } from "./captureGrammar";
import { captureFace, cardKeys, keyName, nextChange, SAID, SLOW } from "./captureKeys";
import { said, spokenKey } from "./captureSpoken";
import type { CapturePlace, CaptureScreen, CaptureState } from "./captureTypes";
import { captureState } from "./captureTypes";

const hex = (n: number) => n.toString(16).padStart(16, "0");
const id = (n: number) => n.toString(16).padStart(32, "0");
const NOW = 1_800_000_000_000;

/** Screens as the PC lists them; the first one (that is not EmberDeck's own) is the main screen. */
function screens(...places: CapturePlace[]): CaptureScreen[] {
  const main = places.findIndex((place) => place !== "deck");
  return places.map((place, i) => ({ monitor: `demo-${i}`, place, number: i + 1, key: hex(i + 1), main: i === Math.max(0, main) }));
}
function state(more: Partial<CaptureState> = {}): CaptureState {
  return { shots: "ok", clips: "unchecked", screens: screens("only"), missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0,
    replay: { mode: "off", asked: false, state: "off", holds: 0, microphone: false, memory: 0 }, ...more };
}
const keysOf = (keys: string[] | undefined, now: CaptureState) => cardKeys(keys, now);
const names = (keys: string[] | undefined, now: CaptureState) => { const all = keysOf(keys, now); return all.map((key) => { const name = keyName(key, all, now.screens); return [name.names[0], name.line[0], name.symbol]; }); };

afterEach(() => setLanguage("de"));

describe("the keys that stand on a card", () => {
  it("are whole screens for now; the area and the last seconds wait in the profile", () => {
    expect(cardCaptureKeys(undefined)).toEqual(["screen:main"]);
    expect(cardCaptureKeys(["clip:60", "area"])).toEqual(["screen:main"]);
    expect(cardCaptureKeys(["area", `screen:${hex(2)}`, "clip:30", "later:1"])).toEqual([`screen:${hex(2)}`]);
  });

  it("stand in the order of the desk, EmberDeck's own last, whatever was chosen first", () => {
    const now = state({ screens: screens("left", "middle", "right", "deck") });
    expect(keysOf([`screen:${hex(4)}`, `screen:${hex(3)}`, "screen:main", `screen:${hex(2)}`], now).map((k) => k.key)).toEqual(["screen:main", `screen:${hex(2)}`, `screen:${hex(3)}`, `screen:${hex(4)}`]);
  });

  it("show a screen once, also when two of them mean the same one now", () => {
    expect(keysOf(["screen:main", `screen:${hex(1)}`], state()).map((k) => k.key)).toEqual(["screen:main"]);
    expect(keysOf([`screen:${hex(1)}`, "screen:main"], state()).map((k) => k.key)).toEqual([`screen:${hex(1)}`]);
  });

  it("keep one whose screen is missing, behind the others, and say whether this PC knows it", () => {
    const now = state({ screens: screens("left", "right"), missing: [hex(9)] });
    expect(keysOf([`screen:${hex(9)}`, `screen:${hex(8)}`, `screen:${hex(2)}`], now).map((k) => [k.key, k.lost])).toEqual([[`screen:${hex(2)}`, undefined], [`screen:${hex(9)}`, "missing"], [`screen:${hex(8)}`, "unknown"]]);
    // No screen at all (Windows says none for a moment).
    expect(keysOf(undefined, state({ screens: [] })).map((k) => k.lost)).toEqual(["missing"]);
  });
});

describe("the name of a key", () => {
  it("is what it does while there is one of them, with its place where there are several screens", () => {
    expect(names(undefined, state())).toEqual([["Screenshot", "Ganzer Bildschirm", "camera"]]);
    expect(names(undefined, state({ screens: screens("only", "deck") }))).toEqual([["Screenshot", "Ganzer Bildschirm", "camera"]]);
    expect(names([`screen:${hex(2)}`], state({ screens: screens("left", "right", "deck") }))).toEqual([["Screenshot", "Rechts", "screens"]]);
    expect(names(undefined, state({ screens: screens("number", "number", "number", "number") }))).toEqual([["Screenshot", "Bildschirm 1", "monitor"]]);
  });

  it("is the place as soon as there are several", () => {
    const now = state({ screens: screens("left", "right", "deck") });
    expect(names(["screen:main", `screen:${hex(2)}`, `screen:${hex(3)}`], now)).toEqual([["Links", "Screenshot", "screens"], ["Rechts", "Screenshot", "screens"], ["EmberDeck", "Screenshot", "monitor"]]);
    expect(names(["screen:main", `screen:${hex(2)}`], state({ screens: screens("only", "deck") }))).toEqual([["Hauptbildschirm", "Screenshot", "monitor"], ["EmberDeck", "Screenshot", "monitor"]]);
    expect(names(["screen:main", `screen:${hex(5)}`], state({ screens: screens("number", "number", "number", "number", "number") }))).toEqual([["Bildschirm 1", "Screenshot", "monitor"], ["Bildschirm 5", "Screenshot", "monitor"]]);
    // Three in an L have no row and no column.
    expect(names(undefined, state({ screens: screens("number", "number", "number") }))).toEqual([["Screenshot", "Bildschirm 1", "monitor"]]);
  });

  it("is EmberDeck for its own screen, also alone", () => {
    expect(names([`screen:${hex(2)}`], state({ screens: screens("only", "deck") }))).toEqual([["EmberDeck", "Screenshot", "monitor"]]);
  });

  it("is only what it does where the screen is missing", () => {
    expect(names(["screen:main", `screen:${hex(9)}`], state({ screens: screens("left", "right"), missing: [hex(9)] }))).toEqual([["Links", "Screenshot", "screens"], ["Screenshot", "Screenshot", "monitor"]]);
  });
});

describe("what a key says", () => {
  const face = (more: Partial<CaptureState>, { keys = undefined as string[] | undefined, at = 0, now = NOW, answers = undefined as ((key: string) => boolean) | undefined } = {}) => {
    const all = state(more), key = keysOf(keys, all)[at], { words, ...rest } = captureFace(key, all, now, answers);
    return { ...rest, says: words?.[0] ?? null };
  };
  const calm = { tone: "calm", picture: null, done: false, flaw: false, answer: false, tap: "shoot", says: null };
  const saved = (more: object = {}) => ({ key: "screen:main", at: NOW - 100, id: id(1), copied: true, ...more });
  const item = { id: id(1), kind: "shot" as const, at: NOW - 300, width: 1920, height: 1080, bytes: 3_400_000, bin: true };

  it("1: that it cannot work here, and a tap says why", () => {
    for (const shots of ["remoteSession", "testCopy"] as const) expect(face({ shots, waiting: { kind: "shot", key: "screen:main", until: NOW, error: "full" } })).toEqual({ ...calm, tone: "rest", says: "Geht hier nicht", tap: "why" });
  });

  it("2 and 3: that its screen is not there, and a tap leads to another one", () => {
    expect(face({ screens: screens("left", "right") }, { keys: [`screen:${hex(9)}`] })).toEqual({ ...calm, tone: "rest", says: "Bildschirm neu wählen", tap: "screen" });
    expect(face({ screens: screens("left", "right"), missing: [hex(9)] }, { keys: [`screen:${hex(9)}`] })).toEqual({ ...calm, tone: "rest", says: "Bildschirm fehlt", tap: "screen" });
  });

  it("4: that its picture is not saved yet, before everything that came later", () => {
    const waiting = { kind: "shot" as const, key: "screen:main", until: NOW + 60_000, error: "refused" as const };
    expect(face({ waiting, result: { key: "screen:main", at: NOW - 50, error: "refused" } })).toEqual({ ...calm, tone: "wrong", says: "Nicht gespeichert", tap: "unsaved", answer: true });
    // It belongs to its own key only.
    expect(face({ waiting, screens: screens("left", "right") }, { keys: ["screen:main", `screen:${hex(2)}`], at: 1 })).toEqual(calm);
  });

  it("5: what became of it, for four seconds, with the picture", () => {
    expect(face({ result: saved(), last: item })).toEqual({ ...calm, says: "Gespeichert · Kopiert", picture: id(1), done: true, answer: true });
    // Saved, but not all of it went well: never the check mark alone, whatever words fit.
    expect(face({ result: saved({ copied: false }) })).toEqual({ ...calm, says: "Gespeichert, nicht kopiert", picture: id(1), done: true, flaw: true, answer: true });
    expect(face({ result: saved({ copied: undefined }) })).toEqual({ ...calm, says: "Gespeichert", picture: id(1), done: true, answer: true });
    expect(face({ result: saved(), last: { ...item, black: true } })).toEqual({ ...calm, says: "Bild ist schwarz", picture: id(1), done: true, flaw: true, answer: true });
    // Another picture that was black says nothing about this one.
    expect(face({ result: saved(), last: { ...item, id: id(2), black: true } })).toEqual({ ...calm, says: "Gespeichert · Kopiert", picture: id(1), done: true, answer: true });
    expect(face({ result: saved({ at: NOW - SAID + 1 }) }).done).toBe(true);
    expect(face({ result: saved({ at: NOW - SAID }) })).toEqual(calm);
  });

  it("6: that it did not work, until the next tap", () => {
    expect(face({ result: { key: "screen:main", at: NOW - 3_600_000, error: "failed" } })).toEqual({ ...calm, tone: "wrong", says: "Hat nicht geklappt", answer: true });
  });

  it("7: that it is at it, only when it takes long; the picture shows as soon as there is one, without a check mark", () => {
    const busy = (ms: number, more: object = {}) => ({ busy: { kind: "shot" as const, key: "screen:main", at: NOW - ms, ...more } });
    const at = { ...calm, answer: true };
    expect(face(busy(SLOW))).toEqual(at);
    expect(face(busy(SLOW + 1))).toEqual({ ...at, says: "Speichert …" });
    expect(face(busy(120, { id: id(2) }))).toEqual({ ...at, picture: id(2) });
    expect(face(busy(900, { id: id(2) }))).toEqual({ ...at, says: "Speichert …", picture: id(2) });
  });

  it("10: else what it is", () => expect(face({})).toEqual(calm));

  it("answers for a capture no key stands for only where it is asked to", () => {
    const more = { result: saved({ key: "shot" }) };
    expect(face(more)).toEqual(calm);
    expect(face(more, { answers: (key) => key === "shot" }).says).toBe("Gespeichert · Kopiert");
  });

  it("changes by itself at the right moment", () => {
    const all = state({ result: saved({ at: NOW - 1000 }), busy: { kind: "shot", key: "screen:main", at: NOW - 100 } });
    expect(nextChange(all, NOW)).toBe(SLOW - 100 + 1);
    expect(nextChange(all, NOW + 500)).toBe(SAID - 1500);
    expect(nextChange(all, NOW + 5000)).toBeNull();
    expect(nextChange(state({ result: { key: "screen:main", at: NOW, error: "failed" } }), NOW)).toBeNull();
  });
});

describe("what a screen reader hears", () => {
  const spoken = (places: CapturePlace[], keys?: string[], more: Partial<CaptureState> = {}) => {
    const now = state({ screens: screens(...places), ...more }), all = keysOf(keys, now);
    return all.map((key) => { const name = keyName(key, all, now.screens), { words } = captureFace(key, now, NOW); return spokenKey(key, all, now.screens, name.names[0], (words ?? name.line)[0], words?.[0]); });
  };

  it("holds the wording on the tile as whole words, however short it is, and the state always in full", () => {
    const now = state({ shots: "remoteSession" }), all = keysOf(undefined, now);
    expect(spokenKey(all[0], all, now.screens, "Bild", "Nein", "Geht hier nicht")).toBe("Bild, Screenshot aufnehmen, Geht hier nicht, Nein");
    expect(spokenKey(all[0], all, now.screens, "Screenshot", "!", "Hat nicht geklappt")).toBe("Screenshot aufnehmen, Hat nicht geklappt");
    const two = state({ screens: screens("number", "number", "number", "number") }), keys = keysOf([`screen:${hex(2)}`], two);
    expect(spokenKey(keys[0], keys, two.screens, "Bild", "Nr. 2")).toBe("Bild, Screenshot von Bildschirm 2, Nr. 2");
  });

  it("is always the whole name, with the words that stand on the key", () => {
    expect(spoken(["only"])).toEqual(["Screenshot aufnehmen, Ganzer Bildschirm"]);
    expect(spoken(["left", "right", "deck"], ["screen:main", `screen:${hex(2)}`, `screen:${hex(3)}`])).toEqual(["Links, Screenshot vom linken Bildschirm", "Rechts, Screenshot vom rechten Bildschirm", "Screenshot von EmberDeck"]);
    expect(spoken(["left", "middle", "right"], [`screen:${hex(2)}`])).toEqual(["Screenshot vom mittleren Bildschirm, Mitte"]);
    expect(spoken(["top", "bottom"], ["screen:main", `screen:${hex(2)}`])).toEqual(["Oben, Screenshot vom oberen Bildschirm", "Unten, Screenshot vom unteren Bildschirm"]);
    expect(spoken(["number", "number", "number", "number"], [`screen:${hex(4)}`])).toEqual(["Screenshot von Bildschirm 4"]);
  });

  it("names the state with it", () => {
    expect(spoken(["only"], undefined, { shots: "remoteSession" })).toEqual(["Screenshot aufnehmen, Geht hier nicht"]);
    setLanguage("en");
    expect(spoken(["left", "right"], ["screen:main", `screen:${hex(2)}`], { result: { key: "screen:main", at: NOW, error: "failed" } })).toEqual(["Screenshot of the left screen, That did not work", "Screenshot of the right screen"]);
  });

  it("says once how a capture ended", () => {
    const end = (result: Partial<NonNullable<CaptureState["result"]>>, more: Partial<CaptureState> = {}) => said(state({ result: { key: "screen:main", at: NOW, ...result }, ...more }));
    expect(end({ id: id(1), copied: true })).toBe("Screenshot gespeichert und kopiert");
    expect(end({ id: id(1), copied: false })).toBe("Screenshot gespeichert, nicht kopiert");
    expect(end({ id: id(1) })).toBe("Screenshot gespeichert");
    expect(end({ id: id(1), copied: true }, { last: { ...item0, black: true } })).toBe("Screenshot gespeichert, das Bild ist schwarz");
    expect(end({ error: "failed" })).toBe("Der Screenshot hat nicht geklappt");
    expect(end({ error: "full" }, { waiting: { kind: "shot", key: "screen:main", until: NOW, error: "full" } })).toBe("Der Screenshot ist noch nicht gespeichert");
    expect(said(state())).toBe("");
  });
  const item0 = { id: id(1), kind: "shot" as const, at: NOW, width: 8, height: 8, bytes: 1, bin: true };
});

describe("the state from the PC", () => {
  it("is drawn only in the shape this version knows", () => {
    for (const wrong of [undefined, null, {}, "x", { screens: {}, missing: [], replay: {} }, { screens: [], missing: [] }]) expect(captureState(wrong), JSON.stringify(wrong)).toBeNull();
    const now = state();
    expect(captureState(now)).toBe(now);
  });
});

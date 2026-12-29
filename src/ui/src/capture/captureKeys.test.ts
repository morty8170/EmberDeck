// What a key of the capture card is called, which screen it stands for and what it says in every state (capture-design 5.2, 6.1,
// 6.3): the whole table, first match wins. Invented screens.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { captureFace, cardKeys, keyName, MOMENT, nextChange, SAID, SLOW } from "./captureKeys";
import { said } from "./captureSaid";
import { spokenKey } from "./captureSpoken";
import type { CapturePlace, CaptureScreen, CaptureState } from "./captureTypes";
import { captureState } from "./captureTypes";

const hex = (n: number) => n.toString(16).padStart(16, "0");
const id = (n: number) => n.toString(16).padStart(32, "0");
const NOW = 1_800_000_000_000;

/** Screens as the PC lists them; the first one is the main screen. */
const screens = (...places: CapturePlace[]): CaptureScreen[] => places.map((place, i) => ({ monitor: `demo-${i}`, place, number: i + 1, key: hex(i + 1), main: !i, ...(i ? {} : { primary: true }) }));
/** The same while EmberDeck fills one of them (its number): what "screen:main" takes is never that one. */
const filled = (deck: number, ...places: CapturePlace[]): CaptureScreen[] => screens(...places).map((screen) => ({ ...screen, main: screen.number === (deck === 1 ? 2 : 1), ...(screen.number === deck ? { deck: true } : {}) }));
function state(more: Partial<CaptureState> = {}): CaptureState {
  return { shots: "ok", clips: "unchecked", screens: screens("only"), missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0,
    replay: { mode: "off", asked: false, state: "off", holds: 0, memory: 0 }, ...more };
}
const keysOf = (keys: string[] | undefined, now: CaptureState) => cardKeys(keys, now);
const names = (keys: string[] | undefined, now: CaptureState) => { const all = keysOf(keys, now); return all.map((key) => { const name = keyName(key, all); return [name.names[0], name.line[0], name.symbol]; }); };

afterEach(() => setLanguage("de"));

describe("the keys that stand on a card", () => {
  it("have the area behind the screens and the clips behind that, the shortest first; what only a newer version knows is left out", () => {
    const now = state({ screens: screens("left", "right"), missing: [hex(9)] });
    expect(keysOf(["clip:300", "later:1", "clip:15", "area", `screen:${hex(9)}`, "screen:main", "clip:60"], now).map((k) => k.key)).toEqual(["screen:main", `screen:${hex(9)}`, "area", "clip:15", "clip:60", "clip:300"]);
    expect(keysOf(["area"], now).map((k) => k.key)).toEqual(["area"]);
    expect(keysOf(undefined, now).map((k) => k.key)).toEqual(["screen:main", "clip:30"]);
  });

  it("stand in the order of their numbers, whatever was chosen first", () => {
    const now = state({ screens: filled(4, "number", "number", "number", "number") });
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
    expect(keysOf(undefined, state({ screens: [] })).map((k) => k.lost)).toEqual(["missing", undefined]);
  });
});

describe("the name of a key", () => {
  it("is what it does while there is one of them, with its monitor where there are several", () => {
    // A clip beside it changes nothing about that.
    expect(names(undefined, state())).toEqual([["Screenshot", "Ganzer Bildschirm", "camera"], ["Letzte 30 s", "Hebt 30 s auf", "clip"]]);
    expect(names([`screen:${hex(2)}`], state({ screens: screens("left", "middle", "right") }))).toEqual([["Screenshot", "Monitor 2", "screens"]]);
    expect(names(["screen:main"], state({ screens: screens("number", "number", "number", "number") }))).toEqual([["Screenshot", "Monitor 1", "monitor"]]);
  });

  it("is the number of the monitor that is really taken, whatever EmberDeck does", () => {
    // In a window on either of them, full screen on the panel, and full screen on the main one: then the other one is taken.
    expect(names(["screen:main"], state({ screens: screens("left", "right") }))).toEqual([["Screenshot", "Monitor 1", "screens"]]);
    expect(names(["screen:main"], state({ screens: filled(2, "left", "right") }))).toEqual([["Screenshot", "Monitor 1", "screens"]]);
    expect(names(["screen:main"], state({ screens: filled(1, "left", "right") }))).toEqual([["Screenshot", "Monitor 2", "screens"]]);
    expect(names(["screen:main", `screen:${hex(1)}`], state({ screens: filled(1, "left", "right") }))).toEqual([["Monitor 1", "Screenshot", "screens"], ["Monitor 2", "Screenshot", "screens"]]);
  });

  it("is the length for the last seconds", () => {
    const all = keysOf(["clip:15", "clip:60", "clip:120", "clip:300"], state());
    expect(all.map((key) => keyName(key, all).names)).toEqual([["Letzte 15 s", "15 s"], ["Letzte Minute", "1 Min"], ["Letzte 2 Min", "2 Min"], ["Letzte 5 Min", "5 Min"]]);
  });

  it("is the same for a length of one's own: seconds up to a minute, then minutes and seconds, in every wording", () => {
    const named = (language: "de" | "en") => { setLanguage(language); const all = keysOf(["clip:272", "clip:45", "clip:61", "clip:5", "clip:90"], state()); return all.map((key) => keyName(key, all).names); };
    expect(named("de")).toEqual([["Letzte 5 s", "5 s"], ["Letzte 45 s", "45 s"], ["Letzte 1:01 Min", "1:01 Min", "1:01"], ["Letzte 1:30 Min", "1:30 Min", "1:30"], ["Letzte 4:32 Min", "4:32 Min", "4:32"]]);
    expect(named("en")).toEqual([["Last 5 s", "5 s"], ["Last 45 s", "45 s"], ["Last 1:01 min", "1:01 min", "1:01"], ["Last 1:30 min", "1:30 min", "1:30"], ["Last 4:32 min", "4:32 min", "4:32"]]);
  });

  it("is the monitor as soon as there are several keys for one", () => {
    const now = state({ screens: screens("left", "middle", "right") });
    expect(names(["screen:main", `screen:${hex(2)}`, `screen:${hex(3)}`], now)).toEqual([["Monitor 1", "Screenshot", "screens"], ["Monitor 2", "Screenshot", "screens"], ["Monitor 3", "Screenshot", "screens"]]);
    expect(names(["screen:main", `screen:${hex(5)}`], state({ screens: screens("number", "number", "number", "number", "number") }))).toEqual([["Monitor 1", "Screenshot", "monitor"], ["Monitor 5", "Screenshot", "monitor"]]);
    // Three in an L have no row and no column.
    expect(names(["screen:main"], state({ screens: screens("number", "number", "number") }))).toEqual([["Screenshot", "Monitor 1", "monitor"]]);
  });

  it("is only what it does where the screen is missing", () => {
    expect(names(["screen:main", `screen:${hex(9)}`], state({ screens: screens("left", "right"), missing: [hex(9)] }))).toEqual([["Monitor 1", "Screenshot", "screens"], ["Screenshot", "Screenshot", "monitor"]]);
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
    for (const shots of ["remoteSession", "testCopy"] as const) expect(face({ shots, waiting: { kind: "shot", key: "screen:main", until: NOW, error: "full" } })).toEqual({ ...calm, tone: "rest", says: "Geht hier nicht", tap: "why", why: shots });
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

  it("8 to 10, the area: that somebody is choosing, and a tap ends it; that a game keeps its whole screen; else what it is", () => {
    const area = (more: Partial<CaptureState>) => face(more, { keys: ["area"] });
    expect(area({})).toEqual({ ...calm, tap: "area" });
    expect(area({ game: true })).toEqual({ ...calm, says: "Im Spiel: ganzer Bildschirm", tap: "area" });
    expect(area({ busy: { kind: "area", key: "area", at: NOW - 5000 }, game: true })).toEqual({ ...calm, says: "Tippen bricht ab", tap: "cancel", answer: true });
    // Chosen: from here on it is a screenshot like every other one.
    expect(area({ busy: { kind: "shot", key: "area", at: NOW - 900, id: id(2) } })).toEqual({ ...calm, says: "Speichert …", picture: id(2), tap: "area", answer: true });
    expect(area({ result: saved({ key: "area" }) })).toEqual({ ...calm, says: "Gespeichert · Kopiert", picture: id(1), done: true, tap: "area", answer: true });
    expect(area({ shots: "remoteSession" }).tap).toBe("why");
    expect(names(["area", "screen:main"], state())).toEqual([["Screenshot", "Ganzer Bildschirm", "camera"], ["Bereich", "oder ein Fenster", "area"]]);
  });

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

/** The table of the design for a clip key of 30 s (6.1), first match wins. */
describe("what a clip key says", () => {
  const replay = (more: Partial<CaptureState["replay"]> = {}) => ({ replay: { mode: "always" as const, asked: true, state: "running" as const, since: NOW - 45_000, holds: 60, memory: 200, place: "left" as const, number: 1, ...more } });
  const face = (more: Partial<CaptureState>, { seconds = 30, answers = undefined as ((key: string) => boolean) | undefined } = {}) => {
    const all = state(more), { words, ...rest } = captureFace(keysOf([`clip:${seconds}`], all)[0], all, NOW, answers);
    return { ...rest, says: words?.[0] ?? null };
  };
  const calm = { tone: "calm", picture: null, done: false, flaw: false, answer: false }, rest = (says: string, why?: string) => ({ ...calm, tone: "rest", says, tap: why ? "why" : "none", why });
  const saved = (more: object = {}) => ({ key: "clip:30", at: NOW - 100, id: id(1), seconds: 30, ...more });

  it("1: that clips do not work on this PC, and a tap says why; screenshots beside it go on", () => {
    for (const clips of ["windows11", "noEncoder", "mediaPack", "remoteSession", "testCopy"] as const) expect(face({ clips, ...replay() })).toEqual(rest("Geht hier nicht", clips));
    expect(captureFace(keysOf(["screen:main"], state())[0], state({ clips: "windows11" }), NOW).tap).toBe("shoot");
  });

  it("2 and 3: that one is not saved yet, or how long the saved one is", () => {
    expect(face({ ...replay(), waiting: { kind: "clip", key: "clip:30", until: NOW + 60_000, error: "full" }, result: saved({ id: undefined, error: "full" }) })).toEqual({ ...calm, tone: "wrong", says: "Nicht gespeichert", tap: "unsaved", answer: true });
    const done = { ...calm, tone: "on", picture: id(1), done: true, answer: true, tap: "save" };
    expect(face({ ...replay(), result: saved() })).toEqual({ ...done, says: "30 s gespeichert" });
    expect(face({ ...replay(), result: saved({ seconds: 8 }) })).toEqual({ ...done, says: "8 s gespeichert" });
    expect(face({ ...replay(), result: saved({ key: "clip:300", seconds: 300 }) }, { seconds: 300 })).toEqual({ ...done, says: "5 Min gespeichert" });
    expect(face({ ...replay(), result: saved({ key: "clip:90", seconds: 90 }) }, { seconds: 90 })).toEqual({ ...done, says: "1:30 Min gespeichert" });
    expect(face({ ...replay(), result: saved(), last: { id: id(1), kind: "clip", at: NOW, width: 8, height: 8, bytes: 1, seconds: 30, bin: true, black: true } })).toEqual({ ...done, says: "Bild ist schwarz", flaw: true });
    expect(face({ ...replay(), result: saved({ at: NOW - SAID }) }).says).toBe("Hebt 30 s auf");
  });

  it("is ready only once every second is there, never a moment before", () => {
    const at = (ms: number) => face(replay({ since: NOW - ms }));
    expect([at(29_999), at(30_000)]).toEqual([{ ...calm, says: "Erst 29 s", level: 29 / 30, tap: "save" }, { ...calm, tone: "on", says: "Hebt 30 s auf", tap: "save" }]);
    expect([face(replay({ state: "held", since: undefined, held: 29.9 })).says, face(replay({ state: "held", since: undefined, held: 30 })).says]).toEqual(["Erst 29 s", "Hebt 30 s auf"]);
  });

  it("4 and 5: one moment, saving, and what went wrong for a while; then again how it stands", () => {
    expect(face({ ...replay({ state: "starting", since: undefined }), result: saved({ id: undefined, error: "notReady" }) })).toEqual({ ...calm, says: "Einen Moment …", tap: "save", answer: true });
    expect(face({ ...replay({ state: "starting", since: undefined }), result: saved({ id: undefined, error: "notReady", at: NOW - MOMENT }) }).says).toBe("Startet …");
    expect(face({ ...replay(), result: saved({ id: undefined, error: "failed" }) })).toEqual({ ...calm, tone: "wrong", says: "Hat nicht geklappt", tap: "save", answer: true });
    expect(face({ ...replay(), result: saved({ id: undefined, error: "failed", at: NOW - SAID }) }).says).toBe("Hebt 30 s auf");
    const busy = (ms: number, more: object = {}) => ({ ...replay(), busy: { kind: "clip" as const, key: "clip:30", at: NOW - ms, ...more } });
    expect(face(busy(100, { id: id(2) }))).toEqual({ ...calm, tone: "on", says: "Hebt 30 s auf", picture: id(2), tap: "save", answer: true });
    expect(face(busy(SLOW + 1, { id: id(2) }))).toEqual({ ...calm, tone: "on", says: "Speichert …", picture: id(2), tap: "none", answer: true });
  });

  it("6: that nothing is kept; the first tap asks, a later one switches it on again", () => {
    const off = { ...calm, tone: "rest", says: "Aus · Einschalten" };
    expect(face({ ...replay({ mode: "off", state: "off", asked: false }) })).toEqual({ ...off, tap: "ask" });
    expect(face({ ...replay({ mode: "off", state: "off" }) })).toEqual({ ...off, tap: "start" });
    expect(face({ ...replay({ state: "off", reason: "crashed" }) })).toEqual(rest("Aus nach Absturz", "crashed"));
  });

  it("7: that it is starting, also for the moment until the PC knows that this card needs seconds", () => {
    for (const more of [{ state: "starting" as const }, { state: "failed" as const, reason: "driver" as const }, { state: "off" as const, holds: 0 }]) expect(face(replay({ since: undefined, ...more }))).toEqual(rest("Startet …"));
  });

  it("8 and 9: ready, on which screen where there are several, and before that how many there are, with a level", () => {
    expect(face(replay())).toEqual({ ...calm, tone: "on", says: "Hebt 30 s auf", tap: "save" });
    expect(face({ ...replay(), screens: screens("left", "right") }).says).toBe("Hebt 30 s auf · Monitor 1");
    // Clips never come from the one EmberDeck fills: with one other screen there is nothing to say.
    expect(face({ ...replay(), screens: filled(2, "left", "right") }).says).toBe("Hebt 30 s auf");
    expect(face({ ...replay({ place: "number", number: 4 }), screens: screens("number", "number", "number", "number") }).says).toBe("Hebt 30 s auf · Monitor 4");
    expect(face(replay({ since: NOW - 12_400 }))).toEqual({ ...calm, says: "Erst 12 s", level: .4, tap: "save" });
    expect(face(replay({ since: NOW - 300 })).says).toBe("Erst 1 s");
    expect(face(replay({ state: "held", held: 9.8, since: undefined }))).toEqual({ ...calm, says: "Erst 9 s", level: .3, tap: "save" });
    expect(face(replay({ state: "held", held: 41, since: undefined })).says).toBe("Hebt 30 s auf");
    // Never more than is kept, however long it has been running.
    expect(face(replay({ since: NOW - 3_600_000, holds: 60 }), { seconds: 300 })).toMatchObject({ says: "Erst 60 s", level: .2 });
  });

  it("10 to 12: why nothing is kept right now", () => {
    expect(face(replay({ state: "waiting", mode: "games" }))).toEqual(rest("Wartet auf ein Spiel", "waiting"));
    expect(face(replay({ state: "paused", reason: "battery" }))).toEqual(rest("Pause im Akkubetrieb", "battery"));
    expect(face(replay({ state: "paused", reason: "noScreen" }))).toEqual(rest("Bildschirm fehlt", "noScreen"));
    expect(face(replay({ state: "paused", reason: "locked" }))).toEqual(rest("Pause"));
    expect(face(replay({ state: "failed", reason: "busy" }))).toEqual(rest("Grafikkarte belegt", "busy"));
    expect(face(replay({ state: "failed", reason: "noPicture" }))).toEqual({ ...rest("Kein Bild vom Spiel", "noPicture"), tone: "wrong" });
    expect(face(replay({ state: "failed", reason: "failed" }))).toEqual({ ...rest("Hat nicht geklappt", "failed"), tone: "wrong" });
  });

  it("changes by itself once a second until it is full, and then no more", () => {
    const at = (since: number, more: object = {}) => state(replay({ since: NOW - since, ...more }));
    expect(nextChange(at(12_400), NOW, 30)).toBe(600);
    expect(nextChange(at(30_000), NOW, 30)).toBeNull();
    expect(nextChange(at(12_400), NOW, 0)).toBeNull(); // no clip key on the card
    expect(nextChange(at(61_000, { holds: 60 }), NOW, 300)).toBeNull();
    expect(nextChange(state({ result: { key: "clip:30", at: NOW, error: "failed" } }), NOW, 30)).toBe(SAID);
  });

  it("is spoken whole, and said once how it ended", () => {
    const now = state(replay()), all = keysOf(["clip:15", "clip:60", "clip:300"], now);
    expect(all.map((key) => spokenKey(key, keyName(key, all).names[1], "Bereit", "Bereit"))).toEqual(["15 s, Letzte 15 Sekunden speichern, Bereit", "1 Min, Letzte Minute speichern, Bereit", "5 Min, Letzte 5 Minuten speichern, Bereit"]);
    const own = keysOf(["clip:45", "clip:90"], now);
    expect(own.map((key) => spokenKey(key, keyName(key, own).names[0], "", "Bereit"))).toEqual(["Letzte 45 s, Letzte 45 Sekunden speichern, Bereit", "Letzte 1:30 Min, Letzte 90 Sekunden speichern, Bereit"]);
    const end = (more: object, rest: Partial<CaptureState> = {}) => said(state({ result: { key: "clip:30", at: NOW, ...more }, ...rest }));
    expect([end({ id: id(1), seconds: 30 }), end({ id: id(1), seconds: 60 }), end({ id: id(1), seconds: 300 }), end({ error: "notReady" }, replay({ state: "starting" })), end({ error: "failed" }), end({ error: "full" }, { waiting: { kind: "clip", key: "clip:30", until: NOW, error: "full" } })])
      .toEqual(["Clip gespeichert, 30 Sekunden", "Clip gespeichert, eine Minute", "Clip gespeichert, 5 Minuten", "Einen Moment …", "Der Clip hat nicht geklappt", "Der Clip ist noch nicht gespeichert"]);
  });
});

describe("what a screen reader hears", () => {
  const spoken = (places: CapturePlace[], keys?: string[], more: Partial<CaptureState> = {}) => {
    const now = state({ screens: screens(...places), ...more }), all = keysOf(keys, now);
    return all.map((key) => { const name = keyName(key, all), { words } = captureFace(key, now, NOW); return spokenKey(key, name.names[0], (words ?? name.line)[0], words?.[0]); });
  };

  it("holds the wording on the tile as whole words, however short it is, and the state always in full", () => {
    const now = state({ shots: "remoteSession" }), all = keysOf(undefined, now);
    expect(spokenKey(all[0], "Bild", "Nein", "Geht hier nicht")).toBe("Bild, Screenshot aufnehmen, Geht hier nicht, Nein");
    expect(spokenKey(all[0], "Screenshot", "!", "Hat nicht geklappt")).toBe("Screenshot aufnehmen, Hat nicht geklappt");
    const two = state({ screens: screens("number", "number", "number", "number") }), keys = keysOf([`screen:${hex(2)}`], two);
    expect(spokenKey(keys[0], "Bild", "Nr. 2")).toBe("Bild, Screenshot von Monitor 2, Nr. 2");
  });

  it("is always the whole name, with the words that stand on the key", () => {
    expect(spoken(["only"], ["screen:main", "area"])).toEqual(["Screenshot aufnehmen, Ganzer Bildschirm", "Bereich oder Fenster am PC auswählen, oder ein Fenster"]);
    expect(spoken(["left", "right"], ["screen:main", `screen:${hex(2)}`])).toEqual(["Screenshot von Monitor 1", "Screenshot von Monitor 2"]);
    expect(spoken(["left", "middle", "right"], [`screen:${hex(2)}`])).toEqual(["Screenshot von Monitor 2"]);
  });

  it("names the state with it", () => {
    expect(spoken(["only"], undefined, { shots: "remoteSession" })).toEqual(["Screenshot aufnehmen, Geht hier nicht", "Letzte 30 s, Letzte 30 Sekunden speichern, Aus · Einschalten"]);
    setLanguage("en");
    expect(spoken(["left", "right"], ["screen:main", `screen:${hex(2)}`], { result: { key: "screen:main", at: NOW, error: "failed" } })).toEqual(["Screenshot of Monitor 1, That did not work", "Screenshot of Monitor 2"]);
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

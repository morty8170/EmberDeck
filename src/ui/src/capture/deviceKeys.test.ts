// What the keys of a capture card say on a phone or tablet: every state of capture-design 14, first match wins.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { cardKeys } from "./captureKeys";
import type { DeviceCaptures } from "./captureTypes";
import { captureWords } from "./captureWords";
import { deviceFace, deviceRead, deviceSays, nextDeviceChange, type Told } from "./deviceKeys";

const NOW = 1_800_000_000_000, AHEAD = 7000; // the PC's clock is 7 s ahead
const answer = (replay: Partial<DeviceCaptures["replay"]> = {}, more: Partial<DeviceCaptures> = {}): DeviceCaptures => ({
  now: NOW + AHEAD, screens: { "screen:main": { place: "left", number: 1 } }, shots: "ok", clips: "ok", locked: false, replay: { state: "off", holds: 30, ...replay }, ...more,
});
const face = (key: string, value: DeviceCaptures, told: Told | null = null, now = NOW) => {
  const read = deviceRead(value, NOW)!;
  const { words, ...rest } = deviceFace(cardKeys([key], read.state)[0], read, now, told);
  return { says: words?.[0] ?? null, tone: rest.tone, rests: rest.rests, tap: rest.says ?? null, ...(rest.level === undefined ? {} : { level: rest.level }), ...(rest.done ? { done: true } : {}), ...(rest.clips ? { clips: true } : {}) };
};
const calm = { says: null, tone: "calm", rests: false, tap: null };
afterEach(() => setLanguage("de"));

describe("a key on a device", () => {
  it("captures at the PC, and says how the last seconds stand by the PC's clock", () => {
    expect(face("screen:main", answer())).toEqual(calm);
    expect(face("clip:30", answer({ state: "running", since: NOW + AHEAD - 40_000 }))).toEqual({ ...calm, says: "Hebt 30 s auf", tone: "on" });
    expect(face("clip:30", answer({ state: "running", since: NOW + AHEAD - 12_000 }))).toEqual({ ...calm, says: "Erst 12 s", level: .4 });
    // Between two answers the seconds go on by themselves.
    expect(face("clip:30", answer({ state: "running", since: NOW + AHEAD - 12_000 }), null, NOW + 4000).says).toBe("Erst 16 s");
    expect(face("clip:30", answer({ state: "held", held: 21.4 }))).toEqual({ ...calm, says: "Erst 21 s", level: .7 });
  });

  it("leads to the switch while the last seconds are off, whoever may do it", () => {
    for (const asked of [true, false]) expect(face("clip:30", answer({ asked }))).toEqual({ ...calm, says: "Aus · Einschalten", clips: true });
    expect(face("clip:30", answer({ asked: true, reason: "crashed" }))).toEqual({ ...calm, says: "Aus nach Absturz", clips: true });
    // Where clips do not work at all there is nothing to switch on.
    expect(face("clip:30", answer({ asked: true }, { clips: "windows11" })).clips).toBeUndefined();
  });

  it("puts right nothing else: what is missing is put right at the PC", () => {
    expect(face("screen:main", answer({}, { screens: { "screen:main": { missing: true } } }))).toEqual({ says: "Bildschirm fehlt", tone: "calm", rests: true, tap: "Dieser Bildschirm ist am PC nicht angeschlossen." });
    expect(face("clip:30", answer({ state: "waiting" }))).toEqual({ says: "Wartet auf ein Spiel", tone: "calm", rests: true, tap: "Am PC läuft gerade kein Spiel." });
    expect(face("clip:30", answer({ state: "paused", reason: "battery" }))).toEqual({ says: "Pause im Akkubetrieb", tone: "calm", rests: true, tap: "Die letzten Sekunden werden gerade nicht bereitgehalten." });
    expect(face("clip:30", answer({ state: "paused", reason: "noScreen" }))).toEqual({ says: "Bildschirm fehlt", tone: "calm", rests: true, tap: "Dieser Bildschirm ist am PC nicht angeschlossen." });
    expect(face("clip:30", answer({ state: "paused" }))).toEqual({ says: "Pause", tone: "calm", rests: true, tap: "Die letzten Sekunden werden gerade nicht bereitgehalten." });
    expect(face("clip:30", answer({ state: "starting" }))).toEqual({ says: "Startet …", tone: "calm", rests: true, tap: null });
    expect(face("clip:30", answer({ state: "failed" }))).toEqual({ says: "Hat nicht geklappt", tone: "calm", rests: true, tap: "Die letzten Sekunden werden gerade nicht bereitgehalten." });
    expect(face("clip:30", answer({}, { clips: "windows11" }))).toEqual({ says: "Geht hier nicht", tone: "calm", rests: true, tap: "Das geht am PC gerade nicht. Warum, steht dort auf der Karte." });
    expect(face("screen:main", answer({}, { shots: "remoteSession" }))).toMatchObject({ rests: true, tap: "Das geht am PC gerade nicht. Warum, steht dort auf der Karte." });
  });

  it("says before everything else that the PC is locked", () => {
    for (const key of ["screen:main", "clip:30"]) expect(face(key, answer({ state: "running", since: NOW }, { locked: true }), { key, at: NOW - 900, ended: NOW - 100 })).toEqual({ says: "PC ist gesperrt", tone: "calm", rests: true, tap: null });
  });

  it("says what became of a tap, and only the tapped one", () => {
    const tap = (more: Partial<Told> = {}): Told => ({ key: "clip:30", at: NOW - 1000, ...more }), running = answer({ state: "running", since: NOW + AHEAD - 40_000 });
    expect(face("clip:30", running, tap({ at: NOW - 100 }))).toEqual({ says: "Hebt 30 s auf", tone: "on", rests: true, tap: null }); // not worth a word yet
    expect(face("clip:30", running, tap())).toEqual({ says: "Speichert …", tone: "on", rests: true, tap: null });
    expect(face("screen:main", running, tap())).toEqual(calm);
    expect(face("clip:30", running, tap({ ended: NOW - 100 }))).toEqual({ ...calm, says: "Am PC gespeichert", tone: "on", done: true });
    expect(face("clip:30", running, tap({ ended: NOW - 4000 })).says).toBe("Hebt 30 s auf");
    for (const [error, says, tone] of [["tooFast", "Einen Moment …", "calm"], ["notReady", "Einen Moment …", "calm"], ["slow", "Einen Moment …", "calm"], ["often", "Später wieder", "calm"], ["unsaved", "Hat nicht geklappt", "wrong"], ["failed", "Hat nicht geklappt", "wrong"]] as const)
      expect(face("clip:30", running, tap({ ended: NOW - 100, error })), error).toEqual({ ...calm, says, tone });
    expect(face("clip:30", running, tap({ ended: NOW - 2000, error: "notReady" })).says).toBe("Hebt 30 s auf");
    expect([deviceSays("unsaved"), deviceSays("slow"), deviceSays("often"), deviceSays("failed"), deviceSays(undefined)]).toEqual(["Nicht gespeichert. Am PC wartet noch eine Aufnahme.", "Der PC speichert noch.",
      "Dieses Gerät hat gerade sehr viel aufgenommen. Später geht es weiter.", null, null]);
  });

  it("changes by itself exactly when it has something else to say", () => {
    const next = (value: DeviceCaptures, told: Told | null = null) => nextDeviceChange(deviceRead(value, NOW)!, NOW, told, 30);
    expect(next(answer())).toBeNull();
    expect(next(answer({ state: "running", since: NOW + AHEAD - 12_400 }))).toBe(600);
    expect(next(answer({ state: "running", since: NOW + AHEAD - 40_000 }))).toBeNull();
    expect(next(answer(), { key: "clip:30", at: NOW - 100 })).toBe(201);
    expect(next(answer(), { key: "clip:30", at: NOW - 900, ended: NOW - 500 })).toBe(1500);
    expect(next(answer(), { key: "clip:30", at: NOW - 900, ended: NOW - 2500 })).toBe(1500);
  });
});

it("has a word for where the picture goes that fits the smallest tile (a number was cut to “Nr…” there)", () => {
  expect(captureWords.onPc(["Monitor 2", "Nr. 2"])).toEqual(["Monitor 2 am PC", "Monitor 2", "Nr. 2", "PC"]);
  expect(captureWords.onPc()).toEqual(["Am PC", "PC"]);
});

describe("the PC's answer", () => {
  it("gives the screens in the PC's order, and two keys for one screen are one", () => {
    const screens = { "screen:0000000000000002": { place: "left" as const, number: 2 }, "screen:main": { place: "right" as const, number: 1 }, "screen:0000000000000001": { place: "right" as const, number: 1 }, "screen:0000000000000009": { missing: true as const } };
    const { state } = deviceRead(answer({}, { screens }), NOW)!;
    expect(cardKeys(["screen:main", "clip:30", "screen:0000000000000009", "screen:0000000000000001", "screen:0000000000000002"], state).map(({ key, lost }) => [key, lost])).toEqual([
      ["screen:0000000000000002", undefined], ["screen:main", undefined], ["screen:0000000000000009", "missing"], ["clip:30", undefined]]);
  });

  it("that nobody can read is none", () => {
    for (const value of [null, undefined, true, {}, { now: 1 }, { now: 1, screens: {} }, { now: "1", screens: {}, replay: {} }]) expect(deviceRead(value, NOW)).toBeNull();
  });
});

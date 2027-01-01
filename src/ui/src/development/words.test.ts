// The words about a moment (words.ts): since when, how long, how it ended, in both languages and across midnight.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { buildWords, endWords, lastWordsOf, lengthShort, restWords, sinceShort, sinceWords, unseenWords } from "./words";

const now = new Date("2026-03-04T00:12:00").getTime(), ago = (minutes: number) => now - minutes * 60_000;
afterEach(() => setLanguage("de"));

it("says at rest only what is known here, in both languages", () => {
  const all = () => [restWords({ unseen: null }), restWords({ unseen: "off" }), restWords({ unseen: "never" }), unseenWords("codex"), unseenWords("claude")];
  expect(all()).toEqual(["Gerade läuft nichts", "In\u00a0EmberDeck läuft nichts", "In\u00a0EmberDeck läuft nichts", "Was in der Codex-App oder im Terminal läuft, siehst du hier nicht.", "Was in der Claude-App oder im Terminal läuft, siehst du hier nicht."]);
  setLanguage("en");
  expect(all()).toEqual(["Nothing is running", "No task in EmberDeck", "No task in EmberDeck", "What runs in the Codex app or in the terminal is not shown here.", "What runs in the Claude app or in the terminal is not shown here."]);
});

describe("since when", () => {
  it("counts whole minutes, says nothing in the first one and never a negative time", () => {
    expect([.5, 1, 1.9, 2, 59, 60, 125].map((minutes) => sinceWords(ago(minutes), now))).toEqual(["", "seit einer Minute", "seit einer Minute", "seit 2 Minuten", "seit 59 Minuten", "seit 1 Std. 0 Min.", "seit 2 Std. 5 Min."]);
    expect([ago(-3), NaN].map((from) => sinceWords(from, now))).toEqual(["", ""]);
  });
  it("is shorter where there is little room, and empty for a moment nobody knows", () => {
    expect([sinceShort(ago(1), now), sinceShort(ago(24), now), sinceShort(ago(125), now), sinceShort(ago(.5), now), sinceShort(null, now)]).toEqual(["seit 1 Min.", "seit 24 Min.", "seit 2 Std. 5 Min.", "", ""]);
    expect([lengthShort(7), lengthShort(65)]).toEqual(["7 Min.", "1 Std. 5 Min."]);
  });
  it("speaks English", () => {
    setLanguage("en");
    expect([sinceWords(ago(24), now), sinceShort(ago(24), now), sinceWords(ago(125), now), lengthShort(7)]).toEqual(["for 24 minutes", "for 24 min", "for 2 h 5 min", "7 min"]);
  });
});

describe("how it ended", () => {
  it("has a word for every end, and says that a turn goes on or waits", () => {
    expect((["done", "failed", "stopped", "lost", undefined] as const).map((end) => endWords({ end, to: now, held: [] } as never))).toEqual(["Fertig", "Fehlgeschlagen", "Abgebrochen", "Verbindung verloren", "Fertig"]);
    expect([endWords({ to: null, held: [] } as never), endWords({ to: null, held: [{ from: ago(3), to: null }] } as never), endWords({ to: null, held: [{ from: ago(9), to: ago(8) }] } as never)]).toEqual(["Arbeitet", "Wartet auf dich", "Arbeitet"]);
  });
  it("names what ended last with its time, also from before midnight; an older one in the words of its list", () => {
    expect(lastWordsOf({ at: ago(30), end: "done" } as never, now, false)).toBe("Zuletzt fertig um 23:42");
    expect(lastWordsOf({ at: ago(30), end: "done" } as never, now, true)).toBe("Zuletzt fertig um 11:42 PM");
    expect(lastWordsOf({ at: ago(30), end: "failed", title: "Bericht {n}" } as never, now, false)).toBe("Zuletzt fehlgeschlagen: Bericht {n}, um 23:42");
    expect(lastWordsOf({ at: ago(30), end: "lost" } as never, now, false)).toBe("Zuletzt abgebrochen um 23:42");
    expect([lastWordsOf({ at: ago(300), end: "done" } as never, now, false, () => "gestern um 19:12"), lastWordsOf({ at: ago(420), end: "done" } as never, now, false, () => "gestern um 17:12")]).toEqual(["Zuletzt fertig um 19:12", "Zuletzt fertig gestern um 17:12"]);
  });
  it("says a build in one word, shorter where there is no room", () => {
    expect((["ok", "bad", "runs", "other"] as const).map((state) => [buildWords(state), buildWords(state, true)])).toEqual([["Erfolgreich", "Erfolg"], ["Fehlgeschlagen", "Fehler"], ["Läuft", "Läuft"], ["Abgebrochen", "Abgebrochen"]]);
  });
});

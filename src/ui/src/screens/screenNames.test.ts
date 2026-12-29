// The names of the PC's screens (screenNames.ts, monitorName.ts): Windows' number, the same for every card, list and sentence.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { monitorName } from "./monitorName";
import { screenMarks, screenName, screenNames, type ScreenPlace } from "./screenNames";

afterEach(() => setLanguage("de"));

const places: ScreenPlace[] = ["left", "middle", "right", "top", "bottom", "number"];

describe("the name of a screen", () => {
  it("is Windows' number wherever it stands, with a shorter wording for a small key", () => {
    for (const place of places) expect(screenNames({ place, number: 3 })).toEqual(["Monitor 3", "Nr. 3"]);
    setLanguage("en");
    for (const place of places) expect(screenNames({ place, number: 3 })).toEqual(["Monitor 3", "No. 3"]);
  });

  it("needs no number while there is only one, or while nobody knows it", () => {
    expect([screenNames({ place: "only", number: 2 }), screenNames({ place: "left", number: 0 })]).toEqual([["Monitor"], ["Monitor"]]);
    expect([monitorName(2), monitorName(0), monitorName(undefined)]).toEqual(["Monitor 2", "Monitor", "Monitor"]);
  });

  it("says beside it which one is Windows' main screen and which one EmberDeck fills, never instead of it", () => {
    const at = { place: "left" as const, number: 1 };
    expect([screenMarks(at), screenMarks(at, true), screenMarks(at, false, true), screenMarks(at, true, true)]).toEqual([[], ["Hauptmonitor"], ["EmberDeck"], ["Hauptmonitor", "EmberDeck"]]);
    expect(screenMarks({ place: "only", number: 1 }, true, true)).toEqual([]);
    setLanguage("en");
    expect(screenMarks(at, true)).toEqual(["Main monitor"]);
  });

  it("is still a name for a place only a newer version knows", () => {
    expect(screenName({ place: "ceiling" as ScreenPlace, number: 2 })).toBe("Monitor 2");
  });

  it("comes from here alone: nobody takes a number out of a device name or calls a screen by its place", () => {
    const files = readdirSync(join(__dirname, ".."), { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !/onboarding[\\/]whatsNew/.test(file));
    const own = files.filter((file) => /DISPLAY\/i|"Display "|`Display \$|t\("Hauptbildschirm|EmberDeck-Bildschirm|t\("Bildschirm \{n\}/.test(readFileSync(join(__dirname, "..", file), "utf8")));
    expect(own).toEqual([]);
  });
});

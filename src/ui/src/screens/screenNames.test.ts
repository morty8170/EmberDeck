// The names of the PC's screens by where they stand (screenNames.ts), the same for every card that names one.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { screenInText, screenName, screenNames, type ScreenPlace } from "./screenNames";

afterEach(() => setLanguage("de"));

const places: ScreenPlace[] = ["only", "left", "middle", "right", "top", "bottom", "number", "deck"];
const all = () => places.map((place) => screenName({ place, number: 3 }));

describe("the name of a screen", () => {
  it("says where it stands, in both languages", () => {
    expect(all()).toEqual(["Hauptbildschirm", "Links", "Mitte", "Rechts", "Oben", "Unten", "Bildschirm 3", "EmberDeck"]);
    setLanguage("en");
    expect(all()).toEqual(["Main screen", "Left", "Middle", "Right", "Top", "Bottom", "Screen 3", "EmberDeck"]);
  });

  it("has a shorter wording where the whole one is long", () => {
    const short = () => places.map((place) => screenNames({ place, number: 3 })).filter((names) => names.length > 1);
    expect(short()).toEqual([["Hauptbildschirm", "Bildschirm"], ["Bildschirm 3", "Nr. 3"], ["EmberDeck", "Deck"]]);
    setLanguage("en");
    expect(short()).toEqual([["Main screen", "Screen"], ["Screen 3", "No. 3"], ["EmberDeck", "Deck"]]);
  });

  it("names EmberDeck's own screen as a screen wherever the name is part of a sentence or a list", () => {
    const text = () => places.map((place) => screenInText({ place, number: 3 }));
    expect(text()).toEqual([...all().slice(0, -1), "EmberDeck-Bildschirm"]);
    setLanguage("en");
    expect(text()).toEqual([...all().slice(0, -1), "EmberDeck screen"]);
  });

  it("falls back to its number for a place only a newer version knows", () => {
    expect(screenName({ place: "ceiling" as ScreenPlace, number: 2 })).toBe("Bildschirm 2");
  });
});

// The keys of the capture card as the profile keeps them: what a key may say, what an unknown one costs (only itself), and
// what is broken.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { captureKeyLimit, clipLengths, clipLongest, clipSeconds, clipShortest, defaultCaptureKeys, isCaptureKey, isClipLength, shownCaptureKeys, validCaptureKeys } from "./captureGrammar";

const hex = "0123456789abcdef";

describe("a capture key", () => {
  it("is a screen, the area or a length of 5 seconds to 5 minutes", () => {
    for (const key of ["screen:main", `screen:${hex}`, "area", "clip:5", "clip:9", "clip:15", "clip:30", "clip:45", "clip:60", "clip:99", "clip:120", "clip:299", "clip:300"]) expect(isCaptureKey(key), key).toBe(true);
  });

  it("says how many seconds it saves", () => {
    expect(clipLengths.map((seconds) => clipSeconds(`clip:${seconds}`))).toEqual([...clipLengths]);
    expect(["clip:45", "clip:299"].map(clipSeconds)).toEqual([45, 299]);
    expect(["screen:main", "area", "clip:600", "clip:"].map(clipSeconds)).toEqual([null, null, null, null]);
  });

  it("is nothing else", () => {
    for (const key of ["", "screen", "screen:", "screen:Main", `screen:${hex.toUpperCase()}`, `screen:${hex}0`, `screen:${hex.slice(1)}`, "area:1", "clip:", "clip:4", "clip:0", "clip:301", "clip:1000", "clip:45.5", "clip:045", "clip:030", " clip:30", "clip:30\n", "window",
      "\\\\?\\DISPLAY#DEMO0001#screen:main"]) expect(isCaptureKey(key), JSON.stringify(key)).toBe(false);
  });
});

it("a length of clips is a whole number of seconds from 5 to 300, as the host reads it", () => {
  expect([5, 45, 300].every(isClipLength)).toBe(true);
  expect([4, 301, 45.5, 0, -30, NaN, Infinity, "45", null, undefined].some(isClipLength)).toBe(false);
  for (let seconds = 0; seconds <= 1000; seconds++) expect([seconds, isCaptureKey(`clip:${seconds}`)]).toEqual([seconds, isClipLength(seconds)]);
  const needs = readFileSync(join(__dirname, "../../../EmberDeck/Services/Capture/CaptureNeeds.cs"), "utf8");
  expect(needs).toContain(`Shortest = ${clipShortest}, Longest = ${clipLongest};`);
});

describe("the keys of a card", () => {
  it("are the main screen and the last 30 seconds as long as nothing was chosen", () => {
    expect(defaultCaptureKeys).toEqual(["screen:main", "clip:30"]);
    expect(shownCaptureKeys(undefined)).toEqual(defaultCaptureKeys);
  });

  it("show in the order they were chosen; an unknown one is left out and costs no other", () => {
    expect(shownCaptureKeys(["clip:60", "area"])).toEqual(["clip:60", "area"]);
    expect(shownCaptureKeys(["area", "window:front", "clip:600", "clip:15"])).toEqual(["area", "clip:15"]);
    // Only what a newer version knows: the card still has something to press.
    expect(shownCaptureKeys(["window:front"])).toEqual(defaultCaptureKeys);
  });

  it("are kept as they are up to 40 letters each, also those only a newer version knows", () => {
    for (const keys of [undefined, ["area"], ["window:front", "clip:600"], ["x".repeat(40)], ["screen:main", `screen:${hex}`, "area", "clip:15", "clip:30", "clip:60"]]) expect(validCaptureKeys(keys), JSON.stringify(keys)).toBe(true);
  });

  it("are broken when there are none or more than six, twice the same, too long or no text", () => {
    expect(captureKeyLimit).toBe(6);
    for (const keys of [null, "area", {}, [], ["area", "area"], ["x".repeat(41)], [30], [null], Array.from({ length: 7 }, (_, i) => `later:${i}`)]) expect(validCaptureKeys(keys), JSON.stringify(keys)).toBe(false);
  });
});

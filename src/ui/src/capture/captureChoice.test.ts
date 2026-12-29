// Choosing screens for a card: every choice is a key, one at least and six at most, and what this version cannot show is never lost by
// it as long as there is room.
import { describe, expect, it } from "vitest";
import { validCaptureKeys } from "./captureGrammar";
import { isChosen, lostKeys, withKey, withoutKey, withOther } from "./captureChoice";
import type { CaptureScreen } from "./captureTypes";

const hex = (n: number) => `${n}`.padStart(16, "0");
const screen = (n: number, more: Partial<CaptureScreen> = {}): CaptureScreen => ({ monitor: `m${n}`, place: "left", number: n, key: hex(n), main: n === 1, ...more });

describe("the keys of a card in its settings", () => {
  it("begin with the main screen, whichever that is", () => {
    expect([1, 2].map((n) => isChosen(undefined, screen(n)))).toEqual([true, false]);
    expect(isChosen(["clip:30", "area"], screen(1))).toBe(true);
    expect([1, 2].map((n) => isChosen([`screen:${hex(2)}`], screen(n)))).toEqual([false, true]);
    expect(isChosen([`screen:${hex(1)}`], screen(1))).toBe(true); // the main screen, chosen by its own key
    expect(isChosen(undefined, screen(3, { key: null }))).toBe(false);
  });

  it("grow by one with every choice and keep what cannot be shown yet", () => {
    expect(withKey(undefined, `screen:${hex(2)}`)).toEqual(["screen:main", "clip:30", `screen:${hex(2)}`]);
    expect(withKey(["area"], `screen:${hex(2)}`)).toEqual(["screen:main", "area", `screen:${hex(2)}`]); // the card showed the main screen
    expect(withKey(["screen:main"], "screen:main")).toEqual(["screen:main"]);
  });

  it("are six at most; one that cannot be shown makes room first", () => {
    const five = ["screen:main", ...[2, 3, 4, 5].map((n) => `screen:${hex(n)}`)];
    expect(withKey([...five, "clip:30"], `screen:${hex(6)}`)).toEqual([...five, `screen:${hex(6)}`]);
    expect(withKey([...five, `screen:${hex(6)}`], `screen:${hex(7)}`)).toBe("full");
    expect(validCaptureKeys(withKey([...five, "clip:30"], `screen:${hex(6)}`))).toBe(true);
  });

  it("are one at least", () => {
    expect(withoutKey(undefined, screen(1))).toBe("last");
    expect(withoutKey(["screen:main", `screen:${hex(1)}`, `screen:${hex(2)}`, "clip:30"], screen(1))).toEqual([`screen:${hex(2)}`, "clip:30"]);
    expect(withoutKey([`screen:${hex(9)}`, "screen:main"], `screen:${hex(9)}`)).toEqual(["screen:main"]);
  });

  it("name the ones whose screen is gone", () => {
    expect(lostKeys(["screen:main", `screen:${hex(9)}`, "clip:30", "later:1"], [screen(1), screen(2)])).toEqual([`screen:${hex(9)}`]);
  });

  it("get another screen in the same place, and never twice the same", () => {
    expect(withOther([`screen:${hex(9)}`, "screen:main", "clip:30"], `screen:${hex(9)}`, `screen:${hex(2)}`)).toEqual([`screen:${hex(2)}`, "screen:main", "clip:30"]);
    expect(withOther([`screen:${hex(9)}`, "screen:main"], `screen:${hex(9)}`, "screen:main")).toEqual(["screen:main"]);
  });
});

import { describe, expect, it } from "vitest";
import { evenRow, nameWidth } from "./evenRow";

const row = (names: string[], columns?: number) => evenRow(names, columns) as Record<string, string | number>;

describe("evenRow", () => {
  it("puts two and three below each other, four in pairs, more in halves when one row is too narrow", () => {
    const second = (n: number, columns?: number) => row(Array.from({ length: n }, () => "Aus"), columns)["--even-second"];
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => second(n))).toEqual([1, 1, 1, 2, 3, 3, 4]);
    // The wish for more columns counts from five on, unless it would leave one alone in its row.
    expect([second(3, 2), second(4, 3), second(5, 4), second(6, 4), second(7, 3), second(5, 8)]).toEqual([1, 2, 3, 4, 4, 3]);
  });

  it("gives every button the room of the longest name", () => {
    expect(row(["Kompakt", "Ausgewogen", "Luftig"])["--even"]).toBe(nameWidth("Ausgewogen").toFixed(2));
    expect(row([])).toMatchObject({ "--even-n": 1, "--even": "1.00" });
  });

  it("asks for the same room wherever a name stands in the row", () => {
    const names = ["Mit Theme-Symbolen", "Aus", "An"];
    for (const order of [names, [...names].reverse(), [names[1], names[0], names[2]]]) expect(row(order)["--even"]).toBe(nameWidth("Mit Theme-Symbolen").toFixed(2));
  });

  it("lets a longer name take two lines, but not a short one", () => {
    expect(nameWidth("Mit Theme-Symbolen")).toBe(nameWidth("Theme-Symbolen"));
    expect(nameWidth("Sehr rund")).toBeGreaterThan(nameWidth("Sehr") + nameWidth("rund"));
    expect(nameWidth("Systemüberwachung")).toBeGreaterThan(9);
    // Asked for: on one line, or on two for a name of any length.
    expect(nameWidth("Mit Theme-Symbolen", 1)).toBeGreaterThan(nameWidth("Mit Theme-Symbolen"));
    expect(nameWidth("Sehr rund", 2)).toBe(nameWidth("Sehr"));
  });
});

// The rows of apps and players: whole buttons only, and a way to every one that has no place (shelf.ts).
import { describe, expect, it } from "vitest";
import { playersRow, shelf } from "./shelf";

describe("a row of apps", () => {
  it("shows all that fit whole, else leaves the last place to “+N”", () => {
    expect([shelf(4, 368, 86), shelf(4, 367, 86), shelf(9, 368, 86), shelf(1, 40, 86)]).toEqual([4, 2, 3, 0]);
    // Not measured yet: all of them, nothing jumps in later but "+N".
    expect(shelf(9, 0, 86)).toBe(9);
  });
  it("never cuts one, at any width", () => {
    for (let room = 60; room < 1200; room += 7) for (const tile of [56, 86, 130]) for (const count of [1, 3, 4, 9]) {
      const shown = shelf(count, room, tile), places = shown + Number(shown < count);
      if (places > 1) expect(places * tile + (places - 1) * 8, `${count} of ${tile} px in ${room}`).toBeLessThanOrEqual(room + 1);
      expect(shown).toBeLessThanOrEqual(count);
    }
  });
});

describe("the row of the players", () => {
  it("keeps every name with room, then only the chosen one's, then “+N” for those without a place", () => {
    expect(playersRow([60, 60], 300)).toEqual({ short: false, bare: false, signs: 1, width: 254 });
    expect(playersRow([60, 60, 90], 260)).toEqual({ short: true, bare: false, signs: 2, width: 231 });
    expect(playersRow([60, 60, 90, 40], 260)).toEqual({ short: true, bare: false, signs: 1, width: 231 });
    for (let room = 108; room < 900; room += 5) for (const count of [2, 3, 6]) expect(playersRow(Array(count).fill(60), room).width, `${count} in ${room}`).toBeLessThanOrEqual(room);
  });
  it("gives up the last name before it leaves the row's edge (large letters in a narrow column)", () => {
    expect(playersRow([70, 60], 160)).toEqual({ short: true, bare: true, signs: 1, width: 108 });
    expect(playersRow([70, 60, 60, 60, 60], 160)).toEqual({ short: true, bare: true, signs: 1, width: 158 });
  });
  it("counts a finger's size for every button when the letters are small", () => {
    // 80 %: 48 px on the screen are 60 of these px, where the sign alone would take 50.
    expect([playersRow([60, 60, 60, 60, 60], 331).signs, playersRow([60, 60, 60, 60, 60], 331, 1.25).signs]).toEqual([4, 2]);
    for (let room = 136; room < 900; room += 5) for (const count of [2, 3, 6]) expect(playersRow(Array(count).fill(60), room, 1.25).width, `${count} in ${room}`).toBeLessThanOrEqual(room);
  });
  it("never says “+1”: the one itself takes the same place", () => {
    for (let room = 60; room < 700; room += 5) for (const count of [2, 3, 5]) expect(count - 1 - playersRow(Array(count).fill(60), room).signs, `${count} in ${room}`).not.toBe(1);
    expect(playersRow([60, 60], 150).signs).toBe(1);
  });
  it("has one name alone in any room", () => {
    expect(playersRow([200], 100)).toEqual({ short: true, bare: false, signs: 0, width: 271 });
  });
});

// Steam friends on a phone or tablet: a picture, the name and the state in words, as many whole friends as the card holds.
// (What a tap may open and the order: remote/deviceData.test.tsx, remote/deviceListDirect.test.tsx; how long names and games
// look at every size: showcase/phonefit.showcase.ts "friends:games", measured with the real layout.) Invented names.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listFit } from "./direct/FitList";
import { faceSize, friendForm, friendLook, friendSpec, type FriendWords } from "./FriendsDirect";

const plays = (name: string, game: string): FriendWords => ({ name, rest: game, plays: true }), online = (name: string): FriendWords => ({ name, rest: "Online", plays: false });

describe("a friend's place on the card", () => {
  it("shows no fewer friends on a larger card", () => {
    const shown = (count: number, width: number, height: number) => listFit({ width: width - (height <= 124 ? 20 : width < 260 ? 22 : 34), height: height - (height <= 124 ? 16 : height < 180 ? 44 : 60) }, count, friendSpec, 1, height > 124).shown;
    expect(shown(25, 336, 270)).toBe(8);
    for (const [cw, ch, cols, rows] of [[58, 56, 6, 12], [61, 47, 6, 12], [53, 41, 12, 6], [73, 60, 12, 6], [129, 94, 6, 12], [104, 107, 12, 6]]) for (const count of [1, 4, 25]) for (let w = 3; w <= cols; w++) for (let h = 2; h <= rows; h++) {
      const here = shown(count, w * cw - 12, h * ch - 12);
      expect(here).toBeGreaterThan(0);
      if (w < cols) expect(shown(count, (w + 1) * cw - 12, h * ch - 12), `${count} on ${w} × ${h}`).toBeGreaterThanOrEqual(here);
      if (h < rows) expect(shown(count, w * cw - 12, (h + 1) * ch - 12), `${count} on ${w} × ${h}`).toBeGreaterThanOrEqual(here);
    }
  });

  it("puts the name beside the picture, and below it only where the place is high and narrow", () => {
    expect(friendForm({ width: 160, height: 46 })).toBe("side");
    expect(friendForm({ width: 316, height: 204 })).toBe("side");
    expect(friendForm({ width: 143, height: 330 })).toBe("top");
    // Too low for two lines under a picture.
    expect(friendForm({ width: 80, height: 100 })).toBe("side");
  });

  it("keeps the texts of an entry inside its place, so a long game never pushes the name out", () => {
    // The texts end at their parent's height (fitList.css .fit-text); that is the place's only while each part between has it
    // or ends there.
    for (const [file, part] of [["friendsDirect", ".friend-pick"], ["gamesDirect", ".game-pick"], ["gitHubDirect", ".repo"]]) {
      const own = readFileSync(join(__dirname, `${file}.css`), "utf8").split(`\n${part} {`)[1]?.split(/[&}]/)[0];
      expect(own, part).toMatch(/[ ;](max-)?height: 100%;/);
    }
  });

  it("shows the gamepad only where it stands beside the game's words and costs none of them, before every game or none", () => {
    const signs = (width: number, height: number, ...friends: FriendWords[]) => friendLook({ width, height }, friends).sign;
    expect(signs(302, 60, plays("Kestrel", "Lantern Woods"))).toBe(true);
    expect(signs(302, 60, plays("Kestrel", "Counter-Strike 2"), online("Nova"))).toBe(true);
    // A narrow place: the first word has no room beside it, or the name takes a line more.
    expect(signs(124, 46, plays("Kestrel", "Lantern Woods"))).toBe(false);
    expect(signs(130, 200, plays("Kestrel", "Extraterrestrials"))).toBe(false);
    // One of them has no room for it.
    expect(signs(210, 48, plays("Kestrel", "Nox"))).toBe(true);
    expect(signs(210, 48, plays("Kestrel", "Nox"), plays("Nova", "The Long Road Home"))).toBe(false);
    expect(signs(302, 60, online("Nova"))).toBe(false);
  });

  it("makes the pictures of a card smaller where that keeps more words whole, never below 30 px", () => {
    const face = (width: number, height: number, ...friends: FriendWords[]) => friendLook({ width, height }, friends).face, cell = { width: 190, height: 74 };
    expect(face(cell.width, cell.height, online("Nova"))).toBe(faceSize(cell));
    const long = face(cell.width, cell.height, plays("Maximiliane von Hohenstein", "Nox"));
    expect(long).toBeLessThan(faceSize(cell));
    expect(long).toBeGreaterThanOrEqual(30);
    // A word that is cut anyway takes nothing from the picture.
    expect(face(cell.width, cell.height, plays("Nova", "Donaudampfschifffahrtsgesellschaftskapitän"))).toBe(faceSize(cell));
  });

  it("gives the picture its share and leaves the name the larger part", () => {
    for (let width = 66; width < 900; width += 23) for (let height = 44; height < 700; height += 17) {
      const cell = { width, height }, face = faceSize(cell);
      expect(face, `${width} × ${height}`).toBeGreaterThanOrEqual(30);
      if (friendForm(cell) === "top") {
        expect(face, `${width} × ${height}`).toBeLessThanOrEqual(height * .5);
        expect(face, `${width} × ${height}`).toBeLessThanOrEqual(width * .6);
      } else {
        expect(face, `${width} × ${height}`).toBeLessThanOrEqual(height);
        if (width >= 100) expect(face, `${width} × ${height}`).toBeLessThanOrEqual(width * .31);
      }
    }
  });
});

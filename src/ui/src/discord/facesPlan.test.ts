// How the people of a call share their room (facesPlan.ts): in every room of the page, the window and the cards, for 1 to 25 people
// and every text size, everybody has a place a finger hits, nothing is higher or wider than its room, and the faces are as large as
// the draft has them.
import { describe, expect, it } from "vitest";
import { facesPlan, GAP, PLACE, type FacesPlan, type Room } from "./facesPlan";

/** Half an em a letter is near enough to the real ones. */
const em = (text: string) => text.length * .54;
const names = (n: number) => Array.from({ length: n }, (_, i) => ["Du", "Alex", "Robin", "Sam", "Maximiliane-Charlotte von Hohenstein", "xX_Skyline_Drifter_Xx"][i % 6]);
const four = ["Du", "Alex", "Robin", "Sam"], widest = "für dich stumm";
const rooms: Record<string, Room> = { "PC beside a chat": { width: 590, height: 370 }, "PC": { width: 590, height: 500 }, "1024 x 600": { width: 420, height: 210 }, "1920 x 1080": { width: 980, height: 640 }, "phone": { width: 342, height: 420 }, "small phone": { width: 312, height: 300 }, "across": { width: 320, height: 270 } };
const inside = (plan: FacesPlan, room: Room, places: number) => {
  const rows = Math.ceil(places / plan.cols);
  expect(plan.cols * plan.width + (plan.cols - 1) * GAP).toBeLessThanOrEqual(room.width + .5);
  expect(rows * plan.height + (rows - 1) * plan.row).toBeLessThanOrEqual(room.height + .5);
  expect(Math.min(plan.width, plan.height)).toBeGreaterThanOrEqual(PLACE - .5);
  // What stands in one place fits it: the face with its ring, and below it the name and its line.
  expect(plan.beside ? Math.max(plan.face, plan.name * 1.22 + plan.note * 1.3) : plan.face * 1.1 + plan.name * 1.22 + plan.note * 1.3).toBeLessThanOrEqual(plan.height + .5);
};

describe("the faces of a call", () => {
  it("have a place for everybody, 1 to 25 people, in every room and text size", () => {
    for (const [at, room] of Object.entries(rooms)) for (const scale of [.8, 1, 1.4]) for (let n = 1; n <= 25; n++) {
      const plan = facesPlan(room, names(n), em, { scale, widest });
      expect([at, scale, n, plan?.shown, plan?.more]).toEqual([at, scale, n, n, 0]);
      inside(plan!, room, n);
    }
  });

  it("are as large as their room lets them be: one row beside a chat, two rows of larger ones where the room is high", () => {
    const chat = facesPlan(rooms["PC beside a chat"], four, em, { widest })!, high = facesPlan(rooms.PC, four, em, { widest })!, phone = facesPlan(rooms.phone, four, em, { widest })!;
    expect([chat.cols, high.cols, phone.cols]).toEqual([4, 2, 2]);
    expect(chat.face).toBeGreaterThan(125);
    expect(high.face).toBeGreaterThan(chat.face + 20);
    expect(phone.face).toBeGreaterThan(100);
    expect([chat.name, chat.note].every((size) => size >= 14)).toBe(true);
    // Twelve people still have faces one knows somebody by.
    expect(facesPlan(rooms["PC beside a chat"], names(12), em, { widest })!.face).toBeGreaterThan(64);
  });

  it("stand with their names beside them on a low card, and alone where there is no room for names", () => {
    expect(facesPlan({ width: 376, height: 74 }, four.slice(1), em, { widest, chip: true })).toMatchObject({ beside: true, shown: 3, more: 0 });
    expect(facesPlan({ width: 376, height: 46 }, names(7), em, { widest, chip: true })).toMatchObject({ beside: false, name: 0, shown: 7 });
  });

  it("say what a few people do in every room with the height for it, whatever the text size: larger faces alone are no reason to leave it out", () => {
    const least = "Mikro aus", tall = { ...rooms, tablet: { width: 500, height: 540 }, "600 x 1024": { width: 530, height: 430 } };
    for (const [at, room] of Object.entries(tall)) for (const scale of [.8, 1, 1.4]) for (const n of [1, 2, 4]) {
      if (room.height < 240) continue;
      const plan = facesPlan(room, names(n), em, { scale, widest, least })!;
      expect([at, scale, n, plan.note > 0]).toEqual([at, scale, n, true]);
    }
  });

  it("say a long name without its last words, and a double one as its first half, before a letter is lost", () => {
    const said = (width: number) => facesPlan({ width, height: 180 }, ["Maximiliane-Charlotte von Hohenstein"], em)!.names[0];
    expect([said(600), said(260), said(130)]).toEqual(["Maximiliane-Charlotte von Hohenstein", "Maximiliane-Charlotte", "Maximiliane"]);
  });

  it("have a line below the names only where its shortest words are whole, and „für dich stumm“ only where that is", () => {
    const least = "Mikro aus";
    for (const [at, room] of Object.entries({ ...rooms, "phone card": { width: 334, height: 176 }, "low card": { width: 376, height: 74 }, "narrow low card": { width: 300, height: 64 } })) for (const scale of [1, 1.4]) for (let n = 1; n <= 25; n++) {
      const plan = facesPlan(room, names(n), em, { scale, widest, least, chip: true })!, words = plan.beside ? plan.width - plan.face * 1.1 - 12 : plan.width;
      if (plan.note) expect(em(plan.short ? least : widest) * plan.note, `${at} text ${scale}: ${n}`).toBeLessThanOrEqual(words + .5);
      if (plan.note) expect(plan.note).toBeGreaterThanOrEqual(12);
    }
  });

  it("keep the last place of a card for “+N”, and never say more people than there are", () => {
    for (const room of [{ width: 200, height: 46 }, { width: 150, height: 150 }, { width: 376, height: 100 }]) for (let n = 1; n <= 60; n += 7) {
      const plan = facesPlan(room, names(n), em, { widest, chip: true })!;
      expect(plan.shown + plan.more).toBe(n);
      expect(plan.more).not.toBe(1);
      inside(plan, room, plan.more ? plan.shown + 1 : plan.shown);
    }
    expect(facesPlan({ width: 40, height: 40 }, four, em, { chip: true })).toBeNull();
  });

  it("scroll where a page has no room for all of them", () => {
    expect(facesPlan({ width: 200, height: 100 }, names(25), em)).toBeNull();
  });

  it("say a first name whole rather than half a long one, and “stumm” where “für dich stumm” has no room", () => {
    const plan = facesPlan({ width: 360, height: 120 }, ["Maximiliane von Hohenstein", "Alex", "Robin", "Sam"], em, { widest })!;
    expect(plan.names[0]).toBe("Maximiliane");
    expect([{ width: 300, height: 110 }, rooms.PC].map((room) => facesPlan(room, four, em, { widest })!.short)).toEqual([true, false]);
  });
});

// How "Vom Handy" divides its room (phonePlan.ts).
import { describe, expect, it } from "vitest";
import { emptyFit, cardPlan, filesPlan, noticeRows, PARTS, PHOTOS, rowsPlan, ROWS, type NoticeRow } from "./phonePlan";
import type { PhoneNotice } from "./phoneState";

let n = 0;
const from = (app: string, title: string): PhoneNotice => ({ id: `n${n++}`, app, kind: "message", title, text: "Text", at: "2026-12-28T17:00:00Z", read: false, alert: 0 });
const say = (rows: NoticeRow[]) => rows.map((row) => "rest" in row ? `rest ${row.rest}: ${row.apps.join(",")}` : `${row.notice.title}${row.more ? ` +${row.more}` : ""}`);

describe("the rows of the notifications", () => {
  const all = [from("Chat", "Familie"), from("Mail", "Rechnung"), from("Chat", "Anna"), from("Bank", "Umsatz"), from("Chat", "Ben"), from("Mail", "Angebot"), from("Kalender", "Termin")];

  it("stand together by app, the app with the newest one first", () => {
    expect(say(noticeRows(all, 7))).toEqual(["Familie", "Anna", "Ben", "Rechnung", "Angebot", "Umsatz", "Termin"]);
  });

  it("give every app a row before one has two, and say how many have none", () => {
    expect(say(noticeRows(all, 6))).toEqual(["Familie", "Anna", "Ben", "Rechnung +1", "Umsatz", "Termin"]);
    expect(say(noticeRows(all, 4))).toEqual(["Familie +2", "Rechnung +1", "Umsatz", "Termin"]);
    expect(say(noticeRows(all, 3))).toEqual(["Familie +2", "Rechnung +1", "rest 2: Bank,Kalender"]);
    expect(say(noticeRows(all, 2))).toEqual(["Familie +2", "rest 4: Mail,Bank,Kalender"]);
    expect(say(noticeRows(all, 1))).toEqual(["Familie +6"]);
    expect(noticeRows(all, 0)).toEqual([]);
    expect(noticeRows([], 3)).toEqual([]);
    // Nobody is lost, however many rows there are.
    for (let places = 1; places < 9; places++) expect(noticeRows(all, places).reduce((sum, row) => sum + ("rest" in row ? row.rest : 1 + row.more), 0)).toBe(all.length);
  });
});

const sizes: { width: number; height: number }[] = [];
for (let width = 90; width <= 1500; width += 47) for (let height = 44; height <= 900; height += 29) sizes.push({ width, height });

describe("the room of the card", () => {
  it("is used without anything leaving it", () => {
    for (const size of sizes) for (const scale of [.7, 1, 1.4]) for (const count of [1, 2, 7, 40]) {
      const rows = rowsPlan(size, count, scale), at = `${size.width}x${size.height} ${scale} ${count}`;
      expect(rows.rows * rows.height + (rows.rows - 1) * ROWS, at).toBeLessThanOrEqual(size.height + .1);
      expect(rows.shown, at).toBeLessThanOrEqual(rows.rows * rows.across);
      expect(rows.height, at).toBeGreaterThanOrEqual(43.9);
      expect(Math.min(rows.name - 13, rows.text - 12), at).toBeGreaterThanOrEqual(0);
      const files = filesPlan(size, count, count % 3, scale), down = files.photos ? Math.ceil(files.photos / files.cols) : 0;
      expect(files.cols * files.width + (files.cols - 1) * PHOTOS, at).toBeLessThanOrEqual(size.width + .1);
      if (size.height > 60) expect(down * (files.height + PHOTOS) + files.others * (files.row + 4) + files.lineHeight, at).toBeLessThanOrEqual(size.height + PHOTOS + .1);
      if (files.photos) expect(files.height, at).toBeGreaterThanOrEqual(59.9);
    }
  });

  it("shows on a larger card never less than on a smaller one", () => {
    for (const scale of [1, 1.4]) for (const count of [{ notices: 9, photos: 12, others: 4 }, { notices: 2, photos: 3, others: 0 }, { notices: 5, photos: 1, others: 1 }, { notices: 1, photos: 0, others: 3 }]) {
      const seen = new Map(sizes.map((size) => {
        const plan = cardPlan(size, { ...count, files: count.photos + count.others }, scale), { files } = plan;
        const alone = filesPlan(size, count.photos, count.others, scale);
        return [`${size.width}x${size.height}`, [plan.rows!.shown + (files ? 1 + files.photos + files.others : 0), rowsPlan(size, count.notices, scale).shown, alone.photos + alone.others]];
      }));
      for (const { width, height } of sizes) for (const [w, h] of [[width - 47, height], [width, height - 29]]) {
        const less = seen.get(`${w}x${h}`), more = seen.get(`${width}x${height}`)!;
        if (less) less.forEach((value, i) => expect(more[i], `${JSON.stringify(count)} ${width}x${height} against ${w}x${h}, ${i}`).toBeGreaterThanOrEqual(value));
      }
    }
  });
  it("looks like the accepted picture on the owner's panel", () => {
    const { way, rows, files, part } = cardPlan({ width: 592, height: 133 }, { notices: 2, files: 3, photos: 3, others: 0 }, 1);
    expect([way, part + PARTS]).toEqual(["side", expect.closeTo(231, 0)]);
    expect(rows).toMatchObject({ shown: 2, across: 1, rows: 2, lines: 1, time: true });
    expect(rows!.name).toBeGreaterThan(16);
    expect(files).toMatchObject({ photos: 3, cols: 3 });
    expect(files!.height).toBeGreaterThan(files!.width * 1.35);
    // Three photos stand beside or below each other, never two and one with a hole, wherever three have room.
    for (const { width, height } of sizes) { const { files: some, way, part } = cardPlan({ width, height }, { notices: 2, files: 3, photos: 3, others: 0 }, 1); if (some?.photos === 3 && (way === "side" ? part : width) >= 176) expect(some.cols, `${width}x${height}`).not.toBe(2); }
  });

  it("puts the parts below each other on a tall card and keeps the notifications when only one of them has room", () => {
    const three = { notices: 2, files: 3, photos: 3, others: 0 };
    expect(cardPlan({ width: 300, height: 420 }, three, 1).way).toBe("stack");
    expect(cardPlan({ width: 160, height: 60 }, three, 1)).toMatchObject({ files: null, rows: { shown: 1 } });
    // Whoever uses only one of them has the whole card for it.
    expect(cardPlan({ width: 592, height: 133 }, { ...three, notices: 0 }, 1)).toMatchObject({ rows: null, files: { photos: 3 } });
    expect(cardPlan({ width: 592, height: 133 }, { ...three, files: 0 }, 1)).toMatchObject({ files: null, rows: { shown: 2 } });
  });
});

describe("the card without content", () => {
  it("puts its sentence beside the button only where both have room, with large text too", () => {
    expect(emptyFit({ width: 342, height: 140 }, 1).beside).toBe(true);
    // A narrower card, and the same card with the largest text: the sentence lost letters there.
    expect(emptyFit({ width: 279, height: 140 }, 1).beside).toBe(false);
    expect(emptyFit({ width: 342, height: 140 }, 1.4).beside).toBe(false);
    expect(emptyFit({ width: 384, height: 140 }, 1.4).beside).toBe(false);
    expect(emptyFit({ width: 462, height: 100 }, 1.4).beside).toBe(true);
    // Small text needs no less: the button's words never get smaller than 13 px.
    expect(emptyFit({ width: 279, height: 140 }, .8).beside).toBe(false);
  });
  it("leaves the explanation out before the title loses a line", () => {
    expect(emptyFit({ width: 172, height: 110 }, 1.4).brief).toBe(true);
    expect(emptyFit({ width: 172, height: 150 }, 1.4).brief).toBe(false);
    expect(emptyFit({ width: 172, height: 110 }, 1).brief).toBe(false);
  });
  it("gives a narrow button to its words alone", () => {
    expect(emptyFit({ width: 130, height: 270 }, 1.4).tight).toBe(true);
    expect(emptyFit({ width: 172, height: 110 }, 1.4).tight).toBe(false);
    expect(emptyFit({ width: 216, height: 140 }, 1).tight).toBe(false);
  });
  it("says nothing before it is laid out", () => {
    expect(emptyFit({ width: 0, height: 0 }, 1)).toEqual({ beside: false, brief: false, tight: false });
  });
});
// How "Vom Handy" divides its room (phonePlan.ts).
import { describe, expect, it } from "vitest";
import { cardPlan, emptyPlan, filesPlan, linesOf, noticeRows, PARTS, PHOTOS, rowsPlan, ROWS, type EmptyTexts, type NoticeRow } from "./phonePlan";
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
  // About as wide as the letters of the interface; the real card asks its own font.
  const em = (text: string) => text.length * .53;
  const none = { title: "Noch kein Handy eingerichtet", detail: "Kopple dein Handy, dann kommen Fotos und Mitteilungen hierher.", button: "Handy & Tablet" };
  const off = { title: "Noch nichts vom Handy", detail: "Fotos und Dateien schickst du am Handy mit „An den PC senden“.", hint: "Mitteilungen sind noch aus. Erlaube sie beim Gerät unter „Rechte“.", button: "Handy & Tablet" };
  const quiet = { title: off.title, detail: off.detail }, every: EmptyTexts[] = [none, off, quiet];
  const said = (plan: { title: boolean; detail: boolean; hint: boolean }) => Number(plan.title) + Number(plan.detail) + Number(plan.hint);
  const widths = [84, 100, 118, 135, 165, 200, 230, 280, 340, 400, 520, 760, 1480], heights = [60, 84, 96, 110, 130, 150, 190, 240, 330, 560];

  it("never breaks a word", () => {
    expect([linesOf("ein zwei drei", 10, 100, em), linesOf("ein zwei drei", 10, 45, em), linesOf("Donaudampfschiff", 10, 45, em)]).toEqual([1, 2, Infinity]);
  });

  it.each([1, 1.2, 1.4, .8])("says as much as fits and never more, and never less on a larger card (text %s)", (scale) => {
    for (const says of every) for (const [i, width] of widths.entries()) for (const [k, height] of heights.entries()) {
      const plan = emptyPlan({ width, height }, says, scale, em), at = `${says.title} ${width}x${height}`;
      const { button, hint } = says, wide = button ? em(button) * plan.letters + 28 + (plan.sign ? plan.letters * 1.15 + 8 : 0) : 0;
      const room = plan.beside ? width - wide - 16 : width;
      const texts: [string, number, number][] = [];
      if (plan.title) texts.push([says.title, plan.name, 1.22]);
      if (plan.detail) texts.push([says.detail, plan.text, 1.36]);
      if (plan.hint && hint) texts.push([hint, plan.text, 1.36]);
      const high = texts.reduce((sum, [text, px, line], n) => sum + linesOf(text, px, room, em) * px * line + (n ? 4 : 0), 0) + (plan.icon && plan.icon + 8);
      expect(plan.beside || !button || !texts.length ? high : high + 10 + 44, at).toBeLessThanOrEqual(height + .5);
      if (i) expect(said(plan), `${at} beside a narrower one`).toBeGreaterThanOrEqual(said(emptyPlan({ width: widths[i - 1], height }, says, scale, em)));
      if (k) expect(said(plan), `${at} beside a lower one`).toBeGreaterThanOrEqual(said(emptyPlan({ width, height: heights[k - 1] }, says, scale, em)));
      expect(Math.min(plan.name, plan.letters)).toBeGreaterThanOrEqual(13);
      expect(plan.text).toBeGreaterThanOrEqual(12);
    }
  });

  it("takes smaller letters before a title or the button's words need three lines", () => {
    for (const height of [150, 200, 330, 560]) {
      const narrow = emptyPlan({ width: 100, height }, off, 1, em), wider = emptyPlan({ width: 165, height }, none, 1, em);
      expect([linesOf(off.title, narrow.name, 100, em), linesOf(off.button, narrow.letters, 72, em)], `${height}`).toEqual([2, 2]);
      expect(linesOf(none.title, wider.name, 165, em), `${height}`).toBe(2);
    }
  });

  it("has the title and the sentence on low cards, too, not only the button", () => {
    // The smallest windows: cards of 116 px height without a title bar.
    for (const width of [165, 230, 300, 360, 750]) expect(emptyPlan({ width, height: 100 }, none, 1, em).title, `${width}`).toBe(true);
    for (const width of [300, 360, 750]) expect(emptyPlan({ width, height: 100 }, none, 1, em).detail, `${width}`).toBe(true);
    expect(emptyPlan({ width: 750, height: 60 }, none, 1, em)).toMatchObject({ title: true, detail: true, beside: true });
  });
});

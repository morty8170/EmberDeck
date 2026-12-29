import { describe, expect, it } from "vitest";
import { cardNeeds, liesFlat, onScreen, placeCard, ringAround, scrollBlock, stepEntry, visibleRect } from "./onboarding/Tour";
import { chapterById, stageDevice } from "./onboarding/tourChapters";
import { hasNewsTour, newsTour, newsVersions } from "./onboarding/newsTour";

describe("tour: stepping back into the previous chapter", () => {
  it("restores the state its last step needs (back from Appearance into edit mode)", () => {
    const edit = chapterById("edit")!;
    const last = edit.steps.length - 1;
    // Normal forward step without its own action: nothing happens.
    expect(stepEntry(edit, last, false)).toBeUndefined();
    // Back from "Aussehen": the chapter's exit (leave edit mode) already ran, so its last "enter" is caught up.
    expect(stepEntry(edit, last, true)).toBe("edit");
    // A step with its own action always uses it.
    expect(stepEntry(edit, 0, true)).toBe("edit");
  });
});

describe("tour card always reachable (0.25.1)", () => {
  const vw = 1266, vh = 746, cardW = 440, cardH = 260;
  const inside = (p: { left: number; top: number }) => {
    expect(p.left).toBeGreaterThanOrEqual(16); expect(p.left + cardW).toBeLessThanOrEqual(vw - 16);
    expect(p.top).toBeGreaterThanOrEqual(16); expect(p.top + cardH).toBeLessThanOrEqual(vh - 16);
  };
  it("treats a target scrolled out of the window as missing", () => {
    // "Hilfe & Info" below the fold of the settings list: the cause of the full-screen shade.
    expect(onScreen({ x: 40, y: 1000, w: 210, h: 56 }, vw, vh)).toBeNull();
    expect(onScreen({ x: 40, y: -300, w: 210, h: 56 }, vw, vh)).toBeNull();
    expect(onScreen({ x: 40, y: 700, w: 210, h: 56 }, vw, vh)).not.toBeNull(); // partly visible still counts
    expect(onScreen(null, vw, vh)).toBeNull();
  });
  it("keeps the card inside the window wherever the target is", () => {
    for (const rect of [null, { x: 40, y: 1000, w: 210, h: 56 }, { x: 40, y: 600, w: 210, h: 56 }, { x: 1200, y: 20, w: 60, h: 40 },
      { x: 0, y: 0, w: vw, h: vh }, { x: -500, y: 300, w: 100, h: 50 }])
      inside(placeCard(rect, vw, vh, cardW, cardH));
  });
  it("still prefers the place below, then above the target", () => {
    expect(placeCard({ x: 100, y: 100, w: 200, h: 50 }, vw, vh, cardW, cardH).top).toBe(162);
    expect(placeCard({ x: 100, y: 600, w: 200, h: 50 }, vw, vh, cardW, cardH).top).toBe(600 - 12 - cardH);
  });
  it("goes beside a tall target instead of covering it (0.26 tour: the settings' side list)", () => {
    const side = { x: 32, y: 124, w: 256, h: 580 };
    const p = placeCard(side, vw, vh, cardW, cardH);
    expect(p.left).toBe(side.x + side.w + 12);
    inside(p);
    // A tall list on the right: the card goes to its left; a target filling the window still takes the card inside.
    expect(placeCard({ x: 900, y: 124, w: 300, h: 580 }, vw, vh, cardW, cardH).left).toBe(900 - 12 - cardW);
    expect(placeCard({ x: 0, y: 0, w: vw, h: vh }, vw, vh, cardW, cardH).top).toBe(vh - cardH - 24);
  });
});

// Measured in the final check of the 0.31 tour with demo data (device centre with a paired phone): the sections
// "Rechte" and "Anzeige" are taller than the side panel they scroll in.
describe("tall targets in a scroll box (0.31 tour)", () => {
  it("scrolls a target taller than its box to the box's top, everything else the shortest way", () => {
    // "Anzeige" 1241 px in a side panel showing 408 px: "nearest" lined up its bottom edge, the heading was at y = -560.
    expect(scrollBlock(1241, 408)).toBe("start");
    expect(scrollBlock(408, 408)).toBe("nearest");
    expect(scrollBlock(56, 408)).toBe("nearest"); // a settings entry, as before
  });
  it("highlights only the part its scroll box shows", () => {
    const sidePanel = { x: 811, y: 273, w: 425, h: 408 };
    expect(visibleRect({ x: 819, y: 273, w: 409, h: 1241 }, [sidePanel])).toEqual({ x: 819, y: 273, w: 409, h: 408 });
    expect(visibleRect({ x: 819, y: 273, w: 409, h: 1241 }, [sidePanel, { x: 0, y: 300, w: 1280, h: 100 }])).toEqual({ x: 819, y: 300, w: 409, h: 100 });
    expect(visibleRect({ x: 819, y: 700, w: 409, h: 200 }, [sidePanel])).toBeNull(); // scrolled out of its box
    expect(visibleRect({ x: 40, y: 50, w: 100, h: 20 }, [])).toEqual({ x: 40, y: 50, w: 100, h: 20 });
  });
  it("keeps the card off the target where the window allows, also when no side has full room (800 × 480)", () => {
    // "Rechte" shows 157 px at the bottom of a small window: the card went inside it and covered 60 %.
    const vw = 800, vh = 480, cardW = 440, cardH = 282;
    const rights = { x: 17, y: 292, w: 755, h: 173 }; // the visible part with the ring's padding
    const p = placeCard(rights, vw, vh, cardW, cardH);
    expect(p.top).toBe(16);
    expect(p.top + cardH - rights.y).toBeLessThanOrEqual(6); // at most the ring's edge
    expect(p.top + cardH).toBeLessThanOrEqual(vh - 16);
    // A target filling the window keeps the card inside it at the bottom; the dashboard above the dock covers less.
    expect(placeCard({ x: 0, y: 0, w: vw, h: vh }, vw, vh, cardW, cardH).top).toBe(vh - cardH - 24);
    const dashboard = { x: 0, y: 0, w: vw, h: 400 };
    const d = placeCard(dashboard, vw, vh, cardW, cardH);
    expect(Math.min(d.top + cardH, 400) - d.top).toBeLessThan(cardH); // part of the card sits below it
    expect(d.top + cardH).toBeLessThanOrEqual(vh - 16);
  });
});

// Measured with demo data at 800 × 480: the ring around a step's control, and the card's height when it lies flat.
describe("a control that leaves a small window no room (0.35 news)", () => {
  const vw = 800, vh = 480, cardH = 116, cardW = vw - 32;
  const designs = { x: 20, y: 132, w: 748, h: 247 }, overview = { x: 20, y: 62, w: 748, h: 414 };
  it("lays the card flat, off the control or over less of it", () => {
    expect([liesFlat(designs, vw, vh), liesFlat(overview, vw, vh)]).toEqual([true, true]);
    expect(placeCard(designs, vw, vh, cardW, cardH)).toEqual({ left: 16, top: 16, width: cardW });
    expect(16 + cardH).toBeLessThanOrEqual(designs.y);
    // The settings' overview fills the window: the card lies over its first row, not over a third of it.
    expect(placeCard(overview, vw, vh, cardW, cardH).top + cardH - overview.y).toBeLessThanOrEqual(70);
  });
  it("only there: with room above, below or beside the control, and in larger windows, the card stays as it is", () => {
    for (const ring of [{ x: 162, y: 76, w: 145, h: 60 }, { x: 146, y: 196, w: 60, h: 60 }, { x: 17, y: 292, w: 755, h: 173 }, { x: 8, y: 56, w: 262, h: 420 }])
      expect(liesFlat(ring, vw, vh)).toBe(false);
    expect(liesFlat({ x: 0, y: 0, w: 1540, h: 640 }, 1540, 720)).toBe(false);
    expect(liesFlat({ x: 340, y: 92, w: 660, h: 283 }, 1024, 600)).toBe(false); // the settings' side list leaves 340 px
    expect(liesFlat({ x: 20, y: 92, w: 980, h: 283 }, 1024, 600)).toBe(true);
  });
  it("stands beside a tall control in the room there is, narrower if need be", () => {
    const list = { x: 8, y: 56, w: 262, h: 420 };
    expect(placeCard(list, vw, vh, 560, 230)).toEqual({ left: 282, top: 151, width: 502 });
    expect(placeCard({ ...list, x: 530 }, vw, vh, 560, 230)).toEqual({ left: 16, top: 151, width: 502 });
    // Too narrow to read on either side: over the control's edge as before.
    expect(placeCard({ x: 250, y: 56, w: 300, h: 420 }, vw, vh, 560, 230).width).toBe(560);
  });
});

// Measured with demo data in the window "Handy & Tablet": the ring around each step's control, and the device on the stage.
describe("the card beside the device a step is about (0.35 tour)", () => {
  interface Box { x: number; y: number; w: number; h: number }
  const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
  const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const windows = {
    "1540 × 720": { vw: 1540, vh: 720, cardW: 440, device: box(933, 74, 267, 562), rings: {
      devices: box(8, 4, 483, 59), widgets: box(8, 54, 720, 658), tools: box(1079, 662, 453, 35), sides: box(730, 643, 353, 73), pages: box(1404, 54, 128, 604), rights: box(60, 263, 617, 412) } },
    "800 × 480": { vw: 800, vh: 480, cardW: 560, device: box(408, 65, 163, 344), rings: {
      devices: box(4, 4, 249, 53), widgets: box(4, 46, 276, 430), tools: box(484, 431, 312, 34), sides: box(274, 414, 218, 62), pages: box(700, 46, 96, 384), rights: box(8, 56, 262, 420), "nothing paired": box(8, 54, 276, 236) } },
  };
  it.each(Object.entries(windows))("covers neither the control nor the device in a window of %s", (_size, { vw, vh, cardW, device, rings }) => {
    for (const [name, ring] of Object.entries(rings)) for (const cardH of [180, 280, 350]) {
      const { left, top, width } = placeCard(ring, vw, vh, cardW, cardH, device), card = box(left, top, width, cardH);
      expect([name, cardH, meet(card, ring), meet(card, device)]).toEqual([name, cardH, false, false]);
      expect(left).toBeGreaterThanOrEqual(16); expect(left + width).toBeLessThanOrEqual(vw - 16);
      expect(top).toBeGreaterThanOrEqual(16); expect(top + cardH).toBeLessThanOrEqual(vh - 16);
      expect(width).toBeGreaterThanOrEqual(184); // both buttons
    }
  });
  it("goes rather a little further than into a narrow gap", () => {
    // 232 px between the settings and the device, 312 px behind it.
    const { vw, vh, cardW, device, rings } = windows["1540 × 720"];
    expect(placeCard(rings.rights, vw, vh, cardW, 280, device)).toMatchObject({ left: 1212, width: 312 });
  });
  it("does not squeeze a long text into the narrow strip behind the device", () => {
    const { vw, vh, cardW, device, rings } = windows["800 × 480"];
    expect(placeCard(rings.rights, vw, vh, cardW, 270, device)).toMatchObject({ left: 583, width: 201 });
    // The steps of 0.31 have up to 270 characters: 201 px wide, their end was out of sight.
    expect(placeCard(rings.rights, vw, vh, cardW, 270, device, 300)).toMatchObject({ left: 282, width: 502 });
  });
  it("knows from a step's words how much room they need, also in large print, and leaves the control free (0.36 news)", () => {
    // "Fotos und Mitteilungen vom Handy": its words, and the ring, the device and the card's real height as measured.
    const title = "Fotos und Mitteilungen vom Handy", text = "x".repeat(168);
    const { vw, vh, cardW, device, rings } = windows["800 × 480"];
    expect(cardNeeds(title, text, 1.06, vh).least).toBe(184); // it reads well behind the device …
    const large = cardNeeds(title, text, 1.484, vh); // … but not at 140 %: its end was out of sight
    expect(placeCard(rings.rights, vw, vh, cardW, 448, device, large.least, large.room)).toMatchObject({ left: 282, width: 502 });
    // 1920 × 1080: above and below the rights is room for three lines, not for these. The card stood over them.
    for (const [ring, cardH, scale] of [[box(70, 283, 617, 412), 391, 1.4], [box(30, 333, 698, 505), 587, 1.95]] as const) {
      const needs = cardNeeds(title, text, scale, 1080), at = placeCard(ring, 1920, 1080, 440, cardH, box(1050, 99, 417, 876), needs.least, needs.room), card = box(at.left, at.top, at.width, cardH);
      expect(Math.abs(needs.room - 28 - cardH), "the height it reckons with").toBeLessThan(40);
      expect([meet(card, ring), meet(card, box(1050, 99, 417, 876))], String(scale)).toEqual([false, false]);
    }
  });
  it("stands as without the device where neither side of it has room", () => {
    const ring = box(20, 400, 200, 60), device = box(190, 40, 220, 340);
    expect(placeCard(ring, 600, 480, 440, 200, device)).toEqual(placeCard(ring, 600, 480, 440, 200));
  });
  it("keeps the ring whole inside the window", () => {
    expect(ringAround(box(0, 54, 272, 426), 800, 480)).toEqual(box(4, 46, 276, 430));
    expect(ringAround(box(300, 200, 100, 40), 800, 480)).toEqual(box(292, 192, 116, 56));
  });
  it("leaves the device in sight in every step of the chapter", () => {
    expect(chapterById("devices")!.steps.map((step) => step.also)).toEqual(Array(6).fill(stageDevice));
  });
});

describe("0.25.1 repeats the 0.25 tour", () => {
  it("offers the 0.25 steps in 0.25.1, also after the 0.25.0 notes were seen", () => {
    expect(hasNewsTour("0.25.1")).toBe(true);
    const fresh = newsTour(undefined, "0.25.1")!;
    expect(fresh.steps.map((s) => s.title)).toEqual(newsTour(undefined, "0.25.0")!.steps.map((s) => s.title));
    expect(newsTour("0.25.0", "0.25.1")!.steps.length).toBe(fresh.steps.length);
  });
  it("keeps the 0.25 tour in Hilfe & Info for 0.25.2, without offering it again after 0.25.1", () => {
    expect(hasNewsTour("0.25.2")).toBe(true);
    expect(newsTour(undefined, "0.25.2")!.steps.length).toBe(newsTour(undefined, "0.25.1")!.steps.length);
    expect(newsTour("0.25.1", "0.25.2")).toBeNull();
    expect(hasNewsTour("0.99.0")).toBe(false); // a new minor version without a tour has none
  });
  it("shows every step once when updating across several versions", () => {
    expect(newsVersions("0.24.0", "0.25.1")).toEqual(["0.25.0", "0.25.1"]);
    const steps = newsTour("0.23.0", "0.25.1")!.steps;
    const titles = steps.map((s) => s.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(steps.at(-1)!.enter).toBe("settings-help"); // "Später noch einmal" only once, at the end
  });
});

describe("the 0.26 tour, offered by the next version (Discord bug thread: 0.26.0 had none)", () => {
  const titles = (seen: string | undefined, current: string) => newsTour(seen, current)?.steps.map((s) => s.title) ?? [];
  const tour026 = titles(undefined, "0.26.0");
  it("is short and points every step at a control, ending with Später noch einmal", () => {
    const steps = newsTour(undefined, "0.26.0")!.steps;
    expect(steps.length).toBeGreaterThanOrEqual(6);
    expect(steps.length).toBeLessThanOrEqual(8);
    expect(steps.every((s) => s.target?.startsWith("[data-tour="))).toBe(true);
    expect(steps.at(-1)!.title).toBe("Später noch einmal");
  });
  it("comes after an update from 0.26.0 or older to the next patch or minor version", () => {
    expect(titles("0.26.0", "0.26.1")).toEqual(tour026);
    expect(titles("0.25.2", "0.26.1")).toEqual(tour026); // 0.26.0 and 0.26.1 share the steps: each shown once
    // Straight to 0.27: the 0.26 steps, then the one of 0.27, and "Später noch einmal" once at the end.
    expect(titles("0.26.0", "0.27.0")).toEqual([...tour026.slice(0, -1), "Problem melden", "Später noch einmal"]);
    expect(newsTour("0.26.1", "0.26.2")).toBeNull(); // only once
  });
  it("stays in Hilfe & Info for 0.26.x", () => {
    expect(hasNewsTour("0.26.1")).toBe(true);
    expect(hasNewsTour("0.26.3")).toBe(true);
    expect(titles(undefined, "0.26.3")).toEqual(tour026);
  });
  it("keeps the closing step once and last after skipped versions, behind the 0.26 removal step", () => {
    const steps = newsTour("0.24.0", "0.26.1")!.steps;
    const list = steps.map((s) => s.title);
    expect(new Set(list).size).toBe(list.length);
    expect(list.filter((title) => title === "Später noch einmal")).toHaveLength(1);
    expect(list.at(-1)).toBe("Später noch einmal");
    expect(list.at(-2)).toBe("EmberDeck vollständig entfernen");
  });
});

describe("the 0.27 tour (the new section Problem melden)", () => {
  const titles = (seen: string | undefined, current: string) => newsTour(seen, current)?.steps.map((s) => s.title) ?? [];
  it("points at the section's entry in the settings and ends with Später noch einmal", () => {
    const steps = newsTour("0.26.1", "0.27.0")!.steps;
    expect(steps.map((s) => s.title)).toEqual(["Problem melden", "Später noch einmal"]);
    expect(steps[0]).toMatchObject({ enter: "settings-report", target: '[data-tour="settings-tab-report"]' });
  });
  it("stays in Hilfe & Info for 0.27.x and comes only once", () => {
    expect(hasNewsTour("0.27.2")).toBe(true);
    expect(titles(undefined, "0.27.2")).toEqual(["Problem melden", "Später noch einmal"]);
    expect(newsTour("0.27.0", "0.27.1")).toBeNull();
  });
});

describe("the 0.28 tour (phone and tablet, Anzeige & Geräte, the volume tile)", () => {
  const titles = (seen: string | undefined, current: string) => newsTour(seen, current)?.steps.map((s) => s.title) ?? [];
  it("shows the settings areas first and ends with Später noch einmal", () => {
    const steps = newsTour("0.27.0", "0.28.0")!.steps;
    expect(steps.map((s) => s.title)).toEqual(["Handy & Tablet (optional)", "Anzeige & Geräte", "Lautstärke auf der Kachel", "Später noch einmal"]);
    expect(steps[0]).toMatchObject({ enter: "settings-remote", target: '[data-tour="settings-tab-remote"]' });
    expect(steps[1]).toMatchObject({ enter: "settings-display", target: '[data-tour="settings-tab-display"]' });
    // The card about phone and tablet offers the setup after the tour; the step only names it.
    expect(steps[0].text).toContain("Neu: EmberDeck auf Handy oder Tablet");
    expect(steps[0].text).toContain("unverschlüsselt");
  });
  it("follows the 0.27 tour after a skipped version and stays in Hilfe & Info for 0.28.x", () => {
    expect(titles("0.26.1", "0.28.0")).toEqual(["Problem melden", "Handy & Tablet (optional)", "Anzeige & Geräte", "Lautstärke auf der Kachel", "Später noch einmal"]);
    expect(hasNewsTour("0.28.1")).toBe(true);
    expect(newsTour("0.28.0", "0.28.1")).toBeNull();
  });
});

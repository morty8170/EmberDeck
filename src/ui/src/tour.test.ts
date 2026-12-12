import { describe, expect, it } from "vitest";
import { onScreen, placeCard, stepEntry } from "./onboarding/Tour";
import { chapterById } from "./onboarding/tourChapters";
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
    expect(hasNewsTour("0.26.0")).toBe(false); // a new minor version without a tour has none
  });
  it("shows every step once when updating across several versions", () => {
    expect(newsVersions("0.24.0", "0.25.1")).toEqual(["0.25.0", "0.25.1"]);
    const steps = newsTour("0.23.0", "0.25.1")!.steps;
    const titles = steps.map((s) => s.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(steps.at(-1)!.enter).toBe("settings-help"); // "Später noch einmal" only once, at the end
  });
});

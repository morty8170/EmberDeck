// The player as a page from the smallest panel to a large one, on phones and tablets both ways, and in a window: every part stands
// inside, buttons can be hit, the record stays worth looking at, and what is left out has another way.
import { describe, expect, it } from "vitest";
import { artistSize, OUT_NAMED, pageScale, rows, stagePlan, titleSize, wordsHeight, type StagePlan, type StageRoom, type StageWants } from "./stagePlan";

/** The room of the page (without the menu bar) on the screens it is made for, at the usual text size. */
const screens: Record<string, StageRoom> = {
  "PC 1280x800": { width: 1256, height: 690 }, "PC 800x480": { width: 784, height: 394 }, "PC 1024x600": { width: 1004, height: 505 }, "PC 1540x720": { width: 1516, height: 616 },
  "PC 1920x480": { width: 1896, height: 394 }, "PC 1920x1080": { width: 1890, height: 950 }, "PC 480x800": { width: 460, height: 706 }, "PC 480x1920": { width: 460, height: 1826 }, "PC 600x1024": { width: 580, height: 930 }, "PC 800x1280": { width: 776, height: 1186 }, "PC 1080x1920": { width: 1050, height: 1790 },
  "phone upright": { width: 366, height: 716 }, "phone upright in a browser": { width: 340, height: 520 }, "phone across": { width: 708, height: 316 }, "phone across in a browser": { width: 620, height: 268 },
  // (A phone draws a little larger by itself: 740 x 360 in these px.)
  "small phone across, large text": { width: 634, height: 278, target: 43.2 },
  "tablet across": { width: 1156, height: 724 }, "tablet upright": { width: 796, height: 1084 }, window: { width: 680, height: 470 }, "window on 1920x480": { width: 980, height: 350 }, "window upright": { width: 456, height: 670 }, "high window": { width: 776, height: 900 }, sheet: { width: 358, height: 600 }, "sheet across": { width: 750, height: 318 }, "small sheet across": { width: 716, height: 300 },
};
const wants: StageWants[] = [true, false].flatMap((live) => [true, false].flatMap((screen) => [true, false].flatMap((next) => [280, 0].map((apps) => ({ live, screen: live && screen, next: live && next, apps })))));
/** How high the column with title and buttons gets, and for "tall" the whole page. */
function high(plan: StagePlan, { screen }: StageWants, target: number) {
  const { look, gap } = plan, { head, volume, next, ...both } = rows(target, plan.tight), apps = plan.apps ? both[plan.apps] : 0, title = head + wordsHeight(plan) + plan.play + (plan.tight ? .7 * gap - 6 : 2 * gap);
  if (look === "tall") return title + (screen ? plan.plate * 9 / 16 + 48 + gap + (plan.row ? target + gap : 0) : plan.plate) + volume + (plan.next ? next + 60 * (plan.queue - 1) + gap : 0) + (apps ? apps + gap : 0) + 2 * gap;
  if (look === "bar") return title + (plan.beside ? 0 : volume + gap);
  return title + volume + gap + (plan.next ? next + (look === "small" ? 0 : 12) + gap : 0) + (apps ? apps + gap : 0);
}
const each = (test: (plan: StagePlan, room: Required<StageRoom>, want: StageWants, at: string) => void) => {
  for (const [name, room] of Object.entries(screens)) for (const scale of [.8, 1, 1.2, 1.4]) for (const want of wants) {
    const scaled = { width: room.width / scale, height: room.height / scale, target: 48 / scale };
    test(stagePlan(scaled, want), scaled, want, `${name} at ${scale * 100} % ${JSON.stringify(want)}`);
  }
};

describe("stagePlan", () => {
  it("stands inside its page on every screen and at every text size", () => {
    each((plan, room, want, at) => {
      // (A phone held sideways in a browser at 140 % is lower than head, title and play need: what scrolls there is the page.)
      if (room.height < 230) return;
      expect(high(plan, want, room.target), at).toBeLessThanOrEqual(room.height - 2 * plan.pad + 1.5);
      const across = plan.look === "tall" ? plan.plate : plan.plate + plan.text + (plan.column ? plan.column + 2 * plan.gap : 0) + 2 * plan.gap;
      expect(across, at).toBeLessThanOrEqual(room.width - 2 * plan.pad + 1.5);
    });
  });

  it("has buttons one can hit in the row they stand in, and letters one can read", () => {
    each((plan, { target }, { live }, at) => {
      expect(Math.min(plan.key, plan.play), at).toBeGreaterThanOrEqual(target);
      expect(plan.corner, at).toBeGreaterThanOrEqual(Math.min(target, 48));
      if (live) expect(4 * plan.key + plan.play, at).toBeLessThanOrEqual(plan.text + 1);
      expect(plan.title, at).toBeGreaterThanOrEqual(18);
      expect(artistSize(plan.title), at).toBeGreaterThanOrEqual(15);
    });
  });

  it("looks as drawn on the screens of the design", () => {
    const all = { live: true, next: true, apps: 280 };
    expect(stagePlan(screens["PC 1280x800"]!, all)).toMatchObject({ look: "wide", next: true, nextBy: true, apps: "signs", clock: true, lines: 2 });
    // Nothing else to open: room for the album as well.
    expect(stagePlan(screens["PC 1280x800"]!, { ...all, apps: 0 })).toMatchObject({ clock: true, album: true });
    expect(stagePlan(screens["PC 1280x800"]!, all).plate).toBeGreaterThan(580);
    expect(stagePlan(screens["PC 800x480"]!, all)).toMatchObject({ look: "small", next: true, nextBy: false, apps: null, lines: 2 });
    expect(stagePlan(screens["PC 800x480"]!, all).plate).toBeGreaterThan(340);
    expect(stagePlan(screens["PC 1920x480"]!, all)).toMatchObject({ look: "bar", next: true, apps: "named", clock: true, beside: true });
    // At 140 % the fader beside the buttons is no wider than they are, either.
    const large = stagePlan({ width: 1896 / 1.4, height: 394 / 1.4, target: 48 / 1.4 }, all);
    expect([large.beside, large.loud - large.out - 12 <= 3 * large.key + large.play + 2.8 * large.gap + 29]).toEqual([true, true]);
    expect(stagePlan(screens["phone upright"]!, all)).toMatchObject({ look: "tall", next: true, apps: null });
    expect(stagePlan(screens["phone upright"]!, all).plate).toBeGreaterThan(265);
    expect(stagePlan(screens["phone across"]!, all)).toMatchObject({ look: "small", next: true, apps: null });
    expect(stagePlan(screens["tablet across"]!, all)).toMatchObject({ look: "wide", apps: "named", next: true });
    // Nothing plays: there is room for the apps on a phone, too.
    expect(stagePlan(screens["phone upright"]!, { live: false, apps: 280 })).toMatchObject({ apps: "named", clock: false });
  });

  it("keeps the volume a small thing: one low row, its fader never wider than the buttons above it, the output's name beside it", () => {
    each((plan, room, _, at) => {
      const { volume } = rows(room.target, plan.tight), buttons = plan.look === "tall" ? plan.text : 3 * plan.key + plan.play + 2.8 * plan.gap + 28;
      // 48 to 56 px high at the usual text size, and never less than a finger.
      expect(volume, at).toBeGreaterThanOrEqual(room.target);
      expect(volume, at).toBeLessThanOrEqual(Math.max(room.target, 56));
      expect(plan.loud - plan.out - 12, at).toBeLessThanOrEqual(Math.max(buttons, 232) + 1);
      expect(plan.loud, at).toBeLessThanOrEqual(plan.text + 1);
      // Room enough to pull: 130 px on the screen at least.
      if (room.height >= 230) expect((plan.loud - plan.out - 12) * 48 / room.target, at).toBeGreaterThanOrEqual(130);
      expect(plan.out, at).toBeGreaterThanOrEqual(plan.loud < 225 ? room.target : OUT_NAMED);
    });
  });

  it("leaves a long title two lines beside the apps, in letters a little smaller, before the apps cost it one", () => {
    // 1024 x 600 as the page really is (menu bar and edges taken off).
    const room = { width: 996, height: 496 }, plan = stagePlan(room, { live: true, next: true, apps: 280 });
    expect(plan).toMatchObject({ look: "small", next: true, apps: "signs", lines: 2 });
    expect(plan.title).toBeGreaterThanOrEqual(28);
    for (let height = 400; height < 760; height += 4) { const at = stagePlan({ width: 990, height }, { live: true, next: true, apps: 280 }); if (at.apps) expect(at.lines, `${height}`).toBeGreaterThanOrEqual(2); }
  });

  it("moves its rows closer together on a very low screen before the next title goes", () => {
    const all = { live: true, next: true, apps: 280 };
    for (const name of ["phone across", "sheet across", "small sheet across", "small phone across, large text"]) expect(stagePlan(screens[name]!, all), name).toMatchObject({ look: "small", next: true, tight: true, apps: null });
    expect(stagePlan(screens["PC 800x480"]!, all).tight).toBe(false);
  });

  it("fills a very high page with the titles that come next, and never at the cost of the record", () => {
    const all = { live: true, next: true, apps: 280 }, { queue, plate } = stagePlan(screens["PC 480x1920"]!, all);
    expect([queue, plate > 400]).toEqual([8, true]);
    for (const name of ["phone upright", "PC 480x800", "tablet upright", "sheet"]) expect(stagePlan(screens[name]!, all).queue, name).toBeLessThanOrEqual(2);
    expect(stagePlan(screens["PC 480x1920"]!, { live: true }).queue).toBe(1);
  });

  it("keeps the corner buttons off the cover", () => {
    // (Upright the record stands in the middle of a wider row, so its corners are further out.)
    each((plan, room, want, at) => {
      if (plan.look === "tall" || want.screen || room.height < 290) return;
      expect(Math.SQRT2 * (plan.plate / 2 - plan.corner), at).toBeGreaterThanOrEqual(.397 * plan.plate - 4);
    });
  });

  it("names the apps only where their names have room", () => {
    const all = { live: true, next: true };
    expect(stagePlan({ width: 1100, height: 760 }, { ...all, apps: 280 }).apps).toBe("named");
    expect(stagePlan({ width: 1100, height: 760 }, { ...all, apps: 480 }).apps).toBe("signs");
    // Nor do they cost a long title its second line, or the time.
    expect(stagePlan({ width: 1100, height: 760 }, { ...all, apps: 280 })).toMatchObject({ lines: 2, clock: true });
  });

  it("gives up the apps' names, then the apps, then the next title, before the title is cut", () => {
    const all = { live: true, next: true, apps: 280 }, order = ["named", "signs", null];
    let before = 0, was = "wide";
    for (let height = 880; height >= 270; height -= 10) {
      const { apps, next, look } = stagePlan({ width: 990, height }, all), now = order.indexOf(apps);
      // (The low look has smaller letters, so it begins anew.)
      if (look !== was) { was = look; before = 0; }
      expect(now, `${height}`).toBeGreaterThanOrEqual(before);
      if (!next) expect(apps, `${height}`).toBeNull();
      before = now;
    }
  });

  it("grows as a whole on a large screen, and never shrinks below its drawing", () => {
    expect(["PC 1280x800", "PC 800x480", "PC 1920x480", "phone upright", "tablet upright", "window"].map((name) => pageScale(screens[name]!) <= 1.05)).toEqual(Array(6).fill(true));
    expect(pageScale(screens["PC 1920x1080"]!)).toBeGreaterThan(1.3);
    expect(pageScale(screens["PC 1080x1920"]!)).toBeGreaterThan(1.2);
    expect(pageScale({ width: 5000, height: 3000 })).toBe(1.8);
    expect(pageScale({ width: 0, height: 0 })).toBe(1);
  });

  it("writes a title on as few lines as leave it large, and a very long one on all of them", () => {
    const plan = { title: 50, lines: 3 as const, text: 400 };
    expect(titleSize(plan, () => 5)).toBe(50);
    // Twelve em on one line: 33 px, still large enough; twenty: two lines of ten.
    expect(titleSize(plan, (lines) => 12 / lines)).toBeCloseTo(33.3, 1);
    expect(titleSize(plan, (lines) => 20 / lines)).toBe(40);
    expect(titleSize(plan, (lines) => 60 / lines)).toBe(20);
    expect(titleSize(plan, () => 90)).toBe(18);
  });

  it("has a usual size before it is measured", () => {
    expect(stagePlan({ width: 0, height: 0 }, { live: true })).toEqual(stagePlan({ width: 1240, height: 680 }, { live: true }));
  });
});

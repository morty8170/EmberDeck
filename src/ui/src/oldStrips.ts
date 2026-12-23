// Own device pages built upright before 0.35: every card added there got the smallest landscape size, one beside the
// other in the top left corner, however large it was made upright. Turned, such a page showed a strip of tiny cards. The
// update lets exactly these pages arrange their turned side from the upright one (profile.ts, migration 10; Page.follow)
// and remembers the old places (DeviceLayout.widened), so the studio can say it and put them back (devices/widened.ts).
// Afterwards nothing corrects a page any more: what is stored is what is shown, also a strip somebody builds on purpose.
// Part of the profile's loading, so kept small.
import { rasterStepOf } from "./deviceLayouts";
import { boxesOf, letFollow } from "./devices/layout/follow";
import { samePlace } from "./devices/layout/reflow";
import { unitOf } from "./gridUnit";
import type { DeviceLayout, Page, Profile, Widget, WidgetKind } from "./types";

type Cells = { x: number; y: number; w: number; h: number };
const cellsOf = ({ x, y, w, h }: Cells): Cells => ({ x, y, w, h });

/** The smallest landscape sizes of 0.34 in coarse cells: phone width and height, tablet width and height; 2 × 2 on both
 * for a kind that is not here. They are what the old editor wrote, so they stay when today's smallest sizes change. */
const smallest034: Readonly<Partial<Record<WidgetKind, readonly [number, number, number, number]>>> = {
  game: [4, 6, 3, 2], clock: [3, 6, 2, 2], weather: [3, 6, 2, 3], sensors: [4, 5, 3, 2], media: [3, 5, 3, 2], mixer: [3, 3, 3, 2],
  controls: [3, 2, 3, 2], agents: [6, 6, 4, 3], shortcuts: [3, 3, 3, 1], discord: [4, 3, 3, 2], notifications: [3, 2, 3, 2],
  limits: [3, 2, 3, 2], audiodevices: [12, 4, 3, 2], homecontrols: [3, 3, 3, 2], network: [3, 4, 2, 2], calendar: [3, 2, 3, 3],
  windows: [3, 2, 3, 2], volume: [2, 3, 2, 2], notes: [3, 3, 2, 2], checklist: [3, 6, 2, 2], batteries: [2, 3, 2, 2], news: [12, 2, 3, 2],
  friends: [3, 2, 3, 2],
};

/** Whether the old editor left a page as such a strip: at least two cards, each arranged upright, in the order they were
 * added side by side from the top left corner without a gap, all at the smallest size of that time, while upright they
 * fill half the screen and at least twice the room. One card moved or resized, or a gap, and it is the user's own. */
function isStrip(page: Page, form: DeviceLayout["form"], rasterStep: number): boolean {
  const unit = unitOf(page), step = unit.fine ? 1 : rasterStep, at = form === "phone" ? 0 : 2;
  let x = 0, used = 0, upright = 0;
  for (const card of page.widgets) {
    const sizes = smallest034[card.kind] ?? [2, 2, 2, 2];
    const w = Math.ceil(sizes[at] * unit.factor / step) * step, h = sizes[at + 1] * unit.factor;
    if (!card.portrait || card.x !== x || card.y || card.w !== w || card.h !== h) return false;
    x += w;
    used += w * h;
    upright += card.portrait.w * card.portrait.h;
  }
  return page.widgets.length >= 2 && upright >= unit.cols * unit.rows / 2 && upright >= 2 * used;
}
/** The page looks the same upright with these widgets. A copied card was stored on the upright place of its original: it is
 * shown at a free one that depends on its landscape size, so a page with one may change upright as well. */
function sameUpright(page: Page, widgets: Widget[]): boolean {
  const now = boxesOf(page, "portrait"), then = boxesOf({ ...page, widgets }, "portrait");
  return now.length === then.length && now.every((box, i) => box.id === then[i].id && samePlace(box, then[i]));
}

/** Migration 10: the old strips of every own layout follow their upright side from now on, and where the cards were is
 * remembered. Upright places, settings and every other page stay as they are. */
export function widenOldStrips(profile: Profile) {
  for (const layout of profile.deviceLayouts ?? []) {
    if (layout.mode !== "custom") continue;
    const before: NonNullable<DeviceLayout["widened"]> = {};
    for (const page of layout.pages ?? []) {
      const made = isStrip(page, layout.form, rasterStepOf(profile, layout)) ? letFollow(page, layout.form, "landscape") : null;
      const widgets = made?.widgets.map((card, i) => ({ ...page.widgets[i], ...cellsOf(card) }));
      if (!made || !widgets || !sameUpright(page, widgets)) continue;
      page.widgets.forEach((card, i) => { before[card.id] = { from: cellsOf(card), to: cellsOf(widgets[i]) }; });
      page.widgets = widgets;
      page.follow = made.follow;
    }
    if (Object.keys(before).length) layout.widened = before;
  }
}

/** The remembered places as stored: whole cells of a raster by widget id. */
export function validWidened(value: unknown): boolean {
  const cells = (c: Cells | undefined) => !!c && [c.x, c.y, c.w, c.h].every((n) => Number.isInteger(n) && n >= 0 && n <= 24);
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.values(value as NonNullable<DeviceLayout["widened"]>).every((entry) => cells(entry?.from) && cells(entry?.to));
}

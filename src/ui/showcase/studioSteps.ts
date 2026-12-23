// Everything a person can do in the "Phone & Tablet" window, step by step with the mouse, a finger or the keyboard
// (studio.showcase.ts, part "way"). The gestures are real input events of the browser. After each step the saved profile has
// to say what should have happened (worked out here with the layout core, from the cell the hand let go over), the stage has
// to show exactly that, every page stays sound, the PC's own dashboard stays as it was, and nothing appears in the console.
import type { Locator } from "@playwright/test";
import type { DemoDevice, StudioRig } from "./studioRig";
import type { InHand, Issue, Rect, StageBoard } from "./studioProbe";
import { boxesOf, placeOf } from "../src/devices/layout/follow";
import {
  addPage, addWidget, dropMove, dropNew, duplicateWidget, holdPageSide, letPageFollow, moveBy, movePage, moveToPage, pageOf, planMove, planNew, planResize, removePage, removeWidget, renamePage,
  resizeTo, widgetOf, type NewWidget,
} from "../src/devices/layout/model";
import { presetOf, smallestSize, type PresetId } from "../src/devices/layout/sizes";
import { boardOf, otherSide, sameSize, sides, usualSide, type Form, type PageSet, type Place, type Side, type Size } from "../src/devices/layout/types";
import type { Page as DeckPage, Profile, WidgetKind } from "../src/types";

export type Pointer = "mouse" | "finger";
export type Input = Pointer | "keyboard";
interface Point { x: number; y: number }
export interface Walk {
  rig: StudioRig;
  input: Input;
  form: Form;
  /** The device's own layout in the profile. */
  layoutId: string;
  /** Writes down a step and what was wrong with it. */
  note(scene: string, side: Side | "", issues: readonly Issue[]): Promise<void>;
}

/* ---------- what is saved ---------- */
const cells = (p: Place | null) => (p ? `${p.x},${p.y} ${p.w}x${p.h}` : "nowhere");
const cardsOf = (page: DeckPage) => page.widgets.map((w) => ({ kind: w.kind, title: w.config.title ?? "", upright: cells(placeOf(page, w, "portrait")), turned: cells(placeOf(page, w, "landscape")) }))
  .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
/** The first thing that is not as it should be; null: the same pages (ids aside: a new widget gets one of its own). */
export function difference(want: PageSet, got: PageSet): string | null {
  if (want.pages.length !== got.pages.length) return `${got.pages.length} pages instead of ${want.pages.length}`;
  for (const [i, page] of want.pages.entries()) {
    const now = got.pages[i], by = [page.follow ?? "none", now.follow ?? "none"];
    if (page.name !== now.name) return `page ${i + 1} is called "${now.name}" instead of "${page.name}"`;
    const a = cardsOf(page), b = cardsOf(now), odd = a.length !== b.length ? [`${b.length} cards instead of ${a.length}`]
      : a.flatMap((card, n) => (JSON.stringify(card) === JSON.stringify(b[n]) ? [] : [`${b[n].kind}${b[n].title && ` "${b[n].title}"`} ${b[n].upright} | ${b[n].turned} instead of ${a[n].kind} ${a[n].upright} | ${a[n].turned}`]));
    if (odd.length) return `page ${i + 1}: ${odd.slice(0, 3).join("; ")}`;
    if (by[0] !== by[1]) return `page ${i + 1}: the side that arranges itself is "${by[1]}" instead of "${by[0]}"`;
  }
  return null;
}
/** What no page may ever be: a card beside the page, on another one, too small, or without a place on one side. */
export function unsound({ form, pages }: PageSet): string | null {
  for (const [i, page] of pages.entries()) for (const side of sides) {
    const board = boardOf(page, side), boxes = boxesOf(page, side), kind = (id: string) => page.widgets.find((w) => w.id === id)!.kind, at = `page ${i + 1}, ${side}`;
    if (boxes.length < page.widgets.length) return `${at}: ${page.widgets.length - boxes.length} cards have no place`;
    for (const [n, a] of boxes.entries()) {
      const least = smallestSize(kind(a.id), form, !!page.fine);
      if (a.x < 0 || a.y < 0 || a.x + a.w > board.cols || a.y + a.h > board.rows) return `${at}: ${kind(a.id)} lies outside (${cells(a)})`;
      if (a.w < least.w || a.h < least.h) return `${at}: ${kind(a.id)} is smaller than it can be (${cells(a)})`;
      const other = boxes.slice(n + 1).find((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);
      if (other) return `${at}: ${kind(a.id)} and ${kind(other.id)} lie over each other`;
    }
  }
  return null;
}
export const withoutDevices = (profile: Profile) => { const { deviceLayouts: _own, ...rest } = profile; return rest; };
/** Where two profiles differ first ("settings.theme"). */
export function firstPath(a: unknown, b: unknown, at = ""): string {
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return at;
  const key = [...new Set([...Object.keys(a), ...Object.keys(b)])].find((k) => JSON.stringify((a as Record<string, unknown>)[k]) !== JSON.stringify((b as Record<string, unknown>)[k]));
  return key === undefined ? at : firstPath((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], at ? `${at}.${key}` : key);
}
const consoleErrors = (rig: StudioRig): Issue[] => rig.takeErrors().map((detail) => ({ problem: "error in the console", where: "window", detail }));

export type Steps = ReturnType<typeof stepsOf>;
export function stepsOf({ rig, input, form, layoutId, note }: Walk) {
  const { page, cdp, probe, say } = rig, by: Pointer = input === "finger" ? "finger" : "mouse";
  const wait = (ms: number) => page.waitForTimeout(ms);

  /* ---------- mouse and finger ---------- */
  let at: Point = { x: 1, y: 1 }, held = false;
  const send = async (what: "down" | "move" | "up" | "cancel", to: Point = at) => {
    at = to;
    if (by === "finger") {
      if (what === "move" && !held) return;
      const type = ({ down: "touchStart", move: "touchMove", up: "touchEnd", cancel: "touchCancel" } as const)[what];
      await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: what === "up" || what === "cancel" ? [] : [{ x: to.x, y: to.y, id: 1 }] });
    } else if (what !== "cancel") {
      const type = ({ down: "mousePressed", move: "mouseMoved", up: "mouseReleased" } as const)[what];
      await cdp.send("Input.dispatchMouseEvent", { type, x: to.x, y: to.y, button: what === "move" && !held ? "none" : "left", buttons: what === "down" || (what === "move" && held) ? 1 : 0, clickCount: what === "move" ? 0 : 1 });
    }
    if (what === "down") held = true; else if (what !== "move") held = false;
  };
  /** Moves on as a hand does: fast at first, then slower. */
  const glide = async (to: Point, count = 9) => {
    const from = at;
    for (let i = 1; i <= count; i++) { const k = 1 - (1 - i / count) ** 2; await send("move", { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }); await wait(12); }
  };
  const landed = () => page.waitForFunction(() => !document.querySelector(".st-hand[data-on]"), undefined, { timeout: 4000 }).catch(() => { throw new Error("the gesture does not end"); });
  /** Whatever is still held is let go, so the next step starts with an empty hand. */
  const letGo = async () => {
    if (held) { await page.keyboard.press("Escape"); await send("up"); }
    await landed().catch(() => undefined);
  };

  /** What a message lay over when it was needed, and how long one had to wait. */
  const covered: { what: string; by: string; stage: boolean; ms: number }[] = [];
  const middleOf = async (target: Locator, inside?: string): Promise<{ point: Point; box: Rect }> => {
    await target.scrollIntoViewIfNeeded({ timeout: 3000 });
    const box = await target.boundingBox();
    if (!box) throw new Error("not on screen");
    const room = inside ? await page.locator(inside).first().boundingBox() : null;
    const left = Math.max(box.x, room?.x ?? 0), top = Math.max(box.y, room?.y ?? 0), right = Math.min(box.x + box.width, room ? room.x + room.width : Infinity), bottom = Math.min(box.y + box.height, room ? room.y + room.height : Infinity);
    const point = { x: (left + right) / 2, y: (top + bottom) / 2 };
    // A message of the app lies there: one has to wait until it goes.
    const over = held ? null : await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".toast-stack .toast")?.textContent ?? null, point);
    if (over !== null) {
      const start = Date.now(), name = (await target.getAttribute("aria-label")) ?? (await target.innerText()).replace(/\s+/g, " ").slice(0, 40), stage = await target.evaluate((el) => !!el.closest(".st-stage"));
      await page.waitForFunction(({ x, y }) => !document.elementFromPoint(x, y)?.closest(".toast-stack .toast"), point, { timeout: 15_000 });
      covered.push({ what: name, by: over, stage, ms: Date.now() - start });
      return middleOf(target, inside);
    }
    return { point, box: { x: box.x, y: box.y, w: box.width, h: box.height } };
  };
  const tap = async (point: Point) => {
    await send("move", point);
    await send("down", point);
    await wait(by === "finger" ? 45 : 15);
    await send("up", point);
    await wait(by === "finger" ? 60 : 20);
  };
  /** A click or a tap in the middle of a control; with the keyboard the focus and Enter. */
  const press = async (target: Locator, inside?: string) => {
    if (input === "keyboard") { await target.focus(); await page.keyboard.press("Enter"); return; }
    await tap((await middleOf(target, inside)).point);
  };

  /* ---------- where things are ---------- */
  const shownPage = () => page.locator(".st-pages li[data-page]").evaluateAll((all) => all.findIndex((el) => (el as HTMLElement).dataset.active !== undefined));
  const sideButton = (side: Side) => page.locator(".st-side-switch [role=radio]").nth(side === "portrait" ? 0 : 1);
  const shownSide = async (): Promise<Side> => ((await sideButton("portrait").getAttribute("aria-checked")) === "true" ? "portrait" : "landscape");
  const pageEntry = (index: number) => page.locator(`.st-pages [data-drop-page="${index}"]`);
  const pageButton = (index: number) => pageEntry(index).locator("button").first();
  const cardOf = (id: string) => page.locator(`.st-over [data-card="${id}"]`);
  const isChosen = async (id: string) => (await cardOf(id).getAttribute("aria-pressed")) === "true";
  const undoButton = page.locator(".st-top-end .st-icon").nth(0), redoButton = page.locator(".st-top-end .st-icon").nth(1);
  const message = async () => (await page.locator(".toast-stack .toast > span").allInnerTexts()).join(" | ");
  const turn = async (side: Side) => { if ((await shownSide()) !== side) { await press(sideButton(side)); await probe("settled"); } };
  const goTo = async (index: number) => { if ((await shownPage()) !== index) { await press(pageButton(index), ".st-pages ol"); await probe("settled"); } };
  /** An entry of one of the window's small menus, which is opened for it; null: there is no such menu. */
  const inMenu = async (opener: string, entry: string): Promise<Locator | null> => {
    const button = page.locator(opener).last();
    if (!await button.count()) return null;
    if ((await button.getAttribute("aria-expanded")) !== "true") await press(button);
    const found = page.locator(entry).first();
    await found.waitFor({ timeout: 2000 }).catch(() => { throw new Error(`the menu has no ${entry}`); });
    return found;
  };
  const places = ["time", "media", "system", "control", "more"], shelf = new Map<string, number>();
  const sizeIndex: Record<PresetId, number> = { small: 0, medium: 1, large: 2 };
  /** The tile of a widget on the shelf: its board is open, its size chosen, it stands in sight. */
  const tileOf = async (kind: WidgetKind, preset: PresetId = "medium"): Promise<Locator> => {
    const boards = page.locator(".shelf-boards [role=radio]"), first = (await boards.count()) - places.length;
    if (!shelf.size) for (let i = 0; i < places.length; i++) {
      await boards.nth(first + i).evaluate((el: HTMLElement) => { el.click(); });
      for (const found of await page.locator(".shelf-tile").evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.kind!))) if (!shelf.has(found)) shelf.set(found, i);
    }
    const board = shelf.get(kind);
    if (board === undefined) throw new Error(`"${kind}" stands on no board of the shelf`);
    if ((await boards.nth(first + board).getAttribute("aria-checked")) !== "true") await press(boards.nth(first + board));
    const size = page.locator(".shelf-head [role=radio]").nth(sizeIndex[preset]);
    if ((await size.getAttribute("aria-checked")) !== "true") await press(size);
    const tile = page.locator(`.shelf-tile[data-kind="${kind}"]`).first();
    await tile.evaluate((el) => new Promise<void>((done) => {
      const end = performance.now() + 4000;
      let last = "", same = 0;
      const look = () => {
        el.scrollIntoView({ block: "center" });
        const { top, left, height } = el.getBoundingClientRect(), now = [top, left, height].map((n) => n.toFixed(1)).join();
        same = now === last && !el.closest(".shelf-list")!.querySelector("[data-loading]") ? same + 1 : 0;
        last = now;
        if (same > 12 || performance.now() > end) done(); else requestAnimationFrame(look);
      };
      look();
    }));
    return tile;
  };

  /* ---------- a gesture ---------- */
  /** Takes something up at its middle; gives back where in it the hand holds it (0 to 1, never quite at its edge). */
  const take = async ({ point, box }: { point: Point; box: Rect }): Promise<Point> => {
    await send("move", point);
    await send("down", point);
    let from = point;
    if (by === "finger") await wait(330); else { from = { x: point.x + 7, y: point.y }; await send("move", from); await wait(30); }
    const share = (value: number, corner: number, length: number) => Math.min(.92, Math.max(.08, (value - corner) / length));
    return { x: share(from.x, box.x, box.w), y: share(from.y, box.y, box.h) };
  };
  const cellSize = (b: StageBoard): Size => ({ w: b.w / b.cols, h: b.h / b.rows });
  const rectOf = (b: StageBoard, p: Place): Rect => { const { w, h } = cellSize(b); return { x: b.x + p.x * w + b.gap / 2, y: b.y + p.y * h + b.gap / 2, w: p.w * w - b.gap, h: p.h * h - b.gap }; };
  /** (A finger holds it a little above itself.) */
  const lift = by === "finger" ? 18 : 0;
  /** Where the hand has to be so that a card held at `grab` lies with its corner on a cell. */
  const handFor = (b: StageBoard, corner: Point, size: Size, grab: Point): Point => {
    const r = rectOf(b, { w: size.w, h: size.h, ...corner });
    return { x: r.x + grab.x * r.w, y: r.y + grab.y * r.h + lift };
  };
  const apart = (a: Rect | null, b: Rect) => (a ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.x + a.w - b.x - b.w), Math.abs(a.y + a.h - b.y - b.h)) : Infinity);
  const said = (r: Rect | null) => (r ? `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.w)}x${Math.round(r.h)}` : "missing");
  /** What a person sees while they hold it: the widget under the hand, and the place it gets. */
  const seenWrong = (seen: InHand, plan: { place: Place } | null, b: StageBoard): string | null => {
    if (seen.on !== "card" || !seen.ghost) return "nothing is in the hand";
    const y = at.y - lift, { ghost } = seen;
    if (at.x < ghost.x - 3 || at.x > ghost.x + ghost.w + 3 || y < ghost.y - 3 || y > ghost.y + ghost.h + 3) return `the widget lies beside the hand (${Math.round(at.x)},${Math.round(at.y)}, widget ${said(ghost)})`;
    if (plan && apart(seen.slot, rectOf(b, plan.place)) > 4) return `the place shown is ${said(seen.slot)} instead of ${said(rectOf(b, plan.place))}`;
    if (!plan && !seen.full) return "it does not say that there is no room";
    return null;
  };
  /** Rests over a cell until the window shows the place there (it glides there), then lets go. */
  const letGoAt = async (hand: Point, plan: { place: Place } | null, board: StageBoard): Promise<string | null> => {
    await glide(hand);
    let wrong: string | null = null;
    for (let i = 0; i < 8; i++) { await wait(90); wrong = seenWrong(await probe("hand"), plan, board); if (!wrong) break; }
    await send("up");
    await landed();
    return wrong;
  };
  const refused = "the layout core refuses its own plan";
  /** From the shelf to a cell of the page shown. */
  const dragNew = (kind: WidgetKind, cell: (board: StageBoard, size: Size) => Point, preset: PresetId = "medium") => async (before: PageSet): Promise<PageSet | string> => {
    const tile = await tileOf(kind, preset), side = await shownSide(), index = await shownPage(), widget: NewWidget = { kind, preset }, size = presetOf(kind, form, preset, !!before.pages[index].fine)[side];
    const board = (await probe("board"))!, corner = cell(board, size), grab = await take(await middleOf(tile.locator(".shelf-tile-picture"), ".shelf-list"));
    const plan = planNew(before, index, widget, side, corner), wrong = await letGoAt(handFor(board, corner, size, grab), plan, board);
    return wrong ?? (plan ? dropNew(before, index, widget, side, plan)?.set ?? refused : before);
  };
  /** A card of the page shown to a cell of it. `tapped`: it was chosen before. */
  const dragCard = (kind: WidgetKind, cell: (board: StageBoard, size: Size, own: Place) => Point, tapped = false) => async (before: PageSet): Promise<PageSet | string> => {
    const side = await shownSide(), index = await shownPage(), widget = before.pages[index].widgets.find((w) => w.kind === kind);
    if (!widget) return `there is no ${kind} on page ${index + 1}`;
    if (tapped && !await isChosen(widget.id)) await press(cardOf(widget.id));
    const own = placeOf(before.pages[index], widget, side)!, board = (await probe("board"))!, corner = cell(board, own, own), grab = await take(await middleOf(cardOf(widget.id)));
    const plan = planMove(before, widget.id, index, side, corner), wrong = await letGoAt(handFor(board, corner, own, grab), plan, board);
    return wrong ?? (plan ? dropMove(before, widget.id, index, side, plan) ?? refused : before);
  };
  /** The chosen card pulled at an edge or a corner by so many cells. */
  const pull = (kind: WidgetKind, [dx, dy]: readonly [-1 | 0 | 1, -1 | 0 | 1], more: Size) => async (before: PageSet): Promise<PageSet | string> => {
    const side = await shownSide(), index = await shownPage(), widget = before.pages[index].widgets.find((w) => w.kind === kind);
    if (!widget) return `there is no ${kind} on page ${index + 1}`;
    const card = cardOf(widget.id), own = placeOf(before.pages[index], widget, side)!, cell = cellSize((await probe("board"))!);
    if (!await isChosen(widget.id)) await press(card);
    const { box } = await middleOf(card), edge = (sign: number, start: number, length: number) => (sign > 0 ? start + length - 2 : sign < 0 ? start + 2 : start + length / 2);
    const from = { x: edge(dx, box.x, box.w), y: edge(dy, box.y, box.h) };
    await send("move", from);
    await send("down", from);
    await glide({ x: from.x + dx * more.w * cell.w, y: from.y + dy * more.h * cell.h });
    await wait(120);
    const seen = await probe("hand");
    await send("up");
    await landed();
    if (seen.on !== "size") return "the edge does not follow the hand";
    if (!seen.size) return "no size is shown while it is pulled";
    const w = Math.max(1, own.w + dx * dx * more.w), h = Math.max(1, own.h + dy * dy * more.h);
    const plan = planResize(before, widget.id, side, { x: dx < 0 ? own.x + own.w - w : own.x, y: dy < 0 ? own.y + own.h - h : own.y, w, h });
    return (plan && dropMove(before, widget.id, index, side, plan)) ?? before;
  };

  /* ---------- a step ---------- */
  let last: PageSet | null = null, pc = "", past: PageSet[] = [], future: PageSet[] = [];
  const savedNow = async (): Promise<{ set: PageSet; profile: Profile }> => {
    await wait(120);
    // (Before the first change there is nothing to say.)
    await page.waitForFunction(() => { const el = document.querySelector<HTMLElement>(".st-saved"); return !!el && (el.dataset.state === "saved" || !el.textContent?.trim()); }, undefined, { timeout: 8000 }).catch(() => { throw new Error("it never says that everything is saved"); });
    const profile = await rig.profileNow(), layout = profile.deviceLayouts?.find((l) => l.id === layoutId);
    return { profile, set: { form, pages: layout?.mode === "custom" ? layout.pages ?? [] : [] } };
  };
  const begin = async () => { const { set, profile } = await savedNow(); pc = JSON.stringify(withoutDevices(profile)); last = set; past = []; future = []; return set; };
  /** The stage and the list at the right show what is saved. */
  const shownWrong = async (now: PageSet): Promise<Issue[]> => {
    await probe("settled");
    const board = await probe("board"), index = await shownPage(), side = await shownSide(), shown = now.pages[index], found: Issue[] = [];
    if (!now.pages.length) return found;
    if (!board || !shown) return [{ problem: "the stage shows no page of the device", where: "stage", detail: `page ${index + 1} of ${now.pages.length}` }];
    const there = boxesOf(shown, side), drawn = new Map(board.cards.map((card) => [card.id, card])), kind = (id: string) => shown.widgets.find((w) => w.id === id)?.kind ?? "a card that is not saved";
    const wrong = [...there.filter((box) => drawn.get(box.id)?.cells !== `${box.x},${box.y},${box.w},${box.h}`).map((box) => `${kind(box.id)} at ${drawn.get(box.id)?.cells ?? "nowhere"} instead of ${box.x},${box.y},${box.w},${box.h}`),
      ...board.cards.filter((card) => !there.some((box) => box.id === card.id)).map((card) => `${card.kind} is still there`)];
    if (wrong.length) found.push({ problem: "the stage shows something else than what is saved", where: "stage", detail: wrong.slice(0, 3).join("; ") });
    const names = await page.locator(".st-pages li[data-page] .st-page-name").allTextContents(), want = now.pages.map((p) => p.name);
    if (names.join("|") !== want.join("|")) found.push({ problem: "the list shows other pages than are saved", where: "pages", detail: `${names.join(", ")} instead of ${want.join(", ")}` });
    return found;
  };
  /** Does one thing. `act` gives back what should be saved afterwards (nothing: the same as before), or in words what went
   * wrong on the way; `more`: what else has to be true then. */
  const step = async (scene: string, act: (before: PageSet) => Promise<PageSet | string | null | void>, more?: (now: PageSet, before: PageSet) => Promise<string | null | undefined | false>, through = false): Promise<boolean> => {
    const before = last ?? await begin(), issues: Issue[] = [];
    let want = before;
    try {
      const said = await act(before);
      if (typeof said === "string") issues.push({ problem: "goes wrong on the way", where: "window", detail: said }); else want = said ?? before;
    } catch (error) {
      issues.push({ problem: "step not possible", where: "window", detail: (error as Error).message.split("\n").slice(0, 2).join(" ").slice(0, 260) });
      await letGo();
    }
    const { set: now, profile } = await savedNow(), wrong = issues.length ? null : difference(want, now);
    if (wrong) issues.push({ problem: "something else is saved than should be", where: "profile", detail: wrong });
    const odd = unsound(now), said = !issues.length && more ? await more(now, before) : null;
    if (odd) issues.push({ problem: "a page is not sound", where: "profile", detail: odd });
    if (said) issues.push({ problem: "goes wrong afterwards", where: "window", detail: said });
    if (JSON.stringify(withoutDevices(profile)) !== pc) { issues.push({ problem: "the PC's own profile changed", where: "profile", detail: firstPath(JSON.parse(pc), withoutDevices(profile)) }); pc = JSON.stringify(withoutDevices(profile)); }
    issues.push(...await shownWrong(now), ...consoleErrors(rig));
    // The history as it should be: one entry for each thing done, thirty at most.
    if (!through && difference(before, now)) { past = [...past, before].slice(-30); future = []; }
    last = now;
    await note(scene, await shownSide(), issues);
    return !issues.length;
  };
  /** One entry of that history back or forth. */
  const shift = (way: "back" | "forth", now: PageSet): PageSet | null => {
    const to = way === "back" ? past.at(-1) : future[0];
    if (!to) return null;
    if (way === "back") { past = past.slice(0, -1); future = [now, ...future]; } else { past = [...past, now]; future = future.slice(1); }
    return to;
  };
  /** One step back or forth, however it is done. */
  const one = (way: "back" | "forth") => (scene: string, act: () => Promise<unknown>, more?: () => Promise<string | null | undefined | false>) => step(scene, async (before) => {
    const kept = [past, future] as const, to = shift(way, before);
    if (!to) return "there was nothing to go back to";
    try { await act(); } catch (error) { [past, future] = kept; throw error; }
    return to;
  }, more, true);
  /** As far as it goes: as many steps as things were done. */
  const allTheWay = (scene: string, way: "back" | "forth") => step(scene, async (before) => {
    const button = way === "back" ? undoButton : redoButton, count = way === "back" ? past.length : future.length;
    let n = 0, to = before;
    for (; n < 60 && await button.isEnabled(); n++) { await button.evaluate((el: HTMLElement) => { el.click(); }); await wait(25); }
    for (let i = 0; i < Math.min(n, count); i++) to = shift(way, to)!;
    return n === count ? to : `${n} steps for ${count} things done`;
  }, undefined, true);

  const chosenIs = async (kind: WidgetKind, now: PageSet) => {
    const id = await page.locator(".st-over [data-card][aria-pressed=true]").first().getAttribute("data-card", { timeout: 1500 }).catch(() => null);
    return id && widgetOf(now, id)?.kind === kind ? null : `${id ? widgetOf(now, id)?.kind : "nothing"} is chosen instead of ${kind}`;
  };
  const says = async (german: string) => { const text = await message(), want = say(german); return text.includes(want) ? null : `the message says "${text}" instead of "${want}"`; };
  const undoInMessage = async () => {
    const button = page.locator(".toast-stack .toast-action").last();
    await button.waitFor({ timeout: 2500 }).catch(() => { throw new Error("no message with a way back"); });
    const box = (await button.boundingBox())!;
    if (input === "keyboard") { await button.focus(); await page.keyboard.press("Enter"); } else await tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  };

  return {
    wait, send, glide, take, letGo, landed, press, middleOf, covered, message, tileOf, cardOf, isChosen, pageEntry, pageButton, sideButton, undoButton, shownPage, shownSide, turn, goTo, inMenu,
    says, dragNew, dragCard, pull, handFor, letGoAt, begin, step, back: one("back"), forth: one("forth"), allTheWay, savedNow, chosenIs, undoInMessage,
    last: () => last!,
  };
}
const moreActions = ".st-top-end button[aria-haspopup=dialog]", cardMore = "button.st-card-more", sideMore = "button.st-side-more";
const entryOf = (text: string) => `.studio-popover button:has-text("${text}")`;

/* ---------- the whole way with mouse or finger ---------- */
export const bottomRight = (board: StageBoard, size: Size): Point => ({ x: board.cols - size.w, y: board.rows - size.h });
export async function walkByHand(walk: Walk, devices: DemoDevice[]): Promise<Steps> {
  const s = stepsOf(walk), { rig, form, input } = walk, { page, probe, say } = rig, main = usualSide(form), cross = otherSide(main);
  const { step, back, press, turn, goTo } = s;
  await turn(main);
  await goTo(0);
  const start = await s.begin();
  const idOn = (set: PageSet, index: number, kind: WidgetKind) => set.pages[index]?.widgets.find((w) => w.kind === kind)?.id;
  const wayBack = async () => ((await page.locator(".toast-stack .toast-action").count()) ? null : "no message with a way back");

  // From the shelf.
  await step("a widget from the shelf to a free place", s.dragNew("timer", bottomRight), async (now) => {
    const place = placeOf(now.pages[0], now.pages[0].widgets.at(-1)!, main)!, board = boardOf(now.pages[0], main), size = presetOf("timer", form, "medium")[main];
    return sameSize(place, size) && place.x === board.cols - size.w && place.y === board.rows - size.h ? s.chosenIs("timer", now) : `it lies at ${cells(place)}, not where it was let go`;
  });
  await step("a widget from the shelf onto a card", s.dragNew("volume", () => ({ x: 0, y: 0 })), async (now) => {
    const place = placeOf(now.pages[0], now.pages[0].widgets.at(-1)!, main)!;
    return place.x || place.y ? `it lies at ${cells(place)} instead of the corner` : null;
  });
  await step("a widget with one tap", async (before) => { await press(await s.tileOf("micmute"), ".shelf-list"); return addWidget(before, 0, { kind: "micmute", preset: "medium" }, main)?.set; }, (now) => s.chosenIs("micmute", now));
  await step("a small widget with one tap", async (before) => { await press(await s.tileOf("dnd", "small"), ".shelf-list"); return addWidget(before, 0, { kind: "dnd", preset: "small" }, main)?.set; });
  await step("held and let go on the shelf", async () => {
    const tile = await s.tileOf("clock");
    await s.take(await s.middleOf(tile.locator(".shelf-tile-picture"), ".shelf-list"));
    await s.wait(120);
    await s.send("up");
    await s.landed();
  });
  if (input === "finger") await step("a finger moves the shelf", async () => {
    const tile = await s.tileOf("clock"), list = page.locator(".shelf-list"), top = () => list.evaluate((el) => el.scrollTop);
    await list.evaluate((el) => { el.scrollTop = 0; });
    const { point } = await s.middleOf(tile, ".shelf-list"), room = await list.evaluate((el) => el.scrollHeight - el.clientHeight);
    await s.send("down", point);
    for (let i = 1; i <= 8; i++) { await s.send("move", { x: point.x, y: point.y - i * 14 }); await s.wait(12); }
    const taken = (await probe("hand")).on;
    await s.send("up");
    await s.wait(350);
    return taken ? "it picks a widget up instead" : room > 20 && (await top()) <= 0 ? "the list does not follow the finger" : undefined;
  });

  // On the device.
  await step("a card to another place", s.dragCard("timer", (board, size) => ({ x: 0, y: board.rows - size.h })));
  await step("a card onto another one", s.dragCard("volume", () => ({ x: 3, y: 0 })));
  await step("a small card, tapped before", s.dragCard("dnd", bottomRight, true));
  await goTo(2);
  await step("a widget on an empty page", async (before) => { await press(await s.tileOf("clock"), ".shelf-list"); return addWidget(before, 2, { kind: "clock", preset: "medium" }, main)?.set; });
  await step("a card pulled larger", s.pull("clock", input === "finger" ? [1, 1] : [1, 0], { w: 2, h: input === "finger" ? 1 : 0 }), async (now) => {
    const place = placeOf(now.pages[2], now.pages[2].widgets[0], main)!;
    return place.w === presetOf("clock", form, "medium")[main].w + 2 ? null : `it is ${cells(place)}`;
  });
  await step("a card pulled smaller than it can be", s.pull("clock", [1, 1], { w: -4, h: -3 }), async (now) => {
    const place = placeOf(now.pages[2], now.pages[2].widgets[0], main)!, small = smallestSize("clock", form);
    return sameSize(place, small) ? null : `it is ${cells(place)} instead of its smallest size`;
  });
  for (const [preset, at] of [["large", 2], ["medium", 1]] as const) await step(`the size button "${preset}"`, async (before) => {
    const id = idOn(before, 2, "clock")!;
    if (!await s.isChosen(id)) await press(s.cardOf(id));
    await press(page.locator(".st-sizes [role=radio]").nth(at));
    return resizeTo(before, id, main, presetOf("clock", form, preset)[main]) ?? before;
  });
  await goTo(0);

  // To another page, off the device, and nowhere.
  const lift = async (before: PageSet, kind: WidgetKind) => { const id = idOn(before, await s.shownPage(), kind); if (!id) throw new Error(`no ${kind} on this page`); return { id, grab: await s.take(await s.middleOf(s.cardOf(id))) }; };
  await step("a card over a page's picture until it turns, then to a place there", async (before) => {
    const { id, grab } = await lift(before, "micmute"), entry = await s.middleOf(s.pageEntry(1), ".st-pages ol");
    await s.glide(entry.point);
    await s.wait(60);
    const over = await probe("hand");
    await page.waitForFunction(() => document.querySelectorAll<HTMLElement>(".st-pages li[data-page]")[1]?.dataset.active !== undefined, undefined, { timeout: 2500 }).catch(() => { throw new Error("the page does not turn"); });
    await probe("settled");
    const board = (await probe("board"))!, own = placeOf(before.pages[0], widgetOf(before, id)!, main)!, corner = bottomRight(board, own), plan = planMove(before, id, 1, main, corner);
    const wrong = await s.letGoAt(s.handFor(board, corner, own, grab), plan, board);
    return over.page !== 1 ? "the page under the hand is not marked" : wrong ?? (plan && dropMove(before, id, 1, main, plan)) ?? "the layout core has no place for it";
  }, async () => ((await s.shownPage()) === 1 ? null : "the stage does not stay on that page"));
  await goTo(0);
  await step("a card let go on a page's picture", async (before) => {
    const { id } = await lift(before, "dnd"), entry = (await s.middleOf(s.pageEntry(1), ".st-pages ol")).point, list = (await page.locator(".st-pages ol").boundingBox())!, stage = (await page.locator(".st-stage").boundingBox())!;
    // Up to the list, then onto the picture and off again at once: the page turns under a hand that rests there, and on a busy
    // PC every single move takes a while.
    const beside = (k: number) => ({ x: entry.x + (stage.x + stage.width / 2 - entry.x) * k, y: entry.y + (stage.y + stage.height / 2 - entry.y) * k });
    let k = 0;
    const near = () => { const { x, y } = beside(k); return x > list.x - 20 && x < list.x + list.width + 20 && y > list.y - 20 && y < list.y + list.height + 20; };
    while (k < 1 && near()) k += .02;
    await s.glide(beside(k));
    await s.send("move", entry);
    await s.send("up");
    await s.landed();
    return moveToPage(before, id, 1, main) ?? "the layout core has no place for it";
  }, async () => ((await s.shownPage()) === 0 ? wayBack() : "the stage left its page"));
  await back("that undone in its message", s.undoInMessage);
  await step("a card back to the shelf", async (before) => {
    const { id } = await lift(before, "volume"), left = (await page.locator(".st-left").boundingBox())!;
    await s.glide({ x: left.x + left.width / 2, y: left.y + left.height / 2 });
    await s.wait(120);
    const seen = await probe("hand");
    await s.send("up");
    await s.landed();
    return seen.bin ? removeWidget(before, id, main) : "the shelf does not say that it takes the card away";
  }, wayBack);
  for (const way of ["Escape", "let go beside everything", ...(input === "finger" ? ["the system takes the touch away"] : [])]) await step(`a card in the hand: ${way}`, async (before) => {
    await lift(before, "timer");
    const stage = (await page.locator(".st-stage").boundingBox())!, top = (await page.locator(".st-top").boundingBox())!, away = way === "let go beside everything";
    await s.glide(away ? { x: stage.x + stage.width / 2, y: top.y + 6 } : { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 });
    await s.wait(120);
    if (way === "Escape") { await page.keyboard.press("Escape"); await s.wait(60); await s.send("up"); } else await s.send(away ? "up" : "cancel");
    await s.landed();
  });
  await step("a card onto \"New page\"", async (before) => {
    const { id } = await lift(before, "timer"), count = before.pages.length;
    await s.glide((await s.middleOf(s.pageEntry(count), ".st-pages ol")).point);
    await s.wait(40);
    await s.send("up");
    await s.landed();
    return moveToPage(before, id, count, main) ?? "the layout core has no place for it";
  }, async (now) => ((await s.shownPage()) === now.pages.length - 1 ? null : "the new page is not shown"));
  await back("that undone with the button", () => press(s.undoButton));

  // Pages.
  await step("a new page", async (before) => { await press(s.pageButton(before.pages.length), ".st-pages ol"); return addPage(before)!.set; }, async (now) => ((await s.shownPage()) === now.pages.length - 1 ? null : "it is not shown"));
  const menu = async () => {
    await press(s.pageButton(await s.shownPage()), ".st-pages ol");
    await page.locator(".st-page-menu").waitFor({ timeout: 2500 }).catch(() => { throw new Error("a tap on the page shown opens no menu"); });
    return page.locator(".st-page-menu button");
  };
  await step("a page gets a name", async (before) => {
    const index = await s.shownPage();
    await press((await menu()).first());
    await page.locator(".st-page-field").waitFor({ timeout: 2000 });
    await page.keyboard.insertText("QA 1");
    await page.keyboard.press("Enter");
    return renamePage(before, index, "QA 1");
  });
  await goTo(0);
  await step("a page dragged to another place", async (before) => {
    await page.locator(".st-pages ol").evaluate((el) => { el.scrollTop = 0; });
    const one = await s.middleOf(s.pageButton(0)), two = await s.middleOf(s.pageButton(1));
    await s.take(two);
    await s.glide({ x: two.point.x + 4, y: two.point.y - (two.box.y - one.box.y) });
    await s.wait(80);
    await s.send("up");
    await s.wait(260);
    return movePage(before, 1, 0);
  }, async () => ((await s.shownPage()) === 1 ? null : "the page shown is another one now"));
  await step("a page moved down in its menu", async (before) => {
    const index = await s.shownPage();
    await press((await menu()).nth(2));
    await s.wait(260);
    await page.keyboard.press("Escape");
    return movePage(before, index, index + 1);
  });
  await step("a page deleted in its menu", async (before) => {
    const index = await s.shownPage();
    await press((await menu()).last());
    return removePage(before, index);
  }, wayBack);
  await back("that undone in its message", s.undoInMessage);

  // The other side.
  const index = s.last().pages.findIndex((p) => p.follow === cross && p.widgets.length > 0);
  if (index >= 0) {
    await goTo(index);
    await step("the device turned", async () => { await press(s.sideButton(cross)); await probe("settled"); }, async () => ((await s.shownSide()) === cross ? null : "it did not turn"));
    await step("a card moved on the side that arranged itself", s.dragCard(s.last().pages[index].widgets[0].kind, (board, size, own) => ({ x: own.x + size.w <= board.cols - size.w ? board.cols - size.w : 0, y: own.y })),
      () => s.says(cross === "landscape" ? "Das Querformat ordnest du ab jetzt selbst an." : "Das Hochformat ordnest du ab jetzt selbst an."));
    for (const on of [true, false]) await step(`"arranges itself" ${on ? "on" : "off"}`, async (before) => {
      const itself = await page.locator(".st-itself").isVisible().catch(() => false) ? page.locator(".st-itself") : await s.inMenu(sideMore, ".st-itself");
      if (!itself) return "there is no switch for it";
      await press(itself);
      if (await page.locator(".studio-popover").count()) await page.keyboard.press("Escape");
      return on ? letPageFollow(before, index, cross) ?? before : holdPageSide(before, index, cross);
    });
    await turn(main);
  }

  // The settings of a card.
  await goTo(0);
  await step("a card's settings: another name", async (before) => {
    // One that shows its name on the device.
    const named = await (await rig.frame()).evaluate(() => [...document.querySelectorAll<HTMLElement>(".grid-stack-item[gs-id]")]
      .filter((el) => { const name = el.querySelector(".widget-heading-text"); return !!name && name.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && name.getBoundingClientRect().width > 20; }).map((el) => el.getAttribute("gs-id")!)) ?? [];
    const id = named[0];
    if (!id) return "no card on the device shows its name";
    if (!await s.isChosen(id)) await press(s.cardOf(id));
    await press(page.locator(".st-card-buttons button").first());
    await page.locator(".card-settings").waitFor({ timeout: 2500 });
    const look = page.locator(".card-settings details.widget-section").first();
    if (!await look.evaluate((el: HTMLDetailsElement) => el.open)) await press(look.locator("summary"), ".card-settings");
    const field = page.locator(".card-settings input[maxlength='60']");
    await press(field, ".card-settings");
    await field.selectText();
    await page.keyboard.insertText("QA Name");
    const there = await page.waitForFunction((id) => [...(document.querySelector<HTMLIFrameElement>(".st-stage .preview-device iframe")?.contentDocument?.querySelectorAll(".grid-stack-item[gs-id]") ?? [])]
      .find((el) => el.getAttribute("gs-id") === id)?.querySelector(".widget-heading-text")?.textContent === "QA Name", id, { timeout: 1500 }).then(() => true, () => false);
    await press(page.locator(".card-settings-back"));
    return there ? { ...before, pages: before.pages.map((p) => ({ ...p, widgets: p.widgets.map((w) => (w.id === id ? { ...w, config: { ...w.config, title: "QA Name" } } : w)) })) } : "the device does not show it at once";
  }, async () => ((await page.locator(".card-settings").count()) ? "its settings stay open" : null));
  await step("a card doubled", async (before) => {
    const id = before.pages[0].widgets[0].id;
    if (!await s.isChosen(id)) await press(s.cardOf(id));
    const plain = page.locator(".st-card-buttons button", { hasText: say("Duplizieren") }), twice = await plain.count() ? plain : await s.inMenu(cardMore, entryOf(say("Duplizieren")));
    if (!twice) return "there is no button for it";
    await press(twice);
    return duplicateWidget(before, id, main)?.set ?? before;
  });
  await goTo(0);
  await step("a card to another page in its menu", async (before) => {
    const id = before.pages[0].widgets[0].id;
    if (!await s.isChosen(id)) await press(s.cardOf(id));
    const to = await s.inMenu(cardMore, ".st-menu-pages button");
    if (!to) return "there is no menu for it";
    await press(to);
    return moveToPage(before, id, 1, main) ?? before;
  }, async () => ((await s.shownPage()) === 1 ? null : "that page is not shown"));

  // Back and forth.
  await s.allTheWay("everything undone", "back");
  await s.allTheWay("everything done again", "forth");
  await step("all changes discarded", async () => {
    const entry = await s.inMenu(moreActions, entryOf(say("Änderungen verwerfen")));
    if (!entry) return "there is no menu with that";
    await press(entry);
    return start;
  }, wayBack);

  // The device goes away while one of its cards is in the hand (unpaired, or removed on the PC).
  await goTo(0);
  await step("the device goes while a card is in the hand", async (before) => {
    const stage = (await page.locator(".st-stage").boundingBox())!;
    await lift(before, before.pages[0].widgets[0].kind);
    await s.glide({ x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 });
    await rig.remote({ devices: devices.filter((d) => d.form !== form) });
    await s.wait(400);
    const { on } = await probe("hand");
    await s.send("up");
    await s.landed();
    const other = await page.locator(".phone-studio").getAttribute("data-form");
    await rig.remote({ devices });
    await page.waitForFunction((count) => document.querySelectorAll(".st-device").length === count, devices.length, { timeout: 4000 });
    await rig.choose(form === "phone" ? 0 : 1);
    await probe("settled");
    return on ? "something stays in the hand" : other === form ? "the stage still shows the device that is gone" : undefined;
  });
  return s;
}
/** The same in a few steps, for a look in between: from the shelf, about the device, larger, turned, back and forth. */
export async function walkBriefly(walk: Walk): Promise<Steps> {
  const s = stepsOf(walk), { form } = walk, main = usualSide(form), { step, press } = s;
  await s.turn(main);
  await s.goTo(0);
  const start = await s.begin();
  await step("a widget from the shelf to a free place", s.dragNew("timer", bottomRight), (now) => s.chosenIs("timer", now));
  await step("a widget with one tap", async (before) => { await press(await s.tileOf("micmute"), ".shelf-list"); return addWidget(before, 0, { kind: "micmute", preset: "medium" }, main)?.set; });
  await step("a card to another place", s.dragCard("timer", (board, size) => ({ x: 0, y: board.rows - size.h })));
  await step("a card pulled larger", s.pull("timer", [0, -1], { w: 0, h: 1 }));
  await step("the device turned", async () => { await s.turn(otherSide(main)); }, async () => ((await s.shownSide()) === otherSide(main) ? null : "it did not turn"));
  await s.turn(main);
  await s.allTheWay("everything undone", "back");
  await s.allTheWay("everything done again", "forth");
  await step("all changes discarded", async () => {
    const entry = await s.inMenu(moreActions, entryOf(walk.rig.say("Änderungen verwerfen")));
    if (!entry) return "there is no menu with that";
    await press(entry);
    return start;
  });
  return s;
}

/* ---------- the whole way with the keyboard ---------- */
export async function walkByKeys(walk: Walk): Promise<Steps> {
  const s = stepsOf(walk), { rig, form } = walk, { page, probe } = rig, main = usualSide(form), cross = otherSide(main), { step } = s;
  await rig.turn(main);
  if ((await s.shownPage()) !== 0) await rig.press(".st-pages .st-page", 0);
  await probe("settled");
  await s.begin();
  const key = (name: string) => page.keyboard.press(name);
  const focused = async () => { const { place, what } = await probe("focus"); return `the focus is on ${what} (${place})`; };
  const isIn = async (place: string) => ((await probe("focus")).place === place ? null : focused());
  const placeNow = (set: PageSet, id: string) => placeOf(set.pages[pageOf(set, id)], widgetOf(set, id)!, main)!;
  const onCard = async (id: string) => ((await page.evaluate((id) => (document.activeElement as HTMLElement | null)?.dataset.card === id, id)) ? null : focused());
  const spoken = async () => ((await page.locator(".st-over [role=status]").textContent())?.trim() ? null : "a screen reader hears nothing");

  await step("a widget with Enter on its tile", async (before) => {
    await (await s.tileOf("timer")).focus();
    await key("Enter");
    return addWidget(before, 0, { kind: "timer", preset: "medium" }, main)?.set;
  }, () => isIn("left column"));
  const id = s.last().pages[0].widgets.at(-1)!.id, focusCard = () => s.cardOf(id).focus();
  for (const [name, dx, dy] of [["ArrowDown", 0, 1], ["ArrowRight", 1, 0], ["ArrowUp", 0, -1], ["ArrowLeft", -1, 0]] as const)
    await step(`a card moved with ${name}`, async (before) => { await focusCard(); await key(name); return moveBy(before, id, main, dx, dy) ?? before; }, async () => (await onCard(id)) ?? spoken());
  for (const [name, dx, dy] of [["ArrowRight", 1, 0], ["ArrowDown", 0, 1], ["ArrowLeft", -1, 0], ["ArrowUp", 0, -1]] as const)
    await step(`its size with Shift and ${name}`, async (before) => {
      await focusCard();
      await key(`Shift+${name}`);
      const own = placeNow(before, id), next = { w: own.w + dx, h: own.h + dy };
      const plan = [{ x: own.x, y: own.y }, { x: own.x - Math.max(0, dx), y: own.y - Math.max(0, dy) }].map((corner) => planResize(before, id, main, { ...corner, ...next })).find((found) => found && !sameSize(found.place, own));
      return (plan && dropMove(before, id, 0, main, plan)) ?? before;
    }, async () => (await onCard(id)) ?? spoken());
  await step("its settings with Enter, back with Escape", async () => {
    await focusCard();
    await key("Enter");
    await page.locator(".card-settings").waitFor({ timeout: 2500 });
    const { place, what } = await probe("focus");
    await key("Escape");
    await page.locator(".card-settings").waitFor({ state: "detached", timeout: 2500 }).catch(() => { throw new Error("Escape does not close them"); });
    return place === "left column" ? undefined : `the focus does not come along (${what})`;
  }, () => onCard(id));
  await step("to the next page with PageDown", async (before) => { await focusCard(); await key("PageDown"); return moveToPage(before, id, 1, main) ?? before; },
    async (now) => (pageOf(now, id) === 1 ? (await onCard(id)) ?? ((await s.shownPage()) === 1 ? null : "that page is not shown") : null));
  await step("and back with PageUp", async (before) => { await focusCard(); await key("PageUp"); return moveToPage(before, id, 0, main) ?? before; }, () => onCard(id));
  await step("removed with Delete", async (before) => { await focusCard(); await key("Delete"); return removeWidget(before, id, main); }, () => isIn("stage"));
  await s.back("undone with Ctrl+Z", () => key("Control+z"));
  await s.forth("done again with Ctrl+Y", () => key("Control+y"));
  await s.back("undone with Ctrl+Z again", () => key("Control+z"));
  await s.forth("done again with Ctrl+Shift+Z", () => key("Control+Shift+z"));

  // Pages.
  const focusPage = () => page.locator(".st-pages [aria-current=page]").focus();
  await step("the next page with ArrowDown", async () => { await focusPage(); await key("ArrowDown"); await probe("settled"); }, async () => ((await s.shownPage()) === 1 ? isIn("pages") : "it is not shown"));
  await step("a page sorted with Shift and ArrowUp", async (before) => { await focusPage(); await key("Shift+ArrowUp"); await s.wait(260); return movePage(before, 1, 0); }, async () => ((await s.shownPage()) === 0 ? isIn("pages") : "another page is shown now"));
  await step("a page's name with F2", async (before) => {
    await focusPage();
    await key("F2");
    await page.locator(".st-page-field").waitFor({ timeout: 2000 });
    await page.keyboard.insertText("QA 2");
    await key("Enter");
    return renamePage(before, 0, "QA 2");
  }, () => isIn("pages"));
  await step("a name given up with Escape", async () => { await focusPage(); await key("F2"); await page.locator(".st-page-field").waitFor({ timeout: 2000 }); await page.keyboard.insertText("no"); await key("Escape"); }, () => isIn("pages"));
  await step("a page's menu with Enter, closed with Escape", async () => {
    await focusPage();
    await key("Enter");
    await page.locator(".st-page-menu").waitFor({ timeout: 2000 });
    const wrong = await page.evaluate(() => !!document.activeElement?.closest(".st-page-menu")) ? undefined : await focused();
    await key("Escape");
    await page.locator(".st-page-menu").waitFor({ state: "detached", timeout: 2000 }).catch(() => { throw new Error("Escape does not close it"); });
    return wrong;
  }, () => isIn("pages"));

  // The switches.
  const [there, home] = main === "portrait" ? ["ArrowRight", "ArrowLeft"] : ["ArrowLeft", "ArrowRight"];
  await step("turned with an arrow", async () => { await s.sideButton(main).focus(); await key(there); await probe("settled"); }, async () => ((await s.shownSide()) === cross ? isIn("bar below") : "it did not turn"));
  await step("turned back", async () => { await s.sideButton(cross).focus(); await key(home); await probe("settled"); }, async () => ((await s.shownSide()) === main ? null : "it did not turn"));
  await step("the other half and back", async () => {
    await page.locator(".st-halves [role=radio]").nth(0).focus();
    await key("ArrowRight");
    await page.locator(".phone-studio[data-half=settings]").waitFor({ timeout: 2000 });
    await key("ArrowLeft");
    await page.locator(".phone-studio[data-half=design]").waitFor({ timeout: 2000 });
  }, () => isIn("top bar"));

  // Every place is reached with Tab, and one sees where the focus is.
  await step("through the window with Tab", async () => {
    await page.locator(".st-device").first().focus();
    const seen = new Set<string>(), been = new Set<string>(), pale: string[] = [], outside: string[] = [], { width, height } = rig.size();
    for (let i = 0; i < 90; i++) {
      await s.wait(40);
      const now = await probe("focus");
      if (now.key && been.has(now.key)) break;
      been.add(now.key);
      seen.add(now.place);
      if (now.box) {
        if (now.box.x + now.box.w < 2 || now.box.y + now.box.h < 2 || now.box.x > width - 2 || now.box.y > height - 2) outside.push(now.what);
        const around = { x: Math.max(0, now.box.x - 6), y: Math.max(0, now.box.y - 6), w: now.box.w + 12, h: now.box.h + 12 }, lit = await rig.picture("png");
        await page.evaluate(() => { const w = window as unknown as { studioFocus?: HTMLElement }; w.studioFocus = document.activeElement as HTMLElement; w.studioFocus.blur(); });
        const plain = await rig.picture("png");
        await page.evaluate(() => { (window as unknown as { studioFocus?: HTMLElement }).studioFocus?.focus({ preventScroll: true }); });
        if ((await probe("differs", lit, plain, around)) < 40) pale.push(now.what);
      }
      await key("Tab");
    }
    const missing = ["top bar", "left column", "stage", "pages", "bar below"].filter((place) => !seen.has(place));
    if (missing.length) return `Tab never reaches: ${missing.join(", ")} (${been.size} stops)`;
    if (outside.length) return `the focus is out of sight on ${outside.slice(0, 4).join("; ")}`;
    if (pale.length) return `one cannot see the focus on ${pale.length} of ${been.size}: ${pale.slice(0, 4).join("; ")}`;
  });
  return s;
}

/* ---------- a device that shows the PC's pages, and none at all ---------- */
/** Looking changes nothing; the first change gives the device pages of its own, and undoing it takes them away again. */
export async function walkWithPc({ rig, note, form }: Walk): Promise<Steps> {
  const { page, probe, say } = rig, main = usualSide(form), s = stepsOf({ rig, input: "mouse", form, layoutId: "", note });
  const now = async () => { const { profile } = await s.savedNow(); return { profile, own: (profile.deviceLayouts ?? []).filter((l) => l.mode === "custom") }; };
  type Now = Awaited<ReturnType<typeof now>>;
  const start = (await now()).profile;
  const check = async (scene: string, act: () => Promise<string | void>, then: (now: Now) => string | null | undefined | Promise<string | null | undefined>) => {
    const issues: Issue[] = [];
    let wrong: string | void | null | undefined;
    try { wrong = await act(); } catch (error) { wrong = (error as Error).message.split("\n")[0]; }
    await probe("settled");
    const after = await now();
    wrong ??= await then(after);
    if (wrong) issues.push({ problem: "goes wrong", where: "window", detail: wrong });
    if (JSON.stringify(withoutDevices(after.profile)) !== JSON.stringify(withoutDevices(start))) issues.push({ problem: "the PC's own profile changed", where: "profile", detail: firstPath(withoutDevices(start), withoutDevices(after.profile)) });
    issues.push(...consoleErrors(rig));
    await note(scene, main, issues);
  };
  const pcPages = ({ own }: Now) => (own.length ? "the device still has pages of its own" : null);
  await check("only looked at", async () => {
    await s.turn(otherSide(main));
    await s.turn(main);
    await rig.chooseCard();
    await rig.press(".st-card-buttons button", 0);
    await page.locator(".card-settings").waitFor({ timeout: 2500 });
    await probe("settled");
    await rig.press(".st-card-buttons button", 0);
    await rig.half("settings");
    await rig.half("design");
  }, ({ profile }) => (JSON.stringify(profile) === JSON.stringify(start) ? null : `the profile changed: ${firstPath(start, profile)}`));
  const add = async () => { await s.press(await s.tileOf("micmute", "small"), ".shelf-list"); };
  await check("the first change", add, async ({ own }) => (own.length !== 1 ? `${own.length} layouts of its own instead of one`
    : !own[0].pages?.some((p) => p.widgets.some((w) => w.kind === "micmute")) ? "the new widget is not on it"
    : s.says(form === "phone" ? "Dieses Handy hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist." : "Dieses Tablet hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.")));
  await check("that undone in its message", s.undoInMessage, pcPages);
  await check("changed once more", add, ({ own }) => (own.length === 1 ? null : `${own.length} layouts of its own instead of one`));
  await check("like the PC again", async () => {
    const entry = await s.inMenu(moreActions, entryOf(say("Wieder wie am PC")));
    if (!entry) return "there is no menu with that";
    await s.press(entry);
    await page.waitForTimeout(400);
  }, pcPages);
  return s;
}
/** Without a device one can try everything out, and nothing of it is saved. */
export async function walkWithoutDevice({ rig, note, form }: Walk): Promise<Steps> {
  const { page, probe } = rig, main = usualSide(form), s = stepsOf({ rig, input: "mouse", form, layoutId: "", note }), start = await rig.profileNow();
  const cards = async () => (await probe("board"))?.cards ?? [], mutes = async () => (await cards()).filter((card) => card.kind === "micmute").length, dialog = page.locator("[role=dialog]:not(:has(.phone-studio))").first();
  const check = async (scene: string, act: () => Promise<string | void>) => {
    const issues: Issue[] = [];
    let wrong: string | void;
    try { wrong = await act(); } catch (error) { wrong = (error as Error).message.split("\n")[0]; }
    await probe("settled");
    await page.waitForTimeout(700);
    if (wrong) issues.push({ problem: "goes wrong", where: "window", detail: wrong });
    const now = await rig.profileNow();
    if (JSON.stringify(now) !== JSON.stringify(start)) issues.push({ problem: "something is saved without a device", where: "profile", detail: firstPath(start, now) });
    issues.push(...consoleErrors(rig));
    await note(scene, main, issues);
  };
  const before = JSON.stringify((await cards()).map((card) => `${card.kind} ${card.cells}`));
  await check("tried out: a widget with one tap", async () => { const had = await mutes(); await s.press(await s.tileOf("micmute", "small"), ".shelf-list"); await probe("settled"); return await mutes() > (await s.shownPage() ? 0 : had) ? undefined : "it is not on the page shown"; });
  await check("tried out: undone", async () => { await s.press(s.undoButton); await probe("settled"); await s.goTo(0); const now = JSON.stringify((await cards()).map((card) => `${card.kind} ${card.cells}`)); return now === before ? undefined : `${now} instead of ${before}`; });
  await check("tried out: the way to a device", async () => {
    await s.press(page.locator("button.st-pair"));
    await dialog.waitFor({ timeout: 3000 }).catch(() => { throw new Error("no window to pair a device"); });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached", timeout: 3000 }).catch(() => { throw new Error("Escape does not close it"); });
  });
  return s;
}

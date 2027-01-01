import { chromium, expect, test, type Browser, type CDPSession, type Page } from "@playwright/test";
import { demoBundle } from "../showcase/demo-data";
import { open, profileOf } from "../showcase/editorRig";
import { newWidget } from "../src/profile";
import type { WidgetKind } from "../src/types";
import { closeBrowser } from "./closeBrowser";

// A volume fader as the browser draws it, picture by picture: its area, the line at the area's end and the grip under the line are one
// thing and never come apart, while a finger pulls, when it lifts, and for the wheel. Read from the page, not from the stylesheet: a
// rule can look right and be dropped (droppedSelectors.test.ts). The built interface (dist) in Edge, the engine of WebView2, demo data.
test.setTimeout(180_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

/** One picture: where the area ends, the line and the grip (each as the place it marks), and the finger along the fader (px). */
interface Shot { time: number; finger: number | null; pulled: boolean; area: number; line: number; grip: number | null }
/** The dashboard with the mixer, the volume upright and the volume lying. */
async function dashboard(moves: boolean) {
  const look = { lang: "de", moves } as const, p = profileOf(look, false), cards: [WidgetKind, number, number, number, number][] = [["mixer", 0, 0, 14, 12], ["volume", 14, 0, 4, 12], ["volume", 18, 0, 6, 2]];
  p.shortcuts = [];
  p.layouts.standard[0].widgets = cards.map(([kind, x, y, w, h], i) => ({ ...newWidget(kind), id: `card-${i}`, x, y, w, h }));
  return open(browser, 1280, 800, look, p, ".mix-strip .fader-grip", demoBundle());
}
const places = { "a column of the mixer": ".mix-strip.kind-output", "the volume upright": '[gs-id="card-1"] .fader', "the volume lying": '[gs-id="card-2"] .fader' };

/** Looks at the fader with every picture while `act` runs, and for half a second after it. */
async function watch(page: Page, selector: string, act: () => Promise<void>): Promise<Shot[]> {
  await page.evaluate((selector) => {
    const w = window as unknown as { shots: Shot[]; on: boolean; finger: number | null }, el = document.querySelector<HTMLElement>(selector)!, lies = el.dataset.axis === "x";
    Object.assign(w, { shots: [], on: true, finger: null });
    for (const type of ["pointerdown", "pointermove"] as const) window.addEventListener(type, (event) => { w.finger = lies ? event.clientX : event.clientY; }, true);
    const area = el.querySelector(".level-bar > span")!, clear = el.querySelector(".fader-clear")!, grip = el.querySelector(".fader-grip")!;
    const look = () => {
      if (!w.on) return;
      const a = area.getBoundingClientRect(), c = clear.getBoundingClientRect(), g = grip.getBoundingClientRect(), line = getComputedStyle(clear, "::after"), mark = getComputedStyle(grip, "::before");
      // (The grip lies 9 px beside the line; a muted fader has none until it is pulled.)
      w.shots.push({ time: performance.now(), finger: w.finger, pulled: el.hasAttribute("data-dragging"), area: lies ? a.right : a.top, line: lies ? c.right - parseFloat(line.right) : c.top + parseFloat(line.top),
        grip: getComputedStyle(grip).display === "none" ? null : lies ? g.right - parseFloat(mark.right) + 9 : g.top + parseFloat(mark.top) - 9 });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, selector);
  await act();
  await page.waitForTimeout(500);
  return page.evaluate(() => { const w = window as unknown as { shots: Shot[]; on: boolean }; w.on = false; return w.shots; });
}
const finger = (cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1, radiusX: 6, radiusY: 6, force: 1 }] });
/** A finger along the fader, `way` px in `ms`. */
async function pull(page: Page, cdp: CDPSession, selector: string, way: number, ms: number) {
  const box = (await page.locator(selector).boundingBox())!, lies = (await page.locator(selector).getAttribute("data-axis")) === "x", x = box.x + box.width / 2 - (lies ? way / 2 : 0), y = box.y + box.height / 2 - (lies ? 0 : way / 2), start = performance.now();
  await finger(cdp, "touchStart", x, y);
  for (let part = 0; part < 1;) {
    part = Math.min(1, (performance.now() - start) / ms);
    await finger(cdp, "touchMove", x + (lies ? way * part : 0), y + (lies ? 0 : way * part));
    await page.waitForTimeout(6);
  }
  await finger(cdp, "touchEnd");
}
/** How far the line and the grip were from the area's end at most. */
const apart = (shots: Shot[]) => Math.max(...shots.flatMap((s) => [Math.abs(s.line - s.area), s.grip === null ? 0 : Math.abs(s.grip - s.area)]));
const distinct = (shots: Shot[]) => new Set(shots.map((s) => Math.round(s.area))).size;

for (const moves of [false, true]) test(`area, line and grip are one while a finger pulls and when it lifts, ${moves ? "with" : "without"} movement`, async () => {
  const { page, cdp, errors, close } = await dashboard(moves);
  for (const [name, selector] of Object.entries(places)) for (const muted of [false, true]) {
    if (muted) { await page.locator(`${selector} .level-tap`).evaluate((el) => { (el as HTMLElement).click(); }); await expect(page.locator(selector)).toHaveAttribute("data-muted", "true"); }
    const shots = await watch(page, selector, () => pull(page, cdp, selector, 110, 450)), pulled = shots.filter((s) => s.pulled), at = `${name}${muted ? ", muted" : ""}`;
    expect(pulled.length, at).toBeGreaterThan(5);
    expect(distinct(pulled), at).toBeGreaterThan(3);
    expect(apart(shots), at).toBeLessThan(1);
    // It stays where the finger left it, to the next whole percent.
    const left = shots.slice(shots.indexOf(pulled.at(-1)!) + 1), size = (await page.locator(selector).boundingBox())!;
    expect(Math.abs(left.at(-1)!.area - pulled.at(-1)!.area), at).toBeLessThan(Math.max(size.width, size.height) * .02);
    await page.waitForTimeout(2200);
  }
  expect(errors).toEqual([]);
  await close();
});

// (media/Loudness.tsx: the playing program below the buttons, and the output itself in the layer behind the output device.)
for (const moves of [false, true]) test(`the faders of the media view are one as well, ${moves ? "with" : "without"} movement`, async () => {
  const { page, cdp, errors, close } = await dashboard(moves);
  await page.evaluate(() => { (window as unknown as { __showcaseHotkey(action: string): void }).__showcaseHotkey("viewMedia"); });
  for (const [name, selector] of [["the player", ".mp-fader > .fader"], ["the output", ".mp-output .fader"]] as const) {
    if (name === "the output") await page.locator(".mp-out").click();
    await expect(page.locator(selector)).toBeVisible();
    await page.waitForTimeout(700);
    const shots = await watch(page, selector, () => pull(page, cdp, selector, 60, 450)), pulled = shots.filter((s) => s.pulled);
    expect(pulled.length, name).toBeGreaterThan(5);
    expect(distinct(pulled), name).toBeGreaterThan(3);
    expect(apart(shots), name).toBeLessThan(1);
  }
  expect(errors).toEqual([]);
  await close();
});

test("a slow finger moves it by single pixels, not by whole percents, and it keeps its distance to the finger", async () => {
  const { page, cdp, close } = await dashboard(false), selector = places["a column of the mixer"], high = (await page.locator(selector).boundingBox())!.height;
  // One percent of this column is more than that.
  expect(high / 100).toBeGreaterThan(4);
  const pulled = (await watch(page, selector, () => pull(page, cdp, selector, 60, 1500))).filter((s) => s.pulled && s.finger !== null);
  expect(distinct(pulled)).toBeGreaterThan(30);
  const between = pulled.map((s) => s.area - s.finger!);
  expect(Math.max(...between) - Math.min(...between)).toBeLessThan(4);
  await close();
});

test("the wheel moves all three together: gliding with movement, at once without it and while a game runs", async () => {
  for (const [moves, game] of [[true, false], [false, false], [true, true]] as const) {
    const { page, close } = await dashboard(moves), selector = places["a column of the mixer"], box = (await page.locator(selector).boundingBox())!, at = `${moves ? "with" : "without"} movement${game ? ", a game runs" : ""}`;
    if (game) { await page.evaluate(() => { (window as unknown as { __showcaseSetGaming(on: boolean): void }).__showcaseSetGaming(true); }); await expect(page.locator(".app")).toHaveClass(/game-running/); }
    await page.mouse.move(box.x + box.width / 2, box.y + 40);
    const shots = await watch(page, selector, async () => { await page.mouse.wheel(0, 120); });
    expect(Math.abs(shots.at(-1)!.area - shots[0].area), at).toBeGreaterThan(5);
    expect(apart(shots), at).toBeLessThan(1);
    if (moves && !game) expect(distinct(shots), at).toBeGreaterThan(3); else expect(distinct(shots), at).toBe(2);
    await close();
  }
});

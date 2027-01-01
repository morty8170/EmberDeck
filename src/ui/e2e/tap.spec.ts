import { test, chromium, expect, type Browser, type CDPSession, type Page } from "@playwright/test";
import path from "node:path";
import { closeBrowser } from "./closeBrowser";
import { changedLooks, keepLooks, shownRing } from "./untouched";
import { demoBundle } from "../showcase/demo-data";
import { installShim } from "../showcase/shim";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import type { WidgetConfig, WidgetKind } from "../src/types";

// After a tap nothing stays highlighted on the PC deck: the built interface (dist) in Edge, the engine of WebView2, with
// invented demo data (showcase/shim.ts answers every command, nothing reaches a PC). The finger is a real touch of the
// browser (Input.dispatchTouchEvent) without touch emulation, on a PC that has a mouse too: only so does (hover: hover)
// apply as on the deck, and only while no mouse has moved does :hover stay at the last touch as it does there.
// The phone page has the same check in WebKit (webkit-phone.spec.ts).
test.setTimeout(300_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

const cards: [WidgetKind, number, number, number, number, WidgetConfig?][] = [
  ["controls", 0, 0, 6, 6], ["shortcuts", 6, 0, 6, 6], ["media", 12, 0, 6, 6], ["sensors", 18, 0, 6, 6],
  ["weather", 0, 6, 4, 3], ["hdr", 0, 9, 4, 3], ["timer", 4, 6, 4, 6], ["homecontrols", 8, 6, 4, 6, { haEntities: ["light.desk", "light.ceiling", "switch.fan"] }],
  ["checklist", 12, 6, 4, 6, { lists: [{ id: "list", title: "Heute", items: [{ id: "a", text: "Pflanzen", done: false }, { id: "b", text: "Paket", done: true }] }] }],
  ["mixer", 16, 6, 4, 6],
  // Its arrows show for a finger only while it is down.
  ["photos", 20, 6, 4, 6, { photoSource: { id: "demo-photos", name: "Demo", kind: "folder" }, photoSeconds: 3600, photoTransition: "none" }],
];
async function open(forcedColors: "active" | "none" = "none") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, forcedColors });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage(), dist = path.resolve("dist");
  await page.route("https://emberdeck.local/**", (route) => {
    const request = new URL(route.request().url()).pathname, file = path.resolve(dist, "." + (request === "/" ? "/index.html" : request));
    return file.startsWith(dist + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  const profile = defaultProfile();
  profile.settings.schema = profileSchema;
  profile.settings.language = "de";
  profile.settings.autoMode = false;
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: "test-fixture", community: { done: true } };
  profile.layouts.standard[0].fine = true; // the raster of 24 x 12
  profile.layouts.standard[0].widgets = cards.map(([kind, x, y, w, h, config]) => ({ ...newWidget(kind), id: `tap-${kind}`, x, y, w, h, config: { ...newWidget(kind).config, ...config } }));
  await page.addInitScript((profile) => {
    if (window !== window.top) return;
    const listeners: ((event: { data: unknown }) => void)[] = [];
    Object.assign(window, { chrome: { webview: {
      addEventListener: (_: string, fn: (event: { data: unknown }) => void) => { listeners.push(fn); },
      removeEventListener: (_: string, fn: (event: { data: unknown }) => void) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
      postMessage: ({ id, method }: { id: string; method: string }) => queueMicrotask(() => {
        const result = method === "init" ? { profile, snapshot: {}, requests: [], notifications: [], version: "test-fixture", app: { version: "test-fixture", touch: true } } : method.endsWith(".list") ? [] : true;
        listeners.slice().forEach((fn) => fn({ data: { id, result } }));
      }),
    } } });
  }, profile);
  await page.addInitScript(installShim, demoBundle());
  await page.goto("https://emberdeck.local/");
  await page.waitForSelector(".widget");
  await page.waitForTimeout(1500);
  return { page, tap: finger(await context.newCDPSession(page)), end: () => closeBrowser(context) };
}
type Finger = (at: [number, number], how?: "tap" | "cancelled" | "away") => Promise<void>;
/** A finger: a tap, a touch Windows takes away (touchcancel), or one that leaves the control before it lifts. */
const finger = (cdp: CDPSession): Finger => async ([x, y], how = "tap") => {
  const at = (px: number, py: number) => [{ x: px, y: py, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(x, y) });
  await new Promise((done) => setTimeout(done, 60));
  if (how === "away") await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(x + 9, y > 400 ? y - 240 : y + 240) });
  await cdp.send("Input.dispatchTouchEvent", { type: how === "cancelled" ? "touchCancel" : "touchEnd", touchPoints: [] });
};
const shown = (page: Page, selector: string) => page.locator(selector).filter({ visible: true });
async function middle(page: Page, selector: string, n = 0): Promise<[number, number]> {
  const box = (await shown(page, selector).nth(n).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
}
const closeButton = '[role=dialog] button[aria-label="Schließen"]';
const dialogs = (page: Page) => page.locator("[role=dialog]");
const blur = (page: Page) => page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
/** The same moment without anything a tap can leave: the finger's last place on the empty wallpaper, no focus. A tile that is
 * on now is on there too, so only what the tap left behind differs. */
async function neutral(page: Page, tap: Finger, empty: [number, number] = [640, 3]) {
  await tap(empty);
  await blur(page);
  await page.waitForTimeout(400);
}

test("nothing stays highlighted after a tap on any card or the menu bar", async () => {
  const { page, tap, end } = await open();
  expect(await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches), "a PC with a mouse").toBe(true);
  const left: string[] = [];
  let taps = 0;
  const controls = [...cards.map(([kind]) => `[gs-id="tap-${kind}"] :is(button, summary, input[type=range]):not(:disabled)`), ".deck-dock .touch-action"];
  for (const selector of controls) for (const [n, how] of [[0, "tap"], [1, "tap"], [0, "cancelled"], [0, "away"]] as const) {
    if (await shown(page, selector).count() <= n) continue;
    await neutral(page, tap);
    await tap(await middle(page, selector, n), how);
    taps++;
    // (A volume shows what was set for 1.5 s, then what the PC says; the demo PC says it every 2 s only.)
    await page.waitForTimeout(selector.includes("tap-controls") ? 2700 : 1000);
    if (await dialogs(page).count()) { await tap(await middle(page, closeButton)); await expect(dialogs(page)).toHaveCount(0); await page.waitForTimeout(1000); }
    await keepLooks(page, ".app", "tapped");
    await neutral(page, tap);
    await keepLooks(page, ".app", "neutral");
    left.push(...(await changedLooks(page, "neutral", "tapped")).map((what) => `${selector} ${n} ${how}: ${what}`));
  }
  expect(left).toEqual([]);
  expect(taps, "controls of every card").toBeGreaterThan(cards.length * 3);
  await end();
});

test("nothing stays highlighted after a window that a tap opened has closed again, however it closed", async () => {
  const { page, tap, end } = await open();
  const left: string[] = [];
  const byItself = () => shown(page, closeButton).first().evaluate((button) => { (button as HTMLElement).click(); });
  const ways: Record<string, () => Promise<void>> = {
    "with its button": async () => { await tap(await middle(page, closeButton)); },
    "by itself": byItself,
    // Letters from an on-screen keyboard arrive as keys, but nobody moves about the page with them.
    "by itself after typing": async () => {
      await page.evaluate(() => { const field = document.createElement("input"); field.id = "typed"; document.querySelector("[role=dialog] .dialog-content")!.prepend(field); });
      await tap(await middle(page, "#typed"));
      await page.keyboard.type("Milch");
      await page.keyboard.press("Enter");
      await byItself();
    },
    "by itself after a volume key": async () => { await page.keyboard.press("AudioVolumeUp"); await byItself(); },
  };
  for (const opener of ['[gs-id="tap-sensors"] .sensor-open', '[gs-id="tap-controls"] .volume-mixer', '[gs-id="tap-media"] .widget-open', ".deck-dock .touch-action"])
    for (const [how, close] of Object.entries(ways)) {
      await neutral(page, tap);
      await keepLooks(page, ".app", "before");
      await tap(await middle(page, opener));
      await expect(dialogs(page), opener).toHaveCount(1);
      await page.waitForTimeout(500);
      await close();
      await expect(dialogs(page)).toHaveCount(0);
      await page.waitForTimeout(1000);
      await keepLooks(page, ".app", "after");
      left.push(...(await changedLooks(page, "before", "after")).map((what) => `${opener}, closed ${how}: ${what}`));
    }
  expect(left).toEqual([]);
  await end();
});

test("the settings and the window for phones and tablets keep nothing highlighted either", async () => {
  const { page, tap, end } = await open();
  const left: string[] = [];
  const check = async (within: string, empty: string, selectors: string[]) => {
    let taps = 0;
    for (const selector of selectors) {
      if (!await shown(page, selector).count()) continue;
      const at = await middle(page, selector, Math.min(1, await shown(page, selector).count() - 1));
      await tap(at);
      taps++;
      await page.waitForTimeout(1000);
      await keepLooks(page, within, "tapped");
      await neutral(page, tap, await middle(page, empty));
      await keepLooks(page, within, "neutral");
      // The small pictures of the pages are drawn anew for another device.
      left.push(...(await changedLooks(page, "neutral", "tapped")).filter((what) => !what.startsWith("div.still")).map((what) => `${selector}: ${what}`));
    }
    expect(taps, `controls found in ${within}`).toBeGreaterThan(2);
  };
  await tap(await middle(page, 'button[aria-label="Einstellungen"]'));
  await expect(page.locator(".u-groups")).toBeVisible();
  await page.waitForTimeout(800);
  await check(".dialog", ".dialog h2", [".dialog .choice-chips > button", ".dialog .secondary-button", ".dialog input[type=checkbox]", ".u-sections button", ".u-groups > button"]);
  await shown(page, closeButton).first().evaluate((button) => { (button as HTMLElement).click(); });
  await page.evaluate(() => (window as unknown as { __showcaseSetRemote(patch: unknown): void }).__showcaseSetRemote({ usage: "devices" }));
  await expect(page.locator(".phone-studio .st-device").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3000);
  await check(".phone-studio", ".phone-studio h1, .phone-studio h2", [".st-device", ".st-side-switch [role=radio]", ".st-pages .st-page", ".shelf-boards > button", ".st-halves [role=radio]", ".device-settings-group h3 button"]);
  expect(left).toEqual([]);
  await end();
});

test("a mouse still shows what it is over, and nothing once it has left", async () => {
  const { page, tap, end } = await open();
  await keepLooks(page, ".app", "before");
  const tile = await middle(page, '[gs-id="tap-sensors"] .sensor-open');
  await page.mouse.move(...tile);
  await page.waitForTimeout(400);
  await keepLooks(page, ".app", "over");
  expect((await changedLooks(page, "before", "over")).join()).toContain("button.sensor-open");
  await page.mouse.down();
  await page.mouse.up();
  await expect(dialogs(page)).toHaveCount(1);
  await page.waitForTimeout(500);
  await tap(await middle(page, closeButton));
  await expect(dialogs(page)).toHaveCount(0);
  await page.waitForTimeout(1000);
  await keepLooks(page, ".app", "after");
  expect(await changedLooks(page, "before", "after")).toEqual([]);
  await end();
});

for (const contrast of ["none", "active"] as const) test(`the keyboard shows its frame at once, also right after a tap (contrast theme: ${contrast})`, async () => {
  const { page, tap, end } = await open(contrast);
  await tap(await middle(page, '[gs-id="tap-controls"] .volume-mixer'));
  await expect(dialogs(page)).toHaveCount(1);
  await page.waitForTimeout(600);
  expect(await shownRing(page), "after the tap").toBe("");
  await page.keyboard.press("Tab");
  expect(await shownRing(page), "Tab in the window").toMatch(/\dpx$/);
  await page.keyboard.press("Escape");
  await expect(dialogs(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.activeElement?.classList.contains("volume-mixer")), "the focus is back on the button").toBe(true);
  expect(await shownRing(page), "closed with Escape").toMatch(/\dpx$/);
  await page.keyboard.press("Tab");
  expect(await shownRing(page), "Tab on the page").toMatch(/\dpx$/);
  await end();
});

import { test, chromium, expect, type Browser, type Locator, type Page } from "@playwright/test";
import path from "node:path";
import { closeBrowser } from "./closeBrowser";
import { availablePacks } from "../src/themePacks";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import type { Profile } from "../src/types";
import { demoBundle } from "../showcase/demo-data";

// Interaction states of the built interface (dist) in Edge with invented demo data: the keyboard ring on every kind of
// surface in every theme, light and dark, Classic and Glass, with own accent colours too; a press that moves nothing with
// reduced motion or while a game runs; a refused value and the selected state in a Windows contrast theme.
// The ring is measured in the picture, not from the styles: each pixel it draws against the same pixel without it.
// Opt-in like ui-audit.spec.ts, takes about ten minutes (the ring in every theme; the rest a few seconds):
//   $env:EMBERDECK_AUDIT=1; npx playwright test e2e/focus.spec.ts
test.skip(!process.env.EMBERDECK_AUDIT, "Opt-in: set EMBERDECK_AUDIT=1");
test.setTimeout(1_800_000);

let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

async function open(tweak: (p: Profile) => void, options: { reducedMotion?: "reduce" | "no-preference"; forcedColors?: "active" } = {}): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference", ...options });
  const page = await context.newPage();
  const dist = path.resolve("dist");
  await page.route("https://emberdeck.local/**", (route) => {
    const request = new URL(route.request().url()).pathname;
    const file = path.resolve(dist, "." + (request === "/" ? "/index.html" : request));
    return file.startsWith(dist + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  const profile = defaultProfile();
  profile.settings.schema = profileSchema; // as saved by this version: no migration switches the motion off again
  profile.settings.autoMode = false;
  profile.settings.dnd = true; // one tile that is on
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: "test-fixture", community: { done: true } };
  profile.settings.claudeLimitsAuto = true;
  tweak(profile);
  const demo = demoBundle();
  const snapshot = structuredClone(demo.snapshot);
  if (snapshot.media) snapshot.media.playing = false;
  await page.addInitScript(({ profile, snapshot, notifications }) => {
    const listeners: ((event: { data: unknown }) => void)[] = [];
    const answer = (method: string) => method === "init" ? { profile, snapshot, requests: [], notifications, version: "test-fixture" }
      : method === "settings.read" ? { autostartEnabled: false } : method === "profile.save" ? true : method.endsWith(".list") ? [] : null;
    const emit = (data: unknown) => listeners.slice().forEach((fn) => fn({ data }));
    Object.assign(window, { chrome: { webview: {
      addEventListener: (_: string, fn: (event: { data: unknown }) => void) => { listeners.push(fn); },
      removeEventListener: (_: string, fn: (event: { data: unknown }) => void) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
      postMessage: (request: { id: string; method: string }) => queueMicrotask(() => emit({ id: request.id, result: answer(request.method) })),
    } } });
    setInterval(() => emit({ event: "snapshot", data: structuredClone(snapshot) }), 2000);
  }, { profile, snapshot, notifications: demo.notifications });
  await page.goto("https://emberdeck.local/");
  await page.waitForSelector(".widget");
  await page.waitForTimeout(400);
  return page;
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first();
async function openSettings(page: Page, group: string, section: string) {
  if (!await page.locator(".u-groups").count()) await button(page, "Einstellungen").click();
  await page.locator(".u-groups").getByRole("button", { name: group, exact: true }).click();
  await page.locator(".u-sections").getByRole("button", { name: section, exact: true }).click();
  await page.waitForTimeout(250);
}

/** Share of the control's outline the ring covers with at least 3:1 (one pixel around it is 1). */
async function ring(page: Page, target: Locator): Promise<number> {
  await target.scrollIntoViewIfNeeded();
  await page.keyboard.press("Tab"); // keyboard in use, so :focus-visible applies
  await target.evaluate((e) => (e as HTMLElement).focus());
  expect(await target.evaluate((e) => e.matches(":focus-visible"))).toBe(true);
  const box = (await target.boundingBox())!;
  const clip = { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: box.width + 16, height: box.height + 16 };
  let best = 0;
  // A frame may still be missing on a busy PC: a second look before the ring counts as absent.
  for (const wait of [120, 500]) {
    await target.evaluate((e) => (e as HTMLElement).focus());
    await page.waitForTimeout(wait);
    const on = (await page.screenshot({ clip })).toString("base64");
    await target.evaluate((e) => (e as HTMLElement).blur());
    await page.waitForTimeout(wait);
    const off = (await page.screenshot({ clip })).toString("base64");
    const strong = await page.evaluate(async ([a, b]) => {
      const pixels = async (png: string) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))]));
        const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      };
      const [x, y] = [await pixels(a), await pixels(b)];
      const linear = (v: number) => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
      const light = (d: Uint8ClampedArray, i: number) => .2126 * linear(d[i]) + .7152 * linear(d[i + 1]) + .0722 * linear(d[i + 2]);
      let count = 0;
      for (let i = 0; i < x.length; i += 4) {
        const [hi, lo] = [light(x, i), light(y, i)].sort((p, q) => q - p);
        if ((hi + .05) / (lo + .05) >= 3) count++;
      }
      return count;
    }, [on, off]);
    best = Math.max(best, strong / (2 * (box.width + box.height)));
    if (best >= 1) break;
  }
  return best;
}

const own = [["yellow", "#ffee00"], ["navy", "#101a60"], ["white", "#ffffff"], ["black", "#000000"], ["grey", "#808080"]];
const looks = (["dark", "light"] as const).flatMap((scheme) => [
  ...availablePacks().map((pack) => ({ name: `${pack.id} ${scheme}`, style: pack.id, scheme, accent: pack.accent[scheme] })),
  ...own.map(([name, accent]) => ({ name: `ember ${scheme}, own ${name}`, style: "ember" as const, scheme, accent })),
]);
for (const design of ["classic", "glass"] as const) test(`keyboard focus reaches 3:1 on every surface (${design})`, async () => {
  const weak: string[] = [];
  for (const look of looks) {
    const page = await open((p) => { p.settings.interfaceDesign = design; p.settings.style = look.style; p.settings.decor = { scheme: look.scheme, particles: "none", mascot: false }; p.settings.accent = look.accent; });
    const check = async (names: Record<string, string>) => {
      for (const [name, selector] of Object.entries(names)) {
        const target = page.locator(selector).filter({ visible: true }).first();
        await expect(target, `${look.name}: ${name}`).toBeVisible();
        const cover = await ring(page, target);
        if (cover < 1) weak.push(`${look.name}: ${name} ${cover.toFixed(2)}`);
      }
    };
    await check({ "menu bar": ".deck-dock .touch-action", play: ".widget .play-button", tile: ".widget .deck-tile:not(.on)", "tile that is on": ".widget .deck-tile.on", shortcut: ".widget .shortcut-button" });
    await openSettings(page, "Aussehen", "Darstellung");
    await check({ "active group": ".u-groups > button.active", group: ".u-groups > button:not(.active)", "active choice": ".settings-pane .choice-chips > button.active", choice: ".settings-pane .choice-chips > button:not(.active)",
      "secondary button": ".settings-pane .secondary-button", "switch on": ".settings-pane input[role=switch]:checked", "switch off": ".settings-pane input[role=switch]:not(:checked)", close: ".dialog-header .icon-button" });
    await openSettings(page, "Hilfe & Sicherheit", "Hilfe & Info");
    await check({ "primary button": ".settings-pane .primary-button:not(:disabled)" });
    await closeBrowser(page.context());
  }
  expect(weak).toEqual([]);
});

test("a press moves nothing with reduced motion or while a game runs", async () => {
  const pressed = async (page: Page, target: Locator) => {
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(500); // the way there takes 120 ms
    const state = await target.evaluate((e) => ({ scale: getComputedStyle(e).scale, light: getComputedStyle(e).filter, inner: [...e.querySelectorAll("svg, span")].map((x) => getComputedStyle(x)).some((s) => s.scale !== "none") }));
    await page.mouse.move(2, 2);
    await page.mouse.up();
    return state;
  };
  const cases = [
    { name: "motion on", tweak: (p: Profile) => { p.settings.reducedMotion = false; }, options: {}, scale: "0.98" },
    { name: "app", tweak: (p: Profile) => { p.settings.reducedMotion = true; }, options: {}, scale: "none" },
    { name: "system", tweak: (p: Profile) => { p.settings.reducedMotion = false; }, options: { reducedMotion: "reduce" as const }, scale: "none" },
    { name: "game", tweak: (p: Profile) => { p.settings.reducedMotion = false; }, options: {}, scale: "none", game: true },
  ];
  for (const { name, tweak, options, scale, game } of cases) {
    const page = await open(tweak, options);
    if (game) await page.evaluate(() => document.querySelector(".app")!.classList.add("game-running"));
    const tile = await pressed(page, page.locator(".widget .deck-tile:not(.on)").first());
    expect(tile, name).toEqual({ scale, light: "brightness(1.2)", inner: false });
    await button(page, "Einstellungen").click();
    await page.waitForTimeout(300);
    if (game) await page.evaluate(() => document.querySelector(".app")!.classList.add("game-running"));
    expect((await pressed(page, page.locator(".u-groups > button.active"))).scale, `${name}, dialog`).toBe(scale);
    // The arrow of an opened section keeps its half turn while it is pressed.
    await openSettings(page, "Verbindungen", "Integrationen");
    const service = page.locator(".pref-service > summary").first();
    await service.click();
    const box = (await service.boundingBox())!;
    const turn = () => service.locator(":scope > svg").last().evaluate((e) => getComputedStyle(e).transform);
    const opened = await turn();
    await page.mouse.move(box.x + 30, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(200);
    expect(opened, name).toBe("matrix(-1, 0, 0, -1, 0, 0)");
    expect(await turn(), name).toBe(opened);
    await closeBrowser(page.context());
  }
});

test("a refused value shows its edge, before and after the settings were open", async () => {
  const page = await open((p) => { p.layouts.standard[0].widgets = [{ ...newWidget("timer"), x: 0, y: 0, w: 6, h: 6 }]; });
  const refused = async () => {
    await page.locator(".timer-presets button", { hasText: "Eigene" }).click();
    const field = page.locator(".own-input").first();
    const edge = () => field.evaluate((e) => getComputedStyle(e).borderTopColor);
    const calm = await edge();
    await field.fill("99");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    const color = await edge();
    expect(color).not.toBe(calm);
    await page.keyboard.press("Escape");
    return color;
  };
  const before = await refused();
  await openSettings(page, "Aussehen", "Darstellung");
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
  expect(await refused()).toBe(before);
});

test("a Windows contrast theme keeps edges, sizes and the selected state", async () => {
  const page = await open((p) => { p.settings.interfaceDesign = "glass"; }, { forcedColors: "active" });
  await openSettings(page, "Aussehen", "Darstellung");
  const look = (selector: string) => page.locator(selector).filter({ visible: true }).first().evaluate((e) => {
    const s = getComputedStyle(e);
    return { edge: parseFloat(s.borderTopWidth), color: s.borderTopColor, height: Math.round(e.getBoundingClientRect().height) };
  });
  const highlight = await page.evaluate(() => { const e = document.createElement("i"); e.style.color = "Highlight"; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; });
  for (const [selected, other] of [[".settings-pane .choice-chips > button.active", ".settings-pane .choice-chips > button:not(.active)"], [".u-groups > button.active", ".u-groups > button:not(.active)"], [".u-sections button[aria-current=page]", ".u-sections button:not([aria-current])"]]) {
    const on = await look(selected), off = await look(other);
    expect(on, selected).toMatchObject({ edge: 2, color: highlight });
    expect(off.edge, other).toBe(1);
    expect(off.color, other).not.toBe(highlight);
    expect(Math.min(on.height, off.height), selected).toBeGreaterThanOrEqual(44);
  }
  await openSettings(page, "Aussehen", "Themes");
  expect(await look(".design-option[aria-pressed=true]")).toMatchObject({ edge: 2, color: highlight });
});

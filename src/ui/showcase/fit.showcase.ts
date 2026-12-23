// Screen fit: EmberDeck must be completely visible on every screen. Every dashboard template (each of its pages) and
// every fixed view is rendered by the REAL EmberDeck host (isolated --data-dir, demo data through shim.ts) at many screen
// sizes, landscape and portrait, with Windows scaling and EmberDeck's own display size ("Anzeigegröße") folded into the
// CSS size (1080 × 1920 at 125 % with 120 % display size = 720 × 1280 CSS px). Reported:
//   - "out of window": a visible element reaching past the window edge (what a person would see cut off)
//   - "page scroll": the page itself scrolls (the dashboard is built to fit the window)
//   - "menu bar" / "card": the menu bar or a widget card not fully inside the window
//   - "content wider than card": a card's content wider than the card (cut off inside the card)
// Findings go to artifacts/qa/fit-<language>/report.json and summary.txt; a screenshot per failure. The run fails when
// anything sticks out of the window. Run: scripts/showcase/Test-Fit.ps1 (nothing is published from here).
import { test, chromium, type Browser, type CDPSession, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { installShim } from "./shim";
import { demoBundle } from "./demo-data";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import { everyPageFine } from "../src/finePages";
import { allCapabilities, applyPreset, presets } from "../src/onboarding/presets";
import { fineUnit, toFinePage } from "../src/gridUnit";
import type { Page as DeckPage, Profile, WidgetConfig, WidgetKind } from "../src/types";
import { setLanguage, t } from "../src/i18n";

const port = process.env.EMBERDECK_SHOWCASE_PORT ?? "9232";
const lang = process.env.EMBERDECK_SHOWCASE_LANG === "de" ? "de" : "en";
const out = path.resolve(process.env.EMBERDECK_QA_OUT ?? `../../artifacts/qa/fit-${lang}`);
const quick = process.env.EMBERDECK_FIT_QUICK === "1";
setLanguage(lang);
const bundle = demoBundle();
let browser: Browser, page: Page, cdp: CDPSession;
let version = "";
test.describe.configure({ mode: "serial" });

/** Physical screens people use: small panels and bars, laptops, desktop and ultra-wide monitors, portrait screens. */
const physical: [number, number][] = [
  [800, 480], [1024, 600], [1280, 400], [1280, 720], [1280, 800], [1366, 768], [1540, 720], [1920, 480], [1920, 515],
  [1920, 1080], [1920, 1200], [2560, 1440], [2560, 1600], [3440, 1440], [3840, 2160],
  [480, 800], [600, 1024], [720, 1280], [800, 1280], [1080, 1920], [1200, 1920], [1440, 2560], [1600, 2560], [2160, 3840],
];
/** Windows scaling × EmberDeck display size, as one factor; only combinations that leave a usable window (short side
 * at least 360 CSS px). */
const factors = quick ? [1, 1.5, 2] : [1, 1.25, 1.5, 1.75, 2, 2.5];
const screens = physical.flatMap(([w, h]) => factors.map((f) => [w, h, f] as const))
  .filter(([w, h, f]) => Math.min(w, h) / f >= 360)
  .map(([w, h, f]) => ({ name: `${w}x${h}${f === 1 ? "" : `@${Math.round(f * 100)}`}`, width: Math.round(w / f), height: Math.round(h / f) }));

async function native<T = unknown>(method: string, args: unknown = {}): Promise<T> {
  return page.evaluate(({ method, args }) => new Promise((resolve, reject) => {
    const bridge = (window as any).chrome.webview;
    const id = crypto.randomUUID();
    const timer = setTimeout(() => reject(new Error(`native ${method} timed out`)), 30_000);
    const listener = (e: MessageEvent) => { if (e.data?.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method, args });
  }), { method, args }) as Promise<T>;
}
async function useProfile(profile: Profile) {
  const shape = (p: Profile) => JSON.stringify(p.layouts.standard.map((pg) => pg.widgets.map((w) => `${w.kind}@${w.x},${w.y}`)));
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.waitForTimeout(1200);
    await native("profile.save", profile);
    await page.reload();
    await page.waitForSelector(".workspace", { timeout: 30_000 });
    await page.waitForTimeout(1200);
    const saved = (await native<{ profile: Profile }>("init")).profile;
    if (shape(saved) === shape(profile) && !(await page.locator(".setup").count())) return;
  }
  throw new Error("Test profile could not be applied.");
}
/** The page of a template as a dashboard has it: in the extra fine raster since 0.35, or in the coarse one a person can
 * still choose afterwards. */
function demoProfile(presetId: string, pageIndex: number, raster: "fine" | "coarse" = "fine"): Profile {
  const preset = presets.find((p) => p.id === presetId)!;
  const p = applyPreset(defaultProfile(), preset, allCapabilities(), "replace");
  // One page at a time: the page under test is the first one.
  p.layouts.standard = [p.layouts.standard[pageIndex]];
  if (raster === "fine") everyPageFine(p);
  // Up to date: loading it changes nothing any more.
  p.settings.schema = profileSchema;
  p.settings.language = lang;
  p.settings.weather = { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" };
  p.settings.autoMode = false;
  p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: version, community: { done: true } };
  for (const w of p.layouts.standard.flatMap((pg) => pg.widgets)) if (w.kind === "homecontrols") w.config.haEntities = ["light.desk", "light.ceiling", "switch.fan", "scene.evening"];
  return p;
}
/** The 24-column raster (0.30.0): the balanced template doubled, with min/max temperatures and the media widget's
 * visualizer on, and a page of every card at its lowest fine height (three rows: clock, network, hardware as tiles,
 * bars and values, the single tiles). */
function finePages(): DeckPage[] {
  const balanced = toFinePage(applyPreset(defaultProfile(), presets.find((p) => p.id === "balanced")!, allCapabilities(), "replace").layouts.standard[0]);
  for (const w of balanced.widgets) { if (w.kind === "sensors") w.config.showRange = true; if (w.kind === "media") w.config.visualizer = "wave"; }
  const card = (kind: WidgetKind, x: number, y: number, w: number, h: number, config: WidgetConfig = {}) => ({ ...newWidget(kind, x, y, fineUnit), w, h, config });
  const lowest: DeckPage = { id: "fit-fine-lowest", name: "Lowest", fine: true, widgets: [
    card("clock", 0, 0, 4, 3), card("network", 4, 0, 4, 3), card("sensors", 8, 0, 8, 3, { display: "graph", showRange: true }),
    card("sensors", 16, 0, 8, 3, { display: "bars" }), card("volume", 0, 3, 4, 3), card("micmute", 4, 3, 4, 3), card("dnd", 8, 3, 4, 3),
    card("sensors", 12, 3, 12, 3, { display: "numbers" }), card("media", 0, 6, 12, 6, { visualizer: "blocks" }), card("weather", 12, 6, 12, 6),
  ] };
  // Every clock design (0.34) at the clock's smallest fine size (4 × 3), with seconds and date where a design has them.
  const designs: WidgetConfig[] = [{}, { clockDesign: "flip" }, { clockDesign: "words" }, { clockDesign: "led" }, { clockDesign: "lcd" }, { clockDesign: "matrix" },
    { clockDesign: "minimal" }, { clockDesign: "outline" }, { clockDesign: "stacked" }, { clockDesign: "rings" }, { clockStyle: "analog" }, { clockDesign: "binary" },
    { clockDesign: "dayarc" }, { clockDesign: "world", clockZones: [{ zone: "America/New_York" }, { zone: "Asia/Tokyo" }, { zone: "Europe/London" }] },
    { clockStyle: "analog", clockDial: "orbit" }, { clockStyle: "analog", clockDial: "sector" }];
  const clocks: DeckPage = { id: "fit-fine-clocks", name: "Clocks", fine: true,
    widgets: designs.map((config, i) => card("clock", (i % 6) * 4, Math.floor(i / 6) * 3, 4, 3, { showSeconds: true, ...config })) };
  return [balanced, lowest, clocks];
}
function fineProfile(index: number): Profile {
  const p = demoProfile("balanced", 0);
  p.layouts.standard = [finePages()[index]];
  p.settings.columns = 24;
  return p;
}
async function openView(name: string) {
  await page.getByRole("button", { name: t("Ansichten"), exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: t(name), exact: true }).click();
  await page.waitForTimeout(1500);
}

type Finding = { target: string; screen: string; problem: string; detail: string };
const findings: Finding[] = [];
const shots = new Set<string>();
/** Waits until the page has settled at the new size instead of a fixed pause: the window reports the requested size,
 * two frames were drawn after the change, and the positions and sizes of the page, its first two levels, the cards and
 * the menu bar stayed the same for 150 ms (the layout follows resize events and ResizeObservers, no timers). Faster
 * than the old fixed pause when the page is quick, and still correct when the PC is busy: it waits up to 3 s, and never
 * less than the old pause while no frame was drawn. */
async function settle(width: number, height: number) {
  const pause = quick ? 500 : 800;
  await page.evaluate(() => {
    const w = window as unknown as { __fitFrames: number };
    w.__fitFrames = 0;
    const tick = () => { if (++w.__fitFrames < 2) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const start = Date.now();
  let last = "", stableSince = start;
  while (Date.now() - start < 3000) {
    await page.waitForTimeout(40);
    const now = await page.evaluate(() => {
      const parts: number[] = [innerWidth, innerHeight, document.documentElement.scrollWidth, document.documentElement.scrollHeight];
      for (const e of document.querySelectorAll(".app > *, .app > * > *, .grid-stack-item, .deck-dock")) {
        const b = e.getBoundingClientRect();
        parts.push(Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height));
      }
      return { shape: parts.join(","), frames: (window as unknown as { __fitFrames: number }).__fitFrames, width: innerWidth, height: innerHeight };
    });
    if (now.shape !== last) { last = now.shape; stableSince = Date.now(); continue; }
    const sized = now.width === width && now.height === height;
    if (sized && Date.now() - stableSince >= 150 && (now.frames >= 2 || Date.now() - start >= pause)) return;
  }
}
async function check(target: string, screen: { name: string; width: number; height: number }) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: screen.width, height: screen.height, deviceScaleFactor: 1, mobile: false });
  await settle(screen.width, screen.height);
  const issues = await page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const found: { problem: string; detail: string }[] = [];
    const name = (e: Element) => `${e.tagName.toLowerCase()}${typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 3).join(".") : ""}`;
    const shown = (e: Element) => { const s = getComputedStyle(e); return s.display !== "none" && s.visibility !== "hidden" && +s.opacity > 0.05; };
    // Inside an ancestor that clips (scroll lists, cards) and is itself inside the window: not visible outside.
    const clipped = (e: Element) => {
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/(hidden|auto|scroll|clip)/.test(s.overflowX + s.overflowY)) { const b = p.getBoundingClientRect(); if (b.left >= -1 && b.top >= -1 && b.right <= vw + 1 && b.bottom <= vh + 1) return true; }
      }
      return false;
    };
    const doc = document.documentElement;
    if (doc.scrollWidth > vw + 1 || doc.scrollHeight > vh + 1) found.push({ problem: "page scroll", detail: `${doc.scrollWidth}x${doc.scrollHeight} > ${vw}x${vh}` });
    const out: Element[] = [];
    for (const e of document.querySelectorAll(".app *")) {
      const b = e.getBoundingClientRect();
      if (b.width < 2 || b.height < 2) continue;
      if (b.right <= vw + 1 && b.bottom <= vh + 1 && b.left >= -1 && b.top >= -1) continue;
      // Decoration that is meant to bleed (background art, particles, mascots, the theme layer) does not count.
      if (e.closest(".wallpaper, .theme-front, .fx-layer, .theme-back, [aria-hidden=true]")) continue;
      if (!shown(e) || clipped(e)) continue;
      out.push(e);
    }
    for (const e of out.filter((e) => !out.some((o) => o !== e && o.contains(e))).slice(0, 8)) {
      const b = e.getBoundingClientRect();
      found.push({ problem: "out of window", detail: `${name(e)} [${Math.round(b.left)},${Math.round(b.top)} → ${Math.round(b.right)},${Math.round(b.bottom)}]` });
    }
    const dock = document.querySelector(".deck-dock");
    if (dock && shown(dock)) { const b = dock.getBoundingClientRect(); if (b.left < -1 || b.right > vw + 1 || b.bottom > vh + 1) found.push({ problem: "menu bar", detail: `[${Math.round(b.left)} → ${Math.round(b.right)}, bottom ${Math.round(b.bottom)}]` }); }
    // Menu bar names: shown only when complete (otherwise the bar shows icons only).
    for (const label of document.querySelectorAll<HTMLElement>(".deck-dock .touch-action > span:not(.badge):not(.unread-dot)")) {
      if (!shown(label)) continue;
      const lines = label.getBoundingClientRect().height / (parseFloat(getComputedStyle(label).lineHeight) || parseFloat(getComputedStyle(label).fontSize) * 1.2);
      if (label.scrollWidth > label.clientWidth + 1 || lines > 1.5) found.push({ problem: "menu bar name cut", detail: `"${label.textContent}" ${label.clientWidth}px${lines > 1.5 ? ", two lines" : ""}` });
    }
    // Text squeezed by its card: a visible text line of which less than 60 % shows (a sliver, as on a too flat card).
    // Also the hardware tiles' temperature, memory and min/max lines (spans; seen cut by the graph in 0.30.0 work).
    for (const el of document.querySelectorAll<HTMLElement>(".widget-body :is(strong, h2, h3, h4, p, .sensor-detail)")) {
      if (!shown(el) || !el.textContent?.trim()) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 4) continue;
      let top = r.top, bottom = r.bottom;
      for (let p = el.parentElement; p && !p.classList.contains("grid-stack-item"); p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/(hidden|clip)/.test(s.overflowY)) { const b = p.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
        if (/(auto|scroll)/.test(s.overflowY)) { top = r.top; bottom = r.bottom; break; } // a scroll list: the rest is reachable
      }
      const line = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2;
      const visible = bottom - top;
      if (visible > 0 && visible < Math.min(line, r.height) * 0.6) {
        const kind = (el.closest(".grid-stack-item") as HTMLElement | null)?.dataset.widgetKind ?? "?";
        found.push({ problem: "text squeezed", detail: `${kind}: "${el.textContent.trim().slice(0, 30)}" ${Math.round(visible)} of ${Math.round(line)} px` });
      }
    }
    for (const item of document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")) {
      if (!shown(item)) continue;
      const b = item.getBoundingClientRect();
      const kind = item.dataset.widgetKind ?? "?";
      if (b.left < -1 || b.right > vw + 1 || b.bottom > vh + 1 || b.top < -1) found.push({ problem: "card", detail: `${kind} [${Math.round(b.left)},${Math.round(b.top)} → ${Math.round(b.right)},${Math.round(b.bottom)}]` });
      const body = item.querySelector<HTMLElement>(".widget-body");
      if (body && body.scrollWidth > body.clientWidth + 2) {
        const edge = body.getBoundingClientRect().right;
        const culprits = [...body.querySelectorAll("button, [role=button], img, svg, strong, span")].filter((e) => shown(e) && e.getBoundingClientRect().right > edge + 2 && !e.parentElement?.closest("button"));
        const label = (e: Element) => `${name(e)}${e.getAttribute("aria-label") ? ` "${e.getAttribute("aria-label")}"` : ""}`;
        found.push({ problem: "content wider than card", detail: `${kind} card ${Math.round(item.getBoundingClientRect().width)} px, ${body.scrollWidth} > ${body.clientWidth}${culprits.length ? ` (${culprits.slice(0, 3).map(label).join(", ")})` : ""}` });
      }
    }
    return found;
  });
  for (const issue of issues) findings.push({ target, screen: screen.name, ...issue });
  const serious = issues.filter((i) => i.problem !== "content wider than card");
  // Squeezed text gets a picture too (it is a warning, but only a picture shows what it looks like).
  // EMBERDECK_FIT_SHOT=minimal-1@720x1280@200,view-media@1080x1920: pictures of chosen cases for a look by eye.
  // A picture that cannot be taken (the host's window is hidden; under load the capture can time out) never ends the
  // run: the finding is in the report either way, and the other templates are still checked.
  const shot = (file: string) => page.screenshot({ path: path.join(out, file), timeout: 10_000 }).catch((e: Error) => console.warn(`no picture ${file}: ${e.message.split("\n")[0]}`));
  if (process.env.EMBERDECK_FIT_SHOT?.split(",").includes(`${target}@${screen.name}`)) await shot(`look-${target}-${screen.name}.png`);
  if (serious.length && target !== "self-check" && !shots.has(`${target}-${screen.name}`)) {
    shots.add(`${target}-${screen.name}`);
    await shot(`${target}-${screen.name}.png`);
  }
}

test.beforeAll(async () => {
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  for (let i = 0; i < 40 && !page; i++) {
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/"))!;
    if (!page) await new Promise((r) => setTimeout(r, 500));
  }
  if (!page) throw new Error("EmberDeck page not found on the DevTools port.");
  cdp = await page.context().newCDPSession(page);
  await page.reload();
  await page.waitForLoadState("domcontentloaded");
  const info = await native<{ app?: { isolated?: boolean; version?: string } }>("init");
  if (!info.app?.isolated) throw new Error("Refusing to run against a host that uses the real profile.");
  version = info.app.version ?? "";
  await page.context().addInitScript(installShim, bundle);
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__showcase), undefined, { timeout: 20_000 });
  await fs.mkdir(out, { recursive: true });
});
test.afterAll(async () => {
  await cdp?.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
  await fs.writeFile(path.join(out, "report.json"), JSON.stringify(findings, null, 1));
  const summary = new Map<string, number>();
  for (const f of findings) summary.set(`${f.problem}: ${f.target}`, (summary.get(`${f.problem}: ${f.target}`) ?? 0) + 1);
  await fs.writeFile(path.join(out, "summary.txt"), `${screens.length} screens\n` + [...summary].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}\t${k}`).join("\n") + "\n");
  await browser?.close();
});

const only = process.env.EMBERDECK_FIT_ONLY?.split(",").map((s) => s.trim()).filter(Boolean);
// EMBERDECK_FIT_SHARD=i/n (scripts/showcase/Test-Fit.ps1 -Shards n): this run checks its share of the templates and
// the fixed views, balanced by their number of pages, on its own host; every share runs the self-check. Together the
// shares check exactly what one run checks.
const shardSpec = /^(\d+)\/(\d+)$/.exec(process.env.EMBERDECK_FIT_SHARD ?? "");
const [shardIndex, shardCount] = shardSpec ? [Number(shardSpec[1]), Number(shardSpec[2])] : [1, 1];
const shardOf = new Map<string, number>();
{
  const load = Array<number>(shardCount).fill(0);
  const targets = [...presets.map((p) => ({ id: p.id, weight: p.pages.length })), { id: "views", weight: 5 }, { id: "fine", weight: 3 }, { id: "coarse", weight: 1 }];
  for (const target of targets.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))) {
    const lightest = load.indexOf(Math.min(...load));
    shardOf.set(target.id, lightest + 1);
    load[lightest] += target.weight;
  }
}
const wanted = (name: string) => (!only || only.some((o) => name.startsWith(o))) && shardOf.get(name) === shardIndex;

/** The check must find what it looks for: an element pushed past the window edge has to be reported. */
test("self-check", async () => {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await useProfile(demoProfile("balanced", 0));
  await page.evaluate(() => { const e = document.createElement("div"); e.id = "fit-probe"; e.textContent = "probe"; e.style.cssText = "position:fixed;left:1250px;top:10px;width:200px;height:40px;background:red"; document.querySelector(".app")!.append(e); });
  const before = findings.length;
  await check("self-check", { name: "1280x720", width: 1280, height: 720 });
  const caught = findings.slice(before).some((f) => f.problem === "out of window" && f.detail.includes("[1250,"));
  findings.splice(before);
  shots.delete("self-check-1280x720");
  await page.evaluate(() => document.getElementById("fit-probe")?.remove());
  if (!caught) throw new Error("The fit check did not notice an element outside the window.");
});

for (const preset of presets) {
  test(`template ${preset.id}`, async () => {
    test.skip(!wanted(preset.id));
    for (let index = 0; index < preset.pages.length; index++) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
      await useProfile(demoProfile(preset.id, index));
      await page.evaluate(() => (window as any).__showcaseSetMedia(true));
      for (const screen of screens) await check(`${preset.id}-${index + 1}`, screen);
    }
  });
}

test("24-column raster", async () => {
  test.skip(!wanted("fine"));
  for (let index = 0; index < finePages().length; index++) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await useProfile(fineProfile(index));
    await page.evaluate(() => (window as any).__showcaseSetMedia(true));
    for (const screen of screens) await check(`fine-${index + 1}`, screen);
  }
});

test("12-column raster", async () => {
  test.skip(!wanted("coarse"));
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await useProfile(demoProfile("balanced", 0, "coarse"));
  await page.evaluate(() => (window as any).__showcaseSetMedia(true));
  for (const screen of screens) await check("coarse-1", screen);
});

test("fixed views", async () => {
  test.skip(!wanted("views"));
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await useProfile(demoProfile("balanced", 0));
  for (const [label, id] of [["Gaming", "gaming"], ["Medien", "media"], ["Development", "development"], ["Discord Stream", "discord"], ["Standby", "standby"]] as const) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await page.evaluate((on) => (window as any).__showcaseSetGaming(on), id === "gaming");
    await openView(label);
    for (const screen of screens) await check(`view-${id}`, screen);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await openView("Start");
  }
  await page.evaluate(() => (window as any).__showcaseSetGaming(false));
});

test("nothing sticks out of the window", async () => {
  // Content wider than its card and squeezed text are warnings (reported, looked at); the rest must never happen.
  const outside = findings.filter((f) => !["content wider than card", "text squeezed"].includes(f.problem));
  if (outside.length) throw new Error(`${outside.length} finding(s) outside the window, see ${path.join(out, "summary.txt")}:\n` +
    outside.slice(0, 20).map((f) => `${f.target} ${f.screen}: ${f.problem} ${f.detail}`).join("\n"));
});

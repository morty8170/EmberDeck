// Layout matrix for the newer widgets: the REAL EmberDeck host (isolated --data-dir, demo data through shim.ts) renders
// every new widget at its smallest, a medium, a wide, a tall and a large size, in landscape and portrait, at many screen
// sizes (CSS pixels, so Windows scaling is covered as well: 1920 × 1080 at 150 % is 1280 × 720). Each card is checked for
// content that does not fit (clipped), horizontal page scroll and touch targets below 40 px; the app shell and the
// dialogs for touch targets below 44 px and text under WCAG AA (test "shell", shellChecks.ts); screenshots go to
// artifacts/qa/<language>. Test "text sizes" (cardChecks.ts): every kind at the font sizes 0.8, 1 and 1.4, nothing cut,
// overlapping or below 12 px. Run: scripts/showcase/Test-Layout.ps1 (no pictures are published from here).
import { expect, test, chromium, type Browser, type CDPSession, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { installShim } from "./shim";
import { demoBundle } from "./demo-data";
import { cardIssues } from "./cardChecks";
import { shellIssues } from "./shellChecks";
import { defaultProfile, newWidget, uid, widgetCatalog } from "../src/profile";
import type { Profile, Widget, WidgetKind } from "../src/types";
import { setLanguage, t } from "../src/i18n";

const port = process.env.EMBERDECK_SHOWCASE_PORT ?? "9231";
const lang = process.env.EMBERDECK_SHOWCASE_LANG === "de" ? "de" : "en";
const out = path.resolve(process.env.EMBERDECK_QA_OUT ?? `../../artifacts/qa/${lang}`);
const only = process.env.EMBERDECK_QA_ONLY?.split(",").map((s) => s.trim()).filter(Boolean);
setLanguage(lang);
const bundle = demoBundle();
let browser: Browser, page: Page, cdp: CDPSession;
let version = "";
test.describe.configure({ mode: "serial" });

type Slot = [WidgetKind, number, number, number, number, Widget["config"]?];
const now = Date.now();
const notes = { notes: [{ id: "n1", title: lang === "en" ? "Shopping" : "Einkauf", text: lang === "en" ? "# Weekend\n- [x] Coffee\n- [ ] Bread\n- **Fresh** basil\n1. Call back\nLonger line that should wrap neatly inside the card without running over its edge." : "# Wochenende\n- [x] Kaffee\n- [ ] Brot\n- **Frisches** Basilikum\n1. Zurückrufen\nLängere Zeile, die im Widget sauber umbrechen soll, ohne über den Rand zu laufen.", updated: now }, { id: "n2", title: lang === "en" ? "Ideas" : "Ideen", text: "…", updated: now }] };
const lists = { lists: [{ id: "l1", title: lang === "en" ? "Today" : "Heute", items: [
  { id: "i1", text: lang === "en" ? "Water the plants" : "Pflanzen gießen", done: true },
  { id: "i2", text: lang === "en" ? "Back up the photos from the summer holiday" : "Fotos vom Sommerurlaub sichern", done: false },
  { id: "i3", text: lang === "en" ? "Call the garage" : "Werkstatt anrufen", done: false },
  { id: "i4", text: lang === "en" ? "Pay the electricity bill" : "Stromrechnung bezahlen", done: true },
  { id: "i5", text: lang === "en" ? "Book train tickets" : "Zugtickets buchen", done: false },
] }, { id: "l2", title: lang === "en" ? "Groceries" : "Einkauf", items: [] }] };
const configs: Partial<Record<WidgetKind, Widget["config"]>> = {
  notes, checklist: lists,
  photos: { photoSource: { id: "0123456789abcdef", name: "Demo", kind: "folder" }, photoInfo: true },
  news: { newsFeeds: [{ id: "feed-city", url: "https://example.com/city.xml", title: "Sampletown Daily", category: "City" }, { id: "feed-tech", url: "https://example.com/tech.xml", title: "Demo Tech Notes", category: "Tech" }] },
  markets: { marketSymbols: [{ id: "m1", kind: "crypto", symbol: "ember-coin", name: "Ember Coin" }, { id: "m2", kind: "crypto", symbol: "spark-token", name: "Spark Token" }, { id: "m3", kind: "stock", symbol: "SMPL", name: "Sample Corp" }, { id: "m4", kind: "stock", symbol: "DMX", name: "Demo World Index" }] },
  github: { githubRepos: ["demo-org/ember-tools"], githubShow: ["stars", "downloads", "release", "issues", "pulls", "actions", "commits"] },
  storage: { storageDetails: ["type", "speed", "temp", "health"], storageWarn: 90 },
};
const w = (kind: WidgetKind, x: number, y: number, width: number, height: number, extra: Widget["config"] = {}): Slot => [kind, x, y, width, height, { ...(configs[kind] ?? {}), ...extra }];

/** Layouts: smallest sizes, medium, wide strips, tall columns and large cards (each one Home page). */
const layouts: Record<string, Slot[]> = {
  small: [
    w("notes", 0, 0, 2, 2), w("checklist", 2, 0, 2, 2), w("photos", 4, 0, 2, 2), w("storage", 6, 0, 2, 2), w("batteries", 8, 0, 2, 2), w("powerplan", 10, 0, 2, 2),
    w("markets", 0, 2, 2, 2), w("github", 2, 2, 2, 2), w("clock", 4, 2, 2, 2, { clockStyle: "analog", showSeconds: true }), w("timer", 6, 2, 2, 2, { timerMode: "sleep" }), w("news", 8, 2, 4, 2),
    w("friends", 0, 4, 3, 2), w("clock", 3, 4, 3, 2, { timeZone: "Asia/Tokyo" }), w("news", 6, 4, 6, 1, { newsLayout: "ticker" }),
  ],
  medium: [
    w("notes", 0, 0, 4, 3), w("checklist", 4, 0, 4, 3), w("photos", 8, 0, 4, 3),
    w("storage", 0, 3, 4, 3), w("batteries", 4, 3, 4, 3), w("news", 8, 3, 4, 3),
  ],
  medium2: [
    w("markets", 0, 0, 4, 3), w("github", 4, 0, 4, 3), w("friends", 8, 0, 4, 3),
    w("clock", 0, 3, 4, 3, { clockStyle: "analog", clockFace: "ring", timeZone: "America/New_York", zoneLabel: "New York" }), w("timer", 4, 3, 4, 3, { timerMode: "sleep" }), w("powerplan", 8, 3, 4, 3),
  ],
  wide: [
    w("storage", 0, 0, 12, 2), w("news", 0, 2, 12, 2, { newsLayout: "cards" }), w("markets", 0, 4, 6, 2), w("batteries", 6, 4, 6, 2),
  ],
  tall: [
    w("checklist", 0, 0, 3, 6), w("notes", 3, 0, 3, 6, { notePaper: true }), w("news", 6, 0, 3, 6), w("friends", 9, 0, 3, 6),
  ],
  large: [
    w("github", 0, 0, 6, 6), w("clock", 6, 0, 6, 6, { clockStyle: "analog", clockFace: "classic", clockNumbers: "all", showSeconds: true }),
  ],
  large2: [
    w("photos", 0, 0, 8, 6, { photoFit: "contain" }), w("markets", 8, 0, 4, 6),
  ],
  // The kinds of 0.36, smallest and usual.
  new36: [
    w("hdr", 0, 0, 2, 2), w("capture", 2, 0, 2, 2), w("phone", 4, 0, 2, 2), w("phone", 6, 0, 5, 2), w("hdr", 0, 2, 4, 2), w("capture", 4, 2, 4, 3),
  ],
};
/** Screens in CSS pixels: panels, desktop sizes, portrait, bars and Windows scaling (W × H at S % = W/S × H/S). */
const screens: [string, number, number][] = [
  ["800x480", 800, 480], ["1024x600", 1024, 600], ["1280x720", 1280, 720], ["1280x800", 1280, 800], ["1920x1080", 1920, 1080],
  ["480x800", 480, 800], ["600x1024", 600, 1024], ["720x1280", 720, 1280], ["800x1280", 800, 1280], ["1080x1920", 1080, 1920],
  ["bar-1920x480", 1920, 480], ["bar-1280x400", 1280, 400],
  ["1920x1080@125", 1536, 864], ["1920x1080@175", 1097, 617], ["1920x1080@200", 960, 540], ["1024x600@125", 819, 480],
];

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
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.waitForTimeout(1200);
    await native("profile.save", profile);
    await page.reload();
    await page.waitForSelector(".workspace", { timeout: 30_000 });
    // No media session: the music island would sit over the top centre widgets (a known Home page limitation).
    await page.evaluate(() => (window as any).__showcaseSetMedia?.(false));
    await page.waitForTimeout(1200);
    const saved = (await native<{ profile: Profile }>("init")).profile;
    if (saved.layouts.standard[0].widgets.length === profile.layouts.standard[0].widgets.length && !(await page.locator(".setup").count())) return;
  }
  throw new Error("Test profile could not be applied.");
}
function profileFor(slots: Slot[], tweak?: (p: Profile) => void): Profile {
  const p = defaultProfile();
  p.layouts.standard = [{ id: uid(), name: "QA", widgets: slots.map(([kind, x, y, width, height, config]) => ({ id: uid(), kind, x, y, w: width, h: height, config: structuredClone(config ?? {}) })) }];
  p.settings.language = lang;
  p.settings.autoMode = false;
  p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: version, community: { done: true } };
  p.settings.weather = { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" };
  tweak?.(p);
  return p;
}

type Finding = { layout: string; screen: string; kind: string; problem: string; detail: string };
const findings: Finding[] = [];
async function check(layout: string, screen: string) {
  const result = await page.evaluate(() => {
    const issues: { kind: string; problem: string; detail: string }[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > innerWidth + 1) issues.push({ kind: "page", problem: "horizontal scroll", detail: `${doc.scrollWidth} > ${innerWidth}` });
    for (const item of document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")) {
      const kind = item.dataset.widgetKind ?? "?";
      if (getComputedStyle(item).display === "none") continue;
      const body = item.querySelector<HTMLElement>(".widget-body");
      if (!body) continue;
      const size = `${Math.round(item.getBoundingClientRect().width)}x${Math.round(item.getBoundingClientRect().height)}`;
      if (body.scrollHeight > body.clientHeight + 2) issues.push({ kind, problem: "content taller than card", detail: `${size}: ${body.scrollHeight} > ${body.clientHeight}` });
      if (body.scrollWidth > body.clientWidth + 2) issues.push({ kind, problem: "content wider than card", detail: `${size}: ${body.scrollWidth} > ${body.clientWidth}` });
      const box = body.getBoundingClientRect();
      for (const el of body.querySelectorAll<HTMLElement>("button, input, select, textarea, [role=button], [role=checkbox]")) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
        // Visible part only (inside the card); fully hidden by an inner scroll area does not count.
        if (r.bottom < box.top || r.top > box.bottom || r.right < box.left || r.left > box.right) continue;
        // A wide tap area (the whole note, a list row) stays easy to hit even when the card is flat.
        if (Math.min(r.width, r.height) < 40 && Math.max(r.width, r.height) < 120 && !el.classList.contains("ticker-item")) issues.push({ kind, problem: "small touch target", detail: `${size}: ${Math.round(r.width)}x${Math.round(r.height)} ${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30) ?? el.tagName}` });
      }
      // Text that runs out of a one-line box without an ellipsis.
      for (const el of body.querySelectorAll<HTMLElement>("strong, span, small, p, h4")) {
        const cs = getComputedStyle(el);
        if (cs.whiteSpace === "nowrap" && cs.textOverflow !== "ellipsis" && el.scrollWidth > el.clientWidth + 2 && cs.overflow === "hidden")
          issues.push({ kind, problem: "cut text", detail: `${size}: ${el.textContent?.trim().slice(0, 40)}` });
      }
    }
    return issues;
  });
  for (const issue of result) findings.push({ layout, screen, ...issue });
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
  // No media session: the music island would sit over the top centre widgets (a known Home page limitation).
  await page.evaluate(() => (window as any).__showcaseSetMedia(false));
  await fs.mkdir(out, { recursive: true });
});
test.afterAll(async () => {
  await fs.writeFile(path.join(out, "report.json"), JSON.stringify(findings, null, 1));
  const summary = new Map<string, number>();
  for (const f of findings) summary.set(`${f.kind}: ${f.problem}`, (summary.get(`${f.kind}: ${f.problem}`) ?? 0) + 1);
  await fs.writeFile(path.join(out, "summary.txt"), [...summary].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}\t${k}`).join("\n") + "\n");
  await browser?.close();
});

for (const [name, slots] of Object.entries(layouts)) {
  test(`layout ${name}`, async () => {
    test.skip(!!only && !only.some((o) => name.startsWith(o)));
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await useProfile(profileFor(slots));
    for (const [screen, width, height] of screens) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      await page.waitForTimeout(900);
      await check(name, screen);
      await page.screenshot({ path: path.join(out, `${name}-${screen}.png`) });
    }
  });
}

/** Every widget kind at its smallest and its usual size, packed onto pages of the 12 × 6 raster. */
function everyKind(): Slot[][] {
  const pages: Slot[][] = [];
  const kinds = Object.keys(widgetCatalog) as WidgetKind[];
  // The hardware card as graphs, with and without the lowest and highest temperature: three columns that must fit as well.
  const graphs = [[3, 2], [4, 3], [8, 2]].flatMap(([width, height]) => [true, false].map((showRange) => ["sensors", width, height, { display: "graph", showRange }] as const));
  for (const [kind, width, height, config] of [...kinds.flatMap((kind) => { const c = widgetCatalog[kind]; return [[kind, c.minW, c.minH, undefined], [kind, c.w, c.h, undefined]] as const; }), ...graphs]) {
    const free = (page: Slot[], x: number, y: number) => page.every(([, ox, oy, ow, oh]) => x + width <= ox || ox + ow <= x || y + height <= oy || oy + oh <= y);
    place: for (let i = 0; ; i++) {
      pages[i] ??= [];
      for (let y = 0; y + height <= 6; y++) for (let x = 0; x + width <= 12; x++)
        if (free(pages[i], x, y)) { pages[i].push(w(kind, x, y, width, height, config ?? newWidget(kind).config)); break place; }
    }
  }
  return pages;
}
/** The person's font size at both ends and in the middle: nothing cut, printed over something else or below 12 px on any
 * card, on the smallest panel and on a tablet-sized one. Fails on what a person could not read or press. */
test("text sizes", async () => {
  test.skip(!!only && !only.includes("text"));
  const before = findings.length;
  for (const design of ["classic", "glass"] as const) for (const fontScale of [0.8, 1, 1.4]) {
    // Glass at the largest text only: the designs differ in material, not in size.
    if (design === "glass" && fontScale !== 1.4) continue;
    for (const [index, slots] of everyKind().entries()) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await useProfile(profileFor(slots, (p) => { p.settings.fontScale = fontScale; p.settings.interfaceDesign = design; p.settings.claudeLimitsAuto = true; }));
      await page.evaluate(() => (window as any).__showcaseSetMedia(true));
      for (const [screen, width, height] of [["800x480", 800, 480], ["1280x800", 1280, 800]] as const) {
        await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        await page.waitForTimeout(900);
        const name = `text-${design}-${fontScale}-${index + 1}`;
        for (const issue of await page.evaluate(cardIssues)) findings.push({ layout: name, screen, ...issue });
        await page.screenshot({ path: path.join(out, `${name}-${screen}.png`) });
      }
    }
  }
  const serious = findings.slice(before).filter((f) => !["small touch target", "shortened without full text"].includes(f.problem));
  if (serious.length) throw new Error(`${serious.length} finding(s), see report.json:\n${serious.slice(0, 20).map((f) => `${f.layout} ${f.screen} ${f.kind}: ${f.problem} ${f.detail}`).join("\n")}`);
});

/** The variant each new widget shows (class names of its root inside the card), to compare edit mode with the result. */
async function variants() {
  return page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")].map((item) => {
    const root = item.querySelector<HTMLElement>(".widget-body > *");
    const r = item.getBoundingClientRect();
    return [item.dataset.widgetKind ?? "?", `${root?.className ?? "-"} @ ${Math.round(r.width)}x${Math.round(r.height)}`];
  })));
}
/** Edit mode must show what the page shows afterwards: resize a card, release, press Done, compare variants. */
test("edit drag", async () => {
  test.skip(!!only && !only.includes("edit"));
  const userPage = [w("photos", 0, 0, 3, 2), w("powerplan", 3, 0, 4, 2), w("storage", 7, 0, 3, 2), w("friends", 0, 2, 4, 3), w("media", 4, 2, 5, 3)];
  for (const [screen, width, height] of [["1540x720", 1540, 720], ["1280x760", 1280, 760], ["1024x600", 1024, 600]] as const) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await useProfile(profileFor(userPage));
    await page.waitForTimeout(1500);
    const normal = await variants();
    await page.screenshot({ path: path.join(out, `edit-${screen}-1-normal.png`) });
    await page.getByRole("button", { name: t("Einstellungen"), exact: true }).first().click();
    await page.getByRole("button", { name: t("Layout anpassen"), exact: true }).click();
    await page.waitForTimeout(1500);
    const editing = await variants();
    await page.screenshot({ path: path.join(out, `edit-${screen}-2-editing.png`) });
    // Resize the power plan card one column wider and one row taller from its corner, as a person would.
    const handle = page.locator('.grid-stack-item[data-widget-kind="powerplan"] .ui-resizable-se').first();
    const box = (await handle.boundingBox())!;
    const cell = await page.evaluate(() => { const g = document.querySelector<HTMLElement>(".grid-stack")!; return { w: g.clientWidth / 12, h: g.clientHeight / 6 }; });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + cell.w * 0.1 * i, box.y + box.height / 2 + cell.h * 0.1 * i);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, `edit-${screen}-3-dragging.png`) });
    const dragging = await variants();
    await page.mouse.up();
    await page.waitForTimeout(250);
    const released = await variants();
    await page.screenshot({ path: path.join(out, `edit-${screen}-4-released.png`) });
    await page.waitForTimeout(2000);
    const settled = await variants();
    await page.getByRole("button", { name: t("Fertig"), exact: true }).click();
    await page.waitForTimeout(1500);
    const done = await variants();
    await page.screenshot({ path: path.join(out, `edit-${screen}-5-done.png`) });
    for (const kind of Object.keys(done)) {
      const variant = (v: Record<string, string>) => v[kind]?.split(" @ ")[0];
      if (variant(normal) !== variant(editing)) findings.push({ layout: "edit", screen, kind, problem: "edit mode shows another variant", detail: `${normal[kind]} → ${editing[kind]}` });
      if (variant(settled) !== variant(done)) findings.push({ layout: "edit", screen, kind, problem: "variant changes after Done", detail: `${settled[kind]} → ${done[kind]}` });
      if (variant(released) !== variant(settled)) findings.push({ layout: "edit", screen, kind, problem: "variant changes after release", detail: `${released[kind]} → ${settled[kind]}` });
      if (variant(dragging) !== variant(released)) findings.push({ layout: "edit", screen, kind, problem: "drag preview differs from result", detail: `${dragging[kind]} → ${released[kind]}` });
    }
    await fs.writeFile(path.join(out, `edit-${screen}.json`), JSON.stringify({ normal, editing, dragging, released, settled, done }, null, 1));
  }
});

/** Places of all cards (grid units) as GridStack has them. */
async function places() {
  return page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>(".grid-stack > .grid-stack-item[data-widget-kind]")].map((item) =>
    [item.dataset.widgetKind ?? "?", `${item.getAttribute("gs-x")},${item.getAttribute("gs-y")} ${item.getAttribute("gs-w")}x${item.getAttribute("gs-h")}`])));
}
const shrinkLog: string[] = [];
/** Widening a card next to another one pushes the neighbour aside, as before (user report). */
test("edit push", async () => {
  test.skip(!!only && !only.includes("push"));
  const userPage = [w("photos", 0, 0, 3, 3), w("powerplan", 3, 0, 4, 3), w("markets", 7, 0, 2, 3), w("friends", 0, 3, 4, 3), w("media", 4, 3, 5, 3)];
  for (const [screen, width, height] of [["1280x760", 1280, 760], ["1540x720", 1540, 720]] as const) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await useProfile(profileFor(userPage));
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: t("Einstellungen"), exact: true }).first().click();
    await page.getByRole("button", { name: t("Layout anpassen"), exact: true }).click();
    await page.waitForTimeout(1200);
    const before = await places();
    const handle = page.locator('.grid-stack-item[data-widget-kind="powerplan"] .ui-resizable-se').first();
    const box = (await handle.boundingBox())!;
    const cellW = await page.evaluate(() => document.querySelector<HTMLElement>(".grid-stack")!.clientWidth / 12);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + box.width / 2 + cellW * 1.2 * i / 12, box.y + box.height / 2);
    await page.waitForTimeout(400);
    const during = await places();
    await page.screenshot({ path: path.join(out, `push-${screen}-1-dragging.png`) });
    await page.mouse.up();
    await page.waitForTimeout(600);
    const after = await places();
    await page.screenshot({ path: path.join(out, `push-${screen}-2-released.png`) });
    await fs.writeFile(path.join(out, `push-${screen}.json`), JSON.stringify({ before, during, after }, null, 1));
    if (after.powerplan === before.powerplan) findings.push({ layout: "push", screen, kind: "powerplan", problem: "widening next to a card did not work", detail: `${before.powerplan} → ${after.powerplan}; markets ${before.markets} → ${after.markets}` });
    // Shrinking (user report): narrower and lower in small steps; the card while dragging (size, variant, picture) must
    // match the result after release. Windows also sends moves of the resting cursor (no button pressed) while a finger
    // or the mouse resizes, for example when the window repaints; they must not move the corner.
    const card = async () => page.evaluate(() => {
      const content = document.querySelector<HTMLElement>('.grid-stack-item[data-widget-kind="powerplan"] > .grid-stack-item-content')!;
      const r = content.getBoundingClientRect();
      return `${content.querySelector(".widget-body > *")?.className} @ ${Math.round(r.width)}x${Math.round(r.height)} rows=${new Set([...content.querySelectorAll(".plan-list > button")].map((b) => Math.round(b.getBoundingClientRect().top))).size}`;
    });
    for (const [step, dx, dy] of [["a", -1.4, 0], ["b", -1.6, -1.3], ["c", 1.0, 0], ["d", 1.0, 0], ["e", 0.6, 1.2], ["f", -0.7, 0], ["g", -1.0, 0], ["h", -0.6, -1.0]] as const) {
      const corner = (await page.locator('.grid-stack-item[data-widget-kind="powerplan"] .ui-resizable-se').first().boundingBox())!;
      const cellH = await page.evaluate(() => document.querySelector<HTMLElement>(".grid-stack")!.clientHeight / 6);
      await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(corner.x + corner.width / 2 + cellW * dx * i / 12, corner.y + corner.height / 2 + cellH * dy * i / 12);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: Math.round(width / 2), y: Math.round(height / 2), button: "none", buttons: 0 });
      await page.waitForTimeout(400);
      const dragV = await card();
      const dragShot = await page.locator('.grid-stack-item[data-widget-kind="powerplan"] > .grid-stack-item-content').first().screenshot();
      await page.mouse.up();
      await page.waitForTimeout(700);
      const relV = await card();
      const relShot = await page.locator('.grid-stack-item[data-widget-kind="powerplan"] > .grid-stack-item-content').first().screenshot();
      await fs.writeFile(path.join(out, `shrink-${screen}-${step}-dragging.png`), dragShot);
      await fs.writeFile(path.join(out, `shrink-${screen}-${step}-released.png`), relShot);
      const toastText = await page.locator(".toast").first().textContent({ timeout: 200 }).catch(() => "");
      shrinkLog.push(`${screen} ${step}: ${dragV} | ${relV} || ${JSON.stringify(await places())}${toastText ? " || toast: " + toastText : ""}`);
      if (dragV !== relV) findings.push({ layout: "shrink", screen, kind: "powerplan", problem: "drag preview differs from result", detail: `${step}: ${dragV} → ${relV}` });
    }
    await page.getByRole("button", { name: t("Fertig"), exact: true }).click();
    await page.waitForTimeout(600);
  }
  await fs.writeFile(path.join(out, "shrink.txt"), shrinkLog.join("\n") + "\n");
});

/** Every widget kind: resized in edit mode to several sizes, the card while dragging (size, variant, structure) must be
 * the card after release. Values that change by themselves (times, graphs) are not compared, only the layout. */
test("edit all widgets", async () => {
  test.skip(!!only && !only.includes("allresize"));
  const log: string[] = [];
  const signature = async (kind: string) => page.evaluate((k) => {
    const content = document.querySelector<HTMLElement>(`.grid-stack-item[data-widget-kind="${k}"] > .grid-stack-item-content`);
    if (!content) return "missing";
    const r = content.getBoundingClientRect();
    const body = content.querySelector<HTMLElement>(".widget-body");
    const root = body?.firstElementChild as HTMLElement | null;
    const visible = [...(body?.querySelectorAll<HTMLElement>("*") ?? [])].filter((e) => e.offsetParent !== null && e.getBoundingClientRect().width > 0);
    const tags = visible.filter((e) => e.matches("button, img, svg, canvas, input, textarea")).length;
    const box = (el: HTMLElement | null) => {
      if (!el) return "-";
      const rect = el.getBoundingClientRect();
      return [rect.x - r.x, rect.y - r.y, rect.width, rect.height].map(Math.round).join(",");
    };
    const tiles = visible.filter((e) => e.matches(".deck-tile, .shortcut-button, .even-tiles > button")).map(box);
    return `${root?.className ?? "-"} @ ${Math.round(r.width)}x${Math.round(r.height)} body=${box(body)} tiles=${tiles.join("/")} controls=${tags}`;
  }, kind);
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  for (const kind of Object.keys(widgetCatalog) as WidgetKind[]) {
    const spec = widgetCatalog[kind];
    const start: Slot = [kind, 0, 0, Math.max(4, spec.minW), Math.max(3, spec.minH), { ...newWidget(kind).config, ...(configs[kind] ?? {}) }];
    await useProfile(profileFor([start]));
    // The media card shows its player (large or small by size) only while something plays.
    if (kind === "media") await page.evaluate(() => (window as any).__showcaseSetMedia(true));
    await page.waitForTimeout(400);
    const original = await signature(kind);
    await page.getByRole("button", { name: t("Einstellungen"), exact: true }).first().click();
    await page.getByRole("button", { name: t("Layout anpassen"), exact: true }).click();
    await page.waitForTimeout(900);
    const firstEdit = await signature(kind);
    const compareMode = (a: string, b: string, phase: string) => {
      // Ignore live glyphs (play/pause, changing weather, ...), but keep the content box and tile placement.
      if (a.split(" controls=")[0] !== b.split(" controls=")[0] || a === "missing")
        findings.push({ layout: "allresize", screen: "1280x720", kind, problem: phase, detail: `${a} → ${b}` });
    };
    compareMode(original, firstEdit, "entering edit changes the card");
    const grid = (await page.locator(".grid-stack").first().boundingBox())!;
    const cellW = grid.width / 12, cellH = grid.height / 6;
    for (const [tw, th] of [[2, 2], [7, 2], [3, 5], [9, 6], [5, 3], [spec.minW, spec.minH]] as const) {
      const w = Math.max(tw, spec.minW), h = Math.max(th, spec.minH);
      const corner = (await page.locator(`.grid-stack-item[data-widget-kind="${kind}"] .ui-resizable-se`).first().boundingBox())!;
      const from = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 };
      const to = { x: grid.x + w * cellW - corner.width / 2 - 4, y: grid.y + h * cellH - corner.height / 2 - 4 };
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(from.x + (to.x - from.x) * i / 10, from.y + (to.y - from.y) * i / 10);
      await page.waitForTimeout(450);
      const dragging = await signature(kind);
      await page.mouse.up();
      await page.waitForTimeout(800);
      const released = await signature(kind);
      log.push(`${kind} ${w}x${h}: ${dragging} | ${released}`);
      if (dragging !== released) {
        findings.push({ layout: "allresize", screen: "1280x720", kind, problem: "drag preview differs from result", detail: `${w}x${h}: ${dragging} → ${released}` });
        await page.screenshot({ path: path.join(out, `allresize-${kind}-${w}x${h}.png`) });
      }
    }
    const lastEdit = await signature(kind);
    await page.getByRole("button", { name: t("Fertig"), exact: true }).click();
    await page.waitForTimeout(400);
    compareMode(lastEdit, await signature(kind), "finishing edit changes the card");
  }
  await fs.writeFile(path.join(out, "allresize.txt"), log.join("\n") + "\n");
});

/** Every widget at its smallest size in the editor: a press on a card brings its tools; the gear and the bin are at least
 * 44 px, inside the dashboard, never on the card's own grip and really hit at their middle, and the content keeps its box. */
test("edit tools", async () => {
  test.skip(!!only && !only.includes("edittools"));
  const pages: Slot[][] = [];
  for (const kind of Object.keys(widgetCatalog) as WidgetKind[]) {
    const { minW, minH } = widgetCatalog[kind];
    const place = (slots: Slot[]) => {
      for (let y = 0; y + minH <= 6; y++) for (let x = 0; x + minW <= 12; x++)
        if (!slots.some(([, ox, oy, ow, oh]) => x < ox + ow && ox < x + minW && y < oy + oh && oy < y + minH))
          return !!slots.push([kind, x, y, minW, minH, { ...newWidget(kind).config, ...(configs[kind] ?? {}) }]);
      return false;
    };
    if (!pages.some(place)) { pages.push([]); place(pages[pages.length - 1]); }
  }
  const boxes = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")].map((item) => {
    const r = item.querySelector(".widget-body")!.getBoundingClientRect();
    return [item.dataset.widgetKind ?? "?", [r.x, r.y, r.width, r.height].map(Math.round).join()];
  })));
  for (const [screen, width, height] of [["1280x800", 1280, 800], ["800x480", 800, 480]] as const) for (const [i, slots] of pages.entries()) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await useProfile(profileFor(slots));
    const normal = await boxes();
    await page.getByRole("button", { name: t("Einstellungen"), exact: true }).first().click();
    await page.getByRole("button", { name: t("Layout anpassen"), exact: true }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(out, `edittools-${screen}-${i}.png`) });
    const editing = await boxes();
    for (const [kind] of slots) {
      if (normal[kind] !== editing[kind]) findings.push({ layout: "edittools", screen, kind, problem: "entering edit moves the content", detail: `${normal[kind]} → ${editing[kind]}` });
      const item = page.locator(`.grid-stack-item[data-widget-kind="${kind}"]`);
      // The free part of the card: the tools of the card before may lie on the rest.
      const point = await item.evaluate((el) => {
        const r = el.querySelector(".widget")!.getBoundingClientRect();
        for (const fy of [0.5, 0.85, 0.15]) for (const fx of [0.5, 0.15, 0.85]) {
          const x = r.x + r.width * fx, y = r.y + r.height * fy, hit = document.elementFromPoint(x, y);
          if (hit && el.contains(hit) && !hit.closest(".widget-edit-tools")) return { x, y };
        }
        return null;
      });
      if (!point) { findings.push({ layout: "edittools", screen, kind, problem: "card covered by other tools", detail: "" }); continue; }
      await page.mouse.click(point.x, point.y);
      await page.waitForTimeout(80);
      const problems = await item.evaluate((el) => {
        const area = document.querySelector(".dashboard")!.getBoundingClientRect(), grip = el.querySelector(".ui-resizable-se")!.getBoundingClientRect();
        const buttons = [...el.querySelectorAll(".widget-edit-tools button")];
        const bad = buttons.length === 2 ? [] : [`${buttons.length} buttons`];
        for (const button of buttons) {
          const r = button.getBoundingClientRect(), name = button.getAttribute("aria-label");
          if (r.width < 44 || r.height < 44) bad.push(`${name}: ${r.width}x${r.height}`);
          if (r.left < grip.right - 0.5 && grip.left < r.right - 0.5 && r.top < grip.bottom - 0.5 && grip.top < r.bottom - 0.5) bad.push(`${name}: on the resize grip`);
          if (r.left < area.left || r.right > area.right || r.top < area.top || r.bottom > area.bottom) bad.push(`${name}: outside the dashboard`);
          if (!button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) bad.push(`${name}: covered`);
        }
        return bad;
      });
      for (const detail of problems) findings.push({ layout: "edittools", screen, kind, problem: "editor tools", detail });
    }
    await page.getByRole("button", { name: t("Fertig"), exact: true }).click();
  }
  expect(findings.filter((f) => f.layout === "edittools")).toEqual([]);
});

test("light theme and dialogs", async () => {
  test.skip(!!only && !only.includes("themes"));
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await useProfile(profileFor(layouts.medium2, (p) => { p.settings.style = "winter"; p.settings.decor = { scheme: "light" }; }));
  await page.waitForTimeout(1500);
  await check("medium2-light", "1280x720");
  await page.screenshot({ path: path.join(out, "medium2-light-1280x720.png") });
  await useProfile(profileFor(layouts.medium, (p) => { p.settings.style = "sakura"; p.settings.decor = { scheme: "light" }; }));
  await page.waitForTimeout(1500);
  await check("medium-light", "1280x720");
  await page.screenshot({ path: path.join(out, "medium-light-1280x720.png") });
  // The Gaming view on wide screens: Steam friends as a third column next to the covers.
  for (const [screen, width, height] of [["1540x720", 1540, 720], ["1920x1080", 1920, 1080]] as const) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await page.getByRole("button", { name: t("Ansichten"), exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: t("Gaming"), exact: true }).click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(out, `gaming-${screen}.png`) });
    await page.getByRole("button", { name: t("Ansichten"), exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: t("Start"), exact: true }).click();
    await page.waitForTimeout(800);
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  // Setting up on the card: the symbol search with live prices while typing, and adding a repository.
  await useProfile(profileFor(layouts.medium2));
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: t("Kurse auswählen"), exact: true }).first().click();
  await page.getByRole("searchbox", { name: t("Symbol suchen") }).fill("em");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, "setup-markets-1280x720.png") });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: t("Repository hinzufügen"), exact: true }).first().click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, "setup-github-1280x720.png") });
  await page.keyboard.press("Escape");
  void t;
});

/** App shell and dialogs (shellChecks.ts): touch targets under 44 px and text under WCAG AA on plain backgrounds, in
 * the dark default and a light theme. Two pages, so the page dots are checked too. */
test("shell and dialogs", async () => {
  test.skip(!!only && !only.includes("shell"));
  const shell = async (name: string, scope: string) => {
    for (const issue of await page.evaluate(shellIssues, scope)) findings.push({ layout: "shell", screen: "1280x720", kind: name, ...issue });
    await page.screenshot({ path: path.join(out, `shell-${name}.png`) });
  };
  const secondPage = (p: Profile) => { p.layouts.standard.push({ id: uid(), name: "QA 2", widgets: [] }); };
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  for (const [theme, tweak] of [["dark", secondPage], ["light", (p: Profile) => { secondPage(p); p.settings.style = "bear"; p.settings.decor = { scheme: "light" }; }]] as const) {
    await useProfile(profileFor(layouts.medium, tweak));
    await page.waitForTimeout(1200);
    await shell(`${theme}-dashboard`, ".app");
    await page.getByRole("button", { name: t("Einstellungen"), exact: true }).first().click();
    for (const [tab, group] of [["layouts", "Dashboard"], ["hotkeys", "System"], ["pages", "Dashboard"], ["themes", "Aussehen"], ["navigation", "Dashboard"], ["help", "Hilfe & Sicherheit"]]) {
      await page.locator(".u-groups").getByRole("button", { name: t(group), exact: true }).click();
      await page.locator(`[data-tour="settings-tab-${tab}"]`).first().click();
      await page.waitForTimeout(700);
      await shell(`${theme}-settings-${tab}`, ".dialog");
    }
    await page.getByRole("button", { name: t("EmberDeck beenden"), exact: true }).click();
    await page.waitForTimeout(500);
    await shell(`${theme}-quit`, ".dialog");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }
});

/** The fixed views on every screen (portrait panels and bars included): no control may be cut off by its card or the
 * window (a list that scrolls counts as reachable), and no card may hold more than it shows. */
test("fixed views", async () => {
  test.skip(!!only && !only.includes("views"));
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await useProfile(profileFor(layouts.medium));
  await page.evaluate(() => (window as any).__showcaseSetMedia(true));
  for (const view of ["Medien", "Discord Stream", "Development", "Gaming", "Standby", "Start"]) {
    await page.getByRole("button", { name: t("Ansichten"), exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: t(view), exact: true }).click();
    await page.waitForTimeout(1500);
    if (view === "Start") break;
    for (const [screen, width, height] of screens) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      await page.waitForTimeout(900);
      const cut = await page.evaluate(() => {
        const issues: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(".mode-page :is(button, [role=slider], input, a, h1, h2)")) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
          let box = { l: 0, t: 0, r: innerWidth, b: innerHeight }, scrolls = false;
          for (let p = el.parentElement; p; p = p.parentElement) {
            const s = getComputedStyle(p);
            if (/auto|scroll/.test(s.overflowX + s.overflowY)) { scrolls = true; break; }
            const x = /hidden|clip/.test(s.overflowX), y = /hidden|clip/.test(s.overflowY);
            if (x || y) { const q = p.getBoundingClientRect(); box = { l: x ? Math.max(box.l, q.left) : box.l, t: y ? Math.max(box.t, q.top) : box.t, r: x ? Math.min(box.r, q.right) : box.r, b: y ? Math.min(box.b, q.bottom) : box.b }; }
          }
          if (scrolls) continue;
          const shown = Math.max(0, Math.min(r.right, box.r) - Math.max(r.left, box.l)) * Math.max(0, Math.min(r.bottom, box.b) - Math.max(r.top, box.t)) / (r.width * r.height);
          if (shown < 0.9) issues.push(`${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30)} ${Math.round(shown * 100)} % visible`);
        }
        for (const body of document.querySelectorAll<HTMLElement>(".mode-page .mode-card-body"))
          if (body.scrollHeight > body.clientHeight + 2 || body.scrollWidth > body.clientWidth + 2)
            issues.push(`content of ${body.closest("[aria-label]")?.getAttribute("aria-label") ?? "card"} larger than the card`);
        return issues;
      });
      for (const detail of cut) findings.push({ layout: "fixed views", screen, kind: view, problem: "cut off", detail });
      await page.screenshot({ path: path.join(out, `view-${view.replace(/\s+/g, "-").toLowerCase()}-${screen}.png`) });
    }
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  }
});

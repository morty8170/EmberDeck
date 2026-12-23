// Panel fit: every widget on the dashboard itself, the second monitor, at every size that makes sense. fit.showcase.ts
// checks that finished templates and the fixed views stay inside the window; here each card is looked at on its own: small,
// flat, square, tall and large, from the smallest size a person can pull it to, in the usual raster (12 × 6, upright
// 6 × 12) and with the half steps of the fine one (24 × 12). The REAL EmberDeck host runs with its own empty --data-dir and
// the demo data of shim.ts; panelEntries.ts names the widgets, their variants and their states.
//
// A finding (x, the run fails): text cut off or broken in the middle of a word, parts lying on each other, a control
// that is cut off or too small to hit, text below 12 px, a card without content, in the menu bar or outside the window, a
// card that keeps switching its layout (cardChecks.ts, panelChecks.ts). Lists may scroll inside their card.
// A hint (for the eye, never a failure): s a name shortened to "…", h a word hyphenated, o largely empty, t words and
// pictures cover hardly anything of the card, j the largest text is smaller than on a smaller card, m the card leaves out
// what a smaller one shows, l a list that scrolls without showing it or sideways.
//
// Run: scripts/showcase/Test-Fit.ps1 -Target panel -Sweep (-Look: contact sheets, all sizes of a widget on one picture per
// window; -Kinds clock,notes:many; -Only 1540x720,1920x1040: these windows; -Quick: three windows, no extra states).
// Results in artifacts/qa/panelfit-<language>: sweep.txt (one table per widget and what was found), report.json, sheets.
import { test, chromium, type Browser, type CDPSession, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { installShim } from "./shim";
import { demoBundle } from "./demo-data";
import { cardIssues } from "./cardChecks";
import { keepsSwitching, lookAtCards, runAhead, type CardLook } from "./panelChecks";
import { demoShortcuts, panelEntries, type Entry, type State } from "./panelEntries";
import { defaultProfile, minSize, newWidget, widgetCatalog } from "../src/profile";
import { fineUnit } from "../src/gridUnit";
import { applyScheme } from "../src/themes";
import type { Page as DeckPage, Profile, Widget, WidgetKind } from "../src/types";
import { setLanguage } from "../src/i18n";

const port = process.env.EMBERDECK_SHOWCASE_PORT ?? "9232";
const lang = process.env.EMBERDECK_SHOWCASE_LANG === "de" ? "de" : "en";
const out = path.resolve(process.env.EMBERDECK_QA_OUT ?? `../../artifacts/qa/panelfit-${lang}`);
const listed = (name: string) => process.env[name]?.split(",").map((s) => s.trim()).filter(Boolean);
const quick = process.env.EMBERDECK_FIT_QUICK === "1", looking = process.env.EMBERDECK_PANELFIT_LOOK === "1";
const onlyKinds = listed("EMBERDECK_FIT_KINDS"), onlyWindows = listed("EMBERDECK_FIT_ONLY");
/** EMBERDECK_PANELFIT_DESIGN=glass, EMBERDECK_PANELFIT_SCHEME=light, EMBERDECK_PANELFIT_TEXT=1.4: another look for the whole run. */
const design = process.env.EMBERDECK_PANELFIT_DESIGN === "glass" ? "glass" as const : "classic" as const;
const light = process.env.EMBERDECK_PANELFIT_SCHEME === "light";
const textSize = Math.min(1.4, Math.max(.8, Number(process.env.EMBERDECK_PANELFIT_TEXT) || 1));
setLanguage(lang);
const bundle = demoBundle();
let browser: Browser, page: Page, cdp: CDPSession;
let version = "";
test.describe.configure({ mode: "serial" });

// ---- Windows ----
interface Screen { name: string; width: number; height: number }
/** Small panels, the long 1540 × 720 touch monitors, a full HD screen, and upright. */
const windows: Screen[] = (onlyWindows ?? (quick ? ["800x480", "1540x720", "480x800"] : ["800x480", "1024x600", "1280x720", "1540x720", "1920x1080", "480x800", "720x1280", "1080x1920"])).map((name) => {
  const [width, height] = name.split("x").map(Number);
  if (!(width >= 320 && height >= 320)) throw new Error(`Not a window size: ${name}`);
  return { name, width, height };
});
type Side = "turned" | "upright";
const sideOf = (screen: Screen): Side => (screen.height > screen.width * 1.05 ? "upright" : "turned");

// ---- Sizes ----
/** Sizes in cells of the usual raster: small, flat, square, tall and large. The smallest and the usual size of a kind and
 * the half steps of the fine raster come on top (sizesOf). */
const cells: Record<Side, [number, number][]> = {
  turned: [[2, 2], [3, 2], [4, 2], [6, 2], [12, 2], [2, 3], [3, 3], [4, 3], [6, 3], [8, 3], [2, 4], [3, 4], [4, 4], [6, 4], [2, 6], [3, 6], [4, 6], [6, 6], [8, 5], [12, 6]],
  upright: [[2, 2], [3, 2], [4, 2], [6, 2], [2, 3], [3, 3], [4, 3], [6, 3], [2, 4], [3, 4], [6, 4], [3, 6], [4, 6], [6, 6], [2, 8], [6, 8], [6, 12]],
};
const raster = { turned: { cols: fineUnit.cols, rows: fineUnit.rows }, upright: { cols: fineUnit.portraitCols, rows: fineUnit.portraitRows } };
/** The sizes of a kind on one side, in cells of the fine raster (two of them are one usual cell). */
function sizesOf(kind: WidgetKind, side: Side): [number, number][] {
  const usual = minSize(kind), fine = minSize(kind, fineUnit), spec = widgetCatalog[kind], { cols, rows } = raster[side];
  const low = fine.h < usual.h * 2 ? [[fine.w, fine.h], [fine.w + 2, fine.h], [fine.w * 2, fine.h], [12, fine.h], [cols, fine.h]] : [];
  const flat = usual.h === 1 ? [[usual.w * 2, 2], [8, 2], [12, 2], [cols, 2]] : [];
  const steps = [[fine.w + 1, usual.h * 2], [fine.w + 1, usual.h * 2 + 1], [spec.w * 2 + 1, spec.h * 2 - 1]];
  const all = [...cells[side].map(([w, h]) => [w * 2, h * 2]), [usual.w * 2, usual.h * 2], [spec.w * 2, spec.h * 2], ...low, ...flat, ...steps];
  return [...new Map(all.filter(([w, h]) => w >= fine.w && h >= fine.h && w <= cols && h <= rows).map(([w, h]) => [`${w}x${h}`, [w, h] as [number, number]])).values()];
}
/** "2×1.5": the size a widget's id ends in, in usual cells. */
const cellsOf = (id: string) => { const [, w, h] = /(\d+)x(\d+)$/.exec(id) ?? ["", "0", "0"]; return `${Number(w) / 2}×${Number(h) / 2}`; };

type Place = { x: number; y: number; w: number; h: number };
function freePlace(taken: Place[], w: number, h: number, { cols, rows }: { cols: number; rows: number }): Place | null {
  for (let y = 0; y + h <= rows; y++) for (let x = 0; x + w <= cols; x++)
    if (!taken.some((o) => x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h)) return { x, y, w, h };
  return null;
}
/** A widget in all its sizes, as few pages as possible. Fine pages: a usual size takes twice the cells and looks the same. */
function pagesOf(entry: Entry, side: Side): DeckPage[] {
  const open: { main: Place[]; other: Place[]; widgets: Widget[] }[] = [];
  const least = minSize(entry.kind, fineUnit), tag = `${entry.label.replace(/\W/g, "-")}-${side}`;
  for (const [w, h] of sizesOf(entry.kind, side).sort((a, b) => b[0] * b[1] - a[0] * a[1] || b[0] - a[0])) for (let i = 0; ; i++) {
    const on = open[i] ??= { main: [], other: [], widgets: [] };
    // Upright pages also need valid places in the turned raster, which nobody sees.
    const main = freePlace(on.main, w, h, raster[side]), other = side === "upright" ? freePlace(on.other, least.w, least.h, raster.turned) : main;
    if (!main || !other) continue;
    on.main.push(main); on.other.push(other);
    on.widgets.push({ ...newWidget(entry.kind), id: `${tag}-${w}x${h}`, ...other, ...(side === "upright" ? { portrait: main } : {}), config: structuredClone(entry.config) });
    break;
  }
  return open.map(({ widgets }, i) => ({ id: `${tag}-page-${i + 1}`, name: `${side} ${i + 1}`, fine: true, widgets }));
}

// ---- The host and its page ----
/** Runs in the page after the shim: its own saves go nowhere (the test's profile stays), and the state of the entry
 * (session storage, so it is there from the first answer on) replaces parts of the demo data. */
function installState() {
  const w = window as any, web = w.chrome?.webview;
  if (!w.__showcase || !web || w.__panelState) return;
  const state = w.__panelState = JSON.parse(sessionStorage.getItem("panelfit-state") ?? "{}") as State;
  const { addEventListener: listen, removeEventListener: forget, postMessage: post } = web;
  type Listener = (event: { data: any }) => void;
  const own = new Map<Listener, Listener>();
  const told = (data: any) => {
    const messages = state.notifications;
    if (data?.event === "snapshot" && state.patch) return { ...data, data: { ...data.data, ...state.patch } };
    if (data?.event === "notifications" && messages) return { ...data, data: messages };
    if (data?.result?.snapshot) return { ...data, result: { ...data.result, snapshot: { ...data.result.snapshot, ...state.patch }, ...(messages ? { notifications: messages } : {}), ...(state.requests ? { requests: state.requests } : {}) } };
    return data;
  };
  web.addEventListener = (type: string, fn: Listener) => { const mine: Listener = (e) => fn({ data: told(e.data) }); own.set(fn, mine); listen(type, mine); };
  web.removeEventListener = (type: string, fn: Listener) => { forget(type, own.get(fn) ?? fn); own.delete(fn); };
  web.postMessage = ({ bench, ...request }: any) => {
    const known = request.method === "profile.save" && !bench ? true : state.answers?.[request.method], fails = state.fails?.includes(request.method);
    if (known === undefined && !fails) return post(request);
    setTimeout(() => { for (const listener of [...own.values()]) listener({ data: { id: request.id, ...(fails ? { error: "No connection" } : { result: structuredClone(known) }) } }); }, 15);
  };
}
async function native<T = unknown>(method: string, args: unknown = {}): Promise<T> {
  return page.evaluate(({ method, args }) => new Promise((resolve, reject) => {
    const bridge = (window as any).chrome.webview, id = crypto.randomUUID();
    const timer = setTimeout(() => reject(new Error(`native ${method} timed out`)), 30_000);
    const listener = (e: MessageEvent) => { if (e.data?.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method, args, ...(method === "profile.save" ? { bench: true } : {}) });
  }), { method, args }) as Promise<T>;
}
function profileOf(pages: DeckPage[], { shortcuts = 6, settings }: Pick<Entry, "shortcuts" | "settings"> = {}): Profile {
  const p = defaultProfile();
  p.layouts.standard = pages;
  p.shortcuts = demoShortcuts(shortcuts, lang);
  Object.assign(p.settings, { language: lang, autoMode: false, columns: 24, fontScale: textSize, interfaceDesign: design, splash: false,
    // Calm and still: nothing moves while it is measured, no music island and no offer covers the cards.
    reducedMotion: true, audioIsland: false, claudeLimitsAuto: true, weather: { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" },
    onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: version, community: { done: true }, remoteOffer: { done: true } } }, settings);
  if (light) applyScheme(p.settings, "light");
  return p;
}
async function open(profile: Profile, state: State = {}) {
  await native("profile.save", profile);
  await page.evaluate((s) => sessionStorage.setItem("panelfit-state", s), JSON.stringify(state));
  await page.reload();
  await page.waitForSelector(".workspace .grid-stack-item[gs-id]", { timeout: 30_000 });
  if (await page.locator(".setup").count()) throw new Error("The test profile could not be applied: the setup is shown.");
  await page.evaluate((demo) => { for (const [name, value] of Object.entries(demo)) (window as any)[`__showcase${name}`](value); }, state.demo ?? {});
  await page.evaluate(keepsSwitching);
  if (state.requests) { await page.locator("[role=dialog]").first().waitFor(); await page.keyboard.press("Escape"); }
  // Parts that load when they are first shown (clock designs, charts).
  await page.waitForTimeout(700);
}
const resize = (screen: Screen) => cdp.send("Emulation.setDeviceMetricsOverride", { width: screen.width, height: screen.height, deviceScaleFactor: 1, mobile: false });
/** Waits until the window has its size and shows exactly these widgets, and the cards stood still for 120 ms and two frames. */
async function settle(screen: Screen, ids: string[]) {
  await page.evaluate(() => { const w = window as any; w.__frames = 0; const tick = () => { if (++w.__frames < 2) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  let last = "", since = Date.now(), ready = false, covered = "";
  for (const start = Date.now(); Date.now() - start < 8000;) {
    await page.waitForTimeout(25);
    const now = await page.evaluate((wanted) => {
      const items = [...document.querySelectorAll<HTMLElement>(".grid-stack-item[gs-id]")], shown = new Set(items.map((e) => e.getAttribute("gs-id")));
      const parts = items.flatMap((e) => { const b = e.querySelector(".widget")?.getBoundingClientRect(), body = e.querySelector(".widget-body"); return [b?.left, b?.top, b?.width, b?.height, body?.scrollHeight, body?.scrollWidth].map((n) => Math.round(n ?? 0)).concat(e.querySelectorAll("*").length); });
      const over = [...document.querySelectorAll(".hint-card, .toast, [role=dialog], [role=alertdialog]")].filter((e) => e.checkVisibility()).map((e) => e.textContent?.trim().slice(0, 60));
      return { shape: parts.join(), all: items.length === wanted.length && wanted.every((id) => shown.has(id)), size: `${innerWidth}x${innerHeight}`, over,
        drawn: (window as any).__frames >= 2 && document.fonts.status === "loaded" && [...document.images].every((i) => i.complete) };
    }, ids);
    covered = now.over.join("; ");
    ready = now.all && now.size === screen.name && !covered;
    if (now.shape !== last) { last = now.shape; since = Date.now(); continue; }
    if (ready && now.drawn && Date.now() - since >= 120) return;
  }
  if (!ready) throw new Error(covered ? `Something lies over the cards: ${covered}` : `The page did not show its ${ids.length} widgets at ${screen.name}.`);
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
  // One script: the state must come after the shim.
  await page.context().addInitScript({ content: `(${installShim.toString()})(${JSON.stringify(bundle)});(${installState.toString()})();` });
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__panelState), undefined, { timeout: 20_000 });
  await fs.mkdir(out, { recursive: true });
});
let edge: Promise<Browser> | null = null;
test.afterAll(async () => {
  await cdp?.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
  await fs.writeFile(path.join(out, "report.json"), JSON.stringify(findings, null, 1));
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(`${f.problem}: ${f.target}`, (counts.get(`${f.problem}: ${f.target}`) ?? 0) + 1);
  await fs.writeFile(path.join(out, "summary.txt"), `${windows.length} windows, text ${textSize}, ${design}${light ? ", light" : ""}\n` + [...counts].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}\t${k}`).join("\n") + "\n");
  await (await edge)?.close();
  await browser?.close();
});

// ---- Findings ----
type Mark = "x" | "s" | "h" | "o" | "t" | "j" | "m" | "l";
interface Finding { target: string; kind: string; screen: string; size: string; mark: Mark; problem: string; detail: string }
const findings: Finding[] = [];
const hintMarks = { shortened: "s", hyphenated: "h", "largely empty": "o", "tiny content": "t", "scrolls unseen": "l", "scrolls sideways": "l" } as const;
/** Everything there is to say about the cards on screen. */
async function look(target: string, screen: Screen): Promise<{ cards: CardLook[]; found: Finding[] }> {
  const cards = await page.evaluate(lookAtCards), found: Finding[] = [];
  const add = (kind: string, id: string, mark: Mark, problem: string, detail: string) => found.push({ target, kind, screen: screen.name, size: cellsOf(id), mark, problem, detail });
  for (const card of cards) {
    for (const { problem, detail } of card.issues) add(card.kind, card.id, "x", problem, detail);
    for (const { hint, detail } of card.hints) add(card.kind, card.id, hintMarks[hint], hint, detail);
  }
  for (const issue of await page.evaluate(cardIssues)) add(issue.kind, issue.id, "x", issue.problem, issue.detail.replace(/^\d+x\d+: /, ""));
  for (const { kind, id, detail } of await page.evaluate(keepsSwitching)) add(kind, id, "x", "keeps switching", detail);
  const scroll = await page.evaluate(() => { const d = document.documentElement; return d.scrollWidth > innerWidth + 1 || d.scrollHeight > innerHeight + 1 ? `${d.scrollWidth}x${d.scrollHeight}` : ""; });
  if (scroll) add("page", "", "x", "page scrolls", scroll);
  return { cards, found };
}
/** The largest text of a card is its main thing; a larger card must not show it smaller. */
function jumps(cards: CardLook[]) {
  return cards.flatMap((card) => {
    const before = cards.filter((o) => o !== card && o.main && card.main && o.width <= card.width + 1 && o.height <= card.height + 1 && o.main.size > card.main.size * 1.12).sort((a, b) => b.main!.size - a.main!.size)[0];
    return before ? [{ card, detail: `largest text ${card.main!.size} px "${card.main!.text}", at ${cellsOf(before.id)} it is ${before.main!.size} px "${before.main!.text}"` }] : [];
  });
}

/** What a smaller card shows and this one does not (parts of a card go by their class). */
function leavesOut(cards: CardLook[]) {
  return cards.flatMap((card) => {
    const smaller = cards.filter((o) => o !== card && o.width <= card.width + 1 && o.height <= card.height + 1), missing = new Map<string, CardLook>();
    for (const o of smaller) for (const part of Object.keys(o.parts)) if (!card.parts[part] && !missing.has(part)) missing.set(part, o);
    return [...missing].map(([part, at]) => ({ card, part, at: cellsOf(at.id) }));
  });
}

// ---- Contact sheets ----
interface Picture { data: string; width: number; height: number; cards: { x: number; y: number; name: string }[] }
/** The cards of the page as they are now, without the menu bar. */
async function picture(cards: CardLook[], screen: Screen): Promise<Picture> {
  const at = await page.evaluate(() => {
    const area = document.querySelector(".grid-stack")!.getBoundingClientRect();
    return { top: Math.max(0, Math.floor(area.top)), bottom: Math.ceil(area.bottom), cards: Object.fromEntries([...document.querySelectorAll(".grid-stack-item[gs-id]")].map((e) => { const b = e.querySelector(".widget")!.getBoundingClientRect(); return [e.getAttribute("gs-id")!, [(b.left + b.right) / 2, b.top]]; })) };
  });
  const height = at.bottom - at.top;
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, clip: { x: 0, y: at.top, width: screen.width, height, scale: 1 } });
  return { data, width: screen.width, height, cards: cards.map((c) => ({ x: at.cards[c.id][0], y: at.cards[c.id][1] - at.top, name: `${cellsOf(c.id)} · ${c.width}×${c.height}` })) };
}
/** All sizes of a widget in one window on one picture (or two, when they would get too small to judge). */
async function contactSheet(pictures: Picture[], title: string, file: string) {
  const [{ width, height }] = pictures, sheet = { width: 1880, height: 1700 };
  const fits = (n: number) => Math.max(...pictures.slice(0, n).map((_, i) => { const cols = i + 1, scale = Math.min(1, (sheet.width - 8 * cols) / cols / width); return Math.ceil(n / cols) * (height * scale + 8) <= sheet.height ? scale : 0; }));
  let each = pictures.length;
  while (each > 1 && fits(each) < .5) each--;
  const scale = fits(each) || Math.min(1, sheet.width / width);
  for (let from = 0, n = 1; from < pictures.length; from += each, n++) {
    const view = await (await (edge ??= chromium.launch({ channel: "msedge" }))).newPage({ viewport: { width: sheet.width, height: 400 } });
    await view.setContent('<body style="margin:0;background:#777;font:600 15px Segoe UI"><p style="margin:3px 8px"></p><div style="display:flex;flex-wrap:wrap;gap:8px"></div></body>');
    await view.evaluate(({ pictures, title, scale }) => {
      document.querySelector("p")!.textContent = title;
      for (const p of pictures) {
        const box = document.createElement("div"), img = new Image(p.width * scale, p.height * scale);
        box.style.position = "relative"; img.style.display = "block"; img.src = `data:image/png;base64,${p.data}`;
        box.append(img, ...p.cards.map((c) => {
          const tag = document.createElement("span");
          tag.textContent = c.name;
          // Over the middle of the upper edge: the title stands at the left, a card's menu at the right.
          tag.style.cssText = `position:absolute;left:${c.x * scale}px;top:${c.y * scale - 7}px;transform:translateX(-50%);background:#ff0;color:#000;font:600 11px/13px Segoe UI;padding:0 3px;white-space:nowrap`;
          return tag;
        }));
        document.querySelector("div")!.append(box);
      }
      return Promise.all([...document.images].map((i) => i.decode()));
    }, { pictures: pictures.slice(from, from + each), title: `${title}${pictures.length > each ? ` (${n})` : ""}`, scale });
    await view.screenshot({ path: path.join(out, `${file}${pictures.length > each ? `-${n}` : ""}.png`), fullPage: true });
    await view.close();
  }
}

// ---- The run ----
const shardSpec = /^(\d+)\/(\d+)$/.exec(process.env.EMBERDECK_FIT_SHARD ?? "");
const [shardIndex, shardCount] = shardSpec ? [Number(shardSpec[1]), Number(shardSpec[2])] : [1, 1];
/** Cards that draw the readings since they are shown. */
const curves: readonly WidgetKind[] = ["sensors", "network", "custom"];
const entries = panelEntries(bundle, lang).filter((e) => (onlyKinds ? onlyKinds.includes(e.kind) || onlyKinds.includes(e.label) : !quick || !e.extra));

/** The check must find what it looks for, and must not report what is fine. */
test("self-check", async () => {
  const screen = { name: "1280x720", width: 1280, height: 720 };
  await resize(screen);
  const card = (kind: WidgetKind, id: string, x: number, y: number, w: number, h: number): Widget => ({ ...newWidget(kind), id, x, y, w, h });
  const widgets = [card("notes", "probe-8x5", 0, 0, 16, 10), card("clock", "bare-2x2", 16, 0, 4, 4), card("dnd", "corner-2x4", 20, 0, 4, 8), card("volume", "low-2x2", 16, 8, 4, 4)];
  await open(profileOf([{ id: "self-check", name: "Self-check", fine: true, widgets }]));
  await settle(screen, widgets.map((w) => w.id));
  await page.evaluate(() => {
    const card = (id: string) => document.querySelector<HTMLElement>(`.grid-stack-item[gs-id="${id}"] .widget`)!;
    const clear = (id: string) => { for (const e of card(id).children) (e as HTMLElement).style.visibility = "hidden"; };
    ["probe-8x5", "bare-2x2", "corner-2x4"].forEach(clear);
    const probe = document.createElement("div");
    probe.className = "widget-body";
    probe.style.cssText = "position:absolute;inset:0;display:block;padding:0;overflow:visible;font:14px/20px Segoe UI";
    const put = (text: string, x: number, y: number, more = "", tag = "div") => {
      const e = document.createElement(tag);
      e.textContent = text;
      e.style.cssText = `position:absolute;left:${x}px;top:${y}px;margin:0;${more}`;
      probe.append(e);
      return e;
    };
    const rows = (...texts: string[]) => texts.map((text) => { const e = document.createElement("div"); e.textContent = text; return e; });
    put("", 10, 10, "width:160px;height:30px;overflow:hidden").append(...rows("probe whole row", "probe half row"));
    put("probe sideways text", 200, 10, "width:60px;overflow:hidden;white-space:nowrap");
    put("probe under", 300, 10); put("probe over", 330, 16);
    put("probe outside", 780, 10, "width:200px;height:44px", "button");
    put("probe left", 10, 80, "width:100px;height:44px", "button"); put("probe right", 90, 90, "width:100px;height:44px", "button");
    put("Probenwortungeheuer", 230, 80, "width:60px;overflow-wrap:anywhere;hyphens:none");
    put("probe hidden words", 330, 80); put("", 320, 74, "width:160px;height:34px;background:#333");
    put("probe shortened name", 520, 80, "width:70px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis");
    const narrow = put("", 620, 80, "width:60px;height:30px;overflow:hidden"), line = narrow.appendChild(document.createElement("div"));
    line.textContent = "probe line too wide"; line.style.cssText = "width:140px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis";
    put("Probenwortohneende", 520, 130, "width:60px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2");
    put("probe page", 640, 130, "font-size:30px;line-height:40px;height:32px;overflow:hidden");
    const clamped = put("probe clamped words that go on for longer than two lines", 400, 200, "width:120px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2");
    clamped.title = clamped.textContent!;
    const beside = put("", 540, 200, "width:80px;height:30px;overflow:hidden"), next = beside.appendChild(document.createElement("div"));
    next.textContent = next.title = "probe next page"; next.style.cssText = "position:relative;left:90px;width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis";
    put("", 10, 160, "width:80px;height:50px;overflow:auto").append(...rows(...Array<string>(6).fill("probe list")));
    put("", 100, 160, "width:90px;height:60px;overflow:auto").append(...rows(...Array<string>(6).fill("probe whole list")));
    put("probe-well-broken", 200, 160, "width:80px");
    put("probe mark", 400, 160).id = "probe-mark";
    put("probe three lines in a low row", 640, 200, "width:80px;height:26px;padding:0;border:0;font:inherit", "button");
    put("probe two lines in a row", 640, 270, "width:110px;min-height:26px;padding:0;border:0;font:inherit", "button");
    card("probe-8x5").append(probe);
    const corner = document.createElement("small");
    corner.style.cssText = "position:absolute;left:8px;top:8px;font-size:12px"; corner.textContent = "tiny";
    card("corner-2x4").append(corner);
    card("low-2x2").style.transform = "translateY(60px)";
    let on = 0;
    (window as any).__probe = setInterval(() => { document.getElementById("probe-mark")!.dataset.level = String(++on % 2); }, 30);
  });
  await page.waitForTimeout(500);
  const { found } = await look("self-check", screen);
  await page.evaluate(() => clearInterval((window as any).__probe));
  const has = (problem: string, detail = "", size = "") => found.some((f) => f.problem === problem && f.detail.includes(detail) && (!size || f.size === size));
  const missed = [
    !has("text cut", "probe half row") && "half a row", !has("text cut", "probe sideways") && "text cut sideways", !has("text cut", "probe line") && "a line wider than its box", !has("text cut", "Probenwortohneende") && "a word cut in the middle", !has("text cut", "page") && "letters cut off below", !has("text overlaps", "probe under") && "text on text", !has("text outside its row", "probe three") && "a row lower than its text", !has("row cut at the lower edge", "probe list") && "a list that ends in a row",
    !has("control cut", "probe outside") && "a button outside the card", !has("controls overlap", "probe left") && "a button on a button", !has("word broken", "Proben") && "a broken word",
    !has("text covered", "probe hidden") && "covered text", !has("shortened", "probe shortened") && "a shortened name", !has("keeps switching", "data-level") && "a card that keeps switching",
    !has("card without content", "", "1×1") && "a card without content", !has("largely empty") && "a largely empty card", !has("tiny content", "", "1×2") && "tiny content", !has("card in the menu bar") && "a card in the menu bar",
  ].filter(Boolean);
  const wrong = found.filter((f) => /probe (whole|clamped|next|two lines)|probe-well|"(clamped|words|two|lines)/.test(f.detail) && f.mark === "x").map((f) => `${f.problem}: ${f.detail}`);
  if (missed.length || wrong.length) throw new Error(`The panel fit check missed: ${missed.join(", ") || "nothing"}; wrongly reported: ${wrong.join(", ") || "nothing"}\n${found.map((f) => `${f.size} ${f.problem}: ${f.detail}`).join("\n")}`);
});

entries.forEach((entry, n) => {
  test(entry.label, async () => {
    test.skip(n % shardCount !== shardIndex - 1);
    test.setTimeout(20 * 60_000);
    const sides = (["turned", "upright"] as const).map((side) => ({ screens: windows.filter((w) => sideOf(w) === side), pages: pagesOf(entry, side), side })).filter((s) => s.screens.length);
    const marks = new Map<string, Set<Mark>>(), found: Finding[] = [];
    // A profile holds twelve pages: both sides together when they fit, otherwise one after the other.
    const rounds = sides.length === 2 && sides[0].pages.length + sides[1].pages.length > 12 ? sides.map((s) => [s]) : [sides];
    for (const round of rounds) {
      const all = round.flatMap((s) => s.pages);
      if (all.length > 12) throw new Error(`${entry.label} needs ${all.length} pages.`);
      await resize(round[0].screens[0]);
      await open(profileOf(all, entry), entry.state?.(all.flatMap((p) => p.widgets.map((w) => w.id))));
      for (const { screens, pages } of round) for (const screen of screens) {
        await resize(screen);
        const seen: CardLook[] = [], pictures: Picture[] = [];
        for (const deck of pages) {
          if (all.length > 1) await page.evaluate((i) => document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i].click(), all.indexOf(deck));
          await settle(screen, deck.widgets.map((w) => w.id));
          if (curves.includes(entry.kind)) { await page.evaluate(runAhead); await settle(screen, deck.widgets.map((w) => w.id)); }
          const now = await look(entry.label, screen);
          seen.push(...now.cards); found.push(...now.found);
          if (looking) pictures.push(await picture(now.cards, screen));
        }
        found.push(...jumps(seen).map(({ card, detail }): Finding => ({ target: entry.label, kind: card.kind, screen: screen.name, size: cellsOf(card.id), mark: "j", problem: "smaller text on a larger card", detail })));
        found.push(...leavesOut(seen).map(({ card, part, at }): Finding => ({ target: entry.label, kind: card.kind, screen: screen.name, size: cellsOf(card.id), mark: "m", problem: "leaves out", detail: `${part} at ${at}` })));
        if (looking) await contactSheet(pictures, `${entry.label} – ${screen.name} – ${lang}${textSize === 1 ? "" : ` – text ${textSize}`} – ${design}${light ? " light" : ""}`, `sheet-${entry.label.replace(/\W/g, "-")}-${screen.name}`);
      }
    }
    findings.push(...found);
    for (const f of found) marks.set(`${f.size}@${f.screen}`, (marks.get(`${f.size}@${f.screen}`) ?? new Set()).add(f.mark));
    // One table per side: a row per size, a column per window; below it what was found, the same thing once with all its places.
    const lines = sides.flatMap(({ side, screens }) => [`${entry.label} (${lang}${textSize === 1 ? "" : `, text ${textSize}`}), ${side}`, `           ${screens.map((s) => s.name.padStart(10)).join("")}`,
      ...sizesOf(entry.kind, side).sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([w, h]) => `  ${`${w / 2}×${h / 2}`.padEnd(9)}${screens.map((s) => ([...(marks.get(`${w / 2}×${h / 2}@${s.name}`) ?? ".")].sort().reverse().join("")).padStart(10)).join("")}`)]);
    const places = new Map<string, Map<string, Set<string>>>();
    for (const f of found) {
      // The words and what they collide with; not the pixels, which differ from window to window.
      const words = f.detail.match(/"[^"]*"/g)?.join(" and "), by = / by ([.\w-]*[a-z][.\w-]*)$/.exec(f.detail)?.[0] ?? "";
      const key = `${f.mark} ${f.problem}${/[jot]/.test(f.mark) ? "" : `: ${f.mark === "m" ? f.detail.replace(/ at \S+$/, "") : words ? words + by : f.detail}`}`;
      const at = places.get(key) ?? places.set(key, new Map()).get(key)!;
      (at.get(f.screen) ?? at.set(f.screen, new Set()).get(f.screen)!).add(f.mark === "j" ? `${f.size} (${f.detail.replace(/[^\d.×]+/g, " ").trim()})` : f.mark === "m" ? `${f.size} (${/\S+$/.exec(f.detail)![0]})` : f.size);
    }
    for (const [key, at] of [...places].sort(([a], [b]) => Number(b[0] === "x") - Number(a[0] === "x") || a.localeCompare(b))) lines.push(`  ${key}  ${[...at].map(([screen, sizes]) => `${screen}: ${[...sizes].join(" ")}`).join(" | ")}`);
    await fs.appendFile(path.join(out, "sweep.txt"), lines.join("\n") + "\n\n");
    console.log(lines.join("\n"));
  });
});

test("every widget fits its card", async () => {
  const broken = findings.filter((f) => f.mark === "x");
  if (broken.length) throw new Error(`${broken.length} finding(s) on ${new Set(broken.map((f) => f.target)).size} widget(s), see ${path.join(out, "sweep.txt")}`);
});

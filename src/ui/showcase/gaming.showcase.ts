// Pictures and a check of the Gaming page and of every place of games and hardware, on the PC and on phones and tablets, in the built
// interface (gamingRig.ts); and what the page costs beside a game.
//
// Run (after "npm run build"): npx playwright test -c playwright.showcase.config.ts gaming
//   EMBERDECK_GAMING_OUT       folder of the pictures (default artifacts/qa/gaming)
//   EMBERDECK_GAMING_SCENES    scenes by name      EMBERDECK_GAMING_ON   pc sizes (1280x800,…) and devices (phone,small,across,small-across,tablet,tablet-up); "sides": every
//                              size a place has to stand, across and upright
//   EMBERDECK_GAMING_LANG de|en, _TEXT 0.8…1.4, _DESIGN classic|glass, _THEME id, _SCHEME dark|light, _CONTRAST 1, _SCALE 1|2
//   EMBERDECK_GAMING_COST 1    only measures (cost.json); EMBERDECK_GAMING_CARDS 1  only the cards and windows;
//   EMBERDECK_GAMING_TURNS 1   only turning the screen while something is open
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import type { Look } from "./editorRig";
import { devices, openDevice, openPc, type Rights, type Scene } from "./gamingRig";
import { mixedLibrary } from "./mixedLibrary";
import { shellIssues } from "./shellChecks";
import type { WidgetConfig, WidgetKind } from "../src/types";

const env = (name: string) => process.env[`EMBERDECK_GAMING_${name}`], listed = (name: string) => env(name)?.split(",").map((s) => s.trim()).filter(Boolean);
const out = path.resolve(env("OUT") ?? "../../artifacts/qa/gaming");
const look: Look = { lang: env("LANG") === "en" ? "en" : "de", text: Number(env("TEXT")) || 1, scale: Number(env("SCALE")) || 1, design: env("DESIGN") === "glass" ? "glass" : "classic", theme: env("THEME"), scheme: env("SCHEME") as Look["scheme"], contrast: !!env("CONTRAST") };
const label = (...parts: (string | false | undefined)[]) => [...parts, look.lang === "en" && "en", look.text !== 1 && `text${look.text}`, look.design === "glass" && "glass", look.theme, look.scheme, look.contrast && "contrast"].filter(Boolean).join("-");

const scenes: Record<string, Scene & { rights?: Rights }> = {
  call: { game: true }, nine: { game: true, call: 9, muted: "windows" }, alone: { game: true, call: 0 }, "discord-off": { game: true, call: "off" }, "no-discord": { game: true, call: "never" },
  locked: { game: true, fps: "locked" }, starting: { game: true, fps: "starting", since: 0, call: 0 }, fresh: { game: true, since: 3 }, unmeasured: { game: true, fps: "none", call: 0 },
  low: { game: true, fps: 17, low1: 9, call: 2 }, high: { game: true, fps: 1184, low1: 890 }, drops: { game: true, fps: 92, low1: 48 }, hot: { game: true, sensors: { "/gpu-demo/0/temperature/0": 93, "/intelcpu/0/temperature/16": 91, "/gpu-demo/0/load/0": 100, "windows/cpu/load": 100, "windows/ram/load": 100, "windows/ram/used": 31.9 } }, long: { game: true, title: "The Unreasonably Long Chronicles of Northwatch: Definitive Anniversary Edition", call: 4 },
  "muted-discord": { game: true, muted: "discord" }, "muted-server": { game: true, muted: "server" }, "clips-off": { game: true, clips: "off", call: 0 }, white: { game: true, art: "white" }, "no-art": { game: true, art: "none" },
  values: { game: true, pages: { gamingStats: ["fps", "frametime", "ram", "ping", "cpu", "gputemp"] } }, plain: { game: true, pages: { gamingStats: ["cpu", "ram"], gamingQuick: false, gamingLibrary: false } }, "one-part": { game: true, pages: { gamingStats: ["fps", "gpu"] } }, "no-parts": { game: true, pages: { gamingStats: ["fps", "ping"] } },
  // The PC measures less: no temperature and no clock of the processor, no memory of the graphics card; and no graphics card at all.
  less: { game: true, sensors: { "/intelcpu/0/temperature/16": null, ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`/intelcpu/0/clock/${i}`, null])), "/gpu-demo/0/vram/used": null } }, "no-logos": { game: true, call: 0, logos: false }, "call-no-logo": { game: true, logos: false },
  idle: { game: false }, "idle-mixed": { game: false, more: (bundle) => mixedLibrary(bundle) }, "idle-bare": { game: false, more: (bundle) => mixedLibrary(bundle, true) }, "idle-alone": { game: false, call: 0 }, "idle-never": { game: false, call: "never" }, "idle-long": { game: false, title: "The Unreasonably Long Chronicles of Northwatch: Definitive Anniversary Edition" }, "idle-white": { game: false, art: "white" }, "idle-empty": { game: false, library: "empty", call: 0 }, "idle-plain": { game: false, pages: { gamingLibrary: false } },
  // Devices only: a bar or the last minutes beside each load; a right or a data area is missing.
  bars: { game: true, hardware: "bars", rights: {} }, graph: { game: true, hardware: "graph", rights: {} },
  "look-only": { game: true, rights: { tier: "view" } }, "without-games": { game: true, rights: { without: ["games"] } }, "without-system": { game: true, rights: { without: ["system"] } }, "without-media": { game: true, rights: { without: ["media"] } },
  "without-discord": { game: true, rights: { without: ["discordVoice"] } }, "without-buttons": { game: true, rights: { pcControl: false, discordControl: false } }, "idle-look": { game: false, rights: { tier: "control", without: ["friends"] } },
};
const chosen = listed("SCENES") ?? Object.keys(scenes), sides = ["1280x800", "1024x600", "800x480", "1920x480", "1920x1080", "480x800", "600x1024", "800x1280", "480x1920", "phone", "small", "across", "small-across", "tablet", "tablet-up"], on = env("ON") === "sides" ? sides : listed("ON") ?? ["1280x800", "phone", "tablet"];

/** Everything wrong with what is on the page now. Runs in the page. */
function wrong(scope: string) {
  const issues: string[] = [], root = [...document.querySelectorAll<HTMLElement>(scope)].at(-1);
  if (!root) return [`no ${scope}`];
  const name = (e: Element) => `${e.tagName.toLowerCase()}.${(e.getAttribute("class") ?? "").split(" ")[0]} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 44)}"`;
  const seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !e.closest(".sr-only") && e.checkVisibility({ visibilityProperty: true }); };
  const box = root.getBoundingClientRect();
  const buttons = [...root.querySelectorAll<HTMLElement>("button")].filter(seen);
  for (const e of buttons) {
    const r = e.getBoundingClientRect();
    // (The people's button reaches around them: shellIssues feels for it.)
    if ((r.height < 43.5 || r.width < 43.5) && !e.matches(".gm-people, .gm-below .gm-allow")) issues.push(`target ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`);
    if (r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 1 || r.top < box.top - 1) issues.push(`outside: ${name(e)}`);
  }
  for (const [i, a] of buttons.entries()) for (const b of buttons.slice(i + 1)) { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); if (!a.contains(b) && !b.contains(a) && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) issues.push(`on each other: ${name(a)} and ${name(b)}`); }
  const texts: { e: Element; r: DOMRect }[] = [];
  for (const e of root.querySelectorAll<HTMLElement>("*")) {
    if (!seen(e) || e.closest("svg") || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
    const s = getComputedStyle(e), font = parseFloat(s.fontSize), box1 = s.clipPath !== "none" || parseFloat(s.width) <= 1;
    if (box1) continue;
    if (font < 11.9) issues.push(`text ${font.toFixed(1)}px: ${name(e)}`);
    if (e.scrollWidth > e.clientWidth + 1 && s.display !== "inline" && s.textOverflow !== "ellipsis" && s.webkitLineClamp === "none") issues.push(`cut across: ${name(e)}`);
    const range = document.createRange();
    range.selectNodeContents(e);
    const r = (e.matches(".gm-pair, .heat") ? e : range).getBoundingClientRect(), around = e.closest("button")?.getBoundingClientRect() ?? box;
    if (s.textOverflow !== "ellipsis" && s.webkitLineClamp === "none" && (r.right > around.right + 1 || r.left < around.left - 1 || r.bottom > around.bottom + 3)) issues.push(`sticks out: ${name(e)}`);
    // (The large numbers' letters are lower than their line, and a marked temperature has words nobody sees.)
    texts.push({ e, r: e.matches(".gm-mega, .gm-pair, .gm-pair i, .heat") || s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none" ? e.getBoundingClientRect() : r });
  }
  for (const [i, a] of texts.entries()) for (const b of texts.slice(i + 1)) if (!a.e.contains(b.e) && !b.e.contains(a.e) && Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 5) issues.push(`texts on each other: ${name(a.e)} and ${name(b.e)}`);
  if (document.documentElement.scrollWidth > innerWidth) issues.push("the page scrolls sideways");
  return [...new Set(issues)];
}
/** The contrast of every text really drawn there: the words are hidden, and each is held against the brightest and the darkest spot of what is
 * left behind it (a picture and its veil have no colour in the styles). */
async function contrast(page: Page, scope: string): Promise<string[]> {
  const hidden = await page.addStyleTag({ content: `:is(${scope}) *, :is(${scope}) *::before, :is(${scope}) *::after { -webkit-text-fill-color: transparent !important; transition: none !important; } :is(${scope}) svg:not(.gm-land svg) { visibility: hidden !important; }` });
  const picture = (await page.screenshot({ scale: "css" })).toString("base64");
  await hidden.evaluate((style) => (style as HTMLStyleElement).remove());
  return page.evaluate(async ({ scope, picture }) => {
    const image = new Image(); image.src = "data:image/png;base64," + picture; await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }), context = canvas.getContext("2d", { willReadFrequently: true })!; context.drawImage(image, 0, 0);
    const light = ([r, g, b]: number[] | Uint8ClampedArray) => { const f = (v: number) => { const s = v / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
    const dot = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!, colour = (text: string) => { dot.clearRect(0, 0, 1, 1); dot.fillStyle = text; dot.fillRect(0, 0, 1, 1); return dot.getImageData(0, 0, 1, 1).data; };
    const issues: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>(`:is(${scope}) *`)) {
      if (e.closest("svg, .sr-only") || !e.checkVisibility({ visibilityProperty: true }) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || getComputedStyle(e).clipPath !== "none" || (e.closest(".gm-key-text") && getComputedStyle(e.closest(".gm-key-text")!).clipPath !== "none")) continue;
      const range = document.createRange(); range.selectNodeContents(e);
      // (The large number's line is as high as its digits, its letters' box is higher.)
      const r = (e.matches(".gm-mega") ? e : range).getBoundingClientRect(), s = getComputedStyle(e), edge = s.overflowX === "visible" ? Infinity : e.getBoundingClientRect().right, x = Math.max(0, Math.floor(r.left)), y = Math.max(0, Math.floor(r.top)), w = Math.min(image.width - x, Math.ceil(Math.min(r.right, edge) - r.left)), h = Math.min(image.height - y, Math.ceil(Math.min(r.bottom, s.display === "inline" ? Infinity : e.getBoundingClientRect().bottom) - r.top));
      if (w < 2 || h < 2) continue;
      const own = light(colour(s.color)), { data } = context.getImageData(x, y, w, h); let least = 99;
      // (Single pixels are edges of something; a spot is what covers more than a hundredth of the text.)
      const all: number[] = []; for (let i = 0; i < data.length; i += 4) { const back = light([data[i], data[i + 1], data[i + 2]]); all.push((Math.max(own, back) + .05) / (Math.min(own, back) + .05)); }
      all.sort((a, b) => a - b); least = all[Math.floor(all.length * .01)];
      const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      if (least < (large ? 3 : 4.5)) issues.push(`contrast ${least.toFixed(2)}:1 ${Math.round(size)}px "${e.textContent!.trim().slice(0, 30)}"`);
    }
    return issues;
  }, { scope, picture });
}
const german = /\b(?:und|oder|nicht|der|die|das|ist|eine|mit|von|für|dein|deine|wird|Mikro|Uhr|vor|jetzt|Ton|Verlassen|Bibliothek|Gestern|Hebt)\b/;

let browser: Browser;
const found: string[] = [];
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); await fs.mkdir(out, { recursive: true }); });
test.afterAll(async () => { if (!env("COST")) await fs.writeFile(path.join(out, `findings${label("") && "-" + label("")}.txt`), found.join("\n") + "\n"); await browser?.close(); });

const root = ".gaming-page, .device-view-gaming";
if (!env("COST") && !env("CARDS") && !env("TURNS")) for (const where of on) for (const name of chosen) {
  const scene = scenes[name], device = devices[where];
  if (!scene || (scene.rights && !device)) continue;
  test(`${name} ${where}`, async () => {
    const { page, errors, close } = device ? await openDevice(browser, device, look, scene, scene.rights) : await openPc(browser, ...where.split("x").map(Number) as [number, number], look, scene);
    const title = label(name, where);
    await page.screenshot({ path: path.join(out, `${title}.png`) });
    const issues = [...await page.evaluate(wrong, root), ...(await page.evaluate(shellIssues, root)).filter(({ problem }) => problem !== "low contrast").map((one) => `${one.problem}: ${one.detail}`), ...(look.contrast ? [] : await contrast(page, root))];
    if (look.lang === "en") issues.push(...(await page.evaluate((root) => [...document.querySelectorAll(root)].flatMap((one) => (one as HTMLElement).innerText.split("\n")), root)).filter((line) => german.test(line)).map((line) => `German: ${line}`));
    found.push(...issues.map((issue) => `${title}: ${issue}`), ...errors.map((error) => `${title}: ERROR ${error}`));
    await close();
    expect(errors, title).toEqual([]);
  });
}

/* ---- the cards and windows of games and hardware ---- */
type Card = [WidgetKind, number, number, number, number, WidgetConfig?];
/** 24 × 12 on the PC, 4 across on a phone. */
/** `tall`: on an upright PC (12 × 24); `wide`: on a device held across (12 × 6 …: deviceLayouts.ts). `then`: what is tapped after it. */
const boards: Record<string, { scene: Scene; pc?: Card[]; tall?: Card[]; device?: Card[]; wide?: Card[]; open?: string; then?: string; root?: string; settings?: string }> = {
  "cards-game": { scene: { game: true }, pc: [["game", 0, 0, 10, 8], ["game", 10, 0, 6, 6], ["game", 16, 0, 8, 4], ["game", 0, 8, 6, 4], ["game", 6, 8, 10, 4], ["game", 16, 4, 6, 8]], device: [["game", 0, 0, 6, 4], ["game", 0, 4, 3, 2], ["game", 3, 4, 3, 3], ["game", 0, 7, 6, 2]], tall: [["game", 0, 0, 12, 8], ["game", 0, 8, 6, 8], ["game", 6, 8, 6, 5], ["game", 6, 13, 6, 3], ["game", 0, 16, 12, 5]], wide: [["game", 0, 0, 6, 4], ["game", 6, 0, 3, 2], ["game", 9, 0, 3, 4], ["game", 6, 2, 3, 2]] },
  "cards-game-locked": { scene: { game: true, fps: "locked", title: "The Unreasonably Long Chronicles of Northwatch" }, pc: [["game", 0, 0, 10, 8], ["game", 10, 0, 6, 6], ["game", 16, 0, 8, 4], ["game", 0, 8, 6, 4], ["game", 6, 8, 10, 4], ["game", 16, 4, 6, 8]], device: [["game", 0, 0, 6, 4], ["game", 0, 4, 3, 2], ["game", 3, 4, 3, 3], ["game", 0, 7, 6, 2]], tall: [["game", 0, 0, 12, 8], ["game", 0, 8, 6, 8], ["game", 6, 8, 6, 5], ["game", 6, 13, 6, 3], ["game", 0, 16, 12, 5]], wide: [["game", 0, 0, 6, 4], ["game", 6, 0, 3, 2], ["game", 9, 0, 3, 4], ["game", 6, 2, 3, 2]] },
  "cards-library": { scene: { game: false }, pc: [["game", 0, 0, 10, 8], ["game", 10, 0, 6, 6], ["game", 16, 0, 8, 4], ["friends", 0, 8, 8, 4], ["friends", 16, 4, 8, 5], ["friends", 10, 6, 6, 6], ["capture", 16, 9, 8, 3]], device: [["game", 0, 0, 6, 3], ["friends", 0, 3, 6, 3], ["capture", 0, 6, 6, 2]], tall: [["game", 0, 0, 12, 6], ["game", 0, 6, 6, 8], ["friends", 6, 6, 6, 8], ["friends", 0, 14, 12, 5], ["capture", 0, 19, 12, 3]], wide: [["game", 0, 0, 5, 4], ["friends", 5, 0, 4, 4], ["capture", 9, 0, 3, 4]] },
  "cards-library-large": { scene: { game: false }, pc: [["game", 0, 0, 16, 12], ["game", 16, 0, 8, 12]], tall: [["game", 0, 0, 12, 14], ["game", 0, 14, 12, 10]] },
  // Only covers, whatever a library holds (mixedLibrary.ts): in every size, with covers and without a single one.
  "cards-mixed": { scene: { game: false, more: (bundle) => mixedLibrary(bundle) }, pc: [["game", 0, 0, 10, 8], ["game", 10, 0, 6, 6], ["game", 16, 0, 8, 4], ["game", 16, 4, 8, 8], ["game", 0, 8, 10, 4], ["game", 10, 6, 6, 6]], tall: [["game", 0, 0, 12, 7], ["game", 0, 7, 6, 8], ["game", 6, 7, 6, 5], ["game", 6, 12, 6, 3], ["game", 0, 15, 12, 9]], device: [["game", 0, 0, 6, 4], ["game", 0, 4, 3, 2], ["game", 3, 4, 3, 3], ["game", 0, 7, 6, 2], ["game", 0, 9, 6, 3]], wide: [["game", 0, 0, 6, 4], ["game", 6, 0, 3, 2], ["game", 9, 0, 3, 4], ["game", 6, 2, 3, 2]] },
  "cards-bare": { scene: { game: false, more: (bundle) => mixedLibrary(bundle, true) }, pc: [["game", 0, 0, 10, 8], ["game", 10, 0, 6, 6], ["game", 16, 0, 8, 4], ["game", 16, 4, 8, 8], ["game", 0, 8, 10, 4], ["game", 10, 6, 6, 6]], tall: [["game", 0, 0, 12, 7], ["game", 0, 7, 6, 8], ["game", 6, 7, 6, 5], ["game", 6, 12, 6, 3], ["game", 0, 15, 12, 9]], device: [["game", 0, 0, 6, 4], ["game", 0, 4, 3, 2], ["game", 3, 4, 3, 3], ["game", 0, 7, 6, 2], ["game", 0, 9, 6, 3]], wide: [["game", 0, 0, 6, 4], ["game", 6, 0, 3, 2], ["game", 9, 0, 3, 4], ["game", 6, 2, 3, 2]] },
  "cards-mixed-full": { scene: { game: false, more: (bundle) => mixedLibrary(bundle) }, pc: [["game", 0, 0, 24, 12]], tall: [["game", 0, 0, 12, 24]], device: [["game", 0, 0, 6, 9]], wide: [["game", 0, 0, 12, 4]] },
  "sheet-mixed": { scene: { game: false, more: (bundle) => mixedLibrary(bundle) }, device: [], wide: [], open: "PAGE .gm-all", root: ".widget-sheet" },
  "window-mixed": { scene: { game: false, more: (bundle) => mixedLibrary(bundle) }, pc: [["game", 0, 0, 12, 8]], tall: [["game", 0, 0, 12, 8]], open: ".gm-all", root: ".dialog" },
  "cards-hardware": { scene: { game: true }, pc: [["sensors", 0, 0, 12, 4, { display: "graph" }], ["sensors", 12, 0, 12, 4, { display: "bars" }], ["sensors", 0, 4, 12, 4, { display: "numbers" }], ["sensors", 12, 4, 6, 8, { display: "graph" }], ["sensors", 18, 4, 6, 8, { display: "bars" }], ["sensors", 0, 8, 6, 4, { display: "bars" }], ["capture", 6, 8, 6, 4]], device: [["sensors", 0, 0, 6, 2, { display: "graph" }], ["sensors", 0, 2, 6, 2, { display: "bars" }], ["sensors", 0, 4, 3, 2, { display: "numbers" }], ["sensors", 3, 4, 3, 3, { display: "graph" }], ["capture", 0, 7, 6, 2]], tall: [["sensors", 0, 0, 12, 5, { display: "graph" }], ["sensors", 0, 5, 12, 5, { display: "bars" }], ["sensors", 0, 10, 6, 8, { display: "graph" }], ["sensors", 6, 10, 6, 5, { display: "numbers" }], ["capture", 6, 15, 6, 3], ["capture", 0, 18, 12, 3]], wide: [["sensors", 0, 0, 6, 2, { display: "graph" }], ["sensors", 6, 0, 6, 2, { display: "bars" }], ["sensors", 0, 2, 4, 2, { display: "numbers" }], ["capture", 4, 2, 4, 2], ["sensors", 8, 2, 4, 2, { display: "graph" }]] },
  "window-hardware": { scene: { game: true }, pc: [["sensors", 0, 0, 12, 6]], device: [["sensors", 0, 0, 6, 4]], open: ".sensor-row:nth-child(2) .sensor-open", root: ".hw-detail", tall: [["sensors", 0, 0, 12, 6]], wide: [["sensors", 0, 0, 6, 4]] },
  "window-library": { scene: { game: false }, pc: [["game", 0, 0, 12, 8]], open: ".gm-all", root: ".dialog", tall: [["game", 0, 0, 12, 8]] },
  "window-library-edit": { scene: { game: false }, pc: [["game", 0, 0, 12, 8]], tall: [["game", 0, 0, 12, 8]], open: ".gm-all", then: ".library-row .icon-button:last-child", root: ".dialog-backdrop:last-of-type .dialog, .dialog" },
  "window-library-add": { scene: { game: false }, pc: [["game", 0, 0, 12, 8]], tall: [["game", 0, 0, 12, 8]], open: ".gm-all", then: ".settings-strip [role=tab]:last-child", root: ".dialog" },
  "window-clips": { scene: { game: true, clips: "off" }, pc: [["capture", 0, 0, 12, 6]], tall: [["capture", 0, 0, 12, 6]], device: [["capture", 0, 0, 6, 3]], wide: [["capture", 0, 0, 6, 4]], open: ".dashboard button[aria-label*='30 s'], .dashboard button[aria-label*='30 Sekunden']", root: ".dialog, .widget-sheet" },
  "window-permit": { scene: { game: true, fps: "locked" }, pc: [], tall: [], open: "PAGE .gm-allow", root: ".dialog" },
  "settings-pages": { scene: { game: true }, pc: [["game", 0, 0, 12, 8]], tall: [["game", 0, 0, 12, 8]], settings: "Feste Seiten", root: ".dialog" },
  "sheet-games": { scene: { game: false }, device: [], wide: [], open: "PAGE .gm-all", root: ".widget-sheet" },
  "sheet-call": { scene: { game: true }, device: [], wide: [], open: "PAGE button.gm-people", root: ".widget-sheet" },
  "sheet-game": { scene: { game: true }, device: [["game", 0, 0, 6, 4]], open: ".game-now", root: ".widget-sheet", wide: [["game", 0, 0, 6, 4]] },
};
if (env("CARDS")) for (const where of on) for (const name of listed("SCENES") ?? Object.keys(boards)) {
  const board = boards[name], device = devices[where], [across1, down] = device ? [device.width, device.height] : where.split("x").map(Number), cards = device ? (across1 > down ? board?.wide : board?.device) : down > across1 ? board?.tall : board?.pc, view = !!board?.open?.startsWith("PAGE ");
  if (!cards) continue;
  test(`${name} ${where}`, async () => {
    const { page, errors, close } = device ? await openDevice(browser, device, look, board.scene, {}, view ? {} : { cards, view: false }) : await openPc(browser, across1, down, look, board.scene, view ? {} : { cards, page: false });
    const title = label(name, where);
    if (name === "cards-hardware") await page.waitForTimeout(9000);
    for (const tap of [board.open?.replace("PAGE ", ""), board.then]) if (tap) { await page.locator(tap).first().evaluate((el) => { (el as HTMLElement).click(); }); await page.waitForTimeout(1500); }
    if (board.settings) {
      await page.evaluate(() => (window as unknown as { __showcaseHotkey: (action: string) => void }).__showcaseHotkey("settings")).catch(() => undefined);
      if (!await page.locator(".settings-dialog, .dialog").count()) await page.locator(".deck-dock button").nth(4).evaluate((el) => { (el as HTMLElement).click(); });
      await page.waitForTimeout(1500);
      // (A wide window has the areas at the left, and the tabs of the open one above.)
      if (!await page.getByRole("button", { name: board.settings }).or(page.getByRole("tab", { name: board.settings })).count()) { await page.locator(".dialog").getByRole("button", { name: "Dashboard", exact: true }).first().evaluate((el) => { (el as HTMLElement).click(); }); await page.waitForTimeout(900); }
      const area = page.getByRole("button", { name: board.settings }).or(page.getByRole("tab", { name: board.settings })).first();
      if (await area.count()) { await area.evaluate((el) => { (el as HTMLElement).click(); }); await page.waitForTimeout(1200); }
    }
    await page.screenshot({ path: path.join(out, `${title}.png`) });
    await page.evaluate(() => document.querySelectorAll<HTMLElement>(".dashboard .widget").forEach((card, i) => { card.dataset.check = String(i); }));
    for (const root of board.root ? [board.root] : cards.map((_, i) => `[data-check="${i}"]`)) found.push(...(await page.evaluate(wrong, root)).map((issue) => `${title} ${root.slice(0, 40)}: ${issue}`));
    found.push(...errors.map((error) => `${title}: ERROR ${error}`));
    await close();
    expect(errors, title).toEqual([]);
  });
}

/* ---- turned while something is open ---- */
interface Turn { name: string; where: string; scene: Scene; tap?: string; stays: string; type?: [field: string, text: string] }
const turns: Turn[] = [
  { name: "page", where: "small", scene: { game: true }, stays: ".gm-mega" }, { name: "page-idle", where: "small", scene: { game: false }, stays: ".gm-last" }, { name: "page", where: "tablet", scene: { game: true }, stays: ".gm-mega" },
  { name: "sheet-hardware", where: "small", scene: { game: true }, tap: ".gm-part", stays: ".widget-sheet .hw-detail" }, { name: "sheet-call", where: "small", scene: { game: true }, tap: "button.gm-people", stays: ".widget-sheet" },
  { name: "sheet-games", where: "small", scene: { game: false }, tap: ".gm-all", stays: ".widget-sheet .gm-games" }, { name: "sheet-hardware", where: "tablet-up", scene: { game: true }, tap: ".gm-part", stays: ".widget-sheet .hw-detail" },
  { name: "page", where: "1280x800", scene: { game: true }, stays: ".gm-mega" }, { name: "page-idle", where: "800x480", scene: { game: false }, stays: ".gm-last" },
  { name: "window-library", where: "800x480", scene: { game: true }, tap: ".gm-open", stays: ".dialog .library-list", type: [".dialog input[type=search]", "tide"] }, { name: "window-hardware", where: "1024x600", scene: { game: true }, tap: ".gm-part", stays: ".dialog .hw-detail" },
  { name: "window-permit", where: "480x800", scene: { game: true, fps: "locked" }, tap: ".gm-allow", stays: ".dialog" },
];
if (env("TURNS")) for (const { name, where, scene, tap, stays, type } of turns) test(`turn ${name} ${where}`, async () => {
  const device = devices[where], [width, height] = device ? [device.width, device.height] : where.split("x").map(Number), title = label("turn", name, where);
  const { page, errors, close } = device ? await openDevice(browser, device, look, scene) : await openPc(browser, width, height, look, scene);
  if (tap) { await page.locator(tap).first().evaluate((el) => { (el as HTMLElement).click(); }); await page.waitForTimeout(1300); }
  if (type) { await page.locator(type[0]).fill(type[1]); await page.waitForTimeout(400); }
  const read = () => page.evaluate((sel) => { const e = document.querySelector<HTMLElement>(sel); return e && { text: e.innerText.replace(/\d+/g, "0").replace(/\s+/g, " ").slice(0, 60), shown: e.checkVisibility() }; }, stays);
  const before = await read();
  await page.screenshot({ path: path.join(out, `${title}-1.png`) });
  await page.setViewportSize({ width: height, height: width });
  await page.waitForTimeout(1300);
  await page.screenshot({ path: path.join(out, `${title}-2.png`) });
  const after = await read(), top = await page.evaluate(() => (document.querySelector(".dialog, .widget-sheet") ? ".dialog, .widget-sheet" : ".gaming-page"));
  if (!before || !after?.shown || before.text.slice(0, 24) !== after.text.slice(0, 24)) found.push(`${title}: lost by turning: ${JSON.stringify([before, after])}`);
  if (type && await page.locator(type[0]).inputValue() !== type[1]) found.push(`${title}: what was typed is gone`);
  // Nothing keeps the old size: what is on top lies inside the screen, and the page's own numbers are those of a fresh one.
  found.push(...await page.evaluate(({ top, title }) => { const r = [...document.querySelectorAll<HTMLElement>(top)].at(-1)!.getBoundingClientRect(); return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ? [`${title}: outside the turned screen: ${Math.round(r.left)} ${Math.round(r.top)} ${Math.round(r.right)} ${Math.round(r.bottom)}`] : []; }, { top, title }));
  if (!tap) found.push(...(await page.evaluate(wrong, root)).map((issue) => `${title} turned: ${issue}`));
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(1000);
  const back = await read();
  if (back?.text !== before?.text) found.push(`${title}: turned back it is another: ${JSON.stringify([before, back])}`);
  found.push(...errors.map((error) => `${title}: ERROR ${error}`));
  await close();
  expect(errors, title).toEqual([]);
});

/** What the page costs while a game runs, over the PC's updates (one every two seconds): layouts, style passes, script and the area that
 * is painted anew (the paint events of the browser's own trace). */
async function cost(page: Page, seconds: number) {
  const cdp = await page.context().newCDPSession(page), all = await browser.newBrowserCDPSession();
  await cdp.send("Performance.enable");
  const read = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]));
  let area = 0, paints = 0;
  all.on("Tracing.dataCollected", ({ value }) => { for (const { name, args } of value as unknown as { name: string; args?: { data?: { clip?: number[] } } }[]) if (name === "Paint" && args?.data?.clip) { const [x, y, , , right, bottom] = args.data.clip; paints++; area += Math.max(0, right - x) * Math.max(0, bottom - y); } });
  await page.waitForTimeout(4000);
  const before = await read();
  await all.send("Tracing.start", { traceConfig: { includedCategories: ["devtools.timeline"] }, transferMode: "ReportEvents" });
  await page.waitForTimeout(seconds * 1000);
  const after = await read(), done = new Promise((finished) => all.once("Tracing.tracingComplete", finished)), per = (name: string, factor = 1) => Math.round((after[name] - before[name]) / seconds * factor * 100) / 100;
  await all.send("Tracing.end");
  await done;
  return { layoutsPerSecond: per("LayoutCount"), stylesPerSecond: per("RecalcStyleCount"), layoutMs: per("LayoutDuration", 1000), styleMs: per("RecalcStyleDuration", 1000), scriptMs: per("ScriptDuration", 1000), taskMs: per("TaskDuration", 1000), paintsPerSecond: Math.round(paints / seconds * 100) / 100, paintedMegapixelsPerSecond: Math.round(area / seconds / 1e4) / 100, nodes: after.Nodes };
}
if (env("COST")) for (const name of listed("SCENES") ?? ["call", "alone"]) test(`cost ${name}`, async () => {
  const { page, close } = await openPc(browser, 1280, 800, look, scenes[name], { island: false }), file = path.join(out, "cost.json");
  const result = await cost(page, Number(env("SECONDS")) || 40), all = JSON.parse(await fs.readFile(file, "utf8").catch(() => "{}"));
  all[`${env("COST")} ${name}`] = result;
  await fs.writeFile(file, JSON.stringify(all, null, 1));
  await close();
});

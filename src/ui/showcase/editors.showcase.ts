// The editors of own widgets and of shortcuts on the real interface (dist) in Edge, the engine of WebView2, with invented demo data (shim.ts
// answers every command, nothing reaches a PC): pictures of every state, and a check of each one: nothing cut, every target
// large enough, nothing scrolls sideways, no German left in English.
//
// Run (after "npm run build"): npx playwright test -c playwright.showcase.config.ts editors
//   EMBERDECK_EDITORS_OUT      folder of the pictures (default artifacts/qa/editors)
//   EMBERDECK_EDITORS_SIZES    windows, e.g. 1540x720,800x480 (default all)      EMBERDECK_EDITORS_STATES   states by name
//   EMBERDECK_EDITORS_LANG de|en, _TEXT 0.8…1.4, _DESIGN classic|glass, _THEME id, _SCHEME dark|light, _CONTRAST 1, _SCALE 1|2
import { chromium, expect, test, type Browser, type CDPSession, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { area, cardOf, edit, hold, layer, letGo, middle, open, part, type Look } from "./editorRig";
import { setLanguage } from "../src/i18n";

const env = (name: string) => process.env[`EMBERDECK_EDITORS_${name}`], listed = (name: string) => env(name)?.split(",").map((s) => s.trim()).filter(Boolean);
const out = path.resolve(env("OUT") ?? "../../artifacts/qa/editors");
const style: Look = { lang: env("LANG") === "en" ? "en" : "de", text: Number(env("TEXT")) || 1, scale: Number(env("SCALE")) || 1, design: env("DESIGN") === "glass" ? "glass" : "classic", theme: env("THEME"), scheme: env("SCHEME") as Look["scheme"], contrast: !!env("CONTRAST") };
const sizes = listed("SIZES") ?? ["800x480", "1024x600", "1280x720", "1540x720", "1920x480", "1920x1080", "600x1024", "720x1280"], only = listed("STATES");
setLanguage(style.lang);
const de = style.lang === "de";

let browser: Browser;
const found: string[] = [];
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); await fs.mkdir(out, { recursive: true }); });
test.afterAll(async () => { await fs.writeFile(path.join(out, "findings.txt"), found.join("\n") + "\n"); await browser?.close(); });

/** Everything wrong with what is on the screen now. Runs in the page. */
function look() {
  const issues: string[] = [], root = document.querySelector<HTMLElement>(".we-layer");
  if (!root) return ["no editor"];
  const name = (e: Element) => `${e.tagName.toLowerCase()}.${(e.getAttribute("class") ?? "").split(" ")[0]} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40)}"`, card = (e: Element) => !!e.closest(".we-picture, .we-template-card, .we-look-picture, .sr-only");
  const seen = (e: Element) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || !e.checkVisibility({ visibilityProperty: true })) return false; for (let p = e.parentElement; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll|hidden/.test(s.overflowY)) { const c = p.getBoundingClientRect(); if (r.bottom <= c.top + 2 || r.top >= c.bottom - 2) return false; } } return true; };
  for (const e of root.querySelectorAll<HTMLElement>("button, input, select, summary, label.we-swatch")) {
    if (card(e) || !seen(e) || e.matches("[data-part].we-part, input[type=color], input[role=switch]")) continue;
    const r = e.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 43.5) issues.push(`target ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`);
    // The steps chosen so far go on to the newest: the first ones lie out of sight then, as in any list.
    if (e.closest(".we-strip ol")) continue;
    if (r.right > innerWidth + 1 || r.left < -1 || (r.bottom > innerHeight + 1 && !e.closest(".we-list, .we-body, .we-areas, .we-hidden"))) issues.push(`outside: ${name(e)}`);
  }
  for (const e of root.querySelectorAll<HTMLElement>("h1, h2, h3, h4, p, span, strong, small, b, output, button, summary")) {
    if (card(e) || !seen(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
    const s = getComputedStyle(e), font = parseFloat(s.fontSize);
    if (font < 11.9) issues.push(`text ${font}px: ${name(e)}`);
    if (e.scrollWidth > e.clientWidth + 1 && s.display !== "inline" && !e.matches("small, .we-chip")) issues.push(`cut across: ${name(e)}`);
    if (e.scrollHeight > e.clientHeight + 3 && /hidden|clip/.test(s.overflowY) && !e.matches("small")) issues.push(`cut below: ${name(e)}`);
    const range = document.createRange(), around = e.closest("button, .we-left, .we-plate, .we-head, .we-ghost-tile");
    if (!around) continue;
    const box = around.getBoundingClientRect();
    // A word that goes on in the next line.
    for (const node of e.childNodes) if (node.nodeType === 3) for (const word of node.textContent!.matchAll(/[\p{L}\d]{2,}/gu)) {
      range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
      if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) issues.push(`broken word ${word[0]}: ${name(e)}`);
    }
    range.selectNodeContents(e);
    const r = range.getBoundingClientRect();
    if (!e.matches("small, .we-chip, .we-tile-name") && (r.right > box.right + 1 || r.left < box.left - 1)) issues.push(`sticks out: ${name(e)}`);
  }
  // What a field says while it is empty, and that a value is missing, stand there whole.
  const pen = document.createElement("canvas").getContext("2d")!;
  // (offsetWidth: the clientWidth of a text field is without its margins in Edge.)
  for (const e of root.querySelectorAll<HTMLInputElement>("input[placeholder]")) { if (!seen(e) || e.value) continue; const s = getComputedStyle(e); pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; if (pen.measureText(e.placeholder).width > e.offsetWidth - [s.paddingLeft, s.paddingRight, s.borderLeftWidth, s.borderRightWidth].reduce((sum, side) => sum + parseFloat(side), 0) + 1) issues.push(`hint cut: "${e.placeholder}"`); }
  for (const e of root.querySelectorAll<HTMLElement>(".we-tile > small")) if (seen(e) && /^(kein Wert|no value|An|Aus|On|Off)$/.test(e.textContent ?? "") && e.scrollWidth > e.clientWidth + 1) issues.push(`line cut: ${name(e.parentElement!)}`);
  for (const e of root.querySelectorAll<HTMLElement>(".we-list, .we-body, .we-areas")) if (e.scrollWidth > e.clientWidth + 1) issues.push(`scrolls sideways: ${name(e)}`);
  const plate = root.querySelector(".we-plate")?.getBoundingClientRect(), wanted = root.querySelector(".we-card")?.getBoundingClientRect();
  if (plate && wanted && (wanted.right > plate.right + 1 || wanted.left < plate.left - 1 || wanted.bottom > plate.bottom + 1)) issues.push("the card is larger than its place");
  // Letters on the lifted card, as large as they are drawn there. "≥": what a card far wider than the window cannot keep.
  if (plate && wanted) { let least = 99; for (const e of root.querySelectorAll<HTMLElement>(".we-picture *")) if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && e.checkVisibility()) least = Math.min(least, parseFloat(getComputedStyle(e).fontSize) * e.getBoundingClientRect().height / (e.offsetHeight || 1)); if (least < 11.9) issues.push(`letters on the card ${least.toFixed(1)}px`); }
  if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) issues.push("the page scrolls");
  return [...new Set(issues)];
}

type State = (at: { page: Page; cdp: CDPSession }) => Promise<void>;
const tile = (page: Page, id: string) => page.locator(`[data-tile="${id}"]`).first().click(), settled = (page: Page) => page.waitForTimeout(350), fold = (page: Page) => page.locator(".we-fold > summary").last().click(), bottom = (page: Page) => page.locator(".we-body").evaluate((el) => { el.scrollTop = 9999; });
const cog = (page: Page) => page.locator(".we-head > .we-icon[aria-pressed]").click();
/** The same for a card of shortcuts. */
const ofShortcuts: Record<string, State> = {
  "s1-apps": async ({ page }) => { await area(page, 0); },
  "s2-open": async ({ page }) => { await area(page, 1); },
  "s3-open-end": async ({ page }) => { await area(page, 1); await page.locator(".we-list").evaluate((el) => { el.scrollTop = 9999; }); },
  "s4-keys": async ({ page }) => { await area(page, 2); },
  "s5-own-keys": async ({ page }) => { await area(page, 2); await tile(page, "pick:keys"); await page.locator(".we-keys button").first().click(); await page.locator('.we-pad[data-group="letters"] button').first().click(); await settled(page); },
  "s6-capture": async ({ page }) => { await area(page, 3); },
  "s7-pc": async ({ page }) => { await area(page, 4); },
  "s8-pc-end": async ({ page }) => { await area(page, 4); await page.locator(".we-list").evaluate((el) => { el.scrollTop = 9999; }); },
  "s9-several": async ({ page }) => { await area(page, 5); },
  "s10-address": async ({ page }) => { await area(page, 1); await tile(page, "pick:url"); },
  "s11-text": async ({ page }) => { await area(page, 2); await tile(page, "pick:text"); },
  "s12-search": async ({ page }) => { await page.locator(".we-search input").fill(de ? "lautstärke" : "volume"); },
  "s13-program": async ({ page }) => { await part(page, "s-browser"); await settled(page); },
  "s14-program-more": async ({ page }) => { await part(page, "s-browser"); await fold(page); await bottom(page); },
  "s15-symbols": async ({ page }) => { await part(page, "s-mic"); await page.locator(".we-sign").click(); },
  "s16-steps": async ({ page }) => { await part(page, "s-evening"); await settled(page); },
  "s17-step-open": async ({ page }) => { await part(page, "s-evening"); await page.locator('[data-swap="step-3"]').click(); await settled(page); },
  "s18-steps-end": async ({ page }) => { await part(page, "s-evening"); await fold(page); await bottom(page); },
  "s19-one-more": async ({ page }) => { await part(page, "s-evening"); await page.locator(".we-next").click(); await settled(page); },
  "s20-other-thing": async ({ page }) => { await part(page, "s-news"); await page.locator('[data-swap="step-0"]').click(); await settled(page); },
  "s21-lock": async ({ page }) => { await part(page, "s-lock"); await settled(page); },
  "s22-card": async ({ page }) => { await cog(page); },
  "s23-programs": async ({ page }) => { await cog(page); await page.locator('.we-detail input[role="switch"]').last().click(); await settled(page); await page.locator(".we-detail .we-next").click(); await settled(page); },
  "s24-page": async ({ page }) => { await cog(page); await page.locator(".we-detail .we-next").click(); await page.locator(".we-list [data-tile]").first().click(); await page.waitForTimeout(700); },
};
/** In the order a person sees them; each begins with the editor open on its shelf, and leaves it again so. */
const states: Record<string, State> = {
  "1-values": async ({ page }) => { await area(page, 1); },
  "2-templates": async ({ page }) => { await area(page, 0); await page.waitForTimeout(900); },
  "3-internet": async ({ page }) => { await area(page, 2); },
  "4-music": async ({ page }) => { await area(page, 3); },
  "5-time": async ({ page }) => { await area(page, 4); },
  "6-buttons": async ({ page }) => { await area(page, 5); },
  "7-part": async ({ page }) => { await part(page, "cpu"); await page.waitForTimeout(300); },
  "8-part-more": async ({ page }) => { await part(page, "cpu"); await page.locator(".we-fold > summary").last().click(); await page.locator(".we-body").evaluate((el) => { el.scrollTop = 300; }); },
  "9-button": async ({ page }) => { await part(page, "mic"); },
  "10-button-symbols": async ({ page }) => { await part(page, "mic"); await page.locator(".we-sign").click(); },
  "11-other-value": async ({ page }) => { await part(page, "cpu"); await page.locator(".we-fold > summary").last().click(); await page.locator(".we-chosen").first().click(); },
  "12-search": async ({ page }) => { await page.locator(".we-search input").fill(de ? "temperatur" : "temperature"); },
  "13-search-nothing": async ({ page }) => { await page.locator(".we-search input").fill("xyzzyq"); },
  "14-whole": async ({ page }) => { await page.locator(".we-head > .we-icon[aria-pressed]").click(); },
  "15-address": async ({ page }) => { await page.locator(".we-search input").fill(de ? "webseite" : "web page"); await page.locator(".we-tile").first().click(); },
  "21-apps": async ({ page }) => { await area(page, 5); await tile(page, "more:apps"); await settled(page); },
  "22-pc": async ({ page }) => { await area(page, 5); await tile(page, "more:pc"); await settled(page); },
  "23-one-more": async ({ page }) => { await part(page, "mic"); await page.locator('[data-swap="action:next"]').click(); await settled(page); },
  "16-try-template": async ({ page }) => { await area(page, 0); await page.waitForTimeout(500); await page.locator(".we-template").nth(3).click(); await page.waitForTimeout(400); },
};
async function rest(page: Page) {
  for (let i = 0; i < 6; i++) { if (!(await page.locator(".we-detail, .we-instead, .we-trial, .we-form").count()) && !(await page.locator(".we-search input").inputValue().catch(() => ""))) break; await page.keyboard.press("Escape"); await page.waitForTimeout(60); }
  await expect(layer(page)).toBeVisible();
}

for (const size of sizes) test(`every state at ${size}`, async () => {
  const [width, height] = size.split("x").map(Number), at = await open(browser, width, height, style), { page, cdp } = at;
  const shot = async (name: string) => {
    await page.waitForTimeout(150);
    for (const issue of await page.evaluate(look)) found.push(`${size} ${name}: ${issue}`);
    if (!de) { const left = await page.evaluate(() => /[äöüß]/.exec(document.querySelector(".we-layer")?.textContent ?? "")?.input.match(/.{0,20}[äöüß].{0,20}/)?.[0] ?? ""); if (left) found.push(`${size} ${name}: German left: ${left}`); }
    await page.screenshot({ path: path.join(out, `${size}-${name}.png`) });
  };
  if (!only || only.includes("0-dashboard")) await page.screenshot({ path: path.join(out, `${size}-0-dashboard.png`) });
  await edit(page);
  await expect(layer(page)).toBeVisible();
  await page.waitForTimeout(700);
  const every = async (all: Record<string, State>) => { for (const [name, state] of Object.entries(all)) {
    if (only && !only.includes(name)) continue;
    await state(at);
    await shot(name);
    await rest(page);
  } };
  await every(states);
  if (!only || only.includes("17-carry")) {
    await area(page, 2);
    await page.waitForTimeout(150);
    await hold(cdp, await middle(page, '[data-tile="network:ping"]'), await middle(page, '[data-part="ram"]'));
    if (!(await page.locator(".we-ghost").count())) found.push(`${size} 17-carry: the finger lost what it held`);
    await shot("17-carry");
    await letGo(cdp);
    await page.waitForTimeout(400);
    await hold(cdp, await middle(page, '[data-part="gpu"]'), await middle(page, ".we-list"));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: (await middle(page, ".we-bin"))[0], y: (await middle(page, ".we-bin"))[1], id: 1 }] });
    await page.waitForTimeout(200);
    await shot("18-bin");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await page.waitForTimeout(200);
  }
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  if (!only || only.includes("19-after")) await page.screenshot({ path: path.join(out, `${size}-19-after.png`) });
  if (!only || only.some((name) => name in ofShortcuts)) {
    await edit(page, "demo-shortcuts");
    await expect(layer(page)).toBeVisible();
    await page.waitForTimeout(900);
    await every(ofShortcuts);
    await page.locator(".we-done").click();
    await expect(layer(page)).toHaveCount(0);
  }
  expect(at.errors).toEqual([]);
  await at.close();
  // Cards of other shapes: small, tall, a strip over the whole width, the whole page.
  const tall = height > width;
  for (const [name, cols, rows] of tall ? [["small", 5, 4], ["tall", 6, 14], ["strip", 12, 4], ["whole", 12, 24]] as const : [["small", 4, 4], ["tall", 6, 12], ["strip", 24, 4], ["whole", 24, 12]] as const) {
    if (only && !only.includes(`20-${name}`)) continue;
    const other = await open(browser, width, height, style, cardOf(style, tall, cols, rows));
    await edit(other.page);
    await expect(layer(other.page)).toBeVisible();
    await other.page.waitForTimeout(600);
    for (const issue of await other.page.evaluate(look)) found.push(`${size} 20-${name}: ${issue}`);
    await other.page.screenshot({ path: path.join(out, `${size}-20-${name}.png`) });
    await other.close();
  }
});

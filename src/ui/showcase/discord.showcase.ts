// Every Discord place side by side, for looking at it: the view page, the window, the cards of the PC, and the page, the cards and
// the menu of a phone and a tablet, with invented people (demo-discord.ts) in the built interface (dist). No host, nothing
// reaches the real Discord. Pictures go to artifacts/qa/discord. Each one is checked for parts that are cut off or lie over each
// other, buttons too small for a finger, a page wider than its screen and what the interface reported as an error.
//
//   npm run build && npx playwright test --config playwright.showcase.config.ts discord
//   (EMBERDECK_DISCORD_SCENES=page,phone … only some of them)
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import type { DiscordScene, Round } from "./demo-discord";
import { openDevice, openPanel, showDevicePage, showPage, type DeviceOptions, type PanelOptions } from "./discordRig";
import type { Look } from "./editorRig";

const out = path.resolve("../../artifacts/qa/discord"), only = process.env.EMBERDECK_DISCORD_SCENES?.split(",").map((name) => new RegExp(name));
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); await fs.mkdir(out, { recursive: true }); });
test.afterAll(async () => { await browser?.close(); });

/** Runs in the page: what is wrong with `root` and everything in it. */
function look(root: string, device: boolean): string[] {
  const issues: string[] = [], boxes = [...document.querySelectorAll<HTMLElement>(root)], name = (e: Element) => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40)}"`;
  if (!boxes.length) return [`nothing at ${root}`];
  if (document.documentElement.scrollWidth > innerWidth + 1) issues.push(`the page is ${document.documentElement.scrollWidth} px wide`);
  for (const box of boxes) {
    const all = [...box.querySelectorAll<HTMLElement>("*")].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest(".sr-only, .fader-bubble, .surface-decor, .mixer-board, .mixer-direct") && e.getBoundingClientRect().width > 1);
    const clips = (e: Element) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return true; return false; };
    for (const e of all) {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e), own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      // (A long name is the fader's own business: whole words, the last one ended with "…".)
      if (own && !clips(e) && !e.matches(".fader-word:not(:first-child > *)")) {
        const range = document.createRange(); range.selectNodeContents(e);
        for (const line of range.getClientRects()) for (let p: Element | null = e; p && p !== document.body; p = p.parentElement) {
          const c = p.getBoundingClientRect(), cs = getComputedStyle(p);
          // (The line's box is higher than its letters: a fifth of it may be cut.)
          if (/hidden|clip/.test(cs.overflowY) && (line.bottom - line.height * .2 > c.bottom + .5 || line.top + line.height * .2 < c.top - .5)) { issues.push(`cut: ${name(e)} in ${name(p)}`); break; }
        }
        if (parseFloat(s.fontSize) < (device ? 11.9 : 11.9)) issues.push(`letters of ${s.fontSize}: ${name(e)}`);
      }
      if (e.matches("button, [role=slider]") && !e.closest(".fader > .level-bar, .info-cover, .widget-title-bar, .mix-card") && !e.matches(".info-cover, .hint-chip") && (r.width < 43.5 || r.height < 43.5)) issues.push(`a finger misses ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`);
    }
    const targets = all.filter((e) => e.matches("button:not(.info-cover, .level-tap, .tucked), .fader") && !clips(e));
    for (let i = 0; i < targets.length; i++) for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i], b = targets[j];
      if (a.contains(b) || b.contains(a)) continue;
      const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(), w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (w > 1.5 && h > 1.5) issues.push(`${name(a)} lies over ${name(b)}`);
    }
  }
  return [...new Set(issues)];
}
const german = /[äöüß]|\b(und|ist|der|die|das|nicht|Kein|Kanal|Mikro|Stumm|spricht|Alle|Andere|weitere)\b/;
async function done(page: Page, errors: string[], name: string, root: string, lang: Look["lang"], device: boolean) {
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  const issues = await page.evaluate(([code, root, device]) => (new Function(`return (${code})(${JSON.stringify(root)}, ${device})`))() as string[], [look.toString(), root, String(device)]);
  if (lang === "en") issues.push(...(await page.evaluate((root) => [...document.querySelectorAll<HTMLElement>(root)].flatMap((e) => e.innerText.split("\n")), root)).filter((line) => german.test(line)).map((line) => `German: ${line}`));
  expect([...issues, ...errors], name).toEqual([]);
}

const de: Look = { lang: "de" }, sharp = { ...de, scale: 2 }, scene = (round: Round, more: Partial<DiscordScene> = {}): DiscordScene => ({ round, de: true, ...more });
type Size = [number, number];
const sizes: Record<string, Size> = { "1280x800": [1280, 800], "1280x720": [1280, 720], "1024x600": [1024, 600], "800x480": [800, 480], "1920x1080": [1920, 1080], "1920x480": [1920, 480], "600x1024": [600, 1024], "480x800": [480, 800], "800x1280": [800, 1280], "480x1920": [480, 1920] };
/** The panels that stand upright. */
const upright = ["480x800", "600x1024", "800x1280", "480x1920"];

/* ---------------- the PC's page ---------------- */
const page = (name: string, size: Size, look: Look, what: DiscordScene, then?: (page: Page) => Promise<unknown>, options: PanelOptions = {}) => { if (!only || only.some((one) => one.test(`page-${name}`))) test(`page-${name}`, async () => {
  const { page, errors, close } = await openPanel(browser, size, look, { ...what, de: look.lang === "de" }, options);
  try {
    await showPage(page, look); await then?.(page); await done(page, errors, `page-${name}`, ".discord-page", look.lang, false);
    // Whatever the size and the text: the mixer has the microphone.
    if (await page.locator(".dp-mix").count()) await expect(page.locator(".dp-mix .kind-input"), `page-${name}: the microphone in the mixer`).toHaveCount(1);
  } finally { await close(); }
}); };
/** A tap on somebody: muted for you, or heard again. */
const tap = (who: string) => (page: Page) => page.locator(".dc-person", { has: page.getByText(who, { exact: true }) }).getByRole("button").click().then(() => page.waitForTimeout(300));
page("call", sizes["1280x800"], sharp, scene("four"));
page("tap", sizes["1280x800"], sharp, scene("four"), tap("Alex"));
page("twelve", sizes["1280x800"], sharp, scene("twelve"));
page("free", sizes["1280x800"], sharp, scene("free"));
page("off", sizes["1280x800"], sharp, scene("off"));
page("muted", sizes["1280x800"], sharp, scene("four", { mic: "discord" }));
page("muted-windows", sizes["1280x800"], de, scene("four", { mic: "windows" }));
page("deaf", sizes["1280x800"], de, scene("four", { mic: "deaf" }));
/** Choosing another text channel: the quick ones with their stars, and a server's. */
page("texts-choose", sizes["1280x800"], sharp, scene("four"), async (page) => { await page.locator(".discord-text-open").click(); await page.waitForTimeout(400); await page.locator(".discord-servers button").first().click(); await page.waitForTimeout(400); });
page("silent", sizes["1280x800"], de, scene("four", { silent: true }));
page("free-silent", sizes["1280x800"], de, scene("free", { silent: true }));
page("empty", sizes["1280x800"], de, scene("free", { empty: true }));
page("plain", sizes["1280x800"], de, scene("four"), undefined, { texts: false });
page("alone", sizes["1280x800"], de, scene("four", { alone: true }));
// A server with thirty voice channels: as it opens, and further down after its turn has come.
page("large", sizes["1280x800"], de, scene("four", { large: true }));
page("large-down", sizes["1280x800"], de, scene("four", { large: true }), async (page) => { await page.locator(".dc-tree > div").evaluate((list) => { list.scrollTop = 620; }); await page.waitForTimeout(400); });
page("large-later", sizes["1280x800"], de, scene("four", { large: true }), async (page) => { await page.locator(".dc-tree > div").evaluate((list) => { list.scrollTop = 620; }); await page.waitForTimeout(23_000); });
for (const round of ["one", "two", "seven", "full", "thirty", "long"] as const) page(round, sizes["1280x800"], de, scene(round));
for (const size of Object.keys(sizes).slice(1)) {
  for (const round of ["four", "twelve", "full", "free", "off", "long"] as const) page(`${round}-${size}`, sizes[size], de, scene(round));
  page(`plain-${size}`, sizes[size], de, scene("four"), undefined, { texts: false });
}
for (const round of ["four", "free", "off"] as const) {
  page(`${round}-light`, sizes["1280x800"], { ...de, scheme: "light" }, scene(round, { mic: round === "four" ? "discord" : undefined }));
  page(`${round}-glass`, sizes["1280x800"], { ...de, design: "glass" }, scene(round));
  page(`${round}-glass-light`, sizes["1280x800"], { ...de, design: "glass", scheme: "light" }, scene(round));
  page(`${round}-en`, sizes["1280x800"], { lang: "en" }, scene(round));
  page(`${round}-contrast`, sizes["1280x800"], { ...de, contrast: true }, scene(round));
  for (const text of [.8, 1.4]) for (const size of ["1280x800", "800x480", "1920x480"]) page(`${round}-text${text * 100}-${size}`, sizes[size], { ...de, text }, scene(round));
}

/** The channels and the chat, where the page has them behind a tab. */
const behind = (name: RegExp) => async (page: Page) => { const tab = page.locator(".discord-page").getByRole("tab", { name }); if (await tab.count()) { await tab.click(); await page.waitForTimeout(500); } };
for (const size of ["480x800", "800x480"]) { page(`texts-${size}`, sizes[size], de, scene("four"), behind(/^Chat/)); page(`channels-${size}`, sizes[size], de, scene("four"), behind(/^Kanäle/)); page(`texts-off-${size}`, sizes[size], de, scene("four"), behind(/^Chat/), { texts: false }); }
page("plain-text140", sizes["1280x800"], { ...de, text: 1.4 }, scene("four"), undefined, { texts: false });
for (const size of upright) page(`four-text140-${size}`, sizes[size], { ...de, text: 1.4 }, scene("four"));

/* ---------------- the PC's window ---------------- */
const window_ = (name: string, size: Size, look: Look, what: DiscordScene, then?: (page: Page) => Promise<unknown>, panel = "discord") => { if (!only || only.some((one) => one.test(`window-${name}`))) test(`window-${name}`, async () => {
  const { page, errors, close } = await openPanel(browser, size, look, { ...what, de: look.lang === "de" });
  try {
    await showPage(page, look);
    if (panel === "discord-stream") await page.locator(".dc-stream").click();
    else if (what.round === "off") test.skip(true, "without a connection nothing on the page opens the window");
    else {
      const tab = page.locator(".discord-page").getByRole("tab", { name: look.lang === "de" ? /^Kanäle/ : /^Channels/ });
      if (await tab.count()) await tab.click();
      await page.locator(".dc-all[aria-haspopup]").first().click();
    }
    await page.waitForSelector(".dc-window"); await page.waitForTimeout(700); await then?.(page);
    await done(page, errors, `window-${name}`, ".dc-window", look.lang, false);
  } finally { await close(); }
}); };
const open = (server: string) => (page: Page) => page.locator(".dc-win-side").getByRole("button", { name: server, exact: true }).click().then(() => page.waitForTimeout(400));
window_("call", sizes["1280x800"], sharp, scene("four"));
window_("server", sizes["1280x800"], sharp, scene("four"), open("Lantern Woods"));
window_("texts", sizes["1280x800"], de, scene("four"), (page) => page.getByRole("dialog").getByRole("tab", { name: "Chat" }).click().then(() => page.waitForTimeout(500)));
window_("streams", sizes["1280x800"], de, scene("four"), (page) => page.getByRole("dialog").getByRole("tab", { name: "Stream" }).click().then(() => page.waitForTimeout(300)));
window_("stream", sizes["1280x800"], sharp, scene("four"), undefined, "discord-stream");
window_("free", sizes["1280x800"], sharp, scene("free"));
window_("twelve", sizes["1280x800"], de, scene("twelve"));
/** A part behind its tab, where the window shows one at a time. */
const part = (name: string) => async (page: Page) => { const tab = page.getByRole("dialog").getByRole("tab", { name }); if (await tab.count()) { await tab.click(); await page.waitForTimeout(500); } };
for (const size of ["1024x600", "800x480", "1920x1080", "1920x480", ...upright]) {
  window_(`call-${size}`, sizes[size], de, scene("four"), part("Sprachkanal"));
  window_(`server-${size}`, sizes[size], de, scene("four"), open("Lantern Woods"));
  window_(`texts-${size}`, sizes[size], de, scene("four"), part("Chat"));
  window_(`streams-${size}`, sizes[size], de, scene("four"), part("Stream"));
  window_(`free-${size}`, sizes[size], de, scene("free"), part("Discord"));
  window_(`stream-${size}`, sizes[size], de, scene("four"), undefined, "discord-stream");
}
window_("call-light", sizes["1280x800"], { ...de, scheme: "light" }, scene("four"));
window_("call-glass", sizes["1280x800"], { ...de, design: "glass" }, scene("four"));
window_("call-en", sizes["1280x800"], { lang: "en" }, scene("four"));
window_("call-text140", sizes["1280x800"], { ...de, text: 1.4 }, scene("four"));

/* ---------------- the PC's cards ---------------- */
/** From the size of half a page down to the smallest there is. */
const large: NonNullable<PanelOptions["cards"]> = [["discord", 0, 0, 9, 8], ["discord", 9, 0, 8, 6], ["discord", 17, 0, 7, 5], ["discord", 0, 8, 9, 4], ["discord", 9, 6, 8, 6], ["discord", 17, 5, 7, 4]];
const small: typeof large = [["discord", 0, 0, 24, 4], ["discord", 0, 4, 12, 8], ["discord", 12, 4, 12, 4], ["discord", 12, 8, 6, 4], ["discord", 18, 8, 6, 4]];
const cardsOn = (name: string, size: Size, look: Look, what: DiscordScene, cards = large) => { if (!only || only.some((one) => one.test(`cards-${name}`))) test(`cards-${name}`, async () => {
  const { page, errors, close } = await openPanel(browser, size, look, { ...what, de: look.lang === "de" }, { cards });
  try { await page.waitForTimeout(900); await done(page, errors, `cards-${name}`, '[gs-id^="demo-discord"]', look.lang, false); } finally { await close(); }
}); };
for (const round of ["four", "free", "off", "twelve", "long"] as const) cardsOn(round, sizes["1280x800"], ["four", "free"].includes(round) ? sharp : de, scene(round));
for (const round of ["four", "free"] as const) {
  for (const size of ["1024x600", "800x480", "1920x1080"]) cardsOn(`${round}-${size}`, sizes[size], de, scene(round));
  for (const size of ["1280x800", "800x480"]) cardsOn(`${round}-small-${size}`, sizes[size], de, scene(round), small);
  cardsOn(`${round}-light`, sizes["1280x800"], { ...de, scheme: "light" }, scene(round, { mic: "windows" }));
  cardsOn(`${round}-glass`, sizes["1280x800"], { ...de, design: "glass" }, scene(round));
  cardsOn(`${round}-text140`, sizes["1280x800"], { ...de, text: 1.4 }, scene(round));
  cardsOn(`${round}-en`, sizes["1280x800"], { lang: "en" }, scene(round));
}

/** On an upright panel (12 × 24 places). */
const high: typeof large = [["discord", 0, 0, 12, 8], ["discord", 0, 8, 12, 4], ["discord", 0, 12, 6, 7], ["discord", 6, 12, 6, 4], ["discord", 6, 16, 6, 5]];
for (const size of upright) for (const round of ["four", "free", "off", "twelve"] as const) cardsOn(`${round}-${size}`, sizes[size], de, scene(round), high);

/* ---------------- a phone and a tablet ---------------- */
const edges = { top: 47, bottom: 34 };
const screens: Record<string, [Size, DeviceOptions?]> = { phone: [[390, 844], { insets: edges }], small: [[360, 740]], across: [[844, 390]], low: [[740, 360]], tablet: [[1180, 820]], stand: [[820, 1180]] };
const device = (name: string, screen: string, look: Look, what: DiscordScene, options: DeviceOptions = {}, then?: (page: Page) => Promise<unknown>, root = ".discord-page") => { if (!only || only.some((one) => one.test(`${screen}-${name}`))) test(`${screen}-${name}`, async () => {
  const [size, own] = screens[screen], { page, errors, close } = await openDevice(browser, size, { ...look, scale: look.scale ?? 2 }, { ...what, de: look.lang === "de" }, { ...own, ...options });
  try { if (!options.cards) await showDevicePage(page); await then?.(page); await done(page, errors, `${screen}-${name}`, root, look.lang, true); } finally { await close(); }
}); };
for (const screen of Object.keys(screens)) for (const round of ["four", "twelve", "free", "off", "long"] as const) device(round, screen, de, scene(round));
for (const screen of ["phone", "tablet"]) {
  device("muted", screen, de, scene("four", { mic: "windows" }));
  device("thirty", screen, de, scene("thirty"));
  device("silent", screen, de, scene("free", { silent: true }));
  device("tap", screen, de, scene("four"), {}, tap("Alex"));
  device("full", screen, de, scene("full"));
  device("light", screen, { ...de, scheme: "light" }, scene("four"));
  device("glass", screen, { ...de, design: "glass" }, scene("four"));
  device("en", screen, { lang: "en" }, scene("four"));
  for (const text of [.8, 1.4]) device(`text${text * 100}`, screen, { ...de, text }, scene("four"));
  // What falls away with fewer rights.
  device("look-only", screen, de, scene("four"), { rights: { tier: "view", discord: false } });
  device("look-only-free", screen, de, scene("free"), { rights: { discord: false } });
  device("no-media", screen, de, scene("four"), { rights: { without: ["media"] } });
  device("no-discord", screen, de, scene("four"), { rights: { without: ["discordVoice"] } });
}
for (const screen of ["phone", "small"]) device("channels", screen, de, scene("four"), {}, (page) => page.locator(".discord-page").getByRole("tab", { name: /^Kanäle/ }).click().then(() => page.waitForTimeout(400)));
// The menu behind "Alle Server".
for (const screen of Object.keys(screens)) {
  const menu = async (page: Page) => {
    const tab = page.locator(".discord-page").getByRole("tab", { name: /^Kanäle/ });
    if (await tab.count()) await tab.click();
    await page.locator(".dc-all").first().click();
    await page.waitForTimeout(700);
  };
  device("menu", screen, de, scene("four"), {}, menu, ".discord-sheet");
  device("menu-server", screen, de, scene("four"), {}, async (page) => { await menu(page); await page.locator(".discord-part li:not(.dc-channel) > button").nth(1).click(); await page.waitForTimeout(600); }, ".discord-sheet");
  device("menu-twelve", screen, de, scene("twelve"), {}, menu, ".discord-sheet");
  device("menu-free", screen, de, scene("free"), {}, menu, ".discord-sheet");
}
/** Cards of every size on a phone's own page. */
const own = (round: Round, look: Look, name: string, rights?: DeviceOptions["rights"]) => device(name, "phone", look, scene(round), { rights, cards: name.endsWith("small") ? [["discord", 0, 0, 3, 5], ["discord", 3, 0, 3, 4], ["discord", 3, 4, 3, 3], ["discord", 0, 5, 3, 2], ["discord", 0, 7, 4, 5], ["discord", 4, 7, 2, 3]] : [["discord", 0, 0, 6, 5], ["discord", 0, 5, 6, 3], ["discord", 0, 8, 6, 2], ["discord", 0, 10, 3, 2], ["discord", 3, 10, 3, 2]] }, undefined, '[gs-id^="demo-discord"]');
/** The same on a phone on its side (12 × 6 places). */
for (const screen of ["across", "low"]) for (const round of ["four", "free", "off", "twelve"] as const) for (const [name, cards] of [["cards", [["discord", 0, 0, 5, 6], ["discord", 5, 0, 4, 4], ["discord", 9, 0, 3, 3], ["discord", 9, 3, 3, 3], ["discord", 5, 4, 4, 2]]], ["cards-flat", [["discord", 0, 0, 12, 2], ["discord", 0, 2, 7, 4], ["discord", 7, 2, 5, 2], ["discord", 7, 4, 3, 2]]]] as [string, NonNullable<DeviceOptions["cards"]>][])
  device(`${name}-${round}`, screen, de, scene(round), { cards }, undefined, '[gs-id^="demo-discord"]');
own("four", de, "cards-four"); own("free", de, "cards-free"); own("off", de, "cards-off"); own("twelve", de, "cards-twelve");
own("four", de, "cards-four-small"); own("free", de, "cards-free-small"); own("four", { ...de, scheme: "light" }, "cards-light"); own("four", { lang: "en" }, "cards-en"); own("four", de, "cards-look-only", { discord: false });

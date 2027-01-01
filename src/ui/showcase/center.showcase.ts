// The KI-Center on the real interface (dist) in Edge, the engine of WebView2, with invented tasks (demo-agents.ts): pictures of
// every state, and a check of each one – nothing cut, every target large enough, nothing scrolls sideways, no text below
// 12 px or too faint, no German left in English.
//
// Run (after "npm run build"): npx playwright test -c playwright.showcase.config.ts center
//   EMBERDECK_CENTER_OUT      folder of the pictures (default artifacts/qa/center)
//   EMBERDECK_CENTER_SIZES    windows, e.g. 1280x800,800x480 (default all)      EMBERDECK_CENTER_STATES   states by name
//   EMBERDECK_CENTER_LANG de|en, _TEXT 0.8…1.4, _DESIGN classic|glass, _THEME id, _SCHEME dark|light, _CONTRAST 1, _SCALE 1|2, _WORST 1
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { openCenter } from "./centerRig";
import { demoAgents, demoRequest, worstAgents, type DemoAgents } from "./demo-agents";
import type { Look } from "./editorRig";
import { shellIssues } from "./shellChecks";

const env = (name: string) => process.env[`EMBERDECK_CENTER_${name}`], listed = (name: string) => env(name)?.split(",").map((s) => s.trim()).filter(Boolean);
const out = path.resolve(env("OUT") ?? "../../artifacts/qa/center");
const style: Look = { lang: env("LANG") === "en" ? "en" : "de", text: Number(env("TEXT")) || 1, scale: Number(env("SCALE")) || 1, design: env("DESIGN") === "glass" ? "glass" : "classic", theme: env("THEME"), scheme: env("SCHEME") as Look["scheme"], contrast: !!env("CONTRAST") };
/** Panels lying and standing. */
const sizes = listed("SIZES") ?? ["1280x800", "1024x600", "800x480", "1920x480", "1920x1080", "480x800", "600x1024", "800x1280", "480x1920"], only = listed("STATES"), worst = !!env("WORST");

const task = (page: Page, key: string) => page.locator(`.ki-task[data-key="${key}"]`).evaluate((el) => { (el as HTMLElement).click(); });
const place = async (page: Page, what: string) => {
  if (what === "new") await page.locator(".ki-new").evaluate((el) => { (el as HTMLElement).click(); });
  else await task(page, what);
  await page.waitForTimeout(450);
};
interface State { agents?: (data: DemoAgents) => void; go: (page: Page) => Promise<void> }
const states: Record<string, State> = {
  running: { go: async () => undefined },
  "running-plan": { go: async (page) => { const plan = page.locator(".ki-plan"); if (await plan.isVisible()) await plan.click(); } },
  "running-without-plan": { agents: (data) => { data.codex.sessions[0].plan = undefined; }, go: async () => undefined },
  new: { go: async (page) => { await place(page, "new"); await page.locator(".ki-write textarea").fill(style.lang === "de" ? "Zeig in der Übersicht die Regenmenge pro Monat als Balken. Schreib auch einen kurzen Test dazu." : "Show the rainfall per month as bars in the overview. Also write a short test for it."); } },
  "new-empty": { go: (page) => place(page, "new") },
  "new-claude": { agents: (data) => { data.claude.efforts ??= ["low", "medium", "high"]; }, go: async (page) => { await place(page, "new"); await page.locator(".ki-who button").nth(1).click(); } },
  "new-first": { agents: (data) => { data.codex.sessions = []; data.claude.sessions = []; }, go: (page) => place(page, "new") },
  "new-folder": { go: async (page) => { await place(page, "new"); await page.locator(".ki-folder").last().click(); await page.waitForTimeout(250); } },
  "new-trouble": { go: async (page) => { await place(page, "new"); await page.evaluate(() => { (window as unknown as { center: { fail: string } }).center.fail = "Projektordner existiert nicht."; }); await page.locator(".ki-write textarea").fill("Los"); await page.locator(".ki-start .ki-main").click(); await page.waitForTimeout(250); } },
  asks: { agents: (data) => { data.requests = [demoRequest(style.lang)]; data.codex.sessions[0].status = "waiting"; data.codex.sessions[0].plan = undefined; data.codex.sessions[0].output = data.talks["codex:photos"].turns[1].text; }, go: async (page) => { const dialog = page.locator(".approval-dialog"); if (await dialog.count()) await page.keyboard.press("Escape"); await page.waitForTimeout(300); } },
  earlier: { go: async (page) => { await place(page, "codex:photos"); } },
  "earlier-search": { go: async (page) => { await place(page, "codex:photos"); if (await page.locator(".ki-to-list").isVisible()) await page.locator(".ki-to-list").click(); await page.locator(".ki-find input").fill(style.lang === "de" ? "foto" : "photo"); await page.waitForTimeout(300); } },
  saved: { go: (page) => place(page, "codex:wind") },
  watched: { go: (page) => place(page, "claude:thumbs") },
  failed: { go: (page) => place(page, "claude:power") },
  stopped: { go: (page) => place(page, "codex:start") },
  table: { go: (page) => place(page, "claude:list") },
  removed: { go: async (page) => { await place(page, "codex:photos"); await page.locator(".ki-remove").click(); await page.waitForTimeout(300); if (await page.locator(".ki-to-list").isVisible()) await page.locator(".ki-to-list").click(); } },
  list: { go: async (page) => { if (await page.locator(".ki-to-list").isVisible()) await page.locator(".ki-to-list").click(); await page.waitForTimeout(200); } },
  details: { go: async (page) => { await page.locator(".ki-head .ki-round").last().click(); await page.waitForTimeout(250); } },
  limits: { go: async (page) => { await place(page, "claude:list"); await page.locator(".ki-limits").click(); await page.waitForTimeout(250); } },
  options: { go: async (page) => { await place(page, "codex:photos"); await page.locator(".ki-compose .ki-icon").first().click(); await page.waitForTimeout(250); } },
  "about-codex": { go: async (page) => { await page.locator(".ki-agent").first().evaluate((el) => { (el as HTMLElement).click(); }); await page.waitForTimeout(300); } },
  "about-claude": { go: async (page) => { await page.locator(".ki-agent").nth(1).evaluate((el) => { (el as HTMLElement).click(); }); await page.waitForTimeout(300); } },
  "about-claude-off": { agents: (data) => { data.claude.observationEnabled = false; }, go: async (page) => { await page.locator(".ki-agent").nth(1).evaluate((el) => { (el as HTMLElement).click(); }); await page.waitForTimeout(300); } },
  missing: { agents: (data) => { data.codex.connection = { setup: "missing", canInstall: true }; data.codex.sessions = data.codex.sessions.slice(1); }, go: async (page) => { await page.locator(".ki-agent").first().evaluate((el) => { (el as HTMLElement).click(); }); await page.waitForTimeout(300); } },
  "both-missing": { agents: (data) => { for (const agent of [data.codex, data.claude]) { agent.connection = { setup: "missing", canInstall: true }; agent.sessions = []; agent.limits = undefined; } }, go: async () => undefined },
  "signed-out": { agents: (data) => { data.codex.connection = { setup: "signedOut", version: "0.177.4", canInstall: true }; data.codex.sessions = data.codex.sessions.slice(1); data.codex.limits = undefined; }, go: (page) => place(page, "codex:photos") },
};

/** Everything wrong with what is on the screen now. Runs in the page. */
function look() {
  const issues: string[] = [], root = [...document.querySelectorAll<HTMLElement>(".ki-dialog, .ki-pop")].at(-1);
  if (!root) return ["no KI-Center"];
  const name = (e: Element) => `${e.tagName.toLowerCase()}.${(e.getAttribute("class") ?? "").split(" ")[0]} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40)}"`;
  const seen = (e: Element) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest(".sr-only, .dialog-title, .dialog-icon, .agent-connect-hidden, .agent-connect-news") || !e.checkVisibility({ visibilityProperty: true })) return false; for (let p = e.parentElement; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll|hidden/.test(s.overflowY)) { const c = p.getBoundingClientRect(); if (r.bottom <= c.top + 2 || r.top >= c.bottom - 2) return false; } } return true; };
  const scrolls = ".ki-tasks, .ki-talk, .ki-write, .ki-about, .ki-steps, .ki-setup, .ki-pop, .agent-connect-body, code";
  for (const e of root.querySelectorAll<HTMLElement>("button, input, textarea")) {
    if (!seen(e) || e.matches("input[role=switch]")) continue;
    const r = e.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 43.5) issues.push(`target ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`);
    if (r.right > innerWidth + 1 || r.left < -1 || (r.bottom > innerHeight + 4 && !e.closest(scrolls))) issues.push(`outside: ${name(e)}`);
  }
  for (const e of root.querySelectorAll<HTMLElement>("h2, h3, h4, h5, p, span, strong, small, b, time, label, button, dt, dd, li, td, th, code")) {
    if (!seen(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
    const s = getComputedStyle(e), font = parseFloat(s.fontSize), clamped = s.webkitLineClamp !== "none" || s.textOverflow === "ellipsis";
    if (font < 11.9) issues.push(`text ${font}px: ${name(e)}`);
    if (e.scrollWidth > e.clientWidth + 1 && s.display !== "inline" && !clamped && !e.closest(".ki-table")) issues.push(`cut across: ${name(e)}`);
    if (e.scrollHeight > e.clientHeight + 3 && /hidden|clip/.test(s.overflowY) && !clamped) issues.push(`cut below: ${name(e)}`);
    const around = e.closest("button, .ki-box, .ki-head");
    if (!around) continue;
    const range = document.createRange(), box = around.getBoundingClientRect();
    range.selectNodeContents(e);
    const r = range.getBoundingClientRect();
    if (!clamped && !e.closest(".ki-steps") && (r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 2)) issues.push(`sticks out: ${name(e)}`);
  }
  // Two things to press never lie on each other.
  const pressed = [...root.querySelectorAll<HTMLElement>(".ki-sheet button, .ki-dialog > .dialog-header button")].filter((e) => seen(e) && !e.closest(".ki-talk"));
  for (const [i, a] of pressed.entries()) for (const b of pressed.slice(i + 1)) { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); if (!a.contains(b) && !b.contains(a) && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) issues.push(`on each other: ${name(a)} and ${name(b)}`); }
  if (document.documentElement.scrollWidth > innerWidth) issues.push("the page scrolls sideways");
  return [...new Set(issues)];
}

let browser: Browser;
const found: string[] = [];
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); await fs.mkdir(out, { recursive: true }); });
test.afterAll(async () => { await fs.writeFile(path.join(out, `findings${worst ? "-worst" : ""}.txt`), found.join("\n") + "\n"); await browser?.close(); });

const german = /\b(?:und|oder|nicht|der|die|das|ist|eine|mit|von|für|dein|deine|Aufgabe|Ordner|wird)\b/;
for (const size of sizes) for (const [name, state] of Object.entries(states)) {
  if (only && !only.includes(name)) continue;
  test(`${name} ${size}`, async () => {
    const [width, height] = size.split("x").map(Number), data = (worst ? worstAgents : demoAgents)(style.lang);
    state.agents?.(data);
    const { page, errors, close } = await openCenter(browser, width, height, style, data);
    await state.go(page);
    await page.waitForTimeout(350);
    const label = [name, size, style.lang === "en" && "en", style.text !== 1 && `text${style.text}`, style.design === "glass" && "glass", style.theme, style.scheme, style.contrast && "contrast", worst && "worst"].filter(Boolean).join("-");
    await page.screenshot({ path: path.join(out, `${label}.png`) });
    const issues = [...await page.evaluate(look), ...(await page.evaluate(shellIssues, ".ki-dialog, .ki-pop")).map((one) => `${one.problem}: ${one.detail}`)];
    if (style.lang === "en" && !worst) issues.push(...(await page.evaluate(() => [...document.querySelectorAll(".ki-dialog, .ki-pop")].flatMap((root) => (root as HTMLElement).innerText.split("\n")))).filter((line) => german.test(line)).map((line) => `German: ${line}`));
    found.push(...issues.map((issue) => `${label}: ${issue}`), ...errors.map((error) => `${label}: ERROR ${error}`));
    await close();
    expect(errors, label).toEqual([]);
  });
}

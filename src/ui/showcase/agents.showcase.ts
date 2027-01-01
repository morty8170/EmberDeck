// The connection of Codex and Claude Code in every state, for looking at it: the settings area "KI-Agenten", "Hilfe &
// Info", the first setup, the Development page and the cards, in the built interface (dist) with invented demo data. No
// host, nothing is installed or signed in. Pictures go to artifacts/qa/connection. Each picture is checked for parts that
// are cut off, buttons too small for a finger, text that is hard to read and what the interface reported as an error.
//
//   npm run build && npx playwright test --config playwright.showcase.config.ts agents
//   (EMBERDECK_AGENT_SCENES=settings,help … only some of them)
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import path from "node:path";
import { connections, type Agents } from "./agentStates";
import { demoBundle } from "./demo-data";
import { open, profileOf, type Look } from "./editorRig";
import { shellIssues } from "./shellChecks";
import { newWidget } from "../src/profile";
import type { Profile } from "../src/types";

const folder = path.resolve("../../artifacts/qa/connection");
const only = process.env.EMBERDECK_AGENT_SCENES?.split(",");
const wanted = (name: string) => !only || only.some((part) => name.startsWith(part));

interface Scene { name: string; size: [number, number]; look: Look; agents: Agents; profile?: (p: Profile) => void; show: (page: Page) => Promise<unknown>; pane: string; /** Only these parts of it are checked. */ parts?: string }

const settings = (tab: string) => (page: Page) => page.evaluate((tab) => { window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: tab })); }, tab);
const agentsPane = ".agent-preferences", de: Look = { lang: "de" };
const area = (name: string, size: [number, number], agents: Agents, look = de): Scene => ({ name: `settings-${name}`, size, look, agents, show: settings("agents"), pane: agentsPane });

/** Panels that stand upright: a tall one of each width, and the narrow strip. */
const uprights: [number, number][] = [[480, 800], [600, 1024], [800, 1280], [480, 1920]];
const scenes: Scene[] = [
  ...Object.entries(connections).flatMap(([name, agents]) => ([[1280, 800], ...uprights] as [number, number][]).map((size) => area(`${name}-${size.join("x")}`, size, agents))),
  ...([[800, 480], [1024, 600], [1920, 1080], [1920, 480]] as [number, number][]).flatMap((size) => ["codex-first", "code", "missing"].map((name) => area(`${name}-${size.join("x")}`, size, connections[name]))),
  ...["code", "failed"].map((name) => area(`${name}-text140-480x800`, [480, 800], connections[name], { ...de, text: 1.4 })),
  ...["codex-first", "code", "failed"].flatMap((name) => [
    area(`${name}-light`, [1280, 800], connections[name], { ...de, scheme: "light" }), area(`${name}-glass`, [1280, 800], connections[name], { ...de, design: "glass" }),
    area(`${name}-en`, [1280, 800], connections[name], { lang: "en" }), area(`${name}-contrast`, [1280, 800], connections[name], { ...de, contrast: true }),
    area(`${name}-text140`, [1024, 600], connections[name], { ...de, text: 1.4 }), area(`${name}-text80`, [1280, 800], connections[name], { ...de, text: .8 })]),
  // Every theme, light and dark: the words in their tones have to stay readable on the cards.
  ...["ember", "xmas", "bear", "cozy", "cyber", "cats", "winter", "sakura", "ocean", "space", "flat"].flatMap((theme) => (["dark", "light"] as const).map((scheme) =>
    area(`theme-${theme}-${scheme}`, [1280, 800], { ...connections.code, claude: connections.failed.claude }, { ...de, theme, scheme }))),
];

const seen = (chosen: Agents) => ({ agents: chosen, look: de });
const inSetup = (p: Profile) => { p.settings.onboarding = { step: "integrations", path: "custom", usage: "panel", interests: ["ai"], preset: "ai" }; };
for (const size of [[1280, 800], [1024, 600], [800, 480], ...uprights] as [number, number][]) for (const name of ["missing", "codex-first", "code", "ready"])
  scenes.push({ name: `setup-${name}-${size.join("x")}`, size, ...seen(connections[name]), profile: inSetup, show: async () => undefined, pane: ".connections-grid" });
for (const name of ["ready", "missing", "codex-first", "failed"]) {
  for (const size of [[1280, 800], [480, 800], [800, 1280]] as [number, number][]) scenes.push({ name: `help-${name}${size[0] === 1280 ? "" : `-${size.join("x")}`}`, size, ...seen(connections[name]), show: async (page) => { await settings("help")(page); await page.locator(".help-checks").scrollIntoViewIfNeeded(); }, pane: ".help-checks" });
  for (const size of [[1280, 800], [1024, 600], [800, 480], [1920, 480]] as [number, number][])
    scenes.push({ name: `development-${name}-${size.join("x")}`, size, ...seen(connections[name]), show: async (page) => {
      await page.getByRole("button", { name: "Ansichten", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Development", exact: true }).click();
      await page.waitForTimeout(1200);
    }, pane: ".dev-page" });
}

/** A dashboard with nothing but the agents' cards and their limits, large and small. */
const cards = (p: Profile) => {
  const card = (kind: "agents" | "limits", id: string, x: number, y: number, w: number, h: number, config: object = {}) => ({ ...newWidget(kind), id, x, y, w, h, config });
  p.layouts.standard[0].widgets = [card("agents", "a", 0, 0, 8, 7, { agent: "codex" }), card("agents", "b", 8, 0, 8, 7, { agent: "claude" }), card("limits", "c", 16, 0, 8, 7),
    card("limits", "d", 0, 7, 8, 5), card("limits", "e", 8, 7, 6, 4, { limitsAgent: "codex" }), card("agents", "f", 14, 7, 10, 4, { agent: "codex" })];
};
for (const size of [[1280, 800], [1024, 600], [800, 480]] as [number, number][]) for (const name of ["missing", "codex-first", "failed", "code"])
  scenes.push({ name: `cards-${name}-${size.join("x")}`, size, ...seen(connections[name]), profile: cards, show: async () => undefined, pane: ".grid-stack", parts: ".quota-rest, .dev-card" });

/** What is wrong in `pane`: a button lower than a finger, or something wider than its place. */
const faults = (page: Page, pane: string, parts = "*") => page.evaluate(([pane, parts]) => {
  const root = document.querySelector(pane), wrong: string[] = [];
  if (!root) return [`${pane} is not there`];
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    const box = el.getBoundingClientRect();
    if (!box.width || !el.closest(parts) || el.closest(".sr-only") || el.closest("svg")) continue;
    const reach = Math.max(box.height, parseFloat(getComputedStyle(el, "::after").height) || 0);
    if (el.matches("button") && Math.round(reach) < 44) wrong.push(`button ${Math.round(box.height)} px high: ${el.textContent}`);
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth && getComputedStyle(el).display !== "inline") wrong.push(`${el.className || el.tagName} is ${el.scrollWidth - el.clientWidth} px too wide: ${el.textContent?.slice(0, 50)}`);
  }
  return wrong;
}, [pane, parts]);

// Edge is the engine of WebView2.
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await browser?.close(); });
for (const scene of scenes.filter(({ name }) => wanted(name))) test(scene.name, async () => {
  const profile = profileOf(scene.look, scene.size[1] > scene.size[0]);
  scene.profile?.(profile);
  const { page, errors, close } = await open(browser, ...scene.size, scene.look, profile, ".deck-dock", { ...demoBundle(), agents: scene.agents as Record<string, Record<string, unknown>> });
  try {
    await scene.show(page);
    await page.waitForSelector(scene.pane);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(folder, `${scene.name}.png`) });
    expect(await faults(page, scene.pane, scene.parts)).toEqual([]);
    // Touch targets and contrast, measured as in every other dialog (cards have their own rules).
    if (!scene.parts && !scene.look.contrast) expect(await page.evaluate(shellIssues, scene.pane)).toEqual([]);
    expect(errors).toEqual([]);
  } finally { await close(); }
});

/** The way through with the keyboard: sign in with a code, copy it, stop, look again, and on to the KI-Center. */
if (wanted("flow")) test("flow", async () => {
  const { page, errors, close } = await open(browser, 1280, 800, de, profileOf(de, false), ".deck-dock", { ...demoBundle(), agents: connections["codex-first"] as Record<string, Record<string, unknown>> });
  const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim());
  try {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await settings("agents")(page);
    const codex = page.locator(".agent-connect-card").first(), said = codex.locator("> [role=status]");
    await codex.getByRole("button", { name: "Mit ChatGPT anmelden" }).focus();
    await page.keyboard.press("Tab");
    expect(await focused()).toBe("Lieber mit Code");
    await page.keyboard.press("Enter");
    await expect(codex.locator(".agent-connect-code")).toHaveText("7KQM-4XRT");
    // The button is gone: the headline has the focus, and the next Tab is the first button of the new state.
    expect(await focused()).toBe("Codex");
    await page.keyboard.press("Tab");
    expect(await focused()).toBe("Code kopieren");
    await page.keyboard.press("Enter");
    await expect(said).toHaveText("Code kopiert");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("7KQM-4XRT");
    await codex.getByRole("button", { name: "Abbrechen" }).click();
    await expect(codex.locator(".agent-state")).toHaveText("Nicht angemeldet");
    // Signed in elsewhere: it shows by itself and is told, and nothing takes the focus.
    await page.locator(".settings-search-toggle, .settings-search").first().focus();
    const before = await focused();
    await page.evaluate(() => (window as unknown as { __showcase: { agent: (name: string, connection: object) => void } }).__showcase.agent("codex", { setup: "ready" }));
    await expect(said).toHaveText("Codex: Bereit");
    expect(await focused()).toBe(before);
    await page.locator(".agent-connect-card").nth(1).getByRole("button", { name: "KI-Center öffnen" }).click();
    await expect(page.getByRole("dialog", { name: "KI-Center" })).toBeVisible();
    await expect(page.locator(agentsPane)).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { await close(); }
});

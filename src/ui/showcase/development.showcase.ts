// The view "Development" and every card about the agents, for looking at them: the built interface (dist) with invented demo data
// at three o'clock. No host, nothing is started. Pictures go to artifacts/qa/development. Each picture is checked for parts that
// are cut off, buttons too small for a finger and what the interface reported as an error.
//
//   npm run build && npx playwright test --config playwright.showcase.config.ts development
//   (EMBERDECK_DEV_SCENES=page-one,cards … only some of them)
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import path from "node:path";
import { developmentCase, THREE, type CaseName } from "./developmentCases";
import { openDevice, type DeviceScene } from "./developmentPhone";
import { open, profileOf, type Look } from "./editorRig";
import { newWidget } from "../src/profile";
import type { PendingRequest, Profile } from "../src/types";

const folder = path.resolve("../../artifacts/qa/development"), only = process.env.EMBERDECK_DEV_SCENES?.split(",");
const wanted = (name: string) => !only || only.some((part) => name.startsWith(part));
type Size = [number, number];
interface Scene { name: string; size: Size; look: Look; what: CaseName; profile?: (p: Profile, tall?: boolean) => void; show?: (page: Page) => Promise<unknown>; pane: string; /** This request waits, and its dialog stays open. */ asks?: PendingRequest; /** Nothing waits. */ calm?: boolean }
const de: Look = { lang: "de" }, sizes: Size[] = [[1280, 800], [800, 480], [1024, 600], [1920, 1080], [1920, 480], [480, 800], [600, 1024], [800, 1280], [480, 1920]];
/** The panels that stand upright, and one of each shape. */
const uprights: Size[] = [[480, 800], [600, 1024], [800, 1280], [480, 1920]], shapes: Size[] = [[1280, 800], [800, 480], [480, 800]];

/** The person's GitHub card, on another page. */
const withGithub = (p: Profile) => { p.layouts.standard.push({ id: "two", name: "Zwei", fine: true, widgets: [{ ...newWidget("github"), id: "demo-github", x: 0, y: 0, w: 8, h: 6, config: { githubRepos: ["demo-org/ember-tools"] } }] }); };
/** A request that waits opens its dialog by itself: put off, it is on the page and the cards. */
const putOff = async (page: Page) => { const close = page.locator(".approval-backdrop .dialog-header .icon-button"); if (await close.count()) { await close.click(); await page.waitForTimeout(400); } };
const view = async (page: Page) => {
  await page.getByRole("button", { name: /^(Ansichten|Views)$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Development", exact: true }).click();
  await page.waitForSelector(".dev-page");
  await page.waitForTimeout(900);
  await page.mouse.move(2, 2);
};
/** From Claude's card to the switch in the settings, which has to be seen and under the keyboard. */
const toSwitch = async (page: Page) => {
  await view(page);
  await page.getByRole("button", { name: /^(Gespräche hier zeigen|Show conversations here)$/ }).click();
  const there = page.getByRole("switch", { name: /^(Gespräche hier zeigen|Show conversations here)$/ });
  await expect(there).toBeFocused();
  await page.waitForTimeout(900);
  await expect(there).toBeInViewport();
};
const pageOf = (name: string, what: CaseName, size: Size = [1280, 800], look = de): Scene => ({ name: `page-${name}-${size.join("x")}`, size, look, what, profile: withGithub, show: view, pane: ".dev-page" });

/** A dashboard with nothing but the agents' cards and their limits, large and small. */
const cards = (p: Profile, tall = false) => {
  const card = (kind: "agents" | "limits", id: string, x: number, y: number, w: number, h: number, config: object = {}) => ({ ...newWidget(kind), id, x, y, w, h, config });
  p.layouts.standard[0].widgets = [card("agents", "a", 0, 0, 9, 5, { agent: "codex" }), card("agents", "b", 9, 0, 9, 5, { agent: "claude" }), card("limits", "c", 18, 0, 6, 5),
    card("agents", "d", 0, 5, 8, 4, { agent: "codex" }), card("agents", "e", 8, 5, 8, 3, { agent: "claude" }), card("limits", "f", 16, 5, 8, 4),
    card("agents", "g", 0, 9, 14, 3, { agent: "codex" })];
  // Upright the same page has 12 by 24 cells: large cards over the whole width, then small ones beside each other.
  const places = [[0, 0, 12, 5], [0, 5, 12, 5], [0, 10, 12, 4], [0, 14, 6, 5], [6, 14, 6, 5], [0, 19, 6, 5], [6, 19, 6, 3]];
  if (tall) p.layouts.standard[0].widgets.forEach((one, i) => { const [x, y, w, h] = places[i]; one.portrait = { x, y, w, h }; });
};
const dashboard = (what: CaseName, size: Size, look = de, name = ""): Scene => ({ name: `cards-${what}${name}-${size.join("x")}`, size, look, what, profile: cards, pane: ".grid-stack" });

/** A page without the card of the agent that asks: the menu bar says it, and a window in its head line (shell/RequestNotice.tsx). */
const notice = (size: Size, look = de, name = "", window?: string): Scene => ({ name: `notice${name}-${size.join("x")}`, size, look, what: "both", pane: window ? ".pending-float" : ".dock-asks", profile: (p, tall) => {
  const card = (kind: "agents" | "limits" | "clock" | "mixer", lying: number[], up: number[], config: object = {}) => { const [x, y, w, h] = lying; return { ...newWidget(kind), id: kind, x, y, w, h, portrait: { x: up[0], y: up[1], w: up[2], h: up[3] }, config: { ...newWidget(kind).config, ...config } }; };
  p.layouts.standard[0].widgets = [card("agents", [0, 0, 12, 6], [0, 0, 12, 7], { agent: "codex" }), card("limits", [12, 0, 12, 6], [0, 7, 12, 5]), card("clock", [0, 6, 8, 6], [0, 12, 12, 5]), card("mixer", [8, 6, 16, 6], [0, 17, 12, 7])];
  if (!tall) p.layouts.standard[0].widgets.forEach((one) => { delete one.portrait; });
}, ...(window ? { show: async (page: Page) => { await page.getByRole("navigation").getByRole("button", { name: window, exact: true }).first().click(); await page.waitForTimeout(700); } } : {}) });

/** The dialog of a request itself: a command, a change of files, a question, a session begun in a terminal. */
const asking = (payload: object, more: Partial<PendingRequest> = {}): PendingRequest => ({ key: "demo-ask", agent: "Claude Code", connectionId: "demo", sessionId: "list", project: "Rezeptbuch", method: "claude/permission", stale: false, createdAt: new Date(THREE - 240_000).toISOString(), payload: { cwd: "C:/Projekte/Rezeptbuch", ...payload }, choices: ["accept", "decline"], ...more } as PendingRequest);
const requests: Record<string, PendingRequest> = {
  command: asking({ tool_name: "Bash", tool_input: { command: "npm test -- regale", description: "Führt die Tests der Regale aus" } }),
  change: asking({ tool_name: "Edit", tool_input: { file_path: "C:/Projekte/Rezeptbuch/src/regal.ts", old_string: "const breite = 320;\nconst hoehe = 200;", new_string: "const breite = 360;\nconst hoehe = 200;" } }),
  question: asking({ tool_name: "AskUserQuestion", tool_input: { questions: [{ question: "Wie sollen die Rezepte im Regal sortiert sein?", header: "Sortierung", multiSelect: false, options: [{ label: "Nach Name", description: "Von A bis Z, wie im Register" }, { label: "Zuletzt gekocht", description: "Was du oft machst, steht vorn" }, { label: "Nach Jahreszeit" }] }] } }, { choices: ["answer", "decline"] }),
  /** A question of Codex with an answer in one's own words. */
  own: asking({ questions: [{ id: "name", header: "Name", question: "Wie soll das neue Regal heißen?", options: [{ label: "Vorrat", description: "Kurz und klar" }, { label: "Speisekammer", description: "Wie früher" }] }] }, { agent: "Codex", method: "item/tool/requestUserInput", choices: ["answer", "cancel"] }),
  codex: asking({ command: ["git", "push", "origin", "regale"], reason: "Der Zweig ist fertig und soll auf den Server", cwd: "C:/Projekte/Rezeptbuch" }, { agent: "Codex", method: "item/commandExecution/requestApproval", choices: ["accept", "acceptForSession", "decline", "cancel"] }),
};
const dialog = (what: string, size: Size = [1280, 800], look = de, name = ""): Scene => ({ name: `dialog-${what}${name}-${size.join("x")}`, size, look, what: "one", asks: requests[what], pane: ".approval-dialog" });

const cases: CaseName[] = ["one", "both", "rests", "nobody", "start"], others: CaseName[] = ["quiet", "terminal", "bothRest", "worst", "failed", "signedOut", "limits", "helpers"];
const looks: [string, Look][] = [["glass", { ...de, design: "glass" }], ["light", { ...de, scheme: "light" }], ["glass-light", { ...de, design: "glass", scheme: "light" }], ["en", { lang: "en" }], ["text80", { ...de, text: .8 }], ["text140", { ...de, text: 1.4 }], ["contrast", { ...de, contrast: true }]];
const scenes: Scene[] = [
  ...cases.flatMap((what) => sizes.map((size) => pageOf(what, what, size))),
  // What an agent does elsewhere is not known here: every size, the largest letters and English as well.
  ...(["elsewhere", "elsewhereOne"] as const).flatMap((what) => sizes.flatMap((size) => [pageOf(what, what, size), pageOf(`${what}-text140`, what, size, { ...de, text: 1.4 })])),
  ...looks.filter(([name]) => name !== "text140").map(([name, look]) => pageOf(`elsewhere-${name}`, "elsewhere", [1280, 800], look)),
  ...sizes.map((size): Scene => ({ ...pageOf("switch", "elsewhere", size), show: toSwitch, pane: ".agent-rows" })),
  ...sizes.flatMap((size) => [dashboard("elsewhere", size), dashboard("elsewhere", size, { ...de, text: 1.4 }, "-text140"), dashboard("elsewhere", size, { lang: "en" }, "-en")]),
  ...others.flatMap((what) => shapes.map((size) => pageOf(what, what, size))),
  ...looks.flatMap(([name, look]) => (["one", "both", "nobody"] as const).map((what) => pageOf(`${what}-${name}`, what, [1280, 800], look))),
  ...(["one", "both", "nobody"] as const).flatMap((what) => ([[800, 480], [1024, 600], [480, 800], [800, 1280]] as Size[]).map((size) => pageOf(`${what}-text140`, what, size, { ...de, text: 1.4 }))),
  ...["ember", "xmas", "bear", "cozy", "cyber", "cats", "winter", "sakura", "ocean", "space", "flat"].flatMap((theme) => (["dark", "light"] as const).map((scheme) => pageOf(`theme-${theme}-${scheme}`, "both", [1280, 800], { ...de, theme, scheme }))),
  ...(["both", "one", "bothRest", "worst", "limits"] as const).flatMap((what) => ([[1280, 800], [800, 480], [1024, 600], [1920, 1080], [1920, 480], ...uprights] as Size[]).map((size) => dashboard(what, size))),
  ...(["nobody", "signedOut", "failed"] as const).flatMap((what) => ([[1280, 800], [800, 480], [480, 800], [800, 1280]] as Size[]).map((size) => dashboard(what, size))),
  ...looks.map(([name, look]) => dashboard("both", [1280, 800], look, `-${name}`)),
  ...looks.map(([name, look]) => dashboard("nobody", [480, 800], look, `-${name}`)),
  // (A bar without "KI-Center" says it at "Meldungen".)
  ...sizes.map((size): Scene => { const scene = notice(size, de, "-messages"); return { ...scene, profile: (p, tall) => { scene.profile!(p, tall); p.settings.dockItems = ["views", "audio", "discord", "notifications", "settings"]; } }; }),
  ...sizes.flatMap((size) => [notice(size), { ...notice(size, de, "-before"), calm: true, pane: ".deck-dock" }]),
  ...shapes.flatMap((size) => ["Einstellungen", "Mixer"].map((window) => notice(size, de, `-${window}`, window))),
  ...looks.flatMap(([name, look]) => ([[1280, 800], [480, 800]] as Size[]).map((size) => notice(size, look, `-${name}`))),
  ...Object.keys(requests).flatMap((what) => ([[1280, 800], [800, 480], [1920, 480], ...uprights] as Size[]).map((size) => dialog(what, size))),
  ...["change", "question", "codex"].flatMap((what) => ([[800, 480], [480, 800]] as Size[]).map((size) => dialog(what, size, { ...de, text: 1.4 }, "-text140"))),
  ...looks.flatMap(([name, look]) => ["change", "question"].map((what) => dialog(what, [1280, 800], look, `-${name}`))),
];

/** What is cut off, too wide for its place, or smaller than a finger. */
const faults = (page: Page, pane: string) => page.evaluate((pane) => {
  const root = document.querySelector(pane), wrong: string[] = [];
  if (!root) return [`${pane} is not there`];
  for (const el of root.querySelectorAll<HTMLElement>(".dev-card, .dev-card *, .dev-hour *, .dev-focus, .dev-focus *, .dev-invite, .dev-invite *, .quota-card *, .approval-dialog *, .device-agent *, .widget-sheet *")) {
    const box = el.getBoundingClientRect(), style = getComputedStyle(el), says = el.textContent?.slice(0, 60);
    if (!box.width || el.closest("svg, .dev-hint-off > span") || style.display === "inline") continue;
    if (el.matches("button") && !el.matches(".dev-card-title > button")) {
      const after = getComputedStyle(el, "::after"), reach = Math.max(box.height, after.content === "none" ? 0 : parseFloat(after.height) || 0);
      if (Math.round(reach) < 44) wrong.push(`button ${Math.round(reach)} px high: ${says}`);
    }
    // (Only words can be cut off: the areas for a finger reach out of their buttons on purpose.)
    const words = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim());
    const ends = !words || style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none" || el.closest(".dev-block, .dev-lane-side, pre, .device-approval-text");
    if (!ends && el.scrollWidth > el.clientWidth + 1 && el.clientWidth) wrong.push(`${el.className || el.tagName} is ${el.scrollWidth - el.clientWidth} px too wide: ${says}`);
    if (!ends && el.clientHeight && style.overflowY === "visible" && !el.children.length && el.scrollHeight > el.clientHeight + Math.max(6, .4 * parseFloat(style.fontSize))) wrong.push(`${el.className || el.tagName} runs ${el.scrollHeight - el.clientHeight} px out below: ${says}`);
    if (el.matches(".dev-card-main, .dev-invite, .dev-focus") && el.scrollHeight > el.clientHeight + 2) wrong.push(`${el.className} is ${el.scrollHeight - el.clientHeight} px too high: ${says}`);
    if (el.matches(".dev-card > *, .dev-card-main > *") && box.bottom > el.closest(".widget")!.getBoundingClientRect().bottom + 1) wrong.push(`${el.className} leaves its card: ${says}`);
  }
  return [...new Set(wrong)];
}, pane);

// Edge is the engine of WebView2.
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await browser?.close(); });
for (const scene of scenes.filter(({ name }) => wanted(name))) test(scene.name, async () => {
  const tall = scene.size[1] > scene.size[0], profile = profileOf(scene.look, tall);
  scene.profile?.(profile, tall);
  const { page, errors, close } = await open(browser, ...scene.size, scene.look, profile, ".deck-dock", scene.asks ? { ...developmentCase(scene.what, scene.look.lang), requests: [scene.asks] } : { ...developmentCase(scene.what, scene.look.lang), ...(scene.calm ? { requests: [] } : {}) }, { before: (page) => page.clock.install({ time: THREE }) });
  try {
    if (!scene.asks) await putOff(page);
    await scene.show?.(page);
    await page.waitForSelector(scene.pane);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(folder, `${scene.name}.png`) });
    expect(await faults(page, scene.pane)).toEqual([]);
    expect(errors).toEqual([]);
  } finally { await close(); }
});

/* ---------------- phones and tablets ---------------- */
const upright = { width: 390, height: 844 }, across = { width: 844, height: 390 }, small = { width: 360, height: 740 }, low = { width: 740, height: 360 }, tablet = { width: 1180, height: 820 }, tall = { width: 820, height: 1180 };
const devices: Record<string, DeviceScene["size"]> = { upright, across, small, low, tablet, tall };
const onDevice: [name: string, scene: DeviceScene][] = [
  ...(["one", "both", "rests", "nobody", "start"] as const).flatMap((what) => Object.entries(devices).map(([name, size]): [string, DeviceScene] => [`device-${what}-${name}`, { what, look: de, size }])),
  ...(["elsewhere", "elsewhereOne", "helpers"] as const).flatMap((what) => Object.entries(devices).map(([name, size]): [string, DeviceScene] => [`device-${what}-${name}`, { what, look: de, size }])),
  ...([["glass", { ...de, design: "glass" }], ["en", { lang: "en" }], ["text140", { ...de, text: 1.4 }]] as [string, Look][]).flatMap(([name, look]) => Object.entries({ upright, across, tall }).map(([as, size]): [string, DeviceScene] => [`device-elsewhere-${name}-${as}`, { what: "elsewhere", look, size }])),
  ...(["terminal", "bothRest", "worst", "failed", "limits"] as const).flatMap((what) => Object.entries({ upright, across, tablet, tall }).map(([name, size]): [string, DeviceScene] => [`device-${what}-${name}`, { what, look: de, size }])),
  ...([["glass", { ...de, design: "glass" }], ["en", { lang: "en" }], ["text140", { ...de, text: 1.4 }]] as [string, Look][]).flatMap(([name, look]) => (["one", "both"] as const).flatMap((what): [string, DeviceScene][] => [[`device-${what}-${name}-upright`, { what, look, size: upright }], [`device-${what}-${name}-across`, { what, look, size: across }]])),
  ["device-both-no-rights", { what: "both", look: de, size: upright, scopes: ["agents"], rights: { agentApprovals: false, pcControl: false }, github: false }],
  ["device-both-no-agents", { what: "both", look: de, size: upright, scopes: ["system"] }],
  ["device-details-both", { what: "limits", look: de, size: upright, cards: [["agents", 0, 0, 6, 2, { agent: "codex" }], ["limits", 0, 2, 6, 3]], tap: "Codex – Details" }],
  ["device-details-light", { what: "limits", look: { ...de, scheme: "light" }, size: upright, cards: [["agents", 0, 0, 6, 2, { agent: "codex" }], ["limits", 0, 2, 6, 3]], tap: "Codex – Details" }],
  ["device-details-across", { what: "limits", look: de, size: across, cards: [["agents", 0, 0, 6, 2, { agent: "codex" }], ["limits", 6, 0, 6, 3]], tap: "Codex – Details" }],
  ["device-whole-upright", { what: "worst", look: de, size: upright, tap: "Ganzen Text zeigen" }],
  ["device-whole-across", { what: "worst", look: de, size: across, tap: "Ganzen Text zeigen" }],
  // Turned, a page has 12 by 6 cells.
  ...(["both", "one", "bothRest", "elsewhere"] as const).flatMap((what) => Object.entries({ across, low, tablet }).map(([name, size]): [string, DeviceScene] => [`device-cards-${what}-${name}`,
    { what, look: de, size, cards: [["agents", 0, 0, 4, 3, { agent: "codex" }], ["agents", 4, 0, 5, 3, { agent: "claude" }], ["limits", 9, 0, 3, 3], ["agents", 0, 3, 6, 2, { agent: "codex" }], ["limits", 6, 3, 6, 3]] }])),
  ...Object.entries({ small, tall }).map(([name, size]): [string, DeviceScene] => [`device-cards-one-${name}`, { what: "one", look: de, size, cards: [["agents", 0, 0, 6, 4, { agent: "codex" }], ["agents", 0, 4, 6, 5, { agent: "claude" }], ["limits", 0, 9, 6, 3]] }]),
  ["device-cards-one-text140", { what: "one", look: { ...de, text: 1.4 }, size: upright, cards: [["agents", 0, 0, 6, 2, { agent: "codex" }], ["agents", 0, 2, 3, 3, { agent: "codex" }], ["agents", 3, 2, 3, 3, { agent: "codex" }], ["agents", 0, 5, 6, 4, { agent: "codex" }]] }],
  ["device-cards-one-en", { what: "one", look: { lang: "en" }, size: upright, cards: [["agents", 0, 0, 6, 2, { agent: "codex" }], ["agents", 0, 2, 3, 3, { agent: "codex" }], ["agents", 3, 2, 3, 3, { agent: "codex" }], ["agents", 0, 5, 6, 4, { agent: "codex" }]] }],
  // The cards of a dashboard: Codex, Claude and the limits, large and small.
  ...(["both", "one", "bothRest", "signedOut", "failed", "elsewhere"] as const).flatMap((what): [string, DeviceScene][] => [
    [`device-cards-${what}`, { what, look: de, size: upright, cards: [["agents", 0, 0, 6, 4, { agent: "codex" }], ["agents", 0, 4, 6, 5, { agent: "claude" }], ["limits", 0, 9, 6, 3]] }],
    [`device-smallcards-${what}`, { what, look: de, size: upright, cards: [["agents", 0, 0, 6, 2, { agent: "codex" }], ["agents", 0, 2, 6, 3, { agent: "claude" }], ["limits", 0, 5, 3, 3], ["limits", 3, 5, 3, 3, { limitsAgent: "codex" }], ["agents", 0, 8, 3, 4, { agent: "codex" }], ["agents", 3, 8, 3, 4, { agent: "claude" }]] }],
  ]),
];
/** The page of a scene as it is looked at: the view opened, or the cards there, and what is tapped then. */
async function onPhone(scene: DeviceScene) {
  const { page, context } = await openDevice(browser, scene), errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.waitForSelector(".grid-stack-item, .device-view", { state: "attached" });
  await page.waitForTimeout(1500);
  if (!scene.cards) {
    await page.getByRole("button", { name: /^(Dieses Gerät|This device)$/ }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("dialog").getByRole("button", { name: "Development", exact: true }).click();
    await page.waitForSelector(".dev-hour, .device-view-development");
  }
  await page.waitForTimeout(1600);
  if (scene.tap) { await page.getByRole("button", { name: scene.tap }).first().tap(); await page.waitForTimeout(700); }
  return { page, context, errors };
}
for (const [name, scene] of onDevice.filter(([name]) => wanted(name))) test(name, async () => {
  const { page, context, errors } = await onPhone(scene);
  try {
    await page.screenshot({ path: path.join(folder, `${name}.png`) });
    expect(await faults(page, scene.tap ? "body" : scene.cards ? ".dashboard" : ".device-view-development")).toEqual([]);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

/* ---------------- turned while something is open ---------------- */
/** What stands where, and how large its letters are: after a turn the same as on a screen that began that way. */
const places = (page: Page, pane: string) => page.evaluate((pane) => [...document.querySelector(pane)!.querySelectorAll<HTMLElement>("*")].filter((el) => !el.closest("svg")).map((el) => {
  const box = el.getBoundingClientRect();
  return box.width ? `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} ${[box.left, box.top, box.width, box.height].map(Math.round).join(" ")} ${Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10} ${el.children.length ? "" : el.textContent!.slice(0, 40)}` : "";
}).filter(Boolean), pane);
const differ = (now: string[], fresh: string[]) => now.flatMap((one, i) => {
  const at = (text: string | undefined) => (text ?? "").split(" "), a = at(one), b = at(fresh[i]);
  return a[0] === b[0] && [1, 2, 3, 4].every((k) => Math.abs(Number(a[k]) - Number(b[k])) <= 2) && a[5] === b[5] ? [] : [`${one}  /  ${fresh[i] ?? "nothing"}`];
});
const turns: [name: string, from: Size, to: Size, scene: Omit<Scene, "name" | "size" | "look">, open?: (page: Page) => Promise<unknown>, kept?: (page: Page) => Promise<unknown>][] = [
  ["page-both", [1280, 800], [800, 1280], { what: "both", profile: withGithub, show: view, pane: ".dev-page" }],
  ["page-one", [480, 800], [800, 480], { what: "one", profile: withGithub, show: view, pane: ".dev-page" }],
  ["page-nobody", [800, 480], [480, 800], { what: "nobody", profile: withGithub, show: view, pane: ".dev-page" }, (page) => page.getByRole("radio", { name: "50 Min." }).click(), async (page) => { expect(await page.getByRole("radio", { name: "50 Min." }).getAttribute("aria-checked")).toBe("true"); }],
  ["dialog-question", [1280, 800], [480, 800], { what: "one", asks: requests.question, pane: ".approval-dialog" }, (page) => page.getByRole("radio", { name: /Zuletzt gekocht/ }).click(), async (page) => { expect(await page.getByRole("radio", { name: /Zuletzt gekocht/ }).getAttribute("aria-checked")).toBe("true"); }],
  // An answer half typed, opened from the page itself.
  ["page-answer", [1280, 800], [800, 1280], { what: "one", asks: requests.own, show: async (page) => { await putOff(page); await view(page); await page.locator(".dev-page").getByRole("button", { name: "Frage beantworten" }).click(); }, pane: ".approval-dialog" }, (page) => page.getByPlaceholder("Eigene Antwort eingeben").fill("Vorratsr"), async (page) => { expect(await page.getByPlaceholder("Eigene Antwort eingeben").inputValue()).toBe("Vorratsr"); }],
  ["page-conversation", [1280, 800], [800, 1280], { what: "both", profile: withGithub, show: async (page) => { await view(page); await page.locator(".dev-hour").getByRole("button", { name: /^Doppelte Fotos finden/ }).click(); }, pane: ".ki" },
  (page) => page.locator(".ki textarea").first().fill("Und bitte auch als Tab"), async (page) => {
    expect(await page.locator(".ki-head h2").textContent()).toBe("Doppelte Fotos finden");
    expect(await page.locator(".ki textarea").first().inputValue()).toBe("Und bitte auch als Tab");
  }],
  ["page-focus", [1280, 800], [800, 1280], { what: "nobody", profile: withGithub, show: view, pane: ".dev-page" }, (page) => page.getByRole("button", { name: "Starten" }).click(), async (page) => {
    expect(await page.getByRole("button", { name: "Fokus beenden" }).count()).toBe(1);
    expect(await page.getByRole("timer").textContent()).toMatch(/^2[45]:\d\d$/);
  }],
  ["dialog-change", [480, 800], [800, 480], { what: "one", asks: requests.change, pane: ".approval-dialog" }, (page) => page.getByText("Genaue Aktion und betroffene Daten").click(), async (page) => { expect(await page.locator(".approval-dialog details").getAttribute("open")).not.toBeNull(); }],
];
for (const [name, from, to, scene, doing, kept] of turns.filter(([name]) => wanted(`turn-${name}`))) test(`turn-${name}`, async () => {
  const at = async (size: Size) => {
    const profile = profileOf(de, false);
    scene.profile?.(profile);
    const bundle = developmentCase(scene.what, "de"), shown = await open(browser, ...size, de, profile, ".deck-dock", scene.asks ? { ...bundle, requests: [scene.asks] } : bundle, { before: (page) => page.clock.install({ time: THREE }) });
    if (!scene.asks) await putOff(shown.page);
    await scene.show?.(shown.page);
    await shown.page.waitForSelector(scene.pane);
    await doing?.(shown.page);
    await shown.page.waitForTimeout(600);
    return shown;
  };
  const turned = await at(from), fresh = await at(to);
  try {
    await turned.page.setViewportSize({ width: to[0], height: to[1] });
    await turned.page.waitForTimeout(1200);
    await turned.page.screenshot({ path: path.join(folder, `turn-${name}.png`) });
    await kept?.(turned.page);
    // (A dialog that scrolls stands where the person left it.)
    for (const { page } of [turned, fresh]) await page.evaluate(() => document.querySelectorAll(".approval-dialog, .approval-dialog *").forEach((el) => { el.scrollTop = 0; }));
    expect(differ(await places(turned.page, scene.pane), await places(fresh.page, scene.pane))).toEqual([]);
    expect([...turned.errors, ...fresh.errors]).toEqual([]);
  } finally { await turned.close(); await fresh.close(); }
});
const phoneTurns: [name: string, from: DeviceScene["size"], to: DeviceScene["size"], scene: Omit<DeviceScene, "size" | "look">, pane: string][] = [
  ["device-both", upright, across, { what: "both" }, ".device-view-development"],
  ["device-one", across, upright, { what: "one" }, ".device-view-development"],
  ["device-tablet", tablet, tall, { what: "both" }, ".device-view-development"],
  ["device-details", upright, across, { what: "limits", cards: [["agents", 0, 0, 6, 2, { agent: "codex" }], ["limits", 0, 2, 6, 3]], tap: "Codex – Details" }, ".widget-sheet, [role=dialog]"],
  ["device-whole", upright, across, { what: "worst", tap: "Ganzen Text zeigen" }, "[role=dialog]"],
];
for (const [name, from, to, scene, pane] of phoneTurns.filter(([name]) => wanted(`turn-${name}`))) test(`turn-${name}`, async () => {
  const turned = await onPhone({ ...scene, look: de, size: from }), fresh = scene.cards ? null : await onPhone({ ...scene, look: de, size: to });
  try {
    await turned.page.setViewportSize(to);
    await turned.page.waitForTimeout(1500);
    await turned.page.screenshot({ path: path.join(folder, `turn-${name}.png`) });
    // What was open is still open, and lies on the screen.
    const box = (await turned.page.locator(pane).first().boundingBox())!;
    expect([box.x >= -1, box.y >= -1, box.x + box.width <= to.width + 1, box.y + box.height <= to.height + 1]).toEqual([true, true, true, true]);
    if (fresh) expect(differ(await places(turned.page, pane), await places(fresh.page, pane))).toEqual([]);
    expect(turned.errors).toEqual([]);
  } finally { await turned.context.close(); await fresh?.context.close(); }
});

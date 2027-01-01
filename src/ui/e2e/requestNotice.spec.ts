import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { closeBrowser } from "./closeBrowser";
import { developmentCase, THREE } from "../showcase/developmentCases";
import { open, profileOf } from "../showcase/editorRig";
import { newWidget } from "../src/profile";
import type { DockItem, PendingRequest, Profile, WidgetKind } from "../src/types";

// Where a request that waits is said (shell/RequestNotice.tsx) in the built interface in Edge, on panels lying and standing: in the menu
// bar, where nothing moves by a pixel; in the head line of an open window; and in a row of its own only where neither is there, never
// under a finger. Demo data only.
test.setTimeout(120_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

const de = { lang: "de" } as const;
type Place = [kind: WidgetKind, lying: [number, number, number, number], standing: [number, number, number, number], config?: object];
/** A dashboard of these cards, on as many pages as asked for. */
const dashboard = (tall: boolean, ...pages: Place[][]): Profile => {
  const p = profileOf(de, tall);
  p.shortcuts = [];
  p.layouts.standard = pages.map((cards, n) => ({ id: `page-${n}`, name: `Seite ${n + 1}`, fine: true, widgets: cards.map(([kind, [x, y, w, h], up, config], i) => ({ ...newWidget(kind), id: `card-${n}-${i}`, x, y, w, h, portrait: { x: up[0], y: up[1], w: up[2], h: up[3] }, config: { ...newWidget(kind).config, ...config } })) }));
  return p;
};
const codex: Place = ["agents", [0, 0, 12, 6], [0, 0, 12, 8], { agent: "codex" }], claude: Place = ["agents", [12, 0, 12, 6], [0, 8, 12, 8], { agent: "claude" }];
const others: Place[] = [["clock", [0, 6, 8, 6], [0, 16, 6, 8]], ["mixer", [8, 6, 16, 6], [6, 16, 6, 8]]];
const asked = developmentCase("both").requests[0];
const more = { key: "other", agent: "Codex", connectionId: "demo", sessionId: "somewhere", project: "Fotoarchiv", method: "item/commandExecution/requestApproval", stale: false, createdAt: new Date(THREE).toISOString(), payload: { command: ["git", "push"] }, choices: ["accept", "decline"] } as unknown as PendingRequest;

/** The host says which requests wait now. */
const say = (page: Page, requests: PendingRequest[]) => page.evaluate((list) => (window as unknown as { __showcaseSetRequests: (list: unknown[]) => void }).__showcaseSetRequests(list), requests);
/** Every request opens its dialog once by itself: put off, one after the other. */
async function putOff(page: Page, requests: PendingRequest[]) {
  for (const { sessionId } of requests) {
    const dialog = page.locator(".approval-dialog").filter({ hasText: sessionId });
    await dialog.locator(".dialog-header .icon-button").click();
    await expect(dialog).toHaveCount(0);
  }
}
async function show(width: number, height: number, profile: Profile, requests: PendingRequest[] = [asked], look: { lang: "de"; text?: number } = de) {
  const shown = await open(browser, width, height, look, profile, ".deck-dock", { ...developmentCase("both"), requests }, { before: (page) => page.clock.install({ time: THREE }), context: { hasTouch: true } });
  await putOff(shown.page, requests);
  await shown.page.waitForTimeout(700);
  return shown;
}
const pill = (page: Page) => page.locator(".pending-float"), asks = (page: Page) => page.locator(".deck-dock > .dock-asks");
const spoken = "Freigabe wartet: Claude Code, Befehl ausführen: npm test -- regale";
/** Where everything stands that somebody may be about to touch, to a hundredth of a pixel. */
const places = (page: Page, of = ".deck-dock, .deck-dock > *, .dashboard, .widget, .page-dots, .fader") => page.evaluate((of) => [...document.querySelectorAll(of)].map((one, i) => { const { x, y, width, height } = one.getBoundingClientRect(); return `${i} ${one.getAttribute("data-dock") ?? one.className.toString().split(" ")[0]}: ${[x, y, width, height].map((n) => n.toFixed(2)).join(" ")}`; }), of);
/** What the pill lies on: buttons, titles, the words of a card – and whether it is whole on the screen. */
const under = (page: Page) => page.evaluate(() => {
  const own = document.querySelector(".pending-float")!, box = own.getBoundingClientRect(), wrong: string[] = [];
  if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) wrong.push("not whole on the screen");
  if (Math.round(box.height) < 44 || Math.round(box.width) < 44) wrong.push(`${box.width} x ${box.height} px`);
  for (const one of document.querySelectorAll<HTMLElement>("button, input, h1, h2, h3, [role=slider], .widget, .deck-dock, .dialog-title, .dialog-header p")) {
    const whole = one.getBoundingClientRect(), r = { left: whole.left, top: whole.top, right: whole.right, bottom: whole.bottom };
    // Only what is seen of it: a list that scrolls ends at its own edge.
    for (let up = one.parentElement; up; up = up.parentElement) {
      if (getComputedStyle(up).overflowY === "visible") continue;
      const edge = up.getBoundingClientRect();
      Object.assign(r, { left: Math.max(r.left, edge.left), top: Math.max(r.top, edge.top), right: Math.min(r.right, edge.right), bottom: Math.min(r.bottom, edge.bottom) });
    }
    if (one === own || r.right <= r.left || r.bottom <= r.top || !one.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    // (Behind an open window nothing can be pressed.)
    const dialog = [...document.querySelectorAll(".dialog-backdrop")].at(-1);
    if (dialog && !dialog.contains(one)) continue;
    // A title is as wide as its line: its words count.
    if (/^H\d$/.test(one.tagName) || one.matches("p, .dialog-title")) {
      const walk = document.createTreeWalker(one, NodeFilter.SHOW_TEXT), range = document.createRange();
      let end = r.left;
      while (walk.nextNode()) { range.selectNodeContents(walk.currentNode); for (const word of range.getClientRects()) end = Math.max(end, word.right); }
      r.right = Math.min(r.right, end);
    }
    if (Math.min(r.right, box.right) - Math.max(r.left, box.left) > 1 && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 1) wrong.push(`${one.tagName.toLowerCase()}.${String(one.className).split(" ")[0]} "${(one.textContent ?? "").slice(0, 30)}"`);
  }
  return wrong;
});

/** The usual bar, and one without "KI-Center": there "Meldungen" stands for the request. */
const bars = [["KI-Center", "agents", undefined], ["Meldungen", "notifications", ["views", "audio", "discord", "notifications", "settings"]]] as const;
const withBar = (profile: Profile, items?: readonly string[]) => { if (items) profile.settings.dockItems = [...items] as DockItem[]; return profile; };

for (const [name, item, items] of bars) for (const [width, height, word] of [[800, 480, true], [1280, 800, true], [480, 800, false], [1920, 480, true]] as const) test(`at ${width} x ${height}: the menu bar says it at „${name}“ and nothing moves by a pixel`, async () => {
  const { page, errors, close } = await show(width, height, withBar(dashboard(height > width, [codex, ...others]), items), []), entry = (page: Page) => page.locator(`.deck-dock > [data-dock=${item}]`), mark = entry(page).locator(".unread-dot");
  await expect(entry(page)).toHaveAccessibleName(name);
  // Other messages have their mark; it makes way for the request and comes back.
  const marked = await mark.count();
  const before = await places(page);
  expect(before.length).toBeGreaterThan(12);
  await say(page, [asked]);
  // Its dialog comes by itself; put off, the entry stands for it.
  await putOff(page, [asked]);
  await expect(asks(page)).toHaveAccessibleName(spoken);
  await expect(asks(page)).toHaveAttribute("data-dock", item);
  await expect(mark).toHaveCount(0);
  await expect(pill(page)).toHaveCount(0);
  await page.waitForTimeout(700);
  expect(await places(page)).toEqual(before);
  // The words where they have room, else the shield with the number; whole in both cases.
  expect(await asks(page).evaluate((button) => [...button.querySelectorAll<HTMLElement>("b")].filter((one) => one.offsetWidth).map((one) => [one.textContent, one.scrollWidth <= one.clientWidth && one.scrollHeight <= button.clientHeight]))).toEqual([[word ? "Freigabe wartet" : "1", true]]);
  await asks(page).tap();
  await expect(page.locator(".approval-dialog")).toContainText("npm test -- regale");
  await page.locator(".approval-dialog .dialog-header .icon-button").click();
  await expect(asks(page)).toHaveCount(1);
  await say(page, []);
  await expect(asks(page)).toHaveCount(0);
  await expect(entry(page)).toHaveAccessibleName(name);
  await expect(mark).toHaveCount(marked);
  expect(await places(page)).toEqual(before);
  expect(errors).toEqual([]);
  await close();
});

test("the bar stays itself while a card shows the request, and names the one that none shows", async () => {
  const { page, close } = await show(1280, 800, dashboard(false, [codex, claude, ...others], others), [asked, more]);
  await expect(page.locator(".dev-card [data-shows-request]")).toHaveCount(2);
  await expect(asks(page)).toHaveCount(0);
  await expect(pill(page)).toHaveCount(0);
  // Another page: nobody shows them any more.
  await page.getByRole("button", { name: "Seite 2: Seite 2" }).evaluate((button) => (button as HTMLElement).click());
  await expect(asks(page)).toContainText("2 Freigaben warten");
  await page.getByRole("button", { name: "Seite 1: Seite 1" }).evaluate((button) => (button as HTMLElement).click());
  await expect(asks(page)).toHaveCount(0);
  await close();
  const one = await show(1280, 800, dashboard(false, [claude, ...others]), [asked, more]);
  await expect(asks(one.page)).toHaveAccessibleName("Freigabe wartet: Codex, Befehl ausführen: git push");
  await asks(one.page).tap();
  await expect(one.page.locator(".approval-dialog")).toContainText("git push");
  await one.close();
});

for (const [width, height] of [[1280, 800], [800, 480], [480, 800]] as const) test(`at ${width} x ${height}: a window has it in its head line, or below, and does not move`, async () => {
  const { page, errors, close } = await show(width, height, dashboard(height > width, others));
  for (const window of ["Einstellungen", "Mixer", "Ansichten"]) {
    await say(page, []);
    await page.getByRole("navigation", { name: "Hauptaktionen" }).getByRole("button", { name: window, exact: true }).click();
    await page.waitForTimeout(900);
    const of = ".dialog-backdrop > *, .dialog-backdrop button, .dialog-header, .widget", before = await places(page, of);
    await say(page, [asked]);
    // (Upright, the small window "Ansicht wählen" has no room in its head line, but below itself.)
    await expect(pill(page), window).toHaveAttribute("data-in", window === "Ansichten" && width === 480 ? "below" : "head");
    await expect(pill(page)).toHaveAccessibleName(spoken);
    expect(await under(page), window).toEqual([]);
    await page.waitForTimeout(700);
    expect(await places(page, of), window).toEqual(before);
    if (window === "Mixer") {
      await pill(page).tap();
      await expect(page.locator(".approval-dialog")).toBeVisible();
      await page.locator(".approval-dialog .dialog-header .icon-button").click();
      await expect(pill(page)).toHaveAttribute("data-in", "head");
    }
    await page.keyboard.press("Escape");
    await expect(page.locator(".dialog-backdrop")).toHaveCount(0);
    await expect(pill(page)).toHaveCount(0);
    await expect(asks(page)).toHaveCount(1);
  }
  // The list "Meldungen" offers the request itself.
  await page.getByRole("navigation", { name: "Hauptaktionen" }).getByRole("button", { name: "Meldungen", exact: true }).click();
  await expect(page.locator(".notification-requests [data-shows-request]")).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(pill(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await close();
});

test("the views of the PC keep it in the menu bar, turned as well", async () => {
  const { page, errors, close } = await show(1280, 800, dashboard(false, others));
  for (const name of ["Gaming", "Medien", "Discord", "Development"]) {
    await page.getByRole("button", { name: "Ansichten", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
    await expect(page.locator(".dialog-backdrop")).toHaveCount(0);
    // (The Development page has a card for it.)
    await expect(asks(page)).toHaveCount(name === "Development" ? 0 : 1);
    await expect(pill(page)).toHaveCount(0);
    if (name !== "Gaming") continue;
    for (const [w, h] of [[800, 1280], [1280, 800]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700); await expect(asks(page)).toHaveCount(1); await expect(pill(page)).toHaveCount(0); }
  }
  expect(errors).toEqual([]);
  await close();
});

/** A finger on a column of the mixer, and which targets the host was told of. */
async function pull(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { told: string[]; chrome: { webview: { postMessage: (message: { method: string; args?: object }) => void } } }, view = w.chrome.webview, post = view.postMessage;
    w.told = [];
    view.postMessage = (message) => { if (message.method.startsWith("audio.")) w.told.push(JSON.stringify([message.method, { ...message.args, value: undefined, volume: undefined }])); post(message); };
  });
  const fader = page.locator(".widget .fader").first(), slider = fader.locator("[role=slider]"), cdp = await page.context().newCDPSession(page), box = (await fader.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height * .45;
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", dy = 0) => {
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y + dy, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
    // (Until the page has drawn it.)
    await page.waitForTimeout(80);
  };
  const value = async () => Number(await slider.getAttribute("aria-valuenow"));
  await touch("touchStart");
  for (let dy = 5; dy <= 30; dy += 5) await touch("touchMove", dy);
  await expect(fader).toHaveAttribute("data-dragging", "true");
  return { fader, touch, value, place: async () => JSON.stringify(await fader.boundingBox()), told: () => page.evaluate(() => [...new Set((window as unknown as { told: string[] }).told)]) };
}

for (const [name, , items] of bars) for (const [width, height] of [[1280, 800], [480, 800]] as const) test(`at ${width} x ${height}: a request that arrives does not disturb a finger on the mixer (bar with „${name}“)`, async () => {
  const { page, errors, close } = await show(width, height, withBar(dashboard(height > width, [codex, ...others]), items), []), { fader, touch, value, place, told } = await pull(page);
  const at = await place(), first = await value();
  await touch("touchMove", 40);
  const step = await value() - first;
  await say(page, [asked]);
  await expect(page.locator(".approval-dialog")).toBeVisible();
  await page.waitForTimeout(500);
  // The finger rests: the value, too. It goes on: so does the value, by the same measure.
  expect([await value(), await place()]).toEqual([first + step, at]);
  await touch("touchMove", 50);
  expect(Math.abs(await value() - first - 2 * step)).toBeLessThanOrEqual(1);
  await expect(fader).toHaveAttribute("data-dragging", "true");
  const last = await value();
  await touch("touchEnd");
  await page.waitForTimeout(300);
  expect([await value(), await place(), (await told()).length]).toEqual([last, at, 1]);
  expect(errors).toEqual([]);
  await close();
});

test("a bar with neither entry: the row waits for the finger and 600 ms, and the pull goes on", async () => {
  const profile = dashboard(false, [codex, ...others]);
  profile.settings.dockItems = ["views", "audio", "settings"] as DockItem[];
  const { page, errors, close } = await show(1280, 800, profile);
  await expect(pill(page)).toHaveAttribute("data-in", "row");
  expect(await under(page)).toEqual([]);
  // Answered, and the same one again: put off already, so it opens nothing.
  await say(page, []);
  await expect(pill(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  const { fader, touch, value, place } = await pull(page), at = await place(), held = await value();
  await say(page, [asked]);
  await page.waitForTimeout(1500);
  expect([await pill(page).count(), await value(), await place()]).toEqual([0, held, at]);
  await touch("touchMove", 45);
  await expect(fader).toHaveAttribute("data-dragging", "true");
  const last = await value();
  expect(last).toBeLessThan(held);
  const since = Date.now();
  await touch("touchEnd");
  await page.waitForTimeout(350);
  expect(await pill(page).count()).toBe(0);
  await expect(pill(page)).toHaveCount(1);
  expect(Date.now() - since).toBeGreaterThanOrEqual(580);
  expect(await value()).toBe(last);
  // Now the page is lower, and the notice lies on nothing.
  await page.waitForTimeout(500);
  expect(await under(page)).toEqual([]);
  // The dialog it opens stands still, and so does the page behind it.
  await pill(page).tap();
  await expect(page.locator(".approval-dialog")).toBeVisible();
  await page.waitForTimeout(400);
  const dialog = await places(page, ".approval-dialog, .approval-dialog button, .widget");
  await page.waitForTimeout(900);
  expect(await places(page, ".approval-dialog, .approval-dialog button, .widget")).toEqual(dialog);
  expect(errors).toEqual([]);
  await close();
});

/* ---------------- "Im KI-Center ansehen" in the dialog ---------------- */

const see = (page: Page) => page.locator(".approval-dialog .approval-see");
const ask = (tool_name: string, tool_input: object, id: string, choices: string[]) => ({ ...asked, sessionId: id, choices, payload: { cwd: "C:/Projekte/Rezeptbuch", tool_name, tool_input } }) as unknown as PendingRequest;
const real = "0c1b2a3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const kinds = {
  command: ask("Bash", { command: "npm test -- regale", description: "Führt die Tests der Regale aus" }, real, ["accept", "decline"]),
  question: ask("AskUserQuestion", { questions: [{ question: "Wie sollen die Rezepte im Regal sortiert sein?", header: "Sortierung", multiSelect: false, options: [{ label: "Nach Name", description: "Von A bis Z" }, { label: "Zuletzt gekocht", description: "Was du oft machst, steht vorn" }] }] }, real, ["answer", "decline"]),
};
/** The dialog with this request; the KI-Center has its conversation, or not. */
async function dialog(width: number, height: number, text: number, request: PendingRequest, known: boolean) {
  const bundle = developmentCase("both"), claudeState = (bundle.snapshot as unknown as { claude: { sessions: { id: string }[] } }).claude;
  claudeState.sessions = claudeState.sessions.map((session) => (session.id === "list" ? { ...session, id: known ? real : "unknown" } : session));
  const profile = dashboard(height > width, others);
  profile.settings.fontScale = text;
  const shown = await open(browser, width, height, { ...de, text }, profile, ".deck-dock", { ...bundle, requests: [request] }, { before: (page) => page.clock.install({ time: THREE }), context: { hasTouch: true } });
  await expect(shown.page.locator(".approval-dialog")).toBeVisible();
  await shown.page.waitForTimeout(500);
  return shown;
}
for (const [width, height, text] of [[480, 800, 1], [480, 800, 1.4], [800, 480, 1], [800, 480, 1.4], [1280, 800, 1], [1280, 800, 1.4]] as const) for (const [kind, request] of Object.entries(kinds)) test(`at ${width} x ${height}, text ${text}: the way to the KI-Center moves nothing in the dialog (${kind})`, async () => {
  const of = ".approval-dialog, .approval-dialog *:not(.approval-see)", without = await dialog(width, height, text, request, false), before = await places(without.page, of);
  await expect(see(without.page)).toHaveCount(0);
  await without.close();
  const { page, errors, close } = await dialog(width, height, text, request, true);
  expect(await places(page, of)).toEqual(before);
  await expect(see(page)).toHaveCount(1);
  // The first focus is elsewhere, and where the button is to be seen it is high enough and touches no word and no other button.
  const found = await see(page).evaluate((own) => {
    const words = (one: Element) => { const walk = document.createTreeWalker(one, NodeFilter.SHOW_TEXT), range = document.createRange(), all: DOMRect[] = []; while (walk.nextNode()) { range.selectNodeContents(walk.currentNode); all.push(...range.getClientRects()); } return all; };
    const mine = words(own), box = own.getBoundingClientRect(), cross = (a: DOMRect, b: DOMRect) => a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1, rest = [...document.querySelectorAll(".approval-dialog button")].filter((one) => one !== own);
    const seen = getComputedStyle(own).visibility === "visible", texts = [...document.querySelectorAll(".approval-dialog h2, .approval-dialog p, .approval-heading strong, .approval-heading span")].flatMap(words);
    return { focused: document.activeElement === own, seen, high: Math.round(box.height), touches: seen && (mine.some((m) => texts.some((w) => cross(m, w))) || rest.some((one) => cross(box, one.getBoundingClientRect()))), answers: !!own.closest(".approval-answers"),
      near: seen && [...document.querySelectorAll(".approval-dialog .dialog-actions button")].map((one) => one.getBoundingClientRect()).some((one) => Math.max(one.left - box.right, box.left - one.right, one.top - box.bottom, box.top - one.bottom) < 32 || (one.top < box.bottom && one.bottom > box.top && Math.max(one.left - box.right, box.left - one.right) < 64)) };
  });
  // (On the two small panels with large text there is no room for it at a distance from the answers: it is not there.)
  expect(found).toEqual({ focused: false, seen: !(text === 1.4 && width < 1000), high: 44, touches: false, answers: false, near: false });
  expect(errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("dialog.png") });
  if (process.env.EMBERDECK_SEE_OUT) await page.screenshot({ path: `${process.env.EMBERDECK_SEE_OUT}/see-${kind}-${width}x${height}-${text}.png` });
  await close();
});

test("looking at the conversation answers nothing: the request goes on waiting and is asked anew", async () => {
  const { page, errors, close } = await dialog(1280, 800, 1, kinds.command, true), allow = page.locator(".approval-dialog").getByRole("button", { name: "Erlauben" });
  await page.waitForTimeout(700);
  await expect(allow).not.toHaveAttribute("aria-disabled", "true");
  await see(page).tap();
  await expect(page.locator(".approval-dialog")).toHaveCount(0);
  await expect(page.locator(".ki-head h2")).toHaveText("Einkaufsliste nach Regal sortieren");
  expect(await page.evaluate(() => !!document.activeElement?.closest(".ki-dialog"))).toBe(true);
  // There it stands in the dock, still unanswered.
  await expect(page.locator(".ki-ask")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ki-dialog")).toHaveCount(0);
  await expect(asks(page)).toHaveAccessibleName(/^Freigabe wartet: Claude Code/);
  await asks(page).tap();
  await expect(allow).toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(1100);
  await expect(allow).not.toHaveAttribute("aria-disabled", "true");
  expect(errors).toEqual([]);
  await close();
});

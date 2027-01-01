// Turning the device while something is open or under the finger: the cards stay, so a volume that is pulled keeps its last value and
// a sheet stays open, on every turn. The view "Medien" too, whose parts move and partly go: what a button opened outlives the button. The built phone page with invented demo data, in Microsoft Edge with a real touch of the browser.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser } from "@playwright/test";
import { demoBundle, eveningSound } from "../showcase/demo-data";
import { openDevice, openPanel, showDevicePage, showPage } from "../showcase/discordRig";
import { DemoPc, openPhone, phoneBrowser } from "../showcase/phonePages";
import { previewProfile } from "../src/preview/previewHost";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import type { DeviceLayout, WidgetKind } from "../src/types";
import { closeBrowser } from "./closeBrowser";

const version = (JSON.parse(readFileSync(path.resolve("package.json"), "utf8")) as { version: string }).version;
let browser: Browser;
test.beforeAll(async () => { browser = await phoneBrowser(); });
test.afterAll(async () => { await closeBrowser(browser); });

const upright = { width: 390, height: 844 }, across = { width: 844, height: 390 };
/** Kind and place, turned (12 × 6) and upright (6 × 12). */
const cards: [WidgetKind, [number, number, number, number], [number, number, number, number]][] = [
  ["mixer", [0, 0, 6, 3], [0, 0, 6, 4]], ["volume", [6, 0, 3, 3], [0, 4, 3, 3]], ["controls", [9, 0, 3, 3], [3, 4, 3, 3]], ["audiodevices", [0, 3, 6, 3], [0, 7, 6, 3]]];
async function open() {
  const p = defaultProfile(), bundle = demoBundle();
  Object.assign(p.settings, { schema: profileSchema, language: "de", autoMode: false, reducedMotion: true, onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } } });
  p.deviceLayouts = [{ id: "demo-phone-page", name: "Demo", form: "phone", mode: "custom", hidden: [], autoViews: false, orientation: "auto", standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false },
    pages: [{ id: "one", name: "Home", widgets: cards.map(([kind, [x, y, w, h], up]) => ({ ...newWidget(kind), id: kind, x, y, w, h, portrait: { x: up[0], y: up[1], w: up[2], h: up[3] } })) }] } as DeviceLayout];
  Object.assign(bundle.snapshot, { audio: { ...eveningSound(true), levels: true } });
  // Every volume the PC is told, in percent.
  const pc = new DemoPc(version, bundle, previewProfile(p, "demo-phone-page")), told: number[] = [], answering = pc as unknown as { answer(method: string, args: Record<string, unknown>, key: Uint8Array): unknown }, usual = answering.answer.bind(pc);
  answering.answer = (method, args, key) => { if (method === "audio.set" && typeof args.volume === "number") told.push(Math.round(args.volume * 100)); return usual(method, args, key); };
  const { page, context } = await openPhone(browser, pc, { as: "android", language: "de", timeZone: "Europe/Berlin" });
  await page.setViewportSize(upright);
  await expect(page.locator('[gs-id="mixer"] .fader').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(800);
  return { page, context, told };
}

for (const kind of ["mixer", "volume", "controls"] as const) test(`${kind}: turned while it is pulled, a volume lets go and keeps its value`, async () => {
  const { page, context, told } = await open(), fader = page.locator(`[gs-id="${kind}"] .fader`).first(), slider = fader.locator('[role="slider"]'), cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
  const box = (await fader.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height * .6, before = Number(await slider.getAttribute("aria-valuenow"));
  await touch("touchStart", x, y);
  for (let i = 1; i <= 7; i++) await touch("touchMove", x, y + i * 5);
  await expect(fader).toHaveAttribute("data-dragging", "true");
  // (The browser hands over a finger's last moves with the next picture.)
  await page.waitForTimeout(200);
  const pulled = Number(await slider.getAttribute("aria-valuenow"));
  expect(pulled).toBeLessThan(before);
  await page.setViewportSize(across);
  // The finger is still down, now somewhere else on the turned page.
  await touch("touchMove", 20, 20).catch(() => undefined);
  await touch("touchMove", 700, 300).catch(() => undefined);
  await expect(fader).not.toHaveAttribute("data-dragging", "true");
  expect(Number(await slider.getAttribute("aria-valuenow"))).toBe(pulled);
  await expect.poll(() => told.at(-1)).toBe(pulled);
  await touch("touchEnd").catch(() => undefined);
  await context.close();
});

test("a card's sheet stays open over every turn, and closes as usual", async () => {
  const { page, context } = await open(), sheet = page.getByRole("dialog", { name: "Audiomixer" });
  await page.locator('[gs-id="mixer"]').getByRole("button", { name: /weitere anzeigen|Mixer öffnen/ }).first().evaluate((button) => (button as HTMLElement).click());
  await expect(sheet).toBeVisible();
  for (const size of [across, upright, across]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    await expect(sheet).toBeVisible();
    // It has the new size, and the microphone is the last row.
    const box = (await sheet.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height + 1);
    await expect(sheet.locator(".mix-rows > li").last()).toContainText("Mikro");
  }
  await sheet.getByRole("button", { name: "Schließen" }).click();
  await expect(sheet).toHaveCount(0);
  await context.close();
});

/* The Discord view, a page of its own (discord/DiscordPage.tsx), with invented people (showcase/demo-discord.ts). */
const fits = async (part: import("@playwright/test").Locator, size: { width: number; height: number }) => {
  const box = (await part.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(size.height + 1);
};
async function discord(round: "four" | "thirty") {
  const told: { action?: string; id?: string; mute?: boolean }[] = [], volumes: number[] = [];
  const { page, errors, close } = await openDevice(browser, [upright.width, upright.height], { lang: "de" }, { round, de: true }, { told: (method, args) => { const { sessions } = args as { sessions?: { volume?: number }[] }, volume = sessions?.[0]?.volume; if (method === "discord.action") told.push(args); else if (method === "audio.set" && typeof volume === "number") volumes.push(Math.round(volume * 100)); } });
  await showDevicePage(page);
  return { page, errors, close, told, volumes };
}

test("Discord: the menu with a server open stays over every turn, and back leads to the servers", async () => {
  const { page, errors, close } = await discord("four"), sheet = page.locator(".discord-sheet");
  await page.getByRole("tab", { name: /^Kanäle/ }).click();
  await page.getByRole("button", { name: "Alle Server" }).click();
  await sheet.locator(".discord-part li:not(.dc-channel) > button").nth(1).click();
  await expect(sheet.locator(".widget-sheet-title")).toHaveText("Lantern Woods");
  for (const size of [across, upright, across]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    await expect(sheet.locator(".widget-sheet-title")).toHaveText("Lantern Woods");
    await expect(sheet.locator('[data-level="2"] .dc-row-button').first()).toBeVisible();
    await fits(sheet, size);
  }
  await sheet.getByRole("button", { name: "Zurück" }).click();
  await expect(sheet.locator(".widget-sheet-title")).toHaveText("Spieleabend");
  await sheet.getByRole("button", { name: "Schließen" }).click();
  await expect(sheet).toHaveCount(0);
  // The button that opened it is gone on the turned page: the focus is on the one that stands there now, not lost.
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest(".discord-page"))).toBe(true);
  expect(errors).toEqual([]);
  await close();
});

test("Discord: turned while a program is pulled, its volume lets go and keeps its value", async () => {
  const { page, close, volumes } = await discord("four"), fader = page.locator(".dc-levels .fader").first(), slider = fader.locator('[role="slider"]'), cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
  const box = (await fader.boundingBox())!, x = box.x + box.width * .6, y = box.y + box.height / 2, before = Number(await slider.getAttribute("aria-valuenow"));
  await touch("touchStart", x, y);
  for (let i = 1; i <= 7; i++) await touch("touchMove", x - i * 6, y);
  await expect(fader).toHaveAttribute("data-dragging", "true");
  await page.waitForTimeout(200);
  const pulled = Number(await slider.getAttribute("aria-valuenow"));
  expect(pulled).toBeLessThan(before);
  await page.setViewportSize(across);
  await touch("touchMove", 20, 20).catch(() => undefined);
  await touch("touchMove", 700, 300).catch(() => undefined);
  await expect(page.locator('.dc-levels .fader[data-dragging="true"]')).toHaveCount(0);
  await expect.poll(() => volumes.at(-1)).toBe(pulled);
  await touch("touchEnd").catch(() => undefined);
  await close();
});

test("Discord: a call of many people has everybody on every turn, and who was muted with a tap stays so", async () => {
  const { page, close, told } = await discord("thirty"), people = page.locator(".dc-stage .dc-person"), muted = page.locator(".dc-stage .dc-person[data-local]");
  await expect(people).toHaveCount(30);
  await people.filter({ hasText: "Toni" }).getByRole("button").tap();
  // (On its side the phone has room for the faces of thirty people only, without their names.)
  await expect(muted).toHaveCount(1);
  await expect(muted).toHaveAttribute("aria-label", /^Toni, für dich stumm/);
  expect(told.filter(({ action }) => action === "userMute")).toEqual([expect.objectContaining({ mute: true })]);
  for (const size of [across, upright]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    await expect(people).toHaveCount(30);
    await expect(muted).toHaveCount(1);
    await expect(muted).toHaveAttribute("aria-label", /^Toni, für dich stumm/);
  }
  await people.filter({ hasText: "Toni" }).getByRole("button").tap();
  await expect(muted).toHaveCount(0);
  await close();
});

/** Every moving picture there is, and the place it is drawn in (over plain http a browser has no decoder, so it plays there in an <img>). */
const movingPictures = (page: import("@playwright/test").Page) => page.evaluate(() => [...document.querySelectorAll('canvas, img[src^="data:image/gif"]')].filter((canvas) => canvas.closest(".dc-face, .deck-picture, .discord-logo")).map((canvas) => { const a = canvas.getBoundingClientRect(), b = canvas.parentElement!.getBoundingClientRect(); return { place: canvas.parentElement!.className, wide: a.width, off: Math.max(Math.abs(a.width - b.width), Math.abs(a.height - b.height), Math.abs(a.left - b.left), Math.abs(a.top - b.top)) }; }).filter(({ wide }) => wide > 0));
test("Discord: a moving own picture is as large as its place, on the cards, the page and the window of the PC and on a phone", async () => {
  const look = { lang: "de" as const }, whole = async (page: import("@playwright/test").Page, at: string, least: number) => {
    await expect.poll(async () => (await movingPictures(page)).length, { message: at }).toBeGreaterThanOrEqual(least);
    for (const one of await movingPictures(page)) expect(one.off, `${at}: ${one.place} ${one.wide}`).toBeLessThanOrEqual(1);
  };
  for (const round of ["free", "one", "four"] as const) {
    const { page, close } = await openPanel(browser, [1280, 800], look, { round, de: true, moves: true }, { cards: [["discord", 0, 0, 9, 8], ["discord", 9, 0, 8, 4], ["discord", 0, 8, 24, 4]] });
    await whole(page, `cards, ${round}`, 2);
    await showPage(page, look);
    if (round !== "free") {
      await whole(page, `page, ${round}`, 2);
      await page.getByRole("button", { name: /^Alle Server/ }).first().click();
      await whole(page, `window, ${round}`, 3);
    }
    await close();
    // (Outside a call the phone's card has the own picture only where the words leave room for it.)
    if (round === "free") continue;
    const phone = await openDevice(browser, [upright.width, upright.height], look, { round, de: true, moves: true }, { cards: [["discord", 0, 0, 12, 6], ["discord", 0, 6, 12, 3]] });
    await whole(phone.page, `phone cards, ${round}`, round === "four" ? 1 : 2);
    await phone.close();
  }
});

test("Discord: the window of an upright and a turned panel keeps the server that is open", async () => {
  const look = { lang: "de" as const }, { page, errors, close } = await openPanel(browser, [1280, 800], look, { round: "four", de: true }), dialog = page.locator(".dc-window");
  await showPage(page, look);
  await page.getByRole("button", { name: /^Alle Server/ }).first().click();
  await dialog.locator(".dc-win-side").getByRole("button", { name: "Lantern Woods", exact: true }).click();
  for (const [width, height] of [[800, 1280], [480, 800], [800, 480], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    await expect(dialog.locator(".dc-level-head h3"), `${width} x ${height}`).toHaveText("Lantern Woods");
    await fits(dialog, { width, height });
  }
  expect(errors).toEqual([]);
  await close();
});

/* ---- The view "Medien", a page of its own ---- */
/** Opens it while a paused Spotify plays for a connected account (a place that is pulled to stays there). `sent`: every command the
 * page sent, with its arguments. */
async function openMedia() {
  const p = defaultProfile(), bundle = demoBundle();
  Object.assign(p.settings, { schema: profileSchema, language: "de", autoMode: false, reducedMotion: true, onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } } });
  p.deviceLayouts = [{ id: "demo-phone-page", name: "Demo", form: "phone", mode: "auto", hidden: [], autoViews: true, orientation: "auto", standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false } } as DeviceLayout];
  const media = bundle.snapshot.media as unknown as Record<string, unknown>, app = (id: string, name: string) => ({ id, name, icon: null, running: false });
  const answers = { "media.control": () => true, "media.apps": () => [app("spotify", "Spotify"), app("demo-radio", "Demo Radio"), app("podcast-box", "Podcast Box")],
    "spotify.read": () => ({ connected: true, active: true, playing: false, liked: true, premium: true, track: { ...bundle.spotify.current, name: media.title }, items: bundle.spotify.next }) };
  Object.assign(bundle.snapshot, { audio: { ...eveningSound(true), levels: true }, media: { ...media, source: "Spotify", appName: "Spotify", playing: false, position: 60, duration: 240, controls: { play: true, next: true, previous: true, seek: true, shuffle: true, repeat: true } } });
  const pc = new DemoPc(version, bundle, previewProfile(p, "demo-phone-page"), { answers }), sent: [string, Record<string, unknown>][] = [], answering = pc as unknown as { answer(method: string, args: Record<string, unknown>, key: Uint8Array): unknown }, usual = answering.answer.bind(pc);
  answering.answer = (method, args, key) => { sent.push([method, args]); return usual(method, args, key); };
  const { page, context } = await openPhone(browser, pc, { as: "android", language: "de", timeZone: "Europe/Berlin" });
  await page.setViewportSize(upright);
  await page.locator(".remote-sheet-open").click();
  await page.locator(".remote-sheet").getByRole("button", { name: "Medien", exact: true }).click();
  await expect(page.locator(".mp .disc")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(800);
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
  return { page, context, sent, touch };
}

test("Medien: the library stays open with what was typed, on every turn", async () => {
  const { page, context } = await openMedia(), library = page.getByRole("dialog", { name: "Spotify" }), field = library.locator(".sp-search input");
  await page.getByRole("button", { name: /Spotify-Bibliothek öffnen/ }).first().click();
  await library.getByRole("tab", { name: "Suche" }).click();
  await field.fill("Paper Lanterns");
  for (const size of [across, { width: 740, height: 360 }, upright]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    await expect(field).toHaveValue("Paper Lanterns");
    await expect(field).toBeFocused();
    const box = (await library.boundingBox())!, at = (await field.boundingBox())!;
    expect(Math.round(box.x + box.width)).toBeLessThanOrEqual(size.width);
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(size.height);
    // The field itself is in sight, not only the window around it.
    expect(at.y >= box.y && at.y + at.height <= box.y + box.height).toBe(true);
  }
  await library.getByRole("button", { name: "Schließen" }).click();
  await expect(library).toHaveCount(0);
  await context.close();
});

for (const [opens, title] of [["Player und Apps", "Player und Apps"], ["Sleep-Timer", "Sleep-Timer"], [/^Ausgabegerät/, "Ausgabegerät"]] as const) test(`Medien: the sheet „${title}“ stays open on every turn`, async () => {
  const { page, context } = await openMedia(), sheet = page.getByRole("dialog", { name: title });
  await page.getByRole("button", { name: opens }).first().click();
  await expect(sheet).toBeVisible();
  for (const size of [across, upright, { width: 740, height: 360 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(Math.round(box.x + box.width)).toBeLessThanOrEqual(size.width);
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(size.height);
  }
  await sheet.getByRole("button", { name: "Schließen" }).click();
  await expect(sheet).toHaveCount(0);
  await context.close();
});

test("Medien: turned while the ring is pulled, it lets go and jumps once, to its last place", async () => {
  const { page, context, sent, touch } = await openMedia(), ring = page.locator(".mp .disc-hold"), at = async () => Number(await ring.getAttribute("aria-valuenow"));
  const box = (await page.locator(".mp .disc").boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2, r = box.width / 2 * .94;
  // From the right side of the ring to the bottom: from a quarter of the title to its middle.
  await touch("touchStart", x + r, y);
  for (let i = 1; i <= 6; i++) { const angle = i / 6 * Math.PI / 2; await touch("touchMove", x + r * Math.cos(angle), y + r * Math.sin(angle)); }
  await page.waitForTimeout(200);
  await expect(page.locator(".mp .disc-time")).toBeVisible();
  const pulled = await at();
  expect(Math.abs(pulled - 120)).toBeLessThanOrEqual(2);
  await page.setViewportSize(across);
  await touch("touchMove", 40, 40).catch(() => undefined);
  await touch("touchMove", 300, 60).catch(() => undefined);
  await expect(page.locator(".mp .disc-time")).toHaveCount(0);
  await touch("touchEnd").catch(() => undefined);
  const jumps = () => sent.filter(([method, args]) => method === "media.control" && args.action === "seek").map(([, args]) => Math.round(Number(args.position)));
  await expect.poll(jumps).toEqual([pulled]);
  expect(await at()).toBe(pulled);
  await context.close();
});

test("Medien: turned while the volume is pulled, it lets go and keeps its value", async () => {
  const { page, context, sent, touch } = await openMedia(), fader = page.locator(".mp .fader"), slider = fader.locator('[role="slider"]');
  // It is the playing program's, as its column in the mixer; the output itself is never told anything.
  const told = () => sent.filter(([method]) => method === "audio.set").flatMap(([, args]) => args.sessions as { sessionId: string; volume?: number }[] ?? [{ sessionId: "the output" }]).filter(({ volume }) => volume !== undefined).map(({ volume }) => Math.round(volume! * 100));
  const whose = () => [...new Set(sent.filter(([method]) => method === "audio.set").flatMap(([, args]) => (args.sessions as { sessionId: string }[] ?? [{ sessionId: "the output" }]).map(({ sessionId }) => sessionId)))];
  const box = (await fader.boundingBox())!, x = box.x + box.width * .6, y = box.y + box.height / 2, before = Number(await slider.getAttribute("aria-valuenow"));
  await touch("touchStart", x, y);
  for (let i = 1; i <= 7; i++) await touch("touchMove", x - i * 6, y);
  await expect(fader).toHaveAttribute("data-dragging", "true");
  await page.waitForTimeout(200);
  const pulled = Number(await slider.getAttribute("aria-valuenow"));
  expect(pulled).toBeLessThan(before);
  await page.setViewportSize(across);
  await touch("touchMove", 20, 20).catch(() => undefined);
  await touch("touchMove", 700, 300).catch(() => undefined);
  await expect(fader).not.toHaveAttribute("data-dragging", "true");
  expect(Number(await slider.getAttribute("aria-valuenow"))).toBe(pulled);
  await expect.poll(() => told().at(-1)).toBe(pulled);
  expect(whose()).toEqual(["evening-demo-player"]);
  await touch("touchEnd").catch(() => undefined);
  await context.close();
});

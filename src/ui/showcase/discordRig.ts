// Every Discord place in the built interface (dist), for its pictures and checks (discord.showcase.ts): the PC's page, window and
// cards in Edge, and the phone's and tablet's in the real phone page with a demo PC that answers like the host. Invented data
// (demo-discord.ts); no host, no network, nothing reaches the real Discord.
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { WebSocketRoute } from "@playwright/test";
import { discordBundle, type DiscordScene } from "./demo-discord";
import { open, profileOf, type Look } from "./editorRig";
import { previewProfile, previewSnapshot, type PreviewScope } from "../src/preview/previewHost";
import { newWidget } from "../src/profile";
import { fromB64u, PROTOCOL_VERSION, readyMac, sessionKey } from "../src/remote/protocol";
import type { DeviceLayout, Profile, WidgetConfig, WidgetKind } from "../src/types";

export type Bundle = ReturnType<typeof discordBundle>;
type Card = [WidgetKind, number, number, number, number, WidgetConfig?];
/** A profile with this Discord's favourites; `cards`: what stands on Start. */
function profileWith(look: Look, bundle: Bundle, tall: boolean, cards: Card[], texts: boolean): Profile {
  const p = profileOf(look, tall);
  p.shortcuts = [];
  p.settings.discordFavorites = bundle.favorites;
  if (texts) { p.settings.discordText = true; p.settings.discordTextFavorites = bundle.textFavorites; }
  p.layouts.standard = [{ id: "one", name: "Start", fine: true, widgets: cards.map(([kind, x, y, w, h, config], i) => ({ ...newWidget(kind), id: `demo-${kind}-${i}`, config: { ...newWidget(kind).config, ...config }, ...(tall ? { x: (i % 3) * 8, y: Math.floor(i / 3) * 6, w: 8, h: 6, portrait: { x, y, w, h } } : { x, y, w, h, portrait: { x: (i % 2) * 12, y: Math.floor(i / 2) * 6, w: 12, h: 6 } }) })) }];
  return p;
}
export interface PanelOptions { cards?: Card[]; texts?: boolean }
/** The PC with this Discord, Start in front. */
export async function openPanel(browser: Browser, [width, height]: [number, number], look: Look, scene: DiscordScene, { cards = [["clock", 0, 0, 12, 12]], texts = true }: PanelOptions = {}) {
  const bundle = discordBundle(scene), tall = height > width;
  return open(browser, width, height, look, profileWith(look, bundle, tall, cards, texts), ".deck-dock", bundle as unknown as Parameters<typeof open>[6]);
}
/** The fixed Discord view, from the menu bar. */
export async function showPage(page: Page, look: Look) {
  const press = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).first().evaluate((el) => { (el as HTMLElement).click(); });
  await press(look.lang === "de" ? "Ansichten" : "Views");
  await page.getByRole("dialog").getByRole("button", { name: /^Discord/ }).first().evaluate((el) => { (el as HTMLElement).click(); });
  await page.waitForSelector(".discord-page");
  await page.waitForTimeout(700);
}

/* ---------------- a phone or tablet ---------------- */

/** The page and the PC have to be of one version. */
const version = (JSON.parse(readFileSync(path.resolve("package.json"), "utf8")) as { version: string }).version;
const origin = "http://192.0.2.10:47823", dist = path.resolve("dist"), layoutId = "demo-discord-page", key = Buffer.from("demo-showcase-device-key-0000000").toString("base64url"), device = "demo-device-discord";
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".webp": "image/webp" };
const everything: PreviewScope[] = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"];
export interface Rights { tier?: "view" | "control" | "launch"; discord?: boolean; without?: PreviewScope[] }

type Told = (method: string, args: Record<string, never>) => void;
/** The demo PC on the socket: it signs like the host and answers what the Discord places ask. */
function attach(ws: WebSocketRoute, bundle: Bundle, profile: Profile, { tier = "launch", discord = true, without = [] }: Rights, told?: Told) {
  const nonceS = "ZGVtby1zaG93Y2FzZS1ub25jZQ", K = fromB64u(key), scopes = everything.filter((scope) => !without.includes(scope)), say = (frame: unknown) => ws.send(JSON.stringify(frame));
  const now = bundle.snapshot, desk = bundle.discordDesk;
  const answer = (method: string, args: any): unknown => {
    if (method === "init") return { profile, snapshot: previewSnapshot(now, scopes), requests: [], notifications: [], version, app: { version, touch: true }, profileError: null, profileRecovered: null, layoutId };
    if (method === "discord.members") return { channels: Object.fromEntries((args.ids as string[]).map((id) => [id, bundle.discordRooms[id] ?? null])) };
    if (method === "capture.read") return { now: Date.now(), screens: { "screen:main": { place: "left", number: 1 } }, shots: "ok", clips: "ok", locked: false, replay: { state: "running", holds: 30, since: Date.now() - 600_000, place: "left", number: 1 } };
    if (method === "dnd.set") return true;
    if (method !== "discord.action") return null;
    const change = (next: object) => { now.discord = { ...now.discord!, ...next } as typeof now.discord; say({ event: "patch", data: previewSnapshot({ discord: now.discord } as typeof now, scopes) }); return true; };
    switch (args.action) {
      case "favorites": return { channels: bundle.favorites.map(({ id, name, guildName }) => ({ id, name, guildName })) };
      case "servers": return { guilds: desk.guilds, iconsPending: false };
      case "channels": return { channels: (desk.channels[args.id] ?? []).map(([id, name]) => ({ id, name, type: 2 })) };
      case "mute": return change({ audio: { ...now.discord!.audio, mute: !now.discord!.audio?.mute } });
      case "deafen": return change({ audio: { ...now.discord!.audio, deaf: !now.discord!.audio?.deaf } });
      case "leave": return change({ voice: undefined });
      case "userMute": return change({ voice: { ...now.discord!.voice, voice_states: now.discord!.voice?.voice_states?.map((one) => one.user.id === args.id ? { ...one, mute: args.mute } : one) } });
      default: return true;
    }
  };
  let Ks: Uint8Array | null = null;
  ws.onMessage((message) => {
    let frame: Record<string, any>;
    try { frame = JSON.parse(String(message)); } catch { return; }
    if (frame.t === "ping") say({ t: "pong" });
    else if (frame.t === "auth" && typeof frame.nonceC === "string") {
      Ks = sessionKey(K, nonceS, frame.nonceC);
      say({ t: "ready", appVersion: version, tier, scopes, secure: false, name: "Demo-Pixel", layout: layoutId, haScripts: true, pcActions: true, pcControl: true, discordControl: discord, agentApprovals: false, files: true, mac: readyMac(K, nonceS, frame.nonceC) });
    } else if (Ks && typeof frame.method === "string") { const args = JSON.parse(frame.a ?? "{}"); told?.(frame.method, args); say({ id: frame.id, result: answer(frame.method, args), error: null }); }
  });
  say({ t: "challenge", v: PROTOCOL_VERSION, nonceS });
}
/** `told`: hears every command the device sends. */
export interface DeviceOptions { cards?: Card[]; rights?: Rights; told?: Told; form?: "phone" | "tablet"; insets?: { top: number; bottom: number } }
export async function openDevice(browser: Browser, [width, height]: [number, number], look: Look, scene: DiscordScene, { cards = [["clock", 0, 0, 12, 12]], rights = {}, told, form = Math.min(width, height) < 600 ? "phone" : "tablet", insets = { top: 0, bottom: 0 } }: DeviceOptions = {}): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const bundle = discordBundle(scene), p = profileWith(look, bundle, height > width, cards, false);
  p.deviceLayouts = [{ id: layoutId, name: "Demo", form, mode: "custom", hidden: [], autoViews: true, orientation: "auto", standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false }, columns: 12, seenPanelWidgets: [], ...(look.text ? { fontScale: look.text } : {}),
    pages: [{ id: "demo-start", name: "Home", widgets: cards.map(([kind, x, y, w, h, config], i) => ({ ...newWidget(kind), id: `demo-${kind}-${i}`, x, y, w, h, portrait: { x, y, w, h }, config: { ...newWidget(kind).config, ...config } })) }] } as DeviceLayout];
  const profile = previewProfile(p, layoutId), context: BrowserContext = await browser.newContext({ viewport: { width, height }, screen: { width, height }, deviceScaleFactor: look.scale ?? 2, isMobile: true, hasTouch: true, locale: look.lang === "en" ? "en-US" : "de-DE",
    forcedColors: look.contrast ? "active" : "none", userAgent: "Mozilla/5.0 (Linux; Android 15; Demo) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36" });
  context.setDefaultTimeout(15_000);
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = path.join(dist, decodeURIComponent(url.pathname === "/" ? "/remote.html" : url.pathname));
    if (!file.startsWith(dist + path.sep)) return route.abort();
    try { await route.fulfill({ status: 200, body: await fs.readFile(file), contentType: types[path.extname(file)] ?? "application/octet-stream" }); }
    catch { await route.fulfill({ status: 404, body: "" }); }
  });
  await context.routeWebSocket(`${origin.replace("http", "ws")}/ws`, (ws) => attach(ws, bundle, profile, rights, told));
  await context.addInitScript(({ origin, language, known }) => { localStorage.setItem("emberdeck-language", language); localStorage.setItem(`emberdeck.remote.${origin}`, JSON.stringify(known)); }, { origin, language: look.lang, known: { device, key } });
  const page = await context.newPage(), errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/`);
  await page.addStyleTag({ content: `*{--safe-top:${insets.top}px!important;--safe-bottom:${insets.bottom}px!important}` });
  await page.waitForSelector(".workspace", { state: "attached" });
  await page.waitForTimeout(900);
  return { page, errors, close: () => context.close() };
}
/** The view "Discord" on the device, from its menu. */
export async function showDevicePage(page: Page) {
  await page.locator(".remote-sheet-open").first().evaluate((el) => { (el as HTMLElement).click(); });
  await page.getByRole("dialog").getByRole("button", { name: /^Discord/ }).first().evaluate((el) => { (el as HTMLElement).click(); });
  await page.waitForSelector(".discord-page, .device-view-discord");
  // The menu may still be on its way out.
  await page.keyboard.press("Escape").catch(() => undefined);
  await page.waitForTimeout(900);
}

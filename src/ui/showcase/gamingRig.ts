// The Gaming page and everything about games and hardware in the built interface (dist) in Edge, the engine of WebView2, for its
// pictures and measurements (gaming.showcase.ts): on the PC with the demo host of the showcase (shim.ts), on a phone or tablet the
// real phone page with a demo PC behind its socket (phonePages.ts). Invented data; nothing is started, captured or joined anywhere.
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { demoBundle, demoFaces, type DemoBundle } from "./demo-data";
import { discordBundle, type DiscordDesk } from "./demo-discord";
import { profileOf, type Look } from "./editorRig";
import { DemoPc, openPhone, phoneProfile } from "./phonePages";
import { installShim } from "./shim";
import { applyScheme, applyStyle } from "../src/themes";
import { newWidget } from "../src/profile";
import type { DiscordVoiceMember, PageOptions, Profile, Snapshot, WidgetConfig, WidgetKind } from "../src/types";

/** What a picture shows. `game`: one runs. `call`: how many are in it, 0: none, "off": Discord does not answer, "never": it was never
 * set up. */
export interface Scene {
  game?: boolean; call?: number | "off" | "never"; fps?: number | "locked" | "starting" | "none"; title?: string; low1?: number; muted?: "windows" | "discord" | "server" | "deaf"; pages?: PageOptions;
  /** The logos of the servers are not known (yet). */
  logos?: false; /** Readings that are others here, by the id of their sensor; null: the PC has none. */ sensors?: Record<string, number | null>;
  /** Devices only: "Hardware in der Gaming-Ansicht". */ hardware?: "bars" | "graph";
  /** No artwork; a white picture. */
  art?: "none" | "white"; library?: "empty"; /** Minutes the history goes back. */ since?: number; favorites?: boolean; clips?: "off" | "running";
  /** Changes the bundle at the end. */
  more?: (bundle: DemoBundle) => void;
}
const person = (name: string, i: number, more: Partial<NonNullable<DiscordVoiceMember["voice_state"]>> = {}): DiscordVoiceMember =>
  ({ nick: name, user: { id: String(1001 + i), username: name.toLowerCase(), global_name: name, avatarData: demoFaces[name] }, voice_state: { self_mute: false, self_deaf: false, ...more } });
const people = ["Demo", "Alex", "Robin", "Sam", "Bea", "Jules", "Kim", "Lou", "Noa", "Mika", "Toni", "Nika"];
const white = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="700"><rect width="1600" height="700" fill="#fff"/></svg>');

/** The demo with this scene. */
export function bundleOf({ call = 4, fps = 144, title, low1, muted, art, library, since, clips, logos, sensors = {}, more }: Scene, lang: "de" | "en" = "de"): DemoBundle & { discordDesk: DiscordDesk } {
  const { discordDesk } = discordBundle({ round: "free", de: lang === "de" }), bundle = { ...demoBundle(), discordDesk }, room = lang === "de" ? "Spieleabend" : "Game night";
  if (logos === false) discordDesk.guilds.forEach((guild) => { guild.icon = ""; });
  const [{ id, name: crew, icon }] = discordDesk.guilds;
  for (const snapshot of [bundle.snapshot, bundle.gamingSnapshot]) {
    const discord = snapshot.discord!;
    if (call === "never") snapshot.discord = { ready: false, message: "Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen." };
    else if (call === "off") snapshot.discord = { ready: false, message: "Die lokale Discord-Verbindung ist momentan nicht erreichbar." };
    else if (!call) { delete discord.voice; snapshot.discordSpeaking = []; }
    else discord.voice = { ...discord.voice!, name: room, guild: { id, name: crew, icon: icon || null }, voice_states: people.slice(0, call).map((name, i) => person(name, i, { self_mute: name === "Sam" || name === "Lou" || (i === 0 && muted === "discord"), self_deaf: i === 0 && muted === "deaf", mute: i === 0 && muted === "server" })) };
    if (snapshot.discord!.audio) { snapshot.discord!.audio.mute = muted === "discord"; snapshot.discord!.audio.deaf = muted === "deaf"; }
    const mic = snapshot.audio!.devices.find(({ flow }) => flow === "Capture")!;
    mic.mute = muted === "windows";
    if (clips === "off") (snapshot as Snapshot).capture = { ...snapshot.capture!, replay: { mode: "off", asked: false, state: "off", holds: 0, memory: 200 } };
  }
  if (clips === "off") bundle.captures.state.replay = { mode: "off", asked: false, state: "off", holds: 0, memory: 200 };
  const playing = bundle.gamingSnapshot;
  playing.sensors = playing.sensors.flatMap((sensor) => (!(sensor.id in sensors) ? sensor : sensors[sensor.id] === null ? [] : { ...sensor, value: sensors[sensor.id] }));
  if (title) { playing.game!.title = title; Object.assign(bundle.library[0], { title }); }
  if (typeof fps === "number") playing.fps = { ...playing.fps!, value: fps, low1: low1 ?? Math.round(fps * .82), low01: Math.round((low1 ?? fps * .82) * .8) };
  else playing.fps = { value: null, low1: null, low01: null, frameTime: null, frames: null, status: fps === "locked" ? "FPS braucht die Windows-Gruppe „Leistungsprotokollbenutzer“." : fps === "none" ? "FPS-Messung nicht verfügbar." : null, source: null, needsPermission: fps === "locked" };
  const history = bundle.hardware.history.fps;
  if (typeof fps === "number" && fps !== 144) { history["fps.avg"] = ["FPS", fps, fps * .03]; history["fps.low"] = ["FPS", fps * .95, fps * .03]; bundle.hardware.drops = [[7.7, fps * .82], [3.9, fps * .55]]; }
  if (typeof fps !== "number") bundle.hardware.played = [];
  if (since !== undefined) bundle.hardware.played = [[since, 0]];
  if (typeof fps !== "number") bundle.hardware.history.gpu["/gpu-demo/0|load"] = ["%", 95, 4];
  if (art) {
    const picture = art === "white" ? white : null;
    bundle.heroes = Object.fromEntries(Object.keys(bundle.heroes).map((id) => [id, picture])) as DemoBundle["heroes"];
    if (art === "white") bundle.covers = Object.fromEntries(Object.keys(bundle.covers).map((id) => [id, white])) as DemoBundle["covers"]; else bundle.covers = {} as DemoBundle["covers"];
    playing.game!.artwork = picture ?? undefined;
  }
  if (library === "empty") bundle.library = [];
  more?.(bundle);
  return bundle;
}
const favorites = (lang: "de" | "en") => [{ id: "2001", name: lang === "de" ? "Spieleabend" : "Game night", guildId: "3001", guildName: "Skyline Crew" }, { id: "2002", name: "Lounge", guildId: "3001", guildName: "Skyline Crew" }, { id: "2003", name: lang === "de" ? "Koop-Runde" : "Co-op", guildId: "3002", guildName: "Lantern Woods" }];

/** The PC's page. `cards`: the Start dashboard shows these instead of the demo's cards, and stays open. */
export async function openPc(browser: Browser, width: number, height: number, look: Look, scene: Scene, { cards, page: open = true, island = true }: { cards?: [WidgetKind, number, number, number, number, WidgetConfig?][]; page?: boolean; island?: boolean } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: look.scale ?? 1, forcedColors: look.contrast ? "active" : "none", locale: look.lang === "de" ? "de-DE" : "en-US", timezoneId: "Europe/Berlin" });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage(), dist = path.resolve("dist"), profile = profileOf(look, height > width);
  profile.shortcuts = [];
  profile.settings.audioIsland = open && island;
  if (scene.pages) profile.settings.pages = scene.pages;
  if (scene.favorites !== false) profile.settings.discordFavorites = favorites(look.lang);
  if (cards) profile.layouts.standard = [{ id: "one", name: "Start", fine: true, widgets: cards.map(([kind, x, y, w, h, config], i) => ({ ...newWidget(kind), id: `demo-${kind}-${i}`, ...(height > width ? { x: i % 2 * 12, y: Math.floor(i / 2) * 4, w: 12, h: 4, portrait: { x, y, w, h } } : { x, y, w, h }), config: { ...newWidget(kind).config, ...config } })) }];
  await page.route("https://emberdeck.local/**", (route) => {
    const request = new URL(route.request().url()).pathname, file = path.resolve(dist, "." + (request === "/" ? "/index.html" : request));
    return file.startsWith(dist + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.addInitScript((profile) => {
    if (window !== window.top) return;
    const listeners: ((event: { data: unknown }) => void)[] = [];
    Object.assign(window, { savedProfile: profile, chrome: { webview: {
      addEventListener: (_: string, fn: (event: { data: unknown }) => void) => { listeners.push(fn); }, removeEventListener: () => undefined,
      postMessage: ({ id, method, args }: { id: string; method: string; args: unknown }) => queueMicrotask(() => {
        if (method === "profile.save") Object.assign(window, { savedProfile: args });
        const result = method === "init" ? { profile, snapshot: {}, requests: [], notifications: [], version: "test-fixture", app: { version: "test-fixture", touch: true } } : method === "profiles.list" ? { active: "default", items: [{ id: "default", name: "Standard" }] } : method.endsWith(".list") ? [] : true;
        listeners.slice().forEach((fn) => fn({ data: { id, result } }));
      }),
    } } });
  }, profile);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // (What an error boundary catches is no page error: it goes to the host's log, main.tsx.)
  page.on("console", (message) => { if (message.text().startsWith("ui.error ")) errors.push(message.text().slice(0, 900)); });
  await page.addInitScript(installShim, bundleOf(scene, look.lang));
  await page.addInitScript(() => {
    const view = (window as unknown as { chrome: { webview: { postMessage: (request: { method: string; args?: unknown }) => void } } }).chrome.webview, send = view.postMessage.bind(view);
    view.postMessage = (request) => { if (request.method === "ui.error") console.log("ui.error " + JSON.stringify(request.args)); send(request); };
  });
  await page.goto("https://emberdeck.local/");
  await page.waitForSelector(".deck-dock", { state: "attached" });
  if (scene.game) await page.evaluate(() => (window as unknown as { __showcaseSetGaming: (on: boolean) => void }).__showcaseSetGaming(true));
  if (open) await page.evaluate(() => (window as unknown as { __showcaseHotkey: (action: string) => void }).__showcaseHotkey("viewGaming"));
  await page.waitForTimeout(1200);
  return { page, errors, close: () => context.close() };
}

export interface Rights { tier?: "view" | "control" | "launch"; without?: string[]; pcControl?: boolean; discordControl?: boolean }
export interface DeviceSizeOf { width: number; height: number; form: "phone" | "tablet"; apple?: boolean }
export const devices: Record<string, DeviceSizeOf> = {
  phone: { width: 390, height: 844, form: "phone", apple: true }, small: { width: 360, height: 740, form: "phone" }, across: { width: 844, height: 390, form: "phone", apple: true }, "small-across": { width: 740, height: 360, form: "phone" },
  tablet: { width: 1180, height: 820, form: "tablet" }, "tablet-up": { width: 820, height: 1180, form: "tablet" },
};
/** The phone's or tablet's own page. */
export async function openDevice(browser: Browser, size: DeviceSizeOf, look: Look, scene: Scene, rights: Rights = {}, { cards, view = true }: { cards?: [WidgetKind, number, number, number, number, WidgetConfig?][]; view?: boolean } = {}) {
  const bundle = bundleOf(scene, look.lang), profile: Profile = phoneProfile(look.lang, "Sampletown"), layout = profile.deviceLayouts![0];
  Object.assign(layout, { autoViews: true, gamingHardware: scene.hardware, form: size.form, fontScale: (size.form === "phone" ? .9 : 1) * (look.text ?? 1) });
  Object.assign(profile.settings, { interfaceDesign: look.design ?? "classic", discordFavorites: favorites(look.lang), audioIsland: true, ...(scene.pages ? { pages: scene.pages } : {}) });
  if (look.theme) applyStyle(profile.settings, look.theme as Parameters<typeof applyStyle>[1]);
  if (look.scheme) applyScheme(profile.settings, look.scheme);
  if (cards) layout.pages = [{ id: "demo-phone-start", name: "Home", widgets: cards.map(([kind, x, y, w, h, config], i) => ({ ...newWidget(kind), id: `demo-phone-${kind}-${i}`, x, y, w, h, portrait: size.width > size.height ? { x: 0, y: i * 2, w: 6, h: 2 } : { x, y, w, h }, config: { ...newWidget(kind).config, ...config } })) }];
  // (A page of another version than the PC's loads itself anew.)
  const { version } = JSON.parse(readFileSync(path.resolve("package.json"), "utf8")) as { version: string };
  const pc = new DemoPc(version, { ...bundle, snapshot: (scene.game ? bundle.gamingSnapshot : bundle.snapshot) as DemoBundle["snapshot"] }, profile, { ...rights, answers: { "discord.action": (args: Record<string, unknown>) => args.action === "favorites" ? { channels: profile.settings.discordFavorites } : args.action === "servers" ? { guilds: bundle.discordDesk.guilds, iconsPending: false } : true } });
  const opened: { page: Page; context: BrowserContext } = await openPhone(browser, pc, { as: size.apple ? "iphone" : "android", language: look.lang, timeZone: "Europe/Berlin", size: [size.width, size.height], insets: true, scale: look.scale });
  const errors: string[] = [];
  opened.page.on("pageerror", (error) => errors.push(error.message));
  await opened.page.waitForSelector(".dashboard", { state: "attached" });
  await opened.page.waitForTimeout(900);
  if (view) {
    await opened.page.locator(".remote-sheet-open").evaluate((el) => { (el as HTMLElement).click(); });
    await opened.page.locator(".remote-sheet-choices button", { hasText: "Gaming" }).evaluate((el) => { (el as HTMLElement).click(); });
    await opened.page.waitForTimeout(1300);
  }
  return { page: opened.page, errors, pc, close: () => opened.context.close() };
}

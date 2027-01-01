// The phone page where the live preview on the PC cannot show it: pairing, files on their way, a PC that does not answer. The
// REAL built page (dist/remote.html) in a headless Microsoft Edge of its own at a phone's size, with invented demo data: every
// request to the documentation address 192.0.2.10 is answered here (files from dist, a demo PC on the socket that speaks the
// host's protocol). No host, no network, no real device; keys, names and files are made up.
import { chromium, type Browser, type BrowserContext, type Page, type WebSocketRoute } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { DemoBundle } from "./demo-data";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import { bezelGeometry } from "../src/preview/bezel";
import { DeviceBezel } from "../src/preview/DeviceBezel";
import { deviceSizes, type DeviceSize } from "../src/preview/deviceSizes";
import { previewProfile, previewSnapshot, type PreviewScope } from "../src/preview/previewHost";
import { b64u, fromB64u, PROTOCOL_VERSION, readyMac, sessionKey, uploadKey } from "../src/remote/protocol";
import { PIECE, savedProof } from "../src/remote/send/pieces";
import type { DeviceLayout, Profile, WidgetKind } from "../src/types";
import { demoHour } from "./demoHour";

const origin = "http://192.0.2.10:47823", dist = path.resolve("dist"), layoutId = "demo-phone-page";
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".webp": "image/webp" };
const agents = {
  android: "Mozilla/5.0 (Linux; Android 15; Demo) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  // EmberDeck from the Home Screen names no browser of its own.
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
};
const scopes: PreviewScope[] = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"];
/** The invented key of the demo device; the demo PC signs with it like the host (RemoteAuth.ReadyMac), or the page would not trust it. */
const key = Buffer.from("demo-showcase-device-key-0000000").toString("base64url"), device = "demo-device-phone";

/** The live spectrum of the demo's music (24 bands, 0..1), as the PC's demo has it (shim.ts). */
const demoMusic = (t: number) => Array.from({ length: 24 }, (_, i) => Math.max(0, Math.min(1, (.8 - i * .015) * (.6 + .27 * Math.sin(t * 3.1 + i * i * .37) + .13 * Math.sin(t * 5.3 - i * 1.3)))));

/** What a demo PC does differently: other data areas (`scopes`, or all `without` some), the device's tier, rights that are off or on, its own answers. */
export interface OwnPc { scopes?: readonly string[]; without?: readonly string[]; tier?: "view" | "control" | "launch"; pcControl?: boolean; discordControl?: boolean; agentApprovals?: boolean; /** Rights other than usual. */ rights?: object; answers?: Record<string, (args: Record<string, any>) => unknown> }
/** The demo PC on the socket. Without `profile` it signs in and then stays silent; with one it answers with the demo data and takes
 * files piece by piece, as far as `pieces` goes. */
export class DemoPc {
  /** Everything the device asked for. */
  readonly asked: { method: string; args: Record<string, any> }[] = [];
  pieces = Infinity;
  private waiting: (() => void)[] = [];
  private files = new Map<string, { name: string; size: number }>();
  private readonly appVersion: string; private readonly bundle: DemoBundle; private readonly profile: Profile | null; private readonly own: OwnPc;
  constructor(appVersion: string, bundle: DemoBundle, profile: Profile | null = null, own: OwnPc = {}) { this.appVersion = appVersion; this.bundle = bundle; this.profile = profile; this.own = own; }
  /** Lets it take everything that still waits. */
  go() { this.pieces = Infinity; for (const next of this.waiting.splice(0)) next(); }
  attach(ws: WebSocketRoute) {
    const nonceS = "ZGVtby1zaG93Y2FzZS1ub25jZQ", K = fromB64u(key), all = !!this.profile, scopes = this.areas(), say = (frame: unknown) => ws.send(JSON.stringify(frame));
    let Ks: Uint8Array | null = null, music: ReturnType<typeof setInterval> | undefined;
    ws.onClose(() => clearInterval(music));
    ws.onMessage((message) => {
      let frame: Record<string, any>;
      try { frame = JSON.parse(String(message)); } catch { return; }
      if (frame.t === "ping") say({ t: "pong" });
      else if (frame.t === "auth" && typeof frame.nonceC === "string") {
        Ks = sessionKey(K, nonceS, frame.nonceC);
        say({ t: "ready", appVersion: this.appVersion, tier: all ? this.own.tier ?? "launch" : "view", scopes: all ? scopes : ["system", "media", "weather"], secure: false, name: "Demo", layout: all ? layoutId : null,
          ...(all ? { haScripts: true, pcActions: true, pcControl: this.own.pcControl ?? true, discordControl: this.own.discordControl ?? true, agentApprovals: this.own.agentApprovals === true, files: true, ...this.own.rights } : {}), mac: readyMac(K, nonceS, frame.nonceC) });
      } else if (all && Ks && typeof frame.method === "string") {
        const args = JSON.parse(frame.a ?? "{}") as Record<string, unknown>;
        if (frame.method === "audio.spectrum") { clearInterval(music); if (args.enabled && this.bundle.snapshot.media?.playing) music = setInterval(() => say({ event: "spectrum", data: demoMusic(Date.now() / 1000) }), 50); }
        say({ id: frame.id, result: this.answer(frame.method, args, Ks), error: null });
      }
    });
    say({ t: "challenge", v: PROTOCOL_VERSION, nonceS });
  }
  private areas = () => ((this.own.scopes ?? scopes) as PreviewScope[]).filter((scope) => !this.own.without?.includes(scope));
  private answer(method: string, args: Record<string, any>, Ks: Uint8Array): unknown {
    this.asked.push({ method, args });
    const own = this.own.answers?.[method], scopes = this.areas();
    if (own) return own(args);
    switch (method) {
      case "init": return { profile: this.profile, snapshot: previewSnapshot({ ...this.bundle.snapshot, sensorsAt: Date.now() }, scopes), requests: [], notifications: [], version: this.appVersion,
        app: { version: this.appVersion, touch: true }, profileError: null, profileRecovered: null, layoutId };
      case "weather.read": return this.bundle.weather;
      case "ha.events": return this.bundle.calendar;
      case "notifications.list": return this.bundle.notifications;
      case "games.library": return this.bundle.library;
      case "games.cover": return (this.bundle.covers as Record<string, string>)[args.id] ?? null;
      case "steam.friends": return this.bundle.features.friends;
      case "hardware.history": return demoHour(this.bundle.hardware, String(args.group ?? ""));
      case "display.list": return { monitors: [{ id: "demo-1", label: "Monitor 1", primary: true, panel: false }, { id: "demo-2", label: "Monitor 2", primary: false, panel: true }], oledActive: false, oledTarget: "demo-1" };
      case "capture.read": {
        const { state } = this.bundle.captures, { mode, state: now, reason: _, asked, ...kept } = state.replay, main = state.screens.find((screen) => screen.main);
        return { now: Date.now(), screens: { "screen:main": main ? { place: main.place, number: main.number } : { missing: true } }, shots: state.shots, clips: state.clips, locked: false, replay: mode === "off" ? { state: "off", holds: kept.holds, asked } : { state: now, holds: kept.holds, since: kept.since, held: kept.held, place: kept.place, number: kept.number } };
      }
      case "capture.shot": case "capture.clip": return { ok: true, ...(args.seconds ? { seconds: args.seconds } : {}) };
      case "discord.action": return args.action === "favorites" ? { channels: this.profile?.settings.discordFavorites ?? [] } : true;
      case "audio.set": case "games.launch": case "oled.toggle": case "dnd.set": return true;
      case "files.begin": {
        const upload = b64u(crypto.getRandomValues(new Uint8Array(16)));
        this.files.set(upload, { name: args.name, size: args.size });
        return { upload, piece: PIECE, next: 0 };
      }
      case "files.status": return { next: 0 };
      case "files.end": { const { name } = this.files.get(args.upload)!; return { name, folder: "EmberDeck", proof: savedProof(uploadKey(Ks, args.upload), args.sha256, name) }; }
      default: return null;
    }
  }
  /** One piece of a file. */
  async take(headers: Record<string, string>): Promise<{ next: number }> {
    while (this.pieces <= 0) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.pieces--;
    return { next: Math.min(Number(headers["x-ed-offset"]) + PIECE, this.files.get(headers["x-ed-upload"])!.size) };
  }
}

/** A calm page of the phone's own: clock, weather, music and the next dates. */
export function phoneProfile(language: "de" | "en", place: string): Profile {
  const p = defaultProfile(), cards: [WidgetKind, number, number][] = [["clock", 0, 3], ["weather", 3, 3], ["media", 6, 3], ["calendar", 9, 3]];
  Object.assign(p.settings, { language, autoMode: false, reducedMotion: true, schema: profileSchema, weather: { enabled: true, name: place, latitude: 50, longitude: 10, unit: "celsius" },
    onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } } });
  const layout: DeviceLayout = { id: layoutId, name: "Demo-iPhone", form: "phone", mode: "custom", hidden: [], autoViews: false, orientation: "auto", standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false },
    columns: 12, seenPanelWidgets: [], pages: [{ id: "demo-phone-start", name: "Home", widgets: cards.map(([kind, y, h], i) => ({ ...newWidget(kind), id: `demo-phone-${kind}`, x: i % 2 * 6, y: Math.floor(i / 2) * 3, w: 6, h: 3, portrait: { x: 0, y, w: 6, h }, config: {} })) }] };
  p.deviceLayouts = [layout];
  return previewProfile(p, layout.id);
}

export interface PhoneLook { as: "android" | "iphone"; language: "de" | "en"; timeZone: string; /** Not paired yet: it knows no key. */ fresh?: boolean; /** Another screen, held as it is given. */ size?: [width: number, height: number]; /** With the edges its housing covers, for the way it is held (without `size` always). */ insets?: boolean; before?: (page: Page) => Promise<unknown>; /** How fine the picture is (2). */ scale?: number }
export const sizeOf = (as: PhoneLook["as"]): DeviceSize => deviceSizes[as];
/** The page as `as` shows it: an iPhone's from the Home Screen, with the edges its screen keeps free. */
export async function openPhone(browser: Browser, pc: DemoPc, { as, language, timeZone, fresh, size: given, insets, before, scale = 2 }: PhoneLook): Promise<{ page: Page; context: BrowserContext }> {
  const size = given ? { ...sizeOf(as), width: given[0], height: given[1] } : sizeOf(as), context = await browser.newContext({ viewport: { width: size.width, height: size.height }, screen: { width: size.width, height: size.height }, deviceScaleFactor: scale, isMobile: true, hasTouch: true,
    locale: language === "en" ? "en-US" : "de-DE", timezoneId: timeZone, userAgent: agents[as] });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/upload") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(await pc.take(route.request().headers())) }).catch(() => undefined);
    const file = path.join(dist, decodeURIComponent(url.pathname === "/" ? "/remote.html" : url.pathname));
    if (!file.startsWith(dist + path.sep)) return route.abort();
    try { await route.fulfill({ status: 200, body: await fs.readFile(file), contentType: types[path.extname(file)] ?? "application/octet-stream" }); }
    catch { await route.fulfill({ status: 404, body: "" }); }
  });
  await context.routeWebSocket(`${origin.replace("http", "ws")}/ws`, (ws) => pc.attach(ws));
  await context.addInitScript(({ origin, language, known, apple }) => {
    localStorage.setItem("emberdeck-language", language);
    if (known) localStorage.setItem(`emberdeck.remote.${origin}`, JSON.stringify(known));
    if (apple) Object.defineProperty(Navigator.prototype, "standalone", { configurable: true, get: () => true });
  }, { origin, language, known: fresh ? null : { device, key }, apple: as === "iphone" });
  const page = await context.newPage();
  await before?.(page);
  await page.goto(`${origin}/`);
  if (as === "iphone" && (!given || insets)) {
    const { top, right, bottom, left } = bezelGeometry(size, size.width > size.height ? "landscape" : "portrait").insets;
    await page.addStyleTag({ content: `*{--safe-top:${top}px!important;--safe-right:${right}px!important;--safe-bottom:${bottom}px!important;--safe-left:${left}px!important}` });
  }
  return { page, context };
}

/** `picture` (PNG of the whole page) in the phone the live preview draws around it, on the window's own dark. */
export async function inFrame(browser: Browser, picture: Buffer, size: DeviceSize): Promise<Buffer> {
  const geometry = bezelGeometry(size, "portrait"), { width, height } = geometry, css = await fs.readFile(path.resolve("src/preview/bezel.css"), "utf8");
  const drawing = renderToStaticMarkup(createElement(DeviceBezel, { geometry, scale: 1, children: createElement("img", { src: `data:image/png;base64,${picture.toString("base64")}`, style: { display: "block", width: size.width, height: size.height } }) }));
  const page = await browser.newPage({ viewport: { width: Math.ceil(width), height: Math.ceil(height) }, deviceScaleFactor: 2 });
  try {
    await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:#111015}${css}</style>${drawing}`);
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    return await page.screenshot();
  } finally { await page.close(); }
}
/** PNGs (base64, taken at `scale`) beside each other as cards. */
export async function besideEachOther(browser: Browser, pictures: string[], scale: number): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: scale });
  try {
    await page.setContent(`<style>body{margin:0;background:#111015}main{display:inline-flex;gap:16px;padding:16px;align-items:flex-start}img{display:block;border-radius:20px}</style><main>${pictures.map((data) => `<img src="data:image/png;base64,${data}">`).join("")}</main>`);
    await page.evaluate(async (scale) => { for (const image of document.images) { await image.decode(); image.style.width = `${image.naturalWidth / scale}px`; } }, scale);
    return await page.locator("main").screenshot();
  } finally { await page.close(); }
}
export const phoneBrowser = () => chromium.launch({ channel: "msedge", headless: true });

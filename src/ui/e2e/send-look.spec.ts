// Photos and files to the PC as the person sees it: the REAL built phone page (dist/remote.html) in Chromium (the Android app)
// and WebKit (iPhone, iPad), with invented demo data and a PC made up here that takes files piece by piece, as slowly as the
// test wants. Measured in every state at every size of phones and tablets, upright and turned, in both languages, at three text
// sizes, in both designs: nothing cut off, nothing below 44 px, equal buttons, and nothing that moves while files are on their
// way. What arrives and what happens after a break is send-server.spec.ts, against the real server.
// Needs a build (npm run build). Run: npx playwright test e2e/send-look.spec.ts. Pictures: artifacts/send-look, or with
// EMBERDECK_SEND_PICTURES=<folder> the four for the docs at twice the size.
/// <reference path="../src/vite-env.d.ts" />
import { test, expect, chromium, webkit, type Browser, type BrowserContext, type Page, type Route, type WebSocketRoute } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { installShim } from "../showcase/shim";
import { demoBundle } from "../showcase/demo-data";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import { previewProfile, previewSnapshot, type PreviewScope } from "../src/preview/previewHost";
import { b64u, PROTOCOL_VERSION, readyMac, sessionKey, uploadKey } from "../src/remote/protocol";
import { PIECE, savedProof } from "../src/remote/send/pieces";
import { applyStyle } from "../src/themes";
import { styleIds, type Page as DeckPage, type Profile, type StyleId, type WidgetKind } from "../src/types";

const dist = path.resolve("dist"), out = path.resolve("../../artifacts/send-look"), pictures = process.env.EMBERDECK_SEND_PICTURES;
const origin = "http://192.0.2.10:49434", deviceId = "dev-CCCCCCCCCCCCCCCCCCCC", K = new Uint8Array(32).fill(7);
const appVersion = JSON.parse(readFileSync(path.resolve("package.json"), "utf8")).version as string;
const scopes: PreviewScope[] = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"];
test.skip(!existsSync(path.join(dist, "remote.html")), "npm run build first.");

// ---- The demo profile ----
interface Look { language: "de" | "en"; text: number; design: "classic" | "glass"; form: "phone" | "tablet"; theme?: StyleId; scheme?: "dark" | "light"; pages?: number; motion?: boolean }
/** A calm dashboard: clock, weather, music and the next dates. */
function demoPages(count: number): DeckPage[] {
  const cards: [WidgetKind, [number, number, number, number], [number, number, number, number]][] = [
    ["clock", [0, 0, 4, 3], [0, 0, 6, 3]], ["weather", [4, 0, 4, 3], [0, 3, 6, 3]], ["calendar", [8, 0, 4, 6], [0, 9, 6, 3]], ["media", [0, 3, 8, 3], [0, 6, 6, 3]]];
  return Array.from({ length: count }, (_, i) => ({ id: `sl-p${i}`, name: i ? `Seite ${i + 1}` : "Start", widgets: cards.map(([kind, l, p]) => ({
    ...newWidget(kind), id: `sl-${i}-${kind}`, x: l[0], y: l[1], w: l[2], h: l[3], portrait: { x: p[0], y: p[1], w: p[2], h: p[3] }, config: {} })) }));
}
function profileOf(look: Look): Profile {
  const p = defaultProfile();
  Object.assign(p.settings, { language: look.language, interfaceDesign: look.design, autoMode: false, reducedMotion: !look.motion, schema: profileSchema,
    weather: { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" },
    onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } } });
  if (look.theme) applyStyle(p.settings, look.theme, look.scheme);
  p.deviceLayouts = [{ id: "sl", name: "Send", form: look.form, mode: "custom", hidden: [], fontScale: look.text, autoViews: false, orientation: "auto",
    standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false }, columns: 12, seenPanelWidgets: [], pages: demoPages(look.pages ?? 1) }];
  return previewProfile(p, "sl");
}

// ---- The demo PC ----
function demoData() {
  const listeners = new Set<(e: { data: unknown }) => void>();
  const real = { addEventListener: (_: string, fn: (e: { data: unknown }) => void) => { listeners.add(fn); }, removeEventListener: () => undefined,
    postMessage: (m: { id: string; method: string }) => setTimeout(() => { const result = m.method === "init" ? { profile: null, snapshot: {}, app: {} } : true; for (const fn of [...listeners]) fn({ data: { id: m.id, result } }); }, 5) };
  const win: Record<string, any> = { chrome: { webview: real } }, g = globalThis as Record<string, any>, before = { window: g.window, setInterval: g.setInterval }, timers: ReturnType<typeof setInterval>[] = [];
  g.window = win;
  g.setInterval = (...a: Parameters<typeof setInterval>) => { const h = before.setInterval(...a); timers.push(h); return h; };
  try { installShim(demoBundle()); } finally { g.window = before.window; g.setInterval = before.setInterval; }
  let seq = 0;
  return { stop: () => timers.forEach(clearInterval), call: (method: string, args: unknown) => new Promise<unknown>((resolve) => {
    const id = `sl-${++seq}`;
    win.chrome.webview.addEventListener("message", (e: { data: any }) => { if (e.data?.id === id) resolve(e.data.error ? null : e.data.result); });
    win.chrome.webview.postMessage({ id, method, args });
  }) };
}
class DemoPc {
  files = true;
  /** Bytes it may still take before it lets a piece wait. */
  budget = Infinity;
  refuse: string | null = null;
  away = false;
  look: Look = { language: "de", text: 1, design: "classic", form: "phone" };
  private data = demoData();
  private sockets = new Map<WebSocketRoute, Uint8Array>();
  private uploads = new Map<string, { name: string; size: number }>();
  private waiting: (() => void)[] = [];
  stop() { this.data.stop(); this.go(Infinity); }
  go(bytes: number) { this.budget = bytes; for (const next of this.waiting.splice(0)) next(); }
  show(look: Partial<Look>) { this.look = { ...this.look, ...look }; for (const ws of this.sockets.keys()) ws.send(JSON.stringify({ event: "profile", data: { profile: profileOf(this.look), layout: "sl" } })); }
  /** New rights, or the link goes: every session ends. */
  end() { for (const ws of [...this.sockets.keys()]) { this.sockets.delete(ws); void ws.close({ code: 1001 }); } }
  attach(ws: WebSocketRoute) {
    if (this.away) { void ws.close({ code: 1001 }); return; }
    const nonceS = b64u(crypto.getRandomValues(new Uint8Array(16)));
    const say = (frame: unknown) => { try { ws.send(JSON.stringify(frame)); } catch { /* closed */ } };
    let Ks: Uint8Array | null = null;
    ws.onClose(() => { this.sockets.delete(ws); });
    ws.onMessage(async (message) => {
      const f = JSON.parse(String(message)) as Record<string, any>;
      if (f.t === "ping") say({ t: "pong" });
      else if (f.t === "auth") {
        Ks = sessionKey(K, nonceS, f.nonceC);
        this.sockets.set(ws, Ks);
        say({ t: "ready", appVersion, tier: "launch", scopes, secure: false, name: "Handy", layout: "sl", haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: false, files: this.files, mac: readyMac(K, nonceS, f.nonceC) });
      } else if (typeof f.method === "string" && Ks) say({ id: f.id, result: await this.answer(f.method, JSON.parse(f.a ?? "{}"), Ks), error: null });
    });
    say({ t: "challenge", v: PROTOCOL_VERSION, nonceS });
  }
  private async answer(method: string, args: Record<string, any>, Ks: Uint8Array): Promise<unknown> {
    const file = this.uploads.get(args.upload);
    switch (method) {
      case "init": {
        const pc = (await this.data.call("init", {})) as Record<string, any>;
        return { profile: profileOf(this.look), snapshot: previewSnapshot(pc.snapshot, scopes), requests: [], notifications: [], version: appVersion, app: { version: appVersion, touch: true }, profileError: null, profileRecovered: null, layoutId: "sl" };
      }
      case "files.begin": {
        if (this.refuse) return { error: this.refuse };
        const id = b64u(crypto.getRandomValues(new Uint8Array(16)));
        this.uploads.set(id, { name: args.name, size: args.size });
        return { upload: id, piece: PIECE, next: 0 };
      }
      case "files.status": return this.answered.has(args.upload) ? { next: this.answered.get(args.upload) } : { next: 0 };
      case "files.end": return { name: file!.name, folder: "EmberDeck", proof: savedProof(uploadKey(Ks, args.upload), args.sha256, file!.name) };
      case "files.cancel": return {};
      default: return this.data.call(method, args);
    }
  }
  private answered = new Map<string, number>();
  async piece(route: Route) {
    const headers = route.request().headers(), offset = Number(headers["x-ed-offset"]), id = headers["x-ed-upload"], next = Math.min(offset + PIECE, this.uploads.get(id)!.size);
    while (this.budget <= 0) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.budget -= next - offset;
    this.answered.set(id, next);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ next }) }).catch(() => undefined);
  }
}

const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webp": "image/webp" };
/** `app`: the page runs in the EmberDeck app 1.2, with what its bridge says about the phone's notifications. */
async function open(browser: Browser, pc: DemoPc, width: number, height: number, scale = 1, app?: "on" | "off"): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: true, locale: pc.look.language === "de" ? "de-DE" : "en-GB" });
  await context.addInitScript(([key, value]) => { try { localStorage.setItem(key, value); } catch { /* no storage */ } }, [`emberdeck.remote.${origin}`, JSON.stringify({ device: deviceId, key: b64u(K) })] as const);
  if (app) await context.addInitScript(([key, notices]) => {
    const asked: string[] = [];
    Object.assign(window, { asked, EmberDeckApp: { info: () => JSON.stringify({ api: 1, version: "1.2.0", code: 20, webview: "140", via: "wifi", notices }), loadKey: () => key, saveKey: () => true, openNotificationSetup: () => { asked.push("notices"); } } });
  }, [JSON.stringify({ device: deviceId, key: b64u(K) }), app] as const);
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/upload") return pc.piece(route);
    if (url.pathname.startsWith("/api/")) return route.abort();
    try { await route.fulfill({ status: 200, body: await fs.readFile(path.join(dist, url.pathname === "/" ? "remote.html" : decodeURIComponent(url.pathname))), contentType: types[path.extname(url.pathname || ".html")] ?? "text/html" }); }
    catch { await route.fulfill({ status: 404, body: "" }); }
  });
  await context.routeWebSocket(`${origin.replace("http", "ws")}/ws`, (ws) => pc.attach(ws));
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log(`page: ${error.message}`));
  await page.goto(`${origin}/`);
  await expect(page.locator(".grid-stack-item[data-widget-kind]").first()).toBeVisible({ timeout: 60_000 });
  return { context, page };
}

// ---- What is measured (runs in the page) ----
function faults(): string[] {
  const found: string[] = [], sheet = document.querySelector<HTMLElement>(".send-sheet, .remote-sheet");
  if (!sheet) return ["no sheet"];
  const box = sheet.getBoundingClientRect(), shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const name = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40);
  if (box.left < -.5 || box.right > innerWidth + .5 || box.top < -.5 || box.bottom > innerHeight + .5) found.push(`the sheet leaves the screen: ${[box.left, box.top, box.right, box.bottom].map(Math.round)}`);
  const body = sheet.querySelector<HTMLElement>(".widget-sheet-body") ?? sheet;
  if (body.scrollWidth > body.clientWidth + 1) found.push(`it scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  if (sheet.querySelector(".send-list") && body.clientHeight < 90) found.push(`only ${body.clientHeight} px are left for the list`);
  for (const el of sheet.querySelectorAll<HTMLElement>(sheet.matches(".send-sheet") ? "button" : ".sheet-entry")) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) found.push(`"${name(el)}" is ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) found.push(`"${name(el)}" runs out of its button`);
    if (r.left < box.left - .5 || r.right > box.right + .5) found.push(`"${name(el)}" leaves the sheet`);
  }
  // The list beside the buttons: these stay in sight, so they have to fit, or their end comes into sight with the list's.
  const side = sheet.querySelector(".send-top"), top = side?.getBoundingClientRect(), list = sheet.querySelector(".send-list")?.getBoundingClientRect();
  if (side && top && list && list.left > top.right && top.height > body.clientHeight + 1) {
    const first = sheet.querySelector(".send-top > *")!.getBoundingClientRect(), before = body.scrollTop;
    if (first.bottom > body.getBoundingClientRect().bottom + .5) found.push("not even the first thing beside the list is in sight");
    body.scrollTop = body.scrollHeight;
    if (side.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom + 1) found.push(`the side beside the list is ${Math.round(top.height)} px high, there are ${body.clientHeight}, and its end cannot be reached`);
    body.scrollTop = before;
  }
  for (const el of document.querySelectorAll<HTMLElement>(".toast-stack > *")) if (shown(el)) found.push(`a message lies on it: "${name(el)}"`);
  const picks = [...sheet.querySelectorAll(".send-pick")].map((el) => el.getBoundingClientRect());
  const feet = [...sheet.querySelectorAll(".send-foot")].map((el) => el.getBoundingClientRect());
  for (const pair of [picks, feet]) if (pair.length === 2 && Math.abs(pair[0].width - pair[1].width) > 1) found.push("two buttons beside each other are not equally wide");
  // A long name: its ending follows the dots at once, and it uses the room there is.
  for (const el of sheet.querySelectorAll<HTMLElement>(".send-name > [aria-hidden]")) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const room = el.parentElement!.getBoundingClientRect(), text = range.getBoundingClientRect();
    if (text.right > room.right + .5) found.push(`"${el.textContent}" runs out of its room by ${Math.round(text.right - room.right)} px`);
    if (room.right - text.right > 2 * parseFloat(getComputedStyle(el).fontSize)) found.push(`"${el.textContent}" leaves ${Math.round(room.right - text.right)} px unused`);
  }
  const title = sheet.querySelector("h2"), entry = sheet.querySelector(".sheet-entry strong");
  if (title && entry && parseFloat(getComputedStyle(entry).fontSize) > parseFloat(getComputedStyle(title).fontSize)) found.push("an entry is larger than the menu's title");
  for (const el of sheet.querySelectorAll<HTMLElement>(".send-word, .send-hint, .send-told strong, .send-says > p:not(.send-room), .send-name, .sheet-entry :is(strong, small), .widget-sheet-title"))
    if (shown(el) && (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline" || el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflow !== "visible")) found.push(`"${name(el)}" is cut off`);
  for (const el of sheet.querySelectorAll<HTMLElement>(".send-word, .send-hint, .send-says > p, .sheet-entry small")) if (parseFloat(getComputedStyle(el).fontSize) < 12) found.push(`"${name(el)}" is smaller than 12 px`);
  const rows = [...sheet.querySelectorAll(".send-row")].map((el) => el.getBoundingClientRect().height);
  // (Beside the buttons the first row begins without a line and stands a little higher, in every state.)
  const alike = top && list && list.left > top.right ? rows.slice(1) : rows;
  if (alike.length && Math.max(...alike) - Math.min(...alike) > 1.2 || rows[0] > alike[0] + 1.2) found.push(`rows of different heights: ${rows.map((h) => h.toFixed(1))}`);
  for (const row of sheet.querySelectorAll(".send-row")) {
    const n = row.querySelector(".send-name")!.getBoundingClientRect(), a = row.querySelector(".send-act")!.getBoundingClientRect();
    if (n.right > a.left + .5) found.push("a name runs under its button");
    if (n.width < 60) found.push(`a name has only ${Math.round(n.width)} px`);
  }
  return found;
}
/** The page has drawn itself for its new size: the sheet stands where it belongs, and nothing has moved for a few frames. */
async function drawn(): Promise<void> {
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve)), end = performance.now() + 5_000;
  const now = () => [...document.querySelectorAll(".send-sheet, .remote-sheet, :is(.send-sheet, .remote-sheet) *")].map((el) => { const r = el.getBoundingClientRect(); return `${r.left},${r.top},${r.width},${r.height}`; }).join();
  const side = Math.min(innerWidth, innerHeight) >= 600 && innerWidth > innerHeight;
  for (let before = "", same = 0; same < 4 && performance.now() < end;) {
    await frame();
    const next = now(), sheet = document.querySelector<HTMLElement>(".send-sheet");
    same = next === before && (!sheet || (sheet.dataset.placement === "side") === side) ? same + 1 : 0;
    before = next;
  }
}
/** Where everything of the sheet stands. */
const places = () => Object.fromEntries([".send-pick", ".send-told", ".send-told strong", ".send-row:nth-child(1)", ".send-row:nth-child(2)", ".send-row:nth-child(1) .send-act", ".send-row:nth-child(2) .send-act", ".send-foot", ".widget-sheet-head"].flatMap((selector) => {
  const r = document.querySelector(selector)?.getBoundingClientRect();
  return r ? [[selector, [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 2) / 2)]] : [];
}));

const upright = [[360, 640], [390, 844], [412, 915], [768, 1024], [820, 1180]] as const;
const sizes = [...upright.flatMap(([w, h]) => [[w, h], [h, w]]), [800, 280]] as [number, number][];
const long = "Urlaub an der See mit allen zusammen im Sommer 2026, Tag 12 (Kopie).jpeg";
const files = (count: number) => Array.from({ length: count }, (_, i) => ({ name: i === 1 ? long : i === 2 ? "Film vom Strand.mp4" : `IMG_20${41 + i}.jpg`, mimeType: i === 2 ? "video/mp4" : "image/jpeg", buffer: Buffer.alloc(i === 1 ? 8 * PIECE : 3 * PIECE, i + 1) }));
const pick = (page: Page, count = 4) => page.locator('.send input[type="file"]').first().setInputFiles(files(count));

for (const [engineName, engine] of [["Chromium", chromium], ["WebKit", webkit]] as const) test.describe(engineName, () => {
  let browser: Browser | null = null, pc: DemoPc;
  test.beforeAll(async () => { try { browser = await engine.launch(); } catch { browser = null; } await fs.mkdir(out, { recursive: true }); });
  test.afterAll(async () => { await browser?.close(); });
  test.beforeEach(() => { test.skip(!browser, `${engineName} for Playwright is not installed.`); pc = new DemoPc(); });
  test.afterEach(() => pc.stop());

  /** Every size, text size and design for what the sheet shows right now. */
  const wear = async (page: Page, design: Look["design"], text: number) => {
    pc.show({ design, text });
    await expect.poll(() => page.evaluate(() => [document.documentElement.dataset.ultra, document.querySelector<HTMLElement>(".app")!.style.getPropertyValue("--font-scale")]).then(([d, s]) => d === design && Math.abs(Number(s) - text * 1.06) < .002)).toBe(true);
  };
  const looks = (["classic", "glass"] as const).flatMap((design) => [.7, 1, 1.4].map((text) => [design, text] as const));
  /** `as`: only in the look it has right now (without a link the PC cannot give it another one). */
  async function everywhere(page: Page, state: string, as?: (typeof looks)[number]) {
    const found: string[] = [];
    for (const [design, text] of as ? [as] : looks) {
      if (!as) await wear(page, design, text);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(60);
        await page.evaluate(drawn);
        for (const fault of await page.evaluate(faults)) found.push(`${state} ${width}x${height} ${design} ${text}: ${fault}`);
        if (design === "classic" ? text !== .7 : text === 1) await page.screenshot({ path: path.join(out, `${engineName}-${pc.look.language}-${state}-${design}-${text}-${width}x${height}.png`), animations: "disabled" });
      }
    }
    if (!as) await wear(page, "classic", 1);
    await page.setViewportSize({ width: 390, height: 844 });
    return found;
  }

  for (const language of ["de", "en"] as const) test(`every state fits every phone and tablet (${language})`, async () => {
    test.setTimeout(900_000);
    pc.look.language = language;
    const { context, page } = await open(browser!, pc, 390, 844);
    const word = (de: string, en: string) => (language === "de" ? de : en), found: string[] = [];
    const menu = async () => { await page.locator(".remote-sheet-open").click(); await expect(page.locator(".remote-sheet .send-entry")).toBeVisible(); };
    await menu();
    found.push(...await everywhere(page, "menu"));
    await page.locator("button.send-entry").click();
    await expect(page.getByRole("dialog", { name: word("An den PC senden", "Send to the PC") })).toBeVisible();
    found.push(...await everywhere(page, "empty"));

    // One arrived, one in the middle, two wait.
    pc.budget = 6 * PIECE;
    await pick(page);
    await expect(page.locator(".send-row[data-state=saved]")).toHaveCount(1);
    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(page.locator(".send-row[data-state=active] .send-word")).toHaveText(/0[,.]8 .* 2[,.]1 MB/);
    found.push(...await everywhere(page, "running"));

    for (const look of [["glass", 1.4], ["classic", 1]] as const) {
      await wear(page, look[0], look[1]);
      pc.away = true;
      pc.end();
      await expect(page.locator(".send-row[data-state=active] .send-word")).toHaveText(word("Unterbrochen", "Interrupted"), { timeout: 10_000 });
      found.push(...await everywhere(page, "paused", look));
      pc.away = false;
      await expect(page.locator(".send-row[data-state=active] .send-word")).toHaveText(/MB/, { timeout: 60_000 });
    }
    pc.go(Infinity);
    await expect(page.locator(".send-row[data-state=saved]")).toHaveCount(4, { timeout: 60_000 });
    await expect(page.locator(".send-told strong")).toHaveText(word("Angekommen", "Arrived"));
    found.push(...await everywhere(page, "done"));

    // The page is loaded anew between two files: the sign is there and leads to what is left to do.
    pc.budget = 3 * PIECE;
    await pick(page);
    await expect(page.locator(".send-row[data-state=saved]")).toHaveCount(1);
    await page.reload();
    const sign = page.locator(".send-sign");
    await expect(sign).toHaveAccessibleName(word("An den PC senden: Nicht alles gesendet", "Send to the PC: Not everything was sent"), { timeout: 60_000 });
    await sign.click();
    await expect(page.locator(".send-told [role=status]")).toHaveText(word("1 von 4 sind angekommen. Wähle die übrigen noch einmal aus.", "1 of 4 have arrived. Choose the rest again."));
    found.push(...await everywhere(page, "reloaded"));
    pc.go(Infinity);

    // What had arrived before is left out; the PC takes nothing more of the others, for the reason with the longest sentence.
    pc.refuse = "folder";
    await pick(page, 3);
    await expect(page.locator(".send-row[data-state=failed]")).toHaveCount(2);
    await expect(page.locator(".send-row[data-state=saved] .send-word")).toHaveText(word("Schon am PC", "Already on the PC"));
    found.push(...await everywhere(page, "failed"));

    pc.files = false;
    pc.end();
    await expect(page.locator(".send-pick")).toHaveCount(0, { timeout: 20_000 });
    found.push(...await everywhere(page, "no-right"));
    await page.keyboard.press("Escape");
    await expect(sign).toBeVisible();
    await sign.click();
    await page.getByRole("button", { name: word("Fertig", "Done"), exact: true }).click();
    await expect(sign).toHaveCount(0);
    await menu();
    await expect(page.locator("section.send-entry")).toBeVisible();
    found.push(...await everywhere(page, "menu-no-right"));
    await fs.writeFile(path.join(out, `faults-${engineName}-${language}.txt`), found.join("\n"));
    expect(found).toEqual([]);
    await context.close();
  });

  test("nothing moves while files are on their way, whatever happens to them", async () => {
    test.setTimeout(240_000);
    for (const [width, height, text] of [[360, 640, 1.4], [390, 844, 1], [844, 390, 1], [1180, 820, 1]] as const) {
      pc.look = { ...pc.look, text, form: Math.min(width, height) >= 600 ? "tablet" : "phone" };
      pc.budget = PIECE;
      pc.away = false;
      const { context, page } = await open(browser!, pc, width, height);
      // A phone's scrollbar lies over the page; a PC's takes 12 px, and WebKit there keeps a longer list's one after the list got shorter.
      await page.addStyleTag({ content: "* { scrollbar-width: none !important; }" });
      await page.locator(".remote-sheet-open").click();
      await page.locator("button.send-entry").click();
      await pick(page, 2);
      await expect(page.getByRole("progressbar")).toBeVisible();
      const start = await page.evaluate(places), at = `${width}x${height}`;
      pc.go(3 * PIECE);
      await expect(page.locator(".send-row:nth-child(1)[data-state=saved]")).toBeVisible();
      expect(await page.evaluate(places), `${at}: the first has arrived`).toEqual(start);
      pc.away = true;
      pc.end();
      await expect(page.locator(".send-told")).toHaveAttribute("data-tone", "paused", { timeout: 10_000 });
      expect(await page.evaluate(places), `${at}: the link is gone`).toEqual(start);
      pc.away = false;
      pc.go(Infinity);
      await expect(page.locator(".send-told")).toHaveAttribute("data-tone", "good", { timeout: 60_000 });
      expect(await page.evaluate(places), `${at}: all have arrived`).toEqual(start);
      // One file alone: its foot is there from the beginning.
      pc.budget = PIECE;
      await pick(page, 1);
      await expect(page.locator(".send-row")).toHaveCount(1);
      await expect(page.getByRole("progressbar")).toBeVisible();
      await page.evaluate(drawn);
      const one = await page.evaluate(places);
      pc.go(Infinity);
      await expect(page.locator(".send-told")).toHaveAttribute("data-tone", "good", { timeout: 60_000 });
      expect(await page.evaluate(places), `${at}: the only one has arrived`).toEqual(one);
      await context.close();
    }
  });

  test("closed, a sign with the progress stays beside the page dots and leads back; it is never under a finger on a card", async () => {
    test.setTimeout(120_000);
    pc.look.pages = 7;
    const { context, page } = await open(browser!, pc, 360, 640);
    await page.locator(".remote-sheet-open").click();
    pc.budget = 4 * PIECE;
    await page.locator("button.send-entry").click();
    await pick(page, 2);
    await expect(page.locator(".send-row[data-state=saved]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    const sign = page.locator(".send-sign");
    await expect(sign).toBeVisible();
    await expect(sign).toHaveAccessibleName(/^An den PC senden: 1 von 2 gesendet, 3\d.%$/);
    const boxes = await page.evaluate(() => {
      const rect = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
      return { sign: rect(document.querySelector(".send-sign")!), menu: rect(document.querySelector(".remote-sheet-open")!), dots: rect(document.querySelector(".page-dots")!).right, cards: [...document.querySelectorAll(".grid-stack-item-content")].map(rect) };
    });
    expect(boxes.sign.right - boxes.sign.left).toBeGreaterThanOrEqual(44);
    expect(boxes.sign.bottom - boxes.sign.top).toBeGreaterThanOrEqual(44);
    expect(Math.abs(boxes.sign.top - boxes.menu.top)).toBeLessThanOrEqual(1);
    expect(boxes.dots).toBeLessThanOrEqual(boxes.sign.left + 2);
    for (const card of boxes.cards) expect(card.bottom).toBeLessThanOrEqual(boxes.sign.top + 6);
    await page.screenshot({ path: path.join(out, `${engineName}-sign.png`) });
    await sign.click();
    await expect(page.locator(".send-sheet")).toBeVisible();
    await expect(sign).toHaveCount(0);
    await page.keyboard.press("Escape");
    pc.go(Infinity);
    await expect(page.locator(".toast")).toContainText("2 Dateien sind am PC im Ordner „EmberDeck“.", { timeout: 30_000 });
    await expect(sign).toHaveAccessibleName("An den PC senden: Angekommen");
    await page.screenshot({ path: path.join(out, `${engineName}-sign-done.png`) });
    await context.close();
  });

  test("what sends files loads when the person opens it, not with the page and not ahead for the road", async () => {
    const part = (await fs.readdir(path.join(dist, "assets"))).filter((file) => file.endsWith(".js") && readFileSync(path.join(dist, "assets", file), "utf8").includes("files.begin"));
    expect(part).toHaveLength(1);
    const { context, page } = await open(browser!, pc, 390, 844);
    const loaded = () => page.evaluate((file) => performance.getEntriesByType("resource").some((entry) => entry.name.endsWith(file)), part[0]);
    // (The page fetches what it needs on the road three seconds after the start.)
    await page.waitForTimeout(5_000);
    await page.locator(".remote-sheet-open").click();
    await expect(page.locator("button.send-entry")).toBeVisible();
    expect(await loaded()).toBe(false);
    await page.locator("button.send-entry").click();
    await expect(page.locator(".send-sheet")).toBeVisible();
    expect(await loaded()).toBe(true);
    await context.close();
  });

  test("a hundred photos: the one on its way is in sight, and the page stays quick", async () => {
    test.setTimeout(120_000);
    const { context, page } = await open(browser!, pc, 390, 844);
    await page.locator(".remote-sheet-open").click();
    await page.locator("button.send-entry").click();
    pc.budget = 50 * 200_000;
    await page.locator('.send input[type="file"]').first().setInputFiles(Array.from({ length: 100 }, (_, i) => ({ name: `IMG_${3000 + i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.alloc(200_000, i) })));
    await expect(page.locator(".send-row[data-state=saved]")).toHaveCount(50, { timeout: 60_000 });
    await page.keyboard.press("Escape");
    await page.locator(".send-sign").click();
    await expect(page.locator(".send-row[data-state=active]")).toBeInViewport();
    await page.screenshot({ path: path.join(out, `${engineName}-hundred.png`) });
    pc.go(Infinity);
    await expect(page.locator(".send-told strong")).toHaveText("Angekommen", { timeout: 60_000 });
    await context.close();
  });

  if (engineName === "Chromium") for (const language of ["de", "en"] as const) test(`in the app the menu leads to the phone's notifications (${language})`, async () => {
    test.setTimeout(300_000);
    pc.look.language = language;
    const found: string[] = [];
    for (const notices of ["off", "on"] as const) {
      const { context, page } = await open(browser!, pc, 390, 844, 1, notices);
      await page.locator(".remote-sheet-open").click();
      await expect(page.locator(".remote-sheet > .sheet-entry, .remote-sheet .sheet-entry")).toHaveCount(2);
      if (notices === "off") found.push(...await everywhere(page, "app-menu"));
      else await page.screenshot({ path: path.join(out, `Chromium-${language}-app-menu-on.png`), animations: "disabled" });
      await page.locator("button.notice-entry").click();
      expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual(["notices"]);
      await context.close();
    }
    expect(found).toEqual([]);
  });

  if (engineName === "Chromium") test("in a contrast theme of the system the progress and every button can still be seen", async () => {
    test.setTimeout(120_000);
    const { context, page } = await open(browser!, pc, 390, 844);
    await page.emulateMedia({ forcedColors: "active" });
    await page.locator(".remote-sheet-open").click();
    await page.screenshot({ path: path.join(out, "contrast-menu.png"), animations: "disabled" });
    await page.locator("button.send-entry").click();
    pc.budget = 6 * PIECE;
    await pick(page);
    await expect(page.locator(".send-row[data-state=saved]")).toHaveCount(1);
    await expect(page.locator(".send-row[data-state=active] .send-word")).toHaveText(/0,8 /);
    await page.screenshot({ path: path.join(out, "contrast-running.png"), animations: "disabled" });
    const seen = await page.evaluate(() => {
      // The colour that is really seen: a see-through one on what lies below it.
      const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d")!;
      const on = (...colors: string[]) => { for (const color of colors) { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); } const [r, g, b] = pen.getImageData(0, 0, 1, 1).data; return .2126 * r + .7152 * g + .0722 * b; };
      const bar = document.querySelector(".send-row[data-state=active] .send-bar")!, sheet = getComputedStyle(document.querySelector(".send-sheet")!).backgroundColor, rest = getComputedStyle(bar).backgroundColor;
      return { done: Math.abs(on(sheet, rest, getComputedStyle(bar, "::after").backgroundColor) - on(sheet, rest)), edge: getComputedStyle(bar).outlineStyle,
        flat: [...document.querySelectorAll<HTMLElement>(".send-sheet button")].filter((el) => parseFloat(getComputedStyle(el).borderTopWidth) < 1).map((el) => el.textContent) };
    });
    expect(seen.done).toBeGreaterThan(60);
    expect(seen.edge).toBe("solid");
    expect(seen.flat).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.locator(".send-sign")).toBeVisible();
    await page.screenshot({ path: path.join(out, "contrast-sign.png"), animations: "disabled" });
    await context.close();
  });

  if (engineName === "Chromium") test("on a phone with a sixth of this PC's speed the dashboard stays usable while files go out", async () => {
    test.setTimeout(300_000);
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), "emberdeck-look-")), film = path.join(folder, "Film vom Strand.mp4");
    await fs.writeFile(film, Buffer.alloc(60 * 1024 * 1024, 7));
    pc.look = { ...pc.look, motion: true, pages: 3 };
    const { context, page } = await open(browser!, pc, 390, 844);
    // The PC answers a piece at once, in the page: the phone then hashes without a break, which is the worst case for the
    // dashboard. (And the test tool cannot write out every piece on the page's own thread, as it does with a real request:
    // that alone made about three gaps in four pieces.)
    await page.evaluate(() => {
      const real = window.fetch;
      window.fetch = async (input, init) => {
        if (!String(input).endsWith("/api/upload")) return real(input, init);
        const next = Number((init!.headers as Record<string, string>)["X-ED-Offset"]) + (init!.body as Uint8Array).length;
        return new Response(JSON.stringify({ next }), { status: 200, headers: { "Content-Type": "application/json" } });
      };
      const calm = { gaps: [] as number[], pictures: 0, since: 0 };
      let last = performance.now();
      const picture = () => { const now = performance.now(); calm.gaps.push(now - last); calm.pictures++; last = now; requestAnimationFrame(picture); };
      requestAnimationFrame(picture);
      Object.assign(window, { calm });
    });
    await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 6 });
    const start = () => page.evaluate(() => { const c = (window as any).calm; c.gaps = []; c.pictures = 0; c.since = performance.now(); });
    const read = (what: string) => page.evaluate((name) => { const c = (window as any).calm, seconds = (performance.now() - c.since) / 1000, late = c.gaps.filter((g: number) => g > 50); return { name, seconds, late: late.length, longest: Math.max(...c.gaps), pictures: c.pictures / seconds }; }, what);
    const seen: Awaited<ReturnType<typeof read>>[] = [];
    await page.waitForTimeout(3_000);
    await start();
    await page.waitForTimeout(8_000);
    seen.push(await read("dashboard, nothing sent"));
    await page.locator(".remote-sheet-open").click();
    await page.locator("button.send-entry").click();
    await expect(page.locator(".send-pick").first()).toBeVisible();
    await page.waitForTimeout(1_500);
    await start();
    await page.waitForTimeout(8_000);
    seen.push(await read("sheet open, nothing sent"));
    const input = page.locator('.send input[type="file"]').first(), over = () => expect(page.locator(".send-told")).toHaveAttribute("data-tone", "good", { timeout: 120_000 });
    await input.setInputFiles(film);
    await expect(page.getByRole("progressbar")).toBeVisible();
    await start();
    await over();
    seen.push(await read("sheet open, 60 MB going out"));
    await input.setInputFiles(film);
    await expect(page.getByRole("progressbar")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".send-sign")).toBeVisible();
    await page.waitForTimeout(500);
    await start();
    await expect(page.locator(".send-sign")).toHaveAttribute("data-tone", "good", { timeout: 120_000 });
    seen.push(await read("sheet closed, 60 MB going out"));
    for (const s of seen) console.log(`six times slower, ${s.name}: ${s.seconds.toFixed(1)} s, ${s.pictures.toFixed(0)} pictures a second, ${s.late} gaps over 50 ms, longest ${s.longest.toFixed(0)} ms`);
    // (Single gaps say little: the same code varied by a factor of two between rounds. The pictures a second hardly do.)
    expect(seen[2].pictures).toBeGreaterThan(seen[1].pictures * .6);
    expect(seen[3].pictures).toBeGreaterThan(seen[0].pictures * .6);
    await context.close();
    await fs.rm(folder, { recursive: true, force: true });
  });

  if (engineName === "Chromium") test("every theme, light and dark", async () => {
    test.setTimeout(240_000);
    const { context, page } = await open(browser!, pc, 390, 844);
    await page.locator(".remote-sheet-open").click();
    await page.locator("button.send-entry").click();
    pc.budget = 6 * PIECE;
    await pick(page);
    await expect(page.locator(".send-row[data-state=saved]")).toHaveCount(1);
    for (const theme of styleIds) for (const scheme of ["dark", "light"] as const) {
      pc.show({ theme, scheme });
      await page.waitForTimeout(250);
      await page.locator(".send-sheet").screenshot({ path: path.join(out, `theme-${theme}-${scheme}.png`), animations: "disabled" });
    }
    await context.close();
  });
});

test("pictures for the docs", async () => {
  test.skip(!pictures, "Set EMBERDECK_SEND_PICTURES to a folder.");
  test.setTimeout(240_000);
  await fs.mkdir(pictures!, { recursive: true });
  const browser = await webkit.launch(), pc = new DemoPc(), shot = (page: Page, name: string) => page.screenshot({ path: path.join(pictures!, name), animations: "disabled" });
  const named = (page: Page, list: [string, number][]) => page.locator('.send input[type="file"]').first().setInputFiles(list.map(([name, pieces]) => ({ name, mimeType: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".pdf") ? "application/pdf" : "image/jpeg", buffer: Buffer.alloc(Math.round(pieces * PIECE), 1) })));
  const list: [string, number][] = [["IMG_2041.jpg", 12.6], ["IMG_2042.jpg", 9.3], ["Film vom Strand.mp4", 90.2], ["Fahrkarte.pdf", 1.4]];
  const { context, page } = await open(browser, pc, 390, 844, 2);
  await page.waitForTimeout(1_500);
  await page.locator(".remote-sheet-open").click();
  await shot(page, "1 Menue.png");
  await page.locator("button.send-entry").click();
  pc.budget = 60 * PIECE;
  await named(page, list);
  await expect(page.locator(".send-row[data-state=saved]")).toHaveCount(2, { timeout: 60_000 });
  await page.waitForTimeout(2_000);
  await shot(page, "2 Laeuft.png");
  pc.go(Infinity);
  await expect(page.locator(".send-told strong")).toHaveText("Angekommen", { timeout: 60_000 });
  await page.waitForTimeout(500);
  await shot(page, "3 Fertig.png");
  await context.close();
  const inApp = await open(browser, pc, 390, 844, 2, "off");
  await inApp.page.waitForTimeout(1_500);
  await inApp.page.locator(".remote-sheet-open").click();
  await shot(inApp.page, "5 Menue in der Android-App.png");
  await inApp.context.close();
  pc.look = { ...pc.look, form: "tablet" };
  const tablet = await open(browser, pc, 1180, 820, 2);
  await tablet.page.waitForTimeout(1_500);
  await tablet.page.locator(".remote-sheet-open").click();
  await tablet.page.locator("button.send-entry").click();
  pc.budget = 60 * PIECE;
  await named(tablet.page, list);
  await expect(tablet.page.locator(".send-row[data-state=saved]")).toHaveCount(2, { timeout: 60_000 });
  await tablet.page.waitForTimeout(2_000);
  await shot(tablet.page, "4 Tablet.png");
  pc.stop();
  await browser.close();
});

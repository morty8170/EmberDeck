// How an iPhone or iPad gets to EmberDeck and back to it, in Safari's engine (Playwright's WebKit) with the REAL built phone
// page (dist/remote.html): the way to the Home Screen in the browser, pairing in the Home Screen app with a photo of the
// PC's QR code or the typed code, a socket that hangs, and a cold start while the PC is off. What only iOS itself does –
// adding to the Home Screen, the camera, sockets that die behind the lock screen – cannot be seen here.
// Every screen is measured at iPhone and iPad sizes in German and English (nothing cut off, nothing beside the page, targets
// of 44 px) and pictured in artifacts/webkit-pairing (invented values only). Nothing reaches a network.
// Skipped with a note without WebKit (npx playwright install webkit) or dist (npm run build).
// Run: npx playwright test e2e/webkit-pairing.spec.ts (in src/ui). EMBERDECK_WEBKIT_ENGINE=edge: the same in Microsoft Edge.
/// <reference path="../src/vite-env.d.ts" />
import { test, expect, chromium, webkit, type Browser, type BrowserContext, type Page, type WebSocketRoute } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { qrModules, qrPath } from "../src/remote/PairingQr";
import { PROTOCOL_VERSION, authMac, b64u, compareCode, deviceKey, pairProof, readyMac } from "../src/remote/protocol";
import { setLanguage, t } from "../src/i18n";
import "../src/locales/en-webapp";

const dist = path.resolve("dist"), out = path.resolve("../../artifacts/webkit-pairing");
const origin = "http://192.0.2.10:47823";
const appVersion = JSON.parse(readFileSync(path.resolve("package.json"), "utf8")).version as string;
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".webp": "image/webp" };
const fileOf = (pathname: string) => { const file = path.join(dist, decodeURIComponent(pathname === "/" ? "/remote.html" : pathname)); return file.startsWith(dist) ? file : dist; };

const iphone = (tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
const mac = (tail: string) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
const agents = {
  safari26: iphone("Version/26.1 Mobile/15E148 Safari/604.1"), safari18: iphone("Version/18.7 Mobile/15E148 Safari/604.1"), other: iphone("CriOS/140.0.0.0 Mobile/15E148 Safari/604.1"),
  pad26: mac("Version/26.1 Safari/605.1.15"), app: iphone("Mobile/15E148"), padApp: mac(""),
};
interface Device { ua: string; width: number; height: number; screen: [number, number]; standalone: boolean; language?: "de" | "en" }

/** The PC, as far as a pairing goes: challenge, proof, the six digits, the device's key, the sign-in. */
class PairingPc {
  secret = crypto.getRandomValues(new Uint8Array(16));
  pairings: string[] = []; signIns = 0; asked: string[] = [];
  /** Sockets that stay silent, as Safari's do after the background; the PC's own answers to files go on. */
  silent = 0;
  private devices = new Map<string, Uint8Array>();
  get link() { return `${origin}/#pair=${b64u(this.secret)}`; }
  attach(ws: WebSocketRoute) {
    if (this.silent > 0) { this.silent--; return; }
    const nonceS = b64u(crypto.getRandomValues(new Uint8Array(16)));
    ws.send(JSON.stringify({ t: "challenge", v: PROTOCOL_VERSION, nonceS }));
    ws.onMessage(async (message) => {
      const f = JSON.parse(String(message)) as Record<string, string>;
      if (f.t === "pair") {
        if (f.proof !== pairProof(this.secret, nonceS, f.nonceC, f.name)) { await ws.close({ code: 4409, reason: "pairing closed" }); return; }
        ws.send(JSON.stringify({ t: "pairWait", compare: compareCode(this.secret, nonceS, f.nonceC) }));
        await new Promise((done) => setTimeout(done, 600));
        const device = `demo-${this.devices.size + 1}`;
        this.devices.set(device, deviceKey(this.secret, nonceS, f.nonceC));
        this.pairings.push(f.name);
        this.secret = crypto.getRandomValues(new Uint8Array(16));
        ws.send(JSON.stringify({ t: "paired", device }));
        await ws.close({ code: 4000, reason: "paired" });
      } else if (f.t === "auth") {
        const K = this.devices.get(f.device);
        if (!K || f.mac !== authMac(K, nonceS, f.nonceC)) { await ws.close({ code: 4401, reason: "bad auth" }); return; }
        this.signIns++;
        ws.send(JSON.stringify({ t: "ready", appVersion, tier: "view", scopes: [], secure: false, name: "Demo", layout: null, haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, mac: readyMac(K, nonceS, f.nonceC) }));
      }
    });
  }
}

let browser: Browser | undefined;
test.beforeAll(async () => {
  test.skip(!existsSync(path.join(dist, "remote.html")), "dist/remote.html is missing: npm run build first.");
  try { browser = process.env.EMBERDECK_WEBKIT_ENGINE === "edge" ? await chromium.launch({ channel: "msedge" }) : await webkit.launch(); }
  catch { test.skip(true, "WebKit for Playwright is not installed here (npx playwright install webkit); skipped."); return; }
  await fs.mkdir(out, { recursive: true });
});
test.afterAll(async () => { await browser?.close(); });
test.afterEach(() => setLanguage("de"));

async function open(device: Device, pc: PairingPc | null, prepare?: (context: BrowserContext) => Promise<unknown>): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser!.newContext({ viewport: { width: device.width, height: device.height }, screen: { width: device.screen[0], height: device.screen[1] }, deviceScaleFactor: 2,
    isMobile: device.screen[0] < 600, hasTouch: true, userAgent: device.ua, locale: device.language === "en" ? "en-US" : "de-DE" });
  await context.addInitScript(([standalone, language]) => {
    Object.defineProperty(Navigator.prototype, "standalone", { configurable: true, get: () => standalone });
    Object.defineProperty(Navigator.prototype, "maxTouchPoints", { configurable: true, get: () => 5 });
    try { localStorage.setItem("emberdeck-language", language); } catch { /* the blank page has none */ }
  }, [device.standalone, device.language ?? "de"] as const);
  if (pc) {
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      // The page's own pictures (the photo that was chosen) never leave it.
      if (url.protocol === "blob:") return route.continue();
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/") pc.asked.push(url.search);
      const file = fileOf(url.pathname);
      try { await route.fulfill({ status: 200, body: await fs.readFile(file), contentType: types[path.extname(file)] ?? "application/octet-stream" }); } catch { await route.fulfill({ status: 404, body: "" }); }
    });
    await context.routeWebSocket(`${origin.replace("http", "ws")}/ws`, (ws) => pc.attach(ws));
  }
  await prepare?.(context);
  return { page: await context.newPage(), context };
}

/** What would look broken: something beside the page, a word cut off, a target smaller than a finger, parts on each other, a
 * part that cannot be scrolled to. */
const broken = (selector: string) => {
  const found: string[] = [], root = document.querySelector<HTMLElement>(selector)!;
  const name = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? `.${el.className.split(" ")[0]}` : ""} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
  if (document.documentElement.scrollWidth > innerWidth + 1) found.push(`the page is ${document.documentElement.scrollWidth} px wide`);
  const shown = [...root.querySelectorAll<HTMLElement>("*")].filter((el) => !el.closest("svg svg, [hidden]") && el.getClientRects().length > 0);
  for (const el of shown) {
    const r = el.getBoundingClientRect();
    if (r.left < -0.5 || r.right > innerWidth + 0.5) found.push(`${name(el)} reaches ${Math.round(r.left)}…${Math.round(r.right)} of ${innerWidth}`);
    if (r.top + scrollY < -0.5) found.push(`${name(el)} begins above the page`);
    if (/^(P|SPAN|H1|SMALL|BUTTON|STRONG|LI)$/.test(el.tagName) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") found.push(`${name(el)} is cut off`);
    if (/^(BUTTON|INPUT)$/.test(el.tagName) && (r.height < 43.5 || r.width < 43.5)) found.push(`${name(el)} is ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const parts = shown.filter((el) => el.matches("h1, li, button, input, .remote-guide-arrow, form > p, main > p, .remote-card > *"));
  parts.forEach((a, i) => { for (const b of parts.slice(i + 1)) {
    if (a.contains(b) || b.contains(a)) continue;
    const r = a.getBoundingClientRect(), s = b.getBoundingClientRect();
    if (Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) found.push(`${name(a)} lies on ${name(b)}`);
  } });
  // The last thing on the page comes into sight.
  const last = parts.at(-1);
  last?.scrollIntoView({ block: "end" });
  const end = last?.getBoundingClientRect();
  if (end && (end.bottom > innerHeight + 1 || end.top < -1 && end.height < innerHeight)) found.push(`${name(last!)} cannot be scrolled to`);
  for (let el: Element | null = root; el; el = el.parentElement) el.scrollTop = 0;
  scrollTo(0, 0);
  return found;
};

const phones: [string, number, number, [number, number]][] = [["small", 320, 454, [320, 568]], ["se", 375, 553, [375, 667]], ["phone", 390, 664, [390, 844]], ["large", 440, 768, [440, 956]], ["turned", 852, 343, [393, 852]]];
const pads: [string, number, number, [number, number]][] = [["mini", 744, 1059, [744, 1133]], ["pad", 820, 1106, [820, 1180]], ["pad-turned", 1180, 746, [820, 1180]], ["pad-beside", 375, 1106, [820, 1180]]];

test("the way to the Home Screen names the buttons this browser has, whole at every size in both languages", async () => {
  test.setTimeout(600_000);
  const ways: [keyof typeof agents, string, string, typeof phones][] = [
    ["safari26", "menu", "Tippe unten auf **…** und dann auf **Teilen**.", phones], ["safari18", "bar", "Tippe unten auf **Teilen**.", phones],
    ["other", "other", "Tippe auf **Teilen**, meist neben der Adresse.", phones], ["pad26", "top", "Tippe oben auf **Teilen**.", pads]];
  const found: string[] = [];
  for (const language of ["de", "en"] as const) for (const [agent, upright, words, sizes] of ways) for (const [size, width, height, screen] of sizes) {
    setLanguage(language);
    const pc = new PairingPc(), sideways = size === "turned";
    // Held sideways, Safari has its bar at the top.
    const [way, first] = !sideways || agent === "other" ? [upright, words] : agent === "safari18" ? ["top", "Tippe oben auf **Teilen**."] : ["menu", "Tippe auf **…** und dann auf **Teilen**."];
    const { page, context } = await open({ ua: agents[agent], width, height, screen, standalone: false, language }, pc);
    // The icon's own address in a browser says what went wrong; else the usual way.
    const fromIcon = size === "phone" || size === "pad";
    await page.goto(fromIcon ? `${origin}/?home` : pc.link);
    const guide = page.locator(`.remote-guide[data-way="${way}"]`);
    await expect(guide).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { name: t("Erst zum Home-Bildschirm") })).toBeVisible();
    await expect(guide.locator("li").first()).toContainText(t(first).replaceAll("**", ""));
    await expect(guide.locator("[role=alert]")).toHaveCount(fromIcon ? 1 : 0);
    // The secret left the address, and the PC heard which page the phone shows.
    expect(page.url()).toBe(fromIcon ? `${origin}/?home` : `${origin}/`);
    await expect.poll(() => pc.asked).toContain("?step=home");
    const label = `${language}-${agent}-${size}`;
    found.push(...(await page.evaluate(broken, ".remote-guide")).map((what) => `${label}: ${what}`));
    await page.screenshot({ path: path.join(out, `guide-${label}.png`) });
    await context.close();
  }
  expect(found).toEqual([]);
});

const apps: [string, string, number, number, [number, number]][] = [["small", agents.app, 320, 568, [320, 568]], ["se", agents.app, 375, 667, [375, 667]], ["phone", agents.app, 390, 844, [390, 844]], ["large", agents.app, 440, 956, [440, 956]],
  ["se-turned", agents.app, 667, 375, [375, 667]], ["turned", agents.app, 844, 390, [390, 844]], ["mini", agents.padApp, 744, 1133, [744, 1133]], ["pad", agents.padApp, 820, 1180, [820, 1180]], ["pad-turned", agents.padApp, 1180, 820, [820, 1180]]];

/** A photo of the PC's screen with the code on it: a little crooked, a dim room. */
async function photoOf(text: string, crooked = 9): Promise<Buffer> {
  const context = await browser!.newContext({ viewport: { width: 900, height: 1200 } }), page = await context.newPage();
  const modules = qrModules(text)!, side = modules.length;
  await page.setContent(`<body style="margin:0;height:1200px;display:grid;place-items:center;background:linear-gradient(130deg,#1d2026,#4a4238)"><svg width="430" height="430" viewBox="0 0 ${side} ${side}"
    style="transform:perspective(1400px) rotateY(16deg) rotate(${crooked}deg);filter:brightness(.8)"><rect width="${side}" height="${side}" fill="#fff"/><path d="${qrPath(modules)}"/></svg></body>`);
  const shot = await page.screenshot({ type: "jpeg", quality: 60 });
  await context.close();
  return shot;
}

test("the pairing screen of the Home Screen app is whole at every size in both languages, also with a problem", async () => {
  test.setTimeout(600_000);
  const found: string[] = [], wrong = await photoOf("https://example.com/");
  for (const language of ["de", "en"] as const) for (const [size, ua, width, height, screen] of apps) {
    setLanguage(language);
    const pc = new PairingPc();
    const { page, context } = await open({ ua, width, height, screen, standalone: true, language }, pc);
    await page.goto(`${origin}/?home`);
    const label = `${language}-${size}`, form = page.locator(".remote-pair form");
    await expect(form.getByRole("button", { name: t("Code fotografieren") })).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => pc.asked).toContain("?step=code");
    found.push(...(await page.evaluate(broken, ".remote-pair")).map((what) => `${label}: ${what}`));
    await page.screenshot({ path: path.join(out, `pair-${label}.png`) });
    // The longest thing it can say. The buttons above it stay where they are.
    const button = form.getByRole("button", { name: t("Code fotografieren") }), before = await button.boundingBox();
    await page.locator("input[type=file]").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: wrong });
    await expect(page.locator(".remote-pair").getByRole("alert")).toHaveText(t("Das ist nicht der Code von EmberDeck. Fotografiere den, den der PC gerade zeigt."), { timeout: 20_000 });
    // It is in sight without looking for it.
    const said = (await page.locator(".remote-pair").getByRole("alert").boundingBox())!;
    if (said.y < 0 || said.y + said.height > height + 1) found.push(`${label}: what is wrong is out of sight (${Math.round(said.y)} to ${Math.round(said.y + said.height)} of ${height})`);
    await page.screenshot({ path: path.join(out, `pair-${label}-problem.png`) });
    await page.evaluate(() => { document.querySelector(".remote-pair")!.scrollTop = 0; });
    const after = (await button.boundingBox())!;
    for (const side of ["x", "y", "width", "height"] as const) if (Math.abs(after[side] - before![side]) > 0.5) found.push(`${label}: the button jumped (${side} ${before![side]} → ${after[side]})`);
    found.push(...(await page.evaluate(broken, ".remote-pair")).map((what) => `${label}, problem: ${what}`));
    await context.close();
  }
  expect(found).toEqual([]);
});

test("a photo of the PC's code pairs the Home Screen app: no character typed, both screens show the number, the key is kept", async () => {
  for (const [size, ua, width, height, screen] of [apps[2], apps[7]]) {
    const pc = new PairingPc();
    const { page, context } = await open({ ua, width, height, screen, standalone: true }, pc);
    await page.goto(`${origin}/?home`);
    await expect(page.getByRole("button", { name: "Code fotografieren" })).toBeVisible({ timeout: 20_000 });
    // Another PC's code first: refused here, nothing goes out.
    await page.locator("input[type=file]").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: await photoOf(pc.link.replace("192.0.2.10", "192.0.2.99")) });
    await expect(page.getByRole("alert")).toContainText("Dieser Code gehört zu einer anderen Adresse.", { timeout: 20_000 });
    expect(pc.pairings).toEqual([]);
    await page.locator("input[type=file]").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: await photoOf(pc.link, size === "pad" ? 90 : 9) });
    await expect(page.locator(".remote-compare")).toHaveText(/^\d{3} \d{3}$/, { timeout: 20_000 });
    await page.screenshot({ path: path.join(out, `compare-${size}.png`) });
    await expect.poll(() => pc.pairings, { timeout: 20_000 }).toEqual([size === "pad" ? "iPad" : "iPhone"]);
    await expect.poll(() => pc.signIns).toBeGreaterThan(0);
    expect(await page.evaluate((o) => localStorage.getItem(`emberdeck.remote.${o}`) ?? "", origin)).toContain("demo-1");
    expect(await page.evaluate(() => sessionStorage.getItem("emberdeck.remote.pairing"))).toBeNull();
    await context.close();
  }
});

test("a socket that hangs does not end the pairing: the page loads anew once and pairs by itself", async () => {
  const [, ua, width, height, screen] = apps[2], pc = new PairingPc();
  pc.silent = 1;
  const { page, context } = await open({ ua, width, height, screen, standalone: true }, pc);
  await page.goto(`${origin}/?home`);
  await expect(page.getByRole("button", { name: "Code fotografieren" })).toBeVisible({ timeout: 20_000 });
  await page.locator("input[type=file]").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: await photoOf(pc.link) });
  await expect(page.getByText("Verbinde mit dem PC …")).toBeVisible({ timeout: 20_000 });
  const loads: string[] = [];
  page.on("load", () => loads.push(page.url()));
  await expect.poll(() => pc.pairings, { timeout: 30_000 }).toEqual(["iPhone"]);
  expect(loads).toEqual([`${origin}/?home`]);
  await context.close();
});

/** The files as the PC serves them at home (RemoteStatic: the start may stay in the browser, hashed files for good), from a
 * real server on a loopback address that is not the cable's: Playwright's own answers would never be kept. */
async function pcAtHome() {
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url!, "http://127.0.0.2").pathname, file = fileOf(pathname);
    fs.readFile(file).then((body) => {
      const start = ["/", "/assets/boot.js", "/manifest.webmanifest"].includes(pathname);
      response.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream",
        "Cache-Control": /-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/.test(pathname) ? "private, max-age=31536000, immutable" : start ? "private, max-age=31536000" : "no-store" }).end(body);
    }, () => { response.writeHead(404).end(); });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.2", ready));
  return { at: `http://127.0.0.2:${(server.address() as { port: number }).port}`, off: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
}

test("with the PC off the icon still opens EmberDeck, which says so calmly and tries again", async () => {
  test.setTimeout(240_000);
  const pc = await pcAtHome(), found: string[] = [];
  const key = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const { page, context } = await open({ ua: agents.app, width: 390, height: 844, screen: [390, 844], standalone: true }, null, (c) => c.addInitScript((stored) => {
    try { localStorage.setItem(`emberdeck.remote.${location.origin}`, stored); localStorage.setItem(`emberdeck.remote.seen.${location.origin}`, String(Date.now() - 3_600_000)); } catch { /* the blank page has none */ }
  }, JSON.stringify({ device: "demo-1", key })));
  await page.clock.install();
  await page.goto(`${pc.at}/?home`);
  await expect(page.locator(".remote-overlay")).toBeVisible({ timeout: 20_000 });
  await pc.off();
  // The icon is tapped again: nothing answers, and the page is there all the same.
  await page.goto("about:blank");
  await page.goto(`${pc.at}/?home`);
  const card = page.locator(".remote-overlay .remote-card");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await page.clock.runFor(12_000);
  await expect(card).toContainText("PC schläft oder ist aus · zuletzt verbunden", { timeout: 20_000 });
  await expect(card.getByRole("button", { name: "Erneut versuchen" })).toBeVisible();
  await page.screenshot({ path: path.join(out, "off-1.png") });
  await page.clock.runFor(200_000);
  await expect(card).toContainText("Dann lösche dieses EmberDeck-Symbol");
  for (const [size, , width, height] of apps) {
    await page.setViewportSize({ width, height });
    found.push(...(await page.evaluate(broken, ".remote-overlay")).map((what) => `${size}: ${what}`));
    await page.screenshot({ path: path.join(out, `off-${size}.png`) });
  }
  expect(found).toEqual([]);
  await context.close();
});

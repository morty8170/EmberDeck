// How an iPhone or iPad gets to EmberDeck and back to it, in Safari's engine (Playwright's WebKit) with the REAL built phone
// page (dist/remote.html): the way to the Home Screen in the browser, pairing in the Home Screen app with a photo of the
// PC's QR code or the typed code, a code the PC refuses, a socket that hangs, a cold start while the PC is off, and a kept page
// that meets an updated PC. What only iOS itself does –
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
  const parts = shown.filter((el) => el.matches("h1, li, button, input, .remote-guide-arrow, form > p, main > p, .remote-pair-told > *, .remote-pair-shot > *, .remote-pair-say > *, .remote-card > *"));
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
    // At the top of a phone's page: the browser's own sheet comes up from the bottom while the person follows the steps.
    const top = (await guide.locator(".remote-guide-steps").boundingBox())!.y;
    if (sizes === phones && !sideways && top > 26) found.push(`${label}: the steps begin at ${Math.round(top)} px`);
    found.push(...(await page.evaluate(broken, ".remote-guide")).map((what) => `${label}: ${what}`));
    await page.screenshot({ path: path.join(out, `guide-${label}.png`) });
    await context.close();
  }
  expect(found).toEqual([]);
});

const apps: [string, string, number, number, [number, number]][] = [["small", agents.app, 320, 568, [320, 568]], ["se", agents.app, 375, 667, [375, 667]], ["phone", agents.app, 390, 844, [390, 844]], ["large", agents.app, 440, 956, [440, 956]],
  ["se-turned", agents.app, 667, 375, [375, 667]], ["turned", agents.app, 844, 390, [390, 844]], ["mini", agents.padApp, 744, 1133, [744, 1133]], ["pad", agents.padApp, 820, 1180, [820, 1180]], ["pad-turned", agents.padApp, 1180, 820, [820, 1180]]];

/** A photo of the PC's screen: the framed QR code of `text` with the written code beside it, a little crooked, a dim room. Without a
 * `text` the person photographed only the written code. */
async function photoOf(text: string | null, crooked = 9): Promise<Buffer> {
  const context = await browser!.newContext({ viewport: { width: 900, height: 1200 } }), page = await context.newPage();
  const modules = text === null ? null : qrModules(text)!, side = modules?.length ?? 0;
  const framed = modules && `<svg width="430" height="430" viewBox="0 0 ${side} ${side}" style="border-radius:20px;outline:8px solid #ffbc91;outline-offset:8px"><rect width="${side}" height="${side}" fill="#fff"/><path d="${qrPath(modules)}"/></svg>`;
  await page.setContent(`<body style="margin:0;height:1200px;overflow:hidden;background:linear-gradient(130deg,#1d2026,#4a4238)"><div style="position:absolute;left:235px;top:385px;height:430px;display:flex;align-items:center;gap:40px;transform-origin:215px 215px;
    transform:perspective(1400px) rotateY(16deg) rotate(${crooked}deg);filter:brightness(.8);color:#fff;font:700 60px Segoe UI,sans-serif;white-space:nowrap">${framed ?? ""}<span>K7QF-2M9D-<br>X4TB-H8RW</span></div></body>`);
  const shot = await page.screenshot({ type: "jpeg", quality: 60 });
  await context.close();
  return shot;
}

test("the pairing screen of the Home Screen app is whole at every size in both languages, also with a problem", async () => {
  test.setTimeout(600_000);
  // Only the written code; the longest thing it can say (the code of another address).
  const found: string[] = [], photos = [["none", await photoOf(null), "Auf dem Foto ist kein QR-Code. Er ist das Quadrat neben dem Code."],
    ["address", await photoOf(new PairingPc().link.replace("192.0.2.10", "192.0.2.99")), "Dieser Code gehört zu einer anderen Adresse. Lösche dieses EmberDeck-Symbol und scanne den Code mit der Kamera-App."]] as const;
  for (const language of ["de", "en"] as const) for (const [size, ua, width, height, screen] of apps) {
    setLanguage(language);
    const pc = new PairingPc();
    const { page, context } = await open({ ua, width, height, screen, standalone: true, language }, pc);
    await page.goto(`${origin}/?home`);
    const label = `${language}-${size}`, form = page.locator(".remote-pair form");
    await expect(form.getByRole("button", { name: t("QR-Code fotografieren") })).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => pc.asked).toContain("?step=code");
    // What belongs on the photo is seen before the camera opens: the picture, its sentence and the button together.
    await expect(page.locator(".remote-pair-shot")).toContainText(t("Fotografiere am PC das Quadrat im Rahmen."));
    const picture = page.locator(".shot-picture"), shown = (await picture.boundingBox())!, first = (await form.getByRole("button").first().boundingBox())!;
    if (shown.y < 0 || shown.height < 90 || Math.max(shown.y + shown.height, first.y + first.height) > height) found.push(`${label}: the picture and the button are not in sight together (${Math.round(shown.y)}, ${Math.round(shown.height)} high; button to ${Math.round(first.y + first.height)} of ${height})`);
    found.push(...(await page.evaluate(broken, ".remote-pair")).map((what) => `${label}: ${what}`));
    await page.screenshot({ path: path.join(out, `pair-${label}.png`) });
    // What a photo lacked: the button that takes the next one stays where it is.
    const button = form.getByRole("button").first(), before = await button.boundingBox();
    for (const [problem, buffer, says] of photos) {
      await page.locator("input[type=file]").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer });
      await expect(page.locator(".remote-pair").getByRole("alert")).toHaveText(t(says), { timeout: 30_000 });
      await expect(button).toHaveText(problem === "none" ? t("Erneut versuchen") : t("QR-Code fotografieren"));
      // It is in sight without looking for it.
      const said = (await page.locator(".remote-pair").getByRole("alert").boundingBox())!;
      if (said.y < 0 || said.y + said.height > height + 1) found.push(`${label}: what is wrong is out of sight (${Math.round(said.y)} to ${Math.round(said.y + said.height)} of ${height})`);
      await page.screenshot({ path: path.join(out, `pair-${label}-${problem}.png`) });
      if (problem === "none" && (await picture.boundingBox())!.height < 60) found.push(`${label}: the picture is only ${Math.round((await picture.boundingBox())!.height)} px high beside the answer`);
      await page.evaluate(() => { document.querySelector(".remote-pair")!.scrollTop = 0; });
      const after = (await button.boundingBox())!;
      for (const side of ["x", "y", "width", "height"] as const) if (Math.abs(after[side] - before![side]) > 0.5) found.push(`${label}, ${problem}: the button jumped (${side} ${before![side]} → ${after[side]})`);
      found.push(...(await page.evaluate(broken, ".remote-pair")).map((what) => `${label}, ${problem}: ${what}`));
    }
    await context.close();
  }
  expect(found).toEqual([]);
});

test("a refused code, a PC that is silent and a device the PC removed: whole at every size, and the way on is in sight", async () => {
  test.setTimeout(600_000);
  const found: string[] = [], written = await photoOf(null);
  for (const language of ["de", "en"] as const) for (const [device, ua] of [["iphone", agents.app], ["ipad", agents.padApp]] as const) {
    setLanguage(language);
    const pc = new PairingPc(), sizes = apps.filter(([, agent]) => agent === ua), [, , width, height, screen] = sizes[0];
    const { page, context } = await open({ ua, width, height, screen, standalone: true, language }, pc);
    const look = async (state: string) => {
      for (const [size, , width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(120);
        await page.evaluate(() => { document.querySelector(".remote-pair")!.scrollTop = 0; });
        const label = `${language}-${device}-${state}-${size}`;
        found.push(...(await page.evaluate(broken, ".remote-pair")).map((what) => `${label}: ${what}`));
        await page.screenshot({ path: path.join(out, `${label}.png`) });
        if (state === "silent") continue;
        // The photo of the new code is the way on.
        const button = (await page.locator(".remote-pair form button").first().boundingBox())!, told = (await page.locator(".remote-pair-problem").boundingBox())!;
        if (state === "missed") {
          // The answer to a photo stands with its picture at the button for the next one, whatever else is said.
          const shot = (await page.locator(".remote-pair-shot").boundingBox())!, beside = width > height && height < 540;
          if (beside ? shot.y + shot.height > height : Math.abs(shot.y + shot.height - button.y) > 60) found.push(`${label}: the answer to the photo (${Math.round(shot.y)} to ${Math.round(shot.y + shot.height)} of ${height}) is not at its button (${Math.round(button.y)})`);
          continue;
        }
        if (height > 600 || width > height ? button.y + button.height > height : false) found.push(`${label}: the photo button is out of sight (${Math.round(button.y)} of ${height})`);
        if (width > height && height < 540) {
          const title = (await page.getByRole("heading").boundingBox())!, form = (await page.locator(".remote-pair form").boundingBox())!;
          if (told.x + told.width > form.x || title.x + title.width > form.x) found.push(`${label}: what is wrong does not stand beside the form`);
          if (Math.abs(title.x + title.width / 2 - (told.x + told.width / 2)) > 30) found.push(`${label}: the title does not stand above what is wrong`);
        } else if (told.y + told.height > button.y) found.push(`${label}: what is wrong stands below the button`);
      }
      await page.setViewportSize({ width, height });
    };
    await page.goto(`${origin}/?home`);
    const type = async () => { await page.getByRole("textbox", { name: t("Code vom PC") }).fill("ABCD-EFGH-JKMN-PQRS"); await page.getByRole("button", { name: t("Koppeln"), exact: true }).click(); };
    await expect(page.getByRole("button", { name: t("QR-Code fotografieren") })).toBeVisible({ timeout: 20_000 });
    await type();
    await expect(page.locator(".remote-pair-problem")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".remote-pair form")).toBeVisible();
    await look("refused");
    await page.locator("input[type=file]").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: written });
    await expect(page.locator(".remote-pair-shot").getByRole("alert")).toHaveText(t("Auf dem Foto ist kein QR-Code. Er ist das Quadrat neben dem Code."), { timeout: 30_000 });
    await look("missed");
    // Every socket silent from now on: the one new load does not help either.
    pc.silent = 99;
    await type();
    await expect(page.locator(".remote-pair-problem")).toContainText(t("Der PC antwortet gerade nicht. Ist er wach, läuft EmberDeck dort und ist das Koppeln noch geöffnet?"), { timeout: 40_000 });
    await look("silent");
    await context.close();
    // A key the PC does not know any more.
    const stranger = new PairingPc(), removed = await open({ ua, width, height, screen, standalone: true, language }, null, async (c) => {
      await c.addInitScript((o) => { try { localStorage.setItem(`emberdeck.remote.${o}`, JSON.stringify({ device: "demo-9", key: "A".repeat(43) })); } catch { /* the blank page has none */ } }, origin);
      await c.route("**/*", async (route) => { const file = fileOf(new URL(route.request().url()).pathname); try { await route.fulfill({ status: 200, body: await fs.readFile(file), contentType: types[path.extname(file)] ?? "application/octet-stream" }); } catch { await route.fulfill({ status: 404, body: "" }); } });
      await c.routeWebSocket(`${origin.replace("http", "ws")}/ws`, (ws) => { ws.send(JSON.stringify({ t: "challenge", v: PROTOCOL_VERSION, nonceS: b64u(crypto.getRandomValues(new Uint8Array(16))) })); ws.onMessage(() => { void ws.close({ code: 4403, reason: "revoked" }); }); });
    });
    expect(stranger.pairings).toEqual([]);
    await removed.page.goto(`${origin}/?home`);
    if (await removed.page.locator(".remote-pair-problem").waitFor({ timeout: 15_000 }).then(() => true, () => false)) {
      for (const [size, , width, height] of sizes) {
        await removed.page.setViewportSize({ width, height });
        await removed.page.waitForTimeout(120);
        found.push(...(await removed.page.evaluate(broken, ".remote-pair")).map((what) => `${language}-${device}-removed-${size}: ${what}`));
        await removed.page.screenshot({ path: path.join(out, `${language}-${device}-removed-${size}.png`) });
      }
    } else found.push(`${language}-${device}: the removed device does not hear of it`);
    await removed.context.close();
  }
  expect(found).toEqual([]);
});

test("a photo of the PC's code pairs the Home Screen app: no character typed, both screens show the number, the key is kept", async () => {
  for (const [size, ua, width, height, screen] of [apps[2], apps[7]]) {
    const pc = new PairingPc();
    const { page, context } = await open({ ua, width, height, screen, standalone: true }, pc);
    await page.goto(`${origin}/?home`);
    await expect(page.getByRole("button", { name: "QR-Code fotografieren" })).toBeVisible({ timeout: 20_000 });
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
  await expect(page.getByRole("button", { name: "QR-Code fotografieren" })).toBeVisible({ timeout: 20_000 });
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
  // Another version of EmberDeck: the same interface, every script under another name (as its content's hash would give it).
  const scripts = (await fs.readdir(path.join(dist, "assets"))).filter((name) => /-[A-Za-z0-9_-]{8}\.js$/.test(name));
  const next = new Map(scripts.map((name) => [name, name.replace(/.{3}\.js$/, "Neu.js")])), before = new Map([...next].map(([name, later]) => [later, name]));
  expect(before.size).toBe(scripts.length);
  const names = new RegExp(scripts.map((name) => name.replace(/[.-]/g, "\\$&")).join("|"), "g");
  /** `updated`: it runs the other version. `keepsScripts`: false for a browser that let its scripts go. */
  const pc = { updated: false, keepsScripts: true, pages: 0 };
  const server = http.createServer((request, response) => {
    const url = new URL(request.url!, "http://127.0.0.2"), { pathname } = url, asked = pathname.split("/").at(-1)!;
    const file = pc.updated && /\.js$/.test(asked) && asked !== "boot.js" ? path.join(dist, "assets", before.get(asked) ?? "gone") : fileOf(pathname);
    if (pathname === "/" && !url.searchParams.has("step")) pc.pages++;
    fs.readFile(file).then((body) => {
      const start = ["/", "/assets/boot.js", "/manifest.webmanifest"].includes(pathname), hashed = /-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/.test(pathname);
      const whole = pc.updated && /\.(js|html)$/.test(file) ? Buffer.from(body.toString("utf8").replace(names, (name) => next.get(name)!)) : body;
      response.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream",
        "Cache-Control": hashed && pc.keepsScripts ? "private, max-age=31536000, immutable" : start ? "private, max-age=31536000" : "no-store" }).end(whole);
    }, () => { response.writeHead(404).end(); });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.2", ready));
  return { pc, at: `http://127.0.0.2:${(server.address() as { port: number }).port}`, off: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
}

const entryNow = (page: Page) => page.evaluate(() => document.querySelector<HTMLScriptElement>("script[type=module][src]")?.src.split("/").at(-1) ?? "");

test("a page the browser kept meets an updated PC: it loads the PC's page once, and the code just scanned is still there", async () => {
  test.setTimeout(120_000);
  const home = await pcAtHome(), secret = b64u(crypto.getRandomValues(new Uint8Array(16)));
  const { page, context } = await open({ ua: agents.safari26, width: 390, height: 664, screen: [390, 844], standalone: false }, null);
  await page.goto(home.at);
  await expect(page.locator(".remote-guide")).toBeVisible({ timeout: 20_000 });
  const old = await entryNow(page);
  // The PC gets an update; days later its code is scanned.
  home.pc.updated = true;
  const loads: string[] = [];
  page.on("load", () => loads.push(page.url()));
  await page.goto("about:blank");
  loads.length = 0;
  await page.goto(`${home.at}/#pair=${secret}`);
  await expect.poll(() => entryNow(page).catch(() => ""), { timeout: 20_000 }).toMatch(/Neu\.js$/);
  expect(await entryNow(page)).not.toBe(old);
  await expect(page.locator(".remote-guide")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Im Browser fortfahren" }).click();
  await expect(page.getByText("QR-Code erkannt.")).toBeVisible();
  await page.waitForTimeout(1_500);
  // The kept page, then the PC's one: no third load.
  expect(loads).toHaveLength(2);
  expect(page.url()).toBe(`${home.at}/`);
  expect(await page.evaluate(() => sessionStorage.getItem("emberdeck.remote.pairing"))).toBeNull();
  await context.close();
  await home.off();
});

test("the browser kept the page but not its scripts: from an updated PC it loads anew, and with the PC off it says so", async () => {
  test.setTimeout(120_000);
  const home = await pcAtHome();
  home.pc.keepsScripts = false;
  const { page, context } = await open({ ua: agents.app, width: 390, height: 844, screen: [390, 844], standalone: true }, null);
  await page.goto(`${home.at}/?home`);
  await expect(page.locator(".remote-pair form")).toBeVisible({ timeout: 20_000 });
  home.pc.updated = true;
  await page.goto("about:blank");
  await page.goto(`${home.at}/?home`);
  await expect(page.locator(".remote-pair form")).toBeVisible({ timeout: 20_000 });
  expect(await entryNow(page)).toMatch(/Neu\.js$/);
  await context.close();
  // Another device, and the PC goes off.
  const other = await open({ ua: agents.app, width: 390, height: 844, screen: [390, 844], standalone: true }, null), notice = other.page.locator("#root [role=alert]");
  await other.page.goto(`${home.at}/?home`);
  await expect(other.page.locator(".remote-pair form")).toBeVisible({ timeout: 20_000 });
  await home.off();
  await other.page.goto("about:blank");
  await other.page.goto(`${home.at}/?home`);
  await expect(notice).toContainText("Code: E-BOOT-TIMEOUT", { timeout: 20_000 });
  await expect(notice).toContainText("Läuft EmberDeck am PC?");
  // It stays: no reload into the browser's own error page.
  await other.page.waitForTimeout(6_000);
  await expect(notice).toBeVisible();
  await other.page.screenshot({ path: path.join(out, "off-without-scripts.png") });
  await other.context.close();
});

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

// Pairing an iPhone or iPad on the PC, in both of its frames: the pairing dialog (devices/PairDialog.tsx) and the first setup
// (onboarding/PairPage.tsx), which shows the title in its own narrow column and the step beside it. The built panel
// page (dist) in Edge, the engine of WebView2, with invented demo data (showcase/shim.ts answers every command, nothing
// reaches a PC). Each step, also with codes that ran out, at the PC's sizes in German and English, with the usual and larger
// text: no word cut off, no step that scrolls, the QR code and the whole short code in sight together, targets of 44 px. Pictures: artifacts/pair-pc.
// Skipped with a note without dist (npm run build). Run: npx playwright test e2e/pair-pc.spec.ts (in src/ui).
import { test, chromium, expect, type Browser, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { closeBrowser } from "./closeBrowser";
import { demoBundle } from "../showcase/demo-data";
import { installShim } from "../showcase/shim";
import { firstRunProfile } from "../src/onboarding/state";
import type { SetupDeviceKind } from "../src/types";

const dist = path.resolve("dist"), out = path.resolve("../../artifacts/pair-pc");
const windows: [number, number][] = [[800, 480], [1024, 600], [1280, 720], [1540, 720], [1920, 480], [1920, 1080], [600, 1024], [720, 1280]];

let browser: Browser;
test.beforeAll(async () => {
  test.skip(!existsSync(path.join(dist, "index.html")), "dist/index.html is missing: npm run build first.");
  browser = await chromium.launch({ channel: "msedge", headless: true });
  await fs.mkdir(out, { recursive: true });
});
test.afterAll(async () => { if (browser) await closeBrowser(browser); });

type Frame = "setup" | "dialog";
const roots: Record<Frame, string> = { setup: ".setup", dialog: ".pair-dialog" };
const onward: Record<Frame, string> = { setup: ".setup-next", dialog: ".pairing-nav .primary-button" }, backward: Record<Frame, string> = { setup: ".setup-back", dialog: ".pairing-nav .secondary-button" };

/** The setup of a PC that was interrupted at its pairing step, or "Gerät koppeln" in the window for phones and tablets. */
async function open(frame: Frame, language: "de" | "en", text: number, kind: SetupDeviceKind): Promise<{ page: Page; end: () => Promise<unknown> }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.route("https://emberdeck.local/**", (route) => {
    const request = new URL(route.request().url()).pathname, file = path.resolve(dist, "." + (request === "/" ? "/index.html" : request));
    return file.startsWith(dist + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  const profile = firstRunProfile(language, {});
  profile.settings.fontScale = text;
  profile.settings.onboarding = frame === "setup" ? { step: "pair", path: "remote", usage: "devices", remoteDevice: kind }
    : { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: "test-fixture", community: { done: true } };
  await page.addInitScript((profile) => {
    if (window !== window.top) return;
    const listeners: ((event: { data: unknown }) => void)[] = [];
    Object.assign(window, { chrome: { webview: {
      addEventListener: (_: string, fn: (event: { data: unknown }) => void) => { listeners.push(fn); },
      removeEventListener: (_: string, fn: (event: { data: unknown }) => void) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
      postMessage: ({ id, method }: { id: string; method: string }) => queueMicrotask(() => {
        const result = method === "init" ? { profile, snapshot: {}, requests: [], notifications: [], version: "test-fixture", app: { version: "test-fixture", touch: true } } : method.endsWith(".list") ? [] : true;
        listeners.slice().forEach((fn) => fn({ data: { id, result } }));
      }),
    } } });
  }, profile);
  const demo = demoBundle();
  demo.remote.usage = "devices";
  demo.remote.devices = [];
  await page.addInitScript(installShim, demo);
  await page.clock.install();
  await page.goto("https://emberdeck.local/");
  if (frame === "dialog") {
    await page.getByRole("button", { name: language === "de" ? "Gerät koppeln" : "Pair a device" }).first().click({ timeout: 30_000 });
    await page.locator(`.pairing-kind[data-kind="${kind}"]`).click();
  }
  await expect(page.locator(`${roots[frame]} .pairing[data-step="scan"] .pairing-qr`)).toBeVisible({ timeout: 30_000 });
  return { page, end: () => closeBrowser(context) };
}

/** What would look broken in the frame. */
const broken = (selector: string) => {
  const found: string[] = [], shown = (el: Element) => el.getClientRects().length > 0;
  const name = (el: Element) => `${el.tagName.toLowerCase()}.${String(el.getAttribute("class") ?? "").split(" ")[0]} "${(el.textContent ?? "").trim().slice(0, 34)}"`;
  const setup = document.querySelector(selector)!;
  for (const el of setup.querySelectorAll<HTMLElement>(".setup-text, .setup-content, .pairing, .pairing-body")) {
    const over = el.scrollHeight - el.clientHeight;
    if (shown(el) && over > 1) found.push(`${name(el).split(" ")[0]} scrolls by ${over} px`);
  }
  for (const el of setup.querySelectorAll<HTMLElement>("h1, p, small, li, span, strong, button")) {
    if (!shown(el) || el.closest(".sr-only") || getComputedStyle(el).display === "inline") continue;
    const box = el.getBoundingClientRect(), text = document.createRange();
    text.selectNodeContents(el);
    const words = text.getBoundingClientRect();
    // (A link inside a sentence takes a finger beyond its words, pairing.css .link-button::after: only the words count there.)
    const link = el.matches(".link-button"), wide = link || el.querySelector(".link-button") ? words.right > box.right + 1 : el.scrollWidth > el.clientWidth + 1;
    if (wide) found.push(`${name(el)} is wider than its place (${el.scrollWidth} in ${el.clientWidth} px)`);
    if (words.right > innerWidth + 0.5 || words.left < -0.5) found.push(`${name(el)} is beside the window`);
    if (el.tagName === "BUTTON" && (box.height + (link ? 24 : 0) < 43.5 || box.width < 43.5)) found.push(`${name(el)} is ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  const told = setup.querySelector<HTMLElement>(".pairing-text")!, em = parseFloat(getComputedStyle(told).fontSize);
  if (told.clientWidth < 9 * em) found.push(`the text has only ${Math.round(told.clientWidth)} px beside its picture`);
  // The codes: whole, in sight, and not on each other.
  const place = setup.querySelector(".pairing-body")!.getBoundingClientRect();
  // (The frame of the QR code that is photographed is drawn around it, 8 px wide with its gap.)
  const framed = (el: Element) => { const r = el.getBoundingClientRect(), more = el.closest("[data-photo]") && el.matches(".pairing-qr") ? 8 : 0; return new DOMRect(r.x - more, r.y - more, r.width + 2 * more, r.height + 2 * more); };
  const codes = [...setup.querySelectorAll(".pairing-qr, [data-photo] > strong, .device-pair-code, .device-pair-address")].map((el) => [name(el), framed(el)] as const);
  for (const [what, r] of codes) if (r.top < place.top - 0.5 || r.bottom > place.bottom + 0.5 || r.left < place.left - 0.5 || r.right > place.right + 0.5) found.push(`${what} is not whole in sight`);
  codes.forEach(([what, r], i) => { for (const [other, s] of codes.slice(i + 1)) if (Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) found.push(`${what} lies on ${other}`); });
  const photographed = setup.querySelector("[data-photo] .pairing-qr"), edge = photographed && getComputedStyle(photographed);
  if (edge && (edge.outlineStyle !== "solid" || parseFloat(edge.outlineWidth) < 3)) found.push("no frame around the code that is photographed");
  const port = setup.querySelector(".device-pair-address wbr")?.nextSibling;
  if (port) { const text = document.createRange(); text.selectNode(port); if (text.getClientRects().length !== 1) found.push("the port breaks in two"); }
  const qr = setup.querySelector(".pairing-qr")?.getBoundingClientRect();
  if (qr && qr.width < 128) found.push(`the QR code is only ${Math.round(qr.width)} px wide`);
  return found;
};

for (const frame of ["setup", "dialog"] as const) for (const kind of ["iphone", "ipad"] as const) test(`the steps for an ${kind} fit the ${frame} at every size, in both languages, with large print`, async () => {
  test.setTimeout(600_000);
  const found: string[] = [];
  for (const language of ["de", "en"] as const) for (const text of [1, 1.2, 1.4]) {
    const { page, end } = await open(frame, language, text, kind);
    const look = async (step: string, name = step) => {
      await expect(page.locator(`${roots[frame]} .pairing[data-step="${step}"]`)).toBeVisible();
      for (const [width, height] of windows) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const label = `${frame}-${kind}-${name}-${width}x${height}-${language}-${text * 100}`;
        found.push(...(await page.evaluate(broken, roots[frame])).map((what) => `${label}: ${what}`));
        await page.screenshot({ path: path.join(out, `${label}.png`) });
      }
    };
    await look("scan");
    await page.locator(onward[frame]).click();
    await look("home");
    await page.locator(onward[frame]).click();
    await expect(page.locator(".device-pair-code")).toHaveText("K7QF-2M9D-X4TB-H8RW");
    await look("code");
    // Ten minutes later: the same place says so, and the first step has a new code to offer where the QR code stood.
    await page.clock.fastForward(601_000);
    await look("code-over");
    await page.locator(backward[frame]).click();
    await page.locator(backward[frame]).click();
    await expect(page.locator(".pairing-qr-empty button")).toBeVisible();
    await look("scan", "scan-over");
    // A device used a new code: the PC asks, and the person says no.
    await page.locator(".pairing-qr-empty button").click();
    await expect(page.locator(".pairing-qr")).toBeVisible();
    const says = (pairingState: string) => page.evaluate((state) => (window as unknown as { __showcaseSetRemote: (patch: object) => unknown }).__showcaseSetRemote({ pairing: null, pairingState: state }), pairingState);
    await says("asking");
    await look("compare");
    await says("declined");
    await look("declined");
    await end();
  }
  await fs.writeFile(path.join(out, `found-${frame}-${kind}.txt`), found.join("\n"));
  expect(found).toEqual([]);
});

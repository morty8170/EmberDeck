// A phone or tablet that is too old for the interface, end to end: the REAL built phone page (dist/remote.html) in
// Playwright's WebKit and Chromium. An engine of today plays the old one in two ways: its regular expressions refuse
// lookbehind (what public/assets/boot.js asks for), and the delivered scripts hold an expression no engine can read, as
// Safari before 16.4 sees them (a real SyntaxError for the whole file). Both must say E-BROWSER-OLD and what is needed; a
// file that does not arrive must keep E-LOAD-FAILED, and a normal start stays as it is. Nothing reaches a network: every
// request to the invented address 192.0.2.10 is answered here.
// Skipped with a note when an engine is not installed (npx playwright install webkit chromium) or dist is missing
// (npm run build). Run: npx playwright test e2e/too-old.spec.ts (in src/ui).
import { test, expect, chromium, webkit, devices, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const dist = path.resolve("dist");
const out = path.resolve("../../artifacts/too-old");
const origin = "http://192.0.2.10:49434";
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png" };
/** What Safari before 16.4 makes of lookbehind: a group it does not know, so the file is not read at all. */
const unreadable = (script: string) => script.replace(/\(\?<[=!]/g, "(?<%");

type Fault = "none" | "no lookbehind" | "unreadable interface" | "unreadable entry" | "missing interface";
const engines = [
  { name: "WebKit", launch: () => webkit.launch(), ios: true, options: { ...devices["iPad Mini"] } },
  { name: "Chromium", launch: () => chromium.launch(), ios: false, options: { ...devices["Pixel 7"] } },
] as { name: string; launch: () => Promise<Browser>; ios: boolean; options: BrowserContextOptions }[];

async function start(browser: Browser, options: BrowserContextOptions, locale: string, fault: Fault): Promise<Page> {
  const context = await browser.newContext({ ...options, locale });
  if (fault === "no lookbehind") await context.addInitScript(() => {
    const Real = RegExp;
    window.RegExp = new Proxy(Real, {
      construct(target, args: [string, string?]) {
        if (/\(\?<[=!]/.test(String(args[0]))) throw new SyntaxError("Invalid regular expression: invalid group specifier name");
        return new target(...args);
      },
    });
  });
  // The interface's own file: the one the entry imports later (remoteMain.tsx).
  const entry = (await fs.readdir(path.join(dist, "assets"))).find((name) => /^remote-.*\.js$/.test(name))!;
  const app = /import\(`\.\/(shared-[\w-]+\.js)`\)/.exec(await fs.readFile(path.join(dist, "assets", entry), "utf8"))![1];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const file = path.join(dist, url.pathname === "/" ? "remote.html" : url.pathname);
    if (url.origin !== origin || !file.startsWith(dist) || !existsSync(file)) return route.abort();
    const name = path.basename(file), contentType = types[path.extname(file)] ?? "application/octet-stream";
    if (fault === "missing interface" && name === app) return route.abort();
    if (name.endsWith(".js") && name !== "boot.js") {
      let script = await fs.readFile(file, "utf8");
      if (fault === "unreadable interface") script = unreadable(script);
      if (fault === "unreadable entry" && name === entry) script += "\n/(?<%)/;";
      return route.fulfill({ status: 200, body: script, contentType });
    }
    return route.fulfill({ status: 200, body: await fs.readFile(file), contentType });
  });
  // No PC answers: the page stays at its pairing screen.
  await context.routeWebSocket(/\/ws$/, () => undefined);
  const page = await context.newPage();
  await page.goto(`${origin}/`);
  return page;
}
const notice = (page: Page) => page.locator("#root [role=alert]");

for (const engine of engines) test.describe(`too old a device in ${engine.name}`, () => {
  let browser: Browser | undefined;
  test.beforeAll(async () => {
    test.skip(!existsSync(path.join(dist, "remote.html")), "dist/remote.html is missing: npm run build first.");
    try { browser = await engine.launch(); } catch { test.skip(true, `${engine.name} for Playwright is not installed here; skipped.`); }
  });
  test.afterAll(async () => { await browser?.close(); });

  for (const fault of ["no lookbehind", "unreadable interface", "unreadable entry"] as const) for (const locale of ["de-DE", "en-US"])
    test(`${fault}, ${locale}: says too old and what is needed`, async () => {
      const page = await start(browser!, engine.options, locale, fault);
      await expect(notice(page)).toContainText("Code: E-BROWSER-OLD");
      const german = locale === "de-DE";
      await expect(notice(page)).toContainText(engine.ios
        ? (german ? "Das System dieses Geräts ist zu alt für EmberDeck." : "This device's system is too old for EmberDeck.")
        : (german ? "Dieser Browser ist zu alt für EmberDeck." : "This browser is too old for EmberDeck."));
      await expect(notice(page)).toContainText(engine.ios
        ? (german ? "Lässt sich das Gerät nicht auf Version 17 aktualisieren, kann es EmberDeck nicht anzeigen." : "A device that cannot be updated to version 17 cannot show EmberDeck.")
        : (german ? "EmberDeck braucht Chrome 122 oder neuer." : "EmberDeck needs Chrome 122 or later."));
      expect(await page.evaluate(() => document.documentElement.getAttribute("data-boot"))).toBe("old");
      // Whole on the screen, upright and turned, without scrolling sideways.
      const size = page.viewportSize()!;
      for (const turned of [false, true]) {
        await page.setViewportSize(turned ? { width: size.height, height: size.width } : size);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize(size);
      await page.screenshot({ path: path.join(out, `${engine.name}-${fault.replace(/ /g, "-")}-${locale}.png`) });
      await page.context().close();
    });

  test("a file that does not arrive keeps E-LOAD-FAILED", async () => {
    const page = await start(browser!, engine.options, "en-US", "missing interface");
    await expect(notice(page)).toContainText("Code: E-LOAD-FAILED");
    await page.context().close();
  });

  test("a normal start shows the interface, no notice", async () => {
    const page = await start(browser!, engine.options, "en-US", "none");
    await expect(page.locator("html[data-boot=mounted]")).toBeAttached();
    // The interface itself (an iPad: the way to the Home Screen; Android's browser: the app), no longer the start screen.
    await expect(page.locator("#boot-text")).toHaveCount(0);
    await expect(page.locator("#root").getByRole("heading").first()).toBeVisible();
    await expect(page.getByText(/E-(BOOT|BROWSER|LOAD)-/)).toHaveCount(0);
    await page.screenshot({ path: path.join(out, `${engine.name}-normal.png`) });
    await page.context().close();
  });
});

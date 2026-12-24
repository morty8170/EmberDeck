import { test, expect, chromium, type Page } from "@playwright/test";
import path from "node:path";
import { defaultProfile } from "../src/profile";
import type { Profile, UpdateMode } from "../src/types";

// Update modes with an explicit test fixture instead of GitHub: a fake host reports version 0.17.1 as available and
// records the commands. No download, nothing is installed. The countdown runs on Playwright's clock.
type Calls = { method: string; args?: Record<string, unknown> }[];

async function open(page: Page, mode: UpdateMode | undefined, options: { game?: boolean; language?: "de" | "en"; fresh?: boolean } = {}) {
  const dist = path.resolve("dist");
  await page.route("https://emberdeck.local/**", (route) => {
    const requestPath = new URL(route.request().url()).pathname;
    const file = path.resolve(dist, "." + (requestPath === "/" ? "/index.html" : requestPath));
    if (!file.startsWith(dist + path.sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  const profile: Profile = defaultProfile();
  profile.settings.autoMode = false;
  profile.settings.language = options.language ?? "de";
  if (mode) profile.settings.updateMode = mode;
  const snapshot = {
    sensors: [], monitors: [{ id: "fixture-monitor", deviceName: "Testmonitor", primary: true, x: 0, y: 0, width: 1280, height: 720 }],
    oledActive: false, haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] },
    ...(options.game ? { game: { id: "test-game", title: "Testspiel", source: "Steam", process: "fixture-game" } } : {}),
    // Published two days ago (mode "auto" waits 30 minutes after a release), or just now for the waiting test.
    update: { status: "available", current: "0.17.0", latest: "0.17.1", canInstall: true, notes: "Testdaten", page: null, checkedAt: new Date().toISOString(),
      publishedAt: new Date(Date.now() - (options.fresh ? 600_000 : 48 * 3600_000)).toISOString(), perUser: true },
  };
  await page.clock.install();
  await page.addInitScript(({ profile, snapshot }) => {
    const listeners: ((event: { data: unknown }) => void)[] = [];
    const calls: { method: string; args?: Record<string, unknown> }[] = [];
    const send = (data: unknown) => queueMicrotask(() => listeners.slice().forEach((fn) => fn({ data })));
    Object.assign(window, {
      fixtureCalls: calls,
      chrome: { webview: {
        addEventListener: (_: string, fn: (event: { data: unknown }) => void) => listeners.push(fn),
        removeEventListener: (_: string, fn: (event: { data: unknown }) => void) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
        postMessage: (request: { id: string; method: string; args: Record<string, unknown> }) => {
          calls.push({ method: request.method, args: request.args });
          if (request.method === "profile.save") Object.assign(profile, structuredClone(request.args));
          const result = request.method === "init" ? { profile, snapshot, requests: [], notifications: [], version: "test-fixture" }
            : request.method === "settings.read" ? { autostartEnabled: false } : true;
          send({ id: request.id, result });
        },
      } },
    });
  }, { profile, snapshot });
  await page.goto("https://emberdeck.local/");
  await expect(page.locator(".widget").first()).toBeVisible();
}
const installs = (page: Page) => page.evaluate(() => ((window as unknown as { fixtureCalls: Calls }).fixtureCalls).filter((c) => c.method === "update.install").length);

test.describe("Updates", () => {
  test("Automatic (default): countdown, then the host installs; Later waits", async () => {
    const browser = await chromium.launch({ channel: "msedge", headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await open(page, undefined);
      const card = page.getByRole("region", { name: "Update wird installiert" });
      await expect(card).toContainText("Update auf 0.17.1");
      // Only after the card is on screen does the countdown run; a cold start may show it a moment later, so the
      // check allows a second or two of tolerance instead of exactly 30.
      await expect(card).toContainText(/in (59|60) s/);
      await page.clock.fastForward(30_000);
      await expect(card).toContainText(/in (2[89]|30|31) s/);
      expect(await installs(page)).toBe(0);
      await page.clock.fastForward(31_000);
      await expect.poll(() => installs(page)).toBe(1);
      // The countdown marks the call as automatic: the host checks for a game again right before the start.
      expect(await page.evaluate(() => ((window as unknown as { fixtureCalls: Calls }).fixtureCalls).find((c) => c.method === "update.install")?.args)).toEqual({ automatic: true });

      const later = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await open(later, "auto");
      await later.getByRole("region", { name: "Update wird installiert" }).getByRole("button", { name: "Später" }).click();
      await expect(later.getByRole("region", { name: "Update wird installiert" })).toHaveCount(0);
      await later.clock.fastForward(120_000);
      expect(await installs(later)).toBe(0);
    } finally { await browser.close(); }
  });

  test("Automatic waits while a game runs; Manual only shows the notice; English texts", async () => {
    const browser = await chromium.launch({ channel: "msedge", headless: true });
    try {
      const gaming = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await open(gaming, "auto", { game: true });
      await gaming.clock.fastForward(120_000);
      await expect(gaming.getByRole("region", { name: "Update wird installiert" })).toHaveCount(0);
      expect(await installs(gaming)).toBe(0);

      const manual = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await open(manual, "manual");
      await expect(manual.getByRole("region", { name: "Update verfügbar" })).toBeVisible();
      await manual.clock.fastForward(120_000);
      expect(await installs(manual)).toBe(0);
      await manual.getByRole("region", { name: "Update verfügbar" }).getByRole("button", { name: "Jetzt aktualisieren" }).click();
      await expect.poll(() => installs(manual)).toBe(1);

      const english = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await open(english, "auto", { language: "en" });
      const card = english.getByRole("region", { name: "Update is being installed" });
      await expect(card).toContainText("Update to 0.17.1");
      await expect(card.getByRole("button", { name: "Later" })).toBeVisible();
      await expect(card.getByRole("button", { name: "Update now" })).toBeVisible();
      await english.clock.fastForward(5_000); // past the start animation
      await english.clock.fastForward(1_000);
      await english.waitForTimeout(1_500); // the card's entrance animation runs on real time
      await english.screenshot({ path: path.resolve("../../artifacts/update-countdown.png") });
    } finally { await browser.close(); }
  });

  test("Automatic waits 30 minutes after a release; the notice says when, by hand it installs at once", async () => {
    const browser = await chromium.launch({ channel: "msedge", headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await open(page, "auto", { fresh: true });
      await expect(page.getByRole("region", { name: "Update wird installiert" })).toHaveCount(0);
      const notice = page.getByRole("region", { name: "Update verfügbar" });
      await expect(notice).toContainText("Wird automatisch ab");
      await page.clock.fastForward(120_000);
      expect(await installs(page)).toBe(0);
      await notice.getByRole("button", { name: "Jetzt aktualisieren" }).click();
      await expect.poll(() => installs(page)).toBe(1);
    } finally { await browser.close(); }
  });
});

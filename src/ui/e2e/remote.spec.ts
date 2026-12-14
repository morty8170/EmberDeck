// Phone and tablet display end to end (opt-in). scripts/Test-UI.ps1 -Remote starts a Debug host with its own temporary
// data folder and the Debug-only switch --remote-loopback-test=<port>: the local server runs on 127.0.0.1 of that port
// only (no LAN address, no firewall rule, no adb), and a right pairing proof is confirmed by the host itself with what a
// person would choose first ("Nur ansehen", the first phone layout). The panel is driven over DevTools like the other
// host tests; the phone page runs in Microsoft Edge with the Pixel 7 profile and, when Playwright's WebKit is installed,
// in WebKit with the iPhone 15 profile (otherwise those tests are skipped with a note). Nothing here downloads a browser.
// Without EMBERDECK_E2E_REMOTE_CDP and EMBERDECK_E2E_REMOTE_PORT every test is skipped (a normal Test-UI.ps1 run).
import { test, expect, chromium, webkit, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";

const cdpPort = process.env.EMBERDECK_E2E_REMOTE_CDP ?? "";
const phonePort = process.env.EMBERDECK_E2E_REMOTE_PORT ?? "";
const optIn = /^\d+$/.test(cdpPort) && /^\d+$/.test(phonePort);
const optInNote = "Opt-in: scripts/Test-UI.ps1 -Remote starts the host and sets EMBERDECK_E2E_REMOTE_CDP and EMBERDECK_E2E_REMOTE_PORT.";

type Status = {
  usage: string; enabled: boolean; listening: boolean; reason: string | null;
  pairing: { url: string; code: string } | null;
  devices: { id: string; name: string; tier: string; connected: boolean; layoutId: string | null }[];
  usb?: { enabled: boolean; listening: boolean } | null;
};
type Profile = { settings: Record<string, unknown>; layouts: Record<string, unknown>; deviceLayouts?: { id: string; hidden: string[] }[] };

let host: Browser | undefined;
let panel: Page;

async function native<T = unknown>(method: string, args: unknown = {}): Promise<T> {
  return panel.evaluate(({ method, args }) => new Promise((resolve, reject) => {
    const bridge = (window as unknown as { chrome: { webview: { postMessage: (v: unknown) => void; addEventListener: (n: string, h: (e: MessageEvent) => void) => void; removeEventListener: (n: string, h: (e: MessageEvent) => void) => void } } }).chrome.webview;
    const id = crypto.randomUUID();
    const timer = setTimeout(() => reject(new Error("Native request timed out")), 30_000);
    const listener = (e: MessageEvent) => { if (e.data.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method, args });
  }), { method, args }) as Promise<T>;
}
const status = () => native<Status>("remote.status");
const sleepActive = async () => !!(await native<{ snapshot: { sleepTimer?: { active?: boolean } } }>("init")).snapshot.sleepTimer?.active;

// Demo widgets with fixed ids: media (live on a device), the music sleep timer (a control command) and a clock (hidden on
// the PC during the test). One automatic phone layout follows this Start page.
const startPage = { id: "e2e-start", name: "Start", widgets: [
  { id: "e2e-media", kind: "media", x: 0, y: 0, w: 6, h: 3, config: {} },
  { id: "e2e-sleep", kind: "timer", x: 6, y: 0, w: 6, h: 3, config: { timerMode: "sleep" } },
  { id: "e2e-clock", kind: "clock", x: 0, y: 3, w: 6, h: 3, config: {} },
] };
const phoneLayout = { id: "e2e-phone", name: "Testhandy", form: "phone", mode: "auto", hidden: [] as string[], autoViews: false };

/** What the tests rely on (the interface adds defaults when it loads a profile, so the whole text differs). */
const essentials = (profile: Profile) => JSON.stringify({
  widgets: ((profile.layouts.standard as { widgets: { id: string }[] }[] | undefined) ?? []).flatMap((p) => p.widgets.map((w) => w.id)),
  layouts: (profile.deviceLayouts ?? []).map((l) => [l.id, l.hidden]),
  setup: (profile.settings.onboarding as { setup?: string } | undefined)?.setup,
});
/** The UI saves 450 ms after loading; a profile saved inside that window would be overwritten, so it settles first. */
async function saveProfile(profile: Profile) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await panel.reload();
    await panel.waitForTimeout(1500);
    await native("profile.save", profile);
    await panel.reload();
    await panel.waitForTimeout(1500);
    if (essentials((await native<{ profile: Profile }>("init")).profile) === essentials(profile)) return;
  }
  throw new Error("The test profile could not be saved in the isolated data folder");
}

test.beforeAll(async () => {
  if (!optIn) return;
  host = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
  await expect.poll(() => host!.contexts().flatMap((c) => c.pages()).some((p) => p.url().startsWith("https://emberdeck.local/")), { timeout: 30_000 }).toBe(true);
  panel = host.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/"))!;
  await panel.setViewportSize({ width: 1280, height: 720 });
  const info = await native<{ app?: { isolated?: boolean }; version?: string; profile: Profile | null }>("init");
  if (!info.app?.isolated) throw new Error("Refusing to run the phone and tablet tests against the real profile: start the host with --data-dir (scripts/Test-UI.ps1 -Remote).");
  await expect.poll(async () => Boolean((await native<{ profile: unknown }>("init")).profile), { timeout: 20_000 }).toBe(true);
  const first = (await native<{ profile: Profile }>("init")).profile;
  await saveProfile({
    ...first,
    settings: { ...first.settings, language: "de", uiScale: 1, onboarding: { setup: "done", seenVersion: info.version ?? "" } },
    layouts: { ...first.layouts, standard: [startPage] },
    deviceLayouts: [phoneLayout],
  });
  // The loopback listener (the USB mode's, without adb) runs; the LAN listener never binds in this copy.
  await expect.poll(async () => (await status()).usb?.listening ?? false, { timeout: 20_000 }).toBe(true);
  const ready = await status();
  expect(ready.listening).toBe(false);
  expect(ready.usage).toBe("both");
});
test.afterAll(async () => {
  if (!optIn || !host) return;
  await native("sleep.cancel").catch(() => undefined);
  await native("remote.device.removeAll").catch(() => undefined);
  await host.close();
});

test.describe("panel", () => {
  test.skip(!optIn, optInNote);
  test("settings show the usage and the phone and tablet area", async () => {
    // Anzeige & Geräte: "EmberDeck zeigen auf" with the usage of this copy.
    await panel.evaluate(() => window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "display" })));
    await expect(panel.getByText("EmberDeck zeigen auf").first()).toBeVisible({ timeout: 10_000 });
    await expect(panel.getByRole("radio", { name: /^Beides/ })).toHaveAttribute("aria-checked", "true");
    // Handy & Tablet: pairing and the paired devices.
    await panel.evaluate(() => window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "remote" })));
    await expect(panel.getByText("Gekoppelte Geräte").first()).toBeVisible({ timeout: 10_000 });
    await expect(panel.getByRole("button", { name: "Gerät koppeln" }).first()).toBeVisible();
    await panel.keyboard.press("Escape");
  });
  test("the device centre opens with its live preview", async () => {
    await panel.evaluate(() => window.dispatchEvent(new CustomEvent("emberdeck:open-device-center")));
    const center = panel.locator(".device-center-dialog");
    await expect(center).toBeVisible({ timeout: 10_000 });
    await expect(center.getByText("Geräte & Layouts").first()).toBeVisible();
    await panel.keyboard.press("Escape");
    await expect(center).toHaveCount(0);
  });
});

/** `autoName`: the name the page gives itself when it pairs without asking (remote/device.ts defaultDeviceName). */
type Target = { name: string; profile: (typeof devices)[string]; launch: () => Promise<Browser>; deviceName: string; autoName: string };
const targets: Target[] = [
  // Microsoft Edge (Chromium) as installed with Windows: no browser download.
  { name: "Chromium (Pixel 7)", profile: devices["Pixel 7"], launch: () => chromium.launch({ channel: "msedge" }), deviceName: "Testgerät Pixel", autoName: "Android" },
  { name: "WebKit (iPhone 15)", profile: devices["iPhone 15"], launch: () => webkit.launch(), deviceName: "Testgerät iPhone", autoName: "iPhone" },
];

for (const target of targets) test.describe(target.name, () => {
  test.describe.configure({ mode: "serial" });
  test.skip(!optIn, optInNote);
  let browser: Browser | undefined;
  let context: BrowserContext;
  let phone: Page;
  let deviceId = "";

  test.beforeAll(async () => {
    if (!optIn) return;
    try { browser = await target.launch(); }
    catch (error) {
      if (target.name.startsWith("WebKit")) { test.skip(true, "WebKit for Playwright is not installed here (npx playwright install webkit); skipped."); return; }
      throw error;
    }
    context = await browser.newContext({ ...target.profile, locale: "de-DE" });
    phone = await context.newPage();
  });
  test.afterAll(async () => {
    if (deviceId) await native("remote.device.remove", { id: deviceId }).catch(() => undefined);
    await browser?.close();
  });

  test("pairs by itself on the localhost page with the one-time secret and receives the snapshot", async () => {
    // The address the USB assistant opens on the phone (and the QR code's, here on localhost): the page on localhost
    // takes the secret from the address and pairs at once with its own name, asking nothing (remote/PairScreen.tsx,
    // cable); the PC still confirms, here by itself in this test copy (Nur ansehen, the first phone layout).
    const before = new Set((await status()).devices.map((d) => d.id));
    const offer = (await native<Status>("remote.pair.start")).pairing;
    expect(offer?.url).toMatch(new RegExp(`^http://localhost:${phonePort}/#pair=`));
    await phone.goto(offer!.url);
    await expect(phone.locator('.grid-stack-item[gs-id="e2e-media"]')).toBeVisible({ timeout: 20_000 });
    // Nothing was typed: no name field and no code field was needed on the way.
    await expect(phone.getByLabel("Name dieses Geräts")).toHaveCount(0);
    const added = (await status()).devices.filter((d) => !before.has(d.id));
    expect(added).toHaveLength(1);
    const paired = added[0];
    expect(paired.name).toBe(target.autoName);
    expect(paired.tier).toBe("view");
    expect(paired.layoutId).toBe(phoneLayout.id);
    deviceId = paired.id;
    await expect.poll(async () => (await status()).devices.find((d) => d.id === deviceId)?.connected).toBe(true);
    // The pairing window is used up, the snapshot arrived (the clock shows) and the address holds no secret any more.
    expect((await status()).pairing).toBeNull();
    await expect(phone.locator('.grid-stack-item[gs-id="e2e-clock"]')).toBeVisible();
    expect(new URL(phone.url()).hash).toBe("");
  });

  test("the media widget shows the PC's live media state", async () => {
    const media = phone.locator('.grid-stack-item[gs-id="e2e-media"]');
    await expect(media.locator(".remote-placeholder")).toHaveCount(0);
    // The PC's state and the device's widget are read together until they agree (a track may change in between).
    // Compared, never printed: the title is the person's music. A missing title on either side is a failure.
    const pcMedia = async () => (await native<{ snapshot: { media?: { available?: boolean; title?: string } } }>("init")).snapshot.media;
    await expect.poll(async () => {
      const pc = await pcMedia();
      if (!pc?.available) return await media.locator(".media-rest").getByText("Keine Wiedergabe").isVisible();
      const shown = await media.locator(".media-player .media-title strong").getAttribute("title", { timeout: 1_000 }).catch(() => null);
      return typeof pc.title === "string" && shown !== null && shown === pc.title;
    }, { timeout: 15_000, message: "the device shows the PC's media state" }).toBe(true);
  });

  test("a control command is refused for Nur ansehen and works for Bedienen", async () => {
    await native("sleep.cancel");
    const sleep = phone.locator('.grid-stack-item[gs-id="e2e-sleep"]');
    const start = sleep.getByRole("button", { name: /^(90 min|Sleep-Timer 30 Minuten starten)$/ });
    await expect(start.first()).toBeVisible({ timeout: 10_000 });
    await start.first().click();
    // Refused by the host: the PC's sleep timer stays off.
    await phone.waitForTimeout(1500);
    expect(await sleepActive()).toBe(false);
    // Bedienen: the session closes and the device signs in again with the new right within about a second.
    await native("remote.device.set", { id: deviceId, tier: "control" });
    await expect.poll(async () => { const d = (await status()).devices.find((x) => x.id === deviceId); return d?.connected && d.tier === "control"; }, { timeout: 10_000 }).toBe(true);
    await expect(phone.locator(".remote-hold[data-stale]")).toHaveCount(0, { timeout: 10_000 });
    await expect(start.first()).toBeVisible({ timeout: 10_000 });
    await start.first().click();
    await expect.poll(sleepActive, { timeout: 5_000 }).toBe(true);
    await native("sleep.cancel");
    await expect.poll(sleepActive, { timeout: 5_000 }).toBe(false);
  });

  test("hiding a widget on the PC reaches the device within 2 s", async () => {
    const clock = phone.locator('.grid-stack-item[gs-id="e2e-clock"]');
    await expect(clock).toBeVisible();
    const profile = (await native<{ profile: Profile }>("init")).profile;
    const hidden = { ...profile, deviceLayouts: [{ ...phoneLayout, hidden: ["e2e-clock"] }] };
    const started = Date.now();
    await native("profile.save", hidden);
    await clock.waitFor({ state: "detached", timeout: 5_000 });
    const elapsed = Date.now() - started;
    test.info().annotations.push({ type: "measured", description: `hidden on the device after ${elapsed} ms` });
    expect(elapsed, `hidden after ${elapsed} ms`).toBeLessThanOrEqual(2_000);
    // The panel reads the saved profile again (it would otherwise save its older copy later).
    await panel.reload();
  });

  test("removing the device on the PC ends its session within 1 s", async () => {
    const started = Date.now();
    await native("remote.device.remove", { id: deviceId });
    await phone.getByText("Gerät wurde entfernt – neu koppeln").waitFor({ state: "visible", timeout: 5_000 });
    const elapsed = Date.now() - started;
    test.info().annotations.push({ type: "measured", description: `session ended after ${elapsed} ms` });
    expect(elapsed, `session ended after ${elapsed} ms`).toBeLessThanOrEqual(1_000);
    expect((await status()).devices.some((d) => d.id === deviceId)).toBe(false);
    deviceId = "";
  });

  test("pairs again with the short code and a name of its own on the same page", async () => {
    // The removed device's page offers the form again: no secret is left in it, so it asks for the short code from the
    // PC ("Per USB-Kabel (Android): … auf der localhost-Seite mit dem kurzen Code koppeln") and takes the name typed.
    await expect(phone.getByText("Gerät wurde entfernt – neu koppeln")).toBeVisible();
    const offer = (await native<Status>("remote.pair.start")).pairing;
    expect(offer?.code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    // Safari on an iPhone first suggests the home screen; the browser works as well.
    const guide = phone.getByRole("button", { name: "Im Browser fortfahren" });
    if (await guide.isVisible().catch(() => false)) await guide.click();
    await phone.getByLabel("Name dieses Geräts").fill(target.deviceName);
    await phone.getByLabel("Code vom PC").fill(offer!.code);
    await phone.getByRole("button", { name: "Koppeln" }).click();
    await expect(phone.locator('.grid-stack-item[gs-id="e2e-media"]')).toBeVisible({ timeout: 20_000 });
    const paired = (await status()).devices.find((d) => d.name === target.deviceName);
    expect(paired).toBeTruthy();
    expect(paired!.tier).toBe("view");
    expect(paired!.layoutId).toBe(phoneLayout.id);
    deviceId = paired!.id;
    await expect.poll(async () => (await status()).devices.find((d) => d.id === deviceId)?.connected).toBe(true);
    expect((await status()).pairing).toBeNull();
  });
});

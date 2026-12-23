// First run against a second, isolated host (empty --data-dir, see scripts/Test-UI.ps1): setup, resume after a
// reload, presets with live preview, tour pause, help, re-run, reset with backup, recovery from an unreadable profile.
import { test, expect, chromium, type Browser, type Page } from "@playwright/test";

const port = process.env.EMBERDECK_ONBOARDING_PORT ?? "9224";
let browser: Browser;
let page: Page;

async function native<T = unknown>(method: string, args: unknown = {}): Promise<T> {
  return page.evaluate(({ method, args }) => new Promise((resolve, reject) => {
    const bridge = (window as unknown as { chrome: { webview: { postMessage: (v: unknown) => void; addEventListener: (n: string, h: (e: MessageEvent) => void) => void; removeEventListener: (n: string, h: (e: MessageEvent) => void) => void } } }).chrome.webview;
    const id = crypto.randomUUID();
    const listener = (e: MessageEvent) => { if (e.data.id !== id) return; bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method, args });
  }), { method, args }) as Promise<T>;
}
type Saved = { settings: { onboarding?: { step?: string; setup?: string; interests?: string[]; preset?: string; tour?: { done: string[]; resume?: { chapter: string } } } }; layouts: { standard: { name: string; widgets: { kind: string }[] }[] } };
const saved = async () => (await native<{ profile: Saved }>("init")).profile;
/** The UI saves 450 ms after a change. */
const settle = () => page.waitForTimeout(900);

test.beforeAll(async () => {
  try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); }
  catch { test.skip(true, `Isolated host on port ${port} is not running (scripts/Test-UI.ps1 starts it).`); return; }
  page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/"))!;
  await page.setViewportSize({ width: 1280, height: 720 });
  const info = await native<{ app: { isolated: boolean } }>("init");
  if (!info.app?.isolated) throw new Error("Refusing to run onboarding tests against a real profile.");
});
test.afterAll(async () => { await browser?.close(); });

test("a first launch opens the setup and it resumes after a reload", async () => {
  await expect(page.locator(".setup")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Willkommen bei EmberDeck" })).toBeVisible();
  await page.getByRole("button", { name: /Selbst einrichten/ }).click();
  // The panel's way (the usage step comes first, also with one monitor, where it preselects phones and tablets).
  await page.getByRole("radio", { name: /^Zweiter Bildschirm/ }).click();
  await page.locator(".setup-next").click();
  // "Next" awaits the step's preparation. A count immediately after clicking can
  // still describe the usage step and skip the display choice on multi-monitor PCs.
  const display = page.locator(".display-step");
  const gaming = page.getByRole("button", { name: /^Gaming/ });
  await expect(display.or(gaming).first()).toBeVisible();
  if (await display.isVisible()) await page.locator(".setup-next").click();
  await gaming.click();
  await page.getByRole("button", { name: /Musik & Medien/ }).click();
  await page.locator(".setup-next").click();
  await expect(page.getByRole("radio", { name: /Für dich/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".live-preview .grid-stack-item").first()).toBeVisible();
  await page.locator(".setup-next").click();
  await expect(page.getByRole("heading", { name: "Wie soll es aussehen?" })).toBeVisible();
  await settle();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wie soll es aussehen?" })).toBeVisible({ timeout: 20_000 });
  expect((await saved()).settings.onboarding?.interests).toEqual(["gaming", "media"]);
});

test("finishing applies the personal preset and offers a short tour that can be paused", async () => {
  while (!(await page.getByRole("button", { name: "Dashboard starten" }).count())) await page.locator(".setup-next").click();
  await page.getByRole("button", { name: "Dashboard starten" }).click();
  await expect(page.locator(".setup")).toHaveCount(0, { timeout: 5000 });
  await settle();
  const profile = await saved();
  expect(profile.settings.onboarding?.setup).toBe("done");
  expect(profile.layouts.standard.map((p) => p.name)).toEqual(["Gaming", "Medien"]);
  await page.getByRole("button", { name: "Tour starten" }).click();
  await expect(page.locator(".tour-card")).toBeVisible();
  await expect(page.locator(".tour-ring")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".tour-card")).toHaveCount(0);
  await settle();
  expect((await saved()).settings.onboarding?.tour?.resume?.chapter).toBe("basics");
});

test("help offers to continue, shows only fitting chapters and a re-run can be cancelled", async () => {
  const before = JSON.stringify((await saved()).layouts);
  await page.getByRole("button", { name: "Einstellungen", exact: true }).first().click();
  await openHelp();
  await expect(page.getByRole("button", { name: "Tour fortsetzen" })).toBeVisible();
  await expect(page.locator(".help-chapters")).not.toContainText("Smart Home");
  await expect(page.locator(".help-checks")).toContainText("Home Assistant");
  await page.getByRole("button", { name: "Einrichtung erneut starten" }).click();
  await expect(page.locator(".setup")).toBeVisible();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.locator(".setup")).toHaveCount(0);
  await settle();
  const after = await saved();
  expect(after.settings.onboarding?.setup).toBe("done");
  expect(JSON.stringify(after.layouts)).toBe(before);
});

test("reset everything keeps a backup profile and starts the setup again; skipping keeps the default", async () => {
  const slotsBefore = (await native<{ items: unknown[] }>("profiles.list")).items.length;
  await page.getByRole("button", { name: "Einstellungen", exact: true }).first().click();
  await openHelp();
  await page.getByRole("button", { name: "Alles zurücksetzen und neu einrichten", exact: true }).click();
  // Irreversible, so a confirmation window asks first (ConfirmDialog); nothing is saved or reset before the yes.
  const confirm = page.getByRole("dialog", { name: "Alles zurücksetzen?", exact: true });
  await expect(confirm).toBeVisible();
  expect((await native<{ items: unknown[] }>("profiles.list")).items.length).toBe(slotsBefore);
  // The yes only works after a moment (a double tap cannot confirm); the click waits until it is armed.
  await confirm.getByRole("button", { name: "Alles zurücksetzen und neu einrichten", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.locator(".setup")).toBeVisible({ timeout: 5000 });
  expect((await native<{ items: unknown[] }>("profiles.list")).items.length).toBe(slotsBefore + 1);
  await page.getByRole("button", { name: "Später einrichten" }).click();
  await expect(page.locator(".setup")).toHaveCount(0);
  await settle();
  expect((await saved()).settings.onboarding?.setup).toBe("skipped");
});

async function openHelp() {
  await page.locator(".settings-overview, .settings-layout").waitFor();
  const group = page.locator(".u-groups").getByRole("button", { name: "Hilfe & Sicherheit" });
  if (await group.isVisible()) await group.click();
  await page.locator('[data-tour="settings-tab-help"]').first().click();
}

test("an unreadable profile is not overwritten and can be replaced on purpose", async () => {
  // Valid for the host (version 1 with layouts), unreadable for the UI: without a settings object there is nothing
  // to repair. A single wrong value (e.g. columns: 7) is no longer enough, because loading is tolerant and resets it
  // to its default (repairProfile, see profileSafety.test.ts).
  const broken = { ...(await saved()), settings: null };
  await native("profile.save", broken);
  await page.reload();
  const recovery = page.getByRole("dialog", { name: "Profil konnte nicht gelesen werden", exact: true });
  await expect(recovery).toBeVisible({ timeout: 20_000 });
  // A decision is needed: no close button, and Escape does not dismiss it.
  await expect(recovery.getByRole("button", { name: "Schließen", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(recovery).toBeVisible();
  await page.waitForTimeout(1200);
  expect((await native<{ profile: { settings: unknown } }>("init")).profile.settings).toBeNull();
  await recovery.getByRole("button", { name: "Neu einrichten", exact: true }).click();
  await expect(page.locator(".setup")).toBeVisible();
  await settle();
  expect((await saved()).settings.onboarding?.step).toBe("welcome");
});

import {
  test,
  expect,
  chromium,
  type Browser,
  type Page,
  type CDPSession,
} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import net from "node:net";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

let browser: Browser;
let page: Page;
let cdp: CDPSession;
// The host's own temporary data folder (checked in beforeAll; never the normal profile folder).
let dataDir = "";
// Codex sessions started by the tests; their notifications are removed in afterAll.
const testSessions: string[] = [];
async function native<T = unknown>(
  method: string,
  args: unknown = {},
): Promise<T> {
  return page.evaluate(
    ({ method, args }) =>
      new Promise((resolve, reject) => {
        const bridge = (
          window as unknown as {
            chrome: {
              webview: {
                postMessage: (v: unknown) => void;
                addEventListener: (
                  n: string,
                  h: (e: MessageEvent) => void,
                ) => void;
                removeEventListener: (
                  n: string,
                  h: (e: MessageEvent) => void,
                ) => void;
              };
            };
          }
        ).chrome.webview;
        const id = crypto.randomUUID();
        const timer = setTimeout(
          () => reject(new Error("Native request timed out")),
          100_000,
        );
        const listener = (e: MessageEvent) => {
          if (e.data.id !== id) return;
          clearTimeout(timer);
          bridge.removeEventListener("message", listener);
          if (e.data.error) reject(new Error(e.data.error));
          else resolve(e.data.result);
        };
        bridge.addEventListener("message", listener);
        bridge.postMessage({ id, method, args });
      }),
    { method, args },
  ) as Promise<T>;
}
// The UI saves its state 450 ms after every change and after every load. A native profile.save sent
// inside that window is overwritten, so let the UI settle before and after restoring, then verify.
async function restoreProfile(profile: unknown) {
  const expected = JSON.stringify((profile as { layouts?: unknown }).layouts);
  const settle = async () => {
    await page.reload();
    await page.waitForSelector(".widget");
    await page.waitForTimeout(1500);
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    await settle();
    await native("profile.save", profile);
    await settle();
    const current = (await native<{ profile: { layouts?: unknown } }>("init")).profile;
    if (JSON.stringify(current.layouts) === expected) return;
  }
  throw new Error("The test profile could not be restored");
}
// A fresh data folder starts with the first-run setup; the interface saves that first-run profile (the default
// dashboard) right after loading. The tests use exactly that dashboard, with the setup marked as done, in German and
// at 100 % display size (the viewport sizes below assume no host zoom). Demo data only, the same on every run.
async function seedDashboard(version: string) {
  await expect.poll(async () => Boolean((await native<{ profile: unknown }>("init")).profile), { timeout: 20_000 }).toBe(true);
  const first = (await native<{ profile: { settings: Record<string, unknown> } }>("init")).profile;
  const seeded = { ...first, settings: { ...first.settings, language: "de", uiScale: 1, onboarding: { setup: "done", seenVersion: version } } };
  for (let attempt = 0; attempt < 3; attempt++) {
    await native("profile.save", seeded);
    await page.reload();
    await page.waitForSelector(".widget", { timeout: 20_000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    const { profile } = await native<{ profile: { settings: { language?: string; onboarding?: { setup?: string } } } }>("init");
    if (profile.settings.onboarding?.setup === "done" && profile.settings.language === "de") return;
  }
  throw new Error("The demo dashboard could not be set up in the isolated data folder");
}
async function metrics(width: number, height: number) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.waitForTimeout(300);
}
const attrs = () =>
  page
    .locator(".grid-stack-item")
    .evaluateAll((elements) =>
      elements.map((e) => ({
        id: e.getAttribute("gs-id"),
        x: e.getAttribute("gs-x") ?? "0",
        y: e.getAttribute("gs-y") ?? "0",
        w: e.getAttribute("gs-w"),
        h: e.getAttribute("gs-h"),
      })),
    );
// scripts/Test-UI.ps1 starts the dashboard host on 9223; a host of your own may use another free port.
const port = process.env.EMBERDECK_DASHBOARD_PORT ?? "9223";
test.beforeAll(async () => {
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  await expect.poll(()=>browser.contexts().flatMap(c=>c.pages()).some(p=>p.url().startsWith('https://emberdeck.local/')),{timeout:30_000}).toBe(true);
  page = browser
    .contexts()[0]
    .pages()
    .find((p) => p.url().startsWith("https://emberdeck.local/"))!;
  if (!page) throw new Error(`EmberDeck.exe --inspect-ui=${port} must be running`);
  cdp = await page.context().newCDPSession(page);
  // Never against the normal profile: the host must run with its own data folder (scripts/Test-UI.ps1 starts it
  // with an empty temporary --data-dir). Nothing here reads, changes or restores %LOCALAPPDATA%\EmberDeck.
  const info = await native<{ app?: { isolated?: boolean; dataDir?: string }; version?: string }>("init");
  const normal = path.resolve(process.env.LOCALAPPDATA ?? "", "EmberDeck").toLowerCase();
  if (!info.app?.isolated || !info.app.dataDir || path.resolve(info.app.dataDir).toLowerCase() === normal)
    throw new Error("Refusing to run the dashboard tests against the real profile: start the host with --data-dir (scripts/Test-UI.ps1).");
  dataDir = info.app.dataDir;
  await seedDashboard(info.version ?? "");
  await fs.mkdir(path.resolve("../../artifacts"), { recursive: true });
});
test.afterAll(async () => {
  // Test conversations are archived in Codex (otherwise they show up as unread chats in the Codex app)
  // and forgotten by EmberDeck together with their notifications. The data folder itself is temporary.
  for (const id of testSessions) await native("codex.archive", { sessionId: id }).catch(() => deleteTestNotifications(id).catch(() => undefined));
  if(cdp)await cdp.send("Emulation.clearDeviceMetricsOverride");
  if(browser)await browser.close();
});
test("renders complete pages at 1280×720, 1024×600 and 800×480", async () => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const [width, height] of [
    [1280, 720],
    [1024, 600],
    [800, 480],
  ]) {
    await metrics(width, height);
    await expect
      .poll(() =>
        page.locator(".dashboard").evaluate((root) => {
          const bounds = root.getBoundingClientRect();
          return [...root.querySelectorAll(".grid-stack-item")].every(
            (item) => {
              const r = item.getBoundingClientRect();
              return (
                r.top >= bounds.top - 1 &&
                r.bottom <= bounds.bottom + 1 &&
                r.left >= bounds.left - 1 &&
                r.right <= bounds.right + 1
              );
            },
          );
        }),
      )
      .toBe(true);
    expect(
      await page.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          document.body.scrollHeight <= innerHeight,
      ),
    ).toBe(true);
    await page.screenshot({
      path: path.resolve(`../../artifacts/dashboard-${width}x${height}.png`),
    });
  }
  expect(errors).toEqual([]);
});
// Pick a widget that is above its minimum size so it can shrink (the layout may differ between versions).
// GridStack 14 keeps minW/minH only on the node, not as gs-min-* attributes.
// Returns the grip box plus a drag distance of 1.4 cells so the size always snaps to a smaller cell count.
const shrinkable = async () => {
  const found = await page.locator(".grid-stack-item").evaluateAll((items) => {
    const sizes = items.map((item) => {
      const node = (item as HTMLElement & { gridstackNode?: { w?: number; h?: number; minW?: number; minH?: number } }).gridstackNode;
      const w = node?.w ?? Number(item.getAttribute("gs-w") ?? 1);
      const h = node?.h ?? Number(item.getAttribute("gs-h") ?? 1);
      return { w, h, shrinkW: w > (node?.minW ?? 1), shrinkH: h > (node?.minH ?? 1) };
    });
    // Prefer a widget that can shrink on both axes; otherwise take one that can shrink on one axis.
    let index = sizes.findIndex((s) => s.shrinkW && s.shrinkH);
    if (index < 0) index = sizes.findIndex((s) => s.shrinkW || s.shrinkH);
    if (index < 0) return null;
    const r = items[index].getBoundingClientRect();
    const s = sizes[index];
    return { index, dx: s.shrinkW ? -(r.width / s.w) * 1.4 : 0, dy: s.shrinkH ? -(r.height / s.h) * 1.4 : 0 };
  });
  if (!found) throw new Error("No widget above its minimum size on this page");
  const box = await page.locator(".grid-stack-item").nth(found.index).locator(".ui-resizable-se").boundingBox();
  if (!box) throw new Error("No resize handle");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, dx: found.dx, dy: found.dy };
};
test("normal operation locks widgets; edit, resize, undo, redo and reload preserve layout", async () => {
  await metrics(1280, 720);
  const before = await attrs();
  // Drag on the clock face: it has no tap action, so only a (forbidden) move could change the layout.
  const rect = await page.locator(".grid-stack-item .clock-content").first().boundingBox();
  if (!rect) throw new Error("No header");
  await page.mouse.move(rect.x + 50, rect.y + 20);
  await page.mouse.down();
  await page.mouse.move(rect.x + 140, rect.y + 100, { steps: 10 });
  await page.mouse.up();
  expect(await attrs()).toEqual(before);
  await page.getByRole("button", {name:"Einstellungen",exact:true}).click();
  await page.getByRole("button", {name:"Layout anpassen",exact:true}).click();
  const grip = await shrinkable();
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.dx, grip.y + grip.dy, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => JSON.stringify(await attrs()))
    .not.toBe(JSON.stringify(before));
  const resized = await attrs();
  await page.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect.poll(attrs).toEqual(before);
  await page.getByRole("button", { name: "Wiederholen", exact: true }).click();
  await expect.poll(attrs).toEqual(resized);
  await expect(page.getByText("Gespeichert", { exact: true })).toBeVisible();
  await page.reload();
  await page.waitForSelector(".widget");
  await expect.poll(attrs).toEqual(resized);
});
test("touch dragging uses native touch events and settings remain reachable", async () => {
  await cdp.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 1,
  });
  await page.reload();
  await page.waitForSelector(".widget");
  await metrics(1024, 600);
  await page.getByRole("button", {name:"Einstellungen",exact:true}).click();
  await page.getByRole("button", {name:"Layout anpassen",exact:true}).click();
  const before = await attrs();
  // The whole card is the drag surface.
  const card = page
    .locator(".grid-stack-item")
    .first()
    .locator(".grid-stack-item-content");
  const r = await card.boundingBox();
  if (!r) throw new Error("No card");
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd"
          ? []
          : [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }],
    });
  // Onto the middle of the next card: the two change places and sizes (gridDrop.ts), also on a full page.
  const next = await page.locator(".grid-stack-item").nth(1).locator(".grid-stack-item-content").boundingBox();
  if (!next) throw new Error("No second card");
  const to = { x: next.x + next.width / 2, y: next.y + next.height / 2 };
  await touch("touchStart", r.x + 65, r.y + 20);
  // No long press: a natural swipe must move and resize right away.
  await page.waitForTimeout(20);
  for (let i = 1; i <= 12; i++) {
    await touch("touchMove", r.x + 65 + (to.x - r.x - 65) * i / 12, r.y + 20 + (to.y - r.y - 20) * i / 12);
    await page.waitForTimeout(18);
  }
  await touch("touchEnd", 0, 0);
  const byId = (cards: Awaited<ReturnType<typeof attrs>>) => Object.fromEntries(cards.map(({ id, ...place }) => [id, place]));
  const [{ id: one, ...first }, { id: two, ...second }] = before;
  await expect.poll(async () => byId(await attrs())).toEqual({ ...byId(before), [one!]: second, [two!]: first });
  const beforeResize = await attrs();
  const grip = await shrinkable();
  await touch("touchStart", grip.x, grip.y);
  // No long press: a natural swipe must move and resize right away.
  await page.waitForTimeout(20);
  for (let i = 1; i <= 12; i++) {
    await touch("touchMove", grip.x + grip.dx * i / 12, grip.y + grip.dy * i / 12);
    await page.waitForTimeout(18);
  }
  await touch("touchEnd", 0, 0);
  await expect
    .poll(async () => JSON.stringify(await attrs()))
    .not.toBe(JSON.stringify(beforeResize));
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await expect(page.getByText("Gespeichert", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Fertig", exact: true }).click();
  await page
    .getByRole("button", { name: "Einstellungen", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Einstellungen" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Seiten & Profile", exact: true })
    .click();
  await expect(page.getByText("Dein Profil mitnehmen")).toBeVisible();
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
});
// A page without a free cell: GridStack alone moves nothing there. What lies under the pointer decides (gridDrop.ts).
test("dragging on a full page swaps in the middle, inserts at the edge and goes back with Escape", async () => {
  type Card = { id: string; kind: string; x: number; y: number; w: number; h: number };
  const original = (await native<{ profile: { layouts: { standard: { widgets: Card[] }[] } } }>("init")).profile;
  // The five cards of the first dashboard, where they lay before the tests above moved them.
  const full = structuredClone(original), home: Record<string, number[]> = { clock: [0, 0, 8, 6], media: [8, 0, 8, 6], shortcuts: [16, 0, 8, 6], sensors: [0, 6, 12, 6], controls: [12, 6, 12, 6] };
  for (const card of full.layouts.standard[0].widgets) [card.x, card.y, card.w, card.h] = home[card.kind];
  const kinds = new Map(full.layouts.standard[0].widgets.map(({ id, kind }) => [id, kind]));
  await metrics(1280, 720);
  await restoreProfile(full);
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await page.getByRole("button", { name: "Layout anpassen", exact: true }).click();
  const places = async () => Object.fromEntries((await attrs()).map(({ id, x, y, w, h }) => [kinds.get(id!), [x, y, w, h].map(Number)]));
  const before = await places(), undo = page.getByRole("button", { name: "Rückgängig", exact: true });
  expect(before).toEqual(home);
  const spot = async (kind: string, x = 0.5, y = 0.5) => {
    const box = await page.locator(`.grid-stack-item[data-widget-kind="${kind}"]`).boundingBox();
    if (!box) throw new Error(`No card ${kind}`);
    return { x: box.x + box.width * x, y: box.y + box.height * y };
  };
  const take = async (kind: string, to: { x: number; y: number }) => {
    const from = await spot(kind);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
  };
  // A small card on a large one: seen before it is let go, saved as seen, one step to undo.
  const swapped = { ...before, clock: before.controls, controls: before.clock };
  await take("clock", await spot("controls"));
  // The card in the hand keeps the attributes of its old place until it is let go.
  await expect.poll(async () => (await places()).controls).toEqual(before.clock);
  await expect(page.locator(".grid-drop-badge")).toHaveText("Tauschen");
  await page.mouse.up();
  await expect.poll(places).toEqual(swapped);
  await undo.click();
  await expect.poll(places).toEqual(before);
  await expect(undo).toBeDisabled();
  // At the edge of a card it comes in beside it, and the others move up.
  await take("clock", await spot("shortcuts", 0.97));
  await page.mouse.up();
  await expect.poll(places).toEqual({ ...before, media: [0, 0, 8, 6], shortcuts: [8, 0, 8, 6], clock: [16, 0, 8, 6] });
  await undo.click();
  await expect.poll(places).toEqual(before);
  // Escape puts everything back and leaves the editor open.
  await take("clock", await spot("controls"));
  await expect.poll(places).not.toEqual(before);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect.poll(places).toEqual(before);
  await expect(undo).toBeDisabled();
  // So does a release nobody heard (beside the window): the mouse comes back without a button, and a click drops nothing.
  const media = await spot("media");
  await take("clock", await spot("controls"));
  await expect.poll(places).not.toEqual(before);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...media, button: "none", buttons: 0 });
  await expect.poll(places).toEqual(before);
  await page.mouse.up();
  await page.mouse.click(media.x, media.y);
  await page.waitForTimeout(200);
  expect(await places()).toEqual(before);
  await expect(undo).toBeDisabled();
  // Only the mouse that holds the card counts: a tap on another card changes nothing, nor does one in the empty corner
  // below the page, of which the browser makes a click.
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await take("clock", await spot("controls"));
  await expect.poll(async () => (await places()).controls).toEqual(before.clock);
  const seen = await places();
  for (const { x, y } of [media, { x: 4, y: 716 }]) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(200);
    expect(await places()).toEqual(seen);
  }
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.mouse.up();
  await expect.poll(places).toEqual(swapped);
  await undo.click();
  await expect.poll(places).toEqual(before);
  await page.getByRole("button", { name: "Fertig", exact: true }).click();
  await restoreProfile(original);
});
// Settings come back where they were left (dialogs/settingsPlace.ts): the same section, scrolled as before, on the PC
// layout (wheel) and on a small panel (touch swipe); for this app session only, so a reload starts at the beginning.
test("settings reopen on the last section at its scroll position", async () => {
  const gear = () => page.getByRole("button", { name: "Einstellungen", exact: true });
  const close = () => page.getByRole("button", { name: "Schließen", exact: true }).click();
  const scroller = (selector: string) => page.locator(selector);
  await page.reload();
  await page.waitForSelector(".widget");
  await metrics(1280, 720);
  await gear().click();
  await page.getByRole("button", { name: "Darstellung", exact: true }).click();
  const pane = scroller(".settings-layout:not(.compact) > .settings-pane");
  await pane.hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => pane.evaluate((e) => e.scrollTop)).toBeGreaterThan(200);
  const top = await pane.evaluate((e) => e.scrollTop);
  await close();
  await gear().click();
  await expect(page.locator('nav.u-sections [aria-current="page"]')).toHaveText("Darstellung");
  await expect.poll(() => pane.evaluate((e) => e.scrollTop)).toBe(top);
  await close();
  // Small panel: the whole window scrolls; a finger swipe is remembered the same way.
  await metrics(800, 480);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await gear().click();
  const content = scroller(".dialog-content:has(.settings-layout.compact)");
  await expect(page.locator('.settings-strip [aria-current="page"]')).toHaveText("Darstellung");
  await cdp.send("Input.synthesizeScrollGesture", { x: 400, y: 360, yDistance: -250, gestureSourceType: "touch", speed: 1200 });
  await expect.poll(() => content.evaluate((e) => e.scrollTop)).toBeGreaterThan(100);
  const swiped = await content.evaluate((e) => e.scrollTop);
  await close();
  await gear().click();
  await expect.poll(() => content.evaluate((e) => e.scrollTop)).toBe(swiped);
  await close();
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.reload();
  await page.waitForSelector(".widget");
});
test("adding a page, adding a widget and removing it can be undone", async () => {
  await page.getByRole("button", {name:"Einstellungen",exact:true}).click();
  await page.getByRole("button", {name:"Layout anpassen",exact:true}).click();
  await page
    .getByRole("button", { name: "Neue Seite", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Erstes Widget hinzufügen", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Erstes Widget hinzufügen", exact: true })
    .click();
  // The library (0.34): choose the widget in the list, then add it with the chosen size.
  await page.getByRole("option", { name: /^Wetter/ }).click();
  const addButton = page.locator(".library-add-button");
  await expect(addButton).toContainText("Wetter");
  await addButton.click();
  await expect(page.locator(".widget")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Wetter einstellen", exact: true })
    .click();
  await page.getByRole("button", { name: "Entfernen", exact: true }).click();
  // Removing asks first; the confirmation arms after a moment.
  await page.getByRole("dialog", { name: /entfernen\?$/ }).getByRole("button", { name: "Entfernen", exact: true }).click();
  await expect(page.locator(".widget")).toHaveCount(0);
  // The message about the removal offers the same: here the editor bar undoes it.
  await page.locator("[data-tour=dock]").getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect(page.locator(".widget")).toHaveCount(1);
  await page.getByRole("button", { name: "Fertig", exact: true }).click();
});
test("native Core Audio accepts the existing master volume without changing it", async () => {
  const { snapshot } = await native<{
    snapshot: {
      audio: {
        devices: {
          id: string;
          volume: number;
          mute: boolean;
          active: boolean;
        }[];
      };
    };
  }>("init");
  const device = snapshot.audio.devices.find((d) => d.active)!;
  expect(device).toBeTruthy();
  expect(
    await native("audio.set", {
      deviceId: device.id,
      volume: device.volume,
      mute: device.mute,
    }),
  ).toBe(true);
});
test("weather integration returns real forecast data from Open-Meteo", async () => {
  const weather = await native<{
    data: {
      current: { temperature_2m: number };
      hourly: { time: string[] };
      daily: { time: string[] };
    };
  }>("weather.read", { latitude: 52.52, longitude: 13.405, unit: "celsius" });
  expect(Number.isFinite(weather.data.current.temperature_2m)).toBe(true);
  expect(weather.data.hourly.time.length).toBeGreaterThan(24);
  expect(weather.data.daily.time.length).toBe(5);
});
// Real Codex turns post an "Aufgabe beendet" notification; the tests delete theirs again so the user's
// list does not fill up with test entries.
async function deleteTestNotifications(sessionId: string) {
  const { notifications } = await native<{ notifications: { id: string }[] }>("init");
  for (const notification of notifications.filter((n) => n.id.startsWith(`codex:${sessionId}:`)))
    await native("notifications.delete", { id: notification.id });
}
// The two Codex tests start real tasks with the Codex account of this PC. Automatic runs never ask an AI account
// (scripts/Test-UI.ps1 starts its hosts with --no-agents), so they only run on explicit request: a host started
// without --no-agents and EMBERDECK_E2E_CODEX=1 (docs/development.md).
const codexOptIn = process.env.EMBERDECK_E2E_CODEX === "1";
const codexSkip = "Opt-in: real Codex tasks with this PC's account; start the host without --no-agents and set EMBERDECK_E2E_CODEX=1";
test("Codex runs a real text-only turn through the installed app-server", async () => {
  test.skip(!codexOptIn, codexSkip);
  test.setTimeout(180_000);
  const cwd = path.resolve("../..");
  const id = await native<string>("codex.start", {
    cwd,
    prompt:
      "Dies ist ein EmberDeck-Integrationstest. Antworte ausschließlich: EmberDeck Verbindungstest bestanden. Verwende keine Werkzeuge, lies oder ändere keine Dateien.",
  });
  expect(id).toBeTruthy();
  testSessions.push(id);
  await expect
    .poll(
      async () => {
        const result = await native<{
          snapshot: {
            codex: {
              sessions: { id: string; status: string; output?: string }[];
            };
          };
        }>("init");
        return ["completed", "failed", "interrupted"].includes(
          result.snapshot.codex.sessions.find((s) => s.id === id)?.status ?? "",
        );
      },
      { timeout: 120_000, intervals: [1500] },
    )
    .toBe(true);
  const result = await native<{
    snapshot: {
      codex: {
        sessions: {
          id: string;
          status: string;
          output?: string;
          error?: string;
        }[];
      };
    };
  }>("init");
  const session = result.snapshot.codex.sessions.find((s) => s.id === id)!;
  expect(session.status, session.error).toBe("completed");
  expect(session.output).toContain("EmberDeck Verbindungstest bestanden");
});
test("Codex releases idle tools and resumes the same conversation with its history",async()=>{
  test.skip(!codexOptIn, codexSkip);
  test.setTimeout(180_000);
  const marker=`EMBERDECK-${crypto.randomUUID()}`;
  const before=await native<{snapshot:{codex:{connectionId:string}}}>('init');
  const id=await native<string>('codex.start',{cwd:path.resolve('../..'),prompt:`EmberDeck-Integrationstest: Merke das Testwort ${marker}. Antworte ausschließlich: Testwort gespeichert. Verwende keine Werkzeuge, lies oder ändere keine Dateien.`});
  testSessions.push(id);
  let firstTurn='';
  await expect.poll(async()=>{const {snapshot}=await native<{snapshot:{codex:{connectionId:string;status:string;sessions:{id:string;status:string;turnId:string}[]}}}>('init');const session=snapshot.codex.sessions.find(s=>s.id===id);firstTurn=session?.turnId??'';return session?.status==='completed'&&snapshot.codex.status==='Bereit (pausiert)'&&snapshot.codex.connectionId!==before.snapshot.codex.connectionId;},{timeout:90_000,intervals:[1000]}).toBe(true);
  expect(await native('codex.start',{cwd:path.resolve('../..'),sessionId:id,prompt:'Nenne ausschließlich das Testwort aus meiner vorherigen Anfrage. Verwende keine Werkzeuge, lies oder ändere keine Dateien.'})).toBe(id);
  await expect.poll(async()=>{const {snapshot}=await native<{snapshot:{codex:{status:string;sessions:{id:string;status:string;turnId:string;output?:string}[]}}}>('init');const session=snapshot.codex.sessions.find(s=>s.id===id);return session?.turnId!==firstTurn&&session?.status==='completed'&&session.output?.includes(marker)&&snapshot.codex.status==='Bereit (pausiert)';},{timeout:90_000,intervals:[1000]}).toBe(true);
});
test('configured font scaling changes rendered widget text without changing the saved layout',async()=>{
  await metrics(1024,600);await page.reload();await page.waitForSelector('.widget-heading:visible');
  const {profile}=await native<{profile:{settings:{fontScale:number};layouts:unknown}}>('init');
  const baseline=await page.locator('.widget-heading:visible').first().evaluate(element=>parseFloat(getComputedStyle(element).fontSize));
  const target=profile.settings.fontScale<=1.1?1.4:.8;
  try{
    await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
    // Small panels open the settings overview first. The settings window loads when it opens (lazyPart), so wait until
    // it shows the overview or the font sizes before choosing; counting at once found no tile and waited forever.
    const tile=page.locator('.settings-tile',{hasText:'Darstellung'});const fontSizes=page.getByRole('radiogroup',{name:'Schriftgröße'});
    await expect(tile.or(fontSizes).first()).toBeVisible();
    if(await tile.count())await tile.click();
    await fontSizes.getByRole('radio',{name:target>1?'140 %':'80 %'}).click();
    await page.getByRole('button',{name:'Schließen',exact:true}).click();
    await expect.poll(()=>page.locator('.widget-heading:visible').first().evaluate(element=>parseFloat(getComputedStyle(element).fontSize))).toBeCloseTo(baseline/profile.settings.fontScale*target,1);
    await expect.poll(async()=>(await native<{profile:{settings:{fontScale:number}}}>('init')).profile.settings.fontScale).toBe(target);
    expect((await native<{profile:{layouts:unknown}}>('init')).profile.layouts).toEqual(profile.layouts);
  }finally{await restoreProfile(profile);}
});
test("Claude telemetry fixtures render independent limits and context for an observed session", async () => {
  // Explicit test fixture, not evidence of live provider data. No task is sent to Claude.
  const sid = execFileSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", "[Security.Principal.WindowsIdentity]::GetCurrent().User.Value"], {encoding: "utf8"}).trim();
  // The host's channel; a copy with its own data folder adds a suffix (ClaudeAdapter.ObservationPipe), so the fixture
  // reaches only the test host and never an installed EmberDeck.
  const sha = (text: string) => createHash("sha256").update(text).digest("hex").toUpperCase();
  const pipe = "EmberDeck.Claude.Observe." + sha(sid).slice(0, 24) + "." + sha(dataDir.toLowerCase()).slice(0, 8);
  const id = crypto.randomUUID();
  const payload = {
    session_id: id, cwd: path.resolve("../.."), session_name: "Claude-Telemetrie · Testdaten",
    model: {id: "claude-test-fixture"}, context_window: {used_percentage: 12.5, context_window_size: 200000},
    rate_limits: {five_hour: {used_percentage: 29.5, resets_at: Math.floor(Date.now()/1000)+7200}},
  };
  async function send(data: unknown) {
    await new Promise<void>((resolve, reject) => {
      const socket = net.createConnection(`\\\\.\\pipe\\${pipe}`, () => socket.end(JSON.stringify({kind: "StatusLine", payload: data}) + "\n"));
      socket.on("error", reject); socket.on("close", () => resolve());
    });
  }
  await send(payload);
  await metrics(1024, 600);
  await page.getByRole("button", {name: "KI-Center", exact: true}).click();
  const task = (name: string) => page.locator(".ki-task").filter({hasText: name}), limits = page.locator(".ki-limits"), blocks = page.locator(".ki-pop .limit-block");
  await task(payload.session_name).click();
  await expect(limits).toContainText(/5-Stunden-Limit\s*30\s?%/);
  await limits.click();
  // Only the windows the account reports have a place: no empty one for the week.
  await expect(blocks).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", {name: "Details zur Aufgabe", exact: true}).click();
  await expect(page.locator(".ki-facts")).toContainText(/Kontext\s*12,5\s?% von 200\.000 Tokens genutzt/);
  await expect(page.locator(".ki-facts")).toContainText("claude-test-fixture");
  await page.keyboard.press("Escape");
  // An observed session is only watched: nothing here sends it a task or starts one for it, and it says why.
  await expect(page.locator(".ki-sheet textarea")).toHaveCount(0);
  await expect(page.locator(".ki-note")).toContainText("EmberDeck hat es nicht begonnen und zeigt es nur.");
  for (const [width, height] of [[1024, 600], [800, 480]]) {
    await metrics(width, height);
    await expect(limits).toBeInViewport();
    await page.screenshot({path: path.resolve(`../../artifacts/claude-telemetry-fixture-${width}x${height}.png`)});
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth && document.body.scrollHeight <= innerHeight)).toBe(true);
  }
  // A session that has asked nothing yet names no limits: that says nothing about the account, the known ones stay.
  await send({...payload, session_name: "Claude-Telemetrie · ohne Limits", rate_limits: null});
  await expect(page.locator(".ki-head h2")).toContainText("ohne Limits");
  await expect(limits).toContainText(/5-Stunden-Limit\s*30\s?%/);
  // A window that is no longer reported goes instead of keeping its last value.
  await send({...payload, rate_limits: {seven_day: {used_percentage: 8, resets_at: Math.floor(Date.now()/1000)+86400}}});
  await expect(limits).toContainText(/Wochenlimit\s*8\s?%/);
  await expect(limits).not.toContainText(/30\s?%/);
  await limits.click();
  await expect(blocks).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", {name: "Schließen", exact: true}).click();
});

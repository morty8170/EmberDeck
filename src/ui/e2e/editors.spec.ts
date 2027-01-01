import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { closeBrowser } from "./closeBrowser";
import { area, cardOf, edit, hold, layer, letGo, middle, open, standing } from "../showcase/editorRig";
import type { Profile } from "../src/types";

// The editor of an own widget in the built interface (dist) in Edge, the engine of WebView2, with a real finger of the browser,
// the mouse and the keyboard alone. Demo data only (showcase/editorRig.ts).
test.setTimeout(180_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

const look = { lang: "de" } as const, own = '[gs-id="demo-custom"]';
/** The own widget as it is saved now. */
const saved = (page: Page) => page.evaluate(() => (window as unknown as { savedProfile: Profile }).savedProfile.layouts.standard[0].widgets.find((w) => w.id === "demo-custom")!.config);
const labels = async (page: Page) => (await saved(page)).custom!.blocks.map((b) => b.label);
const before = ["Prozessor", "Grafik", "Arbeitsspeicher", "Download", "Mikro stumm"];
const focused = (page: Page) => page.evaluate(() => { const e = document.activeElement as HTMLElement | null; return !e || e === document.body ? "" : e.getAttribute("aria-label") ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.closest("label, [data-tile]")?.textContent ?? e.className; });

for (const [width, height] of [[1540, 720], [800, 480], [600, 1024]] as const) test(`a finger: long press, menu, a slow tap adds, „Fertig“ once, and it is saved, at ${width} x ${height}`, async () => {
  const { page, cdp, errors, close } = await open(browser, width, height, look);
  const at = async (selector: string) => { const [x, y] = await middle(page, selector); return [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }]; };
  const press = async (selector: string, ms: number) => { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: await at(selector) }); await page.waitForTimeout(ms); await letGo(cdp); await page.waitForTimeout(350); };
  // A short tap on the card opens nothing.
  await press(`${own} .cw-ring`, 80);
  await expect(page.locator(".card-menu")).toHaveCount(0);
  await press(`${own} .cw-ring`, 750);
  await expect(page.locator(".card-menu")).toBeVisible();
  await press('.card-menu button:has-text("Widget bearbeiten")', 80);
  await expect(layer(page)).toBeVisible();
  // One card, not two: its place in the dashboard is empty.
  await expect(page.locator(".cw-block[data-block=cpu]")).toHaveCount(1);
  await expect(page.locator(`${own} .widget-lifted`)).toHaveCount(1);
  await press(".we-areas > button:nth-child(3)", 80);
  // Older people and cold fingers press this long.
  for (const ms of [80, 400, 900]) await press('[data-tile="network:ping"]', ms);
  await page.waitForTimeout(700);
  expect(await labels(page)).toEqual([...before, "Ping", "Ping", "Ping"]);
  // A part of the card opens under the finger, takes another look, and the arrow leads back.
  await press('[data-part="gpu"]', 80);
  await expect(page.locator('input[aria-label="Name des Teils"]')).toHaveValue("Grafik");
  await press('.we-looks > button[aria-label="Balken"]', 80);
  await expect.poll(async () => (await saved(page)).custom!.blocks.find((b) => b.id === "gpu")!.type).toBe("bar");
  await press(".we-back", 80);
  await press(".we-done", 80);
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator(`${own} .cw-block`)).toHaveCount(8);
  expect(errors).toEqual([]);
  await close();
});

test("dragging: from the shelf to a place, sorting, the bin, and Escape changes nothing", async () => {
  const { page, cdp, close } = await open(browser, 1540, 720, look);
  await edit(page);
  await expect(layer(page)).toBeVisible();
  await area(page, 2);
  await page.waitForTimeout(400);
  const [x, y] = await middle(page, '[data-part="gpu"]');
  await hold(cdp, await middle(page, '[data-tile="network:ping"]'), [x - 30, y]);
  await letGo(cdp);
  await page.waitForTimeout(800);
  expect(await labels(page)).toEqual(["Prozessor", "Ping", "Grafik", "Arbeitsspeicher", "Download", "Mikro stumm"]);
  // Sorted with the mouse; Escape puts it back.
  const drag = async (end: () => Promise<void>) => { const [a, b] = await middle(page, '[data-part="cpu"]'), [c, d] = await middle(page, '[data-part="mic"]'); await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(c + 20, d, { steps: 12 }); await page.waitForTimeout(250); await end(); await page.waitForTimeout(700); };
  await drag(async () => { await page.keyboard.press("Escape"); await page.mouse.up(); });
  expect((await labels(page))[0]).toBe("Prozessor");
  await drag(() => page.mouse.up());
  expect((await labels(page)).at(-1)).toBe("Prozessor");
  await expect(layer(page)).toBeVisible();
  await hold(cdp, await middle(page, '[data-part="gpu"]'), await middle(page, ".we-list"));
  const [bx, by] = await middle(page, ".we-bin");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: bx, y: by, id: 1 }] });
  await page.waitForTimeout(200);
  await letGo(cdp);
  await page.waitForTimeout(700);
  expect(await labels(page)).not.toContain("Grafik");
  await close();
});

// The list scrolls up and down: a finger that goes that way must not lose what it holds.
for (const [name, width, height] of [["upwards, with the widget above the shelf", 600, 1024], ["upwards on the largest upright window", 720, 1280], ["down first, then across", 1540, 720], ["steeply up", 1540, 720]] as const)
  test(`a finger drags from the shelf ${name}, at ${width} x ${height}`, async () => {
    const { page, cdp, close } = await open(browser, width, height, look);
    await edit(page);
    await expect(layer(page)).toBeVisible();
    await area(page, name === "steeply up" ? 5 : 2);
    await page.waitForTimeout(400);
    const tiles = page.locator("[data-tile]"), id = name === "steeply up" ? "power:sleep" : "network:ping";
    // Below the groups of everything else a button can do: a person scrolls there first.
    await page.locator(`[data-tile="${id}"]`).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const from = await middle(page, `[data-tile="${id}"]`), scrolled = () => page.locator(".we-list").evaluate((el) => el.scrollTop), top = await scrolled();
    expect(await tiles.count()).toBeGreaterThan(2);
    await hold(cdp, from, await middle(page, '[data-part="gpu"]'), name.startsWith("down") ? [[from[0], from[1] + 70]] : name === "steeply up" ? [[from[0] + 10, Math.max(80, from[1] - 160)]] : []);
    await expect(page.locator(".we-ghost")).toHaveCount(1);
    await letGo(cdp);
    await page.waitForTimeout(800);
    expect(await labels(page)).toHaveLength(6);
    expect(await scrolled()).toBe(top);
    await close();
  });

for (const [width, height] of [[800, 480], [1024, 600], [1540, 720], [1920, 480], [600, 1024], [720, 1280]] as const)
  test(`nothing moves with the first change, a ready-made widget to try or a message, at ${width} x ${height}`, async () => {
    const { page, close } = await open(browser, width, height, look);
    await edit(page);
    await expect(layer(page)).toBeVisible();
    await area(page, 0);
    await page.waitForTimeout(500);
    const before = await standing(page);
    await page.locator(".we-template").nth(2).click();
    await page.waitForTimeout(200);
    await expect(page.locator(".we-trial")).toBeVisible();
    expect(await standing(page), "a ready-made widget to try").toEqual(before);
    await page.locator(".we-trial .we-yes").click();
    await page.waitForTimeout(700);
    await expect(page.locator(".we-notice")).toBeVisible();
    expect(await standing(page), "its message, and what is saved").toEqual(before);
    // The message covers neither the tiles nor the name.
    const covers = await page.evaluate(() => { const at = (s: string) => document.querySelector(s)!.getBoundingClientRect(), a = at(".we-notice"); return [".we-list", ".we-title", ".we-done"].filter((s) => { const b = at(s); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }); });
    expect(covers).toEqual([]);
    await close();
  });

test("a key for another view closes the editor, and the dashboard is an ordinary one again", async () => {
  const { page, errors, close } = await open(browser, 1540, 720, look);
  // The host's event: a key, or a button that changes the view.
  const ask = (action: string) => page.evaluate((name) => { (window as unknown as { __showcaseHotkey: (action: string) => void }).__showcaseHotkey(name); }, action);
  await edit(page);
  await expect(layer(page)).toBeVisible();
  await ask("viewGaming");
  await expect(layer(page)).toHaveCount(0);
  await ask("viewStandard");
  await page.waitForTimeout(500);
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator(".workspace")).not.toHaveAttribute("inert");
  await expect(page.locator(`${own} .cw-block`)).toHaveCount(5);
  expect(errors).toEqual([]);
  await close();
});

test("a strip over the whole width stands above the shelf at its own size, and works there", async () => {
  const { page, close } = await open(browser, 1540, 720, look, cardOf(look, false, 24, 4));
  await edit(page);
  await expect(layer(page)).toHaveAttribute("data-upright");
  await page.waitForTimeout(400);
  expect((await page.locator(".we-card").boundingBox())!.width).toBeGreaterThan(1440);
  await area(page, 2);
  await page.locator('[data-tile="network:ping"]').click();
  await page.waitForTimeout(700);
  expect(await labels(page)).toHaveLength(6);
  await close();
});

test("the keyboard alone: menu key, search, Enter, sorting, and the focus never gets lost", async () => {
  const { page, close } = await open(browser, 1540, 720, look);
  await page.locator(`${own} button.cw-block`).focus();
  await page.keyboard.press("Shift+F10");
  await expect(page.locator(".card-menu")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(layer(page)).toBeVisible();
  await page.waitForTimeout(300);
  expect(await focused(page)).toContain("Was willst du sehen?");
  await page.keyboard.type("ping");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);
  expect(await labels(page)).toEqual([...before, "Ping"]);
  await page.keyboard.press("Escape");
  // Search, areas, tiles, undo, … : few stops to the widget's first part.
  let stops = 0;
  while (!(await focused(page)).startsWith("Prozessor, Teil 1") && stops < 12) { await page.keyboard.press("Tab"); stops++; }
  expect(stops).toBeLessThanOrEqual(8);
  await page.keyboard.press("Shift+ArrowRight");
  await page.waitForTimeout(600);
  expect((await labels(page)).slice(0, 2)).toEqual(["Grafik", "Prozessor"]);
  expect(await focused(page)).toContain("Prozessor, Teil 2");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
  expect(await focused(page)).toBe("Name des Teils");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  expect(await focused(page)).toContain("Prozessor, Teil 2");
  await page.keyboard.press("Delete");
  await page.waitForTimeout(150);
  expect(await focused(page)).toContain("Teil 2 von 5");
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(600);
  expect(await labels(page)).toContain("Prozessor");
  await page.keyboard.press("Escape");
  await expect(layer(page)).toHaveCount(0);
  await page.waitForTimeout(200);
  expect(await page.evaluate((own) => !!document.activeElement?.closest(own), own), "back on the card").toBe(true);
  await close();
});

test("with movement the card flies out and back, and one press on „Fertig“ is enough at any moment", async () => {
  const { page, errors, close } = await open(browser, 1540, 720, { ...look, moves: true });
  for (const wait of [0, 60, 400]) {
    await edit(page);
    await expect(layer(page)).toBeVisible();
    await page.waitForTimeout(wait);
    await page.locator(".we-done").click();
    await expect(layer(page)).toHaveCount(0, { timeout: 1500 });
    await expect(page.locator(`${own} .cw-block`)).toHaveCount(5);
  }
  expect(errors).toEqual([]);
  await close();
});

test("while the layout is arranged: the pencil, and its undo leaves what was arranged alone", async () => {
  const { page, close } = await open(browser, 1540, 720, look);
  await page.locator('button[aria-label="Einstellungen"]').click();
  await page.locator('.settings-actions button:has-text("Layout anpassen")').click();
  // The shortcuts card has one, too, and no other card.
  await expect(page.locator(".card-pencil")).toHaveCount(2);
  await page.locator('[gs-id="demo-custom"] .card-pencil').click();
  await expect(layer(page)).toBeVisible();
  await area(page, 2);
  await page.locator('[data-tile="network:ping"]').click();
  await page.locator('.we-head button[aria-label="Rückgängig"]').click();
  await page.waitForTimeout(600);
  expect(await labels(page)).toEqual(before);
  await expect(page.locator('.we-head button[aria-label="Rückgängig"]')).toBeDisabled();
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator('[gs-id="demo-custom"] .card-pencil')).toHaveCount(1);
  await close();
});

test("in „Handy & Tablet“ the card is the phone's own picture, and a change goes to that device only", async () => {
  const { page, errors, close } = await open(browser, 1540, 720, look);
  await page.evaluate(() => (window as unknown as { __showcaseSetRemote(patch: unknown): void }).__showcaseSetRemote({ usage: "devices" }));
  await expect(page.locator('.phone-studio [data-card]').first()).toBeVisible({ timeout: 30_000 });
  // The demo device's first page with the own widget on it.
  const card = page.locator('.phone-studio [data-card][aria-label*="Mein PC"]').first();
  for (let i = 0; i < 6 && !(await card.count()); i++) { await page.locator(".phone-studio [data-drop-page]").nth(i).click(); await page.waitForTimeout(700); }
  await card.dblclick();
  await page.locator('.card-settings button:has-text("Widget bearbeiten")').click();
  await expect(layer(page)).toBeVisible();
  // Its parts are found in the picture the phone's page drew.
  await expect(page.locator(".we-card .still[data-ready]")).toHaveCount(1, { timeout: 20_000 });
  await expect.poll(() => layer(page).locator("[data-part]").count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(5);
  await page.waitForTimeout(600);
  if (process.env.EMBERDECK_EDITORS_STUDIO) await page.screenshot({ path: process.env.EMBERDECK_EDITORS_STUDIO });
  await area(page, 2);
  // Added, the phone draws its card anew: meanwhile nothing moves and nothing is said about the part.
  await page.evaluate(() => {
    const seen = { tops: new Set<number>(), said: new Set<string>(), on: true };
    Object.assign(window, { seen });
    const look = () => { seen.tops.add(Math.round(document.querySelector(".we-title")!.getBoundingClientRect().top)); const row = document.querySelector(".we-hidden")?.textContent; if (row) seen.said.add(row); if (seen.on) requestAnimationFrame(look); };
    look();
  });
  await page.locator('[data-tile="network:ping"]').click();
  await expect(layer(page).locator("[data-part]")).toHaveCount(6, { timeout: 8000 });
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => { const { seen } = window as unknown as { seen: { tops: Set<number>; said: Set<string>; on: boolean } }; seen.on = false; return { tops: seen.tops.size, said: [...seen.said] }; });
  // Only what the phone's new picture really has no place for is named, and then it stays.
  const away = await page.locator(".we-hidden").textContent({ timeout: 100 }).catch(() => null);
  expect(seen.said).toEqual(away ? [away] : []);
  expect(seen.tops).toBeLessThanOrEqual(away ? 2 : 1);
  await expect.poll(() => page.evaluate(() => { const all = (window as unknown as { savedProfile: Profile }).savedProfile.deviceLayouts ?? []; return all.flatMap((l) => l.pages ?? []).flatMap((p) => p.widgets).filter((w) => w.kind === "custom").map((w) => w.config.custom!.blocks.at(-1)!.label); }), { timeout: 5000 }).toContain("Ping");
  expect(await labels(page), "the PC's own card stays").toEqual(before);
  await expect(layer(page)).toBeVisible();
  await page.locator('.we-head button[aria-label="Rückgängig"]').click();
  await expect(page.locator('.we-head button[aria-label="Rückgängig"]')).toBeDisabled();
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator(".phone-studio")).toBeVisible();
  expect(errors).toEqual([]);
  await close();
});

test("a new own widget from the library is empty and says how it goes; a ready-made one is two taps away", async () => {
  const { page, close } = await open(browser, 1540, 720, look);
  await page.evaluate(() => { window.dispatchEvent(new CustomEvent("emberdeck:edit-widget", { detail: { id: "nobody" } })); });
  await expect(layer(page)).toHaveCount(0);
  await page.locator('button[aria-label="Einstellungen"]').click();
  await page.locator('.settings-actions button:has-text("Layout anpassen")').click();
  await page.locator('.edit-bar button:has-text("Widget")').first().click();
  await page.locator(".library-search input").fill("Eigenes Widget");
  await page.locator("[data-entry]").first().click();
  await page.locator('.library-dialog .primary-button').last().click();
  await expect(layer(page)).toBeVisible();
  await expect(page.locator(".we-empty li")).toHaveCount(3);
  await expect(page.locator(".we-empty li").first()).toBeVisible();
  await expect(page.locator(".we-template")).toHaveCount(0);
  // A wrong part, removed again: the card is empty again, and its large button leads back here.
  await page.locator('[data-tile="cpu"]').click();
  await page.locator(".we-part").first().focus();
  await page.keyboard.press("Delete");
  await expect(page.locator(".we-empty li").first()).toBeVisible();
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator(".toast-stack")).not.toContainText("Dein Widget ist wie vorher");
  const bare = page.locator(".workspace .empty-begin > button"), box = (await bare.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(layer(page)).toBeVisible();
  await page.locator(".we-lead .we-link", { hasText: "Fertige ansehen" }).click();
  await page.locator('.we-template[aria-label*="Internet"]').click();
  await expect(page.locator('.we-card [data-block]')).toHaveCount(3);
  await expect(page.locator('.we-title input')).toHaveValue("Internet");
  await close();
});

/* ---------- what the second review found ---------- */
/** Every command the interface sends from now on. */
const listen = (page: Page) => page.evaluate(() => {
  const sent: string[] = [], view = (window as unknown as { chrome: { webview: { postMessage(request: { method: string }): void } } }).chrome.webview, post = view.postMessage;
  Object.assign(window, { sent });
  view.postMessage = (request) => { sent.push(request.method); post(request); };
});
const sent = (page: Page) => page.evaluate(() => (window as unknown as { sent: string[] }).sent.filter((method) => /^(audio|media|power|shortcut|ha|display)\.(?!controls$|list$|status$|spectrum$)/.test(method)));
const touch = async (cdp: Awaited<ReturnType<typeof open>>["cdp"], [x, y]: [number, number], ms = 60) => { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] }); await new Promise((done) => setTimeout(done, ms)); await letGo(cdp); };
const always = { op: "<" as const, value: "1000", hide: true };

test("the tap beside the menu of a long press only closes it, with finger and mouse", async () => {
  const { page, cdp, errors, close } = await open(browser, 1540, 720, look);
  await listen(page);
  const mute = await middle(page, `${own} button.cw-block`), other = await middle(page, '[gs-id="demo-controls"] button');
  for (const beside of [mute, other]) {
    await touch(cdp, await middle(page, `${own} .cw-ring`), 750);
    await expect(page.locator(".card-menu")).toBeVisible();
    await touch(cdp, beside);
    await expect(page.locator(".card-menu")).toHaveCount(0);
    await expect(page.locator(".menu-shield")).toHaveCount(0);
    await page.locator(`${own} .cw-ring`).first().click({ button: "right" });
    await expect(page.locator(".card-menu")).toBeVisible();
    await page.mouse.click(...beside);
    await expect(page.locator(".card-menu")).toHaveCount(0);
  }
  await page.waitForTimeout(300);
  expect(await sent(page)).toEqual([]);
  // Once it is closed the same place works as ever.
  await touch(cdp, mute);
  await expect.poll(() => sent(page)).not.toEqual([]);
  expect(errors).toEqual([]);
  await close();
});

for (const moves of [true, false]) test(`a double tap on „Fertig“ opens nothing below it, ${moves ? "with" : "without"} movement`, async () => {
  const { page, cdp, close } = await open(browser, 1540, 720, { ...look, moves });
  await listen(page);
  for (const wait of [90, 160, 280, 380]) {
    await edit(page);
    await expect(layer(page)).toBeVisible();
    await page.waitForTimeout(400);
    const done = await middle(page, ".we-done");
    await touch(cdp, done, 40);
    await page.waitForTimeout(wait);
    await touch(cdp, done, 40);
    await page.waitForTimeout(500);
    await expect(layer(page)).toHaveCount(0);
    expect([await page.locator('[role="dialog"]').count(), await sent(page)], `${wait} ms`).toEqual([0, []]);
  }
  await close();
});

test("a double tap on „Widget bearbeiten“ presses nothing in the editor that opens below the finger", async () => {
  // The card stands at the upper left, where the shelf will be.
  const { page, cdp, errors, close } = await open(browser, 1540, 720, look, cardOf(look, false, 14, 6));
  await listen(page);
  await edit(page);
  await expect(layer(page)).toBeVisible();
  const [x, y] = await middle(page, '[data-tile="gpu"]'), menu = page.locator(".card-menu");
  await page.keyboard.press("Escape");
  await expect(layer(page)).toHaveCount(0);
  for (const wait of [90, 180, 300]) {
    // The menu's first entry stands 76 px below the finger that asked for it.
    await touch(cdp, [x, y - 76], 750);
    await expect(menu).toBeVisible();
    await page.waitForTimeout(250);
    const entry = await middle(page, ".card-menu > button"), tap = () => touch(cdp, entry, 40);
    await tap();
    await page.waitForTimeout(wait);
    await tap();
    await expect(layer(page)).toBeVisible();
    await page.waitForTimeout(700);
    expect(await page.evaluate(([left, top]) => document.elementFromPoint(left, top)?.closest<HTMLElement>("[data-tile]")?.dataset.tile, entry), "a tile lies there").toBeTruthy();
    expect([await labels(page), await sent(page)], `${wait} ms`).toEqual([before, []]);
    // From now on the same place is a tile like every other.
    await tap();
    await expect.poll(async () => (await labels(page)).length).toBe(6);
    await page.locator('.we-head button[aria-label="Rückgängig"]').click();
    await expect.poll(() => labels(page)).toEqual(before);
    await page.locator(".we-done").click();
    await expect(layer(page)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
  await close();
});

for (const [width, lang, text, whole] of [[800, "de", 1, true], [800, "en", 1, true], [800, "de", 1.4, false], [800, "en", 1.4, false], [1920, "de", 1.4, true]] as const)
  test(`the search in the head of a low window ${whole ? "asks its whole question" : "says one word"}, at ${width} x 480 in ${lang} with ${text * 100} % text`, async () => {
    const { page, close } = await open(browser, width, 480, { lang, text });
    await edit(page);
    await expect(layer(page)).toBeVisible();
    const field = page.locator(".we-head .we-search input"), hint = () => field.evaluate((e: HTMLInputElement) => { const s = getComputedStyle(e), pen = document.createElement("canvas").getContext("2d")!; pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; return { says: e.placeholder, spare: Math.round(e.offsetWidth - [s.paddingLeft, s.paddingRight, s.borderLeftWidth, s.borderRightWidth].reduce((sum, side) => sum + parseFloat(side), 0) - pen.measureText(e.placeholder).width) }; });
    await expect(field).toHaveAttribute("placeholder", { de: whole ? "Was willst du sehen?" : "Suchen", en: whole ? "What do you want to see?" : "Search" }[lang]);
    expect((await hint()).spare).toBeGreaterThanOrEqual(0);
    await close();
  });

for (const [width, height, cols, rows, more] of [[1540, 720, 6, 4, 0], [1540, 720, 8, 5, 0], [1540, 720, 14, 4, 3], [1024, 600, 14, 4, 0], [1280, 720, 14, 4, 1]] as const)
  test(`a part a rule hides opens from below the card, at ${width} x ${height} with ${cols} x ${rows} cells and ${more} more`, async () => {
    const profile = cardOf(look, false, cols, rows), blocks = profile.layouts.standard[0].widgets[0].config.custom!.blocks, value = { type: "value" as const, label: "Leise", source: { kind: "sensor" as const, id: "windows/cpu/load" }, unit: "%" };
    blocks.push({ id: "away", ...value, rules: [always] }, ...Array.from({ length: more }, (_, i) => ({ id: `more${i}`, ...value, label: `Wert ${i + 1}` })));
    const { page, errors, close } = await open(browser, width, height, look, profile);
    await edit(page);
    await expect(layer(page)).toBeVisible();
    await page.locator(".we-chip", { hasText: "Leise" }).click();
    await expect(page.locator('input[aria-label="Name des Teils"]')).toHaveValue("Leise");
    await expect(page.locator(".we-card [data-block]")).toHaveCount(5 + more);
    expect(errors).toEqual([]);
    await close();
  });

test("in a narrow window a failed save stands there in words, and nothing else moves", async () => {
  const { page, close } = await open(browser, 800, 480, look);
  await edit(page);
  await expect(layer(page)).toBeVisible();
  await area(page, 2);
  await page.locator('[data-tile="network:ping"]').click();
  const words = page.locator(".we-saved-words"), undo = page.locator('.we-head button[aria-label="Rückgängig"]');
  await expect.poll(async () => (await words.boundingBox())!.width).toBeLessThan(2);
  const before = await undo.boundingBox();
  // The host refuses from now on (editorRig.ts).
  await page.evaluate(() => { Object.assign(window, { refuseSaves: true }); });
  await page.locator('[data-tile="network:up"]').click();
  await expect(page.locator(".we-saved[data-failed]")).toHaveCount(1, { timeout: 8000 });
  expect((await words.boundingBox())!.width).toBeGreaterThan(60);
  expect(await words.innerText()).toContain("Nicht gespeichert");
  expect(await undo.boundingBox()).toEqual(before);
  await close();
});

test("on a phone's card a look without room is said, and only sizes that change something are offered", async () => {
  const { page, close } = await open(browser, 1540, 720, look);
  await page.evaluate(() => (window as unknown as { __showcaseSetRemote(patch: unknown): void }).__showcaseSetRemote({ usage: "devices" }));
  await expect(page.locator(".phone-studio [data-card]").first()).toBeVisible({ timeout: 30_000 });
  const card = page.locator('.phone-studio [data-card][aria-label*="Mein PC"]').first();
  for (let i = 0; i < 6 && !(await card.count()); i++) { await page.locator(".phone-studio [data-drop-page]").nth(i).click(); await page.waitForTimeout(700); }
  await card.dblclick();
  await page.locator('.card-settings button:has-text("Widget bearbeiten")').click();
  await expect(page.locator(".we-card .still[data-ready]")).toHaveCount(1, { timeout: 20_000 });
  await expect.poll(() => layer(page).locator("[data-part]").count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(5);
  await page.locator('[data-part="cpu"]').evaluate((el) => { (el as HTMLElement).click(); });
  /** What the phone draws of the part now. */
  const drawn = () => page.evaluate(() => { for (const paper of document.querySelectorAll(".we-card .still-paper")) { const part = paper.shadowRoot?.querySelector<HTMLElement>('[data-block="cpu"]'); if (part) return { sign: !!part.querySelector(".cwd-dial, .cwd-bar, .cwd-plot"), size: [part.offsetWidth, part.offsetHeight, getComputedStyle(part.querySelector(".cwd-value")!).fontSize].join(" ") }; } return null; });
  const said = () => page.locator(".we-body .we-hint", { hasText: "auf dieser Karte kein Platz" }).count();
  for (const name of ["Balken", "Verlauf", "Ring"]) {
    await page.locator(`.we-looks > button[aria-label="${name}"]`).click();
    await page.waitForTimeout(1500);
    expect(await said(), name).toBe((await drawn())!.sign ? 0 : 1);
  }
  const sizes = page.locator('.we-choices[aria-label="Größe"] > button'), seen = new Set<string>(), offered = await sizes.count();
  for (let i = 0; i < offered; i++) { await sizes.nth(i).click(); await page.waitForTimeout(1500); seen.add((await drawn())!.size); }
  expect(seen.size).toBe(offered);
  await close();
});

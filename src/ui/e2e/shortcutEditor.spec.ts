import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { closeBrowser } from "./closeBrowser";
import { edit, hold, layer, letGo, middle, open, profileOf } from "../showcase/editorRig";
import type { Profile, Shortcut } from "../src/types";

// The editor of a shortcuts card in the built interface (dist) in Edge, the engine of WebView2, with a real finger of the browser, the
// mouse and the keyboard alone. Demo data only (showcase/editorRig.ts); shim.ts answers every command, so no button does anything.
test.setTimeout(180_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

const look = { lang: "de" } as const, card = "demo-shortcuts", own = `[gs-id="${card}"]`;
const profile = (page: Page) => page.evaluate(() => (window as unknown as { savedProfile: Profile }).savedProfile);
/** The buttons of the card as they are saved now. */
const buttons = async (page: Page): Promise<Shortcut[]> => { const p = await profile(page), ids = p.layouts.standard[0]!.widgets.find((w) => w.id === "demo-shortcuts")!.config.shortcutIds; return ids ? ids.map((id) => p.shortcuts.find((one) => one.id === id)!) : p.shortcuts.filter((one) => !one.own); };
const labels = async (page: Page) => (await buttons(page)).map(({ label }) => label), saves = (page: Page, wanted: string[]) => expect.poll(() => labels(page), { timeout: 5000 }).toEqual(wanted);
const before = ["Browser", "Musik", "Chat", "Mikro stumm", "Spieleabend", "Nicht stören", "Fotos", "Nachrichten", "PC sperren"];
const focused = (page: Page) => page.evaluate(() => { const e = document.activeElement as HTMLElement | null; return !e || e === document.body ? "" : e.getAttribute("aria-label") ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.textContent ?? e.className; });
const areaOf = (page: Page, name: string) => page.locator(`.we-areas > button[aria-label="${name}"]`), tile = (page: Page, id: string) => page.locator(`[data-tile="${id}"]`).first(), stepNames = (page: Page) => page.locator(".we-chain > li strong").allTextContents();
const begin = async (page: Page) => { await edit(page, card); await expect(layer(page)).toBeVisible(); await page.waitForTimeout(900); };

for (const [width, height] of [[1540, 720], [800, 480], [600, 1024]] as const) test(`a finger: long press, menu, one tap makes a button that works, „Fertig“ once, at ${width} x ${height}`, async () => {
  const { page, cdp, errors, close } = await open(browser, width, height, look);
  const press = async (selector: string, ms = 80) => { const [x, y] = await middle(page, selector); await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] }); await page.waitForTimeout(ms); await letGo(cdp); await page.waitForTimeout(350); };
  await press(`${own} .shortcut-button`, 750);
  await press('.card-menu button:has-text("Shortcuts bearbeiten")');
  await expect(layer(page)).toBeVisible();
  // One card, not two: its place in the dashboard is empty.
  await expect(page.locator(`${own} .widget-lifted`)).toHaveCount(1);
  await expect(page.locator(".we-board h3").first()).toHaveText("Gerade offen");
  await press('.we-areas > button[aria-label="Öffnen"]');
  await tile(page, "tool:taskmgr").scrollIntoViewIfNeeded();
  // Older people and cold fingers press this long.
  await press('[data-tile="tool:taskmgr"]', 700);
  await expect.poll(async () => (await buttons(page)).at(-1)).toMatchObject({ type: "tool", target: "taskmgr" });
  expect((await labels(page)).slice(0, 9)).toEqual(before);
  await press('[data-part="s-mic"]');
  await expect(page.locator('.we-name input[aria-label="Name des Knopfs"]')).toHaveValue("Mikro stumm");
  await press(".we-back");
  await press(".we-done");
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator(own)).toBeVisible();
  expect(errors).toEqual([]);
  await close();
});

test("dragging: from the shelf to a place, sorting, the bin, and Escape changes nothing", async () => {
  const { page, cdp, errors, close } = await open(browser, 1540, 720, look);
  await begin(page);
  await areaOf(page, "Tasten").click();
  await page.waitForTimeout(300);
  const [x, y] = await middle(page, '[data-part="s-player"]');
  await hold(cdp, await middle(page, '[data-tile="keys:CTRL+C"]'), [x - 30, y]);
  await letGo(cdp);
  await saves(page, ["Browser", "Kopieren", ...before.slice(1)]);
  const drag = async (end: () => Promise<void>) => { const [a, b] = await middle(page, '[data-part="s-browser"]'), [c, d] = await middle(page, '[data-part="s-chat"]'); await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(c + 20, d, { steps: 12 }); await page.waitForTimeout(250); await end(); await page.waitForTimeout(700); };
  await drag(async () => { await page.keyboard.press("Escape"); await page.mouse.up(); });
  expect((await labels(page))[0]).toBe("Browser");
  await drag(() => page.mouse.up());
  expect((await labels(page)).slice(0, 4)).toEqual(["Kopieren", "Musik", "Chat", "Browser"]);
  await hold(cdp, await middle(page, '[data-part="s-news"]'), await middle(page, ".we-list"));
  const [bx, by] = await middle(page, ".we-bin");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: bx, y: by, id: 1 }] });
  await page.waitForTimeout(200);
  await letGo(cdp);
  await expect.poll(() => labels(page)).not.toContain("Nachrichten");
  await page.locator(".we-notice button").click();
  await expect.poll(() => labels(page)).toContain("Nachrichten");
  expect(errors).toEqual([]);
  await close();
});

test("several steps are one tap each, sorted with the keyboard, and tried out step by step", async () => {
  const { page, errors, close } = await open(browser, 1540, 720, look);
  await begin(page);
  await areaOf(page, "Mehreres").click();
  await tile(page, "several").click();
  // The shelf stays and says what there is so far.
  await areaOf(page, "PC").click();
  await tile(page, "dnd:deck").click();
  await expect(page.locator(".we-strip li")).toHaveCount(1);
  await tile(page, "volume:output").click();
  await page.locator(".we-strip button", { hasText: "Pause" }).click();
  await tile(page, "power:lock").click();
  await expect(page.locator(".we-strip li")).toHaveCount(4);
  await page.locator(".we-strip .we-yes").click();
  expect(await stepNames(page)).toEqual(["Nicht stören", "Lautstärke", "Pause", "PC sperren"]);
  await page.locator('button[aria-label="Schritt 2 verschieben: Lautstärke"]').focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => stepNames(page)).toEqual(["Lautstärke", "Nicht stören", "Pause", "PC sperren"]);
  await expect.poll(async () => (await buttons(page)).at(-1)!.steps?.map((step) => step.type)).toEqual(["volume", "dnd", "wait", "power"]);
  // More than one step: whether it asks stands in sight, and is off.
  const asks = page.locator('input[role="switch"][aria-label="Jedes Mal fragen"]');
  await expect(asks).not.toBeChecked();
  expect(await asks.evaluate((e) => !!e.closest(".we-fold"))).toBe(false);
  await page.locator(".we-try").click();
  await expect(page.locator('.we-chain > li[data-state="done"]')).toHaveCount(4, { timeout: 10_000 });
  expect(errors).toEqual([]);
  await close();
});

test("the keyboard alone: menu key, search, Enter, sorting, and the focus never gets lost", async () => {
  const { page, close } = await open(browser, 1540, 720, look);
  await page.locator(`${own} .shortcut-button`).first().focus();
  await page.keyboard.press("Shift+F10");
  await expect(page.locator(".card-menu")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(layer(page)).toBeVisible();
  await page.waitForTimeout(400);
  expect(await focused(page)).toContain("Was soll der Knopf tun?");
  await page.keyboard.type("papierkorb");
  await page.waitForTimeout(150);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await labels(page)).length).toBe(10);
  await page.keyboard.press("Escape");
  let stops = 0;
  while (!(await focused(page)).startsWith("Browser, Teil") && stops < 14) { await page.keyboard.press("Tab"); stops++; }
  expect(stops).toBeLessThanOrEqual(8);
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(async () => (await labels(page)).slice(0, 2)).toEqual(["Musik", "Browser"]);
  expect(await focused(page)).toContain("Browser, Teil");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
  expect(await focused(page)).toBe("Name des Knopfs");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  expect(await focused(page)).toContain("Browser, Teil");
  await page.keyboard.press("Delete");
  await expect.poll(() => labels(page)).not.toContain("Browser");
  expect(await focused(page)).not.toBe("");
  await page.keyboard.press("Control+z");
  await expect.poll(() => labels(page)).toContain("Browser");
  await page.keyboard.press("Escape");
  await expect(layer(page)).toHaveCount(0);
  await page.waitForTimeout(200);
  expect(await page.evaluate((own) => !!document.activeElement?.closest(own), own), "back on the card").toBe(true);
  await close();
});

test("buttons for one program: off until they are switched on, and then a page of their own above the card", async () => {
  const { page, errors, close } = await open(browser, 1540, 720, look);
  await begin(page);
  expect(JSON.stringify(await profile(page))).not.toContain('"programs"');
  await page.locator(".we-head > .we-icon[aria-pressed]").click();
  await page.locator('input[role="switch"][aria-label="Eigene Shortcuts je Programm"]').click();
  await page.locator(".we-detail button", { hasText: "Programm aussuchen" }).click();
  await page.locator(".we-list [data-tile]").first().click();
  await expect(page.locator(".we-pages")).toBeVisible();
  const saved = async () => (await profile(page)).layouts.standard[0]!.widgets.find((w) => w.id === "demo-shortcuts")!.config.programs;
  await expect.poll(async () => (await saved())?.[0]?.shortcuts.length).toBe(3);
  // What is chosen now is for that program; the usual buttons stay as they are.
  await areaOf(page, "Tasten").click();
  await tile(page, "keys:CTRL+S").click();
  await expect.poll(async () => (await saved())?.[0]?.shortcuts.length).toBe(4);
  expect(await labels(page)).toEqual(before);
  expect(errors).toEqual([]);
  await close();
});

test("in „Handy & Tablet“ the card is the phone's own picture, and its choice goes to that device only", async () => {
  const { page, errors, close } = await open(browser, 1540, 720, look);
  await page.evaluate(() => (window as unknown as { __showcaseSetRemote(patch: unknown): void }).__showcaseSetRemote({ usage: "devices" }));
  await expect(page.locator(".phone-studio [data-card]").first()).toBeVisible({ timeout: 30_000 });
  const on = page.locator('.phone-studio [data-card][aria-label*="Shortcuts"]').first();
  for (let i = 0; i < 6 && !(await on.count()); i++) { await page.locator(".phone-studio [data-drop-page]").nth(i).click(); await page.waitForTimeout(700); }
  await on.dblclick();
  await page.locator('.card-settings button:has-text("Shortcuts bearbeiten")').click();
  await expect(layer(page)).toBeVisible();
  await expect(page.locator(".we-card .still[data-ready]")).toHaveCount(1, { timeout: 20_000 });
  await areaOf(page, "Tasten").click();
  await tile(page, "keys:CTRL+C").click();
  await expect.poll(async () => { const p = await profile(page); return (p.deviceLayouts ?? []).flatMap((l) => l.pages ?? []).flatMap((one) => one.widgets).filter((w) => w.kind === "shortcuts").flatMap((w) => w.config.shortcutIds ?? []).map((id) => p.shortcuts.find((s) => s.id === id)?.label); }, { timeout: 8000 }).toContain("Kopieren");
  expect(await labels(page), "the PC's own card shows what it did").toEqual(before);
  // Per program is something of the PC.
  await page.locator(".we-head > .we-icon[aria-pressed]").click();
  await expect(page.locator('input[aria-label="Eigene Shortcuts je Programm"]')).toHaveCount(0);
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await close();
});

test("a new card from the library is empty: its editor shows how it goes, and left empty the card goes on asking", async () => {
  const p = profileOf(look, false);
  // Room for one more, beside the card that is there.
  p.layouts.standard[0]!.widgets = p.layouts.standard[0]!.widgets.filter((one) => ["demo-clock", card].includes(one.id));
  const { page, errors, close } = await open(browser, 1540, 720, look, p), others = await profile(page);
  const added = async () => (await profile(page)).layouts.standard[0]!.widgets.find((one) => one.kind === "shortcuts" && one.id !== card)!;
  await page.locator('button[aria-label="Einstellungen"]').click();
  await page.locator(".settings-actions button", { hasText: /^Layout anpassen/ }).click();
  await page.locator('[data-tour="add-widget"]').click();
  await page.locator('[data-entry="shortcuts"]').click();
  await expect(page.locator(".library-side .library-bare")).toBeVisible();
  await page.locator(".library-add-button").last().click();
  await expect(layer(page)).toBeVisible();
  await expect(page.locator(".we-empty li").first()).toBeVisible();
  await expect.poll(async () => (await added())?.config, { timeout: 5000 }).toEqual({ shortcutIds: [] });
  // Left as it is: the card asks, and its button works while the layout is still arranged, though the card itself takes no taps then.
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  const { id } = await added(), bare = page.locator(`[gs-id="${id}"] .empty-begin > button`), press = async () => { const box = (await bare.boundingBox())!; await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); };
  await expect(bare).toBeVisible();
  await press();
  await expect(layer(page)).toBeVisible();
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  await page.locator(".edit-bar .primary-action").click();
  // In everyday use a tap anywhere on it is enough.
  await page.waitForTimeout(500);
  const whole = (await page.locator(`[gs-id="${id}"] .empty-begin`).boundingBox())!;
  await page.mouse.click(whole.x + 24, whole.y + 24);
  await expect(layer(page)).toBeVisible();
  // The buttons there are already, first on the shelf once they are asked for; one tap and it is on this card, too.
  await page.locator(".we-lead .we-link").click();
  await expect(page.locator(".we-board h3").first()).toHaveText("Von deinen anderen Karten");
  await page.locator("[data-tile]", { hasText: "Mikro stumm" }).first().click();
  await expect(page.locator(".we-card .shortcut-button")).toHaveCount(1);
  await expect(page.locator(".we-empty")).toHaveCount(0);
  await page.locator(".we-done").click();
  await expect(page.locator(`[gs-id="${id}"] .shortcut-button`)).toHaveCount(1);
  await expect.poll(async () => (await added()).config, { timeout: 5000 }).toEqual({ shortcutIds: ["s-mic"] });
  // The card that was there is what it was, in the profile and on the page.
  const now = await profile(page), old = (of: Profile) => of.layouts.standard[0]!.widgets.find((one) => one.id === card)!.config;
  expect([old(now), now.shortcuts]).toEqual([old(others), others.shortcuts]);
  await expect(page.locator(`${own} .shortcut-button`)).toHaveCount(9);
  expect(errors).toEqual([]);
  await close();
});

test("a plus stands in a free place only while the layout is arranged, also right after a long press", async () => {
  const p = profileOf(look, false);
  // Seven in two rows of four: one place is free.
  p.layouts.standard[0]!.widgets.find((one) => one.id === card)!.config = { shortcutIds: p.shortcuts.slice(0, 7).map(({ id }) => id) };
  const { page, cdp, errors, close } = await open(browser, 1540, 720, look, p), [x, y] = await middle(page, `${own} .shortcut-button`);
  await expect(page.locator(".card-plus")).toHaveCount(0);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
  await page.waitForTimeout(750);
  await letGo(cdp);
  await page.keyboard.press("Escape");
  await expect(page.locator(".card-menu")).toHaveCount(0);
  await page.evaluate(() => { window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "shortcuts" })); });
  await page.locator(".settings-actions button", { hasText: /^Layout anpassen/ }).click();
  const plus = page.locator(".card-plus");
  await expect(plus).toBeVisible();
  // In the free place, as large as a button, over none of them.
  const box = (await plus.boundingBox())!, others = await page.locator(`${own} .shortcut-button`).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  expect(others.every(([l, t, r, b]) => box.x >= r! - 1 || box.x + box.width <= l! + 1 || box.y >= b! - 1 || box.y + box.height <= t! + 1)).toBe(true);
  await plus.click();
  await expect(layer(page)).toBeVisible();
  expect(errors).toEqual([]);
  await close();
});

test("a button of an own widget starts a program with its picture and does more after it", async () => {
  const { page, errors, close } = await open(browser, 1540, 720, look);
  await edit(page);
  await expect(layer(page)).toBeVisible();
  await areaOf(page, "Knöpfe").click();
  await tile(page, "more:apps").click();
  await page.locator('[data-tile^="deed:program:"]').first().click();
  const mine = async () => { const p = await profile(page), block = p.layouts.standard[0]!.widgets.find((w) => w.id === "demo-custom")!.config.custom!.blocks.at(-1)!, action = block.action; return { block, entry: action?.kind === "shortcut" ? p.shortcuts.find(({ id }) => id === action.id) : undefined }; };
  await expect.poll(async () => (await mine()).entry).toMatchObject({ own: true, type: "app", label: "Browser" });
  const { block } = await mine();
  await expect(page.locator(`.we-card [data-block="${block.id}"] img.cw-sign`)).toBeVisible();
  await page.locator(`[data-part="${block.id}"]`).evaluate((e) => { (e as HTMLElement).click(); });
  await page.locator('[data-swap="action:next"]').click();
  await tile(page, "more:pc").click();
  await tile(page, "deed:hdr").click();
  await page.locator(".we-strip .we-yes").click();
  expect(await stepNames(page)).toEqual(["Browser", "HDR"]);
  // It belongs to this button alone: the card of shortcuts does not show it.
  expect(await labels(page)).toEqual(before);
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await close();
});

test("a name on the card is never cut, however many buttons there are and however large the text is", async () => {
  const names = ["Browser", "Mikro stumm", "Spieleabend", "Nicht stören", "Nachrichten", "PC sperren", "Task-Manager", "Datei speichern", "Energiesparen", "Nächster Titel", "Bildschirme aus", "Aufnahme starten"];
  for (const [width, height, count, text] of [[1540, 720, 24, 1], [800, 480, 8, 1], [600, 1024, 24, 1], [800, 480, 24, 1.4], [1540, 720, 9, 1.4]] as const) {
    const many = profileOf({ ...look, text }, height > width);
    many.shortcuts = Array.from({ length: count }, (_, i): Shortcut => ({ id: `n${i}`, label: names[i % names.length]!, type: "url", target: "https://example.com/" }));
    for (const one of Object.values(many.layouts).flat().flatMap((at) => at.widgets)) if (one.kind === "shortcuts") one.config = {};
    const { page, errors, close } = await open(browser, width, height, { ...look, text }, many);
    const cut = () => page.evaluate((own) => [...document.querySelectorAll<HTMLElement>(`${own} .shortcut-button`)].flatMap((button) => {
      const name = button.querySelector("span")!, range = document.createRange(), tile = button.getBoundingClientRect();
      range.selectNodeContents(name);
      const words = range.getBoundingClientRect();
      return name.scrollWidth > name.clientWidth + 1 || words.bottom > tile.bottom || words.top < tile.top ? [`${name.textContent} on ${button.offsetWidth} x ${button.offsetHeight}`] : [];
    }), own);
    await expect.poll(cut, { message: `${count} at ${width} x ${height}, ${text * 100} %`, timeout: 6000 }).toEqual([]);
    expect(errors).toEqual([]);
    await close();
  }
});
test("in „Handy & Tablet“ a button of an own widget starts a program too, on that device's widget only", async () => {
  const { page, errors, close } = await open(browser, 1540, 720, look);
  await page.evaluate(() => (window as unknown as { __showcaseSetRemote(patch: unknown): void }).__showcaseSetRemote({ usage: "devices" }));
  await expect(page.locator(".phone-studio [data-card]").first()).toBeVisible({ timeout: 30_000 });
  const on = page.locator('.phone-studio [data-card][aria-label*="Mein PC"]').first();
  for (let i = 0; i < 6 && !(await on.count()); i++) { await page.locator(".phone-studio [data-drop-page]").nth(i).click(); await page.waitForTimeout(700); }
  await on.dblclick();
  await page.locator('.card-settings button:has-text("Widget bearbeiten")').click();
  await expect(layer(page)).toBeVisible();
  await expect(page.locator(".we-card .still[data-ready]")).toHaveCount(1, { timeout: 20_000 });
  await areaOf(page, "Knöpfe").click();
  await tile(page, "more:apps").click();
  await page.locator('[data-tile^="deed:program:"]').first().click();
  const there = async () => { const p = await profile(page), custom = (p.deviceLayouts ?? []).flatMap((l) => l.pages ?? []).flatMap((one) => one.widgets).find((w) => w.kind === "custom")?.config.custom, action = custom?.blocks.at(-1)?.action; return action?.kind === "shortcut" ? p.shortcuts.find(({ id }) => id === action.id) : undefined; };
  await expect.poll(there, { timeout: 8000 }).toMatchObject({ own: true, type: "app", label: "Browser" });
  const p = await profile(page);
  expect(p.layouts.standard[0]!.widgets.find((w) => w.id === "demo-custom")!.config.custom!.blocks, "the PC's own card stays").toHaveLength(5);
  expect(p.shortcuts.filter(({ own }) => own), "one shortcut, not one per copy").toHaveLength(1);
  // The device draws the program's picture, too, where its card has room for symbols.
  await expect.poll(() => page.evaluate(() => { const card = document.querySelector(".we-card .still-paper")?.shadowRoot, signs = card?.querySelectorAll(".cwd-sign") ?? []; return !!card?.textContent?.includes("Browser") && (!signs.length || !!card.querySelector("img.cwd-sign")); }), { timeout: 10_000 }).toBe(true);
  // One step back takes both along.
  await page.locator('.we-head button[aria-label="Rückgängig"]').click();
  await expect.poll(async () => (await profile(page)).shortcuts.filter(({ own }) => own).length, { timeout: 8000 }).toBe(0);
  await page.locator(".we-done").click();
  await expect(layer(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await close();
});

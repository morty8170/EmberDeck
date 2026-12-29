import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { closeBrowser } from "./closeBrowser";
import { open } from "../showcase/editorRig";

// Rows that go on sideways, with the real mouse of the browser on the built interface (dist) in Edge, the engine of WebView2: the
// categories of the widget library are always in sight, on a low window in one line that the wheel and a drag move to its end
// (src/mouseRows.ts). Demo data only (showcase/editorRig.ts).
test.setTimeout(120_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

async function library(width: number, height: number) {
  const at = await open(browser, width, height, { lang: "de" }), { page } = at;
  // With the keyboard: no mouse has been moved yet.
  const press = async (selector: string) => { await page.locator(selector).first().focus(); await page.keyboard.press("Enter"); };
  await press('button[aria-label="Einstellungen"]');
  await press('.settings-actions button:has-text("Layout anpassen")');
  await press('[data-tour="add-widget"]');
  await expect(page.locator(".library-cats")).toBeVisible();
  return at;
}
const row = (page: Page) => page.locator(".library-cats").evaluate((e) => ({ at: Math.round(e.scrollLeft), rest: Math.round(e.scrollWidth - e.clientWidth - e.scrollLeft), goes: (e as HTMLElement).dataset.goes, fades: getComputedStyle(e).maskImage !== "none" }));
/** The chips that can be seen whole. */
const whole = (page: Page) => page.locator(".library-cats").evaluate((e) => { const own = e.getBoundingClientRect(); return [...e.children].filter((chip) => { const r = chip.getBoundingClientRect(); return r.left >= own.left - 1 && r.right <= own.right + 1 && r.bottom <= own.bottom + 1; }).length; });

test("where there is room every category is in sight, nothing has to be moved", async () => {
  for (const [width, height] of [[1540, 720], [1024, 600], [600, 1024]] as const) {
    const { page, errors, close } = await library(width, height);
    expect(await whole(page), `${width} x ${height}`).toBe(9);
    await page.locator(".library-cats button", { hasText: "Spiele" }).click();
    await expect(page.locator(".library-option")).toHaveCount(2);
    expect(errors).toEqual([]);
    await close();
  }
});

test("on a low window the wheel and a drag move the row to its last category, and a drag chooses none", async () => {
  const { page, errors, close } = await library(800, 480), box = (await page.locator(".library-cats").boundingBox())!, y = box.y + box.height / 2;
  // Nothing of it before a mouse is there.
  expect((await row(page)).goes).toBeUndefined();
  await page.mouse.move(400, y);
  await page.mouse.move(402, y);
  await expect.poll(async () => (await row(page)).goes).toBe("on");
  expect((await row(page)).fades).toBe(true);
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await row(page)).at).toBeGreaterThan(80);
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await row(page)).rest).toBeLessThanOrEqual(2);
  expect((await row(page)).goes).toBe("back");
  await page.locator(".library-cats button", { hasText: "KI & Entwicklung" }).click();
  await expect(page.locator('.library-cats [aria-checked="true"]')).toHaveText("KI & Entwicklung");
  // Back by hand: it follows the mouse, and what lies under it when it is let go is not chosen.
  await page.mouse.move(300, y);
  await page.mouse.down();
  await page.mouse.move(700, y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await row(page)).at).toBe(0);
  await expect(page.locator('.library-cats [aria-checked="true"]')).toHaveText("KI & Entwicklung");
  await page.locator(".library-cats button", { hasText: "Alle" }).click();
  await expect(page.locator('.library-cats [aria-checked="true"]')).toHaveText("Alle");
  expect(errors).toEqual([]);
  await close();
});

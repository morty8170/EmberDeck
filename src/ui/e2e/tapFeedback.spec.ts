import { test, chromium, expect, type Browser, type CDPSession, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { open, profileOf, type Look } from "../showcase/editorRig";
import type { StyleId } from "../src/types";
import { closeBrowser } from "./closeBrowser";

// The tap feedback ("Tipp-Feedback") is seen wherever something is tapped: on the dashboard, in the settings where it is
// chosen, while the layout is edited, in both designs; with Windows' animation effects off nothing of it moves, and with
// EmberDeck's own "Bewegung reduzieren" on there is none. The built interface (dist) in Edge with invented demo data.
// What is seen is counted in the picture: the pixels that differ from the same moment without the layer it is drawn into.
// With EMBERDECK_PICTURES set to a folder, the pictures are kept there.
test.setTimeout(300_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

/** How many pixels of two pictures differ clearly; reckoned by an empty page, so nothing here needs a library for it. */
async function changedPixels(a: Buffer, b: Buffer): Promise<number> {
  const context = await browser.newContext(), page = await context.newPage();
  const count = await page.evaluate(async (pictures) => {
    const [one, two] = await Promise.all(pictures.map(async (data) => {
      const image = new Image(), canvas = document.createElement("canvas"), pen = canvas.getContext("2d")!;
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      [canvas.width, canvas.height] = [image.width, image.height];
      pen.drawImage(image, 0, 0);
      return pen.getImageData(0, 0, image.width, image.height).data;
    })) as [Uint8ClampedArray, Uint8ClampedArray];
    let changed = 0;
    for (let i = 0; i < one.length; i += 4) if ([0, 1, 2].reduce((sum, c) => sum + Math.abs(one[i + c]! - two[i + c]!), 0) > 24) changed++;
    return changed;
  }, [a.toString("base64"), b.toString("base64")]);
  await context.close();
  return count;
}

type How = "mouse" | "touch";
/** Presses the control and looks at the answer 200 ms later: the pixels it changes, and where the ripple stands early and late. */
async function press(page: Page, cdp: CDPSession, selector: string, how: How, picture?: string) {
  const target = page.locator(selector).filter({ visible: true }).first();
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.evaluate(() => { document.querySelector(".fx-layer")!.replaceChildren(); });
  // The answer to the press is caught as it begins, so a busy PC changes nothing.
  await page.evaluate(() => {
    document.addEventListener("pointerdown", () => {
      const layer = document.querySelector(".fx-layer")!, own = layer.getAnimations({ subtree: true }), bursts = [...layer.children];
      own.forEach((animation) => animation.pause());
      bursts.forEach((burst) => { burst.remove = () => undefined; }); // it stays for the picture, however long that takes
      const at = (time: number) => { own.forEach((animation) => { animation.currentTime = time; }); const ring = layer.querySelector(".fx-ring"), r = ring?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height].map(Math.round).join(" ") : ""; };
      Object.assign(window, { feedback: { places: [at(60), at(400), at(200)], bursts: bursts.length } });
    }, { once: true });
  });
  if (how === "mouse") { await page.mouse.move(x, y); await page.mouse.down(); }
  else await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
  const state = await page.evaluate(() => (window as unknown as { feedback: { places: string[]; bursts: number } }).feedback);
  await page.waitForTimeout(400); // the button's own answer to the press has settled: it is in both pictures
  const clip = { x: Math.max(0, x - 90), y: Math.max(0, Math.min(620, y - 90)), width: 180, height: 180 }, seen = await page.screenshot({ clip });
  if (picture && process.env.EMBERDECK_PICTURES) {
    mkdirSync(process.env.EMBERDECK_PICTURES, { recursive: true });
    writeFileSync(path.join(process.env.EMBERDECK_PICTURES, `${picture}.png`), await page.screenshot());
  }
  await page.evaluate(() => { (document.querySelector(".fx-layer") as HTMLElement).style.display = "none"; });
  const without = await page.screenshot({ clip });
  await page.evaluate(() => { const layer = document.querySelector(".fx-layer") as HTMLElement; layer.style.display = ""; layer.replaceChildren(); });
  // Let go beside it: nothing is opened or switched by the way.
  if (how === "mouse") { await page.mouse.move(640, 2); await page.mouse.up(); await page.evaluate(() => { getSelection()?.removeAllRanges(); }); }
  else await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  return { seen: await changedPixels(seen, without), bursts: state.bursts, moves: state.places[0] !== state.places[1] };
}

const inSettings = async (page: Page) => {
  await page.evaluate(() => { (document.querySelector('button[aria-label="Einstellungen"]') as HTMLElement).click(); });
  await page.locator(".u-groups").getByRole("button", { name: "Aussehen", exact: true }).click();
  await page.locator(".u-sections").getByRole("button", { name: "Themes", exact: true }).click();
  await expect(page.locator(".feedback-test")).toBeVisible();
};
const leaveSettings = async (page: Page) => {
  await page.evaluate(() => { (document.querySelector('[role=dialog] button[aria-label="Schließen"]') as HTMLElement).click(); });
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
};
/** Enough to be seen: in the plainest theme it changes some 700 pixels. */
const VISIBLE = 300;

for (const design of ["classic", "glass"] as const) test(`every tap is answered: ${design}`, async () => {
  for (const theme of ["ember", "bear", "cyber", "flat"] as StyleId[]) {
    const look: Look = { lang: "de", design, theme, moves: true };
    const { page, cdp, errors, close } = await open(browser, 1280, 800, look, profileOf(look, false));
    const tile = '[gs-id="demo-controls"] .deck-tile', name = `${design} ${theme}`;
    for (const system of ["no-preference", "reduce"] as const) {
      await page.emulateMedia({ reducedMotion: system });
      const check = async (place: string, selector: string) => {
        for (const how of ["mouse", "touch"] as const) {
          const answer = await press(page, cdp, selector, how, how === "touch" ? `${design}-${theme}-${place}-${system}` : undefined);
          expect(answer.bursts, `${name}, ${place}, ${how}, ${system}`).toBe(1);
          expect(answer.seen, `${name}, ${place}, ${how}, ${system}: seen`).toBeGreaterThan(VISIBLE);
          expect(answer.moves, `${name}, ${place}, ${how}, ${system}: moves`).toBe(system === "no-preference");
        }
      };
      await check("dashboard", tile);
      await inSettings(page);
      await check("settings", ".feedback-test");
      await expect(page.locator(".info-box", { hasText: "In Windows sind die Animationseffekte aus." })).toHaveCount(system === "reduce" ? 1 : 0);
      await leaveSettings(page);
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(() => { (document.querySelector('button[aria-label="Einstellungen"]') as HTMLElement).click(); });
    await page.locator('.settings-actions button:has-text("Layout anpassen")').click();
    await expect(page.locator(".app.is-editing")).toBeVisible();
    const editing = await press(page, cdp, ".deck-dock button:not(:disabled)", "touch", `${design}-${theme}-editing`);
    expect([editing.bursts, editing.seen > VISIBLE], `${name}, editing`).toEqual([1, true]);
    // A card that is picked up is no button: nothing flashes under the finger that moves it.
    expect((await press(page, cdp, '[gs-id="demo-media"]', "touch")).bursts, `${name}, a card while editing`).toBe(0);
    expect(errors, name).toEqual([]);
    await close();
  }
});

test("a ripple that began on the page does not lie over the window its tap opens", async () => {
  const look: Look = { lang: "de", moves: true };
  const { page, close } = await open(browser, 1280, 800, look);
  const gear = (await page.locator('button[aria-label="Einstellungen"]').first().boundingBox())!;
  await page.mouse.click(gear.x + gear.width / 2, gear.y + gear.height / 2);
  await expect(page.locator(".dialog-backdrop")).toHaveCount(1);
  await page.evaluate(() => { const old = document.createElement("div"); old.className = "fx-burst"; old.dataset.page = ""; document.querySelector(".fx-layer")!.append(old); });
  expect(await page.locator(".fx-burst[data-page]").last().evaluate((burst) => getComputedStyle(burst).visibility)).toBe("hidden");
  await close();
});

test("„Bewegung reduzieren“ in EmberDeck: no feedback, whatever Windows says", async () => {
  const look: Look = { lang: "de", moves: false };
  const { page, cdp, close } = await open(browser, 1280, 800, look);
  for (const system of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion: system });
    expect(await press(page, cdp, '[gs-id="demo-controls"] .deck-tile', "touch")).toEqual({ seen: 0, bursts: 0, moves: false });
  }
  await close();
});

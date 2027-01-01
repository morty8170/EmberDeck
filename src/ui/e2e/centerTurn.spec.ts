import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { closeBrowser } from "./closeBrowser";
import { openCenter } from "../showcase/centerRig";
import { demoAgents, demoRequest, type DemoAgents } from "../showcase/demo-agents";

// The panel is turned while the KI-Center is open: what somebody wrote, chose, read or had open is still there, in the new shape. An
// approval that was armed is armed anew and never given by the turn. The built interface in Edge, demo data only.
test.setTimeout(120_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

const look = { lang: "de" } as const, shapes = [[1280, 800], [800, 1280], [480, 800], [800, 480], [1920, 480], [480, 1920]] as const;
const turn = async (page: Page, [width, height]: readonly [number, number]) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(450); };
const calls = (page: Page, method: string) => page.evaluate((method) => (window as unknown as { center: { calls: { method: string }[] } }).center.calls.filter((one) => one.method === method).length, method);
/** Whole on the screen: nothing kept its place or size from before. */
const inside = async (page: Page, selector: string) => {
  const box = (await page.locator(selector).boundingBox())!, { width, height } = page.viewportSize()!;
  expect([box.x >= -1, box.y >= -1, box.x + box.width <= width + 1, box.y + box.height <= height + 1], `${selector} at ${width} x ${height}: ${JSON.stringify(box)}`).toEqual([true, true, true, true]);
};
const rested = () => { const data = demoAgents(); data.codex.sessions.shift(); return data; };

test("a new task: the text, the choices and the keyboard's place stay", async () => {
  const { page, errors, close } = await openCenter(browser, 1280, 800, look, rested());
  const field = page.locator(".ki-write textarea");
  await page.locator(".ki-who button").nth(1).click();
  await page.getByRole("radio", { name: "Fotoarchiv" }).click();
  await field.fill("Ein angefangener Gedanke");
  await field.focus();
  for (const shape of shapes) {
    await turn(page, shape);
    await expect(field).toHaveValue("Ein angefangener Gedanke");
    await expect(field).toBeFocused();
    await expect(page.locator(".ki-head h2")).toHaveText("Was soll Claude tun?");
    await expect(page.getByRole("radio", { name: "Fotoarchiv" })).toHaveAttribute("aria-checked", "true");
    await inside(page, ".ki-write textarea");
    await inside(page, ".ki-start .ki-main");
  }
  expect(errors).toEqual([]);
  await close();
});

test("an open panel stays open, with what was typed into it, and lies on the screen", async () => {
  const { page, errors, close } = await openCenter(browser, 1280, 800, look, rested());
  await page.locator(".ki-folder").last().click();
  await page.locator(".ki-path-row input").fill("C:\\Projekte\\We");
  for (const shape of shapes) {
    await turn(page, shape);
    await expect(page.locator(".ki-path-row input")).toHaveValue("C:\\Projekte\\We");
    await inside(page, ".ki-pop");
    await inside(page, ".ki-path-row button");
  }
  await page.keyboard.press("Escape");
  await expect(page.locator(".ki-pop")).toHaveCount(0);
  // A list that is only needed where the names do not fit beside each other: it stays until something is chosen.
  await turn(page, [800, 480]);
  await page.locator(".ki-who button").nth(1).click();
  const list = page.locator(".ki-select").first();
  if (await list.count()) {
    await list.click();
    const options = page.locator(".ki-pop [role=radio]"), many = await options.count();
    for (const shape of [[1280, 800], [480, 800], [1920, 480]] as const) { await turn(page, shape); await expect(options).toHaveCount(many); await inside(page, ".ki-pop"); }
    await options.nth(1).click();
    await expect(page.locator(".ki-pop")).toHaveCount(0);
    await turn(page, [800, 480]);
    // And does not come back by itself.
    await expect(page.locator(".ki-pop")).toHaveCount(0);
  }
  expect(errors).toEqual([]);
  await close();
});

test("a conversation: the task, the half-written answer and the line one reads stay", async () => {
  const data = rested(), paragraph = (i: number) => `Absatz ${i}: ${"Die Messungen eines Monats werden zusammengezählt und als Balken gezeichnet. ".repeat(1 + i % 4)}`;
  data.talks["codex:photos"].turns = [{ who: "you", text: "Los" }, { who: "agent", text: Array.from({ length: 90 }, (_, i) => paragraph(i)).join("\n\n") }];
  const { page, errors, close } = await openCenter(browser, 1280, 800, look, data);
  await page.evaluate(() => { document.querySelector<HTMLElement>('[data-key="codex:photos"]')!.click(); });
  await page.locator(".ki-compose textarea").fill("Und bitte auch");
  const reading = () => page.evaluate(() => { const box = document.querySelector(".ki-talk")!.getBoundingClientRect(); return [...document.querySelectorAll(".ki-answer > p")].findIndex((p) => p.getBoundingClientRect().bottom > box.top + 40); });
  // (Only once it is loaded: until then the view follows the end.)
  await expect(page.locator(".ki-answer > p")).toHaveCount(90);
  await page.waitForTimeout(150);
  await page.locator(".ki-talk").evaluate((el) => { el.scrollTop = el.scrollHeight * .45; });
  await page.waitForTimeout(200);
  const at = await reading();
  expect(at).toBeGreaterThan(20);
  expect(at).toBeLessThan(60);
  for (const shape of [...shapes, shapes[0]]) {
    await turn(page, shape);
    await expect(page.locator(".ki-head h2")).toHaveText("Doppelte Fotos finden");
    await expect(page.locator(".ki-compose textarea")).toHaveValue("Und bitte auch");
    expect(Math.abs(await reading() - at), `the paragraph on top at ${shape.join(" x ")}`).toBeLessThanOrEqual(1);
  }
  // Whoever was at the end stays there.
  await page.locator(".ki-to-end").click();
  for (const shape of shapes) { await turn(page, shape); expect(await page.locator(".ki-talk").evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThanOrEqual(1); }
  expect(errors).toEqual([]);
  await close();
});

test("the list as a page of its own is the list again when the panel is turned back", async () => {
  const { page, errors, close } = await openCenter(browser, 480, 800, look, rested());
  await page.locator(".ki-to-list").click();
  await page.locator(".ki-find input").fill("foto");
  for (const shape of [[1280, 800], [480, 800]] as const) {
    await turn(page, shape);
    await expect(page.locator(".ki-task")).toHaveCount(3);
    await expect(page.locator(".ki-find input")).toHaveValue("foto");
    await inside(page, ".ki-find");
  }
  await expect(page.locator(".ki-sheet")).toBeHidden();
  expect(errors).toEqual([]);
  await close();
});

test("an approval that was armed is not given by turning the panel", async () => {
  const data: DemoAgents = demoAgents();
  data.requests = [demoRequest()];
  data.codex.sessions[0].status = "waiting";
  const { page, errors, close } = await openCenter(browser, 1280, 800, look, data, { touch: true });
  const dialog = page.locator(".approval-dialog"), allow = dialog.getByRole("button", { name: /erlauben$/i }).first(), given = () => calls(page, "request.answer");
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(1200);
  // A finger is down on "Erlauben" while the panel turns, and comes up somewhere else.
  const cdp = await page.context().newCDPSession(page), box = (await allow.boundingBox())!;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }] });
  await page.setViewportSize({ width: 800, height: 1280 });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }).catch(() => undefined);
  await page.waitForTimeout(150);
  // A tap right after the turn, where "Erlauben" is now.
  const now = (await allow.boundingBox())!;
  await page.touchscreen.tap(now.x + now.width / 2, now.y + now.height / 2);
  await page.waitForTimeout(150);
  expect(await given()).toBe(0);
  await expect(dialog).toBeVisible();
  await inside(page, ".approval-dialog");
  await page.waitForTimeout(1200);
  await allow.tap();
  await expect.poll(given).toBe(1);
  expect(errors).toEqual([]);
  await close();
});

import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { closeBrowser } from "./closeBrowser";
import { openCenter, openPanel } from "../showcase/centerRig";
import { demoAgents, demoRequest, worstAgents, type DemoAgents } from "../showcase/demo-agents";
import type { TaskSession } from "../src/agents/tasks";

// The KI-Center in the built interface (dist) in Edge, the engine of WebView2: what only a real layout shows – following an
// answer without ever moving somebody who reads, a finger, the keyboard alone, the room an on-screen keyboard leaves, and
// that a long answer never holds the window up. Demo data only (showcase/centerRig.ts); no agent is started.
test.setTimeout(180_000);
let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await closeBrowser(browser); });

const look = { lang: "de" } as const;
/** The running task of Codex goes on: its session changes, and the host says so. */
const goOn = (page: Page, change: Partial<TaskSession>) => page.evaluate((change) => { const { center } = window as unknown as { center: { data: DemoAgents; push: () => void } }; Object.assign(center.data.codex.sessions[0], change); center.push(); }, change);
const calls = (page: Page, method: string) => page.evaluate((method) => (window as unknown as { center: { calls: { method: string; args: unknown }[] } }).center.calls.filter((one) => one.method === method).map((one) => one.args), method);
const view = (page: Page) => page.locator(".ki-talk").evaluate((el) => ({ top: Math.round(el.scrollTop), end: Math.round(el.scrollHeight - el.scrollTop - el.clientHeight) }));
const paragraphs = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `Absatz ${from + i}: Die Messungen eines Monats werden zusammengezählt und als Balken gezeichnet.`).join("\n\n");

for (const [width, height] of [[1280, 800], [800, 480], [1920, 480]] as const) test(`follows the answer at its end and never moves somebody who reads, at ${width} x ${height}`, async () => {
  const { page, errors, close } = await openCenter(browser, width, height, look, demoAgents());
  await goOn(page, { output: paragraphs(30) });
  await page.waitForTimeout(200);
  expect((await view(page)).end).toBeLessThanOrEqual(1);
  await expect(page.locator(".ki-to-end")).toHaveCount(0);
  await goOn(page, { output: paragraphs(34) });
  await page.waitForTimeout(200);
  expect((await view(page)).end).toBeLessThanOrEqual(1);
  // One turn of the wheel up: from now on the text may grow as it likes.
  await page.locator(".ki-talk").hover();
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(250);
  const reading = await view(page), line = await page.evaluate(() => { const box = document.querySelector(".ki-talk")!.getBoundingClientRect(); return [...document.querySelectorAll(".ki-answer > p")].map((p) => ({ text: p.textContent, top: Math.round(p.getBoundingClientRect().top - box.top) })).find((p) => p.top > 30)!; });
  await expect(page.locator(".ki-to-end")).toBeVisible();
  for (const n of [40, 55, 80]) { await goOn(page, { output: paragraphs(n) }); await page.waitForTimeout(120); }
  expect((await view(page)).top).toBe(reading.top);
  // The turn ends, and the host has the whole of it, without what was said on the way: the line one reads stays where it is.
  await page.evaluate((text) => { (window as unknown as { center: { data: DemoAgents } }).center.data.talks["codex:rain"].turns.push({ who: "agent", text }); }, paragraphs(80));
  await goOn(page, { status: "completed", turnCount: 1, plan: undefined, turnStartedAt: undefined });
  await page.waitForTimeout(400);
  const now = await page.evaluate((text) => { const box = document.querySelector(".ki-talk")!.getBoundingClientRect(); return Math.round([...document.querySelectorAll(".ki-answer > p")].find((p) => p.textContent === text)!.getBoundingClientRect().top - box.top); }, line.text);
  expect(Math.abs(now - line.top)).toBeLessThanOrEqual(2);
  await page.locator(".ki-to-end").click();
  await page.waitForTimeout(150);
  expect((await view(page)).end).toBeLessThanOrEqual(1);
  await expect(page.locator(".ki-to-end")).toHaveCount(0);
  expect(errors).toEqual([]);
  await close();
});

test("a finger gives a task: no field takes the keyboard by itself, two taps and it runs", async () => {
  const data = demoAgents();
  data.codex.sessions.shift();
  const { page, errors, close } = await openCenter(browser, 800, 480, look, data, { panel: false, touch: true });
  await page.getByRole("button", { name: "KI-Center", exact: true }).first().tap();
  await page.waitForSelector(".ki-sheet");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
  await page.getByRole("button", { name: "Fehler suchen" }).tap();
  await page.getByRole("button", { name: "Aufgabe starten" }).tap();
  await expect(page.locator(".ki-you")).toContainText("Such in diesem Projekt nach Fehlern.");
  expect(await calls(page, "codex.start")).toHaveLength(1);
  // It counts a moment after it has come up (below: a double tap).
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Aufgabe abbrechen" }).tap();
  await expect(page.locator(".ki-compose")).toBeVisible();
  expect(errors).toEqual([]);
  await close();
});

for (const [width, height] of [[800, 480], [1280, 800], [1920, 480]] as const) test(`a double tap on "Aufgabe starten" or "Senden" does not end what it began, at ${width} x ${height}`, async () => {
  const twice = async (page: Page, button: string, gap: number) => {
    const box = (await page.locator(button).boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(gap);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(400);
    return { started: (await calls(page, "codex.start")).length, stopped: (await calls(page, "codex.interrupt")).length };
  };
  const rested = () => { const data = demoAgents(); data.codex.sessions.shift(); return data; };
  for (const gap of [90, 250]) {
    const fresh = await openCenter(browser, width, height, look, rested(), { touch: true });
    await fresh.page.locator(".ki-write textarea").fill("Zähl die Dateien.");
    expect(await twice(fresh.page, ".ki-start .ki-main", gap)).toEqual({ started: 1, stopped: 0 });
    await fresh.close();
    const later = await openCenter(browser, width, height, look, rested(), { touch: true });
    await later.page.evaluate(() => { document.querySelector<HTMLElement>('[data-key="codex:photos"]')!.click(); });
    await later.page.locator(".ki-compose textarea").fill("Weiter");
    expect(await twice(later.page, ".ki-compose .ki-main", gap)).toEqual({ started: 1, stopped: 0 });
    await later.close();
  }
});

test("a task taken off a small window can be taken back where one is looking", async () => {
  const data = demoAgents();
  data.codex.sessions.shift();
  const { page, errors, close } = await openCenter(browser, 800, 480, look, data, { touch: true });
  await page.evaluate(() => { document.querySelector<HTMLElement>('[data-key="codex:photos"]')!.click(); });
  await page.locator(".ki-remove").tap();
  const message = page.locator(".toast-stack");
  await expect(message).toContainText("„Doppelte Fotos finden“ ist entfernt");
  // Above the dock: nothing to press lies under it.
  const lies = await page.evaluate(() => { const box = document.querySelector(".toast-stack > *")!.getBoundingClientRect(); return [...document.querySelectorAll(".ki-dock button, .ki-head button")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && Math.min(r.right, box.right) > Math.max(r.left, box.left) && Math.min(r.bottom, box.bottom) > Math.max(r.top, box.top); }).map((e) => e.className); });
  expect(lies).toEqual([]);
  await message.getByRole("button", { name: "Rückgängig" }).tap();
  await expect(page.locator(".ki-head h2")).toHaveText("Doppelte Fotos finden");
  await expect(message.getByRole("button", { name: "Rückgängig" })).toHaveCount(0);
  expect(await calls(page, "agents.remove")).toEqual([]);
  expect(errors).toEqual([]);
  await close();
});

test("the keyboard's place goes along: after start, stop, send and undo the next Tab is at the next step", async () => {
  const data = demoAgents();
  data.codex.sessions.shift();
  const { page, errors, close } = await openCenter(browser, 1280, 800, look, data);
  const at = () => page.evaluate(() => document.activeElement!.className);
  await page.locator(".ki-write textarea").focus();
  await page.keyboard.type("Zähl die Dateien.");
  await page.keyboard.press("Control+Enter");
  await expect.poll(at).toContain("ki-dock");
  await page.keyboard.press("Tab");
  expect(await at()).toContain("ki-stop");
  await page.waitForTimeout(600);
  await page.keyboard.press("Enter");
  await expect(page.locator(".ki-compose")).toBeVisible();
  await expect.poll(at).toContain("ki-dock");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement!.tagName)).toBe("TEXTAREA");
  await page.keyboard.type("Weiter");
  await page.keyboard.press("Control+Enter");
  await expect.poll(at).toContain("ki-dock");
  await page.evaluate(() => { document.querySelector<HTMLElement>('[data-key="claude:list"]')!.click(); });
  await page.locator(".ki-remove").focus();
  await page.keyboard.press("Enter");
  await page.locator(".ki-undo-button").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement).dataset.key)).toBe("claude:list");
  expect(errors).toEqual([]);
  await close();
});

test("the field for a path stands above an on-screen keyboard, with its button", async () => {
  const data = demoAgents();
  data.codex.sessions.shift();
  for (let i = 0; i < 9; i++) data.codex.sessions.push({ ...data.codex.sessions[0], id: `folder-${i}`, title: `Aufgabe ${i}`, cwd: `C:\\Projekte\\Projekt-${i}` });
  const { page, errors, close } = await openCenter(browser, 800, 480, look, data, { touch: true });
  await page.evaluate(() => { document.querySelector<HTMLElement>(".ki-new")!.click(); });
  await page.locator(".ki-folder").last().tap();
  await page.locator(".ki-path-row input").tap();
  for (const left of [230, 280]) {
    await page.evaluate((left) => { const view = window.visualViewport!; Object.defineProperty(view, "height", { configurable: true, get: () => left }); view.dispatchEvent(new Event("resize")); }, left);
    await page.waitForTimeout(250);
    for (const part of [".ki-path-row input", ".ki-path-row button"]) { const box = (await page.locator(part).boundingBox())!; expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(left); }
    const panel = (await page.locator(".ki-pop").boundingBox())!;
    expect(panel.y + panel.height).toBeLessThanOrEqual(left);
  }
  await page.locator(".ki-path-row input").fill("C:\\Projekte\\Wetter");
  await page.locator(".ki-path-row button").tap();
  await expect(page.locator(".ki-pop")).toHaveCount(0);
  expect(errors).toEqual([]);
  await close();
});

test("a link that hides where it leads shows it large before it opens", async () => {
  const data = demoAgents(), target = `https://auth.openai.com.${"account-verification-session-check.".repeat(4)}evil.example/login?next=${"a".repeat(300)}`;
  data.codex.sessions.shift();
  data.talks["codex:photos"].turns = [{ who: "agent", text: `Melde dich bitte neu an: [Bei ChatGPT anmelden](${target})` }];
  const { page, errors, close } = await openCenter(browser, 800, 480, look, data, { touch: true });
  await page.evaluate(() => { document.querySelector<HTMLElement>('[data-key="codex:photos"]')!.click(); });
  const link = page.locator(".ki-link");
  await expect(link).toContainText(".evil.example/login");
  // Its first line begins further right than the box around all its lines.
  const [x, y] = await link.evaluate((el) => { const first = el.getClientRects()[0]; return [first.left + 20, first.top + first.height / 2]; });
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(120);
  await page.touchscreen.tap(x, y);
  const host = page.locator(".ki-link-host");
  await expect(host).toHaveText(new URL(target).host);
  // The whole host is in sight, and it is the largest text of the question.
  const seen = await page.evaluate(() => { const host = document.querySelector(".ki-link-host")!, panel = host.closest(".ki-pop")!.getBoundingClientRect(), r = host.getBoundingClientRect(); return { inside: r.top >= panel.top && r.bottom <= panel.bottom && r.right <= panel.right && host.scrollWidth <= host.clientWidth, size: parseFloat(getComputedStyle(host).fontSize) > parseFloat(getComputedStyle(document.querySelector(".ki-link-whole")!).fontSize) }; });
  expect(seen).toEqual({ inside: true, size: true });
  expect(await calls(page, "shortcut.run")).toEqual([]);
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Im Browser öffnen" }).tap();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __showcase: { calls: string[] } }).__showcase.calls.includes("shortcut.run"))).toBe(true);
  expect(errors).toEqual([]);
  await close();
});

test("the keyboard alone: open, choose, write, send, look through the list, close", async () => {
  const data = demoAgents();
  data.codex.sessions.shift();
  const { page, errors, close } = await openCenter(browser, 1280, 800, look, data, { panel: false });
  await page.getByRole("button", { name: "KI-Center", exact: true }).first().focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(".ki-sheet");
  // The field is ready to write in.
  await expect(page.locator(".ki-write textarea")).toBeFocused();
  await page.keyboard.type("Zähl die Dateien.");
  await page.keyboard.press("Control+Enter");
  await expect(page.locator(".ki-you")).toHaveText(/Zähl die Dateien\./);
  // Every stop of Tab shows itself and lies in the window; the list is one of them.
  const stops: string[] = [];
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press("Tab");
    stops.push(await page.evaluate(() => { const e = document.activeElement as HTMLElement, r = e.getBoundingClientRect(); return `${e.closest(".ki-dialog") ? "" : "outside "}${r.width && r.bottom > 0 && r.top < innerHeight ? "" : "unseen "}${e.className.split(" ").pop() || e.tagName}`; }));
  }
  expect(stops.filter((stop) => /outside|unseen/.test(stop))).toEqual([]);
  expect(stops.slice(0, stops.indexOf(stops[0], 1) > 0 ? stops.indexOf(stops[0], 1) : undefined).filter((stop) => stop === "ki-task")).toHaveLength(1);
  await page.locator('.ki-task[tabindex="0"]').focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ki-head h2")).toHaveText("Einkaufsliste nach Regal sortieren");
  await expect(page.locator('.ki-task[aria-current="page"]')).toBeFocused();
  // A panel closes first, then the window; the focus goes back each time.
  await page.getByRole("button", { name: "Details zur Aufgabe" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".ki-pop")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ki-pop")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Details zur Aufgabe" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ki-dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "KI-Center", exact: true }).first()).toBeFocused();
  expect(errors).toEqual([]);
  await close();
});

test("what an on-screen keyboard leaves of the window holds the field and its button", async () => {
  const { page, errors, close } = await openCenter(browser, 800, 480, look, demoAgents());
  await page.evaluate(() => { document.querySelector<HTMLElement>(".ki-new")!.click(); });
  const covered = (height: number) => page.evaluate((height) => {
    const view = window.visualViewport!;
    Object.defineProperty(view, "height", { configurable: true, get: () => height });
    view.dispatchEvent(new Event("resize"));
  }, height);
  const inside = async (selector: string) => { const box = (await page.locator(selector).boundingBox())!; return { top: box.y, bottom: box.y + box.height, height: box.height }; };
  for (const height of [250, 300]) {
    await covered(height);
    await page.waitForTimeout(150);
    const field = await inside(".ki-write textarea"), start = await inside(".ki-start .ki-main");
    expect(field.height).toBeGreaterThanOrEqual(80);
    expect(field.bottom).toBeLessThanOrEqual(start.top + 1);
    expect(start.bottom).toBeLessThanOrEqual(height);
  }
  await page.evaluate(() => { document.querySelector<HTMLElement>('[data-key="codex:photos"]')!.click(); });
  await covered(250);
  await page.waitForTimeout(200);
  const field = await inside(".ki-compose textarea"), talk = await inside(".ki-talk"), send = await inside(".ki-compose .ki-main");
  expect(field.bottom).toBeLessThanOrEqual(250);
  // Field and button stay one row.
  expect(Math.abs(send.bottom - field.bottom)).toBeLessThanOrEqual(1);
  expect(talk.height).toBeGreaterThanOrEqual(60);
  await covered(480);
  await page.waitForTimeout(150);
  expect((await inside(".ki-dialog")).height).toBe(480);
  expect(errors).toEqual([]);
  await close();
});

test("a request waits in the dock; the pill and messages never lie on a button", async () => {
  const data = demoAgents();
  data.requests = [demoRequest()];
  data.codex.sessions[0].status = "waiting";
  const { page, errors, close } = await openCenter(browser, 800, 480, look, data);
  // The approval dialog came by itself; "later" leaves it in the dock.
  await expect(page.locator(".approval-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".approval-dialog")).toHaveCount(0);
  await expect(page.locator(".ki-ask")).toBeVisible();
  await expect(page.locator(".pending-float")).toBeHidden();
  await page.getByRole("button", { name: "Ansehen und entscheiden" }).click();
  await expect(page.locator(".approval-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  // Looking at another task on a small window: the pill is there, above the dock.
  await page.evaluate(() => { document.querySelector<HTMLElement>('[data-key="claude:list"]')!.click(); });
  await expect(page.locator(".pending-float")).toBeVisible();
  await expect(page.locator(".ki-to-list > i")).toBeVisible();
  await page.waitForTimeout(200);
  const lies = await page.evaluate(() => { const pill = document.querySelector(".pending-float")!.getBoundingClientRect(); return [...document.querySelectorAll(".ki-dock button, .ki-dock textarea, .ki-head button, .ki-dialog > .dialog-header button")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && Math.min(r.right, pill.right) > Math.max(r.left, pill.left) && Math.min(r.bottom, pill.bottom) > Math.max(r.top, pill.top); }).map((e) => e.className); });
  expect(lies).toEqual([]);
  await page.locator(".pending-float").click();
  await expect(page.locator(".approval-dialog")).toBeVisible();
  expect(errors).toEqual([]);
  await close();
});

for (const moves of [true, false]) test(moves ? "a request comes in with one short movement" : "nothing moves with “Bewegung reduzieren”", async () => {
  const data = demoAgents();
  const { page, errors, close } = await openCenter(browser, 1280, 800, { ...look, moves }, data);
  await page.waitForTimeout(600);
  const seen = await page.evaluate(async (request) => {
    const { center } = window as unknown as { center: { data: DemoAgents; push: () => void } }, names = new Set<string>();
    const look = () => { for (const one of document.getAnimations()) { const target = (one.effect as KeyframeEffect | null)?.target; if (target?.closest(".ki-dialog")) names.add((one as CSSAnimation).animationName ?? (one as CSSTransition).transitionProperty); } };
    // The answer grows and a step ends, then the agent needs a decision.
    for (const change of [{ output: "Mehr Text." }, { output: "Mehr Text.\n\nNoch einer.", step: "commandExecution" }, { status: "waiting" }]) {
      Object.assign(center.data.codex.sessions[0], change);
      if (change.status) center.data.requests = [request];
      center.push();
      for (let i = 0; i < 6; i++) { await new Promise((done) => requestAnimationFrame(done)); look(); }
    }
    return [...names];
  }, demoRequest());
  expect(seen.filter((name) => name !== "spin")).toEqual(moves ? expect.arrayContaining(["ki-in"]) : []);
  if (!moves) expect(seen).toEqual([]);
  expect(errors).toEqual([]);
  await close();
});

test("200 tasks and an answer that grows to 60,000 characters do not hold the window up", async () => {
  const data = worstAgents(), all = data.codex.sessions.length + data.claude.sessions.length;
  expect(all).toBeGreaterThan(190);
  const { page, errors, close } = await openCenter(browser, 1280, 800, look, data);
  await expect(page.locator(".ki-task")).toHaveCount(all);
  const took = await page.evaluate(async (part) => {
    const { center } = window as unknown as { center: { data: DemoAgents; push: () => void } }, session = center.data.codex.sessions[0], times: number[] = [];
    for (let n = 1; n <= 40; n++) {
      session.output = part.repeat(Math.ceil(n * 1500 / part.length)).slice(0, n * 1500);
      const start = performance.now();
      center.push();
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b);
  }, "Die Übersicht zeigt **jeden Monat** mit `summe` und einer [Quelle](https://example.com/a).\n\n- Punkt eins\n- Punkt zwei\n\n```ts\nconst a = 1;\n```\n\n");
  // Half of them within a few frames, none long enough to feel stuck (a busy PC included).
  expect(took[20]).toBeLessThan(150);
  expect(took.at(-1)!).toBeLessThan(900);
  // The search answers at once as well.
  const search = await page.evaluate(async () => { const field = document.querySelector<HTMLInputElement>(".ki-find input")!; field.focus(); const start = performance.now(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "aufgabe 1"); field.dispatchEvent(new Event("input", { bubbles: true })); await new Promise((done) => requestAnimationFrame(() => setTimeout(done))); return performance.now() - start; });
  expect(search).toBeLessThan(400);
  expect(errors).toEqual([]);
  await close();
});

test("closing and opening again loses no text, and the choices of last time are chosen", async () => {
  const data = demoAgents();
  data.codex.sessions.shift();
  const { page, close } = await openCenter(browser, 1280, 800, look, data);
  await page.locator(".ki-write textarea").fill("Ein angefangener Gedanke");
  await page.getByRole("radio", { name: "Fotoarchiv" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ki-dialog")).toHaveCount(0);
  await openPanel(page, look);
  await expect(page.locator(".ki-write textarea")).toHaveValue("Ein angefangener Gedanke");
  await expect(page.getByRole("radio", { name: "Fotoarchiv" })).toHaveAttribute("aria-checked", "true");
  await close();
});

// The built interface (dist) in Edge, the engine of WebView2, with a dashboard that has an own widget, for the pictures
// (editors.showcase.ts) and the flows (e2e/editors.spec.ts) of its editor. Invented demo data; shim.ts answers every command,
// nothing reaches a PC. What would be saved lies in window.savedProfile.
import type { Browser, BrowserContextOptions, CDPSession, Page } from "@playwright/test";
import path from "node:path";
import { demoBundle, demoPrograms } from "./demo-data";
import { installShim } from "./shim";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import { applyScheme, applyStyle } from "../src/themes";
import type { CustomWidget } from "../src/custom";
import type { Profile, Shortcut, WidgetConfig, WidgetKind } from "../src/types";

export interface Look { lang: "de" | "en"; text?: number; design?: "classic" | "glass"; theme?: string; scheme?: "dark" | "light"; contrast?: boolean; scale?: number; /** With movement, as a person may set it. */ moves?: boolean }
export const mineIn = (look: Look): CustomWidget => ({ layout: "row", blocks: [
  { id: "cpu", type: "ring", label: look.lang === "de" ? "Prozessor" : "Processor", source: { kind: "sensor", id: "windows/cpu/load" }, unit: "%", min: 0, max: 100, rules: [{ op: ">", value: "90", color: "#ff9b8f" }] },
  { id: "gpu", type: "ring", label: look.lang === "de" ? "Grafik" : "Graphics", source: { kind: "sensor", id: "/gpu-demo/0/load/0" }, unit: "%", min: 0, max: 100 },
  { id: "ram", type: "ring", label: look.lang === "de" ? "Arbeitsspeicher" : "Memory", source: { kind: "sensor", id: "windows/ram/load" }, unit: "%", min: 0, max: 100 },
  { id: "down", type: "graph", label: "Download", source: { kind: "network", field: "down" }, unit: "Mbit/s", decimals: 1 },
  { id: "mic", type: "button", label: look.lang === "de" ? "Mikro stumm" : "Mute mic", sign: "micOff", action: { kind: "deck", action: "micMute" } },
] });
/** What the shortcuts card shows: programs with their icon (`open` below draws it), and buttons of other kinds with their symbol. */
export function shortcutsIn(look: Look): Shortcut[] {
  const de = look.lang === "de", program = (id: string): Shortcut => { const p = demoPrograms.find((one) => one.id === id)!; return { id: `s-${id}`, label: p[look.lang], type: "app", target: `C:\\Demo\\${p.en}\\${p.id}.exe`, sign: "app", icon: `demo:${id}` }; };
  return [program("browser"), program("player"), program("chat"), { id: "s-mic", label: de ? "Mikro stumm" : "Mute mic", type: "mic", target: "default", value: "toggle", sign: "micOff" },
    { id: "s-evening", label: de ? "Spieleabend" : "Game night", type: "app", target: "", sign: "game", steps: [{ type: "dnd", target: "deck", value: "on" }, { type: "app", target: "C:\\Demo\\Chat\\chat.exe" }, { type: "wait", target: "time", value: 2 }, { type: "volume", target: "output", value: 40 }, { type: "view", target: "gaming" }] },
    { id: "s-dnd", label: de ? "Nicht stören" : "Do not disturb", type: "dnd", target: "deck", value: "toggle", sign: "bellOff" }, program("photos"), { id: "s-news", label: de ? "Nachrichten" : "News", type: "url", target: "https://example.com/news", sign: "globe" }, { id: "s-lock", label: de ? "PC sperren" : "Lock PC", type: "power", target: "lock", sign: "lock" }];
}
type Card = [WidgetKind, number, number, number, number, WidgetConfig?];
const cardsIn = (look: Look, tall: boolean): Card[] => { const mine = mineIn(look); return !tall ? [["clock", 0, 0, 6, 4], ["shortcuts", 6, 0, 8, 8], ["media", 14, 0, 10, 5], ["controls", 0, 4, 6, 4], ["custom", 0, 8, 14, 4, { title: look.lang === "de" ? "Mein PC" : "My PC", custom: mine }], ["weather", 14, 5, 10, 3], ["sensors", 14, 8, 10, 4]]
  : [["clock", 0, 0, 12, 5], ["media", 0, 5, 12, 6], ["custom", 0, 11, 12, 5, { title: look.lang === "de" ? "Mein PC" : "My PC", custom: mine }], ["shortcuts", 0, 16, 12, 8]]; };
export function profileOf(look: Look, tall: boolean): Profile {
  const p = defaultProfile(), cards = cardsIn(look, tall);
  Object.assign(p.settings, { schema: profileSchema, language: look.lang, autoMode: false, splash: false, fontScale: look.text ?? 1, columns: 24, interfaceDesign: look.design ?? "classic", reducedMotion: !look.moves, audioIsland: false,
    weather: { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" }, onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: "test-fixture", community: { done: true }, remoteOffer: { done: true } } });
  p.shortcuts = shortcutsIn(look);
  if (look.theme) applyStyle(p.settings, look.theme as Parameters<typeof applyStyle>[1]);
  if (look.scheme) applyScheme(p.settings, look.scheme);
  p.layouts.standard = [{ id: "one", name: "Start", fine: true, widgets: cards.map(([kind, x, y, w, h, config]) => ({ ...newWidget(kind), id: `demo-${kind}`, config: { ...newWidget(kind).config, ...config },
    ...(tall ? { x: 0, y: 0, w: 12, h: 6, portrait: { x, y, w, h } } : { x, y, w, h }) })) }];
  if (tall) p.layouts.standard[0].widgets.forEach((w, i) => Object.assign(w, { x: i % 2 * 12, y: Math.floor(i / 2) * 6 }));
  return p;
}

/** The same dashboard with nothing but one card, the own widget or the shortcuts, of so many cells (24 by 12, upright 12 by 24). */
export function cardOf(look: Look, tall: boolean, cols: number, rows: number, id = "demo-custom"): Profile {
  const p = profileOf(look, tall), [page] = p.layouts.standard, card = page.widgets.find((w) => w.id === id)!;
  page.widgets = [Object.assign(card, tall ? { x: 0, y: 0, w: 12, h: 6, portrait: { x: 0, y: 0, w: cols, h: rows } } : { x: 0, y: 0, w: cols, h: rows })];
  return p;
}
/** Where things stand that must not move by themselves. */
export const standing = (page: Page) => page.evaluate(() => Object.fromEntries([".we-title", ".we-card", ".we-search", ".we-list", ".we-done"].map((name) => { const r = document.querySelector(name)?.getBoundingClientRect(); return [name, r && [r.left, r.top, r.width, r.height].map(Math.round).join(" ")]; })));

/** The drawings of the demo programs as the PNG the PC makes of an icon. */
async function pictures(browser: Browser): Promise<Record<string, string>> {
  const context = await browser.newContext(), page = await context.newPage();
  const made = await page.evaluate(async (all) => Object.fromEntries(await Promise.all(all.map(({ id, icon }) => new Promise<[string, string]>((done) => { const picture = new Image(); picture.onload = () => { const canvas = document.createElement("canvas"); canvas.width = canvas.height = 64; canvas.getContext("2d")!.drawImage(picture, 0, 0, 64, 64); done([id, canvas.toDataURL("image/png")]); }; picture.src = icon; })))), demoPrograms.map(({ id, icon }) => ({ id, icon })));
  await context.close();
  return made;
}
/** `shown`: what stands on the dashboard once it is there. `bundle`: the demo PC, when it is another than usual. `more`: the time zone
 * and language of the window, and what has to be done before it opens (another time of day). */
export async function open(browser: Browser, width: number, height: number, look: Look, profile = profileOf(look, height > width), shown = ':is([gs-id="demo-custom"] .cw-block, [gs-id="demo-shortcuts"] .shortcut-button)',
  bundle: Parameters<typeof installShim>[0] = demoBundle(), more: { context?: BrowserContextOptions; before?: (page: Page) => Promise<unknown> } = {}) {
  if (profile.shortcuts.some(({ icon }) => icon?.startsWith("demo:"))) { const drawn = await pictures(browser); for (const one of profile.shortcuts) if (one.icon?.startsWith("demo:")) one.icon = drawn[one.icon.slice(5)]!; }
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: look.scale ?? 1, forcedColors: look.contrast ? "active" : "none", ignoreHTTPSErrors: true, ...more.context });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage(), dist = path.resolve("dist");
  await more.before?.(page);
  await page.route("https://emberdeck.local/**", (route) => {
    const request = new URL(route.request().url()).pathname, file = path.resolve(dist, "." + (request === "/" ? "/index.html" : request));
    return file.startsWith(dist + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.addInitScript((profile) => {
    if (window !== window.top) return;
    const listeners: ((event: { data: unknown }) => void)[] = [];
    Object.assign(window, { savedProfile: profile, chrome: { webview: {
      addEventListener: (_: string, fn: (event: { data: unknown }) => void) => { listeners.push(fn); },
      removeEventListener: (_: string, fn: (event: { data: unknown }) => void) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
      postMessage: ({ id, method, args }: { id: string; method: string; args: unknown }) => queueMicrotask(() => {
        // As when the drive is full: the host answers with a reason.
        if (method === "profile.save" && (window as unknown as { refuseSaves?: boolean }).refuseSaves) { listeners.slice().forEach((fn) => fn({ data: { id, error: "Demo: nicht gespeichert" } })); return; }
        if (method === "profile.save") Object.assign(window, { savedProfile: args });
        const result = method === "init" ? { profile, snapshot: {}, requests: [], notifications: [], version: "test-fixture", app: { version: "test-fixture", touch: true } } : method.endsWith(".list") ? [] : true;
        listeners.slice().forEach((fn) => fn({ data: { id, result } }));
      }),
    } } });
  }, profile);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(installShim, bundle);
  // What the interface catches itself (an error boundary) it tells the host: an error here as well.
  page.on("console", (message) => { if (message.text().startsWith("ui.error ")) errors.push(message.text()); });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const view = (window as unknown as { chrome: { webview: { postMessage(request: { method: string; args?: unknown }): void } } }).chrome.webview, post = view.postMessage;
    view.postMessage = (request) => { if (request.method === "ui.error") console.log("ui.error " + JSON.stringify(request.args)); post(request); };
  });
  await page.goto("https://emberdeck.local/");
  await page.waitForSelector(shown, { state: "attached" });
  await page.waitForTimeout(3600);
  return { page, cdp: await context.newCDPSession(page), errors, close: () => context.close() };
}
export const layer = (page: Page) => page.locator(".we-layer");
export const edit = (page: Page, id = "demo-custom") => page.evaluate((id) => { window.dispatchEvent(new CustomEvent("emberdeck:edit-widget", { detail: { id } })); }, id);
export const area = (page: Page, i: number) => page.locator(".we-areas > button").nth(i).click();
export const part = (page: Page, id: string) => page.locator(`[data-part="${id}"]`).evaluate((el) => { (el as HTMLElement).click(); });
/** A finger, as Windows sends it. `over`: places it goes by on its way. */
export async function hold(cdp: CDPSession, from: [number, number], to: [number, number], over: [number, number][] = []) {
  const at = ([x, y]: [number, number]) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from) });
  await new Promise((done) => setTimeout(done, 340));
  for (const next of [...over, to]) {
    for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at([from[0] + (next[0] - from[0]) * i / 8, from[1] + (next[1] - from[1]) * i / 8]) }); await new Promise((done) => setTimeout(done, 25)); }
    from = next;
  }
  await new Promise((done) => setTimeout(done, 200));
}
export const letGo = (cdp: CDPSession) => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
export const middle = async (page: Page, selector: string): Promise<[number, number]> => { const box = (await page.locator(selector).first().boundingBox())!; return [box.x + box.width / 2, box.y + box.height / 2]; };

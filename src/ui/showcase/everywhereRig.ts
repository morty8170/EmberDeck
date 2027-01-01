// Every place of EmberDeck in the built interface (dist), for everywhere.showcase.ts: contact sheets of a kind beside each other, and
// the check of every place in every size, text size, language and look. The PC in Edge, the engine of WebView2, with the demo host
// (shim.ts); a phone or tablet as its own page with a demo PC behind the socket (phonePages.ts). Invented data only; nothing is started.
//
// One page stays open per look. A place says what it needs (`cards`, `state`), the page loads anew only when that changes.
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { demoBundle, type DemoBundle } from "./demo-data";
import { profileOf } from "./editorRig";
import { DemoPc, openPhone } from "./phonePages";
import { installState, panelEntries, type Entry, type State } from "./panelEntries";
import { installShim } from "./shim";
import { fineUnit } from "../src/gridUnit";
import { setLanguage, t } from "../src/i18n";
import { previewProfile } from "../src/preview/previewHost";
import { newWidget, widgetCatalog } from "../src/profile";
import type { DeviceLayout, Page as DeckPage, Profile, Shortcut, Snapshot, WidgetConfig, WidgetKind } from "../src/types";

export type Lang = "de" | "en";
export type Theme = "classic" | "glass" | "light";
export interface Look { lang: Lang; text: number; theme: Theme }
export const lookName = ({ lang, text, theme }: Look) => `${theme}-${lang}-${Math.round(text * 100)}`;

/** One card: its label in panelEntries.ts ("weather", "weather:none") or a kind, with a size of its own in cells of 24 by 12. */
export type Card = string | { is: string; w?: number; h?: number; config?: WidgetConfig };
/** What the page must show for a place. Two places with the same scene share the page. */
export interface Scene {
  cards?: Card[];
  state?: State;
  settings?: Partial<Profile["settings"]>;
  /** A copy of the profile changed at the end. */
  profile?: (profile: Profile) => void;
  /** The demo PC changed at the end. */
  bundle?: (bundle: DemoBundle & Record<string, any>) => void;
  /** On a phone or tablet: what the device may do and see. */
  rights?: Partial<ConstructorParameters<typeof DemoPc>[3]>;
}

/** Every English word of the program, also those that load with their part: the steps press buttons by name. */
export const everyWord = async () => { for (const file of readdirSync(path.resolve("src/locales"))) await import(`../src/locales/${file.replace(/\.ts$/, "")}`); };
const { version } = JSON.parse(readFileSync(path.resolve("package.json"), "utf8")) as { version: string };
const listed = new Map<Lang, Map<string, Entry>>();
export function entriesOf(lang: Lang) {
  if (!listed.has(lang)) listed.set(lang, new Map(panelEntries(demoBundle(), lang).map((entry) => [entry.label, entry])));
  return listed.get(lang)!;
}
/** Cards packed on pages of 24 by 12, each with its usual size. */
export function pagesOf(cards: readonly Card[], lang: Lang): DeckPage[] {
  const pages: DeckPage[] = [];
  cards.forEach((card, index) => {
    const { is, config, ...size } = typeof card === "string" ? { is: card } as Exclude<Card, string> : card, entry = entriesOf(lang).get(is), kind = (entry?.kind ?? is) as WidgetKind, usual = widgetCatalog[kind];
    const w = size.w ?? usual.w * fineUnit.factor, h = size.h ?? usual.h * fineUnit.factor;
    for (let i = 0; ; i++) {
      const page = pages[i] ??= { id: `every-${i + 1}`, name: `${lang === "de" ? "Seite" : "Page"} ${i + 1}`, fine: true, widgets: [] };
      const place = free(page, w, h);
      if (!place) continue;
      page.widgets.push({ ...newWidget(kind), id: `every-${index}-${kind}`, ...place, config: structuredClone({ ...(entry ? entry.config : newWidget(kind).config), ...config }) });
      break;
    }
  });
  return pages;
}
function free(page: DeckPage, w: number, h: number) {
  for (let y = 0; y + h <= 12; y++) for (let x = 0; x + w <= 24; x++)
    if (!page.widgets.some((o) => x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h)) return { x, y, w, h };
  return null;
}
/** The states of the scene's cards, together: later ones win. */
function stateOf(scene: Scene, lang: Lang, pages: DeckPage[]): State {
  const all: State = { answers: {}, fails: [], patch: {} }, widgets = pages.flatMap((page) => page.widgets);
  const add = (more?: State) => {
    if (!more) return;
    Object.assign(all.answers!, more.answers); Object.assign(all.patch!, more.patch); all.fails!.push(...more.fails ?? []);
    if (more.notifications) all.notifications = more.notifications;
    if (more.requests) all.requests = more.requests;
    if (more.demo) all.demo = { ...all.demo, ...more.demo };
  };
  (scene.cards ?? []).forEach((card, index) => {
    const entry = entriesOf(lang).get(typeof card === "string" ? card : card.is);
    add(entry?.state?.(widgets.filter((widget) => widget.id.startsWith(`every-${index}-`)).map((widget) => widget.id)));
  });
  add(scene.state);
  return all;
}
const shortcutsOf = (lang: Lang): Shortcut[] => ([["Browser", "url", "https://example.com"], [lang === "de" ? "Projekte" : "Projects", "folder", "C:\\Demo"], [lang === "de" ? "Musik" : "Music", "app", "C:\\Demo\\player.exe"], [lang === "de" ? "Spiele" : "Games", "folder", "C:\\Demo\\games"], ["Editor", "app", "C:\\Demo\\editor.exe"], [lang === "de" ? "Rechner" : "Calculator", "app", "C:\\Demo\\calc.exe"]] as const)
  .map(([label, type, target], i) => ({ id: `every-shortcut-${i}`, label, type, target }));
function profileFor(look: Look, scene: Scene): Profile {
  const p = profileOf({ lang: look.lang, text: look.text, design: look.theme === "glass" ? "glass" : "classic", scheme: look.theme === "light" ? "light" : undefined }, false);
  p.shortcuts = shortcutsOf(look.lang);
  p.settings.claudeLimitsAuto = true;
  p.settings.onboarding = { ...p.settings.onboarding, seenVersion: version } as typeof p.settings.onboarding;
  p.settings.dockItems = ["views", "audio", "agents", "notifications", "settings", "hardware", "shortcuts"];
  Object.assign(p.settings, scene.settings);
  p.layouts.standard = pagesOf(scene.cards ?? ["clock", "media", "shortcuts", "sensors", "controls"], look.lang);
  scene.profile?.(p);
  return p;
}
const bundleFor = (scene: Scene) => { const bundle = demoBundle() as DemoBundle & Record<string, any>; scene.bundle?.(bundle); return bundle; };
/** Two functions with the same words may hold different values, so each counts as one of its own. */
const known = new Map<unknown, number>();
const said = (scene: Scene) => JSON.stringify(scene, (_, value) => (typeof value === "function" ? `#${known.get(value) ?? known.set(value, known.size).size}` : value));

/** What a place's steps can do, on the PC and on a phone or tablet. */
export interface Desk {
  page: Page;
  look: Look;
  errors: string[];
  /** Shows this scene, freshly loaded only if another was there. */
  show(scene: Scene): Promise<void>;
  size(width: number, height: number): Promise<void>;
  /** Presses what this selector finds (the first one seen), or a button by its German name. */
  press(target: string | { name: string }, within?: string): Promise<void>;
  /** Everything that lies over the page is closed again. */
  leave(): Promise<void>;
  close(): Promise<void>;
}

const pressOn = async (page: Page, target: string | { name: string }, within = "body") => {
  const wanted = typeof target === "string" ? target : JSON.stringify([t(target.name), target.name]);
  const done = await page.waitForFunction(({ wanted, within, named }) => {
    const root = [...document.querySelectorAll<HTMLElement>(within)].filter((el) => el.checkVisibility()).at(-1);
    if (!root) return false;
    const all = named ? [...root.querySelectorAll<HTMLElement>("button, a[href], [role=button], summary, [role=tab]")].filter((el) => {
      const says = (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
      return (JSON.parse(wanted) as string[]).some((name) => says === name || says.startsWith(`${name} `) || says.startsWith(`${name}:`) || says.startsWith(`${name},`));
    }) : [...root.querySelectorAll<HTMLElement>(wanted)];
    const el = all.find((one) => one.checkVisibility()) ?? all[0];
    if (!el) return false;
    // As a finger does: some controls act on the pointer, others on the click.
    const r = el.getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, buttons: 1 };
    el.dispatchEvent(new PointerEvent("pointerdown", at)); el.dispatchEvent(new PointerEvent("pointerup", { ...at, buttons: 0 }));
    el.click();
    return true;
  }, { wanted, within, named: typeof target !== "string" }, { timeout: 6000 });
  await done.dispose();
  await page.waitForTimeout(220);
};
/** Overlays by their own way out, as long as there is one. */
const leaveAll = async (page: Page) => {
  for (let i = 0; i < 6; i++) {
    const open = await page.evaluate(() => !!document.querySelector("[role=dialog], [role=alertdialog], .remote-sheet, .we-layer"));
    if (!open) return;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(160);
  }
};

/** The PC's page. */
export async function openDesk(browser: Browser, look: Look, [width, height]: [number, number] = [1280, 800]): Promise<Desk> {
  setLanguage(look.lang);
  const context = await browser.newContext({ viewport: { width, height }, locale: look.lang === "de" ? "de-DE" : "en-US", timezoneId: "Europe/Berlin" }), page = await context.newPage(), dist = path.resolve("dist"), errors: string[] = [];
  context.setDefaultTimeout(12_000);
  let shown = "", next: { profile: Profile; bundle: DemoBundle; state: State } | null = null;
  await page.route("https://emberdeck.local/**", (route) => {
    const request = new URL(route.request().url()).pathname, file = path.resolve(dist, "." + (request === "/" ? "/index.html" : request));
    if (request === "/nothing") return route.fulfill({ contentType: "text/html", body: "" });
    return file.startsWith(dist + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.text().startsWith("ui.error ")) errors.push(message.text().slice(0, 600)); });
  await page.addInitScript({ content: `(() => {
    if (window !== window.top || location.pathname === "/nothing") return;
    const { profile, bundle, state } = JSON.parse(sessionStorage.getItem("everywhere") ?? "{}"), listeners = [];
    sessionStorage.setItem("panelfit-state", JSON.stringify(state ?? {}));
    Object.assign(window, { savedProfile: profile, chrome: { webview: {
      addEventListener: (_, fn) => { listeners.push(fn); }, removeEventListener: (_, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
      postMessage: ({ id, method, args }) => queueMicrotask(() => {
        if (method === "ui.error") console.log("ui.error " + JSON.stringify(args));
        if (method === "profile.save") window.savedProfile = args;
        const result = method === "init" ? { profile, snapshot: {}, requests: [], notifications: [], version: "${version}", app: { version: "${version}", touch: true } } : method === "profiles.list" ? { active: "default", items: [{ id: "default", name: "Standard" }, { id: "evening", name: "Abend" }] } : method.endsWith(".list") ? [] : true;
        listeners.slice().forEach((fn) => fn({ data: { id, result } }));
      }),
    } } });
    (${installShim.toString()})(bundle);
    (${installState.toString()})();
    // What the host tells by itself ("everywhereTell" in the places' steps).
    const web = window.chrome.webview, listen = web.addEventListener.bind(web), heard = [];
    web.addEventListener = (type, fn) => { heard.push(fn); listen(type, fn); };
    window.everywhereTell = (data) => heard.forEach((fn) => fn({ data }));
  })();` });
  await page.goto("https://emberdeck.local/nothing");
  const desk: Desk = {
    page, look, errors,
    async show(scene) {
      const name = said(scene);
      if (name === shown) return;
      const profile = profileFor(look, scene), state = stateOf(scene, look.lang, profile.layouts.standard);
      next = { profile, bundle: bundleFor(scene), state };
      await page.evaluate((all) => sessionStorage.setItem("everywhere", all), JSON.stringify(next));
      await page.goto("https://emberdeck.local/");
      await page.waitForSelector(".deck-dock, .setup, .recovery, [role=dialog]", { state: "attached" });
      await page.evaluate((demo) => { for (const [key, value] of Object.entries(demo)) (window as any)[`__showcase${key}`]?.(value); }, state.demo ?? {});
      await page.waitForTimeout(900);
      shown = name;
    },
    async size(w, h) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(320); },
    press: (target, within) => pressOn(page, target, within),
    async leave() { await leaveAll(page); },
    close: () => context.close(),
  };
  return desk;
}

/** A phone or tablet: its own page, with the scene's cards on it. */
export async function openHand(browser: Browser, look: Look, [width, height]: [number, number]): Promise<Desk> {
  setLanguage(look.lang);
  let context: BrowserContext | null = null, page: Page | null = null, shown = "", now: [number, number] = [width, height];
  const errors: string[] = [];
  const desk: Desk = {
    get page() { if (!page) throw new Error("Nothing is shown yet."); return page; }, look, errors,
    async show(scene) {
      const name = said(scene) + (Math.min(...now) < 600 ? "phone" : "tablet");
      if (name === shown) return;
      const old = context;
      context = page = null; shown = "";
      await old?.close();
      const p = profileFor(look, scene), form = Math.min(...now) < 600 ? "phone" as const : "tablet" as const, pages = handPages(scene.cards ?? ["clock", "media"], look.lang, form), state = stateOf(scene, look.lang, pages);
      const layout: DeviceLayout = { id: "demo-phone-page", name: "Demo", form, mode: "custom", hidden: [], autoViews: true, orientation: "auto", standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false }, columns: 12, seenPanelWidgets: [], fontScale: (form === "phone" ? .9 : 1), pages };
      p.deviceLayouts = [layout];
      scene.profile?.(p);
      const bundle = bundleFor(scene), snapshot = { ...bundle.snapshot, storage: bundle.features.storage, batteries: bundle.features.batteries, powerPlan: bundle.features.powerPlan, ...state.patch } as unknown as Snapshot;
      const pc = new DemoPc(version, { ...bundle, snapshot: snapshot as unknown as DemoBundle["snapshot"] }, previewProfile(p, layout.id), { ...scene.rights,
        answers: { ...deviceAnswers(bundle), ...(state.notifications && { "notifications.list": () => state.notifications }), ...Object.fromEntries(Object.entries(state.answers ?? {}).map(([method, result]) => [method, () => result])), ...scene.rights?.answers } });
      ({ page, context } = await openPhone(browser, pc, { as: "android", language: look.lang, timeZone: "Europe/Berlin", size: now, scale: 1 }));
      context.setDefaultTimeout(12_000);
      page.on("pageerror", (error) => errors.push(error.message));
      await page.waitForSelector(".dashboard, .pair-screen, .boot", { state: "attached" });
      await page.waitForTimeout(1100);
      shown = name;
    },
    async size(w, h) {
      const turned = (Math.min(w, h) < 600) !== (Math.min(...now) < 600);
      now = [w, h];
      if (turned) shown = "";
      if (page && !turned) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(260); }
    },
    press: (target, within) => pressOn(desk.page, target, within),
    async leave() { if (page) await leaveAll(page); },
    async close() { await context?.close(); },
  };
  return desk;
}
/** Cards for a device: in pairs on pages of 12 columns by 12 rows, both ways of holding it. */
export function handPages(cards: readonly Card[], lang: Lang, form: "phone" | "tablet"): DeckPage[] {
  const pages = pagesOf(cards, lang), widgets = pages.flatMap((page) => page.widgets), per = form === "phone" ? 4 : 6;
  return Array.from({ length: Math.ceil(widgets.length / per) }, (_, i) => {
    const mine = widgets.slice(i * per, i * per + per), rows = form === "phone" ? 2 : 3, tall = 12 / rows;
    return { id: `hand-${i + 1}`, name: `${lang === "de" ? "Seite" : "Page"} ${i + 1}`, widgets: mine.map((widget, k) => ({ ...widget, x: k % 2 * 6, y: Math.floor(k / 2) * (6 / rows), w: 6, h: 6 / rows, portrait: { x: k % 2 * 3, y: Math.floor(k / 2) * tall, w: 3, h: tall } })) };
  });
}
/** What the demo PC of the phone pages does not answer by itself (phonePages.ts), from the same demo data. */
function deviceAnswers(bundle: DemoBundle & Record<string, any>): Record<string, (args: Record<string, any>) => unknown> {
  return {
    "windows.list": () => bundle.windows, "feeds.read": () => bundle.features.feeds, "markets.quotes": () => bundle.features.quotes, "github.repos": () => bundle.features.github, "photos.list": () => bundle.features.photos,
    "github.details": ({ part }) => ({ items: part === "runs" ? bundle.githubRuns : [] }), "timer.read": () => ({ now: Date.now(), timers: {} }), "power.plans": () => bundle.features.powerPlan,
    "media.apps": () => [{ id: "demo-player", name: "Demo-Player", icon: null, running: true }], "media.players": () => ({ players: bundle.players }), "agents.requests": () => [], "agents.activity": () => ({ since: new Date().toISOString(), spans: [] }),
    "discord.members": ({ ids }) => ({ channels: Object.fromEntries((ids as string[]).map((id) => [id, bundle.discordRooms[id] ?? null])) }), "integrations.status": () => ({ github: null, markets: {}, steam: { key: true }, spotify: { connected: false } }),
  };
}

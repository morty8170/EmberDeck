// Drives the "Phone & Tablet" window of the REAL EmberDeck host for studio.showcase.ts: its own empty --data-dir (anything
// else is refused), the invented demo data of shim.ts, invented phones and tablets, and layouts made with the interface's
// own layout core. Nothing here comes from a real profile, and nothing done in the window reaches a device.
import { chromium, type Browser, type CDPSession, type Frame, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { installShim } from "./shim";
import { demoBundle, demoScreens } from "./demo-data";
import { installStudioProbe, type StudioProbe, type Unwanted } from "./studioProbe";
import { defaultProfile, profileSchema } from "../src/profile";
import { allCapabilities, applyPreset, presetById } from "../src/onboarding/presets";
import { applyScheme } from "../src/themes";
import { setLanguage, t, tIn } from "../src/i18n";
import { addWidget, letPageFollow, newPage } from "../src/devices/layout/model";
import type { PresetId } from "../src/devices/layout/sizes";
import { usualSide, type Form, type PageSet, type Side } from "../src/devices/layout/types";
import type { DeviceLayout, Page as DeckPage, Profile, WidgetConfig, WidgetKind } from "../src/types";

export type Language = "de" | "en";
export type Usage = "devices" | "both" | "panel";
export interface Look { design: "classic" | "glass"; scheme: "dark" | "light"; text: 1 | 1.4 }
export const lookName = (look: Look) => `${look.design}-${look.scheme}-${look.text}`;

/* ---------- invented devices ---------- */
export interface DemoDevice { id: string; name: string; form: Form; viewport: { w: number; h: number; dpr: number; platform?: string; screen?: unknown }; connected: boolean; layoutId: string | null; [more: string]: unknown }
const scopes = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"];
const device = (id: string, name: string, form: Form, w: number, h: number, more: Partial<DemoDevice> = {}): DemoDevice => ({
  id, name, form, viewport: { w, h, dpr: 2 }, connected: true, layoutId: null, tier: "launch", scopes, haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true,
  secure: false, lastClient: null, pairedAt: new Date(Date.now() - 12 * 86_400_000).toISOString(), lastSeen: new Date(Date.now() - 60_000).toISOString(), ...more,
});
export const demoPhone = (more: Partial<DemoDevice> = {}) => device("studio-phone", "Demo-iPhone", "phone", 393, 852, { viewport: demoScreens.iphone, ...more });
/** (A tablet reports its size as it is held: turned.) */
export const demoTablet = (more: Partial<DemoDevice> = {}) => device("studio-tablet", "Demo-iPad", "tablet", 1180, 820, { viewport: demoScreens.ipad, ...more });
/** Eight devices: short and long names, both forms, connected and not. */
export const eightDevices = (lang: Language): DemoDevice[] => [
  demoPhone(), demoTablet(), device("studio-3", "Demo-Pixel", "phone", 412, 915, { viewport: demoScreens.pixel, secure: true, lastClient: "app 1.0.0 · WebView 140" }),
  device("studio-4", lang === "de" ? "Tablet in der Küche" : "Kitchen tablet", "tablet", 1280, 800, { connected: false }), device("studio-5", lang === "de" ? "Altes Handy am Schreibtisch" : "Old phone on the desk", "phone", 360, 800),
  device("studio-6", "Demo-S24", "phone", 384, 832, { connected: false }), device("studio-7", lang === "de" ? "Wohnzimmer" : "Living room", "tablet", 1376, 1032), device("studio-8", "Demo-Fold", "phone", 430, 932),
];

/* ---------- invented layouts ---------- */
const demoConfig = (kind: WidgetKind, lang: Language): WidgetConfig | undefined => {
  const de = lang === "de";
  switch (kind) {
    case "homecontrols": return { haEntities: ["light.desk", "light.ceiling", "switch.fan", "scene.evening"] };
    case "notes": return { notes: [{ id: "qa-n1", title: de ? "Einkauf" : "Shopping", text: de ? "Milch, Brot, Kaffee und Äpfel" : "Milk, bread, coffee and apples" }] };
    case "checklist": return { lists: [{ id: "qa-l1", title: de ? "Heute" : "Today", items: [{ id: "qa-i1", text: de ? "Pflanzen gießen" : "Water the plants", done: true }, { id: "qa-i2", text: de ? "Paket abholen" : "Pick up the parcel", done: false }] }] };
    default: return undefined;
  }
};
type PagePlan = readonly [name: string, widgets: readonly (readonly [WidgetKind, PresetId])[], follow?: DeckPage["follow"] | "hand", full?: "full"];
/** Pages made as a person would make them: one widget after the other, each into the first gap. "full": then small ones
 * until nothing fits any more. */
export function pagesOf(form: Form, lang: Language, plan: readonly PagePlan[]): DeckPage[] {
  let set: PageSet = { form, pages: plan.map(([name], i) => ({ ...newPage(i, false), name })) };
  plan.forEach(([, widgets, follow, full], index) => {
    const add = (kind: WidgetKind, preset: PresetId) => {
      const added = addWidget(set, index, { kind, preset, config: demoConfig(kind, lang) }, usualSide(form));
      if (added?.page !== index) return false;
      set = added.set;
      return true;
    };
    for (const [kind, preset] of widgets) if (!add(kind, preset)) throw new Error(`The demo page ${index + 1} has no room for ${kind}.`);
    if (full) for (const kind of ["clock", "timer", "micmute"] as const) for (let n = 0; n < 40 && add(kind, "small"); n++);
    if (follow === "hand") set = { ...set, pages: set.pages.map((page, i) => { if (i !== index) return page; const { follow: _follow, ...rest } = page; return rest; }) };
    else if (follow && follow !== "both") set = letPageFollow(set, index, follow) ?? set;
  });
  return set.pages as DeckPage[];
}
export const phonePages = (lang: Language) => pagesOf("phone", lang, [
  ["Start", [["clock", "medium"], ["weather", "medium"], ["notifications", "medium"], ["media", "medium"]], "landscape"],
  [lang === "de" ? "Zuhause" : "Home", [["homecontrols", "medium"], ["timer", "medium"], ["volume", "medium"]], "hand"],
  [lang === "de" ? "Leistung" : "Performance", [["sensors", "medium"], ["network", "medium"], ["storage", "medium"]], "both"],
  [lang === "de" ? "Notizen" : "Notes", [["notes", "medium"], ["checklist", "medium"]], "both"],
  [lang === "de" ? "Alles auf einmal" : "Everything at once", [["weather", "small"]], "both", "full"],
]);
export const tabletPages = (lang: Language) => pagesOf("tablet", lang, [
  ["Start", [["clock", "medium"], ["weather", "medium"], ["media", "medium"], ["notifications", "small"]], "portrait"],
  [lang === "de" ? "Zuhause" : "Home", [["homecontrols", "medium"], ["news", "medium"]], "both"],
]);
export const ownLayout = (form: Form, pages: DeckPage[], more: Partial<DeviceLayout> = {}): DeviceLayout =>
  ({ id: `studio-layout-${form}`, name: form === "phone" ? "Demo-iPhone" : "Demo-iPad", form, mode: "custom", hidden: [], pages, seenPanelWidgets: [], ...more });

/* ---------- words that must not be there ---------- */
/** Names that are the same in both languages, though another text of a catalogue reads like them ("Glas", a card's surface). */
const sameInBoth = ["Classic", "Glass"];
const lettersOf = (text: string) => text.replace(/\{[a-zA-Z]+\}/g, " ").split(/[^\p{L}]+/u).map((word) => word.toLowerCase()).filter((word) => word.length > 1);
/** The interface's own catalogues (every src/locales/en*.ts), German to English. */
export async function catalogue(): Promise<ReadonlyMap<string, string>> {
  const folder = path.resolve("src/locales"), catalog = new Map<string, string>();
  for (const file of await fs.readdir(folder)) {
    if (!/^en.*\.ts$/.test(file)) continue;
    for (const texts of Object.values(await import(pathToFileURL(path.join(folder, file)).href) as Record<string, unknown>))
      // ("Bedienung@device": the English for one place only, see tIn in src/i18n.ts.)
      if (texts && typeof texts === "object") for (const [german, english] of Object.entries(texts)) if (typeof english === "string") catalog.set(german, english);
  }
  return catalog;
}
/** What the demo data calls its lamps, sensors, files and people, long names first. */
const namesIn = (value: unknown, key = ""): string[] => (typeof value === "string" ? (/^(name|group|title)$/.test(key) && value.length > 2 ? [value] : [])
  : value && typeof value === "object" ? Object.entries(value).flatMap(([k, inner]) => namesIn(inner, Array.isArray(value) ? key : k)) : []);
/** Texts of the other language, and words only that one has. */
export function unwantedWords(lang: Language, catalog: ReadonlyMap<string, string>): Unwanted {
  const pairs = [...catalog].map(([german, english]) => ({ de: german.replace(/@[\w-]+$/, ""), en: english })), other = lang === "de" ? "en" : "de";
  const mine = new Set(pairs.flatMap((pair) => lettersOf(pair[lang]))), own = new Set(pairs.map((pair) => pair[lang]));
  return {
    old: lang === "de" ? ["Geräte & Layouts", "Gerätezentrale", "Layout verwenden", "Testgrößen"] : ["Devices & layouts", "Device center", "Device centre", "Use layout", "Test sizes"],
    texts: pairs.map((pair) => pair[other]).filter((text) => !/\{[a-zA-Z]+\}/.test(text) && !own.has(text) && !sameInBoth.includes(text)),
    words: [...new Set(pairs.flatMap((pair) => lettersOf(pair[other])))].filter((word) => word.length > 2 && !mine.has(word) && !sameInBoth.some((name) => name.toLowerCase() === word)),
    names: [...new Set(namesIn(demoBundle()))].sort((a, b) => b.length - a.length),
  };
}

/* ---------- the window ---------- */
export interface Setup {
  look: Look;
  usage: Usage;
  devices: DemoDevice[];
  layouts?: DeviceLayout[];
  tweak?: (profile: Profile) => void;
}

export async function connectStudio(port: string, lang: Language) {
  // The profile's own texts (a template's page names) are made in this language too.
  setLanguage(lang);
  const browser: Browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  let found: Page | undefined;
  for (let i = 0; i < 80 && !found; i++) {
    found = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/"));
    if (!found) await new Promise((r) => setTimeout(r, 250));
  }
  if (!found) throw new Error("EmberDeck page not found on the DevTools port.");
  const page = found, cdp: CDPSession = await page.context().newCDPSession(page);
  const native = <T = any>(method: string, args: unknown = {}): Promise<T> => page.evaluate(({ method, args }) => new Promise<any>((resolve, reject) => {
    const bridge = (window as any).chrome.webview, id = crypto.randomUUID(), timer = setTimeout(() => reject(new Error(`native ${method} timed out`)), 30_000);
    const listener = (e: MessageEvent) => { if (e.data?.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method, args });
  }), { method, args }) as Promise<T>;
  // Safety first: this must be a host with its own empty data folder. A reload drops a shim of an earlier connection, so
  // the answer comes from the host itself.
  await page.reload();
  await page.waitForLoadState("domcontentloaded");
  if (await page.evaluate(() => Boolean((window as any).__showcase))) throw new Error("An earlier shim is still active; restart the host.");
  const info = await native<{ app?: { isolated?: boolean; version?: string } }>("init");
  if (!info.app?.isolated) throw new Error("Refusing to run against a host that uses the real profile.");
  const version = info.app.version ?? "";
  await page.context().addInitScript(installShim, demoBundle());
  // The devices of this run are there from the first answer on, not a moment after it.
  await page.context().addInitScript(() => {
    if (window.top !== window) return;
    const patch = localStorage.getItem("studio-check-remote");
    if (patch) (window as any).__showcaseSetRemote?.(JSON.parse(patch));
  });
  const catalog = await catalogue();
  await page.context().addInitScript(installStudioProbe, unwantedWords(lang, catalog));

  /** Errors of the page and of the device's page in its frame since the last look. */
  let errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${e.name}: ${e.message}`.slice(0, 400)));
  page.on("console", (m) => { if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico")) errors.push(`${m.text().replace(/; visit https:\S+ for the full message or use [^\n]*/, "").slice(0, 700)}${/Failed to load/.test(m.text()) ? ` ${m.location().url.slice(0, 120)}` : ""}`); });

  const probe = <K extends keyof StudioProbe>(name: K, ...args: Parameters<StudioProbe[K]>): Promise<Awaited<ReturnType<StudioProbe[K]>>> =>
    page.evaluate(({ name, args }) => (window as any).__studio[name](...args), { name, args: args as unknown[] }) as Promise<Awaited<ReturnType<StudioProbe[K]>>>;
  const profileNow = async () => (await native<{ profile: Profile }>("init")).profile;
  const studio = page.locator(".phone-studio");
  let size = { width: 0, height: 0 };

  const rig = {
    browser, page, cdp, native, probe, profileNow, version, lang, studio,
    size: () => size,
    /** A German text of the interface as this run's window says it ("Bedienung@device": the one for that place). */
    say(german: string): string {
      const [text, place] = german.split(/@(?=[\w-]+$)/);
      if (lang !== "de" && !catalog.has(german)) throw new Error(`No English for "${german}".`);
      return place ? tIn(place, text) : t(text);
    },
    takeErrors: () => { const now = errors; errors = []; return now; },
    async viewport(width: number, height: number) {
      size = { width, height };
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    },
    /** The demo profile of a run: the "Balanced" template on the PC, calm and without any offer or tour. */
    profile({ look, layouts, tweak }: Pick<Setup, "look" | "layouts" | "tweak">): Profile {
      const p = applyPreset(defaultProfile(), presetById("balanced")!, allCapabilities(), "replace");
      p.settings.language = lang;
      p.settings.weather = { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" };
      p.settings.autoMode = false;
      p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: version, community: { done: true } };
      p.settings.schema = profileSchema;
      p.settings.reducedMotion = false;
      p.settings.interfaceDesign = look.design;
      p.settings.fontScale = look.text;
      applyScheme(p.settings, look.scheme);
      if (layouts) p.deviceLayouts = structuredClone(layouts);
      tweak?.(p);
      return p;
    },
    /** Starts the interface anew with this profile, these devices and this usage, and opens the window. */
    async use(setup: Setup) {
      // (Loading puts a profile into its present form: it is the same one when it has the same pages and widgets.)
      const idsOf = (p: Profile) => JSON.stringify([p.layouts.standard, ...(p.deviceLayouts ?? []).map((l) => l.pages ?? [])].map((pages) => pages.map((page) => page.widgets.map((w) => w.id))));
      const profile = rig.profile(setup), pages = idsOf(profile);
      // The window begins with the device seen last: here always the first one of the list.
      const now = Date.now(), devices = setup.devices.map((device, i) => ({ ...device, lastSeen: new Date(now - 60_000 - i * 1000).toISOString() }));
      await page.evaluate(({ patch, usage }) => { localStorage.setItem("studio-check-remote", patch); localStorage.setItem("emberdeck-remote-usage", usage); },
        { patch: JSON.stringify({ usage: setup.usage, devices, grantsRaised: null }), usage: setup.usage });
      for (let attempt = 0; ; attempt++) {
        // A change of the interface is written 450 ms after it; it must not come after this profile.
        await page.waitForTimeout(attempt ? 1200 : 550);
        await native("profile.save", profile);
        await page.reload();
        await page.waitForFunction(() => Boolean((window as any).__studio) && !!document.querySelector(".workspace"), undefined, { timeout: 30_000 });
        const saved = await profileNow();
        if (idsOf(saved) === pages && saved.settings.interfaceDesign === setup.look.design && saved.settings.fontScale === setup.look.text) break;
        if (attempt === 3) throw new Error("The demo profile could not be applied.");
      }
      if (setup.usage !== "devices") await rig.open();
      await studio.waitFor({ timeout: 30_000 });
      if (setup.devices.length) await page.locator(".st-device").first().waitFor({ timeout: 15_000 });
      await rig.drawn();
      return profile;
    },
    /** Opens the window as its dialog (usage "both" and "panel"). */
    open: () => page.evaluate(() => { window.dispatchEvent(new CustomEvent("emberdeck:open-device-center")); }),
    /** The device's page has started and stands still. */
    async drawn() {
      await page.waitForFunction(() => !!document.querySelector(".preview-device") && !document.querySelector(".preview-device[data-loading]"), undefined, { timeout: 30_000 });
      return probe("settled", 6000);
    },
    /** Changes the invented devices while the window is open, as the host would say it. */
    remote: (patch: Record<string, unknown>) => page.evaluate((p) => { (window as any).__showcaseSetRemote(p); }, patch),
    /** Presses a button without the pointer, so nothing in a picture looks hovered. */
    press: (selector: string, index = 0) => page.locator(selector).nth(index).evaluate((el: HTMLElement) => { el.click(); }),
    async choose(index: number) {
      const click = (el: HTMLElement) => { el.click(); }, list = page.locator("button.st-device-list");
      if (await list.count()) {
        // No room for all of them beside each other: one button with a list.
        await list.evaluate(click);
        const entry = page.locator(".st-menu-device").nth(index);
        await entry.waitFor({ timeout: 3000 });
        await entry.evaluate(click);
        await rig.drawn();
        return;
      }
      const tab = page.locator(".st-device").nth(index);
      if ((await tab.getAttribute("aria-pressed")) !== "true") { await tab.evaluate((el: HTMLElement) => { el.click(); }); await rig.drawn(); }
    },
    async turn(side: Side) {
      const button = page.locator(".st-side-switch [role=radio]").nth(side === "portrait" ? 0 : 1);
      if ((await button.getAttribute("aria-checked")) !== "true") { await button.evaluate((el: HTMLElement) => { el.click(); }); await probe("settled"); }
    },
    async half(half: "design" | "settings") {
      const button = page.locator(".st-halves [role=radio]").nth(half === "design" ? 0 : 1);
      if ((await button.getAttribute("aria-checked")) !== "true") { await button.evaluate((el: HTMLElement) => { el.click(); }); await probe("settled"); }
    },
    /** A real click of the mouse, which then leaves the window. */
    async tap(x: number, y: number) {
      const at = { x, y, button: "left" as const, clickCount: 1 };
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
    },
    leave: () => cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }),
    /** A real click in the middle of a control. */
    async tapOn(selector: string, index = 0) {
      const box = await page.locator(selector).nth(index).boundingBox();
      if (!box) throw new Error(`Nothing to click: ${selector} (${index}).`);
      await rig.tap(box.x + box.width / 2, box.y + box.height / 2);
    },
    /** Chooses a card on the stage with a click on it; false: nothing is chosen then. */
    async chooseCard(kind?: string): Promise<boolean> {
      const cards = (await probe("board"))?.cards ?? [], card = cards.find((c) => c.kind === kind) ?? cards[0];
      if (!card) return false;
      await rig.tap(card.x + card.w / 2, card.y + card.h / 2);
      await rig.leave();
      return page.locator(".st-card").waitFor({ timeout: 700 }).then(() => true, () => false);
    },
    /** The device's own page on the stage (the still pictures are drawn by a second one, out of sight). */
    async frame(): Promise<Frame> {
      const own = await (await page.locator(".st-stage .preview-device iframe").elementHandle({ timeout: 5000 }))?.contentFrame();
      if (!own) throw new Error("The device's page is not on the stage.");
      return own;
    },
    /** The window as it is now, or one part of it (base64). */
    picture: async (format: "webp" | "png" = "webp", part?: { x: number; y: number; width: number; height: number }) =>
      (await cdp.send("Page.captureScreenshot", { format, ...(format === "webp" ? { quality: 88 } : {}), optimizeForSpeed: true, clip: { x: 0, y: 0, ...size, ...part, scale: 1 } })).data,
    async close() { await cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => undefined); await browser.close(); },
  };
  return rig;
}
export type StudioRig = Awaited<ReturnType<typeof connectStudio>>;

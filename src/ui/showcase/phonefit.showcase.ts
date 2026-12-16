// Phone fit (lane L4, A3/E8): every widget on the phone and tablet page must fit its card at every size – never cut off,
// never scrolling inside the card. The REAL phone page (remote.html#preview, the device centre's preview role) runs in a
// frame of the REAL EmberDeck host (isolated --data-dir) with the invented demo data of shim.ts; this file is the
// frame's host, as preview/previewHost.ts is for the device centre: it answers "init" with a profile holding one device
// layout, the demo state cut to the device's data areas (previewScopeKeys), the device's rights ({t:"scopes"}) and the
// read commands a device may send (previewReads, answered by the shim). Nothing is ever taken from the real profile.
//
// Matrix (Task 4.1): the preview sizes of preview/deviceSizes.ts plus 360 × 800, 412 × 915, 375 × 667, 393 × 852 and
// 800 × 1280, each upright and turned, as the app's full screen and in a browser with its bars (56 px less upright,
// 80 px less turned), plus the smallest case of the review (a phone turned in a browser, 640 × 300); the layout's text
// size 0.7, 0.9, 1.0 and 1.4. Layouts: every template page as an automatic layout (all rights), and the widget matrix –
// every widget kind of the catalogue (and the sleep timer) at its smallest size on a phone and in two typical sizes,
// once on a device that may only look ("Nur ansehen": placeholders) and once with every right.
// Findings: content larger than its card, ANY element scrolling inside a card, text cut off (its box outside the card or
// outside a box that clips it, an ellipsis or line-clamp box lower than its line, a -webkit-line-clamp without the full
// text as tooltip or name), a card outside the
// screen, the page scrolling, a widget the page could not show ("passt nicht"), and a card's main text hidden although
// the card is large enough (media title, Discord channel, the placeholder's name), and a card whose level keeps
// switching after the page settled (it would flicker; flicker()). Results:
// artifacts/qa/phonefit-<lang>/report.json, summary.txt and a picture per case with findings (capped); the run fails on
// findings. Run: scripts/showcase/Test-Fit.ps1 -Target phone (-Quick: fewer sizes and text sizes 1.0 and 1.4).
// The preview's own lists (previewHost.ts) reach modules that use Vite's declarations.
/// <reference path="../src/vite-env.d.ts" />
import { test, chromium, type Browser, type CDPSession, type Frame, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { installShim } from "./shim";
import { demoBundle } from "./demo-data";
import { defaultProfile, newWidget, profileSchema, widgetCatalog } from "../src/profile";
import * as layouts from "../src/deviceLayouts";
import { resolveDeviceLayout } from "../src/deviceLayouts";
import { allCapabilities, applyPreset, presets } from "../src/onboarding/presets";
import { deviceSizes } from "../src/preview/deviceSizes";
import { bezelGeometry } from "../src/preview/bezel";
import type { Insets } from "../src/shell/useSwipes";
import { previewAlwaysKeys, previewReads, previewScopeKeys } from "../src/preview/previewHost";
import { viewportForm } from "../src/remote/device";
import type { DeviceLayout, Page as DeckPage, Profile, Widget, WidgetConfig, WidgetKind } from "../src/types";
import { setLanguage } from "../src/i18n";

const port = process.env.EMBERDECK_SHOWCASE_PORT ?? "9404";
const lang = process.env.EMBERDECK_SHOWCASE_LANG === "de" ? "de" : "en";
const out = path.resolve(process.env.EMBERDECK_QA_OUT ?? `../../artifacts/qa/phonefit-${lang}`);
const quick = process.env.EMBERDECK_FIT_QUICK === "1";
const only = process.env.EMBERDECK_FIT_ONLY?.split(",").map((s) => s.trim()).filter(Boolean);
const search = process.env.EMBERDECK_PHONEFIT_SEARCH === "1";
const normalSearch = process.env.EMBERDECK_PHONEFIT_NORMAL === "1";
setLanguage(lang);
const bundle = demoBundle();
let browser: Browser, page: Page, cdp: CDPSession;
test.describe.configure({ mode: "serial" });

// ---- Screens ----
type Form = "phone" | "tablet";
interface Screen { name: string; width: number; height: number; form: Form; insets?: Insets }
/** Portrait CSS sizes: the preview's sizes and the extra phones of the brief (duplicates once). */
const sizes: [number, number][] = [...new Map([...Object.values(deviceSizes).map((s) => [s.width, s.height] as [number, number]),
  [360, 800], [412, 915], [375, 667], [393, 852], [800, 1280]].map(([w, h]) => [`${w}x${h}`, [w, h] as [number, number]])).values()];
const quickSizes = new Set(["360x800", "375x667", "390x844", "412x915", "800x1280", "820x1180"]);
/** Browser bars: 56 px less upright, 80 px less turned (address bar and navigation). */
const bars = { portrait: 56, landscape: 80 } as const;
/** iPhone and iPad sizes (the preview's iOS look, and 393 × 852): their "app" is the Home Screen web app in Safari, with
 * the safe areas of the notch and the home indicator (preview/bezel.ts, the insets the device centre's preview sends). */
const iosLook = (w: number, h: number) => Object.values(deviceSizes).find((s) => s.width === w && s.height === h && s.look === "ios")
  ?? (w === 393 && h === 852 ? { width: w, height: h, form: "phone" as const, look: "ios" as const } : null);
const screens: Screen[] = [
  ...sizes.filter(([w, h]) => !quick || quickSizes.has(`${w}x${h}`)).flatMap(([w, h]) => (["portrait", "landscape"] as const).flatMap((o) =>
    (["app", "browser"] as const).map((variant) => {
      const width = o === "portrait" ? w : h, height = (o === "portrait" ? h : w) - (variant === "browser" ? bars[o] : 0);
      const ios = iosLook(w, h);
      const insets = ios && variant === "app" ? bezelGeometry(ios, o).insets : undefined;
      return { name: `${w}x${h}-${o === "portrait" ? "up" : "turned"}-${ios && variant === "app" ? "homescreen" : variant}`, width, height, form: viewportForm(width, height), insets };
    }))),
  // The smallest case of the review (common-brief, Review Focus 5): Android turned in a browser with its address bar.
  { name: "640x300-turned-browser", width: 640, height: 300, form: "phone" },
];
// -Quick keeps 1.0, where the legibility floor is checked (legibilityAt), and the largest text.
const textScales = quick ? [1, 1.4] : [0.7, 0.9, 1, 1.4];

// ---- Rights ----
const viewScopes = ["system", "media", "weather", "games", "homeAssistant", "agents"];
const allScopes = [...new Set([...Object.keys(previewScopeKeys), "friends", "windows"])];
/** "Nur ansehen" with the data areas of a new device, and every right (the grants named in common-brief's rights model;
 * a page that does not know one yet ignores it). */
const rights = {
  view: { name: "Demo-Pixel", tier: "view", scopes: viewScopes, haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false },
  all: { name: "Demo-Pixel", tier: "launch", scopes: allScopes, haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true },
} as const;
type Rights = keyof typeof rights;

// ---- Layouts ----
type Placement = { x: number; y: number; w: number; h: number };
/** The smallest size of a kind on a device (deviceLayouts.ts phoneMinSize once it exists, else the catalogue's). */
function minOnDevice(kind: WidgetKind, form: Form, portrait: boolean): { w: number; h: number } {
  const own = (layouts as unknown as { phoneMinSize?: (k: WidgetKind, f: Form, p: boolean, fine: boolean) => { w: number; h: number } }).phoneMinSize;
  if (own) return own(kind, form, portrait, false);
  const spec = widgetCatalog[kind];
  return { w: Math.min(portrait ? 6 : 12, spec.minW), h: Math.min(portrait ? 12 : 6, spec.minH) };
}
type SizeClass = "min" | "default" | "half";
/** A kind's place sizes in landscape (12 × 6) and portrait (6 × 12) cells for a size class, never below its minimum. */
function sizeOf(kind: WidgetKind, size: SizeClass, form: Form): { land: { w: number; h: number }; port: { w: number; h: number } } {
  const spec = widgetCatalog[kind];
  const lmin = minOnDevice(kind, form, false), pmin = minOnDevice(kind, form, true);
  const grow = (want: { w: number; h: number }, min: { w: number; h: number }) => ({ w: Math.max(want.w, min.w), h: Math.max(want.h, min.h) });
  if (size === "min") return { land: lmin, port: pmin };
  // A typical card: the kind's own size (portrait: half or full width as portrait.ts arranges it) …
  if (size === "default") return { land: grow({ w: spec.w, h: spec.h }, lmin), port: grow({ w: spec.w >= 5 || spec.minW > 3 ? 6 : 3, h: spec.h }, pmin) };
  // … and half the screen (a quarter of it turned: 6 × 3, upright the whole width: 6 × 3).
  return { land: grow({ w: 6, h: 3 }, lmin), port: grow({ w: 6, h: 3 }, pmin) };
}

interface Entry { label: string; kind: WidgetKind; config: WidgetConfig }
const de = lang === "de";
/** Settings that give a kind its demo data (the shim answers its reads). */
const demoConfig: Partial<Record<WidgetKind, WidgetConfig>> = {
  sensors: { display: "graph" },
  homecontrols: { haEntities: ["light.desk", "light.ceiling", "switch.fan", "scene.evening"] },
  notes: { notes: [{ id: "pf-note-1", title: de ? "Einkauf" : "Shopping", text: de ? "Milch, Brot, Kaffee und Äpfel" : "Milk, bread, coffee and apples" },
    { id: "pf-note-2", title: de ? "Ideen" : "Ideas", text: de ? "Regal im Flur, Lampe fürs Lesen" : "Shelf for the hall, a reading lamp" }] },
  checklist: { lists: [{ id: "pf-list-1", title: de ? "Heute" : "Today", items: [
    { id: "pf-item-1", text: de ? "Pflanzen gießen" : "Water the plants", done: true }, { id: "pf-item-2", text: de ? "Paket abholen" : "Pick up the parcel", done: false },
    { id: "pf-item-3", text: de ? "Zahnarzt anrufen" : "Call the dentist", done: false }, { id: "pf-item-4", text: de ? "Wäsche" : "Laundry", done: false }] }] },
  photos: { photoSource: { id: "pf-photos", name: "Demo", kind: "folder" } },
  news: { newsFeeds: [{ id: "feed-city", url: "https://example.com/city.xml" }, { id: "feed-tech", url: "https://example.com/tech.xml" }] },
  markets: { marketSymbols: [{ id: "pf-m1", kind: "crypto", symbol: "ember-coin" }, { id: "pf-m2", kind: "crypto", symbol: "spark-token" },
    { id: "pf-m3", kind: "stock", symbol: "SMPL" }, { id: "pf-m4", kind: "stock", symbol: "DMX" }] },
  github: { githubRepos: ["demo-org/ember-tools"] },
  agents: { agent: "codex" },
};
/** Every kind of the catalogue, and the sleep timer (a variant that is live while the kitchen timer is not). */
const entries: Entry[] = [
  ...(Object.keys(widgetCatalog) as WidgetKind[]).map((kind) => ({ label: kind, kind, config: structuredClone(demoConfig[kind] ?? {}) })),
  { label: "timer:sleep", kind: "timer", config: { timerMode: "sleep" } },
];

/** First free place (top to bottom, left to right) of a size in a raster, or null. */
function freePlace(taken: Placement[], w: number, h: number, cols: number, rows: number): Placement | null {
  for (let y = 0; y + h <= rows; y++)
    for (let x = 0; x + w <= cols; x++)
      if (!taken.some((o) => x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h)) return { x, y, w, h };
  return null;
}
/** The widget matrix of one size class: as many kinds per page as fit both turned (12 × 6) and upright (6 × 12), every
 * widget with its own portrait place, so none is left out in either orientation. */
function matrixPages(size: SizeClass, form: Form, tag: string): DeckPage[] {
  return packPages(tag, (entry) => sizeOf(entry.kind, size, form));
}
type Sizes = { land: { w: number; h: number }; port: { w: number; h: number } };
/** Every entry at the size `sizeFor` gives it, as many per page as fit turned and upright. Widget ids end in the entry's
 * index (the search of the smallest sizes reads its findings back by them). */
function packPages(tag: string, sizeFor: (entry: Entry) => Sizes, list: readonly Entry[] = entries): DeckPage[] {
  const pages: DeckPage[] = [];
  let land: Placement[] = [], port: Placement[] = [], widgets: Widget[] = [];
  const close = () => { if (widgets.length) pages.push({ id: `pf-${tag}-p${pages.length + 1}`, name: `Matrix ${pages.length + 1}`, widgets }); land = []; port = []; widgets = []; };
  list.forEach((entry) => {
    const n = entries.indexOf(entry);
    const s = sizeFor(entry);
    let l = freePlace(land, s.land.w, s.land.h, 12, 6), p = freePlace(port, s.port.w, s.port.h, 6, 12);
    if (!l || !p) { close(); l = freePlace(land, s.land.w, s.land.h, 12, 6); p = freePlace(port, s.port.w, s.port.h, 6, 12); }
    if (!l || !p) throw new Error(`${entry.label} does not fit an empty page (${tag})`);
    land.push(l); port.push(p);
    widgets.push({ ...newWidget(entry.kind), id: `pf-${tag}-${n}`, ...l, portrait: p, config: structuredClone(entry.config) });
  });
  close();
  return pages;
}

/** Shortcut entries without icons (letters stand in); the preview never starts one. */
const shortcuts = [["Browser", "url", "https://example.com"], [de ? "Projekte" : "Projects", "folder", "C:\\Demo"], [de ? "Musik" : "Music", "app", "C:\\Demo\\player.exe"],
  [de ? "Spiele" : "Games", "app", "C:\\Demo\\launcher.exe"], ["Notepad", "app", "C:\\Demo\\notepad.exe"], [de ? "Rechner" : "Calculator", "app", "C:\\Demo\\calc.exe"]]
  .map(([label, type, target], i) => ({ id: `pf-shortcut-${i}`, label, type: type as "app", target }));

function baseProfile(): Profile {
  const p = defaultProfile();
  p.shortcuts = structuredClone(shortcuts);
  p.settings.language = lang;
  p.settings.weather = { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" };
  p.settings.autoMode = false;
  p.settings.columns = 12;
  p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  // Calm and still: the measurement never waits for an animation.
  p.settings.reducedMotion = true;
  // EMBERDECK_PHONEFIT_ISLAND=off: without the audio island, so the strip above the cards holds nothing and folds away
  // (remote.css; the preview has no connection dot) – the cards get the strip's height.
  if (process.env.EMBERDECK_PHONEFIT_ISLAND === "off") p.settings.audioIsland = false;
  p.settings.schema = profileSchema;
  return p;
}
const layoutHead = (form: Form, fontScale: number): DeviceLayout => ({ id: "pf-layout", name: "Phone fit", form, mode: "auto", hidden: [], fontScale,
  autoViews: false, orientation: "auto", standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false } });

interface Target { id: string; rights: Rights; profile(form: Form, fontScale: number): Profile }
const targets: Target[] = [
  // Every template page as the automatic layout of a device (the Start dashboard, all rights).
  ...presets.flatMap((preset) => preset.pages.map((slots, index) => ({ preset, slots, index }))).filter(({ slots }) => slots.length).map(({ preset, index }): Target => ({
    id: `preset-${preset.id}-${index + 1}`, rights: "all",
    profile(form, fontScale) {
      const p = applyPreset(baseProfile(), preset, allCapabilities(), "replace");
      p.layouts.standard = [p.layouts.standard[index]];
      for (const w of p.layouts.standard[0].widgets) w.config = { ...structuredClone(demoConfig[w.kind] ?? {}), ...w.config };
      p.deviceLayouts = [layoutHead(form, fontScale)];
      return p;
    },
  })),
  // The new profile's own Start dashboard as the automatic layout (what a newly paired phone shows first, all rights).
  {
    id: "default-1", rights: "all",
    profile(form, fontScale) {
      const p = baseProfile();
      for (const w of p.layouts.standard.flatMap((pg) => pg.widgets)) w.config = { ...structuredClone(demoConfig[w.kind] ?? {}), ...w.config };
      p.deviceLayouts = [layoutHead(form, fontScale)];
      return p;
    },
  },
  // The widget matrix: three sizes, as a device that may only look and with every right.
  ...(["view", "all"] as const).flatMap((r) => (["min", "default", "half"] as const).map((size): Target => ({
    id: `matrix-${r}-${size}`, rights: r,
    profile(form, fontScale) {
      const p = baseProfile();
      p.deviceLayouts = [{ ...layoutHead(form, fontScale), mode: "custom", columns: 12, seenPanelWidgets: [], pages: matrixPages(size, form, `${r}-${size}`) }];
      return p;
    },
  }))),
];

// ---- The frame's host (runs in the PC page; self-contained: no imports, no outer variables) ----
interface BenchInit { scopeKeys: Record<string, readonly string[]>; always: readonly string[]; reads: string[] }
function installBench(init: BenchInit) {
  const w = window as unknown as Record<string, any>;
  if (w.__phonefit) return;
  const origin = "https://emberdeck.local";
  const webview = w.chrome.webview;
  const frame = document.createElement("iframe");
  frame.name = "phonefit";
  frame.setAttribute("data-emberdeck-preview", "");
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  frame.style.cssText = "position:fixed;left:0;top:0;width:390px;height:844px;border:0;z-index:2147483647;background:#101114";
  const state: { config: any; snapshot: any; app: any; version: string; started: number } = { config: null, snapshot: null, app: null, version: "", started: 0 };
  const pending = new Map<string, (m: any) => void>();
  webview.addEventListener("message", (e: MessageEvent) => {
    const m = e.data;
    if (m?.event === "snapshot") state.snapshot = m.data;
    else if (m?.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); }
  });
  let seq = 0;
  const call = (method: string, args: unknown) => new Promise<any>((resolve) => {
    const id = `phonefit-${++seq}`;
    pending.set(id, resolve);
    webview.postMessage({ id, method, args });
  });
  const post = (data: unknown) => frame.contentWindow?.postMessage(data, origin);
  const cut = () => {
    const out: Record<string, unknown> = {};
    const keys = [...init.always, ...state.config.rights.scopes.flatMap((s: string) => init.scopeKeys[s] ?? [])];
    for (const key of keys) if (state.snapshot?.[key] !== undefined) out[key] = state.snapshot[key];
    return out;
  };
  const scopesFrame = () => ({ t: "scopes", ...state.config.rights });
  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    const data = event.data;
    if (!data || typeof data.id !== "string" || typeof data.method !== "string") return;
    if (data.method === "init") {
      post({ id: data.id, result: { profile: state.config.profile, snapshot: cut(), requests: [], notifications: [], version: state.version, app: state.app,
        profileError: null, profileRecovered: null, layoutId: state.config.layoutId } });
      post(scopesFrame());
      state.started++;
      return;
    }
    if (!init.reads.includes(data.method)) { post({ id: data.id, error: "In der Vorschau nicht verfügbar." }); return; }
    const args = data.args && typeof data.args === "object" ? { ...data.args, holder: "preview" } : { holder: "preview" };
    void call(data.method, args).then((m) => post(m.error ? { id: data.id, error: m.error } : { id: data.id, result: m.result }));
  });
  w.__phonefit = {
    async start(config: unknown) {
      state.config = config;
      const info = await call("init", {});
      state.app = info.result?.app ?? null;
      state.version = info.result?.version ?? "";
      for (let i = 0; i < 50 && !state.snapshot; i++) await new Promise((r) => setTimeout(r, 100));
      document.body.append(frame);
      frame.src = `${origin}/remote.html#preview`;
    },
    configure(config: any) {
      const before = state.config;
      state.config = config;
      if (!state.started) return;
      post({ event: "profile", data: { profile: config.profile, layout: config.layoutId } });
      if (JSON.stringify(before?.rights) !== JSON.stringify(config.rights)) { post({ event: "snapshot", data: cut() }); post(scopesFrame()); }
    },
    /** The frame's size and the safe area of the screen (an iPhone's notch and home indicator; none: zero). */
    size(width: number, height: number, insets?: { top: number; right: number; bottom: number; left: number }) {
      frame.style.width = `${width}px`; frame.style.height = `${height}px`;
      post({ t: "insets", insets: insets ?? { top: 0, right: 0, bottom: 0, left: 0 } });
    },
    get started() { return state.started; },
  };
}

/** What a paired phone shows that the preview does not, so the sizes are measured with it (runs in the frame): the
 * connection dot (ConnectionState.tsx) on every screen, with the "Unverschlüsselt (WLAN)" chip on a phone over Wi-Fi –
 * in a browser or as a Home Screen app (the app on the cable has a secure link) – which brings back the strip's row
 * (remote.css). The components' own markup and classes, laid out by the page's stylesheet. True when something changed.
 * (The device's Discord buttons once had a stand-in row here; the page draws its own now – DiscordControls.tsx in
 * RemoteWidgets.tsx DiscordCall and DiscordIdle with the right, none with the direct controls – so a stand-in would only
 * double them. `controls` says whether the case has every right.) */
/** The chip's two forms on a phone over Wi-Fi (browser, Home Screen app), none on the app's own screens (the cable). */
const chipOn = (screen: string) => /-(browser|homescreen)$/.test(screen) ? (lang === "de" ? "Unverschlüsselt (WLAN)|WLAN" : "Unencrypted (Wi-Fi)|Wi-Fi") : null;
function standIns(want: { controls: boolean; chip: string | null }): boolean {
  let changed = false;
  let state = document.querySelector<HTMLElement>(".remote-link-state[data-pf]");
  if (!state) {
    document.body.insertAdjacentHTML("beforeend", '<div class="remote-link-state" data-state="open" data-pf><span class="remote-dot" role="img"></span></div>');
    state = document.querySelector<HTMLElement>(".remote-link-state[data-pf]")!;
    changed = true;
  }
  const chip = state.querySelector(".remote-chip");
  if (want.chip && !chip) {
    const [full, short] = want.chip.split("|");
    // Elements and text nodes instead of markup built from a variable (Semgrep react-unsanitized-method). No helper
    // function: this runs in the frame through frame.evaluate.
    const chipNode = document.createElement("span"), fullNode = document.createElement("span"), shortNode = document.createElement("span");
    chipNode.className = "remote-chip"; fullNode.className = "remote-chip-full"; shortNode.className = "remote-chip-short";
    fullNode.textContent = full; shortNode.textContent = short; shortNode.setAttribute("aria-hidden", "true");
    chipNode.append(fullNode, shortNode);
    state.append(chipNode);
    changed = true;
  } else if (!want.chip && chip) { chip.remove(); changed = true; }
  return changed;
}

/** Cards that fit only at the smallest level of their body (fitLevel.ts bodyLevels: zoom .7) – at the layout's normal
 * text size that is below what reads well on a phone, so the card is too small (runs in the frame). Checked at text size
 * 1.0 only (decision of the final phase, L4-report "Fix-Runde 1"): at 1.4 the smallest level still draws the text at
 * 0.98 of the normal size, and at 0.9 or 0.7 the person chose small text. */
const legibilityAt = (text: number) => text === 1;
function legibility(): Measured[] {
  return [...document.querySelectorAll<HTMLElement>('.grid-stack-item[data-widget-kind] .widget-body[data-fit="z70"]')].map((body) => {
    const item = body.closest<HTMLElement>(".grid-stack-item")!, card = item.querySelector(".grid-stack-item-content")!.getBoundingClientRect();
    return { kind: item.dataset.widgetKind ?? "?", id: item.getAttribute("gs-id") ?? "", problem: "smallest level", detail: `card ${Math.round(card.width)}x${Math.round(card.height)}: fits only at zoom .7` };
  });
}

// ---- Measuring (runs in the frame; self-contained) ----
interface Finding { target: string; page: number; screen: string; text: number; kind: string; id?: string; problem: string; detail: string; axis?: "x" | "y" }
type Measured = Omit<Finding, "target" | "page" | "screen" | "text">;
/** Cards whose level (data-fit: the body's steps, a widget's own variants) keeps changing after the page settled – on a
 * phone that flickers. Watches every change of a level from the first call on; waits only when one element changed its
 * level three times in the last 300 ms (a card that is still finding its level changes it once or twice), then counts
 * the changes of the next 400 ms. */
async function flicker(): Promise<Measured[]> {
  const w = window as unknown as { __pfLevels?: Map<Element, number[]> };
  if (!w.__pfLevels) {
    const levels = w.__pfLevels = new Map<Element, number[]>();
    new MutationObserver((records) => {
      // One run of a widget sets its level several times; only where it ends up counts.
      const first = new Map<Element, string | null>();
      for (const r of records) if (!first.has(r.target as Element)) first.set(r.target as Element, r.oldValue);
      for (const [el, old] of first) if (old !== (el as HTMLElement).dataset.fit) levels.set(el, [...(levels.get(el) ?? []), performance.now()].slice(-12));
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-fit"], attributeOldValue: true });
    return [];
  }
  const start = performance.now();
  for (const el of [...w.__pfLevels.keys()]) if (!el.isConnected) w.__pfLevels.delete(el);
  if (![...w.__pfLevels.values()].some((times) => times.filter((t) => t > start - 300).length >= 3)) return [];
  await new Promise((r) => setTimeout(r, 400));
  const found: Measured[] = [];
  const cards = new Map<Element, number>();
  for (const [el, times] of w.__pfLevels) {
    const item = el.isConnected ? el.closest(".grid-stack-item[gs-id]") : null;
    if (item) cards.set(item, (cards.get(item) ?? 0) + times.filter((t) => t > start).length);
  }
  for (const [item, changes] of cards) if (changes >= 2) {
    const content = item.querySelector(".grid-stack-item-content")?.getBoundingClientRect();
    found.push({ kind: (item as HTMLElement).dataset.widgetKind ?? "?", id: item.getAttribute("gs-id") ?? "", problem: "keeps switching",
      detail: `card ${Math.round(content?.width ?? 0)}x${Math.round(content?.height ?? 0)}: its level changed ${changes} times in 400 ms` });
  }
  return found;
}
function measure(): Measured[] {
  const vw = innerWidth, vh = innerHeight;
  const found: Measured[] = [];
  const name = (e: Element) => `${e.tagName.toLowerCase()}${typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
  const shown = (e: Element) => { const s = getComputedStyle(e); return s.display !== "none" && s.visibility !== "hidden" && +s.opacity > 0.05; };
  /** Hidden for the eye on purpose (screen-reader text, a measured hidden name): skipped. */
  const offscreen = (e: Element, stop: Element) => {
    for (let p: Element | null = e; p && p !== stop; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity <= 0.05 || (s.clipPath && s.clipPath !== "none")) return true;
      const b = p.getBoundingClientRect();
      if ((b.width <= 1 || b.height <= 1) && /(hidden|clip)/.test(s.overflow)) return true;
    }
    return false;
  };
  const doc = document.documentElement;
  if (doc.scrollWidth > vw + 1 || doc.scrollHeight > vh + 1) {
    // The outermost visible part that reaches past the screen, to name the cause.
    const past = [...document.querySelectorAll("body *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && (b.bottom > vh + 1 || b.right > vw + 1) && shown(e); });
    const outer = past.find((e) => !past.some((o) => o !== e && o.contains(e)));
    found.push({ kind: "-", problem: "page scroll", detail: `${doc.scrollWidth}x${doc.scrollHeight} > ${vw}x${vh}${outer ? ` (${name(outer)})` : ""}` });
  }
  // The page clips itself (remote.css: .app overflow clip), so the document cannot scroll even when the page is larger
  // than the screen: the page and its workspace must not be larger than themselves either.
  for (const selector of [".app", ".workspace"]) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el || (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)) continue;
    // The outermost part that reaches past it, to name the cause (pseudo elements count for their element).
    const eb = el.getBoundingClientRect();
    const past = [...el.querySelectorAll("*")].filter((e) => {
      const b = e.getBoundingClientRect();
      const reach = Math.max(0, ...["::before", "::after"].map((p) => { const s = getComputedStyle(e, p); return s.content && s.content !== "none" && s.position === "absolute" ? -(parseFloat(s.bottom) || 0) : 0; }));
      return b.width > 0 && (b.bottom + reach > eb.bottom + 1 || b.right > eb.right + 1);
    });
    const outer = past.find((e) => !past.some((o) => o !== e && o.contains(e)));
    found.push({ kind: "-", problem: "page larger than screen", detail: `${selector} ${el.scrollWidth}x${el.scrollHeight} > ${el.clientWidth}x${el.clientHeight}${outer ? ` (${name(outer)})` : ""}` });
  }
  // A widget the page could not place ("Ein Widget passt auf diesem Gerät nicht – am PC anordnen.").
  const note = document.querySelector(".grid-device-note");
  if (note && shown(note)) found.push({ kind: "-", problem: "widget not shown", detail: note.textContent ?? "" });
  // The safe area (notch, rounded corners, home indicator: remote.css --safe-*) and the strip's parts above the cards
  // (the island's capsule, the connection dot and chip): no card in or under them, with at least 2 px between.
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:var(--safe-top);right:var(--safe-right);bottom:var(--safe-bottom);left:var(--safe-left);visibility:hidden;pointer-events:none";
  document.body.append(probe);
  const safe = probe.getBoundingClientRect();
  probe.remove();
  const strip = [...document.querySelectorAll(".remote-dot, .remote-chip, .device-island:not(.open) .di-pill")]
    .map((e) => ({ e, b: e.getBoundingClientRect() })).filter(({ b }) => b.width > 0 && b.height > 0);
  for (const item of document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")) {
    if (!shown(item)) continue;
    const kind = item.dataset.widgetKind ?? "?";
    const card = item.querySelector<HTMLElement>(".grid-stack-item-content") ?? item;
    const cb = card.getBoundingClientRect();
    const size = `${Math.round(cb.width)}x${Math.round(cb.height)}`;
    const add = (problem: string, detail: string, axis?: "x" | "y") => found.push({ kind, id: item.getAttribute("gs-id") ?? "", problem, detail: `card ${size}: ${detail}`, ...(axis ? { axis } : {}) });
    if (cb.left < -1 || cb.top < -1 || cb.right > vw + 1 || cb.bottom > vh + 1) add("card outside screen", `[${Math.round(cb.left)},${Math.round(cb.top)} → ${Math.round(cb.right)},${Math.round(cb.bottom)}]`);
    else if (cb.left < safe.left - 0.5 || cb.top < safe.top - 0.5 || cb.right > safe.right + 0.5 || cb.bottom > safe.bottom + 0.5)
      add("card in safe area", `[${Math.round(cb.left)},${Math.round(cb.top)} → ${Math.round(cb.right)},${Math.round(cb.bottom)}] safe [${Math.round(safe.left)},${Math.round(safe.top)} → ${Math.round(safe.right)},${Math.round(safe.bottom)}]`);
    for (const { e, b } of strip)
      if (cb.left < b.right + 2 && b.left - 2 < cb.right && cb.top < b.bottom + 2 && b.top - 2 < cb.bottom)
        add("card under strip", `${name(e)} [${Math.round(b.left)},${Math.round(b.top)} → ${Math.round(b.right)},${Math.round(b.bottom)}], card from y ${Math.round(cb.top)} (2 px between)`, "y");
    const body = card.querySelector<HTMLElement>(".widget-body");
    for (const box of [card, body]) {
      if (!box) continue;
      if (box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1)
        add("content larger than card", `${name(box)} ${box.scrollWidth}x${box.scrollHeight} > ${box.clientWidth}x${box.clientHeight}`, box.scrollWidth - box.clientWidth > box.scrollHeight - box.clientHeight ? "x" : "y");
    }
    // Buttons and other controls must be seen whole: a clipped round button has no text that could be found cut (the
    // Discord card's row of buttons, for example).
    for (const el of card.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role='button'], [role='slider']")) {
      if (!shown(el) || offscreen(el, card) || el.closest("[inert]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      const clip = { left: cb.left, top: cb.top, right: cb.right, bottom: cb.bottom };
      for (let p = el.parentElement; p && p !== card; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (!/(hidden|clip)/.test(s.overflowX + s.overflowY)) continue;
        const b = p.getBoundingClientRect();
        clip.left = Math.max(clip.left, b.left); clip.top = Math.max(clip.top, b.top); clip.right = Math.min(clip.right, b.right); clip.bottom = Math.min(clip.bottom, b.bottom);
      }
      const x = Math.max(clip.left - r.left, r.right - clip.right), y = Math.max(clip.top - r.top, r.bottom - clip.bottom);
      if (x > 1 || y > 1) add("control cut", `${name(el)} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}" ${Math.round(Math.max(x, y))} px outside`, x > y ? "x" : "y");
    }
    // A value that opens a sheet (widgets/InfoCover.tsx: network, weather): its button stays inside its own value (never
    // over a neighbouring one) and its chevron sits beside the value's text, never on it.
    for (const cover of card.querySelectorAll<HTMLElement>(".info-cover")) {
      const box = cover.parentElement;
      if (!box || !shown(cover) || offscreen(cover, card)) continue;
      const r = cover.getBoundingClientRect(), b = box.getBoundingClientRect();
      const over = Math.max(b.left - r.left, r.right - b.right, b.top - r.top, r.bottom - b.bottom);
      if (over > 1) add("cover overlaps", `${name(box)} button ${Math.round(over)} px outside its value`, r.right - b.right > r.bottom - b.bottom ? "x" : "y");
      const cue = cover.querySelector(".info-cue")?.getBoundingClientRect();
      if (!cue || cue.width < 1) continue;
      const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        if (!node.textContent?.trim() || !node.parentElement || cover.contains(node) || offscreen(node.parentElement, card)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const hit = [...range.getClientRects()].find((t) => t.width > 1 && t.left < cue.right - 1 && cue.left + 1 < t.right && t.top < cue.bottom - 1 && cue.top + 1 < t.bottom);
        if (hit) { add("cover overlaps", `${name(box)} chevron on "${node.textContent.trim().slice(0, 30)}"`, "x"); break; }
      }
    }
    // Text the page hid because it was still cut off at the smallest level (fitLevel.ts hideCutEntries): it fits only
    // by leaving it out, so the card is too small for it.
    for (const el of card.querySelectorAll<HTMLElement>("[data-device-cut]"))
      add("text hidden to fit", `${name(el)} "${(el.textContent ?? "").trim().slice(0, 40)}"`, el.dataset.deviceCut === "x" ? "x" : "y");
    const scrollers: Element[] = [];
    for (const el of card.querySelectorAll("*")) {
      if (!shown(el)) continue;
      const s = getComputedStyle(el);
      const y = /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1;
      const x = /(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1;
      if (x || y) { scrollers.push(el); add("scrolls inside card", `${name(el)} ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`); }
      const clamp = s.getPropertyValue("-webkit-line-clamp");
      if (clamp && clamp !== "none" && el.scrollHeight > el.clientHeight + 1) {
        const text = el.textContent?.trim() ?? "";
        const full = [el, ...(el.closest("[title],[aria-label]") ? [el.closest("[title],[aria-label]")!] : [])]
          .some((e) => (e.getAttribute("title") ?? "").includes(text) || (e.getAttribute("aria-label") ?? "").includes(text));
        if (!full && !offscreen(el, card)) add("text clamped", `${name(el)} "${text.slice(0, 40)}"`);
      }
    }
    // Text cut off: a line box outside the card, or outside a box inside the card that clips without an ellipsis.
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    const cut = new Set<Element>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !node.textContent?.trim() || parent.closest("svg") || cut.has(parent)) continue;
      // Text of a page a list does not show now (inert: scrolled away, reachable with its "+N" button) is not cut off.
      if (scrollers.some((s) => s.contains(parent)) || offscreen(parent, card) || parent.closest("[inert]")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      if (!rects.length) continue;
      let clip = { left: cb.left, top: cb.top, right: cb.right, bottom: cb.bottom };
      let boxes: DOMRect[] = rects;
      let half: DOMRect | undefined, halfBox: DOMRect | undefined;
      for (let p: Element | null = parent; p && p !== card; p = p.parentElement) {
        const s = getComputedStyle(p);
        // An ellipsis or a line clamp is a deliberate end (the clamp is checked above): the text ends inside that box,
        // which itself must be seen whole – and must hold its lines whole: a box lower than its line (a flex item
        // squeezed below one line) shows half a line.
        if (s.textOverflow === "ellipsis" || (s.getPropertyValue("-webkit-line-clamp") && s.getPropertyValue("-webkit-line-clamp") !== "none")) {
          const b = p.getBoundingClientRect();
          // (A line's box is the font's whole height; its last px or so below a tight line height hide nothing.)
          if (boxes === rects) { half = rects.find((r) => r.top < b.bottom - 1 && r.bottom - b.bottom > Math.max(2, r.height / 5)); halfBox = b; }
          boxes = [b]; clip = { left: cb.left, top: cb.top, right: cb.right, bottom: cb.bottom }; continue;
        }
        if (/(hidden|clip)/.test(s.overflowX + s.overflowY)) {
          const b = p.getBoundingClientRect();
          clip = { left: Math.max(clip.left, b.left), top: Math.max(clip.top, b.top), right: Math.min(clip.right, b.right), bottom: Math.min(clip.bottom, b.bottom) };
        }
      }
      if (half && halfBox) {
        cut.add(parent);
        add("text cut", `${name(parent)} "${node.textContent.trim().slice(0, 40)}" ${Math.round(half.bottom - halfBox.bottom)} px of its line below its own box`, "y");
        continue;
      }
      const outside = boxes.find((r) => r.width > 1 && r.height > 1 && (r.left < clip.left - 1 || r.top < clip.top - 1 || r.right > clip.right + 1 || r.bottom > clip.bottom + 1));
      if (outside) {
        cut.add(parent);
        const missing = Math.round(Math.max(clip.top - outside.top, outside.bottom - clip.bottom, clip.left - outside.left, outside.right - clip.right));
        const across = Math.max(clip.left - outside.left, outside.right - clip.right) > Math.max(clip.top - outside.top, outside.bottom - clip.bottom);
        add("text cut", `${name(parent)} "${node.textContent.trim().slice(0, 40)}" ${missing} px outside`, across ? "x" : "y");
      }
    }
    // The card's main text, shown once the card is large enough (the media title from 200 × 100 px, the channel of a
    // Discord call, the name on a placeholder).
    const essentials: [string, boolean][] = [
      // (The direct controls' player has its title in its own button, widgets/MediaDirect.tsx.)
      [".media-player .media-title strong, .media-player .media-direct-title strong", kind === "media" && cb.width >= 200 && cb.height >= 100],
      [".remote-call-name, .remote-discord .discord-profile strong", kind === "discord" && !!card.querySelector(".remote-discord:not(.discord-idle)")],
      [".remote-placeholder-name", !!card.querySelector(".remote-placeholder")],
    ];
    for (const [selector, wanted] of essentials) {
      if (!wanted) continue;
      const el = card.querySelector(selector);
      const b = el?.getBoundingClientRect();
      if (!el || !shown(el) || offscreen(el, card) || !b || b.height < 4 || b.top < cb.top - 1 || b.bottom > cb.bottom + 1) add("main text hidden", selector.split(",")[0]);
    }
  }
  return found;
}

// ---- Waiting ----
async function frameOf(): Promise<Frame> {
  for (let i = 0; i < 100; i++) {
    const f = page.frame({ name: "phonefit" });
    if (f && f.url().includes("remote.html")) return f;
    await page.waitForTimeout(100);
  }
  throw new Error("The phone page's frame did not appear.");
}
/** Waits until the frame has the size, shows only widgets of the page asked for, and its cards stood still for 100 ms
 * after two drawn frames (the grid follows ResizeObservers; GridStack is created anew when the raster turns). */
async function settle(frame: Frame, width: number, height: number, ids: string[]) {
  const start = Date.now();
  let last = "", stableSince = start;
  await frame.evaluate(() => { const w = window as unknown as { __pfFrames: number }; w.__pfFrames = 0; const tick = () => { if (++w.__pfFrames < 2) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  while (Date.now() - start < 5000) {
    await page.waitForTimeout(25);
    const now = await frame.evaluate((wanted) => {
      const items = [...document.querySelectorAll<HTMLElement>(".grid-stack-item[gs-id]")];
      const parts: (number | string)[] = [innerWidth, innerHeight, document.documentElement.scrollHeight];
      for (const e of [...items, ...document.querySelectorAll(".grid-stack-item-content")]) { const b = e.getBoundingClientRect(); parts.push(Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)); }
      const mine = items.length > 0 && items.every((e) => wanted.includes(e.getAttribute("gs-id") ?? ""));
      // A card whose fitting is still to come (RemoteWidgets.tsx DeviceLists: the widget's own changes are fitted at most
      // four times a second) is not measured yet.
      const pending = !!document.querySelector("[data-fit-pending]");
      return { shape: parts.join(","), mine, pending, frames: (window as unknown as { __pfFrames: number }).__pfFrames, width: innerWidth, height: innerHeight };
    }, ids);
    if (now.shape !== last) { last = now.shape; stableSince = Date.now(); continue; }
    if (now.mine && !now.pending && now.width === width && now.height === height && now.frames >= 2 && Date.now() - stableSince >= 100) return;
  }
}

// ---- Run ----
const findings: Finding[] = [];
let shotCount = 0;
const shotKeys = new Map<string, number>();
const maxShots = Number(process.env.EMBERDECK_PHONEFIT_SHOTS ?? "250");
/** A picture of the frame for findings: the first two cases of each problem and kind (the report has every case). */
async function picture(file: string, found: Measured[]) {
  const fresh = found.filter((f) => (shotKeys.get(`${f.problem}|${f.kind}`) ?? 0) < 2);
  if (!fresh.length || shotCount >= maxShots) return;
  for (const f of fresh) shotKeys.set(`${f.problem}|${f.kind}`, (shotKeys.get(`${f.problem}|${f.kind}`) ?? 0) + 1);
  shotCount++;
  await page.locator("iframe[name=phonefit]").screenshot({ path: path.join(out, file), timeout: 10_000 }).catch((e: Error) => console.warn(`no picture ${file}: ${e.message.split("\n")[0]}`));
}

async function runTarget(target: Target) {
  const frame = await frameOf();
  await frame.evaluate(flicker);   // starts watching the levels
  for (const form of ["phone", "tablet"] as const) {
    const forms = screens.filter((s) => s.form === form)
      // Upright first, then turned: GridStack is created anew only once per turn.
      .sort((a, b) => Number(a.width > a.height) - Number(b.width > b.height));
    if (!forms.length) continue;
    for (const text of textScales) {
      const profile = target.profile(form, text);
      const layout = profile.deviceLayouts![0];
      const devicePages = resolveDeviceLayout(profile, layout);
      await page.evaluate((config) => (window as any).__phonefit.configure(config), { profile, layoutId: layout.id, rights: rights[target.rights] });
      for (const screen of forms) {
        await page.evaluate(({ width, height, insets }) => (window as any).__phonefit.size(width, height, insets), screen);
        for (let index = 0; index < devicePages.length; index++) {
          if (devicePages.length > 1) await frame.evaluate((i) => (document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i])?.click(), index);
          const t0 = Date.now();
          await settle(frame, screen.width, screen.height, devicePages[index].widgets.map((w) => w.id));
          if (await frame.evaluate(standIns, { controls: target.rights === "all", chip: chipOn(screen.name) })) await settle(frame, screen.width, screen.height, devicePages[index].widgets.map((w) => w.id));
          const t1 = Date.now();
          const found = [...await frame.evaluate(measure), ...await frame.evaluate(flicker), ...(legibilityAt(text) ? await frame.evaluate(legibility) : [])];
          if (process.env.EMBERDECK_PHONEFIT_TRACE) console.log(`trace ${screen.name} t${text}: settle ${t1 - t0} ms, measure ${Date.now() - t1} ms`);
          for (const f of found) findings.push({ target: target.id, page: index + 1, screen: screen.name, text, ...f });
          if (found.length) await picture(`${target.id}-p${index + 1}-${screen.name}-t${text}.png`, found);
          // EMBERDECK_PHONEFIT_SHOT=preset-communication-1@412x915-turned-browser@0.9,…: pictures of chosen cases for a look.
          const key = `${target.id}@${screen.name}@${text}`;
          // (With the stand-ins: the dot, on Wi-Fi screens the chip, standIns.)
          if (process.env.EMBERDECK_PHONEFIT_SHOT?.split(",").includes(key) && index === 0)
            await page.locator("iframe[name=phonefit]").screenshot({ path: path.join(out, `look-${key.replace(/@/g, "-")}.png`), timeout: 10_000 }).catch(() => undefined);
        }
      }
    }
  }
}

test.beforeAll(async () => {
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  for (let i = 0; i < 40 && !page; i++) {
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/"))!;
    if (!page) await new Promise((r) => setTimeout(r, 500));
  }
  if (!page) throw new Error("EmberDeck page not found on the DevTools port.");
  cdp = await page.context().newCDPSession(page);
  await page.reload();
  await page.waitForLoadState("domcontentloaded");
  const info = await page.evaluate(() => new Promise<any>((resolve) => {
    const bridge = (window as any).chrome.webview, id = crypto.randomUUID();
    const listener = (e: MessageEvent) => { if (e.data?.id === id) { bridge.removeEventListener("message", listener); resolve(e.data.result); } };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method: "init", args: {} });
  }));
  if (!info?.app?.isolated) throw new Error("Refusing to run against a host that uses the real profile.");
  await page.context().addInitScript(installShim, bundle);
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__showcase), undefined, { timeout: 20_000 });
  // Room for the largest frame (1376 px) in the PC page; the frame keeps its own viewport.
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 1400, deviceScaleFactor: 1, mobile: false });
  await page.evaluate(installBench, { scopeKeys: previewScopeKeys as Record<string, readonly string[]>, always: previewAlwaysKeys as readonly string[], reads: [...previewReads] });
  const first = targets[0].profile("phone", 1);
  await page.evaluate((config) => (window as any).__phonefit.start(config), { profile: first, layoutId: "pf-layout", rights: rights.all });
  await page.waitForFunction(() => (window as any).__phonefit.started > 0, undefined, { timeout: 30_000 });
  await fs.rm(out, { recursive: true, force: true });
  await fs.mkdir(out, { recursive: true });
});
test.afterAll(async () => {
  await cdp?.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
  await fs.mkdir(out, { recursive: true });
  await fs.writeFile(path.join(out, "report.json"), JSON.stringify(findings, null, 1));
  const byKind = new Map<string, { n: number; screens: Set<string>; texts: Set<number>; targets: Set<string> }>();
  for (const f of findings) {
    const key = `${f.problem}\t${f.kind}`;
    const entry = byKind.get(key) ?? { n: 0, screens: new Set(), texts: new Set(), targets: new Set() };
    entry.n++; entry.screens.add(f.screen); entry.texts.add(f.text); entry.targets.add(f.target);
    byKind.set(key, entry);
  }
  const lines = [...byKind].sort((a, b) => b[1].n - a[1].n).map(([key, e]) =>
    `${e.n}\t${key}\t${e.screens.size} screens (${[...e.screens].slice(0, 3).join(", ")}${e.screens.size > 3 ? ", …" : ""})\ttext ${[...e.texts].sort().join("/")}\t${[...e.targets].slice(0, 4).join(", ")}${e.targets.size > 4 ? ", …" : ""}`);
  await fs.writeFile(path.join(out, "summary.txt"), `${screens.length} screens x ${textScales.length} text sizes\n` + lines.join("\n") + "\n");
  await browser?.close();
});

// EMBERDECK_FIT_SHARD=i/n: this run checks its share of the targets (round robin), like fit.showcase.ts.
const shardSpec = /^(\d+)\/(\d+)$/.exec(process.env.EMBERDECK_FIT_SHARD ?? "");
const [shardIndex, shardCount] = shardSpec ? [Number(shardSpec[1]), Number(shardSpec[2])] : [1, 1];
const wanted = (id: string, index: number) => (!only || only.some((o) => id.startsWith(o))) && index % shardCount === shardIndex - 1;

/** The check must find what it looks for: content pushed past a card, a list that scrolls inside it, text cut off by a
 * box, half a line in a clamp box, a clamp without its whole text as tooltip, and a clipped button. */
test("self-check", async () => {
  test.setTimeout(120_000);
  const frame = await frameOf();
  const target = targets.find((t) => t.id === "matrix-all-default")!;
  const profile = target.profile("phone", 1);
  await page.evaluate((config) => (window as any).__phonefit.configure(config), { profile, layoutId: "pf-layout", rights: rights.all });
  await page.evaluate(() => (window as any).__phonefit.size(412, 915));
  await settle(frame, 412, 915, resolveDeviceLayout(profile, profile.deviceLayouts![0])[0].widgets.map((w) => w.id));
  await frame.evaluate(() => {
    // In the card, beside its body: the page's own list fitting (remote/fitLevel.ts) watches the body only.
    const body = document.querySelector(".grid-stack-item .grid-stack-item-content")!;
    const probe = document.createElement("div");
    probe.id = "pf-probe";
    probe.innerHTML = '<div style="height:60px;overflow:auto"><div style="height:400px">probe list</div></div><p style="margin:0;height:2000px">probe text</p>'
      // Inside the card's top left corner: each with its own finding.
      + '<div style="position:absolute;left:4px;top:4px;width:120px;line-height:20px;font-size:14px">'
      + '<div style="height:12px;overflow:hidden"><span style="display:block">probe cut</span></div>'
      + '<div style="height:10px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">probe half</div>'
      + '<div style="height:20px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden">probe clamp with a text far longer than its line</div>'
      + '<div style="height:20px;overflow:hidden"><button style="display:block;height:40px">probe button</button></div></div>';
    body.append(probe);
  });
  const found = await frame.evaluate(measure);
  await frame.evaluate(() => document.getElementById("pf-probe")?.remove());
  const problems = new Set(found.map((f) => f.problem));
  const has = (problem: string, detail: string) => found.some((f) => f.problem === problem && f.detail.includes(detail));
  const missed = [
    !problems.has("scrolls inside card") && "a list that scrolls", !problems.has("content larger than card") && "content larger than its card",
    !has("text cut", '"probe cut"') && "text cut by a box", !has("text cut", "probe half") && "half a line in a clamp box",
    !has("text clamped", "probe clamp") && "a clamp without its whole text", !has("control cut", "probe button") && "a clipped button",
  ].filter(Boolean);
  if (missed.length) throw new Error(`The phone fit check missed: ${missed.join(", ")} (found: ${[...problems].join(", ") || "nothing"})`);
});

targets.forEach((target, index) => {
  test(target.id, async () => {
    test.skip(search || normalSearch || !!process.env.EMBERDECK_PHONEFIT_DEBUG || !wanted(target.id, index));
    test.setTimeout(90 * 60_000);
    await runTarget(target);
  });
});

/** The smallest sizes on a device (EMBERDECK_PHONEFIT_SEARCH=1; Test-Fit.ps1 -Target phone -MinSizes): every kind starts
 * at the catalogue's minimum on the browser sizes of each form, turned and upright (the flattest and narrowest cases),
 * at text sizes 1.0 and 1.4; a kind with any finding grows by a column when text runs out sideways, else by a row, until
 * none is left.
 * Result: min-sizes.json, the values of deviceLayouts.ts phoneMinimums. */
test("smallest sizes", async () => {
  test.skip(!search || normalSearch);
  test.setTimeout(4 * 60 * 60_000);
  const frame = await frameOf();
  // The smallest size is the one at which the smallest level has no finding (task 4.4); the page's last level is a
  // slightly smaller body (remote/fitLevel.ts). EMBERDECK_PHONEFIT_STRICT=1 leaves that level out (sizes at which each
  // widget fits at its own size).
  if (process.env.EMBERDECK_PHONEFIT_STRICT === "1") await frame.evaluate(() => document.documentElement.setAttribute("data-fit-strict", ""));
  const result: Record<string, Record<string, Record<string, { w: number; h: number }>>> = {};
  for (const form of ["phone", "tablet"] as const) for (const portrait of [false, true]) {
    const cols = portrait ? 6 : 12, rows = portrait ? 12 : 6;
    // The smallest rooms: in a browser with its bars, and an iPhone's or iPad's Home Screen app with its safe areas.
    const pool = screens.filter((s) => s.form === form && (s.height > s.width) === portrait && /-(browser|homescreen)$/.test(s.name));
    const sizes = new Map(entries.map((e) => [e.label, { w: Math.min(cols, widgetCatalog[e.kind].minW), h: Math.min(rows, widgetCatalog[e.kind].minH) }]));
    let open = [...entries];
    for (let round = 0; round < 16 && open.length && pool.length; round++) {
      // The size searched in its own raster; the other orientation's place only has to be valid there.
      const fit = (s: { w: number; h: number }, c: number, r: number) => ({ w: Math.min(c, s.w), h: Math.min(r, s.h) });
      const pages = packPages(`s${round}`, (e) => ({ land: fit(sizes.get(e.label)!, 12, 6), port: fit(sizes.get(e.label)!, 6, 12) }), open);
      const failing = new Set<string>(), across = new Set<string>();
      for (const text of [1, 1.4]) {
        const profile = baseProfile();
        profile.deviceLayouts = [{ ...layoutHead(form, text), mode: "custom", columns: 12, seenPanelWidgets: [], pages }];
        await page.evaluate((config) => (window as any).__phonefit.configure(config), { profile, layoutId: "pf-layout", rights: rights.all });
        for (const screen of pool) {
          await page.evaluate(({ width, height, insets }) => (window as any).__phonefit.size(width, height, insets), screen);
          for (let index = 0; index < pages.length; index++) {
            if (pages.length > 1) await frame.evaluate((i) => (document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i])?.click(), index);
            await settle(frame, screen.width, screen.height, pages[index].widgets.map((w) => w.id));
            if (await frame.evaluate(standIns, { controls: true, chip: chipOn(screen.name) })) await settle(frame, screen.width, screen.height, pages[index].widgets.map((w) => w.id));
            for (const f of [...await frame.evaluate(measure), ...(legibilityAt(text) ? await frame.evaluate(legibility) : [])]) {
              if (!f.id) continue;
              const label = entries[Number(f.id.split("-").pop())].label;
              failing.add(label);
              if (f.axis === "x") across.add(label);
            }
          }
        }
      }
      const grown = open.filter((e) => failing.has(e.label)).filter((e) => {
        const s = sizes.get(e.label)!;
        // A column where text runs out sideways, else a row; at the edge of the raster the other way.
        if (across.has(e.label) && s.w < cols) s.w++; else if (s.h < rows) s.h++; else if (s.w < cols) s.w++; else return false;
        return true;
      });
      console.log(`search ${form} ${portrait ? "upright" : "turned"} round ${round + 1}: ${failing.size} with findings (${[...failing].join(", ")})`);
      open = grown;
    }
    (result[form] ??= {})[portrait ? "portrait" : "landscape"] = Object.fromEntries(sizes);
  }
  await fs.writeFile(path.join(out, "min-sizes.json"), JSON.stringify(result, null, 1));
});

// ---- The normal controls' sizes (EMBERDECK_PHONEFIT_NORMAL=1; Test-Fit.ps1 -Target phone -NormalSizes) ----
/** The PC controls also with two, six and eight tiles (pcDirect.ts controlsNormalSize counts the tiles). */
const normalEntries: Entry[] = [...entries,
  { label: "controls:2", kind: "controls", config: { controlTiles: ["volume", "mic"] } },
  { label: "controls:6", kind: "controls", config: { controlTiles: ["volume", "oled", "mic", "dnd", "powerplan", "brightness"] } },
  { label: "controls:8", kind: "controls", config: { controlTiles: ["volume", "oled", "mic", "dnd", "lock", "sleep", "powerplan", "brightness"] } }];
interface Control { sig: string; width: number; height: number; text: boolean }
interface CardState { style: string | null; width: number; height: number; scale: number; controls: Control[]; items: string[]; lists: number[] }
/** One card's level, box, --font-scale, the controls it shows outside its paged lists (role and name with numbers left
 * out, size, whether its own text shows; "+N" and page buttons left out: they come and go with the room) and how many
 * entries each paged list shows (runs in the frame; self-contained). */
function cardState(id: string): CardState | null {
  const item = document.querySelector<HTMLElement>(`.grid-stack-item[gs-id="${id}"]`);
  const card = item?.querySelector<HTMLElement>(".grid-stack-item-content");
  if (!item || !card) return null;
  const visible = (el: Element) => {
    if (el.closest("[inert]")) return false;
    for (let p: Element | null = el; p && p !== card; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity <= 0.05 || (s.clipPath && s.clipPath !== "none")) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  /** A control's own text shows whole: drawn, and not shortened by a box of the control that clips it (an ellipsis
   * leaves "M…" of "Mikro stumm", which names nothing). */
  const textShows = (el: Element) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim() || !node.parentElement || !visible(node.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (![...range.getClientRects()].some((r) => r.width > 1 && r.height > 1)) continue;
      let whole = true;
      for (let p: HTMLElement | null = node.parentElement; p && whole; p = p === el ? null : p.parentElement) {
        const s = getComputedStyle(p);
        if (/(hidden|clip)/.test(s.overflowX + s.overflowY) && (p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1)) whole = false;
      }
      if (whole) return true;
    }
    return false;
  };
  const controls = [...card.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=button], [role=slider], [role=switch], [role=checkbox], [role=radio], [role=tab]")]
    .filter((el) => !el.closest("[data-device-list], .remote-more, .page-dots, .widget-drag-handle, .plus-chip, .mix-more, .audio-devices-more") && visible(el))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { sig: `${el.getAttribute("role") ?? el.tagName.toLowerCase()}:${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\d+([.,:]\d+)*/g, "#").slice(0, 48)}`,
        width: Math.round(r.width), height: Math.round(r.height), text: textShows(el) };
    });
  // What the card shows besides its controls: its texts (outside paged lists and the title row; text a screen reader skips
  // is a visual alternate – a short and a full form – whose named picture counts instead) and its named pictures.
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").replace(/\d+([.,:]\d+)*/g, "#").slice(0, 40);
  const items: string[] = [];
  const skip = "[data-device-list], .widget-drag-handle, [aria-hidden='true']";
  const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const parent = node.parentElement;
    if (!node.textContent?.trim() || !parent || parent.closest(skip) || parent.closest("svg") || !visible(parent)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    if ([...range.getClientRects()].some((r) => r.width > 1 && r.height > 1)) items.push(`text:${norm(node.textContent)}`);
  }
  // (A picture by its role's name; a photo by its presence alone – a picture frame changes its photo while measured.)
  for (const el of card.querySelectorAll<HTMLElement>("[role=img][aria-label], img[alt]:not([alt=''])"))
    if (!el.closest("[data-device-list], .widget-drag-handle") && visible(el)) items.push(el.matches("[role=img]") ? `img:${norm(el.getAttribute("aria-label") ?? "")}` : "img");
  const lists = [...card.querySelectorAll<HTMLElement>("[data-device-list]")].filter(visible)
    .map((list) => [...list.children].filter((c) => !c.hasAttribute("data-device-hidden") && visible(c)).length);
  return { style: card.dataset.controlStyle ?? null, width: card.clientWidth, height: card.clientHeight,
    scale: parseFloat(getComputedStyle(card).getPropertyValue("--font-scale")) || 1, controls, items, lists };
}

/** The normal controls' size of every widget with direct controls (widgets/direct/README.md step 1): each kind alone on
 * a phone page as one card over the whole raster, on the app's screen, text size 1.0, every right. First the widget's
 * own decision with „Knöpfe wie am PC“ shows where its constant lies today (the smallest frame at which it still shows
 * the normal controls); the controls it shows there are the reference. Then, with the normal controls forced at any size
 * (data-control-normal, controlStyle.ts), the frame shrinks from there – height, width, then both together (or first
 * grows until the card passes, when today's constant is too small) – while the card has no finding of the fit check
 * (cut, scroll, smallest level), still shows every reference control at a finger's size (44 px, or its reference size if
 * smaller) with its text where the reference showed it, every text and named picture of the reference card (the normal
 * look whole: a player's title, the people of a call), and each paged list at least two entries (or all it had). A
 * read-only card (no controls: info tiles, reading widgets) takes the roomy card as its reference – every value it can
 * show (readOnlyDirectParts.ts infoNormalSize) – and shrinks from there.
 * Result normal-sizes.json: per entry the old and the measured card box and box ÷ --font-scale, the values of the
 * *NormalSize constants, and normal-<entry>.png, the smallest card. */
test("normal sizes", async () => {
  test.skip(!normalSearch);
  test.setTimeout(4 * 60 * 60_000);
  const frame = await frameOf();
  const roomy = { width: 590, height: 560 };
  // EMBERDECK_PHONEFIT_NORMAL_TEXT=1.4: the same at the largest text size (a look that does not grow evenly with the text
  // needs more there; the constants take the larger box ÷ --font-scale of both).
  const text = Number(process.env.EMBERDECK_PHONEFIT_NORMAL_TEXT ?? "1") || 1;
  const result: Record<string, unknown> = {};
  const configure = async (entry: Entry, id: string, forced: boolean) => {
    await frame.evaluate((on) => on ? document.documentElement.setAttribute("data-control-normal", "") : document.documentElement.removeAttribute("data-control-normal"), forced);
    const profile = baseProfile();
    profile.deviceLayouts = [{ ...layoutHead("phone", text), controlMode: "buttons", mode: "custom", columns: 12, seenPanelWidgets: [],
      pages: [{ id: "pf-normal", name: "Normal", widgets: [{ ...newWidget(entry.kind), id, x: 0, y: 0, w: 12, h: 6, portrait: { x: 0, y: 0, w: 6, h: 12 }, config: structuredClone(entry.config) }] }] }];
    await page.evaluate((config) => (window as any).__phonefit.configure(config), { profile, layoutId: "pf-layout", rights: rights.all });
  };
  const probe = async (id: string, width: number, height: number) => {
    await page.evaluate(({ w, h }) => (window as any).__phonefit.size(w, h), { w: width, h: height });
    await settle(frame, width, height, [id]);
    if (await frame.evaluate(standIns, { controls: true, chip: null })) await settle(frame, width, height, [id]);
    const found = [...await frame.evaluate(measure), ...(legibilityAt(text) ? await frame.evaluate(legibility) : [])].filter((f) => f.id === id || f.kind === "-");
    return { found, state: await frame.evaluate(cardState, id) };
  };
  /** The smallest value in [lo, hi] (steps of 4) for which ok() holds, given that it holds at hi; null if not even there. */
  const smallest = async (lo: number, hi: number, ok: (v: number) => Promise<boolean>) => {
    if (!await ok(hi)) return null;
    while (hi - lo > 4) { const mid = Math.round((lo + hi) / 8) * 4; if (await ok(mid)) hi = mid; else lo = mid; }
    return hi;
  };
  for (const [n, entry] of normalEntries.entries()) {
    if (only && !only.some((o) => entry.label.startsWith(o))) continue;
    // 1. Today's constant: where the widget's own decision turns to the normal controls („Knöpfe wie am PC“).
    const refId = `pf-normal-${n}-ref`;
    await configure(entry, refId, false);
    const first = await probe(refId, roomy.width, roomy.height);
    if (!first.state?.style) { result[entry.label] = { kind: entry.kind, direct: false }; continue; }
    const normalAt = (w: number, h: number) => probe(refId, w, h).then((p) => p.state?.style === "normal");
    const refH = first.state.style === "normal" ? await smallest(100, roomy.height, (h) => normalAt(roomy.width, h)) ?? roomy.height : roomy.height;
    const refW = first.state.style === "normal" ? await smallest(100, roomy.width, (w) => normalAt(w, roomy.height)) ?? roomy.width : roomy.width;
    const ref = await probe(refId, refW, refH);
    const old = ref.state!;
    // 2. The smallest card that still shows those controls whole, with the normal controls forced: each one present, a
    // finger's size (or as large as on the reference card, if smaller there), its text shown if it showed there.
    const minId = `pf-normal-${n}-min`;
    await configure(entry, minId, true);
    // A read-only card (no controls in its normal look: info tiles, reading widgets) needs every value it can show
    // (readOnlyDirectParts.ts infoNormalSize): its reference is the roomy card, and the search starts there.
    const readOnly = old.controls.length === 0;
    const basis = readOnly ? (await probe(minId, roomy.width, roomy.height)).state ?? old : old;
    const reference = basis.controls, items = basis.items, lists = [...basis.lists];
    const failures = new Map<string, string>();
    /** `fitOnly`: only the fit check's findings (a larger card may show another, fuller look of the same controls). */
    const passes = async (w: number, h: number, fitOnly = false) => {
      const p = await probe(minId, w, h);
      if (fitOnly) { failures.set(`${w}x${h}`, p.found.map((f) => `${f.problem}: ${f.detail}`).join("; ")); return p.found.length === 0; }
      const left = [...(p.state?.controls ?? [])];
      const missing: string[] = [];
      for (const want of reference) {
        const i = left.findIndex((c) => c.sig === want.sig);
        if (i < 0) { missing.push(`control hidden: ${want.sig}`); continue; }
        const got = left.splice(i, 1)[0];
        if (got.width < Math.min(44, want.width) - 1 || got.height < Math.min(44, want.height) - 1) missing.push(`control small: ${want.sig} ${got.width}x${got.height}`);
        if (want.text && !got.text) missing.push(`control text hidden: ${want.sig}`);
      }
      const shownItems = [...(p.state?.items ?? [])];
      for (const want of items) {
        const i = shownItems.indexOf(want);
        if (i < 0) missing.push(`hidden: ${want}`); else shownItems.splice(i, 1);
      }
      const short = lists.findIndex((count, i) => (p.state?.lists[i] ?? 0) < Math.min(2, count));
      const why = [...p.found.map((f) => `${f.problem}: ${f.detail}`), ...missing, ...(short >= 0 ? [`list ${short + 1} shows ${p.state?.lists[short] ?? 0}`] : [])];
      failures.set(`${w}x${h}`, why.join("; "));
      return why.length === 0;
    };
    // From the reference card: down when it passes, else up first (today's constant too small) until it does.
    let start: { w: number; h: number } | null = readOnly ? { w: roomy.width, h: roomy.height } : { w: refW, h: refH };
    for (let step = 0; start && !await passes(start.w, start.h); step++) {
      if (step >= 40 || (start.w >= roomy.width && start.h >= roomy.height)) { start = null; break; }
      if (start.h + 8 <= roomy.height && await passes(start.w, start.h + 8)) { start = { w: start.w, h: start.h + 8 }; break; }
      if (start.w + 8 <= roomy.width && await passes(start.w + 8, start.h)) { start = { w: start.w + 8, h: start.h }; break; }
      start = { w: Math.min(roomy.width, start.w + 8), h: Math.min(roomy.height, start.h + 8) };
    }
    const minH = start && await smallest(100, start.h, (h) => passes(start!.w, h));
    const minW = start && await smallest(100, start.w, (w) => passes(w, start!.h));
    let at: { w: number; h: number } | null = start && minH && minW ? { w: minW, h: minH } : null;
    // Both small together may still cut: grow the side whose step passes first, else both (never past the start).
    for (let step = 0; at && start && step < 40 && !await passes(at.w, at.h); step++) {
      if (at.h + 8 <= start.h && await passes(at.w, at.h + 8)) { at = { w: at.w, h: at.h + 8 }; break; }
      if (at.w + 8 <= start.w && await passes(at.w + 8, at.h)) { at = { w: at.w + 8, h: at.h }; break; }
      at = { w: Math.min(start.w, at.w + 8), h: Math.min(start.h, at.h + 8) };
    }
    // Larger cards must work too: a phone shows the normal controls from 1.5 times the constant on (controlStyle.ts
    // ROOMY_PHONE_CARD), and some normal looks switch to a fuller layout on larger cards that needs the smallest level.
    // Each larger probe that fails becomes the new smallest card, until all of them pass.
    for (let round = 0; at && round < 12; round++) {
      const larger = [[1.5, 1], [1, 1.5], [1.5, 1.5], [2, 2]].map(([fw, fh]) => ({ w: Math.min(roomy.width, Math.round(at!.w * fw / 4) * 4), h: Math.min(roomy.height, Math.round(at!.h * fh / 4) * 4) }))
        .concat([{ w: roomy.width, h: roomy.height }]);
      let failed: { w: number; h: number } | null = null;
      for (const p of larger) if ((p.w !== at.w || p.h !== at.h) && !await passes(p.w, p.h, true)) { failed = p; break; }
      if (!failed) break;
      at = { w: Math.max(at.w, failed.w), h: Math.max(at.h, failed.h) };
      // The failing size itself does not pass: one step beyond it, both ways, until it does.
      for (let step = 0; step < 40 && !await passes(at.w, at.h, true) && (at.w < roomy.width || at.h < roomy.height); step++)
        at = { w: Math.min(roomy.width, at.w + 8), h: Math.min(roomy.height, at.h + 8) };
    }
    const fin = at ? await probe(minId, at.w, at.h) : null;
    const box = fin?.state;
    // A picture of the smallest card for a look (the normal controls whole, nothing cut).
    if (fin) await page.locator("iframe[name=phonefit]").screenshot({ path: path.join(out, `normal-${entry.label.replace(/:/g, "-")}.png`), timeout: 10_000 }).catch(() => undefined);
    const scaled = (s: CardState) => ({ width: Math.ceil(s.width / s.scale), height: Math.ceil(s.height / s.scale) });
    result[entry.label] = { kind: entry.kind, direct: true, scale: box?.scale ?? old.scale,
      old: { box: { width: old.width, height: old.height }, ...scaled(old), normalAtRoomy: first.state.style === "normal" },
      measured: box ? { frame: at, box: { width: box.width, height: box.height }, ...scaled(box) } : null,
      readOnly, reference, items, lists, fails: start ? undefined : failures.get(readOnly ? `${roomy.width}x${roomy.height}` : `${refW}x${refH}`) };
    console.log(`normal ${entry.label}: old ${JSON.stringify((result[entry.label] as any).old)} measured ${JSON.stringify((result[entry.label] as any).measured)}`);
  }
  await frame.evaluate(() => document.documentElement.removeAttribute("data-control-normal"));
  await fs.writeFile(path.join(out, "normal-sizes.json"), JSON.stringify(result, null, 1));
});

/** A look at one case for debugging (EMBERDECK_PHONEFIT_DEBUG=preset-gaming-1@360x800-turned-browser@1.4): every card's
 * body level, whether it fits, and its lists, written to debug.json beside a picture. */
test("debug one case", async () => {
  const spec = process.env.EMBERDECK_PHONEFIT_DEBUG;
  test.skip(!spec);
  const [id, screenName, text] = spec!.split("@");
  const target = targets.find((t) => t.id === id)!, screen = screens.find((s) => s.name === screenName)!;
  const frame = await frameOf();
  await frame.evaluate(flicker);
  const profile = target.profile(screen.form, Number(text));
  await page.evaluate((config) => (window as any).__phonefit.configure(config), { profile, layoutId: "pf-layout", rights: rights[target.rights] });
  await page.evaluate(({ width, height, insets }) => (window as any).__phonefit.size(width, height, insets), screen);
  const devicePages = resolveDeviceLayout(profile, profile.deviceLayouts![0]);
  const all: unknown[] = [];
  for (let index = 0; index < devicePages.length; index++) {
    if (devicePages.length > 1) await frame.evaluate((i) => (document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i])?.click(), index);
    await settle(frame, screen.width, screen.height, devicePages[index].widgets.map((w) => w.id));
    if (await frame.evaluate(standIns, { controls: target.rights === "all", chip: chipOn(screen.name) })) await settle(frame, screen.width, screen.height, devicePages[index].widgets.map((w) => w.id));
    await page.waitForTimeout(1000);
    all.push(...await frame.evaluate(() => [...document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")].map((item) => {
      const body = item.querySelector<HTMLElement>(".widget-body");
      const lists = [...(body?.querySelectorAll<HTMLElement>("[data-device-list]") ?? [])].map((l) => ({ cls: l.className, client: l.clientHeight, scroll: l.scrollHeight, top: l.scrollTop, translate: l.style.translate,
        hidden: l.querySelectorAll("[data-device-hidden]").length }));
      return { kind: item.dataset.widgetKind, fit: body?.dataset.fit, body: body && `${body.clientWidth}x${body.clientHeight} scroll ${body.scrollWidth}x${body.scrollHeight}`, lists };
    })), ...await frame.evaluate(async (found) => {
      const out = [];
      for (const f of found) {
        const body = document.querySelector<HTMLElement>(`.grid-stack-item[gs-id="${f.id}"] .widget-body`);
        // How the card changes over two seconds (a widget that keeps switching its variants shows here).
        const states: string[] = [];
        for (let i = 0; i < 40; i++) {
          states.push(`${body?.dataset.fit} ${body?.firstElementChild?.className} pill:${body?.querySelector<HTMLElement>(".remote-more")?.style.top ?? "-"}`);
          await new Promise((r) => setTimeout(r, 50));
        }
        out.push({ finding: f, html: body?.outerHTML.slice(0, 4000), states: [...new Set(states)], changes: states.filter((s, i) => i && s !== states[i - 1]).length });
      }
      return out;
    }, [...await frame.evaluate(measure), ...await frame.evaluate(flicker)]));
    // Where the strip's parts lie beside the cards (the dot and chip are the stand-ins, standIns).
    all.push(await frame.evaluate(() => {
      const box = (e: Element) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
      const parts = [...document.querySelectorAll(".remote-dot, .remote-chip, .device-island .di-pill")].filter((e) => e.getBoundingClientRect().width > 0);
      const lowest = Math.max(0, ...parts.map((e) => e.getBoundingClientRect().bottom));
      const near = [...document.querySelectorAll(".grid-stack-item-content")].filter((c) => c.getBoundingClientRect().top < lowest + 40);
      return { strip: parts.map((e) => ({ part: e.className, box: box(e) })), screen: [innerWidth, innerHeight],
        cards: near.map((c) => ({ card: box(c), heading: c.querySelector(".widget-heading, .widget-title, h2, h3") ? box(c.querySelector(".widget-heading, .widget-title, h2, h3")!) : null })) };
    }));
    await page.locator("iframe[name=phonefit]").screenshot({ path: path.join(out, `debug-p${index + 1}.png`) });
  }
  await fs.writeFile(path.join(out, "debug.json"), JSON.stringify(all, null, 1));
});

test("every widget fits its card", async () => {
  test.skip(search || normalSearch || !!process.env.EMBERDECK_PHONEFIT_DEBUG);
  if (findings.length) throw new Error(`${findings.length} finding(s), see ${path.join(out, "summary.txt")}:\n` +
    findings.slice(0, 20).map((f) => `${f.target} p${f.page} ${f.screen} text ${f.text} ${f.kind}: ${f.problem} ${f.detail}`).join("\n"));
});

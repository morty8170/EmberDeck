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
// every widget kind of the catalogue (and the sleep timer) at the sizes the editor offers (small, medium, large:
// devices/layout/sizes.ts), once on a device that may only look ("Nur ansehen": placeholders) and once with every right.
// The sweep (Test-Fit.ps1 -Sweep) goes through every other size a card can be pulled to or be given by the automatic
// arrangement, kind by kind (-Kinds clock,weather), and with -Look puts pictures of all of them on contact sheets. The
// family (-Family) only takes pictures: the cards of all kinds at the same size beside each other, a sheet per size.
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
import { appIcons, demoBundle, headsetSound } from "./demo-data";
import { deviceCaptures, hdrStates } from "./panelEntries";
import { defaultProfile, newWidget, profileSchema, widgetCatalog } from "../src/profile";
import { resolveDeviceLayout } from "../src/deviceLayouts";
import { allCapabilities, applyPreset, presets } from "../src/onboarding/presets";
import { clockDesigns, clockDials, withDesign, withFace } from "../src/clock/clockConfig";
import { sampleCustom, type Block, type CustomWidget, type DataSource } from "../src/custom";
import type { KitchenTimer } from "../src/kitchenTimer";
import { presetOf, smallestSize, type PresetId } from "../src/devices/layout/sizes";
import { deviceSizes } from "../src/preview/deviceSizes";
import { bezelGeometry } from "../src/preview/bezel";
import type { Insets } from "../src/shell/useSwipes";
import { previewAlwaysKeys, previewReads, previewScopeKeys } from "../src/preview/previewHost";
import { viewportForm } from "../src/remote/device";
import type { DeviceLayout, Media, Page as DeckPage, Profile, Widget, WidgetConfig, WidgetKind } from "../src/types";
import { setLanguage } from "../src/i18n";

const port = process.env.EMBERDECK_SHOWCASE_PORT ?? "9404";
const lang = process.env.EMBERDECK_SHOWCASE_LANG === "de" ? "de" : "en";
const out = path.resolve(process.env.EMBERDECK_QA_OUT ?? `../../artifacts/qa/phonefit-${lang}`);
const quick = process.env.EMBERDECK_FIT_QUICK === "1";
const only = process.env.EMBERDECK_FIT_ONLY?.split(",").map((s) => s.trim()).filter(Boolean);
const search = process.env.EMBERDECK_PHONEFIT_SEARCH === "1";
const normalSearch = process.env.EMBERDECK_PHONEFIT_NORMAL === "1";
/** EMBERDECK_PHONEFIT_SWEEP=1: every size of a kind instead of the layouts; EMBERDECK_FIT_KINDS=clock,weather: only these
 * kinds (matrix and sweep); EMBERDECK_PHONEFIT_LOOK=1: contact sheets of the sweep; EMBERDECK_PHONEFIT_DESIGN=glass;
 * EMBERDECK_PHONEFIT_FAMILY=1: instead, all kinds at the same size beside each other;
 * EMBERDECK_PHONEFIT_SIDES=phone-portrait,tablet-landscape: only these sides of the sweep; EMBERDECK_PHONEFIT_SIZES=3x2,6x4:
 * only these sizes, on one screen of each side (a quick look, no full check); EMBERDECK_PHONEFIT_TEXT=1.4: only this text
 * size, pictures as well; EMBERDECK_PHONEFIT_LOCALE=en-US: times and dates as this language writes them (6:00 PM),
 * whatever Windows is set to. */
const sweep = process.env.EMBERDECK_PHONEFIT_SWEEP === "1";
const looking = process.env.EMBERDECK_PHONEFIT_LOOK === "1";
const family = process.env.EMBERDECK_PHONEFIT_FAMILY === "1";
const onlyKinds = process.env.EMBERDECK_FIT_KINDS?.split(",").map((s) => s.trim()).filter(Boolean);
const onlySides = process.env.EMBERDECK_PHONEFIT_SIDES?.split(",").map((s) => s.trim()).filter(Boolean);
const onlySizes = process.env.EMBERDECK_PHONEFIT_SIZES?.split(",").map((s) => s.trim()).filter(Boolean);
const sweepTexts = process.env.EMBERDECK_PHONEFIT_TEXT ? [Number(process.env.EMBERDECK_PHONEFIT_TEXT)] : quick ? [1] : [1, 1.4];
const design = process.env.EMBERDECK_PHONEFIT_DESIGN === "glass" ? "glass" as const : "classic" as const;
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
  view: { name: "Demo-Pixel", tier: "view", scopes: viewScopes, haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false },
  all: { name: "Demo-Pixel", tier: "launch", scopes: allScopes, haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true },
} as const;
type Rights = keyof typeof rights;

// ---- Layouts ----
type Placement = { x: number; y: number; w: number; h: number };
/** A kind's place sizes in landscape (12 × 6) and portrait (6 × 12) cells at one of the editor's sizes. */
function sizeOf(kind: WidgetKind, size: PresetId, form: Form): Sizes {
  const { landscape, portrait } = presetOf(kind, form, size);
  return { land: landscape, port: portrait };
}

/** `beats`: that many more states arrive after the page opened (a built widget's graph has one value per state). */
interface Entry { label: string; kind: WidgetKind; config: WidgetConfig; state?: (ids: readonly string[]) => EntryState; beats?: number }
/** What the widgets of an entry (their ids) are told instead of the demo data: a command's answer, parts of the snapshot;
 * the device's rights and the profile's settings and shortcuts where an entry needs others. */
interface EntryState { answers?: Record<string, unknown>; patch?: Record<string, unknown>; rights?: (typeof rights)[Rights]; settings?: Partial<Profile["settings"]>; shortcuts?: Profile["shortcuts"] }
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
  markets: { marketSymbols: [{ id: "pf-m1", kind: "crypto", symbol: "ember-coin", name: "Ember Coin" }, { id: "pf-m2", kind: "crypto", symbol: "spark-token", name: "Spark Token" },
    { id: "pf-m3", kind: "stock", symbol: "SMPL", name: "Sample Corp" }, { id: "pf-m4", kind: "stock", symbol: "DMX", name: "Demo World Index" }] },
  github: { githubRepos: ["demo-org/ember-tools"] },
  agents: { agent: "codex" },
};
/** Every kind of the catalogue, and the sleep timer (a variant that is live while the kitchen timer is not). */
const entries: Entry[] = ([
  ...(Object.keys(widgetCatalog) as WidgetKind[]).map((kind) => ({ label: kind, kind, config: structuredClone(demoConfig[kind] ?? {}) })),
  { label: "timer:sleep", kind: "timer", config: { timerMode: "sleep" } },
] satisfies Entry[]).filter((entry) => !onlyKinds || onlyKinds.includes(entry.kind) || onlyKinds.includes(entry.label));

/** Lists with none, one, two and many entries; the later texts are the ones that need the most room. */
const texts = de ? ["Paket abholen", "Unterlagen für die Steuer zusammensuchen und einscannen", "Zahnarzt anrufen", "Geburtstagsgeschenk für Alex besorgen", "Wäsche", "Fahrradreifen wechseln, bevor es am Wochenende losgeht", "Pflanzen gießen"]
  : ["Pick up the parcel", "Find and scan the papers for the tax return", "Call the dentist", "Buy a birthday present for Alex", "Laundry", "Change the bicycle tyres before the weekend trip", "Water the plants"];
const story = de ? "Am Samstag zuerst zum Markt, danach das Paket abholen und die Lampe zurückbringen. Abends kommen Alex und Sam zum Essen, bis dahin Tisch aufbauen und Getränke kalt stellen."
  : "On Saturday first to the market, then pick up the parcel and return the lamp. Alex and Sam come for dinner in the evening; set up the table and chill the drinks before.";
const someNotes = (count: number): WidgetConfig => ({ notes: Array.from({ length: count }, (_, i) => ({ id: `pf-note-${i}`, title: i % 3 === 1 ? texts[1] : `${de ? "Notiz" : "Note"} ${i + 1}`,
  text: i % 3 === 0 ? `# ${texts[0]}\n${story}\n- ${texts[2]}\n- [x] ${texts[4]}\n- [ ] ${texts[3]}\n${story}` : i % 3 === 1 ? texts[4] : story })) });
const someTasks = (count: number, done = 0): WidgetConfig => ({ lists: [{ id: "pf-list", title: de ? "Heute" : "Today",
  items: Array.from({ length: count }, (_, i) => ({ id: `pf-task-${i}`, text: texts[i % texts.length], done: i < done })) }] });
const answer = (method: string, result: unknown) => () => ({ answers: { [method]: result } });
/** Headlines from one word to three lines, with the long words of the language; one has no summary. */
const stories: [title: string, summary: string][] = de ? [
  ["Geschwindigkeitsbegrenzung auf der Stadtautobahn: Warum der Streit wieder aufflammt", "Anwohner wollen mehr Ruhe, Pendler weniger Stau. Der Stadtrat entscheidet im Januar."],
  ["Glatteis", "Auf Nebenstraßen bleibt es bis zum späten Vormittag gefährlich glatt."],
  ["Neues Werkzeug macht das Dashboard für zu Hause einfacher", "Ein kurzer Blick darauf, wie kleine Bildschirme neben dem PC zu nützlichen Bedienfeldern werden."],
  ["Wochenmarkt kehrt auf den alten Stadtplatz zurück", ""],
  ["Fünf Tipps für einen leiseren und kühleren Spiele-PC", "Lüfterkurven, Staubfilter und Energiepläne, Schritt für Schritt erklärt."],
  ["Radweg am Fluss öffnet nächsten Monat", "Die neue Strecke verbindet den Bahnhof mit dem Hafenviertel."],
] : [
  ["Central bank holds interest rates steady as inflation cools more slowly than forecast", "Economists now expect the first cut in early summer. Savers can wait, borrowers have to."],
  ["Black ice", "Side roads stay slippery until late in the morning."],
  ["New open-source tool makes home dashboards easier to share", "A short look at how small screens next to the PC turn into useful control panels."],
  ["Weekend market returns to the old town square", ""],
  ["Five tips for a quieter, cooler gaming PC", "Fan curves, dust filters and power plans, explained step by step."],
  ["Cycle path along the river opens next month", "The new route connects the station with the harbour district."],
];
/** `count` headlines, some with a picture; `failed`: one of the two feeds does not answer. */
const headlines = (count: number, failed = false) => answer("feeds.read", { feeds: bundle.features.feeds.feeds.map((f, i) => (failed && i === 1 ? { ...f, ok: false, error: "Zeitüberschreitung: Der Feed antwortet nicht." } : f)),
  items: Array.from({ length: count }, (_, i) => ({ ...bundle.features.feeds.items[i % 6], title: stories[i % 6][0], summary: stories[i % 6][1], id: `pf-news-${i}`, published: Date.now() - (i * 50 + 4) * 60_000 })) });
const symbolNames = ["Ember Coin", "Spark Token", "Sample Corp", "Demo Core Global Equity Index Fund", "Tide"];
const symbols = (count: number): WidgetConfig => ({ marketSymbols: Array.from({ length: count }, (_, i) => ({ id: `pf-s${i}`, kind: i % 4 < 2 ? "crypto" : "stock", symbol: `s${i}`, name: symbolNames[i % 5] })) });
/** Prices from a fraction of a cent to six digits; `failed`: the provider does not answer and one symbol is unknown. */
const prices = (count: number, failed = false) => answer("markets.quotes", { ...bundle.features.quotes, stale: failed ? Date.now() - 3_600_000 : null,
  quotes: Array.from({ length: count }, (_, i) => ({ ...bundle.features.quotes.quotes[i % 4], symbol: `s${i}`, price: [98_765, 1.0842, 187.26, 0.000_012_34, 123_456][i % 5],
    ...(failed && i === 1 ? { price: null, changePercent: null, chart: [], error: "Kein Kurs" } : {}) })) });
const messages = (count: number) => answer("notifications.list", Array.from({ length: count }, (_, i) => ({ id: `pf-message-${i}`, source: ["Hardware", "Home Assistant", "Claude Code"][i % 3],
  title: texts[(i * 3 + 1) % texts.length], message: i % 4 === 3 ? null : story, priority: i % 3 === 0 ? "high" : "normal", time: new Date(Date.now() - (i * 47 + 6) * 60_000).toISOString(), read: false })));
const noPictures = (folder = false) => answer("photos.list", { found: false, exists: folder, unsupported: folder ? 37 : 0, missing: 0, items: [] });
/** One upright picture with a camera's file name; the others of its list are gone. */
const onePicture = answer("photos.list", { found: true, missing: 3, items: [{ url: bundle.covers["demo-tide"], name: "IMG_20260912_183022_Panorama", date: Date.UTC(2026, 8, 12, 12) }] });
/** A folder with more pictures than the frame lists. */
const fullFolder = answer("photos.list", { ...bundle.features.photos, truncated: true, items: Array.from({ length: 500 }, (_, i) => bundle.features.photos.items[i % bundle.features.photos.items.length]) });
/** Appointments for the calendar: the first in 40 minutes, the later ones with the texts that need the most room. */
const appointments = (count: number) => {
  const titles = de
    ? ["Teambesprechung", "Training", "Zahnarzt", "Paket abholen", "Elternabend in der Grundschule", "Abendessen mit Alex und Sam", "Auto in die Werkstatt bringen", "Projektplanung für das nächste Quartal"]
    : ["Team call", "Workout", "Dentist", "Pick up the parcel", "Parents' evening at the school", "Dinner with Alex and Sam", "Take the car to the garage", "Planning for the next quarter"];
  return Array.from({ length: count }, (_, i) => {
    const start = Math.ceil((Date.now() + (40 + i * 460) * 60_000) / 900_000) * 900_000;
    return { calendar: de ? "Familie" : "Family", title: titles[i % titles.length], start: new Date(start).toISOString(), end: new Date(start + 3_600_000).toISOString(),
      allDay: false, ...(i % 3 === 1 ? { location: de ? "Musterstraße 12, Musterstadt" : "12 Sample Street, Sampletown" } : {}) };
  });
};
/** Appointments as written: `from` in minutes from now, or `day` (a whole day, counted from today) for `days` days. */
const dates = (failed: string[], ...list: { title: string; from?: number; minutes?: number; day?: number; days?: number; location?: string }[]) => answer("ha.events", { failed,
  events: list.map(({ title, from = 0, minutes = 60, day, days = 1, location }) => {
    const date = (add: number) => { const d = new Date(); d.setDate(d.getDate() + add); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const at = (add: number) => new Date(Math.round((Date.now() + add * 60_000) / 300_000) * 300_000).toISOString();
    return { calendar: de ? "Familie" : "Family", title, allDay: day !== undefined, ...(location ? { location } : {}), ...(day === undefined ? { start: at(from), end: at(from + minutes) } : { start: date(day), end: date(day + days) }) };
  }) });
/** Minutes from now until a time of day `days` days ahead. */
const until = (days: number, hour: number, minute = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, minute, 0, 0); return (d.getTime() - Date.now()) / 60_000; };
const practice = de ? "Praxis am Stadtpark, Musterstraße 12, 12345 Musterstadt" : "Practice at the City Park, 12 Sample Street, Sampletown";
const further = [{ title: de ? "Zahnarzt" : "Dentist", from: until(1, 10, 15), location: practice }, { title: de ? "Elternabend in der Grundschule" : "Parents' evening at the primary school", from: until(1, 19, 30), minutes: 90 },
  { title: de ? "Auto in die Werkstatt bringen" : "Take the car to the garage", from: until(3, 8) }, { title: de ? "Abendessen mit Alex und Sam" : "Dinner with Alex and Sam", from: until(4, 18, 45), location: de ? "Musterstraße 12" : "12 Sample Street" }];
/** A sleep timer that is on. */
const asleep = (over: Record<string, unknown>) => () => ({ patch: { sleepTimer: { active: true, mode: "time", paused: false, endsAt: Date.now() + 1_500_000, left: 1500, total: 2700, fade: 60, fading: false, ...over } } });
/** A kitchen timer; the answer's own clock stands still, so the time shown does too. */
const kitchen = ({ left, ringing, ...timer }: Partial<KitchenTimer> & { left?: number }) => (ids: readonly string[]): EntryState => {
  const now = Date.now();
  const all = { duration: 1500, remaining: 1500, dndSet: false, ...timer, end: left ? now + left * 1000 : null, ringing: ringing ? now : null };
  return { answers: { "timer.read": { now, timers: Object.fromEntries(ids.map((id) => [id, all])) } } };
};
const plainClock: WidgetConfig = de ? {} : { clockHours: "12" };
/** Built widgets (the widget builder): every kind of block alone, then what people make of them. */
const sensor = (id: string): DataSource => ({ kind: "sensor", id }), home = (entity: string): DataSource => ({ kind: "ha", entity });
const built = (layout: CustomWidget["layout"], blocks: Omit<Block, "id">[], columns?: number): WidgetConfig =>
  ({ custom: { layout, ...(columns ? { columns } : {}), blocks: blocks.map((block, i) => ({ id: `pf-block-${i}`, ...block })) } });
const parts = {
  cpu: { type: "ring", label: "CPU", source: sensor("windows/cpu/load"), unit: "%", min: 0, max: 100 },
  heat: { type: "value", label: "GPU", source: sensor("/gpu-demo/0/temperature/0"), unit: "°C", color: "#ffb05c" },
  ram: { type: "bar", label: de ? "Arbeitsspeicher" : "Memory", source: sensor("windows/ram/load"), unit: "%" },
  load: { type: "graph", label: de ? "GPU-Last" : "GPU load", source: sensor("/gpu-demo/0/load/0"), unit: "%" },
  clock: { type: "text", label: de ? "Uhrzeit" : "Time", source: { kind: "time", field: "time" } },
  lamp: { type: "toggle", label: de ? "Stehlampe" : "Floor lamp", source: home("light.desk"), action: { kind: "ha", entity: "light.desk" } },
  ceiling: { type: "toggle", label: de ? "Deckenlicht Wohnzimmer" : "Living room ceiling light", source: home("light.ceiling"), action: { kind: "ha", entity: "light.ceiling" } },
  hall: { type: "toggle", label: de ? "Flur" : "Hall", source: home("light.hall"), action: { kind: "ha", entity: "light.hall" } },
  fan: { type: "toggle", label: de ? "Ventilator" : "Fan", source: home("switch.fan"), action: { kind: "ha", entity: "switch.fan" } },
  mute: { type: "button", label: de ? "Mikro stumm" : "Mute mic", action: { kind: "deck", action: "micMute" } },
  cinema: { type: "button", label: de ? "Filmabend im Wohnzimmer" : "Film night in the living room", action: { kind: "ha", entity: "scene.evening" } },
  volume: { type: "button", label: de ? "Musik" : "Music", source: { kind: "audio", field: "volume" }, unit: "%", action: { kind: "deck", action: "mediaToggle" } },
  outside: { type: "value", label: de ? "Draußen" : "Outside", source: home("sensor.outside"), unit: "°C", decimals: 1 },
  washer: { type: "value", label: de ? "Waschmaschine" : "Washing machine", source: home("sensor.washer") },
  meter: { type: "value", label: de ? "Stromverbrauch seit Jahresbeginn" : "Power used since the start of the year", source: { kind: "formula", expr: "1234567.89", vars: {} }, unit: de ? "kWh/Monat" : "kWh/month", decimals: 2 },
  picture: { type: "image", label: de ? "Bild" : "Picture", image: bundle.snapshot.media?.cover ?? undefined },
} satisfies Record<string, Omit<Block, "id">>;
/** Home Assistant with a sensor, a device it cannot reach ("light.hall") and one it does not know ("sensor.washer"). */
const house = (haStatus = "Verbunden") => () => ({ patch: { haStatus, haControls: [...bundle.snapshot.haControls ?? [],
  { id: "sensor.outside", domain: "sensor", state: "-7.4", name: "Outside" }, { id: "light.hall", domain: "light", state: "unavailable", name: "Hall" }] } });
const builtEntries: Entry[] = Object.entries<Omit<Entry, "label" | "kind">>({
  text: { config: built("row", [{ type: "text", label: de ? "Heute" : "Today", text: texts[6] }]) },
  story: { config: built("row", [{ type: "text", text: story }]) },
  // As the host sends a block only a later version knows (Services/NewerValues.cs).
  newer: { config: built("row", [{ type: "newer" as never, label: "HDR" }, parts.heat]) },
  "newer-one": { config: built("row", [{ type: "newer" as never, label: de ? "Bildschirm im Arbeitszimmer" : "Screen in the study" }]) },
  value: { config: built("row", [parts.heat]) },
  number: { config: built("row", [parts.meter]) },
  ring: { config: built("row", [parts.cpu]) },
  bar: { config: built("row", [parts.ram]) },
  graph: { config: built("row", [parts.load]), beats: 30 },
  image: { config: built("row", [parts.picture]) },
  button: { config: built("row", [parts.mute]) },
  action: { config: built("row", [{ ...parts.outside, action: parts.mute.action }]), state: house() },
  actions: { config: built("grid", [{ ...parts.heat, action: parts.mute.action }, { ...parts.outside, action: parts.mute.action }, parts.mute], 2), state: house() },
  buttons: { config: built("row", [parts.mute, parts.cinema, parts.volume, { ...parts.mute, label: de ? "Szene" : "Scene" }, { ...parts.mute, label: undefined }]) },
  toggle: { config: built("row", [parts.lamp]) },
  toggles: { config: built("column", [parts.lamp, parts.ceiling, parts.hall, parts.fan]), state: house() },
  sample: { config: { custom: sampleCustom() } },
  column: { config: built("column", [parts.clock, parts.ram, parts.outside, parts.lamp]), state: house() },
  values: { config: built("grid", [{ ...parts.heat, size: "l" }, { ...parts.cpu, type: "value" }, parts.outside, parts.washer, parts.meter, { ...parts.ram, type: "value", size: "s" }], 3), state: house() },
  many: { config: built("grid", [parts.cpu, parts.heat, parts.ram, parts.load, parts.clock, parts.picture, parts.lamp, parts.ceiling, parts.mute, parts.cinema, parts.outside, { type: "text", text: story }], 4), state: house(), beats: 30 },
  offline: { config: built("grid", [parts.outside, parts.washer, parts.lamp, parts.hall], 2), state: house("Getrennt") },
}).map(([name, entry]) => ({ label: `custom:${name}`, kind: "custom", ...entry }));
/** Open windows: icons as the host sends them, long titles, the same program several times. */
const program = (letter: string, color: string) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="8" fill="${color}"/><text x="16" y="23" font-family="Segoe UI" font-size="20" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`).toString("base64")}`;
const programs: Record<string, string> = { browser: program("B", "#2f7de1"), editor: program("E", "#7a5cd6"), files: program("F", "#d99a2b"), mail: program("M", "#2a9d6f"), player: program("P", "#d6455d") };
const openWindows = (count: number) => answer("windows.list", (de ? [
  ["Projektplanung für das nächste Quartal – Editor", "editor"], ["Fahrplanauskunft Musterstadt – Browser", "browser"], ["Rechnungen", "files"],
  ["Rezepte für die Woche – Browser", "browser"], ["Posteingang (12) – Mail", "mail"], ["Projektplanung für das nächste Jahr – Editor", "editor"], ["Slow Ember", "player"],
  ["Downloads", "files"], ["Anleitung zum Einrichten der Lampen im Wohnzimmer und im Flur – Browser", "browser"], ["Einkaufsliste – Editor", "editor"],
] : [
  ["Project planning for the next quarter – Editor", "editor"], ["Timetable Sampletown – Browser", "browser"], ["Invoices", "files"],
  ["Recipes for the week – Browser", "browser"], ["Inbox (12) – Mail", "mail"], ["Project planning for the next year – Editor", "editor"], ["Slow Ember", "player"],
  ["Downloads", "files"], ["How to set up the lamps in the living room and in the hall – Browser", "browser"], ["Shopping list – Editor", "editor"],
]).concat(Array.from({ length: 5 }, (_, i) => [`${texts[i]} – Browser`, "browser"])).slice(0, count)
  .map(([title, process], i) => ({ id: `pf-window-${i}`, title, process, minimized: i % 5 === 2, icon: programs[process] })));
/** The media player with other values (a patch replaces the whole player); null: nothing plays. */
const player = (values: Partial<Media> | null, more: EntryState = {}) => (): EntryState => ({ answers: more.answers,
  patch: { media: values ? { ...bundle.snapshot.media, positionAt: Date.now(), ...values } : { available: false }, ...more.patch } });
const longNames: Partial<Media> = de
  ? { title: "Nachtfahrt durch die Stadt, wenn alle Lichter ausgehen (Live im Demo-Studio)", artist: "Demo Ensemble mit dem Kammerorchester Musterstadt", album: "Afterglow Sessions – die vollständigen Aufnahmen" }
  : { title: "Driving through the city when all the lights go out (live at the Demo Studio)", artist: "Demo Ensemble with the Sampletown Chamber Orchestra", album: "Afterglow Sessions – the complete recordings" };
/** Spotify's player and its queue in one answer (the bench answers by a command's name). */
const spotify = { connected: true, active: true, playing: true, track: bundle.spotify.current, current: bundle.spotify.current, liked: true, items: bundle.spotify.next };
const musicApps = ["Demo-Player", "Sample Radio", "Podcast Box"].map((name, i) => ({ id: `pf-app-${i}`, name, icon: null, running: i === 0 }));
/** The demo's weather with other numbers: `add` degrees, another condition; `minutes`: kept for that long after a failed refresh. */
const sky = (code: number, add = 0, minutes = 0) => {
  const { data } = bundle.weather, more = (list: readonly number[]) => list.map((n) => n + add);
  return answer("weather.read", { ...bundle.weather, updatedAt: new Date(Date.now() - minutes * 60_000).toISOString(), ...(minutes ? { stale: "Open-Meteo ist nicht erreichbar." } : {}), data: { ...data,
    current: { ...data.current, temperature_2m: data.current.temperature_2m + add, weather_code: code }, hourly: { ...data.hourly, temperature_2m: more(data.hourly.temperature_2m) },
    daily: { ...data.daily, temperature_2m_max: more(data.daily.temperature_2m_max), temperature_2m_min: more(data.daily.temperature_2m_min) } } });
};
const place = { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" } as const, farPlace = de ? "Bad Musterstadt an der langen Saale" : "Little Sampletown on the Long River";
/** A device that may only look; `listener`: that may see the voice channel. */
const viewer = () => ({ rights: rights.view }), listener = () => ({ rights: { ...rights.view, scopes: [...viewScopes, "discordVoice"] } });
/** The PC's sound as Windows names it in this language: outputs, microphones and programs. */
const outputNames = de ? ["Lautsprecher (Demo Audio)", "Kopfhörer (Demo Headset)", "Monitor (Demo Display)", "Digitalausgang (S/PDIF) (Demo Audio)", "Fernseher (Demo TV)", "Lautsprecher (USB-Audio)"]
  : ["Speakers (Demo Audio)", "Headphones (Demo Headset)", "Monitor (Demo Display)", "Digital Output (S/PDIF) (Demo Audio)", "TV (Demo TV)", "Speakers (USB Audio)"];
const longOutputs = de ? ["Digitalausgang mit Raumklang (Demo High Definition Audio)", "Kopfhörer im Wohnzimmer (Demo Headset Pro Wireless)", "Lautsprecher (Demo Audio)"]
  : ["Digital Output with Virtual Surround (Demo High Definition Audio)", "Living Room Headphones (Demo Headset Pro Wireless)", "Speakers (Demo Audio)"];
const soundApps = de ? ["Demo-Player", "Skyline Drift", "Browser", "Sprachchat", "Musik", "Videoschnitt Studio", "Podcast", "Radio", "Aufnahme", "Spiele-Launcher", "Videokonferenz", "Wecker"]
  : ["Demo Player", "Skyline Drift", "Browser", "Voice Chat", "Music", "Video Editing Studio", "Podcast", "Radio", "Recorder", "Game Launcher", "Video Conference", "Alarm Clock"];
const longSoundApps = de ? ["Demo-Aufnahmestudio Professional", "The Long Road Beyond the Northern Mountains", "Bildschirmübertragung"]
  : ["Demo Recording Studio Professional", "The Long Road Beyond the Northern Mountains", "Videoconferencing"];
const soundIcons = [appIcons.player, appIcons.game, appIcons.browser, appIcons.chat];
const sound = ({ outputs = outputNames.slice(0, 2), apps = soundApps.slice(0, 4), volume = .62, mute = false }: { outputs?: string[]; apps?: string[]; volume?: number; mute?: boolean } = {}) => () => ({ patch: { audio: {
  devices: [...outputs.map((name, i) => ({ id: `pf-out-${i}`, name, flow: "Render", volume, mute, active: i === 0 })),
    { id: "pf-mic", name: de ? "Mikrofon (Demo Headset)" : "Microphone (Demo Headset)", flow: "Capture", volume: .8, mute, active: true }],
  levels: true, sessions: apps.map((name, i) => ({ id: `pf-app-${i}`, deviceId: "pf-out-0", name, title: name, icon: soundIcons[i] ?? null, pid: 100 + i, volume: [.8, .65, .4, 1, .05, .3][i % 6], mute: mute && i % 2 === 0, playing: true, heard: "now", game: i === 1 })) } } });
/** The PC's microphone muted, or none at all (null). */
const microphone = (mute: boolean | null) => () => ({ patch: { audio: { ...bundle.snapshot.audio,
  devices: bundle.snapshot.audio!.devices.flatMap((d) => (d.flow !== "Capture" ? [d] : mute === null ? [] : [{ ...d, mute }])) } } });
/** The OLED cover: on, no second monitor, a monitor still to be chosen on the PC. */
const cover = (monitors: number, oledActive = false, oledTarget: string | null = null) => answer("display.list", { oledActive, oledTarget,
  monitors: Array.from({ length: monitors }, (_, i) => ({ id: `demo-${i + 1}`, label: `Display ${i + 1}`, primary: i === 0, panel: i === 1 })) });
/** A Discord call: the PC's own user, then others (the third muted, the sixth deaf, the seventh muted on this PC only). */
const people = ["Demo", "Alex", "Robin", "Sam", "Kim", "Noa", "Jules", "Mika", "Aurelia von Sternberg", "Toni", "Bea", "Charlie"];
const call = (count: number, { name = "Game night", mute = false, deaf = false, talking = [1] }: { name?: string; mute?: boolean; deaf?: boolean; talking?: number[] } = {}) => () => {
  const discord = bundle.snapshot.discord!;
  return { patch: { discordSpeaking: talking.map((i) => String(1001 + i)), discord: { ...discord, audio: { ...discord.audio, mute, deaf },
    voice: { ...discord.voice!, name, voice_states: people.slice(0, count).map((nick, i) => ({ nick, user: { id: String(1001 + i), username: nick.toLowerCase(), global_name: nick }, mute: i === 6,
      voice_state: { self_mute: i ? i === 2 : mute || deaf, self_deaf: i ? i === 5 : deaf } })) } } } };
};
/** Games: names of one to nine words; the demo's covers, a picture that is wider than high, a program's icon and none at all. */
const gameNames = ["Skyline Drift", "Tidebound", "The Long Road Beyond the Northern Mountains", "Emberfall", "Orchard Keepers 2", "Hollow Signal", "Rally of the Seven Valleys", "Nox", "Starlit Harbour: Definitive Edition", "Kite Runner's League",
  "Lanternwood", "Mechanized Farming Simulator", "Paper Kingdoms", "Deep Current", "Ridge", "Weltraumbahnhof", "Fjordland Stories", "Midnight Courier", "Glasshouse", "Old Town Mysteries"];
const programIcon = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMUlEQVR4nGP8z8Dwn4ECwESJ5lEDRg0YNWAwGcBCiuL/DAz/GRgYGBhJ0cxIqQsAZ3QFH5SSg1kAAAAASUVORK5CYII=";
/** A cover with its game's name on it, as real ones have it. */
const titled = (cover: string, title: string) => {
  const words = title.split(" "), size = Math.min(110, 900 / Math.max(...words.map((word) => word.length)));
  return `data:image/svg+xml;base64,${Buffer.from(Buffer.from(cover.split(",")[1], "base64").toString().replace("</svg>",
    `<g font-family="Segoe UI" font-weight="800" font-size="${size}" fill="#fff" text-anchor="middle">${words.map((word, i) => `<text x="300" y="${540 + i * size}">${word}</text>`).join("")}</g></svg>`)).toString("base64")}`;
};
const demoCovers = Object.values(bundle.covers), demoHeroes = Object.values(bundle.heroes);
bundle.library.forEach(({ id, title }) => { bundle.covers[id] = titled(bundle.covers[id], title); });
gameNames.forEach((name, i) => { if (i % 5 !== 3) bundle.covers[`pf-game-${i}`] = i % 7 === 5 ? programIcon : i % 6 === 4 ? demoHeroes[i % demoHeroes.length] : titled(demoCovers[i % demoCovers.length], name); });
const library = (...names: string[]) => answer("games.library", names.map((title, i) => ({ id: `pf-game-${gameNames.indexOf(title)}`, title, source: ["Steam", "Epic Games", "GOG"][i % 3],
  lastPlayed: i < 12 ? Math.floor(Date.now() / 1000) - i * i * 43_200 : null })));
const playing = (game: object = {}, fps: object = {}) => () => ({ patch: { game: { ...bundle.gamingSnapshot.game, ...game }, fps: { ...bundle.gamingSnapshot.fps, ...fps } } });
const friendNames = ["Nova", "Maximiliane von Hohenstein-Rabenau", "Pixel Fox", "Juniper", "Bo", "Aurelia Sternberg", "Cassidy", "Dorian", "Elke", "Finch", "Gwen", "Hollis", "Ines", "Jasper", "Kestrel", "Lumi", "Marlow", "Nils", "Ottilie", "Piet",
  "Quinn", "Rosalie", "Sven", "Tilda", "Ulf"];
/** `count` friends from `from` on: every sixth plays, the others are online, busy or away. */
const friendList = (count: number, from = 0, more: object = {}) => answer("steam.friends", { ...bundle.features.friends, friends: friendNames.slice(from, from + count).map((name, i) => ({ ...bundle.features.friends.friends[i % 4],
  id: `7656119000000${1000 + i}`, name, game: (i + from) % 6 === 1 ? gameNames[2 + i] : null, state: ["online", "online", "away", "busy"][i % 4] })), ...more });
/** Repositories with small and large numbers; every second build failed, every third repository has none. */
const repositories = (names: readonly string[], change: (repo: any, index: number) => object = () => ({}), rate: object = {}) => {
  const { github } = bundle.features, facts = [[1284, 15_890, 14, 3], [58, 912, 2, 0], [20_431, 1_284_390, 212, 18], [7, 0, 0, 0]];
  return { config: { githubRepos: names.map((name) => `demo-org/${name}`) }, state: answer("github.repos", { ...github, rate: { ...github.rate, ...rate }, repos: names.map((name, i) => {
    const [stars, downloadsTotal, openIssues, openPulls] = facts[i % 4];
    const repo = { ...github.repos[0], repo: `demo-org/${name}`, name, stars, downloadsTotal, openIssues, openPulls, actions: i % 3 === 2 ? null : { ...github.repos[0].actions, conclusion: i % 2 ? "failure" : "success" } };
    return { ...repo, ...change(repo, i) };
  }) }) };
};
/** Shortcuts with their real names: short ones, compound words, a game's name of nine words, and one without a space. */
const starts = de
  ? ["Browser", "Projekte", "Musik", "Spiele", "Notepad", "Rechner", "Einstellungen", "Bildbearbeitung", "Mail", "Der lange Weg jenseits der nördlichen Berge: Winterausgabe", "Videoschnitt", "Systemsteuerung", "Quartalsabrechnung_final.xlsx", "Musikproduktion"]
  : ["Browser", "Projects", "Music", "Games", "Notepad", "Calculator", "Settings", "Photo editor", "Mail", "The Long Road Beyond the Northern Mountains: Winter Edition", "Video editor", "Control Panel", "Quarterly_report_final.xlsx", "Task Manager"];
const someStarts = (count: number) => () => ({ shortcuts: starts.slice(0, count).map((label, i) => ({ id: `pf-start-${i}`, label, type: "app" as const, target: `C:\\Demo\\${i}.exe` })) });
/** Devices at home: with a value to drag, on, off and out of reach, and names of one to five words. */
const household = [["light.desk", "on", de ? "Stehlampe" : "Floor lamp", { brightness: 166, supported_color_modes: ["brightness"] }], ["light.ceiling", "off", de ? "Deckenlampe" : "Ceiling light"], ["switch.fan", "on", de ? "Ventilator" : "Fan"],
  ["scene.evening", "2026-12-08T18:00:00Z", de ? "Abend" : "Evening"], ["cover.living", "open", de ? "Rollladen Wohnzimmer" : "Living room shutter", { current_position: 60, supported_features: 15 }], ["climate.bath", "heat", de ? "Heizung Bad" : "Bathroom heating", { current_temperature: 21, temperature: 22 }],
  ["media_player.kitchen", "playing", de ? "Lautsprecher in der Küche" : "Speaker in the kitchen", { volume_level: .4, supported_features: 4 }], ["light.hall", "unavailable", de ? "Flur" : "Hall"], ["script.night", "off", de ? "Gute Nacht" : "Good night"],
  ["switch.pump", "off", de ? "Umwälzpumpe" : "Circulation pump"], ["light.stairs", "on", de ? "Treppenhausbeleuchtung" : "Staircase lights", { brightness: 26, supported_color_modes: ["brightness"] }], ["input_boolean.guests", "on", de ? "Gäste" : "Guests"]] as const;
const homeStates = household.map(([id, state, name, attributes]) => ({ id, domain: id.split(".")[0], state, name, attributes }));
// The demo's home is English: its names in a German run.
for (const c of bundle.snapshot.haControls ?? []) c.name = homeStates.find(({ id }) => id === c.id)?.name ?? c.name;
const switches = (count: number, haStatus = "Verbunden") => ({ config: { haEntities: household.slice(0, count).map(([id]) => id) }, state: () => ({ patch: { haStatus, haControls: homeStates } }) });
/** Drives, batteries and power plans as a device gets them: without the names a person gave them, the plans by a handle and
 * in the language of Windows. */
const drives = (count: number, more: object = {}, temperatureIssue?: string) => () => ({ patch: { storage: { at: Date.now(), error: null, ...more, drives: Array.from({ length: count }, (_, i) => ({
  letter: `${"CDEFGHIJ"[i]}:`, label: "", format: "NTFS", model: ["Demo NVMe SSD Pro 1TB", "Demo SSD 2TB", "Demo Hard Disk 4TB", "Demo SSD Evo 500GB", "Demo USB Stick", null][i % 6],
  media: ["nvme", "ssd", "hdd", "ssd", "usb", "network"][i % 6], total: [1.000_2e12, 2.000_4e12, 4.000_8e12, 5.001e11, 6.21e10, 8.001_6e12][i % 6], free: [3.18e11, 1.64e11, 2.61e12, 7.1e10, 4.4e9, 1.02e12][i % 6],
  health: "healthy", temperatureIssue, temperature: i % 6 < 4 && !temperatureIssue ? 33 + i * 3 : null, life: i % 6 < 2 ? 97 - i * 6 : null, read: i ? 0 : 14_200_000, write: i ? 120_000 : 2_900_000, ready: true })) } } });
const batteries = (types: readonly string[], more: object = {}) => () => ({ patch: { batteries: { at: Date.now(), error: null, unsupported: [], ...more, devices: types.map((type, i) => ({
  id: `pf-battery-${i}`, name: "", type, connection: ["receiver", "bluetooth", "bluetooth", "wireless"][i % 4], level: [78, 54, 17, 92, 100, 35, null, 66][i % 8], charging: i === 3, connected: i !== 5, source: "Bluetooth", approximate: i === 7 })) } } });
const plans = (names: readonly string[], active = 0) => () => ({ patch: { powerPlan: { active: `pf-plan-${active}`, error: null, plans: names.map((name, i) => ({ id: `pf-plan-${i}`, name, builtIn: i < 4 })) } } });
const planNames = de ? ["Ausbalanciert", "Energiesparmodus", "Höchstleistung", "Ultimative Leistung", "Leise am Abend", "Spielen", "Videoschnitt und Rendern"]
  : ["Balanced", "Power saver", "High performance", "Ultimate Performance", "Quiet evenings", "Gaming", "Video editing and rendering"];
/** The usage limits of both agents, changed: used percent and minutes until the reset (5 hours, week), or none. */
const usage = (codex: Record<string, unknown>, claude: Record<string, unknown> = {}) => () => ({ patch: { codex: { ...bundle.snapshot.codex, ...codex }, claude: { ...bundle.snapshot.claude, ...claude } } });
const used = (short: number, week: number) => { const now = Math.floor(Date.now() / 1000); return { limits: { rateLimits: {
  primary: { usedPercent: short, windowDurationMins: 300, resetsAt: now + 8040 }, secondary: { usedPercent: week, windowDurationMins: 10080, resetsAt: now + 260_000 } } } }; };
/** Outside a call, with as many favourites as asked for. */
const noCall = (favorites: number, more: object = {}) => () => ({ ...more, patch: { discord: { ...bundle.snapshot.discord, voice: undefined } }, settings: { discordFavorites:
  (de ? ["Spieleabend", "Lounge", "Besprechungsraum", "Musik", "Schach", "Filmabend", "Technik", "Ruhezone", "Lernen"] : ["Game night", "Lounge", "Brainstorming", "Music", "Chess", "Film night", "Workshop", "Quiet zone", "Homework"])
    .slice(0, favorites).map((name, i) => ({ id: String(2001 + i), name, guildId: "3001", guildName: i % 3 ? "Demo-Server" : "Board Games" })) } });
const wholeClock: WidgetConfig = { showSeconds: true, clockHours: "12", clockWeek: true, timeZone: "Asia/Tokyo" };
/** Other live readings than the demo's, and the network line's with some of its values changed. */
const readings = (patch: () => Record<string, unknown>) => (): EntryState => ({ patch: patch() });
const line = (net: Record<string, unknown>) => readings(() => ({ network: { ...bundle.snapshot.network, ...net } }));
/** What only the sweep looks at (-Kinds news: the news with all of these, -Kinds news:one: this one alone): every clock
 * design, plain (in English with AM/PM, also the digital one) and with everything it can show; lists with none, one, two and many entries; timers while they run or ring;
 * the media player with long names, with hardly any, with Spotify's extras and with nothing playing. */
const sweepEntries: Entry[] = [...entries, ...([
  ...(["numbers", "bars", "graph"] as const).map((display): Entry => ({ label: `sensors:vram-${display}`, kind: "sensors", config: { display, showVram: true } })),
  { label: "sensors:vram-range", kind: "sensors", config: { display: "graph", showRange: true, showVram: true } },
  { label: "sensors:bars", kind: "sensors", config: { display: "bars" } }, { label: "sensors:numbers", kind: "sensors", config: { display: "numbers", showRange: true } },
  { label: "sensors:chosen", kind: "sensors", config: { display: "bars", sensorIds: bundle.snapshot.sensors.slice(0, 5).map((s) => s.id) } },
  { label: "sensors:chosen8", kind: "sensors", config: { display: "graph", sensorIds: ["windows/cpu/load", "/intelcpu/0/temperature/16", "/gpu-demo/0/load/0", "/gpu-demo/0/temperature/0",
    "/gpu-demo/0/temperature/2", "windows/ram/load", "/gpu-demo/0/fan/1", "/nvme/0/temperature/0"] } },
  { label: "sensors:old", kind: "sensors", config: { display: "graph" }, state: readings(() => ({ sensorsStale: true, sensorsAt: Date.now() - 60_000 })) },
  { label: "sensors:failed", kind: "sensors", config: { display: "graph" }, state: readings(() => ({ sensorError: "Die Sensoren antworten nicht." })) },
  { label: "sensors:nogpu", kind: "sensors", config: { display: "bars" }, state: readings(() => ({ sensors: bundle.snapshot.sensors.filter((s) => !s.id.startsWith("/gpu")) })) },
  { label: "network:fast", kind: "network", config: {}, state: line({ downBytes: 140_000_000, upBytes: 42_000_000, pingInternet: 142, lossPercent: 12 }) },
  { label: "network:silent", kind: "network", config: {}, state: line({ wireless: true, downBytes: 0, upBytes: 400, pingInternet: null, lossPercent: 100 }) },
  { label: "network:offline", kind: "network", config: {}, state: line({ connected: false }) },
  ...clockDesigns.filter(({ id }) => !de || id !== "digital").map(({ id }): Entry => ({ label: `clock:${id}`, kind: "clock",
    config: withDesign({ ...plainClock, ...(id === "world" ? { clockZones: [{ zone: "Asia/Tokyo" }, { zone: "America/New_York" }] } : {}) }, id) })),
  ...clockDials.map((dial): Entry => ({ label: `clock:${dial}`, kind: "clock", config: withFace(withDesign(plainClock, "analog"), dial) })),
  ...clockDesigns.map(({ id }): Entry => ({ label: `clock:${id}-whole`, kind: "clock",
    config: withDesign({ ...wholeClock, ...(id === "world" ? { clockZones: [{ zone: "Europe/London" }, { zone: "America/New_York" }, { zone: "Australia/Sydney" }] } : {}) }, id) })),
  { label: "media:long", kind: "media", config: {}, state: player({ ...longNames, playing: false }) },
  // A player that names only a file: no artist, album, cover or length, nothing but play/pause.
  { label: "media:bare", kind: "media", config: {}, state: player({ title: de ? "Aufnahme_2026-12-22_Probe.flac" : "Recording_2026-12-22_take.flac", artist: "", album: "", cover: undefined, duration: 0,
    controls: { play: true, next: false, previous: false, seek: false, shuffle: false, repeat: false } }) },
  { label: "media:spotify", kind: "media", config: { visualizer: "bars" }, state: player({ source: "Spotify", appName: "Spotify", shuffle: true }, { answers: { "spotify.read": spotify } }) },
  { label: "media:none", kind: "media", config: {}, state: player(null, { answers: { "media.apps": musicApps } }) },
  { label: "media:quiet", kind: "media", config: {}, state: player(null, { answers: { "media.apps": [] }, patch: { mediaLast: null } }) },
  { label: "media:error", kind: "media", config: {}, state: player(null, { answers: { "media.apps": [] }, patch: { mediaLast: null, mediaError: "Die Windows-Mediensteuerung antwortet gerade nicht." } }) },
  { label: "media:weather", kind: "media", config: { idleWeather: true }, state: player(null) },
  { label: "calendar:none", kind: "calendar", config: {}, state: () => ({ answers: { "ha.events": [] } }) },
  { label: "calendar:one", kind: "calendar", config: {}, state: () => ({ answers: { "ha.events": appointments(1) } }) },
  { label: "calendar:many", kind: "calendar", config: {}, state: () => ({ answers: { "ha.events": appointments(14) } }) },
  { label: "calendar:now", kind: "calendar", config: {}, state: dates([], { title: de ? "Teambesprechung" : "Team call", from: -25, minutes: 60, location: de ? "Besprechungsraum 2" : "Meeting room 2" }, ...further) },
  { label: "calendar:tomorrow", kind: "calendar", config: {}, state: dates([], ...further) },
  { label: "calendar:day", kind: "calendar", config: {}, state: dates([], { title: de ? "Geburtstag von Alex" : "Alex's birthday", day: 0 }, { title: de ? "Weihnachtsferien" : "Christmas holidays", day: 1, days: 12 }, ...further) },
  { label: "calendar:long", kind: "calendar", config: {}, state: dates([], { title: de ? "Kennenlerngespräch mit der Vermieterin wegen der Wohnungsübergabe" : "First meeting with the landlady about handing over the apartment", from: 95, location: practice }) },
  { label: "calendar:failed", kind: "calendar", config: {}, state: dates([de ? "Arbeit" : "Work"], { title: "Training", from: 210 }, ...further) },
  { label: "timer:running", kind: "timer", config: {}, state: kitchen({ left: 754 }) },
  { label: "timer:paused", kind: "timer", config: {}, state: kitchen({ remaining: 754 }) },
  { label: "timer:named", kind: "timer", config: { title: de ? "Nudeln mit Soße" : "Pasta and sauce" }, state: kitchen({ duration: 660, left: 424 }) },
  { label: "timer:long", kind: "timer", config: {}, state: kitchen({ duration: 9000, left: 7265, dndSet: true }) },
  { label: "timer:ringing", kind: "timer", config: {}, state: kitchen({ remaining: 0, ringing: 1 }) },
  { label: "timer:sleep-running", kind: "timer", config: { timerMode: "sleep" }, state: asleep({}) },
  { label: "timer:sleep-paused", kind: "timer", config: { timerMode: "sleep" }, state: asleep({ paused: true, endsAt: null }) },
  { label: "timer:sleep-track", kind: "timer", config: { timerMode: "sleep" }, state: asleep({ mode: "track", left: 131, total: 214 }) },
  { label: "shortcuts:none", kind: "shortcuts", config: {}, state: someStarts(0) }, ...[1, 2, 5, 8, 14].map((n): Entry => ({ label: `shortcuts:${n}`, kind: "shortcuts", config: {}, state: someStarts(n) })),
  { label: "controls:newer", kind: "controls", config: { controlTiles: ["later" as never] } },
  { label: "controls:2", kind: "controls", config: { controlTiles: ["volume", "mic"] } }, { label: "controls:actions", kind: "controls", config: { controlTiles: ["mic", "lock", "sleep", "shutdown", "restart"] } },
  { label: "controls:8", kind: "controls", config: { controlTiles: ["volume", "oled", "mic", "dnd", "lock", "sleep", "powerplan", "brightness"] } }, { label: "controls:view", kind: "controls", config: {}, state: viewer },
  { label: "controls:on", kind: "controls", config: {}, state: () => ({ ...cover(2, true, "demo-1")(), ...microphone(true)(), settings: { dnd: true } }) },
  { label: "power:lock", kind: "power", config: { powerAction: "lock" } }, { label: "power:shutdown", kind: "power", config: { powerAction: "shutdown" } },
  { label: "homecontrols:none", kind: "homecontrols", ...switches(0) }, { label: "homecontrols:offline", kind: "homecontrols", ...switches(3, "Getrennt") },
  ...[1, 2, 7, 12].map((n): Entry => ({ label: `homecontrols:${n}`, kind: "homecontrols", ...switches(n) })),
  { label: "micmute:muted", kind: "micmute", config: {}, state: microphone(true) }, { label: "micmute:none", kind: "micmute", config: {}, state: microphone(null) },
  { label: "micmute:view", kind: "micmute", config: {}, state: viewer }, { label: "dnd:on", kind: "dnd", config: {}, state: () => ({ settings: { dnd: true } }) },
  { label: "oled:on", kind: "oled", config: {}, state: cover(2, true, "demo-1") }, { label: "oled:missing", kind: "oled", config: {}, state: cover(1) },
  { label: "oled:choose", kind: "oled", config: {}, state: cover(3) },
  ...hdrStates().map(({ name, hdr }): Entry => ({ label: `hdr:${name}`, kind: "hdr", config: {}, state: answer("display.list", hdr && { oledActive: false, oledTarget: null,
    monitors: hdr.map(({ state, ...screen }) => ({ ...screen, hdr: state, label: `Display ${screen.number}`, primary: !!screen.main, panel: screen.place === "deck" })) }) })),
  { label: "hdr:view", kind: "hdr", config: {}, state: viewer },
  ...deviceCaptures().map(({ name, keys, read }): Entry => ({ label: `capture:${name}`, kind: "capture", config: keys ? { captureKeys: keys } : {}, state: answer("capture.read", read) })),
  { label: "capture:view", kind: "capture", config: {}, state: viewer },
  { label: "volume:muted", kind: "volume", config: {}, state: sound({ mute: true }) }, { label: "volume:full", kind: "volume", config: {}, state: sound({ outputs: longOutputs, volume: 1 }) },
  { label: "volume:none", kind: "volume", config: {}, state: sound({ outputs: [], apps: [] }) }, { label: "volume:view", kind: "volume", config: {}, state: viewer },
  { label: "mixer:quiet", kind: "mixer", config: {}, state: sound({ apps: [] }) }, ...[1, 2, 6, 12].map((n): Entry => ({ label: `mixer:${n}`, kind: "mixer", config: {}, state: sound({ apps: soundApps.slice(0, n) }) })),
  { label: "mixer:headset", kind: "mixer", config: {}, state: () => ({ patch: { audio: headsetSound(true, de) } }) }, { label: "volume:headset", kind: "volume", config: {}, state: () => ({ patch: { audio: headsetSound(true, de) } }) },
  { label: "mixer:muted", kind: "mixer", config: {}, state: sound({ mute: true }) }, { label: "mixer:long", kind: "mixer", config: {}, state: sound({ outputs: longOutputs, apps: longSoundApps }) },
  { label: "mixer:none", kind: "mixer", config: {}, state: sound({ outputs: [], apps: [] }) },
  ...[1, 3, 6].map((n): Entry => ({ label: `audiodevices:${n}`, kind: "audiodevices", config: {}, state: sound({ outputs: outputNames.slice(0, n) }) })),
  { label: "audiodevices:long", kind: "audiodevices", config: {}, state: sound({ outputs: longOutputs }) }, { label: "audiodevices:none", kind: "audiodevices", config: {}, state: sound({ outputs: [], apps: [] }) },
  { label: "discord:off", kind: "discord", config: {}, state: () => ({ patch: { discord: { ready: false } } }) },
  { label: "discord:idle", kind: "discord", config: {}, state: noCall(4) }, { label: "discord:favorites", kind: "discord", config: {}, state: noCall(9) },
  { label: "discord:empty", kind: "discord", config: {}, state: noCall(0) }, { label: "discord:view-idle", kind: "discord", config: {}, state: noCall(0, listener()) },
  { label: "discord:alone", kind: "discord", config: {}, state: call(1, { talking: [] }) }, { label: "discord:many", kind: "discord", config: {}, state: call(12, { talking: [1, 4] }) },
  { label: "discord:muted", kind: "discord", config: {}, state: call(4, { mute: true }) }, { label: "discord:deaf", kind: "discord", config: {}, state: call(3, { deaf: true, talking: [] }) },
  { label: "discord:long", kind: "discord", config: {}, state: call(5, { name: de ? "Feierabendrunde und Spieleabend am Wochenende" : "After-work drinks and the weekend game night" }) },
  { label: "discord:view", kind: "discord", config: {}, state: listener },
  { label: "notes:none", kind: "notes", config: {} }, { label: "notes:one", kind: "notes", config: someNotes(1) }, { label: "notes:many", kind: "notes", config: someNotes(9) },
  { label: "checklist:none", kind: "checklist", config: {} }, { label: "checklist:empty", kind: "checklist", config: someTasks(0) }, { label: "checklist:one", kind: "checklist", config: someTasks(1) },
  { label: "checklist:done", kind: "checklist", config: { ...someTasks(2, 2), showDone: false } }, { label: "checklist:many", kind: "checklist", config: someTasks(19, 5) },
  { label: "news:none", kind: "news", config: demoConfig.news!, state: headlines(0) }, { label: "news:one", kind: "news", config: demoConfig.news!, state: headlines(1) },
  { label: "news:two", kind: "news", config: demoConfig.news!, state: headlines(2) }, { label: "news:many", kind: "news", config: demoConfig.news!, state: headlines(40, true) },
  { label: "markets:none", kind: "markets", config: {} }, { label: "markets:one", kind: "markets", config: symbols(1), state: prices(1) },
  { label: "markets:two", kind: "markets", config: symbols(2), state: prices(2, true) }, { label: "markets:many", kind: "markets", config: symbols(14), state: prices(14) },
  { label: "notifications:none", kind: "notifications", config: {}, state: messages(0) }, { label: "notifications:one", kind: "notifications", config: {}, state: messages(1) },
  { label: "notifications:two", kind: "notifications", config: {}, state: messages(2) }, { label: "notifications:many", kind: "notifications", config: {}, state: messages(20) },
  { label: "photos:none", kind: "photos", config: {} }, { label: "photos:missing", kind: "photos", config: demoConfig.photos!, state: noPictures() },
  { label: "photos:empty", kind: "photos", config: demoConfig.photos!, state: noPictures(true) },
  { label: "photos:screenshots", kind: "photos", config: demoConfig.photos!, state: answer("photos.list", { found: false, exists: true, unsupported: 0, missing: 0, items: [], kept: true }) },
  { label: "photos:unreadable", kind: "photos", config: demoConfig.photos!, state: answer("photos.list", { found: true, missing: 0, items: [{ url: "data:image/png;base64,AA==", name: "Demo", date: 0 }] }) },
  { label: "photos:info", kind: "photos", config: { ...demoConfig.photos, photoInfo: true }, state: fullFolder },
  { label: "photos:contain", kind: "photos", config: { ...demoConfig.photos, photoFit: "contain" } },
  ...builtEntries,
  { label: "windows:none", kind: "windows", config: {}, state: openWindows(0) }, { label: "windows:one", kind: "windows", config: {}, state: openWindows(1) },
  { label: "windows:three", kind: "windows", config: {}, state: openWindows(3) }, { label: "windows:many", kind: "windows", config: {}, state: openWindows(15) },
  { label: "photos:one", kind: "photos", config: { ...demoConfig.photos, photoInfo: true, title: de ? "Sommer am See" : "Summer at the lake" }, state: onePicture },
  { label: "game:none", kind: "game", config: {}, state: library() }, { label: "game:one", kind: "game", config: {}, state: library(gameNames[2]) },
  { label: "game:three", kind: "game", config: {}, state: library(gameNames[0], gameNames[3], gameNames[4]) }, { label: "game:twenty", kind: "game", config: {}, state: library(...gameNames) },
  { label: "game:playing", kind: "game", config: {}, state: playing() }, { label: "game:playing-long", kind: "game", config: {}, state: playing({ title: gameNames[8] }, { value: 1204, low1: 1003, low01: 866, frameTime: .8 }) },
  { label: "game:playing-plain", kind: "game", config: {}, state: playing({ title: gameNames[2], artwork: null }, { value: null, status: "FPS-Messung nicht verfügbar." }) },
  { label: "friends:none", kind: "friends", config: {}, state: friendList(0) }, { label: "friends:one", kind: "friends", config: {}, state: friendList(1, 1) },
  { label: "friends:four", kind: "friends", config: {}, state: friendList(4) }, { label: "friends:many", kind: "friends", config: {}, state: friendList(25, 0, { partial: true }) },
  // Games whose names break into several lines beside a picture: the friend's own name stays whatever its size.
  { label: "friends:games", kind: "friends", config: {}, state: friendList(4, 13, { friends: ["Lantern Woods", gameNames[8], gameNames[2], gameNames[11]].map((game, i) => ({ ...bundle.features.friends.friends[0], id: `7656119000000${2000 + i}`, name: friendNames[14 - i], game })) }) },
  { label: "friends:setup", kind: "friends", config: {}, state: friendList(0, 0, { ready: false, error: "Steam-Web-API-Schlüssel fehlt." }) },
  { label: "github:none", kind: "github", config: { githubRepos: [] } }, { label: "github:three", kind: "github", ...repositories(["ember-tools", "spark-panel-for-small-screens", "lantern"]) },
  { label: "github:many", kind: "github", ...repositories(["ember-tools", "spark-panel-for-small-screens", "lantern", "tide", "orchard-cli", "rally", "deep-current"]) },
  { label: "github:long", kind: "github", ...repositories(["spark-panel-for-small-screens-and-large-walls"], (repo) => ({ stars: 128_439, stale: true, actions: { ...repo.actions, status: "in_progress", conclusion: null } }), { remaining: 0 }) },
  { label: "github:error", kind: "github", ...repositories(["ember-tools"], ({ repo }) => ({ repo, ok: false, error: "Repository nicht gefunden." })) },
  // (An open approval asks the device itself, never this preview: e2e/webkit-phone.spec.ts, "agents' card at every size".)
  { label: "agents:view", kind: "agents", config: { agent: "codex" }, state: () => ({ ...usage({ sessionCount: 1, activeCount: 1, waitingCount: 1 })(), ...viewer() }) },
  { label: "agents:busy", kind: "agents", config: { agent: "claude" }, state: () => ({ ...usage({}, { status: "Lokale Hooks eingerichtet", sessionCount: 14, activeCount: 3, waitingCount: 2, ...used(92, 74) })(), ...viewer() }) },
  { label: "agents:stale", kind: "agents", config: { agent: "codex" }, state: usage({ sessionCount: 2, activeCount: 0, waitingCount: 0, ...used(48, 22), limitsAt: new Date(Date.now() - 10_800_000).toISOString() }) },
  { label: "agents:off", kind: "agents", config: { agent: "codex" }, state: usage({ status: "Nicht verbunden", sessions: [], limits: null, limitsAt: null }) },
  { label: "weather:none", kind: "weather", config: {}, state: () => ({ settings: { weather: { ...place, enabled: false } } }) }, { label: "weather:offline", kind: "weather", config: {}, state: answer("weather.read", null) },
  { label: "weather:kept", kind: "weather", config: {}, state: sky(3, 0, 50) }, { label: "weather:frost", kind: "weather", config: {}, state: () => ({ ...sky(66, -21)(), settings: { weather: { ...place, name: farPlace } } }) },
  { label: "weather:hot", kind: "weather", config: {}, state: () => ({ ...sky(95, 95)(), settings: { clock24: false, weather: { ...place, name: farPlace, unit: "fahrenheit" } } }) },
  { label: "media:weather-paused", kind: "media", config: { idleWeather: true }, state: () => ({ patch: { media: { ...bundle.snapshot.media, playing: false } } }) },
  { label: "storage:one", kind: "storage", config: {}, state: drives(1) }, { label: "storage:two", kind: "storage", config: {}, state: drives(2) },
  { label: "storage:three", kind: "storage", config: {}, state: drives(3) }, { label: "storage:cold", kind: "storage", config: {}, state: drives(2, {}, "asleep") }, { label: "storage:six", kind: "storage", config: {}, state: drives(6, { error: "Windows liefert keine Laufwerksdetails; Belegung bleibt verfügbar." }) },
  { label: "storage:none", kind: "storage", config: {}, state: drives(0, { error: "Windows liefert keine Laufwerksdetails; Belegung bleibt verfügbar." }) },
  { label: "batteries:none", kind: "batteries", config: {}, state: batteries([], { unsupported: [{ name: "", reason: "Herstellereigenes Protokoll, Akkustand nicht lesbar." }] }) },
  { label: "batteries:one", kind: "batteries", config: {}, state: batteries(["mouse"]) }, { label: "batteries:two", kind: "batteries", config: {}, state: batteries(["mouse", "keyboard"]) },
  { label: "batteries:three", kind: "batteries", config: {}, state: batteries(["mouse", "keyboard", "headset"], { failedProviders: ["Logitech HID++"] }) },
  { label: "batteries:five", kind: "batteries", config: {}, state: batteries(["mouse", "keyboard", "headset", "controller", "pc"]) },
  { label: "batteries:many", kind: "batteries", config: {}, state: batteries(["mouse", "keyboard", "headset", "controller", "pc", "speaker", "other", "phone"], { failedProviders: ["Logitech HID++"] }) },
  { label: "powerplan:none", kind: "powerplan", config: {}, state: plans([]) }, { label: "powerplan:one", kind: "powerplan", config: {}, state: plans(planNames.slice(0, 1)) },
  { label: "powerplan:two", kind: "powerplan", config: {}, state: plans(planNames.slice(1, 3), 1) }, { label: "powerplan:three", kind: "powerplan", config: {}, state: plans(planNames.slice(0, 3), 1) },
  { label: "powerplan:many", kind: "powerplan", config: {}, state: plans(planNames, 6) },
  { label: "limits:one", kind: "limits", config: { limitsAgent: "codex" } },
  { label: "limits:full", kind: "limits", config: {}, state: usage(used(100, 88), { ...used(94, 61), limitsAt: new Date(Date.now() - 7_200_000).toISOString() }) },
  { label: "limits:week", kind: "limits", config: {}, state: usage({ limits: { rateLimits: { primary: null, secondary: used(0, 47).limits.rateLimits.secondary } } }) },
  { label: "limits:half", kind: "limits", config: {}, state: usage({}, { installed: false, limits: null, limitsAt: null }) },
  { label: "limits:none", kind: "limits", config: {}, state: usage({ installed: false, limits: null, limitsAt: null }, { limits: null, limitsAt: null, limitsProbeError: "timeout" }) },
] satisfies Entry[]).filter((entry) => !onlyKinds || onlyKinds.includes(entry.kind) || onlyKinds.includes(entry.label))];

/** First free place (top to bottom, left to right) of a size in a raster, or null. */
function freePlace(taken: Placement[], w: number, h: number, cols: number, rows: number): Placement | null {
  for (let y = 0; y + h <= rows; y++)
    for (let x = 0; x + w <= cols; x++)
      if (!taken.some((o) => x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h)) return { x, y, w, h };
  return null;
}
/** The widget matrix of one size class: as many kinds per page as fit both turned (12 × 6) and upright (6 × 12), every
 * widget with its own portrait place, so none is left out in either orientation. */
function matrixPages(size: PresetId, form: Form, tag: string): DeckPage[] {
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
  p.settings.interfaceDesign = design;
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
  // The widget matrix: the editor's three sizes, as a device that may only look and with every right.
  ...(["view", "all"] as const).flatMap((r) => (["small", "medium", "large"] as const).map((size): Target => ({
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
    return { ...out, ...state.config.patch };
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
    if (Object.hasOwn(state.config.answers ?? {}, data.method)) { post({ id: data.id, result: state.config.answers[data.method] }); return; }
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
      if (JSON.stringify([before?.rights, before?.patch]) !== JSON.stringify([config.rights, config.patch])) { post({ event: "snapshot", data: cut() }); post(scopesFrame()); }
    },
    /** The frame's size and the safe area of the screen (an iPhone's notch and home indicator; none: zero). */
    size(width: number, height: number, insets?: { top: number; right: number; bottom: number; left: number }) {
      frame.style.width = `${width}px`; frame.style.height = `${height}px`;
      post({ t: "insets", insets: insets ?? { top: 0, right: 0, bottom: 0, left: 0 } });
    },
    /** The next `count` states at once, two seconds apart, with the sensors moving. */
    beat(count: number) {
      const data = cut() as any, now = Date.now();
      for (let i = 1; i <= count; i++) post({ event: "snapshot", data: { ...data, time: new Date(now + i * 2000).toISOString(),
        sensors: data.sensors?.map((s: any) => ({ ...s, value: Math.round(s.value * (1 + Math.sin(i / 2.7) * .22 + Math.sin(i * 1.9) * .1)) })) } });
    },
    get started() { return state.started; },
  };
}

/** What a paired phone shows that the preview does not, so the sizes are measured with it (runs in the frame): the
 * connection dot (ConnectionState.tsx) on every screen, with the "Unverschlüsselt (Heimnetz)" chip on a phone over Wi-Fi –
 * in a browser or as a Home Screen app (the app on the cable has a secure link) – which brings back the strip's row
 * (remote.css). The components' own markup and classes, laid out by the page's stylesheet. True when something changed.
 * (`controls` says whether the case has every right.) */
/** The chip's two forms on a phone over Wi-Fi (browser, Home Screen app), none on the app's own screens (the cable). */
const chipOn = (screen: string) => /-(browser|homescreen)$/.test(screen) ? (lang === "de" ? "Unverschlüsselt (Heimnetz)|Heimnetz" : "Unencrypted (home network)|Home") : null;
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
    // A card that opens a sheet (widgets/InfoCover.tsx: weather, Discord): its button stays inside the card, and the chevron
    // beside the card's text, never on it.
    for (const cover of card.querySelectorAll<HTMLElement>(".info-cover")) {
      const box = cover.parentElement;
      if (!box || !shown(cover) || offscreen(cover, card)) continue;
      const r = cover.getBoundingClientRect(), b = box.getBoundingClientRect();
      const over = Math.max(b.left - r.left, r.right - b.right, b.top - r.top, r.bottom - b.bottom);
      if (over > 1) add("cover overlaps", `${name(box)} button ${Math.round(over)} px outside its value`, r.right - b.right > r.bottom - b.bottom ? "x" : "y");
      const cue = box.querySelector(".info-cue")?.getBoundingClientRect();
      if (!cue || cue.width < 1) continue;
      const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        if (!node.textContent?.trim() || !node.parentElement || cover.contains(node) || offscreen(node.parentElement, card)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        // (Only what shows of a text counts: a long name ends with "…" before the chevron, its range goes on behind it.)
        let left = -Infinity, right = Infinity;
        for (let p: Element | null = node.parentElement; p && p !== box; p = p.parentElement) {
          const b = p.getBoundingClientRect();
          if (b.width > 0 && /(hidden|clip)/.test(getComputedStyle(p).overflowX)) { left = Math.max(left, b.left); right = Math.min(right, b.right); }
        }
        const hit = [...range.getClientRects()].find((t) => t.width > 1 && Math.max(t.left, left) < cue.right - 1 && cue.left + 1 < Math.min(t.right, right) && t.top < cue.bottom - 1 && cue.top + 1 < t.bottom);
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
          // (A line's box is the font's whole height; its last px or so below a tight line height hide nothing, and the
          // first ones of a further line, which the clamp leaves out, show nothing.)
          if (boxes === rects) { half = rects.find((r) => r.top < b.bottom - (r.top > b.top + r.height / 2 ? Math.max(1, r.height / 5) : 1) && r.bottom - b.bottom > Math.max(2, r.height / 5)); halfBox = b; }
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
      // (The direct controls' player has its title in its own button, widgets/MediaDirect.tsx; the weather side has none.)
      [".media-player .media-title strong, .media-player .media-direct-title strong", kind === "media" && !card.querySelector(".media-weather") && cb.width >= 200 && cb.height >= 100],
      // (In and outside a call, on every size: the channel's line opens the Discord menu, remote/discordPlan.ts.)
      [".remote-call-name, .solo-info strong", kind === "discord"],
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
  const written = process.env.EMBERDECK_PHONEFIT_LOCALE;
  if (written) await page.context().addInitScript((tag) => Object.defineProperty(Navigator.prototype, "language", { configurable: true, get: () => tag }), written);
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
  // Kinds that name states of the sweep only leave the matrix without a card.
  const target = targets.find((t) => t.id === (entries.length ? "matrix-all-medium" : "default-1"))!;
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
    test.skip(search || normalSearch || sweep || family || !!process.env.EMBERDECK_PHONEFIT_DEBUG || !wanted(target.id, index));
    test.setTimeout(90 * 60_000);
    await runTarget(target);
  });
});

// ---- Every size of a kind (EMBERDECK_PHONEFIT_SWEEP=1; Test-Fit.ps1 -Target phone -Sweep) ----
/** The sizes looked at, from the kind's smallest size on: every small one, of the large ones a few. */
const sweepCells = {
  landscape: { w: [2, 3, 4, 5, 6, 7, 8, 10, 12], h: [1, 2, 3, 4, 5, 6] },
  portrait: { w: [2, 3, 4, 5, 6], h: [1, 2, 3, 4, 5, 6, 7, 8, 10, 12] },
} as const;
/** The tightest screens of each form and side, then a usual one (-Quick: only the tightest). */
const sweepScreens: Readonly<Record<Form, Readonly<Record<"portrait" | "landscape", readonly string[]>>>> = {
  phone: { portrait: ["375x667-up-browser", "360x800-up-browser", "412x915-up-app"], landscape: ["640x300-turned-browser", "360x800-turned-browser", "412x915-turned-app"] },
  tablet: { portrait: ["800x1280-up-browser", "820x1180-up-homescreen"], landscape: ["800x1280-turned-browser", "820x1180-turned-homescreen"] },
};
/** One kind at every size of a side, as many per page as fit; the id says the size. The other side's places are only valid. */
function sweepPages(entry: Entry, form: Form, side: "portrait" | "landscape"): DeckPage[] {
  const min = smallestSize(entry.kind, form), { w, h } = sweepCells[side];
  const sizes = w.filter((n) => n >= min.w).flatMap((width) => h.filter((n) => n >= min.h).map((height) => ({ w: width, h: height })))
    .filter((size) => !onlySizes || onlySizes.includes(`${size.w}x${size.h}`)).sort((a, b) => b.w * b.h - a.w * a.h || b.w - a.w);
  const open: { land: Placement[]; port: Placement[]; widgets: Widget[] }[] = [];
  for (const size of sizes) {
    const land = side === "landscape" ? size : min, port = side === "portrait" ? size : min;
    for (let i = 0; ; i++) {
      const on = open[i] ??= { land: [], port: [], widgets: [] };
      const l = freePlace(on.land, land.w, land.h, 12, 6), p = freePlace(on.port, port.w, port.h, 6, 12);
      if (!l || !p) continue;
      on.land.push(l); on.port.push(p);
      on.widgets.push({ ...newWidget(entry.kind), id: `pf-sweep-${entry.label.replace(":", "-")}-${size.w}x${size.h}`, ...l, portrait: p, config: structuredClone(entry.config) });
      break;
    }
  }
  return open.map(({ widgets }, i) => ({ id: `pf-sweep-p${i + 1}`, name: `Sweep ${i + 1}`, widgets }));
}
/** The size at the end of a sweep widget's id (before it the entry's name: another entry never takes over its state). */
const sweepSize = (id: string | undefined) => /\d+x\d+$/.exec(id ?? "")?.[0] ?? "";
/** The frame as it is now, straight from the browser (many times faster than Playwright's own pictures). On a busy PC the
 * hidden window sometimes draws no further frame and the answer never comes: something changes, and it is asked again. */
async function snap(width: number, height: number): Promise<string> {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const picture = cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, clip: { x: 0, y: 0, width, height, scale: 1 } }).then((answer) => answer.data);
    picture.catch(() => { /* said by the race below, or too late to matter */ });
    const data = await Promise.race([picture, new Promise<null>((resolve) => setTimeout(resolve, 8_000, null))]);
    if (data) return data;
    void page.evaluate(() => { const root = document.documentElement; root.style.outline = "1px solid transparent"; setTimeout(() => { root.style.outline = ""; }, 60); }).catch(() => {});
  }
  throw new Error("The page gave no picture after five tries (40 s).");
}
let edge: Promise<Browser> | null = null;
/** Pictures side by side on one sheet (drawn by the PC's Edge), so all sizes of a kind can be judged at a glance. */
async function contactSheet(pictures: readonly string[], title: string, to: string) {
  const view = await (await (edge ??= chromium.launch({ channel: "msedge" }))).newPage({ viewport: { width: 1800, height: 900 } });
  await view.setContent(`<body style="margin:12px;background:#777;font:600 18px Segoe UI"><p style="margin:0 0 8px">${title}</p><div style="display:flex;flex-wrap:wrap;gap:8px">${pictures.map((data) => `<img src="data:image/png;base64,${data}">`).join("")}</div></body>`);
  // Upright screens seven beside each other, turned ones four.
  await view.evaluate(() => { for (const img of document.querySelectorAll("img")) img.style.width = img.naturalWidth > img.naturalHeight ? "434px" : "244px"; });
  await view.screenshot({ path: path.join(out, to), fullPage: true });
  await view.close();
}
test.afterAll(async () => { await (await edge)?.close(); });
/** Cards with a wide empty band (runs in the frame): more than 45 % of the card's height or width, and more than 80 px,
 * without any text, picture, line or button. A hint for the eye ("o" in sweep.txt), never a failure: a clock may stand
 * alone in the middle of its card. */
function hollow(): string[] {
  const found: string[] = [];
  for (const item of document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")) {
    const card = item.querySelector<HTMLElement>(".grid-stack-item-content");
    if (!card) continue;
    const cb = card.getBoundingClientRect();
    const boxes: DOMRect[] = [];
    const visible = (e: Element) => { const s = getComputedStyle(e); return s.display !== "none" && s.visibility !== "hidden" && +s.opacity > 0.05; };
    for (const el of card.querySelectorAll("*")) {
      if (!visible(el) || el.closest("[inert]")) continue;
      const b = el.getBoundingClientRect(), s = getComputedStyle(el);
      if (b.width < 1 || b.height < 1) continue;
      if (/^(svg|img|canvas|button|input)$/i.test(el.tagName) || (!/^rgba?\([^)]*, 0\)$|^transparent$/.test(s.backgroundColor) && b.width * b.height < cb.width * cb.height * .6)) boxes.push(b);
    }
    const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      if (!node.textContent?.trim() || !node.parentElement || !visible(node.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      boxes.push(...range.getClientRects());
    }
    /** The widest gap nothing reaches into, from one edge of the card to the other. */
    const gap = (from: number, to: number, spans: [number, number][]) => {
      let at = from, widest = 0;
      for (const [a, b] of spans.sort((p, q) => p[0] - q[0])) { widest = Math.max(widest, a - at); at = Math.max(at, b); }
      return Math.max(widest, to - at);
    };
    const down = gap(cb.top, cb.bottom, boxes.map((b) => [b.top, b.bottom])), across = gap(cb.left, cb.right, boxes.map((b) => [b.left, b.right]));
    if ((down > cb.height * .45 && down > 80) || (across > cb.width * .45 && across > 80)) found.push(item.getAttribute("gs-id") ?? "");
  }
  return found;
}
/** Every size the editor lets a card have and the automatic arrangement may give it. sweep.txt has one table per kind,
 * form and side: "." fits, "x" does not, "a" does not at the largest text (1.4) only, "o" fits but is largely empty. */
sweepEntries.forEach((entry, n) => {
  test(`sweep ${entry.label}`, async () => {
    test.skip(!sweep || n % shardCount !== shardIndex - 1);
    test.setTimeout(30 * 60_000);
    const frame = await frameOf();
    await frame.evaluate(flicker);
    const lines: string[] = [];
    for (const form of ["phone", "tablet"] as const) for (const side of ["portrait", "landscape"] as const) {
      if (onlySides && !onlySides.includes(`${form}-${side}`)) continue;
      const all = sweepPages(entry, form, side), marks = new Map<string, "x" | "a" | "o">();
      const names = sweepScreens[form][side], tight = quick ? names.slice(0, names.length - 1) : names, shown = onlySizes ? tight.slice(-1) : tight;
      const pictures: string[] = [];
      for (const text of sweepTexts) {
        // A layout holds twelve pages.
        for (let from = 0; from < all.length; from += 12) {
          const pages = all.slice(from, from + 12), profile = baseProfile();
          const { settings, shortcuts = profile.shortcuts, ...state } = entry.state?.(pages.flatMap((p) => p.widgets.map((w) => w.id))) ?? {};
          Object.assign(profile.settings, settings);
          profile.shortcuts = shortcuts;
          profile.deviceLayouts = [{ ...layoutHead(form, text), mode: "custom", columns: 12, seenPanelWidgets: [], pages }];
          await page.evaluate((config) => (window as any).__phonefit.configure(config), { profile, layoutId: "pf-layout", rights: rights.all, ...state });
          for (const name of shown) {
            const screen = screens.find((s) => s.name === name)!;
            await page.evaluate(({ width, height, insets }) => (window as any).__phonefit.size(width, height, insets), screen);
            for (let index = 0; index < pages.length; index++) {
              if (pages.length > 1) await frame.evaluate((i) => (document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i])?.click(), index);
              const ids = pages[index].widgets.map((w) => w.id);
              await settle(frame, screen.width, screen.height, ids);
              if (entry.beats) { await page.evaluate((count) => (window as any).__phonefit.beat(count), entry.beats); await settle(frame, screen.width, screen.height, ids); }
              if (await frame.evaluate(standIns, { controls: true, chip: chipOn(screen.name) })) await settle(frame, screen.width, screen.height, ids);
              const found = [...await frame.evaluate(measure), ...await frame.evaluate(flicker), ...(legibilityAt(text) ? await frame.evaluate(legibility) : [])];
              for (const f of found) {
                const size = sweepSize(f.id);
                if (size && marks.get(size) !== "x") marks.set(size, text === 1 ? "x" : "a");
                findings.push({ target: `sweep-${entry.label}`, page: from + index + 1, screen: screen.name, text, ...f, detail: `${size} ${side === "portrait" ? "upright" : "turned"}: ${f.detail}` });
              }
              if (text === sweepTexts[0]) for (const id of await frame.evaluate(hollow)) { const size = sweepSize(id); if (!marks.has(size)) marks.set(size, "o"); }
              if (looking && text === sweepTexts[0] && name === shown[shown.length - 1]) pictures.push(await snap(screen.width, screen.height));
            }
          }
        }
      }
      const min = smallestSize(entry.kind, form), cells = sweepCells[side], wide = cells.w.filter((w) => w >= min.w);
      lines.push(`${entry.label}, ${form} ${side === "portrait" ? "upright" : "turned"} (columns: width)`, `      ${wide.map((w) => String(w).padStart(3)).join("")}`,
        ...cells.h.filter((h) => h >= min.h).map((h) => `  ${String(h).padStart(3)} ${wide.map((w) => (marks.get(`${w}x${h}`) ?? (onlySizes && !onlySizes.includes(`${w}x${h}`) ? "" : ".")).padStart(3)).join("")}`));
      if (pictures.length) await contactSheet(pictures, `${entry.label} – ${form} ${side} – ${shown[shown.length - 1]} – ${design}${sweepTexts[0] === 1 ? "" : ` – text ${sweepTexts[0]}`}`, `sheet-${entry.label.replace(":", "-")}-${form}-${side}.png`);
    }
    await fs.appendFile(path.join(out, "sweep.txt"), lines.join("\n") + "\n\n");
    console.log(lines.join("\n"));
  });
});

// ---- One family (EMBERDECK_PHONEFIT_FAMILY=1; Test-Fit.ps1 -Target phone -Family) ----
/** The sizes compared, on the usual screen of each form and side; a kind that needs more is left out of a sheet. */
const familySizes = {
  phone: { portrait: ["2x2", "3x2", "3x3", "4x3", "6x2", "6x4"], landscape: ["2x2", "3x2", "3x3", "4x3", "6x3", "4x6"] },
  tablet: { portrait: ["2x2", "3x2", "3x3", "6x4"], landscape: ["2x2", "3x2", "3x3", "6x4"] },
} as const;
(["phone", "tablet"] as const).flatMap((form) => (["portrait", "landscape"] as const).map((side) => ({ form, side }))).forEach(({ form, side }, n) => {
  test(`family ${form} ${side}`, async () => {
    test.skip(!family || n % shardCount !== shardIndex - 1);
    test.setTimeout(10 * 60_000);
    const frame = await frameOf(), names = sweepScreens[form][side], screen = screens.find((s) => s.name === names[names.length - 1])!;
    await page.evaluate(({ width, height, insets }) => (window as any).__phonefit.size(width, height, insets), screen);
    for (const size of familySizes[form][side]) {
      const [w, h] = size.split("x").map(Number), cell = { w, h };
      const list = entries.filter(({ kind }) => { const min = smallestSize(kind, form); return min.w <= w && min.h <= h; });
      const all = packPages(`family-${size}`, ({ kind }) => { const min = smallestSize(kind, form); return side === "landscape" ? { land: cell, port: min } : { land: min, port: cell }; }, list);
      const shots: { data: string; cards: { kind: string; x: number; y: number; w: number; h: number }[] }[] = [];
      // A layout holds twelve pages.
      for (let from = 0; from < all.length; from += 12) {
        const pages = all.slice(from, from + 12), profile = baseProfile();
        profile.deviceLayouts = [{ ...layoutHead(form, 1), mode: "custom", columns: 12, seenPanelWidgets: [], pages }];
        await page.evaluate((config) => (window as any).__phonefit.configure(config), { profile, layoutId: "pf-layout", rights: rights.all });
        for (let index = 0; index < pages.length; index++) {
          if (pages.length > 1) await frame.evaluate((i) => (document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i])?.click(), index);
          const ids = pages[index].widgets.map((widget) => widget.id);
          await settle(frame, screen.width, screen.height, ids);
          if (await frame.evaluate(standIns, { controls: true, chip: chipOn(screen.name) })) await settle(frame, screen.width, screen.height, ids);
          const cards = await frame.evaluate(() => [...document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")].map((item) => {
            const b = item.querySelector(".grid-stack-item-content")!.getBoundingClientRect();
            return { kind: item.dataset.widgetKind ?? "", x: b.left, y: b.top, w: b.width, h: b.height };
          }));
          shots.push({ data: await snap(screen.width, screen.height), cards });
        }
      }
      const view = await (await (edge ??= chromium.launch({ channel: "msedge" }))).newPage({ viewport: { width: 1800, height: 900 } });
      await view.setContent(`<style>body{margin:12px;background:#777;font:600 13px Segoe UI}p{margin:0 0 10px;font-size:18px}main{display:flex;flex-wrap:wrap;gap:14px}figure{margin:0}
        ${shots.map(({ data }, i) => `.s${i}{background:url(data:image/png;base64,${data})}`).join("\n")}</style><p>${form} ${side} ${size} – ${screen.name} – ${design} – ${lang}</p><main>${shots.flatMap(({ cards }, i) => cards.map((card) =>
          `<figure><div class="s${i}" style="width:${card.w}px;height:${card.h}px;background-position:${-card.x}px ${-card.y}px"></div>${card.kind}</figure>`)).join("")}</main>`);
      await view.screenshot({ path: path.join(out, `family-${form}-${side}-${size}.png`), fullPage: true });
      await view.close();
    }
  });
});

/** The smallest sizes on a device (EMBERDECK_PHONEFIT_SEARCH=1; Test-Fit.ps1 -Target phone -MinSizes): every kind starts
 * at the catalogue's minimum on the browser sizes of each form, turned and upright (the flattest and narrowest cases),
 * at text sizes 1.0 and 1.4; a kind with any finding grows by a column when text runs out sideways, else by a row, until
 * none is left.
 * Result: min-sizes.json, to compare with "Klein" in devices/layout/sizes.ts. */
test("smallest sizes", async () => {
  test.skip(!search || normalSearch || sweep);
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

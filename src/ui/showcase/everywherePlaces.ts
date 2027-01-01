// The places everywhere.showcase.ts goes to: what each needs on the dashboard and the way there, as a person's taps. A new window,
// sheet or section gets a line here, so it is seen beside all the others and checked in every size.
import type { Card, Desk, Scene } from "./everywhereRig";
import { demoRequest } from "./demo-agents";
import type { PendingRequest } from "../src/types";

export type Kind = "card" | "view" | "window" | "dialog" | "sheet" | "settings" | "empty" | "error" | "message" | "editor" | "setup";
export interface Place {
  id: string;
  kind: Kind;
  scene?: Scene | ((lang: "de" | "en") => Scene);
  /** The way there from the dashboard. */
  go?: (desk: Desk) => Promise<void>;
  /** This must be on the screen then (the check would otherwise look at the dashboard behind it). */
  shows?: string;
  /** What lies on top there, when it is not the last window or sheet. */
  scope?: string;
}

const wait = (desk: Desk, ms: number) => desk.page.waitForTimeout(ms);
/** A key set up in Windows for this action, as the host tells it. */
const key = (action: string) => async (desk: Desk) => { await desk.page.evaluate((name) => (window as any).__showcaseHotkey(name), action); await wait(desk, 900); };
const tell = (desk: Desk, event: string, data: unknown) => desk.page.evaluate(({ event, data }) => (window as any).everywhereTell({ event, data }), { event, data });
const event = (name: string, detail?: unknown) => async (desk: Desk) => { await desk.page.evaluate(({ name, detail }) => { window.dispatchEvent(new CustomEvent(name, { detail })); }, { name, detail }); await wait(desk, 600); };
const bar = (index: number) => async (desk: Desk) => { await desk.press(`.deck-dock > .touch-action:nth-child(${index} of .touch-action)`); await wait(desk, 500); };
const steps = (...all: (string | { name: string } | ((desk: Desk) => Promise<void>))[]) => async (desk: Desk) => { for (const one of all) if (typeof one === "function") await one(desk); else await desk.press(one, undefined); };
/** Something in the window or sheet on top. */
const inside = (target: string | { name: string }) => (desk: Desk) => desk.press(target, "[role=dialog]");
const settings = (tab: string) => event("emberdeck:open-settings", tab);
/** `target` on a card of this kind: every one of a list, never one of the page around it. */
const on = (kind: string, target: string) => `[data-widget-kind="${kind}"] :is(${target})`;

const lamps = Array.from({ length: 16 }, (_, i) => ({ id: `light.demo_${i}`, domain: "light", state: i % 3 ? "off" : "on", name: `Deckenlampe Wohnzimmer ${i + 1}` }));
const asking = (lang: "de" | "en"): PendingRequest[] => [{ ...demoRequest(lang) }];
const question = (lang: "de" | "en"): PendingRequest[] => [{ ...demoRequest(lang), key: "demo-question", agent: "Claude Code", method: "claude/PreToolUse", choices: ["accept", "decline"],
  payload: { tool_name: "AskUserQuestion", tool_input: { questions: [{ question: lang === "de" ? "Wie soll die Übersicht heißen?" : "What should the overview be called?", header: "Name", multiSelect: false, options: [{ label: lang === "de" ? "Regen" : "Rain", description: lang === "de" ? "Kurz und klar" : "Short and clear" }, { label: lang === "de" ? "Regen pro Monat" : "Rain per month", description: lang === "de" ? "Sagt genau, was zu sehen ist" : "Says exactly what is shown" }] }] } } } as unknown as PendingRequest];

export const settingsTabs = ["themes", "appearance", "background", "layouts", "pages", "navigation", "shortcuts", "display", "remote", "hotkeys", "capture", "automation", "integrations", "agents", "ha", "weather", "notifications", "security", "report", "help"] as const;

const kinds = (...names: Card[]): Scene => ({ cards: names });
/** Nothing connected, nothing written, nothing there. */
const nothing: Scene["state"] = {
  patch: { discord: { ready: false }, discordSpeaking: [], haStatus: "Nicht eingerichtet", haControls: [], media: { available: false }, mediaLast: null, game: null, audio: { devices: [], sessions: [], levels: true },
    storage: { at: Date.now(), error: null, drives: [] }, batteries: { at: Date.now(), error: null, unsupported: [], devices: [] }, powerPlan: { active: null, error: null, plans: [] }, hdr: [], phone: { way: "ready", locked: false, count: 0, items: [] }, files: { way: "ready", folder: "fine", running: [], list: [], count: 0, photos: 0, videos: 0, more: false } },
  answers: { "ha.events": [], "windows.list": [], "games.library": [], "media.apps": [], "notifications.list": [], "photos.list": { found: false, exists: false, unsupported: 0, missing: 0, items: [] }, "steam.friends": { error: null, friends: [] }, "integrations.status": { github: null, markets: {}, steam: { key: false, steamId: null, detected: null }, spotify: { connected: false } } },
  notifications: [],
};
/** Everything set up, and nothing answers. */
const broken: Scene["state"] = {
  patch: { haStatus: "Nicht erreichbar", discord: { ready: false, message: "Die lokale Discord-Verbindung ist momentan nicht erreichbar." }, discordSpeaking: [], media: { available: false }, mediaError: "Die Windows-Mediensteuerung antwortet gerade nicht.", audioError: "Windows-Audio antwortet nicht.",
    storage: { at: Date.now(), error: "Laufwerke konnten nicht gelesen werden.", drives: [] }, batteries: { at: Date.now(), error: "Akkus konnten nicht gelesen werden.", unsupported: [], devices: [] }, powerPlan: { active: null, error: "Energiepläne konnten nicht gelesen werden.", plans: [] }, sensors: [], sensorError: "Sensoren konnten nicht gelesen werden." },
  fails: ["weather.read", "ha.events", "windows.list", "games.library", "feeds.read", "markets.quotes", "github.repos", "steam.friends", "photos.list", "capture.list"],
};
const allCards: Card[] = ["clock", "weather", "calendar", "notes", "checklist", "timer", "notifications", "news", "markets", "photos", "homecontrols", "github", "sensors", "network", "storage", "batteries", "powerplan", "media", "mixer", "volume", "audiodevices", "discord", "agents", "limits", "game", "friends", "controls", "shortcuts", "windows", "power", "oled", "micmute", "dnd", "hdr", "capture", "phone", "custom"];
const emptyCards: Card[] = ["weather:none", "calendar", "notes:none", "checklist:none", "notifications:none", "news:none", "markets:none", "photos:none", "homecontrols", "github:none", "storage", "batteries", "powerplan", "media", "mixer", "audiodevices", "discord", "game", "friends", "windows", "hdr", "agents:none", { is: "shortcuts", config: { shortcutPicks: [], shortcutShows: "own" } as never }, { is: "custom", config: { custom: { layout: "row", blocks: [] } } as never }, "phone", "capture"];
const brokenCards: Card[] = ["weather", "calendar", "news", "markets", "photos", "homecontrols", "github", "sensors", "storage", "batteries", "powerplan", "media", "mixer", "discord", "game", "friends", "windows", "capture"];

const cardPages = (kind: Kind, tag: string, cards: Card[], perPage: number, scene: Scene = {}): Place[] =>
  Array.from({ length: Math.ceil(cards.length / perPage) }, (_, i) => ({ id: `${tag}-${i + 1}`, kind, scene: { ...scene, cards: cards.slice(i * perPage, i * perPage + perPage) }, scope: ".dashboard" }));
const view = (id: string, action: string, scene?: Scene): Place => ({ id, kind: "view", scene, go: key(action), scope: ".dashboard" });

const updateNow = { status: "available", current: "0.37.0", latest: "0.38.0", canInstall: true, checkedAt: new Date().toISOString(), notes: "" };
const first = (more: object = {}): Scene => ({ profile: (p) => { p.settings.onboarding = { ...p.settings.onboarding, ...more } as typeof p.settings.onboarding; } });

/** Claude at rest while its conversations elsewhere are not shown, large, as usual, small and flat. */
const restsElsewhere: Place = { id: "agents-elsewhere", kind: "card", scene: kinds({ is: "agents:elsewhere", w: 10, h: 7 }, "agents:elsewhere", { is: "agents:elsewhere", w: 6, h: 4 }, { is: "agents:elsewhere", w: 9, h: 3 }), scope: ".dashboard" };

// ---------------- the PC ----------------
export const deskPlaces: Place[] = [
  ...cardPages("card", "cards", allCards, 6), restsElsewhere,
  ...cardPages("empty", "empty", emptyCards, 6, { state: nothing, settings: { weather: { enabled: false, name: "", latitude: 0, longitude: 0, unit: "celsius" } } }),
  ...cardPages("error", "error", brokenCards, 6, { state: broken }),
  { id: "page-empty", kind: "empty", scene: { cards: [], profile: (p) => { p.layouts.standard = [{ id: "one", name: "Start", fine: true, widgets: [] }]; } }, scope: ".dashboard" },

  view("gaming", "viewGaming"), view("gaming-playing", "viewGaming", { state: { demo: { SetGaming: true } } }), view("media", "viewMedia"), view("discord", "viewDiscord"), view("development", "viewDevelopment"), view("standby", "viewStandby"),

  { id: "views", kind: "window", go: bar(1), shows: ".view-choices" },
  { id: "mixer", kind: "window", go: bar(2) },
  { id: "ai-center", kind: "window", go: bar(3), shows: ".ki-sheet" },
  { id: "notifications", kind: "window", go: bar(4), shows: ".notification-card" },
  { id: "notifications-empty", kind: "empty", scene: { state: { notifications: [] } }, go: bar(4) },
  { id: "hardware", kind: "window", go: bar(6), shows: ".hw-dialog" },
  { id: "network-details", kind: "window", scene: kinds("network"), go: steps(on("network", ".widget-heading")), shows: ".hw-dialog" },
  { id: "shortcuts-all", kind: "window", go: bar(7) },
  { id: "media-window", kind: "window", scene: kinds("media"), go: steps(on("media", ".widget-heading")) },
  { id: "discord-window", kind: "window", scene: kinds("discord"), go: steps(on("discord", ".widget-heading")), shows: ".dc-window" },
  { id: "discord-stream", kind: "window", go: steps(key("viewDiscord"), ".dc-stream-key, .discord-page [class*=stream]"), shows: ".dc-window" },
  { id: "audio-profiles", kind: "window", go: steps(bar(2), inside({ name: "Audioprofil anlegen" })) },
  { id: "games-library", kind: "window", scene: kinds("game"), go: steps(on("game", ".gm-all")), shows: ".r2-games" },
  { id: "games-edit", kind: "dialog", scene: kinds("game"), go: steps(on("game", ".gm-all"), inside({ name: "Umbenennen oder ausblenden" })) },
  { id: "home-all", kind: "window", scene: { cards: [{ is: "homecontrols", w: 6, h: 4, config: { haEntities: lamps.map(({ id }) => id) } }], state: { patch: { haControls: lamps } } }, go: steps(on("homecontrols", ".home-more")) },
  { id: "lamp", kind: "window", scene: kinds("homecontrols"), go: async (desk) => { await desk.page.locator(on("homecontrols", ".home-control")).first().hover(); await desk.page.mouse.down(); await wait(desk, 900); await desk.page.mouse.up(); await wait(desk, 300); } },
  { id: "github-details", kind: "window", scene: kinds("github"), go: steps(on("github", ".gh-repo")) },
  { id: "note-edit", kind: "window", scene: kinds("notes"), go: steps(on("notes", ".notes-tools .icon-button, .icon-button.small")), shows: ".note-dialog" },
  { id: "notes-all", kind: "window", scene: kinds("notes"), go: steps(on("notes", ".tabs-more")) },
  { id: "list-edit", kind: "window", scene: kinds({ is: "checklist:many", w: 6, h: 4 }), go: steps(on("checklist", ".icon-button.small")) },
  { id: "timer-own", kind: "dialog", scene: kinds("timer"), go: steps(on("timer", ".own-time-button, .timer-own-icon")), shows: ".own-duration-dialog" },
  { id: "sleep-timer", kind: "card", scene: kinds({ is: "timer:sleep-running", w: 4, h: 4 }, { is: "timer:sleep-running", w: 8, h: 4 }), scope: ".dashboard" },
  { id: "battery-help", kind: "dialog", scene: kinds("batteries"), go: steps(on("batteries", ".battery-help-icon, .battery-help-link")) },
  { id: "power-plan", kind: "dialog", scene: kinds({ is: "powerplan:7", w: 4, h: 4 }, { is: "powerplan:7", w: 6, h: 4 }), go: steps(on("powerplan", ".plan-more")) },
  { id: "power-ask", kind: "dialog", scene: kinds("power"), go: steps(on("power", ".power-shutdown")) },
  { id: "markets-setup", kind: "dialog", scene: kinds("markets"), go: steps(on("markets", ".icon-button.small")) },
  { id: "feeds-setup", kind: "dialog", scene: kinds("news"), go: steps({ name: "Feed hinzufügen" }) },
  { id: "github-setup", kind: "dialog", scene: kinds("github"), go: steps({ name: "Repository hinzufügen" }) },
  { id: "phone-sheet", kind: "window", scene: kinds("phone"), go: steps(on("phone", ".phone-notice")), shows: ".phone-sheet" },
  { id: "capture-view", kind: "window", scene: kinds("capture"), go: steps(on("capture", ".cap-last")) },
  { id: "approval", kind: "dialog", scene: (lang) => ({ state: { requests: asking(lang) } }), shows: ".approval-dialog" },
  { id: "question", kind: "dialog", scene: (lang) => ({ state: { requests: question(lang) } }), shows: ".approval-dialog" },
  { id: "guide-ha", kind: "window", go: event("emberdeck:open-guide", "ha"), shows: ".guide-page" },
  { id: "guide-discord", kind: "window", go: event("emberdeck:open-guide", "discord"), shows: ".guide-page" },
  { id: "guide-steamgriddb", kind: "window", go: event("emberdeck:open-guide", "steamgriddb"), shows: ".guide-page" },
  { id: "phone-studio", kind: "window", go: event("emberdeck:open-device-center"), shows: ".phone-studio" },
  { id: "pairing", kind: "dialog", go: event("emberdeck:open-pairing"), shows: ".pair-dialog" },
  { id: "delete-notifications", kind: "dialog", go: steps(bar(4), inside({ name: "Alle löschen" })) },
  { id: "quit", kind: "dialog", go: steps(settings("themes"), { name: "EmberDeck beenden" }) },
  { id: "fonts", kind: "dialog", go: steps(settings("appearance"), { name: "Uhr:" }) },
  { id: "reset-all", kind: "dialog", go: steps(settings("help"), { name: "Alles zurücksetzen und neu einrichten" }) },
  { id: "feedback", kind: "dialog", go: steps(settings("help"), { name: "Fehler melden oder Funktion wünschen" }) },

  ...settingsTabs.map((tab): Place => ({ id: `settings-${tab}`, kind: "settings", go: settings(tab), shows: ".settings-pane, .settings-overview" })),
  { id: "settings-start", kind: "settings", go: settings("start"), shows: ".settings-pane, .settings-overview" },
  { id: "settings-search", kind: "settings", go: steps(settings("themes"), ".settings-search-toggle", async (desk) => { await desk.page.locator(".settings-search input").fill(desk.look.lang === "de" ? "Farbe" : "Colour"); await wait(desk, 250); }), shows: ".settings-search-results" },

  { id: "layout-editor", kind: "editor", scene: kinds("clock", "weather", "timer", "calendar", "notes"), go: steps(settings("themes"), ".settings-actions button"), scope: ".app" },
  { id: "library", kind: "editor", scene: kinds("clock", "weather", "timer", "calendar", "notes"), go: steps(settings("themes"), ".settings-actions button", "[data-tour=add-widget]"), shows: ".library-dialog" },
  { id: "card-settings-weather", kind: "editor", scene: kinds("weather"), go: event("emberdeck:open-widget-settings", { id: "every-0-weather", focus: "" }), shows: ".widget-settings-dialog" },
  { id: "card-settings-clock", kind: "editor", scene: kinds("clock"), go: event("emberdeck:open-widget-settings", { id: "every-0-clock", focus: "" }), shows: ".widget-settings-dialog" },
  { id: "card-settings-timer", kind: "editor", scene: kinds("timer"), go: event("emberdeck:open-widget-settings", { id: "every-0-timer", focus: "" }), shows: ".widget-settings-dialog" },
  { id: "card-settings-media", kind: "editor", scene: kinds("media"), go: event("emberdeck:open-widget-settings", { id: "every-0-media", focus: "" }), shows: ".look-choice" },
  { id: "card-settings-news", kind: "editor", scene: kinds("news"), go: event("emberdeck:open-widget-settings", { id: "every-0-news", focus: "" }), shows: ".widget-settings-dialog" },
  { id: "widget-editor", kind: "editor", scene: kinds("custom"), go: event("emberdeck:edit-widget", { id: "every-0-custom" }), shows: ".we-layer" },
  { id: "shortcut-editor", kind: "editor", scene: kinds("shortcuts"), go: event("emberdeck:edit-widget", { id: "every-0-shortcuts" }), shows: ".we-layer" },

  { id: "toast", kind: "message", go: key("sleepTimer"), scope: ".toast-stack" },
  { id: "toast-undo", kind: "message", go: steps(bar(4), inside(".notification-card .icon-button")), scope: ".toast-stack" },
  { id: "toast-error", kind: "message", scene: { state: { fails: ["oled.toggle"] } }, go: key("oled"), scope: ".toast-stack" },
  { id: "banner", kind: "message", go: async (desk) => { await tell(desk, "notifications", [{ id: "banner-1", source: "Home Assistant", title: desk.look.lang === "de" ? "Waschmaschine fertig" : "Washing machine done", message: desk.look.lang === "de" ? "Das Programm ist zu Ende." : "The programme has finished.", priority: "normal", time: new Date().toISOString(), read: false }]); await wait(desk, 500); }, scope: ".notification-popup, .notification-banner" },
  { id: "timer-alarm", kind: "message", scene: kinds("timer:ringing"), scope: ".app" },
  { id: "tour-offer", kind: "message", scene: first({ tourOffer: true }), scope: ".hint-card" },
  { id: "news", kind: "message", scene: first({ seenVersion: "0.36.1", designAsked: true, toursOffered: [] }), scope: ".hint-card" },
  { id: "update", kind: "message", scene: { settings: { updateMode: "manual" } as never, state: { patch: { update: updateNow } } }, scope: ".hint-card" },
  { id: "remote-offer", kind: "message", scene: { ...first({ remoteOffer: {} }), state: { answers: { "remote.status": { usage: "panel", enabled: false } } } }, scope: ".hint-card" },
  { id: "usage-question", kind: "message", scene: { state: { answers: { "usage.consent": { state: "unknown", at: null, source: null, previous: null, prompt: true, sends: true } } } } },
  { id: "oled-banner", kind: "message", scene: kinds("clock"), go: key("oled"), scope: ".app" },

  // The invitation comes by itself two minutes after the start.
  { id: "community", kind: "message", scene: first({ community: { since: 1 } }), scope: ".hint-card", go: async (desk) => {
    await desk.page.evaluate(() => { const now = Date.now; Date.now = () => now() + 180_000; });
    await bar(1)(desk); await desk.page.keyboard.press("Escape"); await wait(desk, 900);
  } },
  ...["welcome", "usage", "display", "device", "rights", "network", "pair", "devicelayout", "keepawake", "interests", "preset", "design", "integrations", "summary"].map((step): Place => ({ id: `setup-${step}`, kind: "setup", scope: ".setup", shows: ".setup",
    scene: { profile: (p) => { p.settings.onboarding = { step, path: "custom", usage: "both", remoteDevice: "iphone", interests: ["ai", "gaming"], preset: "balanced" } as unknown as typeof p.settings.onboarding; } } })),
];

// ---------------- a phone or tablet ----------------
const handView = (name: string) => async (desk: Desk) => {
  await desk.press(".remote-sheet-open");
  await desk.press({ name }, ".remote-sheet");
  await wait(desk, 900);
};
/** A tablet has buttons on its cards; the sheets below open from the thing itself, as on a phone. */
const byTouch: Scene["profile"] = (p) => { if (p.deviceLayouts?.[0]) p.deviceLayouts[0].controlMode = "direct"; };
const handSheet = (id: string, card: Card, target: string, more: Partial<Place> = {}): Place => ({ id, kind: "sheet", scene: { ...kinds(card), profile: byTouch }, go: steps(target), shows: ".widget-sheet", ...more });
export const handPlaces: Place[] = [
  ...cardPages("card", "cards", allCards, 4), restsElsewhere,
  ...cardPages("empty", "empty", emptyCards.filter((card) => !["phone", "capture", "windows"].includes(card as string)), 4, { state: nothing, settings: { weather: { enabled: false, name: "", latitude: 0, longitude: 0, unit: "celsius" } } }),
  { id: "no-rights", kind: "empty", scene: { cards: ["weather", "calendar", "notes", "photos"], rights: { scopes: ["system"], tier: "view" } }, scope: ".dashboard" },
  ...cardPages("empty", "view-only", allCards, 4, { rights: { tier: "view", scopes: undefined as never, pcControl: false, pcActions: false, discordControl: false, agentApprovals: false, files: false } as never }),
  { id: "menu", kind: "sheet", go: steps(".remote-sheet-open"), shows: ".remote-sheet" },
  { id: "send", kind: "sheet", go: steps(".remote-sheet-open", ".remote-sheet .send-row, .remote-sheet [class*=send]"), shows: ".widget-sheet, .remote-sheet" },
  ...["Gaming", "Medien", "Discord", "Development", "Standby"].map((name): Place => ({ id: `view-${name.toLowerCase()}`, kind: "view", go: handView(name), scope: ".dashboard" })),
  handSheet("weather", "weather", on("weather", ".info-cover")),
  handSheet("calendar", "calendar", on("calendar", ".agenda-lead, .fit-cell")),
  handSheet("note", "notes", on("notes", ".fit-cell")),
  handSheet("note-new", "notes", on("notes", ".add-chip")),
  handSheet("task-new", "checklist", on("checklist", ".add-chip")),
  handSheet("notification", "notifications", on("notifications", ".fit-cell")),
  handSheet("notifications-all", "notifications:many", on("notifications", ".fit-all, .plus-chip")),
  handSheet("news-item", "news", on("news", ".fit-cell")),
  handSheet("news-all", "news", on("news", ".fit-all, .plus-chip")),
  handSheet("market", "markets", on("markets", ".fit-cell")),
  handSheet("github", "github", on("github", ".fit-cell"), { shows: "[role=dialog]" }),
  handSheet("friend", "friends", on("friends", ".fit-cell")),
  handSheet("photo", "photos", on("photos", ".info-open")),
  handSheet("limits", "limits", on("limits", ".card-open")),
  handSheet("network", "network", on("network", ".sensor-open")),
  handSheet("hardware", "sensors", on("sensors", ".sensor-open")),
  handSheet("media", "media", on("media", ".media-direct-more")),
  handSheet("mixer", "mixer", on("mixer", ".fader-button")),
  handSheet("audio-devices", "audiodevices", on("audiodevices", ".fader-button")),
  handSheet("discord", "discord", on("discord", ".info-cover")),
  handSheet("lamp", "homecontrols", on("homecontrols", ".sr-only")),
  handSheet("timer-own", "timer", `${on("timer", "button[aria-label='Eigene Zeit']")}, ${on("timer", "button[aria-label='Own time']")}, ${on("timer", "button[aria-label='Custom time']")}`),
  handSheet("shortcuts-all", "shortcuts", on("shortcuts", ".plus-chip, .even-open"), { scene: { ...kinds("shortcuts"), profile: (p) => { byTouch(p); p.shortcuts = Array.from({ length: 60 }, (_, i) => ({ ...p.shortcuts[i % 6], id: `every-shortcut-${i}`, label: `${p.shortcuts[i % 6].label.split(" ")[0]} ${i + 1}` })); } } }),
  { id: "power-ask", kind: "dialog", scene: kinds("power"), go: steps(on("power", ".power-shutdown")), shows: "[role=dialog]" },
  { id: "placeholder", kind: "dialog", scene: { cards: ["weather", "calendar"], rights: { scopes: ["system"], tier: "view" } }, go: steps(".remote-placeholder"), shows: "[role=dialog]" },
];
/** Sheets a tablet has no need for: its card shows every device and program itself. */
export const phoneOnly = new Set(["mixer", "audio-devices"]);

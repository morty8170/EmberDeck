// Dashboard presets: plain data on top of the normal profile. A preset is a list of Start pages (12 × 6 raster);
// a slot that needs an optional integration names it and a fallback that fits the same box, so a preset never
// shows a dead widget when, say, Home Assistant is not set up. New presets are one entry in `presets`.
import { newWidget, uid } from "../profile";
import { notCoarse } from "../layoutEdit";
import { toFinePage } from "../gridUnit";
import { interests, type Interest, type Page, type Profile, type Snapshot, type Widget, type WidgetConfig, type WidgetKind } from "../types";
import { labels, localize, msg, t } from "../i18n";
import { codexConnected } from "../agentStatus";

export { interests, type Interest };
export const interestLabels: Record<Interest, { name: string; detail: string }> = {
  gaming: { name: msg("Gaming"), detail: msg("Spiele starten, FPS, Leistung") },
  monitor: { name: msg("System\u00ADüberwachung"), detail: msg("CPU, GPU, RAM, Temperaturen, Netzwerk") },
  media: { name: msg("Musik & Medien"), detail: msg("Wiedergabe, Lautstärke, Audiogeräte") },
  smarthome: { name: msg("Smart Home"), detail: msg("Home Assistant: Lichter, Szenen, Termine") },
  ai: { name: msg("KI & Entwicklung"), detail: msg("Codex und Claude Code, Limits, Freigaben") },
  communication: { name: msg("Kommunikation"), detail: msg("Discord, Mikrofon, Meldungen") },
  productivity: { name: msg("Produktivität"), detail: msg("Schnellzugriffe, Fenster, Timer") },
  info: { name: msg("Uhr & Wetter"), detail: msg("Zeit, Datum, Wetter auf einen Blick") },
};
for (const entry of Object.values(interestLabels)) localize(entry, ["name", "detail"]);

/** Optional integrations a widget can depend on. Everything else works on every PC. */
export type Capability = "ha" | "weather" | "codex" | "claude" | "discord";
export const capabilityLabels: Record<Capability, string> = labels({
  ha: msg("Home Assistant"), weather: msg("Wetterstandort"), codex: msg("Codex"), claude: msg("Claude Code"), discord: msg("Discord"),
});
export const allCapabilities = () => new Set<Capability>(["ha", "weather", "codex", "claude", "discord"]);

interface Box { kind: WidgetKind; x: number; y: number; w: number; h: number; config?: WidgetConfig }
export interface PresetSlot extends Box {
  /** Any one of these must be available, otherwise `fallback` is used (same box). */
  needs?: Capability[];
  fallback?: Omit<Box, "x" | "y" | "w" | "h">;
}
export interface DashboardPreset {
  id: string;
  name: string;
  tagline: string;
  interests: Interest[];
  pages: PresetSlot[][];
  pageNames?: string[];
}

const s = (kind: WidgetKind, x: number, y: number, w: number, h: number, extra: Partial<PresetSlot> = {}): PresetSlot => ({ kind, x, y, w, h, ...extra });

export const presets: DashboardPreset[] = [
  {
    id: "balanced", name: msg("Ausgewogen"), tagline: msg("Uhr, Wetter, Musik, Leistung und Schnellzugriffe – ein guter Start für alles."),
    interests: ["info", "media", "monitor", "productivity"],
    pages: [[
      s("clock", 0, 0, 3, 3), s("weather", 3, 0, 3, 3, { needs: ["weather"], fallback: { kind: "timer" } }), s("media", 6, 0, 6, 3),
      s("sensors", 0, 3, 6, 3, { config: { display: "graph", showVram: true } }), s("controls", 6, 3, 3, 3), s("shortcuts", 9, 3, 3, 3),
    ]],
  },
  {
    id: "gaming", name: msg("Gaming"), tagline: msg("Spielebibliothek, Leistung im Spiel, Audio und Netzwerk; Mixer und Shortcuts auf Seite 2."),
    interests: ["gaming", "monitor"], pageNames: [msg("Gaming"), msg("Gaming-Tools")],
    pages: [
      [s("game", 0, 0, 6, 6), s("sensors", 6, 0, 6, 3, { config: { display: "graph", showVram: true } }), s("audiodevices", 6, 3, 3, 3), s("network", 9, 3, 3, 3)],
      [s("shortcuts", 0, 0, 6, 6), s("mixer", 6, 0, 6, 4), s("micmute", 6, 4, 3, 2), s("dnd", 9, 4, 3, 2)],
    ],
  },
  {
    id: "monitor", name: msg("Systemmonitor"), tagline: msg("CPU, GPU, RAM und Temperaturen groß, dazu Netzwerk und PC-Aktionen."),
    interests: ["monitor"], pageNames: [msg("System")],
    pages: [[
      s("sensors", 0, 0, 8, 4, { config: { display: "graph", showVram: true } }), s("sensors", 8, 0, 4, 6, { config: { display: "bars", showVram: true, title: msg("Alle Werte") } }),
      s("network", 0, 4, 4, 2), s("power", 4, 4, 4, 2),
    ]],
  },
  {
    id: "media", name: msg("Medien"), tagline: msg("Großer Player, Mixer, Audiogerät und Lautstärke direkt im Griff."),
    interests: ["media"], pageNames: [msg("Medien")],
    pages: [[
      s("media", 0, 0, 8, 4), s("mixer", 8, 0, 4, 6), s("audiodevices", 0, 4, 4, 2), s("volume", 4, 4, 2, 2), s("micmute", 6, 4, 2, 2),
    ]],
  },
  {
    id: "smarthome", name: msg("Smart Home"), tagline: msg("Lichter, Szenen und Termine aus Home Assistant, dazu Uhr und Wetter."),
    interests: ["smarthome", "info"], pageNames: [msg("Zuhause")],
    pages: [[
      s("homecontrols", 0, 0, 8, 4, { needs: ["ha"], fallback: { kind: "shortcuts" } }),
      s("calendar", 8, 0, 4, 4, { needs: ["ha"], fallback: { kind: "timer" } }),
      s("clock", 0, 4, 4, 2), s("weather", 4, 4, 4, 2, { needs: ["weather"], fallback: { kind: "network" } }), s("notifications", 8, 4, 4, 2),
    ]],
  },
  {
    id: "ai", name: msg("KI & Entwicklung"), tagline: msg("Codex und Claude Code mit Aufgaben, Limits und Freigaben, dazu ein Fokus-Timer."),
    interests: ["ai", "productivity"], pageNames: [msg("KI-Center")],
    pages: [[
      s("agents", 0, 0, 6, 4, { config: { agent: "codex" }, needs: ["codex"], fallback: { kind: "shortcuts" } }),
      s("agents", 6, 0, 6, 4, { config: { agent: "claude" }, needs: ["claude"], fallback: { kind: "notifications" } }),
      s("limits", 0, 4, 6, 2, { needs: ["codex", "claude"], fallback: { kind: "windows" } }), s("timer", 6, 4, 3, 2), s("dnd", 9, 4, 3, 2),
    ]],
  },
  {
    id: "communication", name: msg("Kommunikation"), tagline: msg("Discord-Sprachkanal, Mikrofon, Audiogerät und Meldungen für Calls und Streams."),
    interests: ["communication"], pageNames: [msg("Calls")],
    pages: [[
      s("discord", 0, 0, 6, 6, { needs: ["discord"], fallback: { kind: "mixer" } }), s("micmute", 6, 0, 3, 3), s("audiodevices", 9, 0, 3, 3), s("notifications", 6, 3, 6, 3),
    ]],
  },
  {
    id: "productivity", name: msg("Produktiv"), tagline: msg("Programme und Ordner mit einem Tipp, offene Fenster, Timer und Nicht stören."),
    interests: ["productivity"], pageNames: [msg("Arbeit")],
    pages: [[
      s("shortcuts", 0, 0, 6, 4), s("windows", 6, 0, 6, 4), s("timer", 0, 4, 4, 2),
      s("calendar", 4, 4, 4, 2, { needs: ["ha"], fallback: { kind: "clock" } }), s("dnd", 8, 4, 2, 2), s("micmute", 10, 4, 2, 2),
    ]],
  },
  {
    id: "daily", name: msg("Alltag"), tagline: msg("Analoguhr, Notizen, Checkliste und Bilderrahmen, dazu Laufwerke und Akkus im Blick."),
    interests: ["productivity", "info"], pageNames: [msg("Alltag")],
    pages: [[
      s("clock", 0, 0, 4, 3, { config: { clockStyle: "analog", showDate: true } }), s("notes", 4, 0, 4, 3), s("checklist", 8, 0, 4, 3),
      s("photos", 0, 3, 4, 3), s("storage", 4, 3, 4, 3), s("batteries", 8, 3, 4, 3),
    ]],
  },
  {
    id: "minimal", name: msg("Minimal"), tagline: msg("Große Uhr, Wetter und Musik. Ruhig, viel Luft, wenig Ablenkung."),
    interests: ["info"], pageNames: [msg("Start")],
    pages: [[
      s("clock", 0, 0, 8, 6, { config: { showDate: true } }), s("weather", 8, 0, 4, 3, { needs: ["weather"], fallback: { kind: "timer" } }), s("media", 8, 3, 4, 3),
    ]],
  },
  {
    id: "blank", name: msg("Leere Fläche"), tagline: msg("Startet ohne Widgets. Du stellst alles selbst zusammen."),
    interests: [], pageNames: [msg("Dashboard")],
    pages: [[]],
  },
];
for (const preset of presets) localize(preset, ["name", "tagline"]);
export const presetById = (id: string) => presets.find((p) => p.id === id);

/** The live data the capabilities depend on (a component subscribes to these keys only). */
export const capabilityKeys = ["haStatus", "codex", "claude", "discord"] as const;
export type CapabilitySource = Pick<Snapshot, (typeof capabilityKeys)[number]>;
/** What is available right now. Weather counts once a location is saved. */
export function capabilitiesFrom(snapshot: CapabilitySource, settings: Profile["settings"]): Set<Capability> {
  const caps = new Set<Capability>();
  if (snapshot.haStatus === "Verbunden") caps.add("ha");
  if (settings.weather?.enabled) caps.add("weather");
  if (codexConnected(snapshot.codex?.status)) caps.add("codex");
  if (snapshot.claude?.installed) caps.add("claude");
  if (snapshot.discord?.ready) caps.add("discord");
  return caps;
}

/** Which integrations a preset would like (shown as hints in the preview). */
export function presetNeeds(preset: DashboardPreset): Capability[] {
  return [...new Set(preset.pages.flat().flatMap((slot) => slot.needs ?? []))];
}

function widgetFor(slot: PresetSlot, caps: Set<Capability>): Widget {
  const use = !slot.needs || slot.needs.some((need) => caps.has(need)) || !slot.fallback ? slot : { ...slot, ...slot.fallback, config: slot.fallback.config };
  const config = structuredClone(use.config ?? {});
  // A preset title (e.g. "Alle Werte") is saved in the profile in the language of the moment.
  if (typeof config.title === "string") config.title = t(config.title);
  return { ...newWidget(use.kind, slot.x, slot.y), w: slot.w, h: slot.h, config };
}

/** Pages of a preset with fresh ids, dependent widgets swapped for their fallbacks. */
export function presetPages(preset: DashboardPreset, caps: Set<Capability>): Page[] {
  return preset.pages.map((slots, index) => ({
    id: uid(),
    name: preset.pageNames?.[index] ? t(preset.pageNames[index]) : index === 0 ? preset.name : `${preset.name} ${index + 1}`,
    widgets: slots.map((slot) => widgetFor(slot, caps)),
  }));
}

/**
 * New profile with the preset on the Start view. "replace" swaps the Start pages, "add" appends them
 * (up to the 12-page limit). Nothing else in the profile changes, and the input is not mutated.
 */
export function applyPreset(profile: Profile, preset: DashboardPreset, caps: Set<Capability>, mode: "replace" | "add"): Profile {
  const next = structuredClone(profile);
  const pages = presetPages(preset, caps);
  // Presets are made in 12 × 6; in the 24-column raster their pages are doubled like every other Start page.
  const fitted = next.settings.columns === 24 ? pages.map((page) => toFinePage(page)) : pages;
  next.layouts.standard = mode === "replace" ? fitted : [...next.layouts.standard, ...fitted].slice(0, 12);
  // Presets use half cells of the coarse raster (e.g. four widgets of 1.5 coarse columns): they get the fine raster.
  if (next.settings.columns === 6 && notCoarse(next.layouts.standard).length) next.settings.columns = 12;
  return next;
}

/** Presets ordered by how well they match the chosen interests; Ausgewogen leads when nothing is chosen. */
export function recommend(chosen: readonly Interest[]): DashboardPreset[] {
  const score = (p: DashboardPreset) => p.interests.filter((i) => chosen.includes(i)).length + (p.interests[0] && chosen.includes(p.interests[0]) ? .5 : 0);
  if (!chosen.length) return [...presets];
  return [...presets].sort((a, b) => score(b) - score(a));
}

/**
 * Several interests: one page per interest, taken from the best matching preset ("Für dich"). Returns
 * null for fewer than two distinct pages, where a normal preset fits better.
 */
export function combinedPreset(chosen: readonly Interest[]): DashboardPreset | null {
  const picked: DashboardPreset[] = [];
  for (const interest of chosen) {
    const best = presets.find((p) => p.interests[0] === interest && p.id !== "balanced") ?? presets.find((p) => p.interests.includes(interest) && p.id !== "balanced");
    if (best && !picked.includes(best)) picked.push(best);
  }
  if (picked.length < 2) return null;
  const chosenPresets = picked.slice(0, 4);
  return {
    id: "mix", name: t("Für dich"), tagline: t("Eine Seite je Interesse: {value}. Wischen wechselt die Seite.", { value: chosenPresets.map((p) => t(p.pageNames?.[0] ?? p.name)).join(", ") }),
    interests: [...chosen], pages: chosenPresets.map((p) => p.pages[0]), pageNames: chosenPresets.map((p) => p.pageNames?.[0] ?? p.name),
  };
}

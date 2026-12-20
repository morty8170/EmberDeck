// Tour chapters as data. Each step points at a real control (CSS selector, preferably data-tour or an
// accessible name) and says what it does. `waitFor: "click"` steps move on when the person taps the control
// itself (guided interaction); `enter` asks the app to get into the right state first (edit mode, settings).
// Chapters are chosen from the person's real setup, so nobody is walked through Home Assistant or AI
// features they do not use, and from the usage the PC reports (remote.json): with "Handy & Tablet" alone the window is
// the device centre, so the panel's menu bar, views and grid are not explained there.
import type { Profile, Usage } from "../types";
import { capabilitiesFrom, type CapabilitySource } from "./presets";
import { localize, msg } from "../i18n";

/** `devices`: the device centre where it belongs, the main view with the usage "devices", else its dialog. */
export type TourAction = "start" | "edit" | "leave-edit" | "settings" | "settings-themes" | "settings-help" | "settings-integrations"
  | "settings-automation" | "settings-layouts" | "settings-pages" | "settings-display" | "settings-remote" | "close-dialogs" | "views" | "mixer"
  | "mode-discord" | "mode-media" | "devices";
export interface TourStep {
  /** Control to highlight; missing or not found = centred card. */
  target?: string;
  /** Control to highlight when `target` is not there (a section only a paired device has, e.g.). */
  fallback?: string;
  title: string;
  text: string;
  /** The card's text while `fallback` stands in for a missing `target` (it says what is there, not what is missing). */
  fallbackText?: string;
  /** Advance when the highlighted control is tapped instead of with "Weiter". */
  waitFor?: "click";
  /** State the app should be in before this step is shown. */
  enter?: TourAction;
}
export interface TourChapter {
  id: string; name: string; summary: string; steps: TourStep[]; exit?: TourAction;
  /** Steps of older what's-new tours (onboarding/newsTour.ts): skipped when neither their target nor their fallback is
   *  there any more, instead of showing a card for a control that no longer exists. */
  skipMissing?: ReadonlySet<TourStep>;
}

const dock = '[data-tour="dock"]';
export const chapters: TourChapter[] = [
  {
    id: "basics", name: msg("Grundlagen"), summary: msg("Menüleiste, Ansichten, Seiten und Gesten."),
    steps: [
      { enter: "start", target: dock, title: msg("Die Menüleiste"), text: msg("Ansichten, Mixer, Meldungen und Einstellungen sind immer unten erreichbar. Welche Knöpfe hier stehen, legst du unter Einstellungen → Menüleiste fest.") },
      { target: '[data-tour="dock"] [aria-label="Ansichten"]', title: msg("Ansichten"), text: msg("Start, Gaming, Medien, Development, Discord und Standby. EmberDeck wechselt auch von selbst, zum Beispiel wenn ein Spiel startet.") },
      { target: ".dashboard", title: msg("Dein Dashboard"), text: msg("Ein Tipp auf ein Widget öffnet die Details. Mit mehreren Seiten wischst du nach links und rechts; die Punkte unten zeigen, wo du bist.") },
      { title: msg("Wischen vom Rand"), text: msg("Vom oberen Rand nach unten öffnet die Meldungen, vom unteren Rand nach oben die Ansichten.") },
    ],
  },
  {
    id: "edit", name: msg("Widgets bearbeiten"), summary: msg("Hinzufügen, verschieben, Größe ändern, entfernen."), exit: "leave-edit",
    steps: [
      { enter: "edit", target: ".dashboard .grid-stack", title: msg("Bearbeiten-Modus"), text: msg("Jetzt lassen sich Widgets verschieben: festhalten und ziehen. Die Größe änderst du an der Ecke unten rechts. Im normalen Betrieb bleibt alles fest.") },
      { target: '[data-tour="add-widget"]', title: msg("Widget hinzufügen"), text: msg("Öffnet die Bibliothek. Passt ein Widget nicht mehr auf die Seite, kommt es auf eine neue Seite.") },
      { target: '.grid-stack .widget [data-tour="widget-config"]', title: msg("Widget einstellen"), text: msg("Das Zahnrad öffnet Inhalt, Stil und Größe eines Widgets. Dort kannst du es auch entfernen.") },
      { target: '[aria-label="Fertig"]', title: msg("Speichern"), text: msg("„Fertig“ verlässt den Modus. Gespeichert wird automatisch, Rückgängig und Wiederholen stehen daneben.") },
    ],
  },
  {
    // The device centre (devices/DeviceCenter.tsx). Without a paired device its side panel shows the preview without a
    // device: the steps about one device's settings then highlight that panel and say what changes once one is paired
    // (`fallbackText`). Every step opens the centre again, so "Zurück" from the settings finds it.
    id: "devices", name: msg("Handy & Tablet"), summary: msg("Gerät koppeln, Vorschau, Anpassen, Rechte und Einstellungen."), exit: "close-dialogs",
    steps: [
      { enter: "devices", target: '[data-tour="device-bar"]', title: msg("Gerät koppeln"), text: msg("Mit „Gerät koppeln“ verbindest du ein Handy oder Tablet im selben WLAN: Es scannt den QR-Code mit der Kamera. Gekoppelte Geräte stehen in dieser Leiste, der Punkt zeigt, ob sie verbunden sind.") },
      { enter: "devices", target: '[data-tour="device-preview"]', title: msg("Live-Vorschau"), text: msg("So zeigt das gewählte Gerät dein Dashboard: im Rahmen des Geräts, in seiner Größe und mit deinen echten Daten. Darunter drehst du die Vorschau oder wählst eine andere Größe.") },
      { enter: "devices", target: '[data-tour="device-layout"]', fallback: '[data-tour="device-settings"]', title: msg("Anpassen und ausblenden"),
        text: msg("Ein Tipp auf ein Widget in der Vorschau blendet es nur auf diesem Gerät aus. Unter „Layout“ gibt „Anpassen“ dem Gerät eigene Seiten; Textgröße, Ausrichtung und Standby stehen darunter."),
        fallbackText: msg("Ohne gekoppeltes Gerät zeigt die Vorschau ein typisches Gerät dieser Größe. Ist eines gekoppelt, blendest du mit einem Tipp in der Vorschau Widgets nur für das Gerät aus, gibst ihm mit „Anpassen“ eigene Seiten und stellst Textgröße, Ausrichtung und Standby ein.") },
      { enter: "devices", target: '[data-tour="device-rights"]', fallback: '[data-tour="device-settings"]', title: msg("Rechte und Datenbereiche"),
        text: msg("Für jedes gekoppelte Gerät legst du hier fest, was es darf (unter „Rechte“) und welche Daten es bekommt (unter „Datenbereiche“). Was ausgeschaltet ist, verlässt den PC nicht."),
        fallbackText: msg("Rechte und Datenbereiche legst du für jedes Gerät fest, sobald es gekoppelt ist: was es darf und welche Daten es bekommt. Was ausgeschaltet ist, verlässt den PC nicht.") },
      { enter: "settings-remote", target: '[data-tour="settings-tab-remote"]', title: msg("Einstellungen „Handy & Tablet“"), text: msg("Hier schaltest du den Zugang für Handy und Tablet an oder aus, siehst die Adresse und die gekoppelten Geräte und öffnest „Geräte & Layouts“ wieder.") },
    ],
  },
  {
    id: "themes", name: msg("Aussehen"), summary: msg("Themes, Hell und Dunkel, Hintergrund."), exit: "close-dialogs",
    steps: [
      { target: '[data-tour="dock"] [aria-label="Einstellungen"]', title: msg("Einstellungen öffnen"), text: msg("Tippe auf „Einstellungen“."), waitFor: "click" },
      { enter: "settings-themes", target: '[data-tour="settings-tab-themes"]', title: msg("Themes"), text: msg("Jedes Theme ändert Farben, Hintergrundbild, Maskottchen, Partikel und Tipp-Feedback, jeweils hell oder dunkel.") },
      { target: '[data-tour="settings-tab-help"]', title: msg("Hilfe & Info"), text: msg("Hier startest du diese Tour oder die Einrichtung erneut, siehst Neuigkeiten und prüfst Integrationen.") },
    ],
  },
  {
    id: "views", name: msg("Ansichten & Automatik"), summary: msg("Gaming- und Medienansicht, automatischer Wechsel."), exit: "close-dialogs",
    steps: [
      { target: '[data-tour="dock"] [aria-label="Ansichten"]', title: msg("Ansicht wählen"), text: msg("Tippe auf „Ansichten“."), waitFor: "click" },
      { target: ".view-choices", title: msg("Feste Ansichten"), text: msg("Gaming zeigt Spiele, FPS und Leistung (FPS-Status unter Hilfe & Info), Medien den großen Player. Eine Ansicht, die du hier wählst, bleibt, bis sich deine Aktivität ändert.") },
      { title: msg("Automatisch wechseln"), text: msg("Unter Einstellungen → Automatische Modi legst du fest, wann EmberDeck selbst wechselt, zum Beispiel bei laufendem Spiel oder Sprachkanal.") },
    ],
  },
  {
    id: "media", name: msg("Musik"), summary: msg("Audio-Insel und Medienansicht."),
    steps: [
      { title: msg("Audio-Insel"), text: msg("Läuft Musik, sitzt oben in der Mitte eine kleine Pille mit Cover und Live-Balken. Ein Tipp öffnet einen kompakten Player.") },
      { target: '[data-tour="dock"] [aria-label="Mixer"]', title: msg("Mixer"), text: msg("Lautstärke je Programm, Ausgabe- und Mikrofongerät.") },
    ],
  },
  {
    id: "smarthome", name: msg("Smart Home"), summary: msg("Home-Assistant-Schalter und Termine."),
    steps: [
      { target: '[data-widget-kind="homecontrols"]', title: msg("Home-Schalter"), text: msg("Lichter, Steckdosen und Szenen aus Home Assistant. Welche Geräte erscheinen, wählst du über das Zahnrad im Bearbeiten-Modus.") },
      { title: msg("Meldungen aus Home Assistant"), text: msg("Automationen können über das Ereignis „emberdeck_notification“ Meldungen auf das Deck schicken. Einrichtung unter Einstellungen → Home Assistant.") },
    ],
  },
  {
    id: "ai", name: msg("KI-Center"), summary: msg("Codex und Claude Code, Freigaben."),
    steps: [
      { target: '[data-tour="dock"] [aria-label="KI-Center"]', title: msg("KI-Center"), text: msg("Aufgaben an Codex oder Claude Code starten, laufende Sitzungen verfolgen und Limits sehen.") },
      { title: msg("Freigaben"), text: msg("Will ein Agent einen Befehl ausführen oder Dateien ändern, erscheint eine Freigabe. Geschlossene Freigaben bleiben als Pille oben erreichbar.") },
    ],
  },
];
for (const chapter of chapters) { localize(chapter, ["name", "summary"]); for (const step of chapter.steps) localize(step, ["title", "text", "fallbackText"]); }
export const chapterById = (id: string) => chapters.find((c) => c.id === id);
/** The short first tour offered after the setup, by the usage the PC reports; the other chapters are offered one by one
 * in Hilfe & Info. The panel (or a PC that does not say): menu bar and editing. "Handy & Tablet" alone: the device centre,
 * which is then the window. "Beides": the panel's tour, then the device centre. */
export function firstTourFor(usage: Usage | null | undefined): string[] {
  if (usage === "devices") return ["devices"];
  if (usage === "both") return ["basics", "edit", "devices"];
  return ["basics", "edit"];
}

/** Chapters that fit this setup; `pendingOnly` leaves out finished ones (for "continue the tour"). `usage`: the PC's
 * (null or missing: unknown, the panel as before). With "devices" the window shows the device centre and its own menu bar
 * ("Gerät koppeln", "Einstellungen"): no chapter about the panel's menu bar, views, mixer or grid there; editing the
 * Start pages (what an automatic device layout shows) and the themes stay, after the device centre's own chapter. Else the
 * order of `chapters` (the device centre after the panel's editing, as in the first tour of "Beides"). */
export function chaptersFor(profile: Profile, snapshot: CapabilitySource, options: { pendingOnly?: boolean; usage?: Usage | null } = {}): TourChapter[] {
  const o = profile.settings.onboarding;
  const chosen = new Set(o?.interests ?? []);
  const caps = capabilitiesFrom(snapshot, profile.settings);
  const kinds = new Set(profile.layouts.standard.flatMap((p) => p.widgets.map((w) => w.kind)));
  const dockItems = new Set(profile.settings.dockItems);
  const panel = options.usage !== "devices";
  const fits: Record<string, boolean> = {
    basics: panel, edit: true, themes: true,
    devices: options.usage === "devices" || options.usage === "both",
    views: panel && (chosen.has("gaming") || chosen.has("media") || chosen.has("communication") || profile.settings.autoMode),
    media: panel && (chosen.has("media") || kinds.has("media")),
    smarthome: panel && (caps.has("ha") || chosen.has("smarthome") || kinds.has("homecontrols")),
    ai: panel && (chosen.has("ai") || caps.has("codex") || caps.has("claude")) && dockItems.has("agents"),
  };
  const done = new Set(o?.tour?.done ?? []);
  const list = chapters.filter((c) => fits[c.id] && !(options.pendingOnly && done.has(c.id)));
  return panel ? list : [...list.filter((c) => c.id === "devices"), ...list.filter((c) => c.id !== "devices")];
}

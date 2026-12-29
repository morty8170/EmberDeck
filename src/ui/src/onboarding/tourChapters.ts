// Tour chapters as data. Each step points at a real control (CSS selector, preferably data-tour or an
// accessible name) and says what it does. `waitFor: "click"` steps move on when the person taps the control
// itself (guided interaction); `enter` asks the app to get into the right state first (edit mode, settings).
// Chapters are chosen from the person's real setup, so nobody is walked through Home Assistant or AI
// features they do not use, and from the usage the PC reports (remote.json): with "Handy & Tablet" alone the window is
// that area, so the panel's menu bar, views and grid are not explained there.
import type { StudioPlace } from "../devices/studio/openAt";
import type { Profile, Usage, WidgetKind } from "../types";
import { capabilitiesFrom, type CapabilitySource } from "./presets";
import { localize, msg } from "../i18n";

/** `devices…`: a place in "Handy & Tablet" (studioPlaces), which is the main view with the usage "devices", else a dialog. */
export type TourAction = "start" | "edit" | "leave-edit" | "settings" | "settings-themes" | "settings-help" | "settings-ha" | "settings-report" | "settings-integrations"
  | "settings-automation" | "settings-layouts" | "settings-pages" | "settings-display" | "settings-remote" | "settings-capture" | "close-dialogs" | "views" | "mixer"
  | "mode-discord" | "mode-media" | "devices" | "devices-rights" | "devices-look" | "leave-devices";
/** Where in "Handy & Tablet" an action leads (devices/studio/openAt.ts). `leave-devices` closes its dialog; as the main view it
 * is left as it opens. */
export const studioPlaces: Partial<Record<TourAction, StudioPlace>> = {
  devices: { half: "design" }, "devices-rights": { half: "settings", group: "rights" }, "devices-look": { half: "settings", group: "look" }, "leave-devices": { half: "design" },
};
export interface TourStep {
  /** Control to highlight; missing or not found = centred card. */
  target?: string;
  /** Control to highlight when `target` is not there (a section only a paired device has, e.g.). */
  fallback?: string;
  /** Stays bright and usable too, and the card keeps off it where it can (the device a widget is dragged onto). */
  also?: string;
  /** The ring goes around the parts in the control, not around its free room as well (a bar with a few buttons). */
  hug?: true;
  title: string;
  text: string;
  /** The card's text while `fallback` stands in for a missing `target` (it says what is there, not what is missing). */
  fallbackText?: string;
  /** Advance when the highlighted control is tapped instead of with "Weiter". */
  waitFor?: "click";
  /** State the app should be in before this step is shown. */
  enter?: TourAction;
  /** With `enter: "start"`: the kind of card the step is about (one with a menu on a long press, where the kind has an editor).
   *  When the page shown has none, the first Start page with one comes into view; the what's-new tour goes back to the person's page at its end (App.tsx). */
  card?: WidgetKind;
  /** Only where phones or tablets are used (a what's-new step, forUsage in newsTour.ts). */
  devicesOnly?: true;
}
export interface TourChapter {
  id: string; name: string; summary: string; steps: TourStep[]; exit?: TourAction;
  /** Steps of older what's-new tours (onboarding/newsTour.ts): skipped when neither their target nor their fallback is
   *  there any more, instead of showing a card for a control that no longer exists. */
  skipMissing?: ReadonlySet<TourStep>;
}

const dock = '[data-tour="dock"]';
/** The drawing of the device on the stage of "Handy & Tablet". */
export const stageDevice = '[data-tour="device-preview"] .bezel-body';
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
      { enter: "edit", target: ".dashboard .grid-stack", title: msg("Bearbeiten-Modus"), text: msg("Jetzt lassen sich Widgets verschieben: festhalten und ziehen. Die Größe änderst du am runden Griff unten rechts. Im normalen Betrieb bleibt alles fest.") },
      { target: '[data-tour="add-widget"]', title: msg("Widget hinzufügen"), text: msg("Öffnet die Bibliothek. Passt ein Widget nicht mehr auf die Seite, kommt es auf eine neue Seite.") },
      { target: '.grid-stack [data-tour="widget-config"]', title: msg("Widget einstellen"), text: msg("Tippe ein Widget an, dann erscheinen seine Knöpfe. Hier stellst du Inhalt, Stil und Größe ein, der Papierkorb entfernt es.") },
      { target: '[aria-label="Fertig"]', title: msg("Speichern"), text: msg("„Fertig“ verlässt den Modus. Gespeichert wird automatisch. Rückgängig und Wiederholen stehen links in der Leiste.") },
    ],
  },
  {
    // "Handy & Tablet" (devices/studio). Every step opens its half itself, so "Zurück" from the settings finds it. Without a
    // paired device the window shows examples to try things out, and the texts say so (`fallbackText`). The device stays in
    // sight all the time: every step is about what it shows.
    id: "devices", name: msg("Handy & Tablet"), summary: msg("Koppeln, Widgets, Größe, Seiten und Rechte."), exit: "leave-devices",
    steps: [
      { enter: "devices", target: '[data-tour="device-bar"]:has(.st-add)', fallback: '[data-tour="device-bar"]', hug: true, also: stageDevice, title: msg("Handy oder Tablet koppeln"),
        text: msg("Deine Geräte stehen hier oben, ein Tipp wechselt zwischen ihnen. Mit dem Plus koppelst du ein weiteres."),
        fallbackText: msg("Hier koppelst du dein Handy oder Tablet. Bis dahin kannst du alles an einem Beispiel ausprobieren.") },
      { enter: "devices", target: '[data-tour="device-shelf"]', also: stageDevice, title: msg("Widgets aufs Gerät ziehen"),
        text: msg("Im Regal liegen alle Widgets. Zieh eines auf das Gerät oder tippe es an, die anderen Karten machen Platz.") },
      { enter: "devices", target: '[data-tour="device-tools"]', also: stageDevice, title: msg("Karte wählen, Größe ändern"),
        text: msg("Tippe auf dem Gerät eine Karte an. Hier unten machst du sie klein, mittel oder groß.") },
      { enter: "devices", target: '[data-tour="device-side"]', also: stageDevice, title: msg("Hoch und quer"),
        text: msg("Hier drehst du das Gerät. Du ordnest nur eine Ausrichtung, die andere ordnet sich von selbst.") },
      { enter: "devices", target: '[data-tour="device-pages"]', also: stageDevice, title: msg("Seiten"),
        text: msg("Ein Tipp zeigt eine Seite, das Plus darunter fügt eine hinzu. Zum Sortieren ziehst du sie nach oben oder unten.") },
      { enter: "devices-rights", target: '[data-tour="device-rights"]', fallback: '[data-tour="device-settings"]', also: stageDevice, title: msg("Einstellungen und Rechte"),
        text: msg("Aussehen, Standby, Rechte und Layout des Geräts stehen hier an einem Ort. Unter „Rechte“ legst du fest, was es darf."),
        fallbackText: msg("Ist ein Gerät gekoppelt, stehen hier Aussehen, Standby, Rechte und Layout an einem Ort. Unter „Rechte“ legst du dann fest, was es darf.") },
    ],
  },
  {
    id: "themes", name: msg("Aussehen"), summary: msg("Themes, Hell und Dunkel, Hintergrund."), exit: "close-dialogs",
    steps: [
      // With "Handy & Tablet" alone there is no menu bar: the way to the settings is the gear at the end of that window's top bar.
      { target: '[data-tour="dock"] [aria-label="Einstellungen"]', fallback: '[data-tour="device-studio"] .st-top-end > button:last-child', title: msg("Einstellungen öffnen"),
        text: msg("Tippe auf „Einstellungen“."), fallbackText: msg("Tippe oben rechts auf das Zahnrad."), waitFor: "click" },
      { enter: "settings-themes", target: '[data-tour="settings-tab-themes"]', title: msg("Themes"), text: msg("Jedes Theme ändert Farben, Hintergrundbild, Maskottchen, Partikel und Tipp-Feedback, jeweils hell oder dunkel.") },
      { enter: "settings-help", target: '[data-tour="settings-tab-help"]', title: msg("Hilfe & Info"), text: msg("Hier startest du diese Tour oder die Einrichtung erneut, siehst Neuigkeiten und prüfst Integrationen.") },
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
      { title: msg("Audio-Insel"), text: msg("Läuft Musik, sitzt auf Start-Seiten ohne Medien-Widget oben in der Mitte eine kleine Pille mit Cover und Live-Balken. Ein Tipp öffnet einen kompakten Player.") },
      { target: '[data-tour="dock"] [aria-label="Mixer"]', title: msg("Mixer"), text: msg("Lautstärke je Programm, Ausgabe- und Mikrofongerät.") },
    ],
  },
  {
    id: "smarthome", name: msg("Smart Home"), summary: msg("Home-Assistant-Schalter und Termine."),
    steps: [
      { target: '[data-widget-kind="homecontrols"]', title: msg("Home-Schalter"), text: msg("Lichter, Steckdosen und Szenen aus Home Assistant. Welche Geräte erscheinen, wählst du im Bearbeiten-Modus in den Einstellungen der Karte.") },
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
 * in Hilfe & Info. The panel (or a PC that does not say): menu bar and editing. "Handy & Tablet" alone: that area, which is
 * then the window. "Beides": the panel's tour, then that area. */
export function firstTourFor(usage: Usage | null | undefined): string[] {
  if (usage === "devices") return ["devices"];
  if (usage === "both") return ["basics", "edit", "devices"];
  return ["basics", "edit"];
}

/** Chapters that fit this setup; `pendingOnly` leaves out finished ones (for "continue the tour"). `usage`: the PC's
 * (null or missing: unknown, the panel as before). With "devices" the window is "Handy & Tablet", without the panel's menu
 * bar, views, mixer or grid: only its own chapter and the one about the look. */
export function chaptersFor(profile: Profile, snapshot: CapabilitySource, options: { pendingOnly?: boolean; usage?: Usage | null } = {}): TourChapter[] {
  const o = profile.settings.onboarding;
  const chosen = new Set(o?.interests ?? []);
  const caps = capabilitiesFrom(snapshot, profile.settings);
  const kinds = new Set(profile.layouts.standard.flatMap((p) => p.widgets.map((w) => w.kind)));
  const dockItems = new Set(profile.settings.dockItems);
  const panel = options.usage !== "devices";
  const fits: Record<string, boolean> = {
    basics: panel, edit: panel, themes: true,
    devices: options.usage === "devices" || options.usage === "both",
    views: panel && (chosen.has("gaming") || chosen.has("media") || chosen.has("communication") || profile.settings.autoMode),
    media: panel && (chosen.has("media") || kinds.has("media")),
    smarthome: panel && (caps.has("ha") || chosen.has("smarthome") || kinds.has("homecontrols")),
    ai: panel && (chosen.has("ai") || caps.has("codex") || caps.has("claude")) && dockItems.has("agents"),
  };
  const done = new Set(o?.tour?.done ?? []);
  return chapters.filter((c) => fits[c.id] && !(options.pendingOnly && done.has(c.id)));
}

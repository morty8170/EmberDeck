// Tour chapters as data. Each step points at a real control (CSS selector, preferably data-tour or an
// accessible name) and says what it does. `waitFor: "click"` steps move on when the person taps the control
// itself (guided interaction); `enter` asks the app to get into the right state first (edit mode, settings).
// Chapters are chosen from the person's real setup, so nobody is walked through Home Assistant or AI
// features they do not use.
import type { Profile } from "../types";
import { capabilitiesFrom, type CapabilitySource } from "./presets";
import { localize, msg } from "../i18n";

export type TourAction = "start" | "edit" | "leave-edit" | "settings" | "settings-themes" | "settings-help" | "settings-integrations"
  | "settings-automation" | "settings-layouts" | "settings-display" | "settings-remote" | "close-dialogs" | "views" | "mixer"
  | "mode-discord" | "mode-media";
export interface TourStep {
  /** Control to highlight; missing or not found = centred card. */
  target?: string;
  title: string;
  text: string;
  /** Advance when the highlighted control is tapped instead of with "Weiter". */
  waitFor?: "click";
  /** State the app should be in before this step is shown. */
  enter?: TourAction;
}
export interface TourChapter { id: string; name: string; summary: string; steps: TourStep[]; exit?: TourAction }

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
for (const chapter of chapters) { localize(chapter, ["name", "summary"]); for (const step of chapter.steps) localize(step, ["title", "text"]); }
export const chapterById = (id: string) => chapters.find((c) => c.id === id);
/** The short first tour offered after the setup; the other chapters are offered one by one in Hilfe & Info. */
export const firstTour = ["basics", "edit"];

/** Chapters that fit this setup; `pendingOnly` leaves out finished ones (for "continue the tour"). */
export function chaptersFor(profile: Profile, snapshot: CapabilitySource, options: { pendingOnly?: boolean } = {}): TourChapter[] {
  const o = profile.settings.onboarding;
  const chosen = new Set(o?.interests ?? []);
  const caps = capabilitiesFrom(snapshot, profile.settings);
  const kinds = new Set(profile.layouts.standard.flatMap((p) => p.widgets.map((w) => w.kind)));
  const dockItems = new Set(profile.settings.dockItems);
  const fits: Record<string, boolean> = {
    basics: true, edit: true, themes: true,
    views: chosen.has("gaming") || chosen.has("media") || chosen.has("communication") || profile.settings.autoMode,
    media: chosen.has("media") || kinds.has("media"),
    smarthome: caps.has("ha") || chosen.has("smarthome") || kinds.has("homecontrols"),
    ai: (chosen.has("ai") || caps.has("codex") || caps.has("claude")) && dockItems.has("agents"),
  };
  const done = new Set(o?.tour?.done ?? []);
  return chapters.filter((c) => fits[c.id] && !(options.pendingOnly && done.has(c.id)));
}

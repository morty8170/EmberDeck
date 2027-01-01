import {
  gamingStats,
  modes,
  modeLabels,
  defaultDock,
  dockLabels,
  type Mode,
  type Page,
  type Profile,
  type Shortcut,
  type Theme,
  type Widget,
  type WidgetKind,
} from "./types";
import {backgroundCatalog} from "./Backgrounds";
import {cardStyles, presetTheme, validColor, validColors, validDecor, validFont, validMedia, validTheme} from "./themes";
import {legacyPresets} from "./themePacks";
import {tidyBeforeSeason} from "./season";
import {styleIds, updateModes} from "./types";
import {validCombo} from "./hotkeys";
import {actionKinds, bindingLimit, nameLike, tileLimit, unknownName} from "./newer";
import {isPowerAction} from "./power";
import {sampleCustom, validAction, validCustom, validTemplate, type WidgetTemplate} from "./custom";
import {validOnboarding} from "./onboarding/validate";
import {validPlacement} from "./portrait";
import {validMixerList} from "./mixer";
import {buttonsOf} from "./actions/actionsOf";
import {keepAudioProfiles, usualApps, validAudioProfiles} from "./audioProfiles";
import {validModeTriggers} from "./modeTriggers";
import {isLanguage, localize, msg, t} from "./i18n";
import {validFeatureConfig} from "./featureConfig";
import { glassStrengths } from "./design/interfaceDesign";
import { repairClockConfig } from "./clock/clockConfig";
import { repairStandbyDesign, validStandbyDesign } from "./standby/standbyDesign";
import {appRepository} from "./appRepository";
import {invalidDeviceLayoutFields, maxDeviceLayouts, storedPages, validDeviceLayoutHead} from "./deviceLayouts";
import {widenOldStrips} from "./oldStrips";
import { alignDeviceEntries } from "./sharedEntries";
import { everyPageFine } from "./finePages";
import {validGameSettings} from "./gameLibrary";
import {compareVersions, withToursOffered} from "./onboarding/newsTour";
import {newId} from "./ids";
import { maxOnCard, maxShortcuts } from "./shortcutCards";
import {visualizerStyles} from "./bars";
import {coarseUnit, unitOf, toFinePage, type GridUnit} from "./gridUnit";

export const widgetCatalog: Record<
  WidgetKind,
  {
    name: string;
    description: string;
    minW: number;
    minH: number;
    w: number;
    h: number;
    /** Optional service or integration the widget needs (shown in the widget library). */
    needs?: string;
  }
> = {
  game: { name: msg("Spiele"), description: msg("Deine installierten Spiele zum Starten, beim Spielen das laufende Spiel."), minW: 3, minH: 2, w: 6, h: 6, needs: msg("SteamGridDB für fehlende Cover") },
  clock: {
    name: msg("Uhr & Datum"),
    description: msg("Die Zeit. Ganz ohne Ablenkung."),
    minW: 2,
    minH: 2,
    w: 4,
    h: 3,
  },
  weather: {
    name: msg("Wetter"),
    description: msg("Aktuell, stündlich und die nächsten Tage."),
    minW: 2,
    minH: 2,
    w: 4,
    h: 3,
    needs: msg("Wetterstandort (Open-Meteo)"),
  },
  sensors: {
    name: msg("Hardware"),
    description: msg("Echte Sensorwerte, frei zusammengestellt."),
    minW: 3,
    minH: 2,
    w: 4,
    h: 3,
  },
  media: {
    name: msg("Medien"),
    description: msg("Windows-Mediensitzungen direkt steuern."),
    minW: 3,
    minH: 2,
    w: 4,
    h: 3,
  },
  mixer: {
    name: msg("Audiomixer"),
    description: msg("Programme, Ausgabe und Mikrofone."),
    minW: 3,
    minH: 2,
    w: 4,
    h: 3,
  },
  controls: {
    name: msg("PC-Steuerung"),
    description: msg("Lautstärke, OLED-Schutz, Mikrofon und Nicht stören als Kacheln."),
    minW: 3,
    minH: 2,
    w: 4,
    h: 2,
  },
  agents: {
    name: msg("KI-Center"),
    description: msg("Lokale Aufgaben, Limits und Freigaben."),
    // The compact status row keeps the session action visible below the standard three rows.
    minW: 4,
    minH: 2,
    w: 4,
    h: 3,
    needs: msg("Codex oder Claude Code"),
  },
  shortcuts: {
    name: msg("Shortcuts"),
    description: msg("Deine Programme, Spiele und Aktionen."),
    minW: 3,
    minH: 1,
    w: 4,
    h: 3,
  },
  oled: {
    name: msg("OLED-Schutz"),
    description: msg("Einen anderen Monitor schwarz schalten."),
    minW: 2,
    minH: 2,
    w: 4,
    h: 3,
  },
  discord: {
    name: msg("Discord"),
    description: msg("Öffnen, Audio und native Pop-outs."),
    minW: 3,
    minH: 2,
    w: 4,
    h: 3,
    needs: msg("eigene Discord-App"),
  },
  notifications: {
    name: msg("Meldungen"),
    description: msg("Haushalt, Hardware und abgeschlossene Aufgaben."),
    minW: 3,
    minH: 2,
    w: 4,
    h: 3,
  },
  limits: {
    name: msg("Nutzungslimits"),
    description: msg("5-Stunden- und Wochenlimit von Claude und Codex mit Resetzeit."),
    minW: 3,
    minH: 2,
    w: 4,
    h: 3,
    needs: msg("Codex oder Claude Code"),
  },
  audiodevices: { name: msg("Audiogerät"), description: msg("Mit einem Tipp zwischen Headset und Lautsprechern wechseln."), minW: 3, minH: 2, w: 4, h: 3 },
  homecontrols: { name: msg("Home-Schalter"), description: msg("Lichter, Steckdosen und Szenen aus Home Assistant schalten."), minW: 3, minH: 2, w: 4, h: 3, needs: msg("Home Assistant") },
  network: { name: msg("Netzwerk"), description: msg("Ping, Download, Upload und Paketverlust live."), minW: 2, minH: 2, w: 4, h: 2 },
  timer: { name: msg("Timer"), description: msg("Kurzzeitwecker (Countdown) mit Voreinstellungen, optional mit Nicht stören."), minW: 2, minH: 2, w: 4, h: 3 },
  calendar: { name: msg("Kalender"), description: msg("Nächste Termine aus Home Assistant."), minW: 3, minH: 2, w: 4, h: 3, needs: msg("Home Assistant") },
  windows: { name: msg("Fenster"), description: msg("Offene Programme nach vorne holen oder verschieben."), minW: 3, minH: 2, w: 4, h: 3 },
  volume: { name: msg("Lautstärke"), description: msg("Die ganze Karte ist der Regler: ziehen stellt die Lautstärke ein, antippen schaltet stumm."), minW: 2, minH: 2, w: 2, h: 2 },
  micmute: { name: msg("Mikro stumm"), description: msg("Windows-Mikrofon mit einem Tipp stumm schalten."), minW: 2, minH: 2, w: 2, h: 2 },
  dnd: { name: msg("Nicht stören"), description: msg("Pop-up-Meldungen mit einem Tipp pausieren."), minW: 2, minH: 2, w: 2, h: 2 },
  custom: { name: msg("Eigenes Widget"), description: msg("Selbst zusammenstellen: Werte, Ringe, Verläufe, Knöpfe und Schalter mit eigenen Daten."), minW: 2, minH: 2, w: 4, h: 2 },
  power: { name: msg("PC-Aktionen"), description: msg("Sperren, Energiesparen, Neustart, Herunterfahren: als Gruppe oder einzelne Kachel."), minW: 2, minH: 2, w: 4, h: 2 },
  notes: { name: msg("Notizen"), description: msg("Mehrere Notizen direkt auf dem Dashboard schreiben, speichert von selbst."), minW: 2, minH: 2, w: 4, h: 3 },
  checklist: { name: msg("Checkliste"), description: msg("Aufgaben abhaken, ordnen und mehrere Listen führen."), minW: 2, minH: 2, w: 4, h: 3 },
  photos: { name: msg("Bilderrahmen"), description: msg("Eigene Bilder oder ein Ordner als Diashow."), minW: 2, minH: 2, w: 4, h: 3 },
  storage: { name: msg("Laufwerke"), description: msg("Belegung, Tempo, Temperatur und Zustand von SSDs und Festplatten."), minW: 2, minH: 2, w: 4, h: 3 },
  batteries: { name: msg("Akkus"), description: msg("Akkustand von Maus, Tastatur, Headset und Controller."), minW: 2, minH: 1, w: 4, h: 2 },
  powerplan: { name: msg("Energieplan"), description: msg("Windows-Energiesparplan sehen und mit einem Tipp wechseln."), minW: 2, minH: 2, w: 4, h: 2 },
  news: { name: msg("Nachrichten"), description: msg("Eigene RSS- und Atom-Feeds als Liste, Karten oder Ticker."), minW: 3, minH: 1, w: 4, h: 3, needs: msg("Feeds aus dem Internet") },
  markets: { name: msg("Kurse"), description: msg("Kryptowährungen und Aktien beobachten, mit Verlauf."), minW: 2, minH: 2, w: 4, h: 3, needs: msg("Kursdienste im Internet") },
  github: { name: msg("GitHub"), description: msg("Sterne, Downloads, Issues, Pull Requests und Builds deiner Repositories."), minW: 2, minH: 2, w: 4, h: 3, needs: msg("GitHub im Internet") },
  friends: { name: msg("Steam-Freunde"), description: msg("Wer online ist und was gerade gespielt wird."), minW: 3, minH: 2, w: 4, h: 3, needs: msg("kostenloser Steam-Schlüssel") },
  hdr: { name: msg("HDR"), description: msg("HDR deiner Bildschirme an- und ausschalten."), minW: 2, minH: 2, w: 4, h: 2 },
  capture: { name: msg("Aufnahme"), description: msg("Screenshots und die letzten Sekunden als Clip speichern."), minW: 2, minH: 2, w: 4, h: 3 },
  phone: { name: msg("Vom Handy"), description: msg("Mitteilungen und Fotos von deinem Handy."), minW: 2, minH: 2, w: 5, h: 2 },
};
for (const entry of Object.values(widgetCatalog)) localize(entry, ["name", "description", "needs"]);
export const uid = () => newId();
/**
 * Smallest size of a widget kind in the unit of its page. A fine page allows the heights in `fineMinH` (measured: the
 * card still shows its values on a 1920 × 480 bar), every other size is the coarse one doubled, the same size on screen.
 */
export function minSize(kind: WidgetKind, unit: GridUnit = coarseUnit): { w: number; h: number } {
  const spec = widgetCatalog[kind];
  if (!unit.fine) return { w: spec.minW, h: spec.minH };
  return { w: spec.minW * 2, h: fineMinH[kind] ?? spec.minH * 2 };
}
/** Only cards with a compact presentation can use a half row below the coarse minimum. */
export const fineMinH: Partial<Record<WidgetKind, number>> = {
  clock: 3, sensors: 3, network: 3, volume: 3, micmute: 3, dnd: 3, oled: 3, agents: 3,
  storage: 3, powerplan: 3, photos: 3, weather: 3, hdr: 3, capture: 3,
};
export function newWidget(kind: WidgetKind, x = 0, y = 0, unit: GridUnit = coarseUnit): Widget {
  const spec = widgetCatalog[kind];
  // A new GitHub widget starts with EmberDeck's own repository (public, works without an account; known from the host,
  // appRepository.ts); any other is a tap away.
  const repository = appRepository();
  return { id: uid(), kind, x, y, w: spec.w * unit.factor, h: spec.h * unit.factor, config: kind === "custom" ? { custom: sampleCustom() } : kind === "github" && repository ? { githubRepos: [repository] } : {} };
}
type Slot = [WidgetKind, number, number, number, number, Widget["config"]?];
const presets: Record<Mode, Slot[]> = {
  standard: [
    ["clock", 0, 0, 4, 3], ["media", 4, 0, 4, 3], ["shortcuts", 8, 0, 4, 3],
    ["sensors", 0, 3, 6, 3, { display: "graph" }], ["controls", 6, 3, 6, 3],
  ],
  gaming: [
    ["game", 0, 0, 6, 6], ["sensors", 6, 0, 6, 3, { display: "graph" }], ["controls", 6, 3, 6, 3],
  ],
  development: [
    ["agents", 0, 0, 6, 6], ["agents", 6, 0, 6, 6, { agent: "claude" }],
  ],
  media: [["media", 0, 0, 8, 6], ["mixer", 8, 0, 4, 6]],
  discord: [["discord", 0, 0, 6, 6], ["controls", 6, 0, 6, 3], ["notifications", 6, 3, 6, 3]],
  standby: [["clock", 0, 0, 8, 6], ["weather", 8, 0, 4, 3], ["oled", 8, 3, 4, 3]],
};
function presetWidgets(slots: Slot[]) {
  return slots.map(([kind, x, y, w, h, config]) => ({
    ...newWidget(kind, x, y), w, h, config: { ...config },
  }));
}
export function defaultProfile(): Profile {
  const layouts = Object.fromEntries(modes.map(mode => [
    mode, [{ id: uid(), name: msg("Dashboard"), widgets: presetWidgets(presets[mode]) }],
  ])) as Profile["layouts"];
  return {
    version: 1,
    layouts,
    shortcuts: [
      { id: uid(), label: "Audio", type: "system", target: "audio" },
      { id: uid(), label: t("Anzeige"), type: "system", target: "display" },
      { id: uid(), label: "Discord", type: "system", target: "discord" },
    ],
    settings: {
      background: "dusk",
      backgroundBrightness: .9,
      backgroundTint: .72,
      backgroundDim: .25,
      accent: "#ffb47a",
      fontScale: 1,
      uiScale: 1,
      radius: 22,
      gap: 12,
      transparency: 0.78,
      reducedTransparency: false,
      // On by default after 0.26.0 (Discord request "Reduce motion on by default"): a new profile starts calm; the setup
      // ("Animationen") and Settings → Appearance switch the motion on. Existing profiles: migration 3 below.
      reducedMotion: true,
      displayId: "",
      fullscreen: false,
      weather: {
        enabled: false,
        name: msg("Mein Standort"),
        latitude: 0,
        longitude: 0,
        unit: "celsius",
      },
      dockItems: [...defaultDock],
      // Off until chosen: switching views on its own surprised people (first-run setup explains and offers it).
      autoMode: false,
      autoModeReviewed: true,
      gameProcesses: [],
      modeDelay: 5,
      standbyAfter: 600,
      dnd: false,
      sound: false,
      popupSeconds: 7,
      notificationSources: [
        "Home Assistant",
        "Hardware",
        "Codex",
        "Claude Code",
      ],
      columns: 12,
    },
  };
}
const oldKinds: Record<Mode, WidgetKind[]> = {
  standard: ["clock", "media", "sensors", "controls", "shortcuts"],
  gaming: ["sensors", "sensors", "oled", "media", "mixer", "shortcuts"],
  development: ["agents", "agents", "sensors", "clock", "shortcuts", "notifications"],
  media: ["media", "mixer", "weather", "clock", "shortcuts", "oled"],
  discord: ["discord", "mixer", "notifications", "media", "clock", "shortcuts"],
  standby: ["clock", "weather", "oled", "notifications", "agents", "shortcuts"],
};
const oldStart = [[0,0,4,2], [4,0,8,2], [0,2,6,3], [6,2,6,3], [0,5,12,1]];

export function loadSavedProfile(value: unknown, running = thisVersion): Profile {
  return migrateSaved(validateProfile(withMinimumSizes(value)), running);
}
/** Loads a saved profile, a backup, another profile or an import tolerantly: invalid elements are left out or reset
 * and listed in `repairs` (see checkProfile), then the same migrations as loadSavedProfile run. */
export function loadRepairedProfile(value: unknown, running = thisVersion): { profile: Profile; repairs: Repairs } {
  const { profile, repairs } = repairProfile(withMinimumSizes(value));
  return { profile: migrateSaved(profile, running), repairs };
}
/**
 * Widgets saved below a smallest size that was raised later (AI Development) grow to it before the check:
 * in place where there is room (towards the left or up at the edge), else into free room of their page, else onto a new
 * page. Nothing was wrong with such a file, so this is no repair and asks for nothing; it changes nothing else and
 * returns the value itself when every widget is large enough. Broken geometry is left to the check.
 */
export function withMinimumSizes(value: unknown): unknown {
  const small = (w: Widget) => !!w && typeof w === "object" && Object.hasOwn(widgetCatalog, w.kind) && [w.x, w.y, w.w, w.h].every(Number.isInteger)
    && w.x >= 0 && w.y >= 0 && w.w >= 1 && w.h >= 1 && w.x + w.w <= 12 && w.y + w.h <= 6
    && (w.w < widgetCatalog[w.kind].minW || w.h < widgetCatalog[w.kind].minH);
  // Every list of pages: the panel's views and the own pages of device layouts (a new minimum size reaches both).
  const lists = (p: Profile): Page[][] => [
    ...modes.map((mode) => Array.isArray(p?.layouts?.[mode]) ? p.layouts[mode] : []),
    ...(Array.isArray(p?.deviceLayouts) ? p.deviceLayouts.filter((l) => l && typeof l === "object" && Array.isArray(l.pages)).map((l) => l.pages!) : []),
  ];
  // Only coarse pages: the minimum sizes raised so far are coarse sizes, and fine pages (0.30.0) were made with them.
  const coarse = (page: Page) => !page?.fine && Array.isArray(page?.widgets);
  const affected = (p: Profile) => lists(p).some((pages) => pages.some((page) => coarse(page) && page.widgets.some(small)));
  if (!value || typeof value !== "object" || !affected(value as Profile)) return value;
  const p = structuredClone(value) as Profile;
  const step = p.settings?.columns === 6 ? 2 : 1;
  for (const pages of lists(p)) {
    for (const page of [...pages]) {
      if (!coarse(page)) continue;
      for (const w of page.widgets.filter(small)) {
        const spec = widgetCatalog[w.kind];
        const size = { w: Math.max(w.w, spec.minW), h: Math.max(w.h, spec.minH) };
        const others = page.widgets.filter((o) => o !== w && o && typeof o === "object");
        const free = (x: number, y: number) => x >= 0 && y >= 0 && x + size.w <= 12 && y + size.h <= 6 && x % step === 0
          && !others.some((o) => overlaps({ x, y, ...size }, o));
        const right = w.x + w.w - size.w, bottom = w.y + w.h - size.h;
        const near = [[w.x, w.y], [right, w.y], [w.x, bottom], [right, bottom], [Math.min(w.x, 12 - size.w), Math.min(w.y, 6 - size.h)]].find(([x, y]) => free(x, y));
        const place = near ? { x: near[0], y: near[1], ...size } : freePosition(others, size.w, size.h, spec.minW, spec.minH, step);
        if (place) { Object.assign(w, place); continue; }
        // No room on its page: the widget moves onto a new page (the view keeps at most 12; then the check decides).
        if (pages.length >= 12) continue;
        page.widgets.splice(page.widgets.indexOf(w), 1);
        delete w.portrait;
        pages.push({ id: uid(), name: t("Seite {v}", { v: pages.length + 1 }), widgets: [{ ...w, x: 0, y: 0, ...size }] });
      }
    }
  }
  return p;
}
/** Migration state written to settings.schema. A new migration gets the next number in `migrations`; each runs once,
 * in order, for every profile below its number (missing = 0) – at start, on a switch, a restore and an import alike,
 * since all of them load through loadSavedProfile or loadRepairedProfile. A profile from a newer version (a higher
 * number) is not migrated backwards. A profile made from the defaults (firstRunProfile) starts at the current number,
 * so its first reload does not run these against choices already made in the setup. */
export const profileSchema = 14;
const migrations: [schema: number, run: (profile: Profile) => void][] = [
  [1, migrateBefore026],
  // Weather switched on without a place showed the weather at 0° N, 0° E as "Mein Standort": off until one is chosen.
  [2, (profile) => { const w = profile.settings.weather; if (w.enabled && !placeChosen(w)) w.enabled = false; }],
  // Reduced motion became the default after 0.26.0: switched on once for every existing profile; switched off
  // afterwards, it stays off (the schema number is the marker).
  [3, (profile) => { profile.settings.reducedMotion = true; }],
  // 0.26.0 made the automatic refresh of the Claude limits opt-in without saying so: a profile saved by 0.26.0 or
  // earlier that never chose gets a one-time card about it (shown only once Claude Code is signed in).
  [4, (profile) => { if (claudeLimitsNoticeDue(profile)) profile.settings.onboarding = { ...profile.settings.onboarding, claudeLimitsNotice: true }; }],
  // Phone and tablet as a display came with an update: an existing profile gets the one-time card about it
  // (onboarding/remoteOffer.ts). Not a setup in progress: its usage step asks anyway, as on a new installation.
  [5, (profile) => {
    const o = profile.settings.onboarding;
    if (o?.step !== undefined && !o.setup) return;
    profile.settings.onboarding = { ...o, remoteOffer: o?.remoteOffer ?? {} };
  }],
  // The night dimming of phones and tablets ("Nacht abdunkeln", 15 % in the app) was on by default; now it is off until
  // the user switches it on: switched off once on every device layout, switched on again afterwards it stays on.
  [6, (profile) => { for (const layout of profile.deviceLayouts ?? []) if (layout.standby) layout.standby.dimNight = false; }],
  // 0.32: updates can no longer be switched off. "Aus" becomes "Manuell" (EmberDeck reminds at every start), and the
  // dismissed version of the old notice goes (the reminder no longer skips versions).
  [7, (profile) => { if (profile.settings.updateMode === "off") profile.settings.updateMode = "manual"; delete profile.settings.updateSkip; }],
  // The anonymous usage numbers need a decision: it lives on the PC (host UsageStats, file usage-consent). The
  // 0.32 field goes from every profile, so a profile imported or restored later carries nothing about it.
  [8, (profile) => { delete profile.settings.usageStats; }],
  // 0.34: the what's-new tours that were offered get their own marker next to `seenVersion` (onboarding/newsTour.ts). Every
  // tour up to the seen version counts as offered, except after a quiet release (0.33.1): what came before is unknown, so
  // older tours only show in Hilfe & Info. Not a setup in progress: a new installation has nothing skipped.
  [9, (profile) => {
    const o = profile.settings.onboarding;
    if (!o || o.toursOffered || !o.seenVersion || (o.step !== undefined && !o.setup)) return;
    profile.settings.onboarding = withToursOffered(o, []);
  }],
  // 0.35: own device pages the old editor left as a strip of tiny cards in landscape arrange that side from the upright one
  // from now on; the studio says so and can put them back (oldStrips.ts). Every other page stays exactly as it is.
  [10, (profile) => widenOldStrips(profile)],
  // 0.35: a list or note is the same one on the PC and on the devices. A copy on a device's own pages could not follow until
  // now: it catches up once (sharedEntries.ts), from then on every change is made in both.
  [11, (profile) => alignDeviceEntries(profile)],
  // 0.35: every page lies in the extra fine raster (24 × 12), on the PC and on the devices. Nothing moves; a coarser raster
  // chosen afterwards stays (finePages.ts).
  [12, (profile) => everyPageFine(profile)],
  // 0.36: "Nur Wichtiges" shows the game and what is heard; a pin means "always there". Under the rule before, a pin on a
  // well-known program changed nothing on such a card and only came about by switching it off and on again, so it goes once.
  // Pins on other programs stay, and all pins of a card on "Alle Apps".
  [13, (profile) => {
    for (const page of storedPages(profile)) for (const { kind, config } of page.widgets) {
      if (kind !== "mixer" || config.mixerMode === "all" || !Array.isArray(config.mixerPinned)) continue;
      const kept = config.mixerPinned.filter((name) => typeof name !== "string" || !usualApps.test(name.trim()));
      if (kept.length) config.mixerPinned = kept; else delete config.mixerPinned;
    }
  }],
  // 0.36: a button or long press of the person's own starts at once. Until then these six PC actions asked every time, by their
  // kind and whoever built the button. The ones that are there go on asking: "Jedes Mal fragen" is on for them, and "Nicht mehr
  // fragen" ends it with one tap. New ones do not ask.
  [14, (profile) => powerAsks(profile)],
];
const askedBefore36: ReadonlySet<string> = new Set(["lock", "sleep", "hibernate", "logoff", "restart", "shutdown"]);
const powerAsks = (profile: Profile) => { for (const { action } of buttonsOf(profile)) if (action.kind === "power" && askedBefore36.has(action.action)) action.confirm = true; };
/** An older version was back for a while: it saved last, but left the number of the steps as it was. A button built there, or taken
 * from somebody's file, asked every time like those of step 14 and goes on doing so. Never while this build itself still carries
 * a number before 0.36: it would undo "Nicht mehr fragen" at every start. */
const olderWasBack = ({ savedBy }: Profile["settings"], running: string) =>
  !!savedBy && compareVersions(savedBy, "0.36.0") < 0 && compareVersions(running, "0.36.0") >= 0;
/** The version of this build (package.json). */
const thisVersion = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";
/** The one-time card about the Claude limits (migration 4): a profile last saved by 0.26.0 or earlier (or before the
 * version stamp existed), not a setup in progress, with "Limits von selbst aktualisieren" never chosen. A
 * profile made by a later version has a later stamp and never gets it. */
export function claudeLimitsNoticeDue(profile: Profile): boolean {
  const s = profile.settings;
  const fromBefore = !s.savedBy || compareVersions(s.savedBy, "0.26.0") <= 0;
  const setupRunning = s.onboarding?.step !== undefined && !s.onboarding.setup;
  return fromBefore && !setupRunning && s.claudeLimitsAuto === undefined;
}
/** A weather place has been chosen (search or coordinates); 0/0 is the default of a profile that has none. */
export const placeChosen = (w: { latitude: number; longitude: number }) => w.latitude !== 0 || w.longitude !== 0;
function migrateSaved(profile: Profile, running: string): Profile {
  const from = profile.settings.schema ?? 0;
  for (const [schema, run] of migrations) if (from < schema) run(profile);
  if (from >= 14 && olderWasBack(profile.settings, running)) powerAsks(profile);
  if (from < profileSchema) profile.settings.schema = profileSchema;
  return profile;
}
/** The version that saved the profile when it is newer than the running one (after going back to an older version):
 * settings it does not know may be reset. Null otherwise. */
export function savedByNewer(profile: Profile, running: string | undefined): string | null {
  const saved = profile.settings.savedBy;
  return saved && running && compareVersions(saved, running) > 0 ? saved : null;
}
/** The checks that existed before settings.schema; they only touch untouched stock layouts and old settings. */
function migrateBefore026(profile: Profile) {
  // Profiles from before 0.17 were made with the German-only interface.
  profile.settings.language ??= "de";
  // Before 0.17 there was only "look for updates" on/off; off stays off, everything else gets the new default.
  if (profile.settings.updateCheck === false) profile.settings.updateMode ??= "manual";
  delete profile.settings.updateCheck;
  for (const mode of modes) {
    const [page] = profile.layouts[mode];
    const kinds = oldKinds[mode];
    if (profile.layouts[mode].length !== 1 || page.name !== "Dashboard" || page.widgets.length !== kinds.length) continue;
    const stock = page.widgets.every((widget, index) => {
      const area = mode === "standard" ? oldStart[index] : [(index % 3) * 4, Math.floor(index / 3) * 3, 4, 3];
      const config = mode === "standard" && index === 2 ? { display: "graph" }
        : mode === "development" && index === 1 ? { agent: "claude" } : {};
      return widget.kind === kinds[index] && [widget.x, widget.y, widget.w, widget.h].every((n, k) => n === area[k])
        && JSON.stringify(widget.config) === JSON.stringify(config);
    });
    if (stock) {
      const previous = [...page.widgets];
      page.widgets = presetWidgets(presets[mode]).map(widget => {
        const index = previous.findIndex(old => old.kind === widget.kind);
        if (index >= 0) widget.id = previous.splice(index, 1)[0].id;
        return widget;
      });
    }
  }
  const previous: Partial<Record<Mode, Slot[]>> = {
    gaming: [["sensors",0,0,8,3,{display:"graph"}],["shortcuts",8,0,4,3],["controls",0,3,6,3],["media",6,3,6,3]],
    development: [["agents",0,0,6,4],["agents",6,0,6,4,{agent:"claude"}],["notifications",0,4,12,2]],
  };
  for (const mode of ["gaming", "development"] as const) {
    const page = profile.layouts[mode][0], slots = previous[mode]!;
    if (profile.layouts[mode].length === 1 && page.name === "Dashboard" && page.widgets.length === slots.length &&
      page.widgets.every((w, i) => {
        const [kind, x, y, width, height, config] = slots[i];
        return w.kind === kind && w.x === x && w.y === y && w.w === width && w.h === height && JSON.stringify(w.config) === JSON.stringify(config ?? {});
      })) page.widgets = presetWidgets(presets[mode]);
  }
}

/**
 * Automatic text scale for the window size. The type scale was tuned for 1024×600; touch panels with more
 * pixels at the same physical size (1280×720, 1540×720 at 7–10") get proportionally larger text so it keeps
 * its physical size. Smaller windows stay at 1 (their layouts are already tight); capped for desktop windows.
 */
export function autoTextScale(width: number, height: number): number {
  if (!(width > 0 && height > 0)) return 1;
  return Math.round(Math.min(1.3, Math.max(1, Math.min(width / 1024, height / 600))) * 100) / 100;
}

function finite(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}
/** An IPv4 address or a plain IPv6 address for the internet ping; no host names, so pinging never needs a name lookup. */
export function validPingTarget(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 45) return false;
  const v4 = value.split(".");
  if (v4.length === 4) return v4.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255) && value !== "0.0.0.0" && value !== "255.255.255.255";
  return value.includes(":") && /^[\da-f:]+$/i.test(value) && value.split(":").length <= 8 && !/:::/.test(value) && (value.match(/::/g) ?? []).length <= 1 && value !== "::";
}
const autoModeIds = ["gaming", "development", "discord", "media", "standby"];
function validModeRules(rules: unknown): boolean {
  if (!rules || typeof rules !== "object") return false;
  const r = rules as Record<string, unknown>;
  const modeList = (value: unknown) => Array.isArray(value) && value.length <= 5 && value.every((m) => typeof m === "string" && autoModeIds.includes(m));
  return (r.order === undefined || modeList(r.order))
    && (r.disabled === undefined || modeList(r.disabled))
    && ["developmentAgents", "developmentEditors", "discordVoice", "discordForeground", "standbyOled"].every((k) => r[k] === undefined || typeof r[k] === "boolean")
    && (r.developmentApps === undefined || (Array.isArray(r.developmentApps) && r.developmentApps.length <= 50 && r.developmentApps.every((a) => typeof a === "string" && a.length <= 100)))
    && (r.gamingExcluded === undefined || (Array.isArray(r.gamingExcluded) && r.gamingExcluded.length <= 500 && r.gamingExcluded.every((a) => typeof a === "string" && a.length <= 200)))
    && (r.fallback === undefined || (typeof r.fallback === "string" && (modes as readonly string[]).includes(r.fallback)))
    && (r.triggers === undefined || validModeTriggers(r.triggers, autoModeIds));
}
type Settings = Profile["settings"];
/** One check per setting: its key, the test and, for lists, a repair that keeps the valid entries (otherwise the
 * setting falls back to its default or is removed). The order matters: modeThemes refers to themes. */
type SettingRule = [key: string, ok: (s: Settings) => boolean, repair?: (s: Settings) => void];
const strings = (value: unknown) => Array.isArray(value) && value.every((x) => typeof x === "string");
const validFavorite = (f: { id: string; name: string; guildId: string; guildName: string }) => !!f && [f.id, f.guildId].every((v) => typeof v === "string" && /^\d{1,20}$/.test(v)) &&
  typeof f.name === "string" && f.name.length <= 100 && typeof f.guildName === "string" && f.guildName.length <= 100;
const validFavorites = (list: unknown) => list === undefined || (Array.isArray(list) && list.length <= 12 && list.every(validFavorite));
const keepValid = <T,>(list: unknown, valid: (x: T) => boolean, max: number) => (Array.isArray(list) ? (list as T[]).filter((x) => { try { return valid(x); } catch { return false; } }) : []).slice(0, max);
const validModeTheme = (s: Settings, m: string, id: unknown) => (modes as readonly string[]).includes(m) && typeof id === "string"
  && (id.startsWith("preset:") ? !!presetTheme(id) : (s.themes ?? []).some((t) => t.id === id));
const settingRules: SettingRule[] = [
  ["dockItems", (s) => Array.isArray(s.dockItems) && s.dockItems.length >= 2 && s.dockItems.length <= 7 && new Set(s.dockItems).size === s.dockItems.length
    && s.dockItems.includes("settings") && !s.dockItems.some((item) => !Object.hasOwn(dockLabels, item)),
    (s) => {
      // Unknown dock entries (e.g. from a newer version) are left out; "settings" always stays.
      const known = [...new Set(Array.isArray(s.dockItems) ? s.dockItems.filter((item) => typeof item === "string" && Object.hasOwn(dockLabels, item)) : [])];
      if (!known.includes("settings")) known.push("settings");
      s.dockItems = known.length >= 2 && known.length <= 7 ? known : [...defaultDock];
    }],
  ["background", (s) => Object.hasOwn(backgroundCatalog, s.background)],
  ["backgroundBrightness", (s) => finite(s.backgroundBrightness, .35, 1.4)],
  ["backgroundTint", (s) => finite(s.backgroundTint, 0, 1)],
  ["backgroundDim", (s) => finite(s.backgroundDim, 0, .75)],
  ["accent", (s) => /^#[\da-f]{6}$/i.test(s.accent)],
  ["fontScale", (s) => finite(s.fontScale, 0.8, 1.4)],
  ["uiScale", (s) => finite(s.uiScale, 1, 2)],
  ["radius", (s) => finite(s.radius, 0, 32)],
  ["gap", (s) => finite(s.gap, 4, 24)],
  ["transparency", (s) => finite(s.transparency, 0.4, 1)],
  ["modeDelay", (s) => finite(s.modeDelay, 1, 60)],
  ["standbyAfter", (s) => finite(s.standbyAfter, 60, 86400)],
  ["popupSeconds", (s) => finite(s.popupSeconds, 3, 60)],
  ["columns", (s) => [6, 12, 24].includes(s.columns)],
  ["orientation", (s) => s.orientation === undefined || ["auto", "landscape", "portrait"].includes(s.orientation)],
  ["colors", (s) => validColors(s.colors)],
  ["savedAccents", (s) => s.savedAccents === undefined || (Array.isArray(s.savedAccents) && s.savedAccents.length <= 12 && s.savedAccents.every(validColor)),
    (s) => { s.savedAccents = keepValid<string>(s.savedAccents, validColor, 12); }],
  ["displayId", (s) => typeof s.displayId === "string"],
  ["gameProcesses", (s) => strings(s.gameProcesses), (s) => { s.gameProcesses = keepValid<string>(s.gameProcesses, (x) => typeof x === "string", 500); }],
  ["notificationSources", (s) => strings(s.notificationSources), (s) => { s.notificationSources = keepValid<string>(s.notificationSources, (x) => typeof x === "string", 100); }],
  ["modeRules", (s) => s.modeRules === undefined || validModeRules(s.modeRules)],
  ["keepCursor", (s) => s.keepCursor === undefined || typeof s.keepCursor === "boolean"],
  ["backgroundMedia", (s) => validMedia(s.backgroundMedia)],
  ["hotkeys", (s) => s.hotkeys === undefined || (typeof s.hotkeys === "object" && s.hotkeys !== null && typeof s.hotkeys.enabled === "boolean"
    && typeof s.hotkeys.bindings === "object" && s.hotkeys.bindings !== null
    && Object.keys(s.hotkeys.bindings).length <= bindingLimit
    // An action of a later version keeps its keys (shell/useHotkeys.ts registers only known ones).
    && Object.entries(s.hotkeys.bindings).every(([action, combo]) => nameLike(action) && validCombo(combo)))],
  ["clock24", (s) => s.clock24 === undefined || typeof s.clock24 === "boolean"],
  ["widgetTemplates", (s) => s.widgetTemplates === undefined || (Array.isArray(s.widgetTemplates) && s.widgetTemplates.length <= 40 && s.widgetTemplates.every(validTemplate)),
    (s) => { s.widgetTemplates = keepValid<WidgetTemplate>(s.widgetTemplates, validTemplate, 40); }],
  ["audioProfiles", (s) => validAudioProfiles(s.audioProfiles), (s) => { s.audioProfiles = keepAudioProfiles(s.audioProfiles); }],
  ["pages", (s) => s.pages === undefined || (typeof s.pages === "object" && s.pages !== null
    && (s.pages.gamingStats === undefined || (Array.isArray(s.pages.gamingStats) && s.pages.gamingStats.length >= 1 && s.pages.gamingStats.length <= 6
      && new Set(s.pages.gamingStats).size === s.pages.gamingStats.length && s.pages.gamingStats.every((x) => (gamingStats as readonly string[]).includes(x))))
    && Object.entries(s.pages).every(([k, v]) => k === "gamingStats" || typeof v === "boolean"))],
  // Standby (0.34): an unknown template of a newer version keeps its page as "custom" (standby/standbyDesign.ts).
  ["standby", (s) => s.standby === undefined || validStandbyDesign(s.standby), (s) => { const next = repairStandbyDesign(s.standby); if (next) s.standby = next; else delete s.standby; }],
  ["viewBrightness", (s) => s.viewBrightness === undefined || (typeof s.viewBrightness === "object" && s.viewBrightness !== null
    && Object.entries(s.viewBrightness).every(([m, v]) => (modes as readonly string[]).includes(m) && finite(v, 0, 100)))],
  ["rateUnit", (s) => s.rateUnit === undefined || ["mbit", "mbyte"].includes(s.rateUnit)],
  ["pingTarget", (s) => s.pingTarget === undefined || validPingTarget(s.pingTarget)],
  ["savedBy", (s) => s.savedBy === undefined || (typeof s.savedBy === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}([-+][0-9A-Za-z.-]{1,40})?$/.test(s.savedBy))],
  ["schema", (s) => s.schema === undefined || (Number.isInteger(s.schema) && finite(s.schema, 0, 1000))],
  ["backgroundBlur", (s) => s.backgroundBlur === undefined || finite(s.backgroundBlur, 0, 30)],
  ["fontFamily", (s) => validFont(s.fontFamily)],
  ["clockFont", (s) => validFont(s.clockFont)],
  ["interfaceDesign", (s) => s.interfaceDesign === undefined || s.interfaceDesign === "classic" || s.interfaceDesign === "glass"],
  ["glassStrength", (s) => s.glassStrength === undefined || Object.hasOwn(glassStrengths, s.glassStrength)],
  ["cardStyle", (s) => s.cardStyle === undefined || cardStyles.includes(s.cardStyle)],
  ["autoAccent", (s) => s.autoAccent === undefined || typeof s.autoAccent === "boolean"],
  ["style", (s) => s.style === undefined || (styleIds as readonly string[]).includes(s.style)],
  ["decor", (s) => validDecor(s.decor)],
  ["splash", (s) => s.splash === undefined || typeof s.splash === "boolean"],
  ["audioIsland", (s) => s.audioIsland === undefined || typeof s.audioIsland === "boolean"],
  ["visualizer", (s) => s.visualizer === undefined || (visualizerStyles as readonly string[]).includes(s.visualizer)],
  ["musicAppsHidden", (s) => s.musicAppsHidden === undefined || validApps(s.musicAppsHidden)],
  ["discordText", (s) => s.discordText === undefined || typeof s.discordText === "boolean"],
  ["claudeLimitsAuto", (s) => s.claudeLimitsAuto === undefined || typeof s.claudeLimitsAuto === "boolean"],
  ["batteryReceivers", (s) => s.batteryReceivers === undefined || typeof s.batteryReceivers === "boolean"],
  ["claudeTurnNotices", (s) => s.claudeTurnNotices === undefined || typeof s.claudeTurnNotices === "boolean"],
  ["games", (s) => s.games === undefined || validGameSettings(s.games)],
  ["hideTaskbar", (s) => s.hideTaskbar === undefined || typeof s.hideTaskbar === "boolean"],
  ["taskbarButton", (s) => s.taskbarButton === undefined || typeof s.taskbarButton === "boolean"],
  ["securityHintDismissed", (s) => s.securityHintDismissed === undefined || typeof s.securityHintDismissed === "boolean"],
  ["dynamicBackground", (s) => s.dynamicBackground === undefined || typeof s.dynamicBackground === "boolean"],
  ["updateCheck", (s) => s.updateCheck === undefined || typeof s.updateCheck === "boolean"],
  // "off" only from profiles before 0.32 (migration 7 turns it into "manual").
  ["updateMode", (s) => s.updateMode === undefined || s.updateMode === "off" || updateModes.includes(s.updateMode)],
  ["usageStats", (s) => s.usageStats === undefined || typeof s.usageStats === "boolean"],
  ["updateSkip", (s) => s.updateSkip === undefined || (typeof s.updateSkip === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(s.updateSkip))],
  ["themes", (s) => s.themes === undefined || (Array.isArray(s.themes) && s.themes.length <= 30 && s.themes.every(validTheme)
    && new Set(s.themes.map((t) => t.id)).size === s.themes.length),
    (s) => {
      const seen = new Set<string>();
      s.themes = keepValid<Theme>(s.themes, (t) => validTheme(t) && !seen.has(t.id) && !!seen.add(t.id), 30);
    }],
  ["modeThemes", (s) => s.modeThemes === undefined || (typeof s.modeThemes === "object" && s.modeThemes !== null
    && Object.entries(s.modeThemes).every(([m, id]) => validModeTheme(s, m, id))),
    (s) => {
      // A view keeps its theme when that theme still exists; the others use the normal settings again.
      const entries = s.modeThemes && typeof s.modeThemes === "object" ? Object.entries(s.modeThemes).filter(([m, id]) => validModeTheme(s, m, id)) : [];
      s.modeThemes = Object.fromEntries(entries);
    }],
  ["evening", (s) => s.evening === undefined || (typeof s.evening === "object" && s.evening !== null && typeof s.evening.enabled === "boolean"
    && finite(s.evening.from, 0, 23) && finite(s.evening.to, 0, 23) && finite(s.evening.brightness, 0.2, 1))],
  ["discordFavorites", (s) => validFavorites(s.discordFavorites), (s) => { s.discordFavorites = keepValid(s.discordFavorites, validFavorite, 12); }],
  ["discordTextFavorites", (s) => validFavorites(s.discordTextFavorites), (s) => { s.discordTextFavorites = keepValid(s.discordTextFavorites, validFavorite, 12); }],
];
const booleanSettings = ["reducedTransparency", "reducedMotion", "fullscreen", "autoMode", "dnd", "sound"] as const;
const validWeather = (w: Settings["weather"]) => !!w && typeof w === "object" && typeof w.enabled === "boolean" && typeof w.name === "string"
  && finite(w.latitude, -90, 90) && finite(w.longitude, -180, 180) && ["celsius", "fahrenheit"].includes(w.unit);

function invalidPlace(w: Widget, ids: Set<string>, unit: GridUnit) {
  const spec = widgetCatalog[w.kind];
  if (!spec) return true;
  const min = minSize(w.kind, unit);
  return typeof w.id !== "string" || ids.has(w.id) || !w.config || typeof w.config !== "object" ||
    !finite(w.x, 0, unit.cols - 1) || !finite(w.y, 0, unit.rows - 1) || !finite(w.w, min.w, unit.cols) || !finite(w.h, min.h, unit.rows) ||
    ![w.x, w.y, w.w, w.h].every(Number.isInteger) || w.x + w.w > unit.cols || w.y + w.h > unit.rows;
}
/** Pulls a widget with numeric but impossible geometry (past the edge, below its smallest size, half cells) back
 * into its page's raster (12 × 6, fine 24 × 12); true when something changed. Only for loading – editing never saves such a widget. */
function clampPlace(w: Widget, unit: GridUnit): boolean {
  const spec = widgetCatalog[w.kind];
  if (!spec || ![w.x, w.y, w.w, w.h].every((n) => typeof n === "number" && Number.isFinite(n))) return false;
  const min = minSize(w.kind, unit);
  const width = Math.min(unit.cols, Math.max(min.w, Math.round(w.w)));
  const height = Math.min(unit.rows, Math.max(min.h, Math.round(w.h)));
  const next = { x: Math.min(unit.cols - width, Math.max(0, Math.round(w.x))), y: Math.min(unit.rows - height, Math.max(0, Math.round(w.y))), w: width, h: height };
  if (next.x === w.x && next.y === w.y && next.w === w.w && next.h === w.h) return false;
  Object.assign(w, next);
  return true;
}
/** A program with its own shortcuts on a card: a name as Windows shows it running, never a path. */
const validProgram = (p: NonNullable<Widget["config"]["programs"]>[number]) => !!p && typeof p === "object" && typeof p.exe === "string" && /^[^\\/:*?"<>|\p{C}]{1,100}$/u.test(p.exe)
  && typeof p.name === "string" && p.name.length > 0 && p.name.length <= 100
  && Array.isArray(p.shortcuts) && p.shortcuts.length <= 100 && p.shortcuts.every((id) => typeof id === "string" && id.length <= 100);
/** Music apps taken off a card or the media page: ids of the host's catalogue ("media.apps"), also of later versions. */
const validApps = (ids: unknown) => Array.isArray(ids) && ids.length <= 40 && ids.every(nameLike);
/** One check per widget setting, named by its key, so an error can say which field is wrong (never its content). */
const configChecks: [field: string, bad: (c: Widget["config"], w: Widget) => boolean][] = [
  ["title", (c) => c.title !== undefined && (typeof c.title !== "string" || c.title.length > 60)],
  ["sensorIds", (c) => c.sensorIds !== undefined && (!Array.isArray(c.sensorIds) || c.sensorIds.length > 300 || c.sensorIds.some((x) => typeof x !== "string"))],
  ["display", (c) => c.display !== undefined && !["numbers", "bars", "graph"].includes(c.display)],
  ["hardwareNames", (c) => c.hardwareNames !== undefined && typeof c.hardwareNames !== "boolean"],
  ["showRange", (c) => c.showRange !== undefined && typeof c.showRange !== "boolean"],
  ["visualizer", (c) => c.visualizer !== undefined && !(visualizerStyles as readonly string[]).includes(c.visualizer)],
  ["visualizerOff", (c) => c.visualizerOff !== undefined && typeof c.visualizerOff !== "boolean"],
  ["agent", (c) => c.agent !== undefined && !["codex", "claude"].includes(c.agent)],
  ["pollSeconds", (c) => c.pollSeconds !== undefined && !finite(c.pollSeconds, 2, 60)],
  ["warning", (c) => c.warning !== undefined && !finite(c.warning, -1e12, 1e12)],
  ["monitorId", (c) => c.monitorId !== undefined && typeof c.monitorId !== "string"],
  ["pinnedSession", (c) => c.pinnedSession !== undefined && typeof c.pinnedSession !== "string"],
  ["hotkey", (c) => c.hotkey !== undefined && (!Number.isInteger(c.hotkey) || !finite(c.hotkey, 65, 90))],
  ["exitOnInput", (c) => c.exitOnInput !== undefined && typeof c.exitOnInput !== "boolean"],
  ["showSeconds", (c) => c.showSeconds !== undefined && typeof c.showSeconds !== "boolean"],
  ["showDate", (c) => c.showDate !== undefined && typeof c.showDate !== "boolean"],
  ["limitsAgent", (c) => c.limitsAgent !== undefined && !["codex", "claude"].includes(c.limitsAgent)],
  ["shortcutGroup", (c) => c.shortcutGroup !== undefined && (typeof c.shortcutGroup !== "string" || c.shortcutGroup.length > 60)],
  ["shortcutIds", (c, w) => c.shortcutIds !== undefined && (w.kind !== "shortcuts" || !Array.isArray(c.shortcutIds) || c.shortcutIds.length > maxOnCard || !c.shortcutIds.every((id) => typeof id === "string" && id.length <= 100))],
  ["shortcutShows", (c, w) => c.shortcutShows !== undefined && (w.kind !== "shortcuts" || !["all", "group"].includes(c.shortcutShows))],
  ["programsOff", (c) => c.programsOff !== undefined && c.programsOff !== true],
  ["programs", (c, w) => c.programs !== undefined && (w.kind !== "shortcuts" || !Array.isArray(c.programs) || c.programs.length > 20 || !c.programs.every(validProgram))],
  ["haEntities", (c) => c.haEntities !== undefined && (!Array.isArray(c.haEntities) || c.haEntities.length > 24 || c.haEntities.some((e) => typeof e !== "string" || e.length > 200))],
  ["timerDnd", (c) => c.timerDnd !== undefined && typeof c.timerDnd !== "boolean"],
  ["timerRepeat", (c) => c.timerRepeat !== undefined && typeof c.timerRepeat !== "boolean"],
  ["idleWeather", (c) => c.idleWeather !== undefined && typeof c.idleWeather !== "boolean"],
  ["musicAppsHidden", (c, w) => c.musicAppsHidden !== undefined && (w.kind !== "media" || !validApps(c.musicAppsHidden))],
  ["mediaSkip", (c) => c.mediaSkip !== undefined && typeof c.mediaSkip !== "boolean"],
  ["cardStyle", (c) => c.cardStyle !== undefined && !cardStyles.includes(c.cardStyle)],
  ["accent", (c) => c.accent !== undefined && !validColor(c.accent)],
  ["hideTitle", (c) => c.hideTitle !== undefined && typeof c.hideTitle !== "boolean"],
  ["powerAction", (c) => c.powerAction !== undefined && !isPowerAction(c.powerAction)],
  // One with nothing in it yet has none.
  ["custom", (c, w) => c.custom !== undefined && (w.kind !== "custom" || !validCustom(c.custom))],
  ["longPress", (c) => c.longPress !== undefined && !validAction(c.longPress)],
  ["mixerMode", (c) => c.mixerMode !== undefined && !["smart", "all"].includes(c.mixerMode)],
  ["mixerPinned", (c) => !validMixerList(c.mixerPinned)],
  ["mixerHidden", (c) => !validMixerList(c.mixerHidden)],
  ["controlTiles", (c) => c.controlTiles !== undefined && (!Array.isArray(c.controlTiles) || c.controlTiles.length < 1 || c.controlTiles.length > tileLimit || new Set(c.controlTiles).size !== c.controlTiles.length || !c.controlTiles.every(nameLike))],
];
/** The first invalid setting of a widget, or undefined when all are valid. */
function invalidConfig(w: Widget): string | undefined {
  const c = w.config;
  for (const [field, bad] of configChecks) if (bad(c, w)) return field;
  return validFeatureConfig(w.kind, c) ? undefined : "config";
}
/** The kind and target of a shortcut or step: a known kind (but `not`) with a target, or one of a later version, which may do
 * without a target (newer.ts). */
const validKind = ({ type, target }: { type: string; target?: string }, not: string) => typeof target === "string" && type !== not && actionKinds.includes(type)
  || unknownName(type, actionKinds) && (target === undefined || (typeof target === "string" && target.length <= 2000));
const invalidShortcutBase = (shortcut: Shortcut) => !shortcut || typeof shortcut !== "object" || typeof shortcut.id !== "string" || typeof shortcut.label !== "string" ||
  !validKind(shortcut, "wait");
const invalidShortcutDetails = (shortcut: Shortcut) =>
  (shortcut.arguments !== undefined && (typeof shortcut.arguments !== "string" || shortcut.arguments.length > 2000)) ||
  (shortcut.workingDirectory !== undefined && (typeof shortcut.workingDirectory !== "string" || shortcut.workingDirectory.length > 260)) ||
  (shortcut.confirm !== undefined && typeof shortcut.confirm !== "boolean") ||
  shortcut.target?.length > 2000;
const invalidIcon = (shortcut: Shortcut) => !!shortcut.icon && (shortcut.icon.length > 700_000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(shortcut.icon));
const invalidSteps = (shortcut: Shortcut) => shortcut.steps !== undefined && (!Array.isArray(shortcut.steps) || shortcut.steps.length < 1 || shortcut.steps.length > 12 ||
  shortcut.steps.some((step) => !step || step.steps !== undefined || !validKind(step, "system")
    // An audio profile step names the profile by its id (settings.audioProfiles).
    || (step.type === "audio" && (step.target.length < 1 || step.target.length > 64))));

/** What a tolerant load left out or reset: one entry per element ("widget:weather", "setting:accent", …), no content. */
export type Repairs = string[];

/** Where a strict check failed: view, page, widget, shortcut, setting or field – names and numbers only, no content. */
export interface ProfilePath { mode?: Mode; layout?: number; page?: number; widget?: string; shortcut?: number; setting?: string; field?: string }
/** A failed strict check. The message stays the catalog text (so it is translated as before); the path says where. */
export class ProfileError extends Error {
  constructor(message: string, readonly path: ProfilePath = {}) { super(message); this.name = "ProfileError"; }
}
/** "Ansicht Gaming, Seite 1, Widget Hardware, Feld title" in the interface language; empty without a path. */
export function profilePathText(path: ProfilePath): string {
  const parts: string[] = [];
  if (path.mode) parts.push(t("Ansicht {name}", { name: modeLabels[path.mode] }));
  if (path.layout !== undefined) parts.push(t("Geräte-Layout {v}", { v: path.layout + 1 }));
  if (path.page !== undefined) parts.push(t("Seite {v}", { v: path.page + 1 }));
  if (path.widget) parts.push(t("Widget {name}", { name: Object.hasOwn(widgetCatalog, path.widget) ? widgetCatalog[path.widget as WidgetKind].name : path.widget }));
  if (path.shortcut !== undefined) parts.push(t("Shortcut {v}", { v: path.shortcut + 1 }));
  if (path.setting) parts.push(t("Einstellung {name}", { name: path.setting }));
  if (path.field) parts.push(t("Feld {name}", { name: path.field }));
  return parts.join(", ");
}
/** The message of an error for the interface: translated, with the place of a failed profile check. */
export function profileErrorText(error: unknown): string {
  if (!(error instanceof Error)) return t("Profil konnte nicht gelesen werden.");
  const where = error instanceof ProfileError ? profilePathText(error.path) : "";
  return where ? `${t(error.message)} (${where})` : t(error.message);
}
let settingKeys: string[] | undefined;

/**
 * Checks a profile. Without `repairs` (editing, saving) the first problem throws, so nothing invalid is ever saved.
 * With `repairs` (loading a saved profile, a backup, another profile or an import) each element is checked on its
 * own: an invalid widget, page entry, shortcut or dock entry is left out, an invalid setting falls back to its default,
 * and every change is listed. A profile from a newer version (an unknown widget kind, dock entry or theme) therefore
 * still opens instead of ending at "Start over".
 */
function checkProfile(value: unknown, repairs: Repairs | null): Profile {
  const p = value as Profile;
  const broken = (x: unknown) => !x || typeof x !== "object";
  if (broken(p) || p.version !== 1 || broken(p.layouts) || broken(p.settings)) throw new Error(msg("Ungültiges Profilformat."));
  // The element being checked, for the message of a strict check (SET-006: which view, page, widget or field).
  let where: ProfilePath = {};
  const fix = (message: string, what: string, repair: () => void) => {
    if (!repairs) throw new ProfileError(message, where);
    repair();
    repairs.push(what);
  };
  let fallback: Profile | undefined;
  const defaults = () => (fallback ??= defaultProfile());
  if (!Array.isArray(p.shortcuts)) fix(msg("Ungültiges Profilformat."), "shortcuts", () => { p.shortcuts = []; });
  // Page and widget ids are unique across the whole profile: the panel's views and the own pages of device layouts.
  const ids = new Set<string>();
  // The checks of one list of pages (a view of the panel or the own pages of a device layout); `scope` says where.
  const checkPages = (pages: Page[], scope: ProfilePath) => {
    for (let pi = 0; pi < pages.length; pi++) {
      const page = pages[pi];
      where = { ...scope, page: pi };
      if (broken(page)) { fix(msg("Ungültige Seite."), "page", () => { pages.splice(pi--, 1); }); continue; }
      if (typeof page.id !== "string" || ids.has(page.id)) fix(msg("Ungültige Seite."), "page", () => { page.id = uid(); });
      if (typeof page.name !== "string" || page.name.length > 80)
        fix(msg("Ungültige Seite."), "page", () => { page.name = typeof page.name === "string" ? page.name.slice(0, 80) : t("Seite {v}", { v: pi + 1 }); });
      if (!Array.isArray(page.widgets)) fix(msg("Ungültige Seite."), "page", () => { page.widgets = []; });
      else if (page.widgets.length > 36) fix(msg("Ungültige Seite."), "page", () => { page.widgets = page.widgets.slice(0, 36); });
      // The fine raster is marked with `true` only; anything else reads as the coarse raster (its places are then checked
      // and pulled back like any other).
      if (page.fine !== undefined && page.fine !== true) fix(msg("Ungültige Seite."), "page", () => { delete page.fine; });
      // Which side of a device's page arranges itself: anything else means neither does.
      if (page.follow !== undefined && (scope.layout === undefined || !["portrait", "landscape", "both"].includes(page.follow))) delete page.follow;
      const unit = unitOf(page);
      ids.add(page.id);
      for (let wi = 0; wi < page.widgets.length; wi++) {
        const w = page.widgets[wi];
        const kind = broken(w) ? "?" : String(w.kind).slice(0, 40);
        where = { ...scope, page: pi, widget: kind };
        // A repeated id (e.g. a widget copied by hand) gets a new one instead of losing the widget.
        if (repairs && !broken(w) && (typeof w.id !== "string" || ids.has(w.id))) { w.id = uid(); repairs.push(`widget:${kind}`); }
        // A widget kind this version does not know (a profile from a newer version) has its own message.
        if (!broken(w) && !Object.hasOwn(widgetCatalog, w.kind)) { fix(msg("Unbekannter Widget-Typ."), `widget:${kind}`, () => { page.widgets.splice(wi--, 1); }); continue; }
        // Loading: a widget past the edge or below its smallest size is pulled back into the raster instead of lost.
        if (repairs && !broken(w) && clampPlace(w, unit)) repairs.push(`widget:${kind}`);
        if (broken(w) || invalidPlace(w, ids, unit)) { fix(msg("Ungültige Widget-Position oder -Größe."), `widget:${kind}`, () => { page.widgets.splice(wi--, 1); }); continue; }
        ids.add(w.id);
        // A broken portrait place is only a hint: the page is then arranged automatically again.
        if (w.portrait !== undefined && !validPlacement(w.portrait, w, unit)) delete w.portrait;
        // An unknown card style (e.g. from a newer version) only falls back to the page's style; the widget stays.
        if (repairs && typeof w.config.cardStyle === "string" && !cardStyles.includes(w.config.cardStyle)) { delete w.config.cardStyle; repairs.push(`widget:${kind}`); }
        // The same for a clock design or analog face of a newer version: the clock stays, digital or classic.
        if (repairs && w.kind === "clock" && repairClockConfig(w.config)) repairs.push(`widget:${kind}`);
        const field = invalidConfig(w);
        if (field) { where = { ...where, field }; fix(msg("Ungültige Widget-Konfiguration."), `widget:${kind}`, () => { page.widgets.splice(wi--, 1); }); continue; }
      }
      for (let i = 0; i < page.widgets.length; i++)
        for (let j = i + 1; j < page.widgets.length; j++)
          if (overlaps(page.widgets[i], page.widgets[j]) && (where = { ...scope, page: pi, widget: page.widgets[j].kind }))
            fix(msg("Widgets im Profil überschneiden sich."), `widget:${page.widgets[j].kind}`, () => {
              // Loading: the later widget moves to free room on its page, else onto a new page; lost only when
              // the view already has 12 pages.
              const [moved] = page.widgets.splice(j--, 1);
              delete moved.portrait;
              const min = minSize(moved.kind, unit);
              const pos = freePosition(page.widgets, moved.w, moved.h, min.w, min.h, !unit.fine && p.settings.columns === 6 ? 2 : 1, unit);
              if (pos) page.widgets.push({ ...moved, ...pos });
              else if (pages.length < 12) {
                ids.delete(moved.id);
                pages.push({ id: uid(), name: t("Seite {v}", { v: pages.length + 1 }), widgets: [{ ...moved, x: 0, y: 0 }], ...(unit.fine ? { fine: true as const } : {}) });
              }
            });
    }
  };
  for (const mode of modes) {
    where = { mode };
    const given = p.layouts[mode];
    if (!Array.isArray(given) || given.length < 1 || given.length > 12)
      fix(msg("Jeder Modus benötigt 1 bis 12 Seiten."), `layout:${mode}`, () => {
        p.layouts[mode] = Array.isArray(given) && given.length > 12 ? given.slice(0, 12) : defaults().layouts[mode];
      });
    const pages = p.layouts[mode];
    checkPages(pages, { mode });
    where = { mode };
    if (!pages.length) fix(msg("Jeder Modus benötigt 1 bis 12 Seiten."), `layout:${mode}`, () => { p.layouts[mode] = defaults().layouts[mode]; });
  }
  // Device layouts (phone and tablet): optional, at most 8. An invalid one is left out on load; the own pages of a
  // layout are checked like the panel's.
  if (p.deviceLayouts !== undefined) {
    where = {};
    const layouts = p.deviceLayouts;
    if (!Array.isArray(layouts)) fix(msg("Ungültige Geräte-Layouts."), "deviceLayouts", () => { delete p.deviceLayouts; });
    else {
      if (layouts.length > maxDeviceLayouts) fix(msg("Höchstens 8 Geräte-Layouts sind möglich."), "deviceLayouts", () => { layouts.splice(maxDeviceLayouts); });
      const layoutIds = new Set<string>();
      for (let li = 0; li < layouts.length; li++) {
        const layout = layouts[li];
        where = { layout: li };
        if (!validDeviceLayoutHead(layout)) { fix(msg("Ungültiges Geräte-Layout."), "deviceLayout", () => { layouts.splice(li--, 1); }); continue; }
        if (layoutIds.has(layout.id)) fix(msg("Ungültiges Geräte-Layout."), "deviceLayout", () => { layout.id = uid(); });
        layoutIds.add(layout.id);
        for (const field of invalidDeviceLayoutFields(layout))
          fix(msg("Ungültige Einstellung eines Geräte-Layouts."), "deviceLayout", () => { if (field === "hidden") layout.hidden = []; else delete layout[field]; });
        const custom = layout.mode === "custom";
        // Own pages: 1 to 12 for a custom layout; an automatic one keeps pages it may have from an earlier custom use.
        const pagesOk = () => custom ? Array.isArray(layout.pages) && layout.pages.length >= 1 && layout.pages.length <= 12
          : layout.pages === undefined || (Array.isArray(layout.pages) && layout.pages.length <= 12);
        const repairPages = () => {
          const given = layout.pages;
          if (Array.isArray(given) && given.length > 12) layout.pages = given.slice(0, 12);
          else if (custom) layout.pages = [{ id: uid(), name: t("Seite {v}", { v: 1 }), widgets: [] }];
          else delete layout.pages;
        };
        if (!pagesOk()) fix(msg("Ein eigenes Geräte-Layout benötigt 1 bis 12 Seiten."), "deviceLayout:pages", repairPages);
        if (layout.pages !== undefined) {
          checkPages(layout.pages, { layout: li });
          where = { layout: li };
          if (!pagesOk()) fix(msg("Ein eigenes Geräte-Layout benötigt 1 bis 12 Seiten."), "deviceLayout:pages", repairPages);
        }
      }
    }
  }
  where = {};
  const s = p.settings;
  // Onboarding state is a convenience: unknown values (e.g. from a newer version after a downgrade) are dropped
  // instead of rejecting the whole profile; without it the setup simply does not open by itself.
  if (!validOnboarding(p.settings.onboarding)) delete p.settings.onboarding;
  // The same for the language: an unknown value falls back to German instead of rejecting the profile.
  if (s.language !== undefined && !isLanguage(s.language)) delete s.language;
  // Existing version-1 profiles keep their layout and gain the new appearance defaults.
  s.dockItems ??= [...defaultDock];
  // 0.19.1: the automatic view switch is off by default. Profiles from before are switched off once; turning it on
  // again afterwards sticks.
  if (s.autoModeReviewed !== true) { s.autoMode = false; s.autoModeReviewed = true; }
  s.background ??= "dusk";
  s.backgroundBrightness ??= .9;
  s.backgroundTint ??= .72;
  s.backgroundDim ??= .25;
  s.uiScale ??= 1;
  // A setting that is missing altogether (an older or hand-made profile) gets its default like the ones above; only a
  // value that is there but wrong is an error. Runs after the autoModeReviewed step, which needs to see it missing.
  const given = s as unknown as Record<string, unknown>;
  for (const key of (settingKeys ??= Object.keys(defaultProfile().settings)))
    if (given[key] === undefined) given[key] = structuredClone((defaults().settings as unknown as Record<string, unknown>)[key]);
  // The colour presets before 0.9 became complete styles; views that used one get its successor.
  if (s.modeThemes && typeof s.modeThemes === "object")
    for (const [m, id] of Object.entries(s.modeThemes)) if (typeof id === "string" && legacyPresets[id]) (s.modeThemes as Record<string, string>)[m] = legacyPresets[id];
  const reset = (key: string) => {
    const standard = (defaults().settings as unknown as Record<string, unknown>)[key];
    const target = s as unknown as Record<string, unknown>;
    if (standard === undefined) delete target[key]; else target[key] = structuredClone(standard);
  };
  for (const [key, ok, repair] of settingRules) {
    let valid: boolean;
    try { valid = ok(s); } catch { valid = false; }
    where = { setting: key };
    if (!valid) fix(msg("Ungültige Darstellung oder Moduseinstellungen."), `setting:${key}`, () => { if (repair) repair(s); if (!repair || !ok(s)) reset(key); });
  }
  // What was there before the Christmas theme is a convenience as well: what is not valid or counts no more is dropped (after
  // the settings it refers to were checked).
  tidyBeforeSeason(s);
  // The coarse raster cannot show half cells. A Start layout with odd positions or widths (a preset, an import, a
  // profile slot) switches to the fine raster instead of ending in a crooked page that cannot be edited.
  // The fine raster and fine Start pages go together. A fine page in a coarse setting (an import, a profile slot, a
  // template) makes the raster fine; in the fine raster a coarse page becomes fine. Both directions only double values,
  // so nothing moves on screen, and no question is asked.
  if (s.columns !== 24 && p.layouts.standard.some((page) => page.fine)) s.columns = 24;
  if (s.columns === 24) p.layouts.standard = p.layouts.standard.map((page) => page.fine ? page : toFinePage(page));
  if (s.columns === 6 && p.layouts.standard.some((page) => page.widgets.some((w) => w.x % 2 || w.w % 2))) {
    s.columns = 12;
    repairs?.push("setting:columns");
  }
  for (const key of booleanSettings)
    if (typeof s[key] !== "boolean" && (where = { setting: key })) fix(msg("Ungültige Profileinstellung."), `setting:${key}`, () => reset(key));
  where = { setting: "weather" };
  if (!validWeather(s.weather)) fix(msg("Ungültiger Wetterstandort."), "setting:weather", () => reset("weather"));
  where = {};
  if (p.shortcuts.length > maxShortcuts) fix(msg("Zu viele Shortcuts."), "shortcuts", () => { p.shortcuts.splice(maxShortcuts); });
  for (let i = 0; i < p.shortcuts.length; i++) {
    const shortcut = p.shortcuts[i];
    where = { shortcut: i };
    if (invalidShortcutBase(shortcut) || invalidShortcutDetails(shortcut)) { fix(msg("Ungültiger Shortcut."), "shortcut", () => { p.shortcuts.splice(i--, 1); }); continue; }
    if (shortcut.sign !== undefined && !nameLike(shortcut.sign)) fix(msg("Ungültiges Shortcut-Icon."), "shortcut-icon", () => { delete shortcut.sign; });
    if (shortcut.own !== undefined && shortcut.own !== true) fix(msg("Ungültiger Shortcut."), "shortcut", () => { delete shortcut.own; });
    if (invalidIcon(shortcut)) fix(msg("Ungültiges Shortcut-Icon."), "shortcut-icon", () => { delete shortcut.icon; });
    if (invalidSteps(shortcut)) { fix(msg("Ungültige Aktionskette."), "shortcut", () => { p.shortcuts.splice(i--, 1); }); continue; }
    // A Windows tile with steps: up to 0.35.2 an import did not mark it, and the editor could save one, too. The two cannot
    // be told apart, so it becomes an ordinary chain (its own target never counted) that asks, whichever way it got here.
    if (shortcut.type === "system" && shortcut.steps) Object.assign(shortcut, { type: "app", target: "", confirm: true });
  }
  return structuredClone(p);
}
export function validateProfile(value: unknown): Profile {
  return checkProfile(value, null);
}
/** Tolerant check for loading (never for editing): see checkProfile. The result passes the strict check. */
export function repairProfile(value: unknown): { profile: Profile; repairs: Repairs } {
  const repairs: Repairs = [];
  const profile = checkProfile(structuredClone(value), repairs);
  return { profile: validateProfile(profile), repairs };
}
export function overlaps(
  a: Pick<Widget, "x" | "y" | "w" | "h">,
  b: Pick<Widget, "x" | "y" | "w" | "h">,
) {
  return (
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  );
}
/**
 * First free slot for a widget. Tries the preferred size first; if that does not fit,
 * falls back to smaller sizes down to the minimum (largest area first), so free space
 * that is smaller than the default size is still usable. `step` is 2 in the 6-column
 * raster, where positions and widths must be even. `unit` is the raster of the page (12 × 6, fine 24 × 12).
 */
export function freePosition(
  widgets: Widget[],
  w: number,
  h: number,
  minW = w,
  minH = h,
  step: 1 | 2 = 1,
  unit: GridUnit = coarseUnit,
): { x: number; y: number; w: number; h: number } | null {
  const { cols, rows } = unit;
  const snap = (value: number) => Math.ceil(value / step) * step;
  const sizes: { w: number; h: number }[] = [];
  for (let width = Math.min(cols, snap(w)); width >= snap(minW); width -= step)
    for (let height = Math.min(rows, h); height >= minH; height--)
      sizes.push({ w: width, h: height });
  const preferred = { w: Math.min(cols, snap(w)), h: Math.min(rows, h) };
  sizes.sort((a, b) =>
    Number(b.w === preferred.w && b.h === preferred.h) - Number(a.w === preferred.w && a.h === preferred.h)
    || b.w * b.h - a.w * a.h || b.h - a.h);
  for (const size of sizes)
    for (let y = 0; y + size.h <= rows; y++)
      for (let x = 0; x + size.w <= cols; x += step)
        if (!widgets.some((other) => overlaps({ x, y, ...size }, other)))
          return { x, y, ...size };
  return null;
}
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** How often another whole profile took the place of this one (profileHistory.ts, takeOver): whoever remembers something
   * of the profile from before starts afresh when it changes. */
  taken?: number;
}
export function commit<T>(state: History<T>, value: T): History<T> {
  if (JSON.stringify(state.present) === JSON.stringify(value)) return state;
  return {
    ...state,
    past: [...state.past, state.present].slice(-30),
    present: value,
    future: [],
  };
}
/** Undo starts afresh (entering edit mode): only the steps of this editing session can be taken back, not an accent
 *  colour or a note changed earlier. */
export function restartHistory<T>(state: History<T>): History<T> {
  return state.past.length || state.future.length ? { ...state, past: [], future: [] } : state;
}
export function undo<T>(state: History<T>): History<T> {
  return state.past.length
    ? {
        ...state,
        past: state.past.slice(0, -1),
        present: state.past.at(-1)!,
        future: [state.present, ...state.future],
      }
    : state;
}
export function redo<T>(state: History<T>): History<T> {
  return state.future.length
    ? {
        ...state,
        past: [...state.past, state.present],
        present: state.future[0],
        future: state.future.slice(1),
      }
    : state;
}

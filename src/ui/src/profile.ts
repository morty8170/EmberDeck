import {
  gamingStats,
  modes,
  defaultDock,
  dockLabels,
  type Mode,
  type Profile,
  type Widget,
  type WidgetKind,
} from "./types";
import {backgroundCatalog} from "./Backgrounds";
import {cardStyles, presetThemes, validColor, validColors, validDecor, validFont, validMedia, validTheme} from "./themes";
import {legacyPresets} from "./themePacks";
import {controlTiles, styleIds, updateModes} from "./types";
import {isHotkeyAction, validCombo} from "./hotkeys";
import {isPowerAction} from "./power";
import {markImportedAction, markImportedCustom, sampleCustom, validAction, validCustom, validTemplate} from "./custom";
import {validOnboarding} from "./onboarding/validate";
import {validPlacement} from "./portrait";
import {validMixerList} from "./mixer";
import {isLanguage, localize, msg, t} from "./i18n";
import {validFeatureConfig} from "./featureConfig";
import {validGameSettings} from "./gameLibrary";

export const widgetCatalog: Record<
  WidgetKind,
  {
    name: string;
    description: string;
    minW: number;
    minH: number;
    w: number;
    h: number;
  }
> = {
  game: { name: msg("Spiele"), description: msg("Deine installierten Spiele zum Starten, beim Spielen das laufende Spiel."), minW: 3, minH: 2, w: 6, h: 6 },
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
    name: msg("AI Development"),
    description: msg("Lokale Aufgaben, Limits und Freigaben."),
    minW: 3,
    minH: 2,
    w: 4,
    h: 3,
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
  },
  notifications: {
    name: msg("Mitteilungen"),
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
  },
  audiodevices: { name: msg("Audiogerät"), description: msg("Mit einem Tipp zwischen Headset und Lautsprechern wechseln."), minW: 3, minH: 2, w: 4, h: 3 },
  homecontrols: { name: msg("Home-Schalter"), description: msg("Lichter, Steckdosen und Szenen aus Home Assistant schalten."), minW: 3, minH: 2, w: 4, h: 3 },
  network: { name: msg("Netzwerk"), description: msg("Ping, Download, Upload und Paketverlust live."), minW: 2, minH: 2, w: 4, h: 2 },
  timer: { name: msg("Timer"), description: msg("Pomodoro und Kurzzeitwecker, optional mit Nicht stören."), minW: 2, minH: 2, w: 4, h: 3 },
  calendar: { name: msg("Kalender"), description: msg("Nächste Termine aus Home Assistant."), minW: 3, minH: 2, w: 4, h: 3 },
  windows: { name: msg("Fenster"), description: msg("Offene Programme nach vorne holen oder verschieben."), minW: 3, minH: 2, w: 4, h: 3 },
  volume: { name: msg("Lautstärke"), description: msg("Aktuelle Lautstärke; ein Tipp öffnet den Mixer."), minW: 2, minH: 2, w: 2, h: 2 },
  micmute: { name: msg("Mikro stumm"), description: msg("Windows-Mikrofon mit einem Tipp stumm schalten."), minW: 2, minH: 2, w: 2, h: 2 },
  dnd: { name: msg("Nicht stören"), description: msg("Pop-up-Mitteilungen mit einem Tipp pausieren."), minW: 2, minH: 2, w: 2, h: 2 },
  custom: { name: msg("Eigenes Widget"), description: msg("Im Baukasten zusammenstellen: Werte, Ringe, Verläufe, Knöpfe und Schalter mit eigenen Daten."), minW: 2, minH: 2, w: 4, h: 2 },
  power: { name: msg("PC-Aktionen"), description: msg("Sperren, Energiesparen, Neustart, Herunterfahren: als Gruppe oder einzelne Kachel."), minW: 2, minH: 2, w: 4, h: 2 },
  notes: { name: msg("Notizen"), description: msg("Mehrere Notizen direkt auf dem Dashboard schreiben, speichert von selbst."), minW: 2, minH: 2, w: 4, h: 3 },
  checklist: { name: msg("Checkliste"), description: msg("Aufgaben abhaken, ordnen und mehrere Listen führen."), minW: 2, minH: 2, w: 4, h: 3 },
  photos: { name: msg("Bilderrahmen"), description: msg("Eigene Bilder oder ein Ordner als Diashow."), minW: 2, minH: 2, w: 4, h: 3 },
  storage: { name: msg("Laufwerke"), description: msg("Belegung, Tempo, Temperatur und Zustand von SSDs und Festplatten."), minW: 2, minH: 2, w: 4, h: 3 },
  batteries: { name: msg("Akkus"), description: msg("Akkustand von Maus, Tastatur, Headset und Controller."), minW: 2, minH: 2, w: 4, h: 2 },
  powerplan: { name: msg("Energieplan"), description: msg("Windows-Energiesparplan sehen und mit einem Tipp wechseln."), minW: 2, minH: 2, w: 4, h: 2 },
  news: { name: msg("Nachrichten"), description: msg("Eigene RSS- und Atom-Feeds als Liste, Karten oder Ticker."), minW: 3, minH: 1, w: 4, h: 3 },
  markets: { name: msg("Kurse"), description: msg("Kryptowährungen und Aktien beobachten, mit Verlauf. Optional."), minW: 2, minH: 2, w: 4, h: 3 },
  github: { name: msg("GitHub"), description: msg("Sterne, Downloads, Issues, Pull Requests und Builds deiner Repositories. Optional."), minW: 2, minH: 2, w: 4, h: 3 },
  friends: { name: msg("Steam-Freunde"), description: msg("Wer online ist und was gerade gespielt wird. Optional."), minW: 3, minH: 2, w: 4, h: 3 },
};
for (const entry of Object.values(widgetCatalog)) localize(entry, ["name", "description"]);
export const uid = () => crypto.randomUUID();
export function newWidget(kind: WidgetKind, x = 0, y = 0): Widget {
  const spec = widgetCatalog[kind];
  // A new GitHub widget starts with EmberDeck's own repository (public, works without an account); any other is a tap away.
  return { id: uid(), kind, x, y, w: spec.w, h: spec.h, config: kind === "custom" ? { custom: sampleCustom() } : kind === "github" ? { githubRepos: ["morty8170/EmberDeck"] } : {} };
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
      reducedMotion: false,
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

export function loadSavedProfile(value: unknown): Profile {
  const profile = validateProfile(value);
  // Profiles from before 0.17 were made with the German-only interface.
  profile.settings.language ??= "de";
  // Before 0.17 there was only "look for updates" on/off; off stays off, everything else gets the new default.
  if (profile.settings.updateCheck === false) profile.settings.updateMode ??= "off";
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
  return profile;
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
    && (r.fallback === undefined || (typeof r.fallback === "string" && (modes as readonly string[]).includes(r.fallback)));
}
/** What a newer EmberDeck wrote that this version does not know (after a downgrade) and that was left out on loading:
 * widget kinds, the style, card styles, dock entries. The caller keeps the original file (profile.preserve) before the
 * next save, so going back to the newer version can bring them back from that copy. */
const droppedParts = new WeakMap<object, string[]>();
export const droppedFromNewerVersion = (p: Profile): string[] => droppedParts.get(p) ?? [];

export function validateProfile(value: unknown): Profile {
  const p = value as Profile;
  if (
    !p ||
    p.version !== 1 ||
    !p.layouts ||
    !p.settings ||
    !Array.isArray(p.shortcuts)
  )
    throw new Error(msg("Ungültiges Profilformat."));
  const dropped: string[] = [];
  const ids = new Set<string>();
  for (const mode of modes) {
    const pages = p.layouts[mode];
    if (!Array.isArray(pages) || pages.length < 1 || pages.length > 12)
      throw new Error(msg("Jeder Modus benötigt 1 bis 12 Seiten."));
    for (const page of pages) {
      if (
        typeof page.id !== "string" ||
        typeof page.name !== "string" ||
        page.name.length > 80 ||
        !Array.isArray(page.widgets) ||
        page.widgets.length > 36 ||
        ids.has(page.id)
      )
        throw new Error(msg("Ungültige Seite."));
      ids.add(page.id);
      // A widget kind this version does not know (from a newer version after a downgrade) is left out instead of
      // rejecting the whole profile; the rest of the page stays usable.
      const known = page.widgets.filter((w) => !(w && typeof w === "object" && typeof w.kind === "string" && !Object.hasOwn(widgetCatalog, w.kind)));
      if (known.length !== page.widgets.length) {
        for (const w of page.widgets) if (!known.includes(w)) dropped.push(`widget:${w.kind}`);
        page.widgets = known;
      }
      for (const w of page.widgets) {
        const spec = widgetCatalog[w.kind];
        if (
          !spec ||
          typeof w.id !== "string" ||
          ids.has(w.id) ||
          !w.config ||
          typeof w.config !== "object" ||
          !finite(w.x, 0, 11) ||
          !finite(w.y, 0, 5) ||
          !finite(w.w, spec.minW, 12) ||
          !finite(w.h, spec.minH, 6) ||
          ![w.x, w.y, w.w, w.h].every(Number.isInteger) ||
          w.x + w.w > 12 ||
          w.y + w.h > 6
        )
          throw new Error(msg("Ungültige Widget-Position oder -Größe."));
        ids.add(w.id);
        // A broken portrait place is only a hint: the page is then arranged automatically again.
        if (w.portrait !== undefined && !validPlacement(w.portrait, w)) delete w.portrait;
        const c = w.config;
        // An unknown card style (newer version) falls back to the page's style.
        if (typeof c.cardStyle === "string" && !cardStyles.includes(c.cardStyle)) { dropped.push(`cardStyle:${c.cardStyle}`); delete c.cardStyle; }
        if (
          (c.title !== undefined &&
            (typeof c.title !== "string" || c.title.length > 60)) ||
          (c.sensorIds !== undefined &&
            (!Array.isArray(c.sensorIds) ||
              c.sensorIds.length > 300 ||
              c.sensorIds.some((x) => typeof x !== "string"))) ||
          (c.display !== undefined &&
            !["numbers", "bars", "graph"].includes(c.display)) ||
          (c.hardwareNames !== undefined && typeof c.hardwareNames !== "boolean") ||
          (c.agent !== undefined && !["codex", "claude"].includes(c.agent)) ||
          (c.pollSeconds !== undefined && !finite(c.pollSeconds, 2, 60)) ||
          (c.warning !== undefined && !finite(c.warning, -1e12, 1e12)) ||
          (c.monitorId !== undefined && typeof c.monitorId !== "string") ||
          (c.pinnedSession !== undefined &&
            typeof c.pinnedSession !== "string") ||
          (c.hotkey !== undefined &&
            (!Number.isInteger(c.hotkey) || !finite(c.hotkey, 65, 90))) ||
          (c.exitOnInput !== undefined && typeof c.exitOnInput !== "boolean") ||
          (c.showSeconds !== undefined && typeof c.showSeconds !== "boolean") ||
          (c.showDate !== undefined && typeof c.showDate !== "boolean") ||
          (c.limitsAgent !== undefined && !["codex", "claude"].includes(c.limitsAgent)) ||
          (c.shortcutGroup !== undefined && (typeof c.shortcutGroup !== "string" || c.shortcutGroup.length > 60)) ||
          (c.haEntities !== undefined && (!Array.isArray(c.haEntities) || c.haEntities.length > 24 || c.haEntities.some((e) => typeof e !== "string" || e.length > 200))) ||
          (c.timerDnd !== undefined && typeof c.timerDnd !== "boolean") ||
          (c.idleWeather !== undefined && typeof c.idleWeather !== "boolean") ||
          (c.cardStyle !== undefined && !cardStyles.includes(c.cardStyle)) ||
          (c.accent !== undefined && !validColor(c.accent)) ||
          (c.hideTitle !== undefined && typeof c.hideTitle !== "boolean") ||
          (c.powerAction !== undefined && !isPowerAction(c.powerAction)) ||
          (w.kind === "custom" && !validCustom(c.custom)) || (w.kind !== "custom" && c.custom !== undefined) ||
          (c.longPress !== undefined && !validAction(c.longPress)) ||
          (c.mixerMode !== undefined && !["smart", "all"].includes(c.mixerMode)) || !validMixerList(c.mixerPinned) || !validMixerList(c.mixerHidden) ||
          (c.controlTiles !== undefined && (!Array.isArray(c.controlTiles) || c.controlTiles.length < 1 || c.controlTiles.length > 9 || new Set(c.controlTiles).size !== c.controlTiles.length || c.controlTiles.some((x) => !(controlTiles as readonly string[]).includes(x)))) ||
          !validFeatureConfig(w.kind, c)
        )
          throw new Error(msg("Ungültige Widget-Konfiguration."));
      }
      for (let i = 0; i < page.widgets.length; i++)
        for (let j = i + 1; j < page.widgets.length; j++)
          if (overlaps(page.widgets[i], page.widgets[j]))
            throw new Error(msg("Widgets im Profil überschneiden sich."));
    }
  }
  const s = p.settings;
  // Onboarding state is a convenience: unknown values (e.g. from a newer version after a downgrade) are dropped
  // instead of rejecting the whole profile; without it the setup simply does not open by itself.
  if (!validOnboarding(p.settings.onboarding)) delete p.settings.onboarding;
  // The same for the language: an unknown value falls back to German instead of rejecting the profile.
  if (s.language !== undefined && !isLanguage(s.language)) delete s.language;
  // Existing version-1 profiles keep their layout and gain the new appearance defaults.
  s.dockItems ??= [...defaultDock];
  // Unknown style values and dock entries (newer version after a downgrade) fall back to the defaults.
  if (typeof s.style === "string" && !(styleIds as readonly string[]).includes(s.style)) { dropped.push(`style:${s.style}`); delete s.style; }
  if (typeof s.cardStyle === "string" && !cardStyles.includes(s.cardStyle)) { dropped.push(`cardStyle:${s.cardStyle}`); delete s.cardStyle; }
  if (Array.isArray(s.dockItems) && s.dockItems.some((item) => typeof item === "string" && !Object.hasOwn(dockLabels, item))) {
    const knownDock = s.dockItems.filter((item) => typeof item === "string" && Object.hasOwn(dockLabels, item));
    for (const item of s.dockItems) if (!knownDock.includes(item)) dropped.push(`dock:${item}`);
    s.dockItems = knownDock.length >= 2 && knownDock.includes("settings") ? knownDock : [...defaultDock];
  }
  // 0.19.1: the automatic view switch is off by default. Profiles from before are switched off once; turning it on
  // again afterwards sticks.
  if (s.autoModeReviewed !== true) { s.autoMode = false; s.autoModeReviewed = true; }
  s.background ??= "dusk";
  s.backgroundBrightness ??= .9;
  s.backgroundTint ??= .72;
  s.backgroundDim ??= .25;
  s.uiScale ??= 1;
  // The colour presets before 0.9 became complete styles; views that used one get its successor.
  if (s.modeThemes && typeof s.modeThemes === "object")
    for (const [m, id] of Object.entries(s.modeThemes)) if (typeof id === "string" && legacyPresets[id]) (s.modeThemes as Record<string, string>)[m] = legacyPresets[id];
  if (
    !Array.isArray(s.dockItems) || s.dockItems.length < 2 || s.dockItems.length > 7 ||
    new Set(s.dockItems).size !== s.dockItems.length || !s.dockItems.includes("settings") ||
    s.dockItems.some(item => !Object.hasOwn(dockLabels, item)) ||
    !Object.hasOwn(backgroundCatalog, s.background) ||
    !finite(s.backgroundBrightness, .35, 1.4) ||
    !finite(s.backgroundTint, 0, 1) ||
    !finite(s.backgroundDim, 0, .75) ||
    !/^#[\da-f]{6}$/i.test(s.accent) ||
    !finite(s.fontScale, 0.8, 1.4) ||
    !finite(s.uiScale, 1, 2) ||
    !finite(s.radius, 0, 32) ||
    !finite(s.gap, 4, 24) ||
    !finite(s.transparency, 0.4, 1) ||
    !finite(s.modeDelay, 1, 60) ||
    !finite(s.standbyAfter, 60, 86400) ||
    !finite(s.popupSeconds, 3, 60) ||
    ![6, 12].includes(s.columns) ||
    (s.orientation !== undefined && !["auto", "landscape", "portrait"].includes(s.orientation)) ||
    !validColors(s.colors) ||
    (s.savedAccents !== undefined && (!Array.isArray(s.savedAccents) || s.savedAccents.length > 12 || !s.savedAccents.every(validColor))) ||
    typeof s.displayId !== "string" ||
    !Array.isArray(s.gameProcesses) ||
    s.gameProcesses.some((x) => typeof x !== "string") ||
    !Array.isArray(s.notificationSources) ||
    s.notificationSources.some((x) => typeof x !== "string") ||
    (s.modeRules !== undefined && !validModeRules(s.modeRules)) ||
    (s.keepCursor !== undefined && typeof s.keepCursor !== "boolean") ||
    !validMedia(s.backgroundMedia) ||
    (s.hotkeys !== undefined && (typeof s.hotkeys !== "object" || s.hotkeys === null || typeof s.hotkeys.enabled !== "boolean"
      || typeof s.hotkeys.bindings !== "object" || s.hotkeys.bindings === null
      || !Object.entries(s.hotkeys.bindings).every(([action, combo]) => isHotkeyAction(action) && validCombo(combo)))) ||
    (s.clock24 !== undefined && typeof s.clock24 !== "boolean") ||
    (s.widgetTemplates !== undefined && (!Array.isArray(s.widgetTemplates) || s.widgetTemplates.length > 40 || !s.widgetTemplates.every(validTemplate))) ||
    (s.pages !== undefined && (typeof s.pages !== "object" || s.pages === null
      || (s.pages.gamingStats !== undefined && (!Array.isArray(s.pages.gamingStats) || s.pages.gamingStats.length < 1 || s.pages.gamingStats.length > 6
        || new Set(s.pages.gamingStats).size !== s.pages.gamingStats.length || !s.pages.gamingStats.every((x) => (gamingStats as readonly string[]).includes(x))))
      || !Object.entries(s.pages).every(([k, v]) => k === "gamingStats" || typeof v === "boolean"))) ||
    (s.viewBrightness !== undefined && (typeof s.viewBrightness !== "object" || s.viewBrightness === null
      || !Object.entries(s.viewBrightness).every(([m, v]) => (modes as readonly string[]).includes(m) && finite(v, 0, 100)))) ||
    (s.rateUnit !== undefined && !["mbit", "mbyte"].includes(s.rateUnit)) ||
    (s.backgroundBlur !== undefined && !finite(s.backgroundBlur, 0, 30)) ||
    !validFont(s.fontFamily) || !validFont(s.clockFont) ||
    (s.cardStyle !== undefined && !cardStyles.includes(s.cardStyle)) ||
    (s.autoAccent !== undefined && typeof s.autoAccent !== "boolean") ||
    (s.style !== undefined && !(styleIds as readonly string[]).includes(s.style)) || !validDecor(s.decor) ||
    (s.splash !== undefined && typeof s.splash !== "boolean") ||
    (s.audioIsland !== undefined && typeof s.audioIsland !== "boolean") ||
    (s.discordText !== undefined && typeof s.discordText !== "boolean") ||
    (s.games !== undefined && !validGameSettings(s.games)) ||
    (s.hideTaskbar !== undefined && typeof s.hideTaskbar !== "boolean") ||
    (s.taskbarButton !== undefined && typeof s.taskbarButton !== "boolean") ||
    (s.securityHintDismissed !== undefined && typeof s.securityHintDismissed !== "boolean") ||
    (s.dynamicBackground !== undefined && typeof s.dynamicBackground !== "boolean") ||
    (s.updateCheck !== undefined && typeof s.updateCheck !== "boolean") ||
    (s.updateMode !== undefined && !updateModes.includes(s.updateMode)) ||
    (s.updateSkip !== undefined && (typeof s.updateSkip !== "string" || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(s.updateSkip))) ||

    (s.themes !== undefined && (!Array.isArray(s.themes) || s.themes.length > 30 || !s.themes.every(validTheme)
      || new Set(s.themes.map((t) => t.id)).size !== s.themes.length)) ||
    (s.modeThemes !== undefined && (typeof s.modeThemes !== "object" || s.modeThemes === null
      || !Object.entries(s.modeThemes).every(([m, id]) => (modes as readonly string[]).includes(m) && typeof id === "string"
        && (id.startsWith("preset:") ? presetThemes.some((t) => t.id === id) : (s.themes ?? []).some((t) => t.id === id))))) ||
    (s.evening !== undefined && (typeof s.evening !== "object" || typeof s.evening.enabled !== "boolean" || !finite(s.evening.from, 0, 23) || !finite(s.evening.to, 0, 23) || !finite(s.evening.brightness, 0.2, 1))) ||
    [s.discordFavorites, s.discordTextFavorites].some((list) => list !== undefined &&
      (!Array.isArray(list) ||
        list.length > 12 ||
        list.some((f) => !f || ![f.id, f.guildId].every((v) => typeof v === "string" && /^\d{1,20}$/.test(v)) ||
          typeof f.name !== "string" || f.name.length > 100 || typeof f.guildName !== "string" || f.guildName.length > 100)))
  )
    throw new Error(msg("Ungültige Darstellung oder Moduseinstellungen."));
  for (const key of [
    "reducedTransparency",
    "reducedMotion",
    "fullscreen",
    "autoMode",
    "dnd",
    "sound",
  ] as const)
    if (typeof s[key] !== "boolean")
      throw new Error(msg("Ungültige Profileinstellung."));
  if (
    !s.weather ||
    typeof s.weather.enabled !== "boolean" ||
    typeof s.weather.name !== "string" ||
    !finite(s.weather.latitude, -90, 90) ||
    !finite(s.weather.longitude, -180, 180) ||
    !["celsius", "fahrenheit"].includes(s.weather.unit)
  )
    throw new Error(msg("Ungültiger Wetterstandort."));
  if (p.shortcuts.length > 100) throw new Error(msg("Zu viele Shortcuts."));
  for (const shortcut of p.shortcuts) {
    if (
      typeof shortcut.id !== "string" ||
      typeof shortcut.label !== "string" ||
      typeof shortcut.target !== "string" ||
      !["app", "folder", "url", "hotkey", "script", "system"].includes(
        shortcut.type,
      )
    )
      throw new Error(msg("Ungültiger Shortcut."));
    if (
      (shortcut.arguments !== undefined && (typeof shortcut.arguments !== "string" || shortcut.arguments.length > 2000)) ||
      (shortcut.workingDirectory !== undefined && (typeof shortcut.workingDirectory !== "string" || shortcut.workingDirectory.length > 260)) ||
      (shortcut.confirm !== undefined && typeof shortcut.confirm !== "boolean") ||
      shortcut.target.length > 2000
    )
      throw new Error(msg("Ungültiger Shortcut."));
    if (
      shortcut.icon &&
      (shortcut.icon.length > 700_000 ||
        !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
          shortcut.icon,
        ))
    )
      throw new Error(msg("Ungültiges Shortcut-Icon."));
    if (
      shortcut.steps !== undefined &&
      (!Array.isArray(shortcut.steps) ||
        shortcut.steps.length < 1 ||
        shortcut.steps.length > 12 ||
        shortcut.steps.some(
          (step) =>
            !step ||
            step.steps !== undefined ||
            typeof step.target !== "string" ||
            !["app", "folder", "url", "hotkey", "script"].includes(step.type),
        ))
    )
      throw new Error(msg("Ungültige Aktionskette."));
  }
  const result = structuredClone(p);
  if (dropped.length) droppedParts.set(result, dropped);
  return result;
}
/** A profile file can come from someone else: its shortcuts start programs, scripts and key presses, its widgets
 * switch Home Assistant entities and open web pages. After an import each shortcut asks for the Windows
 * confirmation first (switchable off per shortcut once checked), and Home Assistant and web actions of widgets and
 * saved widget templates ask in the dashboard. System shortcuts only open fixed Windows pages and stay as they are.
 * Games added by hand start an EXE too: the host asks before their first start. */
export function markImportedActions(profile: Profile): Profile {
  for (const shortcut of profile.shortcuts) if (shortcut.type !== "system") shortcut.confirm = true;
  for (const game of profile.settings.games?.manual ?? []) game.confirm = true;
  for (const mode of modes)
    for (const page of profile.layouts[mode])
      for (const w of page.widgets) {
        if (w.config.custom) markImportedCustom(w.config.custom);
        markImportedAction(w.config.longPress);
      }
  for (const t of profile.settings.widgetTemplates ?? []) markImportedCustom(t.custom);
  return profile;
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
 * raster, where positions and widths must be even.
 */
export function freePosition(
  widgets: Widget[],
  w: number,
  h: number,
  minW = w,
  minH = h,
  step: 1 | 2 = 1,
): { x: number; y: number; w: number; h: number } | null {
  const snap = (value: number) => Math.ceil(value / step) * step;
  const sizes: { w: number; h: number }[] = [];
  for (let width = Math.min(12, snap(w)); width >= snap(minW); width -= step)
    for (let height = Math.min(6, h); height >= minH; height--)
      sizes.push({ w: width, h: height });
  const preferred = { w: Math.min(12, snap(w)), h: Math.min(6, h) };
  sizes.sort((a, b) =>
    Number(b.w === preferred.w && b.h === preferred.h) - Number(a.w === preferred.w && a.h === preferred.h)
    || b.w * b.h - a.w * a.h || b.h - a.h);
  for (const size of sizes)
    for (let y = 0; y + size.h <= 6; y++)
      for (let x = 0; x + size.w <= 12; x += step)
        if (!widgets.some((other) => overlaps({ x, y, ...size }, other)))
          return { x, y, ...size };
  return null;
}
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}
export function commit<T>(state: History<T>, value: T): History<T> {
  if (JSON.stringify(state.present) === JSON.stringify(value)) return state;
  return {
    past: [...state.past, state.present].slice(-30),
    present: value,
    future: [],
  };
}
export function undo<T>(state: History<T>): History<T> {
  return state.past.length
    ? {
        past: state.past.slice(0, -1),
        present: state.past.at(-1)!,
        future: [state.present, ...state.future],
      }
    : state;
}
export function redo<T>(state: History<T>): History<T> {
  return state.future.length
    ? {
        past: [...state.past, state.present],
        present: state.future[0],
        future: state.future.slice(1),
      }
    : state;
}

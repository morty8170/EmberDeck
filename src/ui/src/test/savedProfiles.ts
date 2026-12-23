// Invented but complete profiles as EmberDeck 0.34 and 0.33 saved them: every kind of personal choice an update must
// leave alone (own pages for the panel, Standby and devices, themes, colours, card styles, dock, shortcuts, fonts,
// background, view settings). Written out field by field, not made with today's defaults, so a changed default or
// migration shows up in updateKeeps.test.ts. No real person, device, path or address.
import type { Profile } from "../types";

const chain = { id: "sc-work", label: "Work", type: "app" as const, target: "C:\\Demo\\editor.exe", arguments: "--new-window", workingDirectory: "C:\\Demo", confirm: true, group: "Work",
  steps: [{ type: "app" as const, target: "C:\\Demo\\editor.exe" }, { type: "url" as const, target: "https://example.com/board" }, { type: "audio" as const, target: "ap-headset" }] };

/** A profile saved by 0.34.0 on a panel with two paired devices. */
export function profile034(): Profile {
  const profile = {
    version: 1,
    layouts: {
      standard: [
        { id: "page-home", name: "Home", widgets: [
          { id: "w-clock", kind: "clock", x: 0, y: 0, w: 4, h: 3, portrait: { x: 0, y: 0, w: 6, h: 3 }, config: { clockDesign: "flip", showSeconds: true, showDate: true } },
          { id: "w-media", kind: "media", x: 4, y: 0, w: 4, h: 3, portrait: { x: 0, y: 3, w: 6, h: 3 }, config: { visualizer: "wave", cardStyle: "clear" } },
          { id: "w-shortcuts", kind: "shortcuts", x: 8, y: 0, w: 4, h: 3, portrait: { x: 0, y: 6, w: 6, h: 2 }, config: { shortcutGroup: "Work", title: "Start work" } },
          { id: "w-sensors", kind: "sensors", x: 0, y: 3, w: 6, h: 3, portrait: { x: 0, y: 8, w: 6, h: 2 }, config: { display: "graph", showRange: true, accent: "#7ad1ff" } },
          { id: "w-controls", kind: "controls", x: 6, y: 3, w: 6, h: 3, portrait: { x: 0, y: 10, w: 6, h: 2 }, config: { controlTiles: ["volume", "mic", "dnd"], cardStyle: "solid" } },
        ] },
        { id: "page-notes", name: "Notes", widgets: [
          { id: "w-notes", kind: "notes", x: 0, y: 0, w: 5, h: 3, config: { notes: [{ id: "n1", title: "List", text: "- [ ] Bread\n- [x] Coffee", updated: 1766000000000 }] } },
          { id: "w-checklist", kind: "checklist", x: 5, y: 0, w: 4, h: 4, config: { lists: [{ id: "l1", title: "Today", items: [{ id: "i1", text: "Water the plants", done: false }] }] } },
          { id: "w-batteries", kind: "batteries", x: 9, y: 0, w: 3, h: 2, config: { batteryWarn: 20, batteryNotify: true } },
          { id: "w-agents", kind: "agents", x: 0, y: 3, w: 4, h: 3, config: { agent: "claude" } },
        ] },
      ],
      gaming: [{ id: "page-gaming", name: "Dashboard", widgets: [{ id: "g-game", kind: "game", x: 0, y: 0, w: 6, h: 6, config: {} }, { id: "g-sensors", kind: "sensors", x: 6, y: 0, w: 6, h: 6, config: { display: "bars" } }] }],
      development: [{ id: "page-dev", name: "Dashboard", widgets: [{ id: "d-codex", kind: "agents", x: 0, y: 0, w: 6, h: 6, config: {} }, { id: "d-claude", kind: "agents", x: 6, y: 0, w: 6, h: 6, config: { agent: "claude" } }] }],
      media: [{ id: "page-media", name: "Dashboard", widgets: [{ id: "m-media", kind: "media", x: 0, y: 0, w: 8, h: 6, config: {} }, { id: "m-mixer", kind: "mixer", x: 8, y: 0, w: 4, h: 6, config: { mixerMode: "all" } }] }],
      discord: [{ id: "page-discord", name: "Dashboard", widgets: [{ id: "c-discord", kind: "discord", x: 0, y: 0, w: 6, h: 6, config: {} }, { id: "c-mixer", kind: "mixer", x: 6, y: 0, w: 6, h: 6, config: {} }] }],
      standby: [{ id: "page-standby", name: "Standby", fine: true, widgets: [
        { id: "s-clock", kind: "clock", x: 0, y: 0, w: 14, h: 8, config: { clockDesign: "minimal", cardStyle: "clear" } },
        { id: "s-weather", kind: "weather", x: 14, y: 0, w: 10, h: 6, config: {} },
        { id: "s-calendar", kind: "calendar", x: 14, y: 6, w: 10, h: 6, config: {} },
      ] }],
    },
    deviceLayouts: [
      { id: "layout-phone", name: "Phone", form: "phone", mode: "auto", hidden: ["w-notes", "w-agents"], fontScale: 0.9, orientation: "portrait", autoViews: false, startPage: 1, controlMode: "direct", island: "on",
        standby: { dimNight: true, saver: "clock", saverMinutes: 5, shift: true, clockDesign: "rings", infoDate: true } },
      { id: "layout-tablet", name: "Tablet", form: "tablet", mode: "custom", hidden: [], seenPanelWidgets: ["w-clock", "w-media"], fontScale: 1.1, columns: 12, orientation: "landscape", controlMode: "buttons", island: "off",
        pages: [{ id: "tablet-1", name: "Kitchen", widgets: [
          { id: "t-clock", kind: "clock", x: 0, y: 0, w: 6, h: 3, config: { clockDesign: "words", clockWords: "en" } },
          { id: "t-home", kind: "homecontrols", x: 6, y: 0, w: 6, h: 3, config: { haEntities: ["light.demo_lamp", "scene.demo_evening"] } },
          { id: "t-timer", kind: "timer", x: 0, y: 3, w: 6, h: 3, config: { timerRepeat: true } },
          { id: "t-weather", kind: "weather", x: 6, y: 3, w: 6, h: 3, config: {} },
        ] }] },
    ],
    shortcuts: [
      { id: "sc-audio", label: "Audio", type: "system", target: "audio" },
      chain,
      { id: "sc-site", label: "Board", type: "url", target: "https://example.com/board", group: "Work" },
    ],
    settings: {
      language: "en",
      background: "peaks", backgroundBrightness: 1.05, backgroundTint: 0.4, backgroundDim: 0.1, backgroundBlur: 6,
      backgroundMedia: { type: "image", url: "https://media.emberdeck.local/demo-0123456789abcdef.jpg", name: "demo.jpg" },
      accent: "#4fc3f7", savedAccents: ["#4fc3f7", "#c792ea"], autoAccent: true, dynamicBackground: true,
      colors: { enabled: true, card: "#22303c", window: "#1b2530", particles: "#9ad1ff", hue: 210, chroma: 0.06 },
      fontScale: 1.2, uiScale: 1.1, radius: 14, gap: 18, transparency: 0.6, reducedTransparency: false, reducedMotion: false,
      fontFamily: "Bahnschrift", clockFont: "Consolas", cardStyle: "outline",
      style: "ocean", decor: { scheme: "light", particles: "bubbles", amount: 3, mascot: false, cardDecor: true, feedback: "ripple", motion: 3 },
      themes: [
        { id: "theme-own-1", name: "Evening", values: { accent: "#ff8a65", background: "dunes", backgroundMedia: null, backgroundBrightness: 0.8, backgroundTint: 0.5, backgroundDim: 0.3, radius: 22, gap: 12, transparency: 0.78, cardStyle: "solid", style: "cozy", decor: { scheme: "dark" } } },
        { id: "theme-own-2", name: "Work", values: { accent: "#80cbc4", background: "graphite", backgroundBrightness: 0.9, backgroundTint: 0.2, backgroundDim: 0.2, radius: 4, gap: 6, transparency: 1, style: "flat" } },
      ],
      modeThemes: { gaming: "preset:cyber", standby: "theme-own-1" },
      splash: false, audioIsland: false, visualizer: "line", keepCursor: false, hideTaskbar: false, taskbarButton: true,
      displayId: "\\\\.\\DISPLAY2", fullscreen: true,
      weather: { enabled: true, name: "Sampletown", latitude: 50.1, longitude: 10.2, unit: "fahrenheit" },
      dockItems: ["media", "views", "shortcuts", "hardware", "lock", "settings"],
      autoMode: true, autoModeReviewed: true, modeDelay: 9, standbyAfter: 900,
      modeRules: { order: ["media", "gaming", "standby", "development", "discord"], disabled: ["development"], developmentAgents: false, developmentEditors: true, developmentApps: ["demo-ide"], gamingExcluded: ["demo-launcher"], discordVoice: true, discordForeground: false, standbyOled: true, fallback: "standard" },
      gameProcesses: ["demo-game"], games: { favorites: ["steam:1"], hidden: ["steam:2"], renamed: { "steam:3": "Demo Quest" }, launched: { "steam:1": 1766000000000 } },
      dnd: true, sound: true, popupSeconds: 12, notificationSources: ["Hardware", "Home Assistant"],
      columns: 12, orientation: "landscape", evening: { enabled: true, from: 21, to: 6, brightness: 0.5 },
      hotkeys: { enabled: true, bindings: { micMute: "Ctrl+Alt+Shift+M", nextView: "Ctrl+Alt+V" } },
      clock24: false, rateUnit: "mbyte", pingTarget: "192.0.2.1",
      pages: { gamingStats: ["fps", "cpu", "gpu", "cputemp"], gamingLibrary: false, gamingQuick: true, mediaOutput: false, discordTiles: false, standbySeconds: true },
      standby: { template: "custom", background: "gradient", cover: true, drift: true },
      viewBrightness: { gaming: 80, standby: 10 },
      widgetTemplates: [{ id: "tpl-1", name: "Load", custom: { layout: "row", blocks: [{ id: "b1", type: "ring", label: "CPU", source: { kind: "sensor", id: "windows/cpu/load" }, unit: "%", min: 0, max: 100, rules: [{ op: ">", value: "80", color: "#ff9b8f" }] }] } }],
      audioProfiles: [{ id: "ap-headset", name: "Headset", output: { id: "demo-headset", name: "Demo headset" }, apps: [{ name: "demo-player", volume: 0.5 }], mode: "gaming" }],
      discordText: true, discordFavorites: [{ id: "2001", name: "Game night", guildId: "3001", guildName: "Demo server" }],
      claudeLimitsAuto: false, claudeTurnNotices: true, updateMode: "manual", securityHintDismissed: true,
      schema: 9, savedBy: "0.34.0",
      onboarding: { setup: "done", interests: ["gaming", "media"], preset: "balanced", seenVersion: "0.34.0", tour: { done: ["basics", "edit"], dismissed: true },
        toursOffered: ["0.23.0", "0.24.0", "0.25.0", "0.25.1", "0.26.0", "0.26.1", "0.27.0", "0.28.0", "0.29.0", "0.30.0", "0.31.0", "0.34.0"],
        community: { since: 1766000000000, done: true }, remoteOffer: { done: true } },
    },
  };
  return structuredClone(profile) as unknown as Profile;
}

/** The same person one version earlier (0.33.1): no Standby page of its own, no marker for the offered tours, the clocks
 * of before the designs, and the migration state of that time. */
export function profile033(): Profile {
  const p = profile034();
  delete p.settings.standby;
  p.layouts.standby = [{ id: "page-standby", name: "Dashboard", widgets: [
    { id: "s-clock", kind: "clock", x: 0, y: 0, w: 8, h: 6, config: {} }, { id: "s-weather", kind: "weather", x: 8, y: 0, w: 4, h: 3, config: {} }, { id: "s-oled", kind: "oled", x: 8, y: 3, w: 4, h: 3, config: {} },
  ] }];
  p.layouts.standard[0].widgets[0].config = { showSeconds: true, clockStyle: "analog", clockFace: "ring" };
  for (const layout of p.deviceLayouts!) {
    if (layout.standby) layout.standby = { dimNight: true, saver: "clock", saverMinutes: 5, shift: true };
    for (const page of layout.pages ?? []) for (const w of page.widgets) { delete w.config.clockDesign; delete w.config.clockWords; delete w.config.timerRepeat; }
  }
  p.settings.schema = 8;
  p.settings.savedBy = "0.33.1";
  p.settings.onboarding = { ...p.settings.onboarding, seenVersion: "0.33.1" };
  delete p.settings.onboarding.toursOffered;
  return p;
}

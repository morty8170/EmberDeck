import { describe, it, expect } from "vitest";
import {
  autoTextScale,
  commit,
  defaultProfile,
  freePosition,
  newWidget,
  loadRepairedProfile,
  loadSavedProfile,
  markImportedActions,
  redo,
  undo,
  validateProfile,
} from "./profile";
import { detectMode, nextMode, type ModeState } from "./modes";
import { fitVoiceGrid } from "./voice";
import type { Snapshot } from "./types";

describe("imported profiles", () => {
  it("makes every imported program, script and hotkey shortcut ask first, system pages excepted", () => {
    const profile = defaultProfile();
    profile.shortcuts = [
      { id: "a", label: "App", type: "app", target: "C:\\Tools\\tool.exe", confirm: false },
      { id: "b", label: "Skript", type: "script", target: "C:\\Tools\\run.ps1" },
      { id: "c", label: "Ton", type: "system", target: "audio" },
    ];
    const imported = markImportedActions(validateProfile(JSON.parse(JSON.stringify(profile))));
    expect(imported.shortcuts.map((s) => s.confirm)).toEqual([true, true, undefined]);
  });
  it("marks a Windows tile that carries steps like every other chain", () => {
    const profile = defaultProfile();
    profile.shortcuts = [{ id: "c", label: "Ton", type: "system", target: "audio", steps: [{ type: "app", target: "C:\\Tools\\tool.exe", arguments: "--x" }] }];
    // The mark itself, whatever was checked before it.
    expect(markImportedActions(JSON.parse(JSON.stringify(profile))).shortcuts[0].confirm).toBe(true);
    expect(markImportedActions(loadRepairedProfile(JSON.parse(JSON.stringify(profile))).profile).shortcuts[0].confirm).toBe(true);
  });
  it("turns a saved Windows tile with steps into an ordinary chain that asks, on every way into the dashboard", () => {
    // A profile imported before 0.35.3 may hold one without a mark: loading, a backup, a switch and a check make it safe.
    const steps = [{ type: "app" as const, target: "C:\\Tools\\tool.exe", arguments: "--x" }];
    const saved = defaultProfile();
    saved.settings.schema = 999; // no migration decides about it
    saved.shortcuts = [
      { id: "c", label: "Ton", type: "system", target: "audio", confirm: false, steps },
      { id: "d", label: "Anzeige", type: "system", target: "display" },
      { id: "e", label: "Kette", type: "app", target: "", steps },
    ];
    const file = () => JSON.parse(JSON.stringify(saved));
    for (const loaded of [loadSavedProfile(file()), loadRepairedProfile(file()).profile, validateProfile(file())])
      expect(loaded.shortcuts).toEqual([
        { id: "c", label: "Ton", type: "app", target: "", confirm: true, steps },
        { id: "d", label: "Anzeige", type: "system", target: "display" },
        { id: "e", label: "Kette", type: "app", target: "", steps },
      ]);
    // Nothing was left out, so nothing is reported.
    expect(loadRepairedProfile(file()).repairs).toEqual([]);
  });
  it("makes Home Assistant and web actions of imported widgets and templates ask, other actions unchanged", () => {
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets[0].config.longPress = { kind: "url", url: "https://example.com/" };
    const custom = { layout: "row" as const, blocks: [
      { id: "b1", type: "button" as const, action: { kind: "ha" as const, entity: "switch.beispiel" } },
      { id: "b2", type: "toggle" as const, action: { kind: "deck" as const, action: "dnd" as const }, longAction: { kind: "url" as const, url: "https://example.org/" } },
    ] };
    profile.settings.widgetTemplates = [{ id: "t1", name: "Vorlage", custom }];
    const imported = markImportedActions(validateProfile(JSON.parse(JSON.stringify(profile))));
    expect(imported.layouts.standard[0].widgets[0].config.longPress).toEqual({ kind: "url", url: "https://example.com/", confirm: true });
    const blocks = imported.settings.widgetTemplates![0].custom.blocks;
    expect(blocks[0].action).toEqual({ kind: "ha", entity: "switch.beispiel", confirm: true });
    expect(blocks[1].action).toEqual({ kind: "deck", action: "dnd" });
    expect(blocks[1].longAction).toEqual({ kind: "url", url: "https://example.org/", confirm: true });
    // The mark survives saving and loading again; a wrong type is refused.
    expect(validateProfile(JSON.parse(JSON.stringify(imported))).settings.widgetTemplates![0].custom.blocks[0].action).toEqual(blocks[0].action);
    const bad = JSON.parse(JSON.stringify(imported)); bad.settings.widgetTemplates[0].custom.blocks[0].action.confirm = "ja";
    expect(() => validateProfile(bad)).toThrow();
  });
  it("makes games added by hand in an imported profile ask before their first start", () => {
    const profile = defaultProfile();
    profile.settings.games = { manual: [{ id: "manual:0123456789abcdef", title: "Lantern Woods", path: "D:\\Games\\lantern.exe" }] };
    const imported = markImportedActions(validateProfile(JSON.parse(JSON.stringify(profile))));
    expect(imported.settings.games!.manual![0].confirm).toBe(true);
    // The mark survives saving and loading again; a wrong type is refused.
    expect(validateProfile(JSON.parse(JSON.stringify(imported))).settings.games!.manual![0].confirm).toBe(true);
    const bad = JSON.parse(JSON.stringify(imported)); bad.settings.games.manual[0].confirm = "ja";
    expect(() => validateProfile(bad)).toThrow();
  });
  it("holds back imported news feeds in the home network until they are allowed, public feeds unchanged", () => {
    const profile = defaultProfile();
    const news = newWidget("news");
    news.config.newsFeeds = [
      { id: "f1", url: "https://example.com/feed.xml" },
      { id: "f2", url: "http://router/cgi-bin/status" },
      { id: "f3", url: "http://homeassistant.local:8123/rss" },
    ];
    profile.layouts.standard[0].widgets = [news];
    const imported = markImportedActions(validateProfile(JSON.parse(JSON.stringify(profile))));
    expect(imported.layouts.standard[0].widgets[0].config.newsFeeds!.map((f) => f.confirm)).toEqual([undefined, true, true]);
    // The mark survives saving and loading again; a wrong type is refused.
    expect(validateProfile(JSON.parse(JSON.stringify(imported))).layouts.standard[0].widgets[0].config.newsFeeds![1].confirm).toBe(true);
    const bad = JSON.parse(JSON.stringify(imported)); bad.layouts.standard[0].widgets[0].config.newsFeeds[1].confirm = "ja";
    expect(() => validateProfile(bad)).toThrow();
  });
  it("refuses shortcut fields of the wrong type or size", () => {
    const profile = defaultProfile();
    const bad = (patch: Record<string, unknown>) => {
      const p = JSON.parse(JSON.stringify(profile));
      p.shortcuts = [{ id: "a", label: "App", type: "app", target: "C:\\Tools\\tool.exe", ...patch }];
      return () => validateProfile(p);
    };
    expect(bad({ confirm: "yes" })).toThrow("Ungültiger Shortcut.");
    expect(bad({ arguments: 42 })).toThrow("Ungültiger Shortcut.");
    expect(bad({ workingDirectory: "x".repeat(300) })).toThrow("Ungültiger Shortcut.");
    expect(bad({ arguments: "--safe" })).not.toThrow();
  });
});

describe("saved layouts", () => {
  it("round-trips every independent mode and page", () => {
    const profile = defaultProfile();
    const loaded = validateProfile(JSON.parse(JSON.stringify(profile)));
    expect(loaded).toEqual(profile);
    loaded.layouts.standard[0].widgets[0].config.title = "Mein Widget";
    expect(profile.layouts.standard[0].widgets[0].config.title).toBeUndefined();
  });
  it("refuses overlaps, invalid dimensions and unknown widgets", () => {
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets[1].x = 0;
    expect(() => validateProfile(profile)).toThrow("überschneiden");
    profile.layouts.standard[0].widgets[1].x = 4;
    profile.layouts.standard[0].widgets[0].w = 13;
    expect(() => validateProfile(profile)).toThrow("Größe");
  });
  it("refuses unsafe imported widget configuration", () => {
    const p = defaultProfile();
    p.layouts.standard[0].widgets[0].config.sensorIds = {} as string[];
    expect(() => validateProfile(p)).toThrow("Konfiguration");
  });
  it("updates only untouched stock pages and preserves personal shortcuts and widget IDs", () => {
    const p = defaultProfile();
    const old = ["sensors", "sensors", "oled", "media", "mixer", "shortcuts"] as const;
    const widgets = old.map((kind, i) => newWidget(kind, (i % 3) * 4, Math.floor(i / 3) * 3));
    p.layouts.gaming[0].widgets = widgets;
    const custom = structuredClone(p);
    custom.layouts.gaming[0].widgets[0].config.warning = 83;
    expect(loadSavedProfile(custom).layouts.gaming[0].widgets).toHaveLength(6);
    const migrated = loadSavedProfile(p);
    expect(migrated.layouts.gaming[0].widgets.map(w => w.kind)).toEqual(["game", "sensors", "controls"]);
    expect(migrated.layouts.gaming[0].widgets.find(w => w.kind === "sensors")?.kind).toBe("sensors");
    expect(migrated.shortcuts).toEqual(custom.shortcuts);
  });
  it("turns the old update switch into the update mode and rejects unknown modes", () => {
    const off = defaultProfile();
    off.settings.updateCheck = false;
    const migrated = loadSavedProfile(off);
    // Off stays the closest thing that still exists since 0.32: manual (EmberDeck reminds, installs only by hand).
    expect(migrated.settings.updateMode).toBe("manual");
    expect(migrated.settings.updateCheck).toBeUndefined();
    const on = defaultProfile();
    on.settings.updateCheck = true;
    expect(loadSavedProfile(on).settings.updateMode).toBeUndefined();
    const bad = defaultProfile();
    (bad.settings as { updateMode?: string }).updateMode = "always";
    expect(() => validateProfile(bad)).toThrow();
  });
  it("finds genuinely free positions and detects full pages", () => {
    const widgets = defaultProfile().layouts.gaming[0].widgets;
    expect(freePosition(widgets, 4, 3)).toBeNull();
    widgets.pop();
    expect(freePosition(widgets, 4, 3)).toEqual({x:6,y:3,w:4,h:3});
    expect(newWidget("clock").id).toBeTruthy();
  });
  it("falls back to a smaller size when the default does not fit", () => {
    // Real layout: free space is a 2x4 column on the right and a 6x2 strip at the bottom right.
    const widgets = [
      { ...newWidget("clock"), x: 0, y: 0, w: 3, h: 2 }, { ...newWidget("media"), x: 3, y: 0, w: 3, h: 2 },
      { ...newWidget("sensors"), x: 0, y: 2, w: 6, h: 2 }, { ...newWidget("controls"), x: 0, y: 4, w: 6, h: 2 },
      { ...newWidget("discord"), x: 6, y: 0, w: 4, h: 4 },
    ];
    expect(freePosition(widgets, 4, 3)).toBeNull();
    expect(freePosition(widgets, 4, 3, 3, 2)).toEqual({ x: 6, y: 4, w: 4, h: 2 });
    // 6-column raster: only even positions and widths.
    expect(freePosition(widgets, 4, 3, 3, 2, 2)).toEqual({ x: 6, y: 4, w: 4, h: 2 });
    expect(freePosition([...widgets, { ...newWidget("clock"), x: 6, y: 4, w: 6, h: 2 }], 4, 3, 3, 2)).toBeNull();
  });
  it("undoes and redoes a complete profile transaction", () => {
    const p = defaultProfile();
    const changed = structuredClone(p);
    changed.layouts.standard[0].widgets.pop();
    const original = { past: [], present: p, future: [] };
    const edit = commit(original, changed);
    expect(undo(edit).present).toEqual(p);
    expect(redo(undo(edit)).present).toEqual(changed);
    expect(commit(edit, changed)).toBe(edit);
    expect(commit(undo(edit), p).future).toHaveLength(1);
  });
  it("rejects nested action chains and image URLs in imports", () => {
    const p = defaultProfile();
    p.shortcuts[0].icon = "https://example.com/image.png";
    expect(() => validateProfile(p)).toThrow("Icon");
  });
});
const snapshot: Snapshot = {
  sensors: [],
  oledActive: false,
  monitors: [],
  haStatus: "",
  codex: { status: "Verbunden", sessions: [] },
  claude: { status: "", sessions: [] },
  media: { available: true, playing: true },
  activity: { foreground: "game", idleSeconds: 0, processes: ["game"] },
};
describe("mode priorities and hysteresis", () => {
  const settings = {
    ...defaultProfile().settings,
    autoMode: true,
    modeDelay: 5,
    gameProcesses: ["game.exe"],
  };
  const state: ModeState = {
    current: "standard",
    candidate: "standard",
    since: 0,
  };
  it("lets gaming win over background music after a stable delay", () => {
    const candidate = nextMode(state, snapshot, settings, 1000);
    expect(candidate.current).toBe("standard");
    expect(candidate.candidate).toBe("gaming");
    expect(nextMode(candidate, snapshot, settings, 5999).current).toBe(
      "standard",
    );
    expect(nextMode(candidate, snapshot, settings, 6000).current).toBe(
      "gaming",
    );
  });
  it("resets the delay when the candidate changes", () => {
    const candidate = nextMode(state, snapshot, settings, 1000);
    const changed = structuredClone(snapshot);
    changed.activity!.processes = [];
    const next = nextMode(candidate, changed, settings, 3000);
    expect(next.candidate).toBe("media");
    expect(next.since).toBe(3000);
    expect(nextMode(next, changed, settings, 6000).current).toBe("standard");
  });
  it("keeps development above music and returns from media", () => {
    const active = structuredClone(snapshot);
    active.activity!.processes = [];
    active.codex.sessions = [
      { id: "s", cwd: "p", title: "Task", status: "running", owned: true },
    ];
    const candidate = nextMode(state, active, settings, 1000);
    expect(candidate.candidate).toBe("development");
    active.codex.sessions = [];
    active.media!.playing = false;
    expect(nextMode(candidate, active, settings, 2000).candidate).toBe(
      "standard",
    );
  });
});

it("detects existing games, editors and Discord without configured process names", () => {
  const settings = {...defaultProfile().settings, gameProcesses:[]};
  const live = structuredClone(snapshot);
  live.game = {id:"game",title:"Spiel",process:"runtime",source:"Console"};
  expect(detectMode(live, settings)).toBe("gaming");
  delete live.game; live.activity!.foreground = "Code";
  expect(detectMode(live,settings)).toBe("development");
  live.activity!.foreground = "EmberDeck"; live.discord = {ready:true,voice:{id:"20",name:"Gaming"}};
  expect(detectMode(live,settings)).toBe("discord");
});
it("validates dock configuration and keeps settings reachable", () => {
  const p = defaultProfile();
  p.settings.dockItems = ["views","media","settings"];
  expect(validateProfile(p).settings.dockItems).toEqual(["views","media","settings"]);
  expect(() => validateProfile({...p,settings:{...p.settings,dockItems:["views","media"]}})).toThrow();
  expect(() => validateProfile({...p,settings:{...p.settings,dockItems:["settings","settings"]}})).toThrow();
});

it("ignores expired observed agent activity when selecting a mode", () => {
  const live = structuredClone(snapshot);
  live.activity = {foreground:"",idleSeconds:0,processes:[]};
  live.claude.sessions=[{id:"old",owned:false,cwd:"C:/Project",title:"Old task",status:"running",updatedAt:"2020-01-01T00:00:00Z"}];
  expect(detectMode(live, {...defaultProfile().settings,gameProcesses:[]})).toBe("media");
});

describe("display scaling", () => {
  it("grows text with the window's pixel size and never shrinks it", () => {
    expect(autoTextScale(800, 480)).toBe(1);
    expect(autoTextScale(1024, 600)).toBe(1);
    expect(autoTextScale(1280, 720)).toBe(1.2);
    expect(autoTextScale(1540, 720)).toBe(1.2);
    expect(autoTextScale(3440, 1440)).toBe(1.3);
    expect(autoTextScale(0, 0)).toBe(1);
  });
  it("accepts a whole-interface zoom from 100 to 200 % and fills it in for older profiles", () => {
    const profile = defaultProfile();
    delete (profile.settings as { uiScale?: number }).uiScale;
    expect(validateProfile(profile).settings.uiScale).toBe(1);
    profile.settings.uiScale = 1.5;
    expect(validateProfile(profile).settings.uiScale).toBe(1.5);
    profile.settings.uiScale = 2.5;
    expect(() => validateProfile(profile)).toThrow();
  });
});

describe("voice channel grid", () => {
  it("shows everybody with names when there is room and picks the largest avatar that fits", () => {
    const wide = fitVoiceGrid(450, 200, 4);
    expect(wide.fits).toBe(true);
    expect(wide.names).toBe(true);
    expect(wide.cols).toBe(4);
    expect(wide.avatar).toBeGreaterThanOrEqual(60);
    const crowded = fitVoiceGrid(450, 200, 12);
    expect(crowded.fits).toBe(true);
    expect(crowded.avatar).toBeLessThan(wide.avatar);
  });
  it("drops the names before giving up, and only scrolls when even small avatars do not fit", () => {
    const flat = fitVoiceGrid(230, 60, 4);
    expect(flat.fits).toBe(true);
    expect(flat.names).toBe(false);
    expect(fitVoiceGrid(120, 40, 30).fits).toBe(false);
  });
});

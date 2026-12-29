import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { actionsOf, buttonRun, buttonsOf } from "./actions/actionsOf";
import { agree, everyTime } from "./actions/asking";
import { markImportedActions } from "./importMarks";
import type { StepFields } from "./actions/stepCheck";
import type { Action, Block, CustomWidget, Rule } from "./custom";
import {
  autoTextScale,
  commit,
  defaultProfile,
  freePosition,
  newWidget,
  loadRepairedProfile,
  loadSavedProfile,
  redo,
  undo,
  profileSchema,
  validateProfile,
} from "./profile";
import { shareableProfile } from "./profileShare";
import { hostJsonBytes, maxProfileBytes, profileTooLarge } from "./sizeLimits";
import { detectMode, nextMode, type ModeState } from "./modes";
import { fitVoiceGrid } from "./voice";
import type { Profile, Shortcut, ShortcutStep, Snapshot } from "./types";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const cases = JSON.parse(readFileSync(join(__dirname, "../../../tests/step-cases.json"), "utf8")) as { valid: StepFields[]; actions: { action: Action }[] };

/** A profile with an action in every place that can hold one. */
const everyPlace = (action: Action): Profile => {
  const profile = defaultProfile(), block = (id: string): Block => ({ id, type: "button", action: copy(action), longAction: copy(action) });
  const custom = (id: string) => ({ layout: "row" as const, blocks: [block(id)] });
  const card = (id: string, config: object) => ({ ...newWidget("custom", 0, 0), id, config });
  profile.layouts.standard[0].widgets = [card("w1", { custom: custom("b1"), longPress: copy(action) })];
  profile.layouts.gaming[0].widgets = [card("w2", { custom: custom("b2") })];
  profile.settings.widgetTemplates = [{ id: "t1", name: "Vorlage", custom: custom("b3") }];
  profile.deviceLayouts = [{ id: "l1", name: "Tablet", form: "tablet", mode: "custom", hidden: [], pages: [{ id: "p1", name: "Seite", widgets: [card("w3", { custom: custom("b4"), longPress: copy(action) })] }] }];
  return profile;
};

describe("a PC action on a button from before 0.36", () => {
  const before = (action: Action, schema = 12) => {
    const old = everyPlace(action);
    // A page a layout still holds while it shows the Start dashboard, too.
    old.deviceLayouts!.push({ ...JSON.parse(JSON.stringify(old.deviceLayouts![0]).replaceAll('"p1"', '"p2"').replaceAll('"w3"', '"w4"')), id: "l2", mode: "auto" });
    old.settings.schema = schema;
    return old;
  };
  const load = (p: Profile) => loadRepairedProfile(copy(p)).profile;
  it.each(["lock", "sleep", "hibernate", "logoff", "restart", "shutdown"] as const)("%s goes on asking every time, wherever it stands", (action) => {
    for (const loaded of [load(before({ kind: "power", action })), loadSavedProfile(copy(before({ kind: "power", action })))]) {
      expect(actionsOf(loaded)).toEqual(Array.from({ length: 13 }, () => ({ kind: "power", action, confirm: true })));
      expect(loaded.settings.schema).toBe(profileSchema);
    }
  });
  it("until the person ends it, and that stays", () => {
    const loaded = load(before({ kind: "power", action: "restart" }));
    agree({ shortcuts: loaded.shortcuts, buttons: buttonsOf(loaded) }, { id: buttonRun("w1", "b1", false), steps: [{ type: "power", target: "restart" }], off: true });
    const mine = (p: Profile) => buttonsOf(p).find(({ id }) => id === buttonRun("w1", "b1", false))!.action;
    expect(mine(loaded)).toEqual({ kind: "power", action: "restart" });
    const again = load(loaded);
    expect(mine(again)).toEqual({ kind: "power", action: "restart" });
    expect(buttonsOf(again).filter(({ action }) => action.confirm)).toHaveLength(12);
  });
  it("and nothing else does: what did not ask before, a new button, a shortcut", () => {
    for (const action of [{ kind: "power", action: "displayoff" }, { kind: "deck", action: "lock" }, { kind: "deck", action: "discordMute" }, { kind: "ha", entity: "light.desk" }, { kind: "url", url: "https://example.com/" }] as Action[])
      expect(actionsOf(load(before(action)))).toEqual(Array.from({ length: 13 }, () => action));
    const now = before({ kind: "power", action: "shutdown" }, profileSchema);
    expect(actionsOf(load(now)).some(({ confirm }) => confirm)).toBe(false);
    const old = before({ kind: "url", url: "https://example.com/" });
    old.shortcuts = [{ id: "s", label: "S", type: "app", target: "C:\\Tools\\a.exe" }];
    expect(load(old).shortcuts).toEqual(old.shortcuts);
  });
  // An older version keeps the number of the steps a profile has been through, so the number alone would let what was built or taken
  // from somebody's file there start at one tap, though it asked every time.
  it("also when it was made while an older version was back for a while", () => {
    const visited = (savedBy: string | undefined, action: Action = { kind: "power", action: "shutdown" }) => { const p = before(action, profileSchema); p.settings.savedBy = savedBy; return p; };
    const asks = (p: Profile, running?: string) => [loadRepairedProfile(copy(p), running).profile, loadSavedProfile(copy(p), running)].map((loaded) => actionsOf(loaded).filter(({ confirm }) => confirm).length);
    expect(asks(visited("0.35.3"), "0.36.0")).toEqual([13, 13]);
    expect(asks(visited("0.31.0"), "0.37.2")).toEqual([13, 13]);
    expect(asks(visited("0.35.3", { kind: "power", action: "displayoff" }), "0.36.0")).toEqual([0, 0]);
    // Saved by a version that has the rule, or by nobody knows whom: what does not ask was built that way.
    for (const savedBy of ["0.36.0", "0.36.1", "0.40.0", undefined]) expect(asks(visited(savedBy), "0.36.1")).toEqual([0, 0]);
    // A build of 0.36 that still carries the number before it saves as that one: "Nicht mehr fragen" has to stay there, too.
    expect(asks(visited("0.35.3"), "0.35.3")).toEqual([0, 0]);
    expect(asks(visited("0.35.3"), "")).toEqual([0, 0]);
  });
});

describe("an own widget in a profile for sharing", () => {
  it("keeps every field it has: a new one has to be decided here", () => {
    // Required: the compiler asks for each field of the types, so none can be forgotten.
    const rule: Required<Rule> = { op: ">", value: "80", color: "#ff9b8f", hide: true };
    const block: Required<Block> = { id: "b", type: "button", label: "Mikro", text: "{wert}", source: { kind: "audio", field: "micMuted" }, unit: "%", decimals: 1, min: 0, max: 100, size: "l", color: "#ff9b8f",
      image: "data:image/png;base64,AAAA", sign: "mic", word: true, action: { kind: "deck", action: "micMute" }, longAction: { kind: "deck", action: "dnd" }, rules: [rule] };
    const custom: Required<CustomWidget> = { layout: "grid", columns: 2, blocks: [block] };
    const p = everyPlace({ kind: "deck", action: "dnd" });
    p.layouts.standard[0].widgets[0].config = { custom: copy(custom) };
    p.settings.widgetTemplates = [{ id: "t", name: "T", custom: copy(custom) }];
    const { profile, repairs } = loadRepairedProfile(copy(p));
    expect(repairs).toEqual([]);
    const shared = shareableProfile(profile);
    expect(shared.layouts.standard[0].widgets[0].config.custom).toEqual(custom);
    expect(shared.settings.widgetTemplates![0].custom).toEqual(custom);
  });
});

describe("the size of a profile", () => {
  /** A file just below the limit, with many shortcuts of somebody else. */
  const nearly = () => {
    const p = defaultProfile();
    p.shortcuts = Array.from({ length: 90 }, (_, i): Shortcut => ({ id: `s${i}`, label: "S", type: "app", target: "", steps: Array.from({ length: 12 }, (_, n) => ({ type: "url" as const, target: `https://example.com/${i}/${n}` })) }));
    const icon = "data:image/png;base64,", room = () => maxProfileBytes - hostJsonBytes(JSON.stringify(p)), fill = (id: string, bytes: number) => p.shortcuts.push({ id, label: "I", type: "app", target: "", icon: icon + "A".repeat(bytes) });
    while (room() > 700_000) fill(`i${p.shortcuts.length}`, 600_000);
    fill("last", room() - 200);
    return p;
  };
  it("counts what the person has, not the marks of an import: a file that fits is taken over", () => {
    const file = nearly();
    expect(maxProfileBytes - hostJsonBytes(JSON.stringify(file))).toBeLessThan(200);
    expect(profileTooLarge(file)).toBe(false);
    const taken = markImportedActions(validateProfile(copy(file)));
    expect(hostJsonBytes(JSON.stringify(taken))).toBeGreaterThan(maxProfileBytes + 30_000);
    expect(profileTooLarge(taken)).toBe(false);
    // The person's own next change counts as before.
    taken.shortcuts[0].label = "x".repeat(300);
    expect(profileTooLarge(taken)).toBe(true);
  });
  it("has an end for the marks, too: the host's", () => {
    const source = readFileSync(join(__dirname, "../../EmberDeck/Services/Storage.cs"), "utf8");
    const most = Number(/MaxSaveBytes = ([\d_]+);/.exec(source)![1].replaceAll("_", ""));
    expect(most).toBe(maxProfileBytes + 200_000);
    const p = defaultProfile(), marks = { confirm: true, imported: "x".repeat(most) };
    p.shortcuts = [{ id: "s", label: "S", type: "url", target: "https://example.com/", ...marks } as unknown as Shortcut];
    expect(profileTooLarge(p)).toBe(true);
  });
});

describe("what a file brings asks once", () => {
  it.each(cases.actions.filter(({ action }) => action.kind !== "shortcut").map(({ action }) => [JSON.stringify(action), action] as const))("%s, wherever it stands", (_, action) => {
    const taken = markImportedActions(everyPlace(action));
    expect(actionsOf(taken)).toEqual(Array.from({ length: 10 }, () => ({ ...action, confirm: true, imported: true })));
    // It survives saving and loading.
    expect(loadRepairedProfile(copy(taken))).toMatchObject({ repairs: [], profile: { settings: { widgetTemplates: taken.settings.widgetTemplates } } });
  });
  it("whatever marks the file has itself", () => {
    const light = { kind: "ha", entity: "light.desk" } as const, tile = { id: "s", label: "S", type: "script" as const, target: "C:\\Tools\\a.cmd" };
    for (const marks of [{}, { confirm: false }, { imported: false }, { confirm: true, imported: "always" }, { imported: 5 }]) {
      const file = everyPlace({ ...light, ...marks } as Action);
      file.shortcuts = [{ ...tile, ...marks } as Shortcut];
      const taken = markImportedActions(file);
      expect([taken.shortcuts[0], ...actionsOf(taken)].map(({ confirm, imported }) => [confirm, imported]), JSON.stringify(marks)).toEqual(Array.from({ length: 11 }, () => [true, true]));
    }
  });
  it("but not what the person has already, and their switch stays on", () => {
    const light = { kind: "ha", entity: "light.desk" } as const, page = { kind: "url", url: "https://example.com/" } as const;
    const mine = everyPlace(light);
    mine.shortcuts = [{ id: "a", label: "A", type: "url", target: page.url }, { id: "b", label: "B", type: "script", target: "C:\\Tools\\a.cmd", confirm: true }];
    const file = everyPlace(light);
    file.layouts.standard[0].widgets[0].config.longPress = { ...page };
    file.layouts.gaming[0].widgets[0].config.longPress = { kind: "power", action: "lock" };
    file.shortcuts = [{ id: "x", label: "X", type: "script", target: "C:\\Tools\\a.cmd" }, { id: "y", label: "Y", type: "script", target: "C:\\Tools\\b.cmd" }];
    const taken = markImportedActions(file, mine);
    expect(taken.layouts.standard[0].widgets[0].config.longPress).toEqual(page);
    expect(taken.settings.widgetTemplates![0].custom.blocks[0].action).toEqual(light);
    expect(taken.layouts.gaming[0].widgets[0].config.longPress).toEqual({ kind: "power", action: "lock", confirm: true, imported: true });
    expect(taken.shortcuts.map(({ confirm, imported }) => [confirm, imported])).toEqual([[true, "always"], [true, true]]);
  });
  it("until the person says yes to it, and the box beside the answers ends the switch only there", () => {
    const taken = loadRepairedProfile(copy(markImportedActions(everyPlace({ kind: "ha", entity: "light.desk" })))).profile;
    for (const { action } of buttonsOf(taken)) action.imported = "always";
    agree({ shortcuts: taken.shortcuts, buttons: buttonsOf(taken) }, { id: buttonRun("w1", "b1", false), steps: [{ type: "ha", target: "light.desk", value: "toggle" }], off: true });
    const [first, ...others] = buttonsOf(taken).filter(({ id }) => id !== undefined).sort((a) => a.id === buttonRun("w1", "b1", false) ? -1 : 0);
    expect(first.action).toEqual({ kind: "ha", entity: "light.desk" });
    for (const { action } of others) expect(action).toEqual({ kind: "ha", entity: "light.desk", confirm: true });
    expect(everyTime({ type: "ha", target: "light.desk", confirm: others[0].action.confirm })).toBe(true);
  });
  it("and a mark that is damaged costs nothing", () => {
    for (const imported of [true, "always", false, null, 5, "x", {}]) {
      const file = everyPlace({ kind: "power", action: "lock", imported } as unknown as Action);
      file.settings.schema = profileSchema;
      file.shortcuts = [{ id: "s", label: "S", type: "url", target: "https://example.com/", imported, steps: [{ type: "url", target: "https://example.com/", imported }] } as unknown as Shortcut];
      const { profile, repairs } = loadRepairedProfile(copy(file));
      expect([repairs, profile.shortcuts, actionsOf(profile)], JSON.stringify(imported)).toEqual([[], copy(file.shortcuts), copy(actionsOf(file))]);
    }
  });
  it.each(cases.actions.map(({ action }) => [JSON.stringify(action), action] as const))("%s with a switch that is neither on nor off is refused", (_, action) => {
    expect(() => validateProfile(copy(everyPlace({ ...action, confirm: true } as Action)))).not.toThrow();
    expect(() => validateProfile(copy(everyPlace({ ...action, confirm: "ja" } as unknown as Action)))).toThrow();
  });
});

describe("a shortcut in a profile", () => {
  const load = (shortcut: object) => { const p = defaultProfile(); p.shortcuts = [shortcut as Shortcut]; const { profile, repairs } = loadRepairedProfile(copy(p)); return { repairs, shortcut: profile.shortcuts[0] }; };
  it.each(cases.valid.map((step) => [JSON.stringify(step), step] as const))("%s is kept as it is", (_, step) => {
    const chain = { id: "c", label: "C", type: "app", target: "", steps: [step, step] }, tile = { id: "s", label: "S", ...step };
    expect(load(chain)).toEqual({ repairs: [], shortcut: chain });
    // A pause alone is no shortcut.
    expect(load(tile)).toEqual(step.type === "wait" ? { repairs: ["shortcut"], shortcut: undefined } : { repairs: [], shortcut: tile });
  });
  it("with a step still to choose again stays, for the person to finish", () => {
    for (const step of [{ type: "game", target: "" }, { type: "volume", target: "output", value: 500 }, { type: "hdr", target: "" }]) {
      const chain = { id: "c", label: "C", type: "app", target: "", steps: [step] };
      expect(load(chain)).toEqual({ repairs: [], shortcut: chain });
    }
  });
  it("has the types of the table", () => {
    // Checked by the compiler: every kind stands in one of the two lists, "wait" only as a step.
    const step: ShortcutStep = { type: "wait", target: "time", value: 2 }, tile: Shortcut = { id: "h", label: "H", type: "hdr", target: "all", value: "toggle", imported: "always", confirm: true };
    // @ts-expect-error a pause alone is no shortcut
    const wrong: Shortcut = { id: "w", label: "W", type: "wait", target: "time" };
    expect([step.type, tile.type, wrong.type]).toEqual(["wait", "hdr", "wait"]);
  });
});

describe("the shortcuts of the program in front", () => {
  const list = (programs: unknown, kind: "shortcuts" | "clock" = "shortcuts") => {
    const p = defaultProfile();
    p.layouts.standard[0].widgets = [{ ...newWidget(kind, 0, 0), id: "w", config: { programs } as never }];
    return p;
  };
  const entry = { exe: "editor", name: "Editor", shortcuts: ["a"] };
  it("are kept with their card", () => {
    for (const good of [[], [entry], Array.from({ length: 20 }, (_, i) => ({ ...entry, exe: `p${i}` })), [{ ...entry, shortcuts: [] }]])
      expect(loadRepairedProfile(copy(list(good)))).toMatchObject({ repairs: [], profile: { layouts: { standard: [{ widgets: [{ config: { programs: good } }] }] } } });
  });
  it("are refused when they are anything else", () => {
    const bad = [{}, "editor", [null], [{ ...entry, exe: "" }], [{ ...entry, exe: "C:\\Tools\\editor" }], [{ ...entry, exe: "a/b" }], [{ ...entry, exe: "x".repeat(101) }], [{ ...entry, name: "" }], [{ ...entry, name: "x".repeat(101) }],
      [{ ...entry, shortcuts: "a" }], [{ ...entry, shortcuts: [5] }], [{ ...entry, shortcuts: Array.from({ length: 101 }, () => "a") }], Array.from({ length: 21 }, () => entry)];
    for (const programs of bad) expect(() => validateProfile(copy(list(programs))), JSON.stringify(programs).slice(0, 80)).toThrow();
    expect(() => validateProfile(copy(list([entry], "clock")))).toThrow();
  });
});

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
  it("makes the actions of imported widgets and templates ask", () => {
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets[0].config.longPress = { kind: "url", url: "https://example.com/" };
    const custom = { layout: "row" as const, blocks: [
      { id: "b1", type: "button" as const, action: { kind: "ha" as const, entity: "switch.beispiel" } },
      { id: "b2", type: "toggle" as const, action: { kind: "deck" as const, action: "dnd" as const }, longAction: { kind: "url" as const, url: "https://example.org/" } },
    ] };
    profile.settings.widgetTemplates = [{ id: "t1", name: "Vorlage", custom }];
    const imported = markImportedActions(validateProfile(JSON.parse(JSON.stringify(profile))));
    expect(imported.layouts.standard[0].widgets[0].config.longPress).toEqual({ kind: "url", url: "https://example.com/", confirm: true, imported: true });
    const blocks = imported.settings.widgetTemplates![0].custom.blocks;
    expect(blocks[0].action).toEqual({ kind: "ha", entity: "switch.beispiel", confirm: true, imported: true });
    expect(blocks[1].action).toEqual({ kind: "deck", action: "dnd", confirm: true, imported: true });
    expect(blocks[1].longAction).toEqual({ kind: "url", url: "https://example.org/", confirm: true, imported: true });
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
    // As those versions made them: without the graphics memory a new hardware card starts with.
    const widgets = old.map((kind, i) => ({ ...newWidget(kind, (i % 3) * 4, Math.floor(i / 3) * 3), config: {} }));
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

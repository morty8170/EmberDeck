// A profile written by a later version ("0.37") with one value this version does not know in every place that may get new
// ones: a tile of the PC controls, a field, source, block or action of a built widget, a long press, a hotkey action, a kind
// of shortcut or step. Such a value costs only itself and stays in the file: loading, saving, exporting, importing and undo
// keep it as it was (newer.ts). What is broken instead of unknown is repaired as before. What the cards show and do with it:
// newerCards.test.tsx. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { copyPages } from "./devices/customLayout";
import { blockTypes, demandsOf, drawnCustom, newerAction, newerBlock, readSource, ruleOps, sourceNames, usesPing, validCustom, type Block, type Context, type CustomWidget } from "./custom";
import { hotkeyActions } from "./hotkeys";
import { runHotkeyAction, type HotkeyContext } from "./shell/hotkeyActions";
import { actionKinds, newerShortcut, shownTiles } from "./newer";
import { powerActionIds } from "./power";
import { markImportedActions } from "./importMarks";
import { commit, defaultProfile, loadRepairedProfile, loadSavedProfile, newWidget, undo, validateProfile } from "./profile";
import { keepDeviceSettings, shareableProfile } from "./profileShare";
import { checkWidgetImport, linksToShorten, shareableTemplate } from "./widgetShare";
import type { Profile, Shortcut, Widget } from "./types";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const known: Block = { id: "b-ok", type: "button", label: "Mikro", action: { kind: "deck", action: "micMute" } };
/** One block per value a later version may bring; the rest of each is what this version knows. */
const newerBlocks = {
  type: { id: "b", type: "dial", label: "Regler", source: { kind: "audio", field: "volume" }, turn: { step: 5 } },
  sourceKind: { id: "b", type: "value", label: "Akku", source: { kind: "phone", field: "battery", of: "any" } },
  systemField: { id: "b", type: "ring", label: "HDR", source: { kind: "system", field: "hdr" } },
  networkField: { id: "b", type: "value", source: { kind: "network", field: "jitter" } },
  variable: { id: "b", type: "value", source: { kind: "formula", expr: "a / 2", vars: { a: { kind: "system", field: "hdr" } } } },
  actionKind: { id: "b", type: "button", label: "Bild", action: { kind: "capture", what: "screen" } },
  deckAction: { id: "b", type: "button", action: { kind: "deck", action: "hdrToggle" } },
  powerAction: { id: "b", type: "button", action: { kind: "power", action: "hybridSleep" } },
  holdAction: { id: "b", type: "button", action: { kind: "deck", action: "dnd" }, longAction: { kind: "capture" } },
  rule: { id: "b", type: "value", source: { kind: "time", field: "seconds" }, rules: [{ op: ">=", value: "5", hide: true }] },
};
const built = (...blocks: unknown[]) => ({ layout: "row", blocks }) as unknown as CustomWidget;
const place = (id: string, kind: Widget["kind"], x: number, config: unknown): Widget => ({ ...newWidget(kind, x, 0), id, w: 4, h: 3, config: config as Widget["config"] });

const shortcuts = [
  { id: "sc-page", label: "Seite", type: "url", target: "https://example.com/" },
  { id: "sc-kind", label: "Beamen", type: "teleport", target: "all", value: "toggle" },
  { id: "sc-bare", label: "Ohne Ziel", type: "relax" },
  { id: "sc-chain", label: "Abend", type: "app", target: "", confirm: false, steps: [{ type: "url", target: "https://example.com/" }, { type: "wait", target: "time", value: 2 }, { type: "dim" }] },
];
/** What 0.37 saved: every kind of unknown value at once, beside known ones. */
function profile037(): Profile {
  const p = defaultProfile() as Profile;
  p.layouts.standard[0].widgets = [
    place("w-controls", "controls", 0, { controlTiles: ["volume", "hdr", "mic"] }),
    place("w-hold", "clock", 4, { longPress: { kind: "capture", what: "screen" } }),
    place("w-built", "custom", 8, { custom: built(known, ...Object.values(newerBlocks).map((block, i) => ({ ...block, id: `b${i}` }))) }),
  ];
  delete (p.layouts.standard[0] as { fine?: true }).fine;
  p.settings.columns = 12;
  p.settings.widgetTemplates = [{ id: "tpl", name: "Neu", custom: built(newerBlocks.type, { ...known, id: "b-2" }) }];
  p.settings.hotkeys = { enabled: true, bindings: { micMute: "Ctrl+Alt+Shift+M", hdrToggle: "Ctrl+Alt+F9" } as never };
  p.shortcuts = shortcuts as unknown as Shortcut[];
  p.settings.savedBy = "0.37.0";
  return copy(p);
}
/** The parts of a profile that hold unknown values here. */
const parts = (p: Profile) => ({ configs: p.layouts.standard[0].widgets.map((w) => w.config), templates: p.settings.widgetTemplates, hotkeys: p.settings.hotkeys, shortcuts: p.shortcuts });

describe("a profile with values of a later version", () => {
  it("loads without a repair and keeps every value as it was", () => {
    const { profile, repairs } = loadRepairedProfile(profile037());
    expect(repairs).toEqual([]);
    expect(parts(profile)).toEqual(parts(profile037()));
    expect(parts(loadSavedProfile(profile037()))).toEqual(parts(profile037()));
  });

  it("is saved, edited and undone without losing one", () => {
    const loaded = loadRepairedProfile(profile037()).profile;
    expect(parts(validateProfile(copy(loaded)))).toEqual(parts(profile037()));
    const edited = copy(loaded);
    edited.settings.accent = "#123456";
    const history = commit({ past: [], present: loaded, future: [] }, validateProfile(edited));
    expect(parts(history.present)).toEqual(parts(profile037()));
    expect(parts(undo(history).present)).toEqual(parts(profile037()));
  });

  it("keeps them on a page copied to a device's own pages, and there, too", () => {
    const p = loadRepairedProfile(profile037()).profile, pages = copyPages(p.layouts.standard);
    expect(pages[0].widgets.map((w) => w.config)).toEqual(p.layouts.standard[0].widgets.map((w) => w.config));
    p.deviceLayouts = [{ id: "l1", name: "Tablet", form: "tablet", mode: "custom", hidden: [], pages }];
    const { profile, repairs } = loadRepairedProfile(copy(p));
    expect(repairs).toEqual([]);
    expect(profile.deviceLayouts![0].pages).toEqual(pages);
    expect(markImportedActions(profile).deviceLayouts![0].pages![0].widgets[1].config.longPress).toMatchObject({ confirm: true, imported: true });
  });

  it.each(Object.entries(newerBlocks))("keeps a built widget and a template with an unknown %s", (_name, block) => {
    expect(validCustom(built(block))).toBe(true);
    expect(newerBlock(block as unknown as Block)).toBe(true);
  });

  it("comes back whole from a full export and import on this PC, with the marks of an import", () => {
    const { profile, repairs } = loadRepairedProfile(copy(profile037()));
    const merged = markImportedActions(keepDeviceSettings(profile, defaultProfile()).profile);
    expect(repairs).toEqual([]);
    // The hotkeys of an import stay behind as before; everything else is there.
    expect(merged.layouts.standard[0].widgets[0].config).toEqual({ controlTiles: ["volume", "hdr", "mic"] });
    const marks = { confirm: true, imported: true };
    expect(merged.shortcuts.map((s) => [s.id, s.confirm, s.imported])).toEqual([["sc-page", true, true], ["sc-kind", true, true], ["sc-bare", true, true], ["sc-chain", true, true]]);
    expect(merged.shortcuts[3].steps).toEqual(shortcuts[3].steps!.map((step) => ({ ...step, ...marks })));
    expect(merged.layouts.standard[0].widgets[1].config.longPress).toEqual({ kind: "capture", what: "screen", ...marks });
  });
});

describe("what is broken instead of unknown", () => {
  const without = (change: (p: Profile) => void) => { const p = profile037(); change(p); return loadRepairedProfile(p); };
  const config = (p: Profile, i: number) => p.layouts.standard[0].widgets[i].config as unknown as Record<string, unknown>;

  it("in the tiles costs the card as before", () => {
    for (const tiles of [["volume", 5], ["volume", ""], ["hdr", "hdr"], ["volume", "a b"], ["x".repeat(41)], [], Array.from({ length: 41 }, (_, i) => `tile${i}`)])
      expect([tiles, without((p) => { config(p, 0).controlTiles = tiles; }).repairs]).toEqual([tiles, ["widget:controls"]]);
  });

  it("in a long press costs the card as before", () => {
    for (const action of [{ kind: 5 }, { kind: "" }, { kind: "cap ture" }, { kind: "capture", confirm: "no" }, { kind: "url", url: "javascript:alert(1)" }, { kind: "audio", profile: "" }, [], "lock"])
      expect([action, without((p) => { config(p, 1).longPress = action; }).repairs]).toEqual([action, ["widget:clock"]]);
  });

  it("in a built widget costs the widget as before", () => {
    const bad = [{ ...known, type: 5 }, { ...known, type: "" }, { ...known, type: "dial", label: "x".repeat(61) }, { ...known, type: "dial", image: "https://example.com/a.png" }, { ...known, image: null },
      { ...known, source: { kind: "system" } }, { ...known, source: { kind: "phone\u202e" } }, { ...known, source: { kind: "sensor", id: "x".repeat(301) } }, { ...known, action: { kind: "deck", action: 5 } },
      { ...known, action: { kind: "deck", action: "a b" } }, { ...known, rules: [{ op: "", value: "1" }] }, { ...known, rules: [{ op: "x".repeat(13), value: "1" }] }];
    for (const block of bad) expect([block, validCustom(built(block))]).toEqual([block, false]);
    // The limits on count and depth hold for unknown ones, too.
    expect(validCustom(built(...Array.from({ length: 13 }, () => newerBlocks.type)))).toBe(false);
    const deep = (n: number): unknown => (n ? { kind: "formula", expr: "a", vars: { a: deep(n - 1) } } : { kind: "phone" });
    expect([validCustom(built({ ...known, source: deep(2) })), validCustom(built({ ...known, source: deep(3) }))]).toEqual([true, false]);
  });

  it("in the hotkeys resets them as before", () => {
    for (const bindings of [{ hdrToggle: "Ctrl+Alt" }, { hdrToggle: 5 }, { "hdr toggle": "F13" }, { ["x".repeat(41)]: "F13" }, Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`action${i}`, "F13"]))])
      expect(without((p) => { p.settings.hotkeys = { enabled: true, bindings: bindings as never }; }).repairs).toEqual(["setting:hotkeys"]);
  });

  it("in a shortcut costs that shortcut as before", () => {
    const step = { type: "wait", target: "time" };
    const bad = [{ type: "" }, { type: 5 }, { type: "h dr" }, { type: "wait" }, { type: "hdr", target: 5 }, { type: "hdr", target: "x".repeat(2001) }, { type: "hdr", arguments: 5 }, { type: "hdr", confirm: "no" }, { type: "url", target: undefined },
      { steps: [] }, { steps: Array.from({ length: 13 }, () => step) }, { steps: [{ type: 5, target: "" }] }, { steps: [{ ...step, target: 5 }] }, { steps: [{ ...step, steps: [step] }] }, { steps: [{ type: "system", target: "audio" }] }, { steps: [{ type: "url" }] }];
    for (const change of bad) {
      const { profile, repairs } = without((p) => { p.shortcuts = [copy(shortcuts[0]) as Shortcut, { id: "s", label: "S", type: "app", target: "x", ...change } as unknown as Shortcut]; });
      expect([change, repairs, profile.shortcuts.map((s) => s.id)]).toEqual([change, ["shortcut"], ["sc-page"]]);
    }
  });
});

describe("a value of a later version runs and reads nothing", () => {
  it("in a built widget its block is drawn as the calm sentence under its name", () => {
    const custom = built(known, newerBlocks.actionKind, newerBlocks.sourceKind);
    expect(drawnCustom(custom).blocks).toEqual([known,
      ...["Bild", "Akku"].map((label) => ({ id: "b", type: "text", label, color: "var(--muted)", text: "Braucht ein neueres EmberDeck.", newer: true }))]);
    // The known block is the same one, not a copy; the widget itself is not touched.
    expect(drawnCustom(custom).blocks[0]).toBe(custom.blocks[0]);
    expect(custom.blocks[1]).toEqual(newerBlocks.actionKind);
    // A size or arrangement of a later version falls back to the usual one.
    expect(drawnCustom({ layout: "stack", blocks: [{ ...known, size: "xl" }] } as unknown as CustomWidget)).toEqual({ layout: "row", blocks: [{ ...known, size: undefined }] });
    expect(validCustom({ layout: "stack", blocks: [{ ...known, size: "xl" }] })).toBe(true);
  });

  it("no reader starts for it, and a source without a reader is empty", () => {
    const drawn = drawnCustom(built({ ...newerBlocks.type, source: { kind: "network", field: "ping" } }, newerBlocks.networkField));
    expect([demandsOf(drawn), usesPing(drawn)]).toEqual([[], false]);
    expect(readSource({ kind: "phone", field: "battery" } as never, { snapshot: {} } as Context)).toEqual({ value: null, text: null });
  });

  it("names that every object has are unknown, not known", () => {
    for (const name of ["constructor", "toString", "hasOwnProperty"]) {
      expect(newerAction({ kind: name } as never)).toBe(true);
      expect(newerAction({ kind: "deck", action: name } as never)).toBe(true);
      expect(newerBlock({ ...known, source: { kind: name, field: name } } as never)).toBe(true);
      expect(newerBlock({ ...known, type: name } as never)).toBe(true);
      const calls: unknown[] = [], note = (...args: unknown[]) => { calls.push(args); };
      runHotkeyAction(name, { snapshot: {}, profile: defaultProfile(), mode: "standard", run: note, toast: note, update: note, selectMode: note } as unknown as HotkeyContext);
      expect(calls).toEqual([]);
    }
  });

  it("only the tiles of this version are shown, in their order", () => {
    expect(shownTiles({ controlTiles: ["mic", "hdr", "volume"] as never })).toEqual(["mic", "volume"]);
    expect(shownTiles({})).toEqual(["volume", "oled", "mic", "dnd"]);
    expect(shownTiles({ controlTiles: ["hdr"] as never })).toEqual([]);
  });

  it("a shortcut says by its kind or one of its steps that it needs a newer version", () => {
    expect((shortcuts as unknown as Shortcut[]).map(newerShortcut)).toEqual([false, true, true, true]);
  });
});

describe("a widget file with values of a later version", () => {
  const here = { shortcuts: [], audioProfiles: [] };
  const file = (...blocks: unknown[]) => ({ name: "Neu", custom: built(...blocks) });

  it("is described, unknown parts included, and its actions are marked", () => {
    const checked = checkWidgetImport(file(newerBlocks.actionKind, newerBlocks.sourceKind, newerBlocks.systemField), here);
    expect(checked.ok && checked.widget.actions.map(({ kind, newer }) => ({ kind, newer }))).toEqual([{ kind: "capture", newer: true }]);
    expect(checked.ok && checked.widget.sources).toEqual([{ kind: "phone", detail: "battery", newer: true }, { kind: "system", detail: "hdr", newer: true }]);
    const dial = { id: "b", type: "dial", turn: { kind: "ha", entity: "light.desk", confirm: false }, more: [{ press: { kind: "app", target: "x" } }], source: { kind: "phone" } };
    const p = defaultProfile();
    p.settings.widgetTemplates = [{ id: "t", name: "T", custom: built(newerBlocks.holdAction, dial) }];
    // An action a later version keeps in a field of its own is marked, too: that version then asks before it runs.
    const marks = { confirm: true, imported: true };
    expect(markImportedActions(p).settings.widgetTemplates![0].custom.blocks).toEqual([{ ...newerBlocks.holdAction, action: { kind: "deck", action: "dnd", ...marks }, longAction: { kind: "capture", ...marks } },
      { ...dial, turn: { ...dial.turn, ...marks }, more: [{ press: { kind: "app", target: "x", ...marks } }] }]);
  });

  it("gets the mark on every action, wherever a later version keeps one, and on no source", () => {
    const light = { kind: "ha", entity: "light.desk" }, marks = { confirm: true, imported: true }, marked = { ...light, ...marks };
    const parts = (action: object, own: object = {}) => ({
      // A known block, source, action and rule with a further field, and the same in a block of an unknown type.
      double: { id: "b1", type: "button", action: { kind: "deck", action: "dnd", then: action, ...own }, doubleAction: action },
      source: { id: "b2", type: "value", source: { kind: "network", field: "ping", tap: action }, rules: [{ op: ">", value: "5", run: action }] },
      formula: { id: "b3", type: "value", source: { kind: "formula", expr: "a", vars: { a: { kind: "phone", field: "battery", tap: action } } } },
      dial: { id: "b4", type: "dial", source: { kind: "phone", tap: action }, rules: [{ op: ">=", value: "5", run: action }], turn: action },
    });
    const p = defaultProfile();
    p.settings.widgetTemplates = [{ id: "t", name: "T", custom: built(...Object.values(copy(parts(light)))) }];
    p.layouts.standard[0].widgets = [place("w-hold", "clock", 0, { longPress: { kind: "deck", action: "dnd", then: copy(light) } })];
    const done = markImportedActions(p);
    expect(done.settings.widgetTemplates![0].custom.blocks).toEqual(Object.values(parts(marked, marks)));
    expect(done.layouts.standard[0].widgets[0].config.longPress).toEqual({ kind: "deck", action: "dnd", then: marked, ...marks });
  });

  it("is refused for the same dangers as a known one", () => {
    const action = (fields: object) => checkWidgetImport(file({ id: "b", type: "button", action: { kind: "open", ...fields } }), here);
    expect(action({ page: "https://example.com/" }).ok).toBe(true);
    expect(action({ page: "https://bank.example.com@example.org/" })).toMatchObject({ ok: false, reason: expect.stringContaining("Namen oder ein Passwort") });
    expect(action({ pages: ["https://"] })).toMatchObject({ ok: false, reason: expect.stringContaining("ungültig") });
    expect(action({ entity: "light.desk; rm" })).toMatchObject({ ok: false, reason: expect.stringContaining("Entität") });
    expect(action({ name: `Licht${String.fromCharCode(0x202e)}aus` })).toMatchObject({ ok: false, reason: expect.stringContaining("Steuerzeichen") });
    // Only the block's own name and text are words to show; a field of the same name further in may be what is opened.
    for (const key of ["label", "text"]) for (const holder of [{ [key]: "https://bank.example.com@example.org/" }, { step: [{ [key]: "https://bank.example.com@example.org/" }] }])
      expect([key, action(holder)]).toMatchObject([key, { ok: false, reason: expect.stringContaining("Namen oder ein Passwort") }]);
    // A name is only a name, as on a known block.
    expect(checkWidgetImport(file({ ...newerBlocks.type, label: "http: Status" }), here).ok).toBe(true);
    // Nested deeper than anything the builder makes, where nobody would look for it.
    let deep: unknown = `x${String.fromCharCode(0x200b)}`;
    for (let i = 0; i < 14; i++) deep = { deep };
    expect(action({ deep }).ok).toBe(false);
  });

  it("is refused for them in a further field of a known part, too", () => {
    const link = "https://bank.example.com@example.org/", known = { id: "b", type: "button", label: "https://", text: "https://", action: { kind: "deck", action: "dnd" }, rules: [{ op: "=", value: "https://" }] };
    const ok = (block: object, more: object = {}) => checkWidgetImport({ name: "Neu", custom: { ...built(block), ...more } }, here).ok;
    expect(ok(known)).toBe(true);
    expect([ok({ ...known, doubleAction: { kind: "url", url: link } }), ok({ ...known, action: { ...known.action, then: link } }), ok({ ...known, rules: [{ ...known.rules[0], open: link }] }),
      ok({ ...known, source: { kind: "time", field: "date", tap: { kind: "ha", entity: "light.desk; rm" } } }), ok(known, { background: link })]).toEqual([false, false, false, false, false]);
  });

  it("leaves with its web links shortened, wherever they stand, and otherwise whole", () => {
    const custom = built({ id: "b", type: "button", label: "Seite", action: { kind: "open", page: "https://user:pw@example.com/a?token=abc#x", note: "bleibt" } });
    expect(linksToShorten(custom)).toBe(1);
    expect(shareableTemplate("Neu", custom)).toEqual({ shortened: 1, data: { name: "Neu", custom: built({ id: "b", type: "button", label: "Seite", action: { kind: "open", page: "https://example.com/a", note: "bleibt" } }) } });
    const long = "https://user:pw@example.com/a?token=abc#x", short = "https://example.com/a";
    const everywhere = (link: string) => ({ ...built({ id: "b", type: "button", label: long, text: long, action: { kind: "open", text: link, label: link }, rules: [{ op: "=", value: long, open: link }] }, { ...known, doubleAction: { kind: "url", url: link } }), background: link }) as CustomWidget;
    expect(linksToShorten(everywhere(long))).toBe(5);
    expect(shareableTemplate("Neu", everywhere(long))).toEqual({ shortened: 5, data: { name: "Neu", custom: everywhere(short) } });
    expect(shareableTemplate("Neu", built(newerBlocks.type))).toMatchObject({ shortened: 0, data: { custom: built(newerBlocks.type) } });
  });
});

describe("an export for sharing", () => {
  it("leaves out what an unknown value holds, because nobody here knows whether it is personal", () => {
    const secret = "C:\\Users\\<user>\\geheim", p = profile037(), page = p.layouts.standard[0];
    page.widgets[1].config.longPress = { kind: "capture", folder: secret } as never;
    page.widgets[2].config.custom = built({ ...newerBlocks.type, folder: secret }, { ...known, id: "b2", action: { kind: "open", path: secret } }, { ...known, id: "b3", source: { kind: "file", path: secret } },
      { id: "b4", type: "value", source: { kind: "formula", expr: "a", vars: { a: { kind: "file", path: secret } } } }, { ...newerBlocks.deckAction, id: "b5" });
    p.settings.widgetTemplates = [];
    p.shortcuts = [{ id: "s1", label: "Neu", type: "open", target: secret, path: secret, group: "Spiele" }, { id: "s2", label: "Kette", type: "app", target: "", steps: [{ type: "open", path: secret }, { type: "hotkey", target: "F13" }] }] as unknown as Shortcut[];
    const shared = shareableProfile(p);
    expect(JSON.stringify(shared)).not.toContain("geheim");
    // A chain never loses a step, or it would run in part.
    expect(shared.shortcuts).toEqual([{ id: "s1", label: "Neu", type: "open", target: "", group: "Spiele" }, { id: "s2", label: "Kette", type: "app", target: "", steps: [{ type: "open", target: "" }, { type: "hotkey", target: "F13" }] }]);
    expect(shared.layouts.standard[0].widgets[1].config).toEqual({});
    expect(shared.layouts.standard[0].widgets[2].config.custom!.blocks.map((b) => [b.type, b.source, b.action])).toEqual([["dial", { kind: "audio", field: "volume" }, undefined], ["button", undefined, undefined],
      ["button", undefined, known.action], ["value", { kind: "formula", expr: "a", vars: {} }, undefined], ["button", undefined, newerBlocks.deckAction.action]]);
    expect(loadRepairedProfile(copy(shared)).repairs).toEqual([]);
  });

  it("keeps of every action, source, rule and block only what this version knows of it", () => {
    const secret = { path: "C:\\Users\\<user>\\geheim", play: "geheim" };
    const actions: [object, object][] = [[{ kind: "deck", action: "openNote" }, { kind: "deck", action: "openNote" }], [{ kind: "power", action: "hybridSleep", confirm: true }, { kind: "power", action: "hybridSleep", confirm: true }],
      [{ kind: "deck", action: "dnd" }, { kind: "deck", action: "dnd" }], [{ kind: "shortcut", id: "s" }, { kind: "shortcut", id: "s" }], [{ kind: "audio", profile: "a" }, { kind: "audio", profile: "a" }],
      [{ kind: "ha", entity: "light.geheim", confirm: true }, { kind: "ha", entity: "", confirm: true }], [{ kind: "url", url: "https://example.com/a?geheim" }, { kind: "url", url: "https://example.com/a" }]];
    // The last one holds its secret in a field of the same name as another kind's.
    const sources: [object, object][] = [[{ kind: "system", field: "folderSize" }, { kind: "system", field: "folderSize" }], [{ kind: "time", field: "date" }, { kind: "time", field: "date" }], [{ kind: "sensor", id: "windows/cpu/load" }, { kind: "sensor", id: "windows/cpu/load" }],
      [{ kind: "ha", entity: "sensor.geheim" }, { kind: "ha", entity: "" }], [{ kind: "system", field: "folderSize", id: "geheim", expr: "geheim" }, { kind: "system", field: "folderSize" }]];
    const share = (config: object, shortcuts: unknown[] = []) => {
      const p = profile037();
      p.layouts.standard[0].widgets = [place("w", "custom" in config ? "custom" : "clock", 0, config)];
      p.settings.widgetTemplates = [];
      p.shortcuts = shortcuts as Shortcut[];
      const { profile, repairs } = loadRepairedProfile(p);
      expect(repairs).toEqual([]);
      const shared = shareableProfile(profile);
      expect(JSON.stringify(shared)).not.toContain("geheim");
      return shared;
    };
    const blocks = (...list: unknown[]) => share({ custom: { ...built(...list), ...secret } }).layouts.standard[0].widgets[0].config.custom;
    for (const [action, left] of actions) {
      expect(share({ longPress: { ...action, ...secret } }).layouts.standard[0].widgets[0].config).toEqual({ longPress: left });
      expect(blocks({ id: "b", type: "button", action: { ...action, ...secret }, longAction: { ...action, ...secret } })).toEqual(built({ id: "b", type: "button", action: left, longAction: left }));
    }
    for (const [source, left] of sources) {
      const formula = (value: object) => ({ kind: "formula", expr: "a", vars: { a: value } });
      expect(blocks({ id: "b", type: "value", source: { ...source, ...secret } }, { id: "c", type: "value", source: { ...formula({ ...source, ...secret }), ...secret } })).toEqual(built({ id: "b", type: "value", source: left }, { id: "c", type: "value", source: formula(left) }));
    }
    const rules = [{ op: ">=", value: "1", hide: true }, { op: ">", value: "1", color: "#ff9b8f" }];
    expect(blocks({ ...known, rules: rules.map((rule) => ({ ...rule, ...secret })), doubleAction: { kind: "url", url: "https://example.com/geheim" } })).toEqual(built({ ...known, rules }));
    // A shortcut and its steps, too.
    const step = { type: "hotkey", target: "F13" };
    expect(share({}, [{ id: "s", label: "Tasten", ...step, ...secret, steps: [{ ...step, ...secret }] }]).shortcuts).toEqual([{ id: "s", label: "Tasten", ...step, steps: [step] }]);
  });
});

describe("the host's lists of known values (Services/NewerValues.cs)", () => {
  it("are the interface's", () => {
    const source = readFileSync(join(__dirname, "../../EmberDeck/Services/NewerValues.cs"), "utf8");
    const list = (name: string) => [...(new RegExp(`${name} = Names\\(([^)]*)\\)`).exec(source)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
    // The kinds of a shortcut and of a step stand in one table (catalogue.test.ts compares every row).
    expect(source).toContain("!StepTable.KnownKind(name)");
    const table = readFileSync(join(__dirname, "../../EmberDeck/Services/Steps/StepTable.cs"), "utf8");
    expect([...new Set([...table.matchAll(/^\s+new\("(\w+)"/gm)].map((m) => m[1]))].sort()).toEqual([...actionKinds].sort());
    expect(list("BlockTypes")).toEqual([...blockTypes].sort());
    expect(list("DeckActions")).toEqual(Object.keys(hotkeyActions).sort());
    expect(list("PowerActions")).toEqual([...powerActionIds].sort());
    expect(list("RuleOps")).toEqual([...ruleOps].sort());
    const fields = Object.fromEntries([...source.matchAll(/\["(\w+)"\] = (?:Names\(([^)]*)\)|null)/g)].map((m) => [m[1], m[2] ? [...m[2].matchAll(/"([^"]+)"/g)].map((f) => f[1]) : null]));
    expect(fields).toEqual(sourceNames);
    // The word the host puts in place of a block's type for a device is never a real one.
    expect(source).toContain('Placeholder = "newer"');
    expect(blockTypes).not.toContain("newer");
  });
});

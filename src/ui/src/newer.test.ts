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
import { commit, defaultProfile, loadRepairedProfile, loadSavedProfile, markImportedActions, newWidget, undo, validateProfile } from "./profile";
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
  { id: "sc-kind", label: "HDR", type: "hdr", target: "all", value: "toggle" },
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
    expect(markImportedActions(profile).deviceLayouts![0].pages![0].widgets[1].config.longPress).toMatchObject({ confirm: true });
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
    expect(merged.shortcuts.map((s) => [s.id, s.confirm])).toEqual([["sc-page", true], ["sc-kind", true], ["sc-bare", true], ["sc-chain", true]]);
    expect(merged.shortcuts[3].steps).toEqual(shortcuts[3].steps);
    expect(merged.layouts.standard[0].widgets[1].config.longPress).toEqual({ kind: "capture", what: "screen", confirm: true });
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
    const bad = [{ type: "" }, { type: 5 }, { type: "h dr" }, { type: "audio" }, { type: "hdr", target: 5 }, { type: "hdr", target: "x".repeat(2001) }, { type: "hdr", arguments: 5 }, { type: "hdr", confirm: "no" }, { type: "url", target: undefined },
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
      { id: "b", type: "text", label: "Bild", color: "var(--muted)", text: "Braucht ein neueres EmberDeck." }, { id: "b", type: "text", label: "Akku", color: "var(--muted)", text: "Braucht ein neueres EmberDeck." }]);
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
    expect(markImportedActions(p).settings.widgetTemplates![0].custom.blocks).toEqual([{ ...newerBlocks.holdAction, longAction: { kind: "capture", confirm: true } },
      { ...dial, turn: { ...dial.turn, confirm: true }, more: [{ press: { kind: "app", target: "x", confirm: true } }] }]);
  });

  it("is refused for the same dangers as a known one", () => {
    const action = (fields: object) => checkWidgetImport(file({ id: "b", type: "button", action: { kind: "open", ...fields } }), here);
    expect(action({ page: "https://example.com/" }).ok).toBe(true);
    expect(action({ page: "https://bank.example.com@example.org/" })).toMatchObject({ ok: false, reason: expect.stringContaining("Namen oder ein Passwort") });
    expect(action({ pages: ["https://"] })).toMatchObject({ ok: false, reason: expect.stringContaining("ungültig") });
    expect(action({ entity: "light.desk; rm" })).toMatchObject({ ok: false, reason: expect.stringContaining("Entität") });
    expect(action({ name: `Licht${String.fromCharCode(0x202e)}aus` })).toMatchObject({ ok: false, reason: expect.stringContaining("Steuerzeichen") });
    // A name is only a name, as on a known block.
    expect(checkWidgetImport(file({ ...newerBlocks.type, label: "http: Status" }), here).ok).toBe(true);
    // Nested deeper than anything the builder makes, where nobody would look for it.
    let deep: unknown = `x${String.fromCharCode(0x200b)}`;
    for (let i = 0; i < 14; i++) deep = { deep };
    expect(action({ deep }).ok).toBe(false);
  });

  it("leaves with its web links shortened, wherever they stand, and otherwise whole", () => {
    const custom = built({ id: "b", type: "button", label: "Seite", action: { kind: "open", page: "https://user:pw@example.com/a?token=abc#x", note: "bleibt" } });
    expect(linksToShorten(custom)).toBe(1);
    expect(shareableTemplate("Neu", custom)).toEqual({ shortened: 1, data: { name: "Neu", custom: built({ id: "b", type: "button", label: "Seite", action: { kind: "open", page: "https://example.com/a", note: "bleibt" } }) } });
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
});

describe("the host's lists of known values (Services/NewerValues.cs)", () => {
  it("are the interface's", () => {
    const source = readFileSync(join(__dirname, "../../EmberDeck/Services/NewerValues.cs"), "utf8");
    const list = (name: string) => [...(new RegExp(`${name} = Names\\(([^)]*)\\)`).exec(source)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
    expect(list("ActionKinds")).toEqual([...actionKinds].sort());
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

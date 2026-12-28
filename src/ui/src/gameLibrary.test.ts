import { describe, expect, it } from "vitest";
import { applyCorrections, filterGames, groupBySource, manualId, recordLaunch, sortGames, titleKey, validGameSettings, type LibraryEntry } from "./gameLibrary";
import { demandsOf, readSource, validCustom, type Context } from "./custom";
import type { Snapshot } from "./types";

const games: LibraryEntry[] = [
  { id: "steam:1", title: "Lantern Woods™", source: "Steam", lastPlayed: 100 },
  { id: "win:abc", title: "Lantern Woods", source: "Windows", lastPlayed: null },
  { id: "gog:7", title: "Tidewater", source: "GOG", lastPlayed: 300 },
  { id: "epic:x", title: "Orchard Valley", source: "Epic Games", lastPlayed: null },
];

describe("starting a game", () => {
  it("remembers the start and drops the import mark of exactly that game", () => {
    const settings = { manual: [
      { id: "manual:00000000000000aa", title: "Imported", path: "D:\\Games\\a.exe", confirm: true },
      { id: "manual:00000000000000bb", title: "Other", path: "D:\\Games\\b.exe", confirm: true },
    ] };
    const next = recordLaunch(settings, "manual:00000000000000aa", 1000);
    expect(next.launched).toEqual({ "manual:00000000000000aa": 1000 });
    expect(next.manual!.map((m) => m.confirm)).toEqual([undefined, true]);
    expect("confirm" in next.manual![0]).toBe(false);
    expect(settings.manual[0].confirm).toBe(true); // the input stays as it was
    expect(validGameSettings(next)).toBe(true);
  });
});

describe("game library corrections", () => {
  it("merges the same game from two sources and keeps the launcher entry", () => {
    const list = applyCorrections(games, undefined);
    expect(list.map((g) => g.id).sort()).toEqual(["epic:x", "gog:7", "steam:1"]);
    expect(titleKey("DOOM Eternal™") === titleKey("Doom Eternal")).toBe(true);
  });
  it("keeps sibling titles and games of the same source apart", () => {
    expect(titleKey("Dark Souls") === titleKey("Dark Souls Remastered")).toBe(false);
    const list = applyCorrections([
      { id: "steam:1", title: "Age of Empires II", source: "Steam" },
      { id: "steam:2", title: "Age of Empires II: Definitive Edition", source: "Steam" },
      // Same title twice in one launcher (two different ids): both stay.
      { id: "steam:3", title: "Twin Peaks", source: "Steam" },
      { id: "steam:4", title: "Twin Peaks", source: "Steam" },
      // The same game from a launcher and from Windows is still merged once.
      { id: "win:3", title: "Twin Peaks™", source: "Windows" },
    ], undefined);
    expect(list.map((g) => g.id).sort()).toEqual(["steam:1", "steam:2", "steam:3", "steam:4"]);
  });
  it("applies own names, hidden games and starts from EmberDeck", () => {
    const list = applyCorrections(games, { renamed: { "epic:x": "Obstgarten" }, hidden: ["gog:7"], launched: { "epic:x": 5_000_000 } });
    expect(list.find((g) => g.id === "epic:x")).toMatchObject({ title: "Obstgarten", lastPlayed: 5000 });
    expect(list.some((g) => g.id === "gog:7")).toBe(false);
    expect(applyCorrections(games, { hidden: ["gog:7"] }, true).some((g) => g.id === "gog:7")).toBe(true);
  });
  it("sorts favourites first, filters and groups", () => {
    const list = applyCorrections(games, undefined);
    expect(sortGames(list, "recent", ["epic:x"]).map((g) => g.id)).toEqual(["epic:x", "gog:7", "steam:1"]);
    expect(sortGames(list, "name").map((g) => g.title)).toEqual(["Lantern Woods™", "Orchard Valley", "Tidewater"]);
    expect(filterGames(list, "tide", "all").map((g) => g.id)).toEqual(["gog:7"]);
    expect(filterGames(list, "", "favorites", ["steam:1"]).map((g) => g.id)).toEqual(["steam:1"]);
    expect(groupBySource(list).map(([source]) => source)).toEqual(["Epic Games", "GOG", "Steam"]);
  });
  it("validates the stored settings", () => {
    expect(validGameSettings({ favorites: ["steam:1"], manual: [{ id: manualId("D:\\Games\\a.exe"), title: "A", path: "D:\\Games\\a.exe" }] })).toBe(true);
    expect(validGameSettings({ manual: [{ id: "manual:00", title: "A", path: "\\\\server\\a.exe" }] })).toBe(false);
    expect(validGameSettings({ manual: [{ id: manualId("C:\\a.bat"), title: "A", path: "C:\\a.bat" }] })).toBe(false);
    expect(validGameSettings({ renamed: { "steam:1": "" } })).toBe(false);
    expect(validGameSettings([])).toBe(false);
    expect(manualId("C:\\A.exe")).toBe(manualId("c:\\a.exe"));
  });
});

describe("widget builder system values", () => {
  const snapshot = {
    sensors: [], oledActive: false, monitors: [], haStatus: "", codex: { status: "", sessions: [] }, claude: { status: "", sessions: [] },
    storage: { at: 0, drives: [{ letter: "C:", label: "", format: "NTFS", total: 1000, free: 250, media: "ssd", ready: true }] },
    batteries: { at: 0, unsupported: [], devices: [
      { id: "a", name: "Maus", type: "mouse", connection: "receiver", level: 40, charging: false, connected: true, source: "x" },
      { id: "b", name: "Pad", type: "controller", connection: "wireless", level: 12, charging: false, connected: false, source: "x" },
    ] },
    powerPlan: { active: "p1", plans: [{ id: "p1", name: "Ausbalanciert" }] },
  } as unknown as Snapshot;
  const ctx: Context = { snapshot, notifications: [], pending: 0, dnd: false, now: new Date() };
  it("shows Home Assistant states only while it is connected", () => {
    const haControls = [{ id: "switch.fan", name: "Fan", state: "on", domain: "switch" }];
    const connected = { ...ctx, snapshot: { ...snapshot, haStatus: "Verbunden", haControls } as unknown as Snapshot };
    expect(readSource({ kind: "ha", entity: "switch.fan" }, connected).value).toBe(1);
    const down = { ...ctx, snapshot: { ...snapshot, haStatus: "Verbindung zu Home Assistant unterbrochen.", haControls } as unknown as Snapshot };
    expect(readSource({ kind: "ha", entity: "switch.fan" }, down).value).toBeNull();
  });
  it("reads drives, batteries and the power plan", () => {
    expect(readSource({ kind: "system", field: "storageUsed" }, ctx).value).toBe(75);
    expect(readSource({ kind: "system", field: "battery" }, ctx).value).toBe(40);
    expect(readSource({ kind: "system", field: "powerPlan" }, ctx).text).toBe("Ausbalanciert");
    expect(readSource({ kind: "system", field: "sleepLeft" }, ctx).value).toBeNull();
  });
  it("asks the host only for what the widget shows", () => {
    const custom = { layout: "row" as const, blocks: [{ id: "x", type: "value" as const, source: { kind: "formula" as const, expr: "a", vars: { a: { kind: "system" as const, field: "battery" as const } } } }] };
    expect(validCustom(custom)).toBe(true);
    expect(demandsOf(custom)).toEqual(["batteries"]);
    // Network values are only read while something shows them, so a built widget with a rate asks for them.
    const rate = { layout: "row" as const, blocks: [{ id: "n", type: "value" as const, source: { kind: "network" as const, field: "down" as const } }] };
    expect(demandsOf(rate)).toEqual(["network"]);
    expect(validCustom({ layout: "row", blocks: [{ id: "x", type: "value", source: { kind: "system", field: "not a name" } }] })).toBe(false);
  });
});

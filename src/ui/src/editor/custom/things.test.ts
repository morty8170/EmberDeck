// Everything an own widget can show or do is on the shelf, and everyday words find it.
import { afterEach, describe, expect, it } from "vitest";
import { formatReading, isOnOffSource, readSource, sourceNames, validCustom, type Action, type Block, type Context } from "../../custom";
import { hotkeyActions } from "../../hotkeys";
import { setLanguage } from "../../i18n";
import { powerActionIds } from "../../power";
import { emptySnapshot } from "../../snapshotStore";
import type { Sensor, Snapshot } from "../../types";
import { signNames } from "../signNames";
import { signs } from "../signs";
import { boardsOf, findThings, sameAction, thingsOf, type Shop, type Thing } from "./things";
import { readyMade } from "./widgetDraft";

const sensor = (id: string, name: string, group: string, kind: string, unit: string, value: number | null): Sensor => ({ id, name, group, kind, unit, value }) as Sensor;
const sensors = [sensor("windows/cpu/load", "CPU Total", "CPU", "Load", "%", 23), sensor("windows/ram/load", "RAM", "RAM", "Load", "%", 47),
  sensor("/gpu-demo/0/load/0", "GPU Core", "Demo GPU", "Load", "%", 38), sensor("/gpu-demo/0/temperature/0", "GPU Core", "Demo GPU", "Temperature", "°C", 54),
  sensor("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "Demo CPU", "Temperature", "°C", 51), sensor("/lpc/demo/fan/0", "Fan #1", "Mainboard", "Fan", "RPM", 1170), sensor("/lpc/demo/voltage/0", "Vcore", "Mainboard", "Voltage", "V", 1.2)];
const full: Snapshot = { ...emptySnapshot, sensors, haStatus: "Verbunden", discord: { ready: true } } as Snapshot;
const shop = (over: Partial<Shop> = {}): Shop => ({ snapshot: full, shortcuts: [{ id: "s1", label: "Editor", type: "app", target: "C:\\Demo\\editor.exe" }], audioProfiles: [{ id: "a1", name: "Headset" }],
  ha: [{ id: "light.demo", domain: "light", state: "on", name: "Lampe" }, { id: "climate.demo", domain: "climate", state: "heat", name: "Heizung" }], ...over });
it("a thermostat is a value to show, never a button: nothing could switch it with one", () => {
  const own = all(shop()).filter((thing) => thing.name === "Heizung").map((thing) => thing.make());
  expect(own.map(({ type, source, action }) => [type, source, action])).toEqual([["value", { kind: "ha", entity: "climate.demo" }, undefined]]);
});
const all = (s = shop()) => thingsOf(s);
const names = (list: readonly Thing[]) => list.map((thing) => thing.name);
const find = (query: string, s = shop()) => findThings(all(s), query);
afterEach(() => setLanguage("de"));

describe("the shelf of an own widget", () => {
  it("has every value there is", () => {
    const shown = new Set(all().flatMap((thing) => { const { source } = thing.make(); return source ? ["field" in source ? `${source.kind}.${source.field}` : source.kind] : []; }));
    const wanted = Object.entries(sourceNames).flatMap(([kind, fields]) => fields?.map((field) => `${kind}.${field}`) ?? [kind]);
    expect(wanted.filter((name) => !shown.has(name))).toEqual([]);
    // Every sensor the PC reports, the named ones and the rest.
    const ids = all().flatMap((thing) => { const { source } = thing.make(); return source?.kind === "sensor" ? [source.id] : []; });
    expect(new Set(ids)).toEqual(new Set(sensors.map((s) => s.id)));
    expect(ids).toHaveLength(new Set(ids).size);
  });
  it("has every action there is", () => {
    const actions = all().flatMap((thing) => thing.make().action ?? []), has = (action: Action) => actions.some((a) => sameAction(a, action));
    expect(Object.keys(hotkeyActions).filter((action) => !has({ kind: "deck", action } as Action))).toEqual([]);
    expect(powerActionIds.filter((action) => !has({ kind: "power", action }))).toEqual([]);
    expect([has({ kind: "shortcut", id: "s1" }), has({ kind: "audio", profile: "a1" }), has({ kind: "ha", entity: "light.demo" })]).toEqual([true, true, true]);
  });
  it("makes parts the profile takes, complete from the first moment", () => {
    for (const thing of all()) {
      const block: Block = { id: "x", ...thing.make() };
      expect(validCustom({ layout: "row", blocks: [block] }), thing.id).toBe(true);
      if (block.type === "button" || block.type === "toggle") expect(block.action, thing.id).toBeTruthy();
      if (block.sign) expect(Object.keys(signs), thing.id).toContain(block.sign);
      expect(block.label?.length ?? 0, thing.id).toBeLessThanOrEqual(60);
    }
  });
  it("gives everything an id of its own, so a tap takes what stands on the tile", () => {
    const ids = all().map((thing) => thing.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
  it("says every state that is only on or off, and who speaks, in words", () => {
    const talk = { ...full, media: { available: true, playing: true }, audio: { devices: [{ id: "m", name: "Mic", flow: "Capture", active: true, volume: 1, mute: false }], sessions: [] },
      discord: { ready: true, audio: { mute: true }, voice: { name: "Demo", voice_states: [{ user: { id: "1", username: "max" } }] } }, discordSpeaking: ["1"] } as unknown as Snapshot;
    const ctx: Context = { snapshot: talk, notifications: [], pending: 0, dnd: false, now: new Date(0) }, shown: Record<string, string> = {};
    for (const thing of all()) { const made = thing.make(), { source } = made; if (made.type === "value" && (isOnOffSource(source) || thing.id === "discord:speaking")) shown[thing.id] = formatReading(made, readSource(source, ctx)); }
    expect(shown).toEqual({ "media:playing": "Läuft", "audio:micMuted": "An", "state:dnd": "Aus", "discord:muted": "Stumm", "discord:speaking": "max" });
  });
  it("never shows two things with the same name on one board", () => {
    for (const area of ["pc", "net", "music", "time", "buttons"] as const) for (const board of boardsOf(all(), area)) {
      const shown = board.things.map((thing) => `${thing.name}|${thing.line ?? ""}`);
      expect(new Set(shown).size, `${area} ${board.title}`).toBe(shown.length);
    }
  });
  it("offers Home Assistant and Discord only once they are set up", () => {
    const bare = shop({ snapshot: { ...full, haStatus: "Nicht eingerichtet", discord: undefined } as Snapshot, ha: [] }), ids = all(bare).map((thing) => thing.id);
    expect(ids.filter((id) => /^(ha|discord)/.test(id))).toEqual([]);
    expect(all().filter((thing) => /^(ha|discord)/.test(thing.id)).length).toBeGreaterThan(4);
  });
  it("leaves a named sensor out that this PC does not have", () => {
    const poor = shop({ snapshot: { ...full, sensors: sensors.slice(0, 2) } as Snapshot });
    expect(names(all(poor))).not.toContain("Prozessor-Temperatur");
    expect(names(all(poor))).toContain("Prozessor");
  });
});

describe("the search", () => {
  it.each([["wlan", "Ping"], ["cpu", "Prozessor"], ["ram", "Arbeitsspeicher"], ["temperatur", "Prozessor-Temperatur"], ["heiß", "Grafik-Temperatur"], ["lied", "Lied"], ["song", "Lied"], ["lauter", "Lautstärke"], ["uhr", "Uhrzeit"],
    ["herunterfahren", "Herunterfahren"], ["ausschalten", "Herunterfahren"], ["neustart", "Neu starten"], ["sperren", "Sperren"], ["festplatte", "Laufwerk belegt"], ["akku", "Niedrigster Akku"], ["mute", "Mikro stumm"], ["fps", "FPS"], ["timer", "Sleep-Timer"],
    ["internetseite", "Webseite öffnen"], ["foto", "Bild"], ["rechnen", "Selbst ausrechnen"], ["lüfter", "Fan #1"]])("finds „%s“", (query, name) => {
    expect(names(find(query)).slice(0, 6)).toContain(name);
  });
  it("matches at the start of a word only, so nothing far away comes up", () => {
    expect(names(find("warten"))).not.toContain("Karten");
    expect(names(find("ram"))).not.toContain("Programme");
    expect(find("xyzzyq")).toEqual([]);
  });
  it("needs every word, and forgives a slip in a longer one", () => {
    expect(names(find("grafik temp"))).toEqual(["Grafik-Temperatur"]);
    expect(names(find("temperatr"))).toContain("Prozessor-Temperatur");
  });
  it("knows English words in both languages", () => {
    expect(names(find("weekday"))).toContain("Wochentag");
    setLanguage("en");
    expect(names(findThings(all(), "weekday"))).toContain("Weekday");
    expect(names(findThings(all(), "shut down"))).toContain("Shut down");
  });
});

describe("ready-made widgets", () => {
  it("are complete, and leave out what this PC does not have", () => {
    const made = readyMade(shop());
    expect(made.map((m) => m.name)).toEqual(["Mein PC", "Wird er zu heiß?", "Internet", "Beim Spielen", "Musik", "Heute", "Laufwerke und Akkus", "Im Gespräch"]);
    for (const { name, custom } of made) {
      expect(validCustom(custom), name).toBe(true);
      expect(custom.blocks.length, name).toBeGreaterThanOrEqual(2);
      expect(new Set(custom.blocks.map((b) => b.id)).size, name).toBe(custom.blocks.length);
    }
    const poor = readyMade(shop({ snapshot: { ...full, sensors: sensors.slice(0, 2), discord: undefined } as Snapshot }));
    expect(poor.map((m) => m.name)).not.toContain("Wird er zu heiß?");
    expect(poor.map((m) => m.name)).not.toContain("Im Gespräch");
    expect(poor.find((m) => m.name === "Mein PC")!.custom.blocks.map((b) => b.label)).toEqual(["Prozessor", "RAM", "Download"]);
  });
  it("give every button a symbol of its own", () => {
    for (const { name, custom } of readyMade(shop())) {
      const signs = custom.blocks.filter((b) => b.type === "button").map((b) => b.sign);
      expect(new Set(signs).size, name).toBe(signs.length);
      expect(signs.every(Boolean), name).toBe(true);
    }
  });
});

it("two ways to the same thing are one: locking and the screens", () => {
  expect(sameAction({ kind: "deck", action: "lock" }, { kind: "power", action: "lock" })).toBe(true);
  expect(sameAction({ kind: "deck", action: "displayOff" }, { kind: "power", action: "displayoff" })).toBe(true);
  expect(sameAction({ kind: "deck", action: "dnd" }, { kind: "power", action: "lock" })).toBe(false);
  expect(sameAction({ kind: "ha", entity: "light.a", confirm: true }, { kind: "ha", entity: "light.a" })).toBe(true);
});
it("every symbol has a name", () => { expect(Object.keys(signNames)).toEqual(Object.keys(signs)); });

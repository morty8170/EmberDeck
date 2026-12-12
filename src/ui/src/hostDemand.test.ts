// Host data only as far as the interface needs it: which readers a built widget asks for, how often the hardware card
// takes new values, and the checked fields that tell how old the sensor values are.
import { describe, expect, it } from "vitest";
import { demandsOf, type CustomWidget } from "./custom";
import { sensorDisplayDue, sensorDisplaySeconds, sensorDisplaySteps } from "./sensorDisplay";
import { applyDelta, emptySnapshot, normalizeSnapshot, setContractWarning } from "./snapshotStore";
import { discordForAutoMode, haEntitiesInUse } from "./hostInterest";
import { newWidget } from "./profile";
import { defaultProfile } from "./profile";

const built = (...sources: NonNullable<CustomWidget["blocks"][number]["source"]>[]): CustomWidget =>
  ({ layout: "row", blocks: sources.map((source, i) => ({ id: `b${i}`, type: "value" as const, source })) });

describe("demand of built widgets", () => {
  it("asks for every update of the sensors only when a block shows a sensor, also inside a formula", () => {
    expect(demandsOf(built({ kind: "sensor", id: "windows/cpu/load" }))).toEqual(["sensors"]);
    expect(demandsOf(built({ kind: "formula", expr: "a", vars: { a: { kind: "sensor", id: "windows/ram/load" } } }))).toEqual(["sensors"]);
    expect(demandsOf(built({ kind: "time", field: "time" }))).toEqual([]);
  });

  it("keeps Discord checked only when a block shows Discord values", () => {
    expect(demandsOf(built({ kind: "discord", field: "members" }))).toEqual(["discord"]);
    expect(demandsOf(built({ kind: "media", field: "title" }))).toEqual([]);
  });
});

describe("Discord for the automatic views", () => {
  it("keeps Discord checked only while the automatic Discord view can apply", () => {
    const settings = structuredClone(defaultProfile().settings);
    settings.autoMode = true;
    expect(discordForAutoMode(settings)).toBe(true);
    settings.modeRules = { ...settings.modeRules, discordVoice: false } as typeof settings.modeRules;
    expect(discordForAutoMode(settings)).toBe(false);
    settings.modeRules = { ...settings.modeRules, discordVoice: true, disabled: ["discord"] } as typeof settings.modeRules;
    expect(discordForAutoMode(settings)).toBe(false);
    settings.modeRules = { ...settings.modeRules, disabled: [] } as typeof settings.modeRules;
    settings.autoMode = false;
    expect(discordForAutoMode(settings)).toBe(false);
  });
});

describe("Home Assistant entities in use", () => {
  it("collects home switches and built widget values on every view, also inside formulas, sorted and once", () => {
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets.push({ ...newWidget("homecontrols"), config: { haEntities: ["switch.fan", "light.desk"] } });
    const formula = { kind: "formula" as const, expr: "a", vars: { a: { kind: "ha" as const, entity: "sensor.power" } } };
    profile.layouts.gaming[0].widgets.push({ ...newWidget("custom"), config: { custom: { layout: "row", blocks: [
      { id: "x", type: "value", source: formula }, { id: "y", type: "toggle", source: { kind: "ha", entity: "light.desk" } },
    ] } } });
    expect(haEntitiesInUse(profile)).toEqual(["light.desk", "sensor.power", "switch.fan"]);
    expect(haEntitiesInUse(defaultProfile())).toEqual([]);
  });
});

describe("display interval of the hardware card", () => {
  it("offers only multiples of the 2-second update", () => {
    expect([...sensorDisplaySteps]).toEqual([2, 4, 6, 10]);
  });

  it("maps older stored values to the nearest step", () => {
    expect(sensorDisplaySeconds(undefined)).toBe(2);
    expect(sensorDisplaySeconds(3)).toBe(2);   // until now 3 s meant every 4 s anyway
    expect(sensorDisplaySeconds(5)).toBe(4);
    expect(sensorDisplaySeconds(60)).toBe(10);
    expect(sensorDisplaySeconds(Number.NaN)).toBe(2);
  });

  it("takes every second update at 4 s although updates arrive a little early", () => {
    expect(sensorDisplayDue(1990, 4)).toBe(false);
    expect(sensorDisplayDue(3980, 4)).toBe(true);  // before: 3980 < 4000 skipped it, so "4 s" became 6 s
    expect(sensorDisplayDue(1990, 2)).toBe(true);
    expect(sensorDisplayDue(Date.now(), undefined)).toBe(true); // first values at once
  });
});

describe("age of the sensor values", () => {
  it("passes the reading time and the stale mark, and drops them with a wrong type", () => {
    const warnings: string[] = [];
    setContractWarning((key) => warnings.push(key));
    const snapshot = normalizeSnapshot({ ...emptySnapshot, sensorsAt: 1_765_540_800_000, sensorsStale: true });
    expect(snapshot.sensorsAt).toBe(1_765_540_800_000);
    expect(snapshot.sensorsStale).toBe(true);
    const broken = applyDelta(snapshot, { sensorsAt: "gestern", sensorsStale: "ja" });
    expect(broken.sensorsAt).toBeUndefined();
    expect(broken.sensorsStale).toBeUndefined();
    expect(warnings).toEqual(["sensorsAt", "sensorsStale"]);
    setContractWarning(() => undefined);
  });
});

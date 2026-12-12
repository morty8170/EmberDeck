import { describe, expect, it, vi } from "vitest";
import { applyDelta, applyPatch, createSnapshotStore, memoSelection, normalizeSnapshot, pickKeys, setContractWarning, shallowEqual } from "./snapshotStore";
import { sameCardSensors } from "./hardware";
import type { Sensor, Snapshot } from "./types";

const sensor = (id: string, value: number | null, kind = "Load", unit = "%"): Sensor => ({ id, name: id, group: "PC", kind, unit, value });
const base = (): Snapshot => ({
  sensors: [sensor("windows/cpu/load", 10), sensor("windows/ram/load", 40), sensor("/nvme/0/load/0", 5)],
  oledActive: false,
  monitors: [],
  haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] },
  claude: { status: "Nicht verbunden", sessions: [] },
  time: "2026-12-12T10:00:00Z",
  media: { available: true, playing: true, title: "Demo", artist: "Demo" } as Snapshot["media"],
});

describe("snapshot store: a host update renders only what changed", () => {
  it("keeps the objects of keys an update does not carry", () => {
    const before = base();
    const after = applyDelta(before, { time: "2026-12-12T10:00:02Z" });
    expect(after).not.toBe(before);
    expect(after.time).toBe("2026-12-12T10:00:02Z");
    expect(after.media).toBe(before.media);
    expect(after.sensors).toBe(before.sensors);
  });

  it("removes keys sent as null but keeps the lists every view reads", () => {
    const after = applyDelta({ ...base(), game: { id: "steam:1", title: "Demo" } as unknown as Snapshot["game"] }, { game: null, sensors: null, monitors: null });
    expect("game" in after).toBe(false);
    expect(after.sensors).toEqual([]);
    expect(after.monitors).toEqual([]);
    expect(applyPatch(after, { oledActive: true }).oledActive).toBe(true);
  });

  it("a time-only update leaves the media selection (and so the media widget) untouched", () => {
    const store = createSnapshotStore(base());
    const select = memoSelection(store.get, (s) => s.media, Object.is);
    const first = select();
    store.set(applyDelta(store.get(), { time: "2026-12-12T10:00:02Z" }));
    expect(select()).toBe(first);
    store.set(applyDelta(store.get(), { media: { ...first!, playing: false } }));
    expect(select()).not.toBe(first);
  });

  it("a selection of several keys stays the same object while none of them changes", () => {
    const store = createSnapshotStore(base());
    const keys = ["media", "oledActive"] as const;
    const select = memoSelection(store.get, (s) => pickKeys(s, keys), shallowEqual);
    const first = select();
    store.set(applyDelta(store.get(), { time: "x", sensors: [sensor("windows/cpu/load", 99)] }));
    expect(select()).toBe(first);
    store.set(applyDelta(store.get(), { oledActive: true }));
    expect(select()).not.toBe(first);
    expect(select().oledActive).toBe(true);
  });

  it("keeps the value a component rendered when its selector is a new function", () => {
    const store = createSnapshotStore(base());
    const rendered = { value: pickKeys(store.get(), ["media"] as const) };
    store.set(applyDelta(store.get(), { time: "later" }));
    const select = memoSelection(store.get, (s) => pickKeys(s, ["media"] as const), shallowEqual, rendered);
    expect(select()).toBe(rendered.value);
  });

  it("tells every listener about a new snapshot, even when one of them throws", () => {
    const onError = vi.fn();
    const store = createSnapshotStore(base(), onError);
    const seen: string[] = [];
    store.subscribe(() => { throw new Error("listener failed"); });
    const stop = store.subscribe(() => seen.push(store.get().time ?? ""));
    store.set(applyDelta(store.get(), { time: "a" }));
    stop();
    store.set(applyDelta(store.get(), { time: "b" }));
    store.set(store.get());
    expect(seen).toEqual(["a"]);
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("shallowEqual compares keys and values, not the objects", () => {
    expect(shallowEqual({ a: 1, b: "x" }, { a: 1, b: "x" })).toBe(true);
    expect(shallowEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(shallowEqual({ a: [] }, { a: [] })).toBe(false);
    expect(shallowEqual(null, null)).toBe(true);
  });
});

describe("host data with an unexpected shape (contract check)", () => {
  it("replaces wrong types of the fields every view reads and leaves out wrong optional ones", () => {
    const warnings: string[] = [];
    setContractWarning((key) => warnings.push(key));
    const s = normalizeSnapshot({ sensors: "broken", monitors: null, oledActive: 1, codex: { status: "x" }, media: "playing", time: 5, extra: { kept: true } } as never);
    expect(s.sensors).toEqual([]);
    expect(s.monitors).toEqual([]);
    expect(s.oledActive).toBe(false);
    expect(s.codex).toEqual({ status: "Nicht verbunden", sessions: [] });
    expect("media" in s).toBe(false);
    expect("time" in s).toBe(false);
    expect((s as unknown as { extra: unknown }).extra).toEqual({ kept: true });
    expect(warnings.sort()).toEqual(["codex", "media", "oledActive", "sensors", "time"]);
  });
  it("keeps updates with wrong types from emptying the interface", () => {
    setContractWarning(() => undefined);
    const before = normalizeSnapshot(base());
    const after = applyDelta(before, { sensors: { not: "a list" }, claude: null, media: 7 });
    expect(after.sensors).toEqual([]);
    expect(after.claude.sessions).toEqual([]);
    expect("media" in after).toBe(false);
    const patched = applyPatch(after, { monitors: "x", discord: { ready: true } } as never);
    expect(patched.monitors).toEqual([]);
    expect(patched.discord).toEqual({ ready: true });
  });
  it("leaves correct data untouched (same objects)", () => {
    const before = base();
    const after = normalizeSnapshot(before);
    expect(after.sensors).toBe(before.sensors);
    expect(after.media).toBe(before.media);
  });
});

describe("sensor cards follow only their own values", () => {
  const card = (sensors: Sensor[]) => ({ sensors, hardwareNames: null });
  it("ignores sensors the card neither shows nor uses for details", () => {
    const same = sameCardSensors(["windows/cpu/load"]);
    const a = card(base().sensors);
    const b = card(a.sensors.map((s) => s.id === "/nvme/0/load/0" ? { ...s, value: 77 } : { ...s }));
    expect(same(a, b)).toBe(true);
  });
  it("renders again when a shown value, a temperature or the sensor list changes", () => {
    const same = sameCardSensors(["windows/cpu/load"]);
    const a = card([...base().sensors, sensor("/intelcpu/0/temperature/0", 50, "Temperature", "°C")]);
    expect(same(a, card(a.sensors.map((s) => s.id === "windows/cpu/load" ? { ...s, value: 11 } : s)))).toBe(false);
    expect(same(a, card(a.sensors.map((s) => s.kind === "Temperature" ? { ...s, value: 51 } : s)))).toBe(false);
    expect(same(a, card(a.sensors.slice(1)))).toBe(false);
  });
  it("uses the default sensors when the card has no own choice", () => {
    const same = sameCardSensors(undefined);
    const a = card(base().sensors);
    expect(same(a, card(a.sensors.map((s) => s.id === "windows/ram/load" ? { ...s, value: 41 } : s)))).toBe(false);
    expect(same(a, card(a.sensors.map((s) => s.id === "/nvme/0/load/0" ? { ...s, value: 41 } : s)))).toBe(true);
  });
});

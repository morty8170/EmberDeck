// The measured values the Gaming page and the game card show, read from the state the PC sends: only as whole as they are shown, so a card is
// drawn again only when a number on it changes. Hardware values are chosen as in the hardware details (hardware.ts).
import { useEffect, useRef, useState } from "react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { defaultSensorIds, graphicsTemperature, memoryInUse, processorTemperature, vramLoad } from "../hardware";
import { startPolling } from "../polling";
import { shallowEqual } from "../snapshotStore";
import type { Sensor, Snapshot } from "../types";
import type { HardwareHistory, HistoryGroup } from "../widgets/hardware/hardwareTypes";
import { fpsTrack, loadTrack, type Track } from "./horizon";

const whole = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? null : Math.round(value);
const adapter = (id: string) => /^\/gpu-[^/]+\/[^/]+(?=\/)/.exec(id)?.[0] ?? null;

export interface PartValues { load: number | null; temperature: number | null }
export interface GraphicsValues extends PartValues { /** "8,5 von 12 GB": used and all of it, in the unit of the card. */ used: number | null; total: number | null; unit: string }
export interface ProcessorValues extends PartValues { /** The mean clock of its cores in GHz, with one decimal. */ clock: number | null }
export interface MemoryValues { load: number | null; /** In GB. */ used: number | null; total: number | null }

export function graphicsValues(sensors: Sensor[]): GraphicsValues & { key: string | null } {
  const id = defaultSensorIds(sensors)[1], main = sensors.find((s) => s.id === id), full = vramLoad(sensors, id), memory = full && memoryInUse(sensors, full.id);
  // A small memory in MB, every other in GB with one decimal; all of it is rounded down (hardware.ts sizes).
  const large = !!memory && memory.mb >= 1024, step = large ? 10 : 1, all = memory ? memory.mb / (large ? 1024 : 1) : 0;
  return { load: whole(main?.value), temperature: main ? whole(graphicsTemperature(sensors, main.group)?.value) : null, used: memory ? Math.round(all * memory.used / memory.total * step) / step : null,
    total: memory ? Math.floor(all * step + .3) / step : null, unit: !memory ? "" : large ? "GB" : "MB", key: main && adapter(id) ? `${adapter(id)}|load` : null };
}
/** The clocks of the processor in MHz: all cores together, and the fastest. `estimate`: only the one of the current power state is known, often the
 * base clock (HardwareService.EstimatedClock). */
export function processorClocks(sensors: Sensor[]): { mean: number | null; peak: number | null; estimate: number | null } {
  // Match HardwareService.CoreClocks. A Ryzen can expose both raw and effective clocks plus two averages.
  const clocks = sensors.filter((s) => /^\/(intelcpu|amdcpu)\//.test(s.id) && s.kind === "Clock" && s.value != null && s.value > 0 && s.value < 20000 && /core/i.test(s.name) && !/average|bus/i.test(s.name));
  const primary = clocks.filter((s) => !/effective/i.test(s.name)), mhz = (primary.length ? primary : clocks).map((s) => s.value!), at = (id: string) => sensors.find((s) => s.id === id)?.value ?? null;
  if (mhz.length) return { estimate: null, mean: mhz.reduce((a, b) => a + b, 0) / mhz.length, peak: Math.max(...mhz) };
  return { mean: at("windows/cpu/clock/0"), peak: at("windows/cpu/clock/1"), estimate: at("windows/cpu/clock/2") };
}
/** (An estimated clock is no reading: it is left out.) */
export function processorValues(sensors: Sensor[]): ProcessorValues {
  const { mean } = processorClocks(sensors);
  return { load: whole(sensors.find((s) => s.id === "windows/cpu/load")?.value), temperature: whole(processorTemperature(sensors)?.value), clock: mean === null ? null : Math.round(mean / 100) / 10 };
}
export function memoryValues(sensors: Sensor[]): MemoryValues {
  const inUse = memoryInUse(sensors, "windows/ram/load");
  return { load: whole(sensors.find((s) => s.id === "windows/ram/load")?.value), used: inUse && Math.round(inUse.used * 10) / 10, total: inUse && Math.round(inUse.total) };
}
export const useMemoryUse = () => useSnapshot((s) => memoryValues(s.sensors), shallowEqual);
export const useGraphics = () => useSnapshot((s) => graphicsValues(s.sensors), shallowEqual);
export const useProcessor = () => useSnapshot((s) => processorValues(s.sensors), shallowEqual);

/** Why there is no frame rate to show: "locked": Windows has not allowed it, "none": it cannot be measured here, "soon": nothing measured yet. */
export type RateLack = "locked" | "none" | "soon";
export interface Rate { fps: number | null; low1: number | null; low01: number | null; frameTime: number | null; lack: RateLack | null; status: string | null }
export function rateOf({ game, fps }: Partial<Pick<Snapshot, "game" | "fps">>): Rate {
  const value = game && fps?.value != null && fps.value > 0 ? Math.round(fps.value) : null;
  return { fps: value, low1: value === null ? null : whole(fps?.low1), low01: value === null ? null : whole(fps?.low01), frameTime: value === null || fps?.frameTime == null ? null : Math.round(fps.frameTime * 10) / 10,
    lack: value !== null ? null : fps?.needsPermission ? "locked" : fps?.status === "FPS-Messung nicht verfügbar." ? "none" : "soon", status: fps?.status ?? null };
}
export const useRate = () => useSnapshot((s) => rateOf(s), shallowEqual);

/** A new point every ten seconds. */
const POINT_MS = 10_000;
export interface Line { track: Track | null; /** The PC's time when it was read. */ now: number }
/** The last ten minutes of the frame rate, or of a load (`key` of its group). Another drawing only when there is a new point; `group` null: none
 * is read. */
export function useLine(group: HistoryGroup | null, key?: string | null): Line {
  const { run } = useDeckActions(), [line, setLine] = useState<Line>({ track: null, now: 0 }), last = useRef("");
  useEffect(() => {
    last.current = "";
    setLine((old) => old.track ? { track: null, now: 0 } : old);
    if (!group || (group !== "fps" && !key)) return;
    let live = true;
    const read = () => void Promise.resolve(run("hardware.history", { group }, { quiet: true })).then((answer) => {
      const history = answer as HardwareHistory | undefined;
      if (!live || !history || !Array.isArray(history.times)) return;
      const track = group === "fps" ? fpsTrack(history) : loadTrack(history, key!), mark = `${history.times.at(-1)} ${track?.points.length ?? 0}`;
      if (mark === last.current) return;
      last.current = mark;
      setLine({ track, now: history.now });
    });
    const stop = startPolling(read, POINT_MS);
    return () => { live = false; stop(); };
  }, [run, group, key]);
  return line;
}

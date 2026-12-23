// Which hardware detail view a row of the hardware card opens (0.34), and the PC's way to open one: a tap on a row asks
// openHardwareDetail(), the dialog layer (shell/PanelDialogs.tsx, HardwareDetailHost) shows it. A phone or tablet opens
// its sheet in the card itself (widgets/Sensors.tsx). Small on purpose: it loads with the card; the views themselves
// load the first time one opens (hardwareDetailParts.ts).
import { useSyncExternalStore } from "react";
import type { Sensor } from "../../types";

export type DetailSection = "cpu" | "gpu" | "ram" | "drives" | "network" | "temps";
export const detailSections: readonly DetailSection[] = ["cpu", "gpu", "ram", "drives", "network", "temps"];
/** What to show: a section, for "gpu" the adapter of the tapped row ("/gpu-nvidia/0"), for "drives" its drive ("C:\"), for
 * "temps" the tapped temperature sensor (its id). */
export interface DetailTarget { section: DetailSection; adapter?: string; drive?: string; sensorId?: string }

/** The graphics adapter of a sensor id: "/gpu-nvidia/0/load/0" → "/gpu-nvidia/0"; null for other ids. */
export function adapterOf(id: string): string | null {
  return /^(\/gpu-[a-z-]+\/[^/]+)\//.exec(id)?.[1] ?? null;
}

/** The part a sensor belongs to: its id up to the kind of value ("/nvme/0/temperature/1" → "/nvme/0"), so two parts of
 * the same model stay two. Ids without that form (Windows' own values) go by the group's name. */
export const deviceOf = (sensor: Pick<Sensor, "id" | "group">) => /^(\/.+)\/[a-z]+\/[^/]+$/.exec(sensor.id)?.[1] ?? sensor.group;

/** The parts' names (first sensor of each): the model, numbered where several parts of the same model are there
 * ("Demo SSD (1)", "Demo SSD (2)"). */
export function deviceNames(sensors: readonly Pick<Sensor, "id" | "group">[]): Map<string, string> {
  const groups = new Map<string, string>();
  for (const sensor of sensors) { const device = deviceOf(sensor); if (!groups.has(device)) groups.set(device, sensor.group || device); }
  const names = new Map<string, string>(), all = [...groups.values()], used = new Map<string, number>();
  for (const [device, group] of groups) {
    const n = (used.get(group) ?? 0) + 1;
    used.set(group, n);
    names.set(device, all.filter((other) => other === group).length > 1 ? `${group} (${n})` : group);
  }
  return names;
}

/** The detail view of a sensor row, or null when it has none (a value outside these groups). A temperature opens the
 * temperatures and points at itself there; the processor, graphics, memory, drive and network rows their own view. */
export function detailOf(sensor: Pick<Sensor, "id" | "kind">): DetailTarget | null {
  const { id, kind } = sensor;
  if (kind === "Temperature") return { section: "temps", sensorId: id };
  if (id.startsWith("windows/cpu/") || /^\/(intelcpu|amdcpu)\//.test(id)) return { section: "cpu" };
  if (id === "unavailable/gpu/load") return { section: "gpu" };
  const adapter = adapterOf(id);
  if (adapter) return { section: "gpu", adapter };
  if (id.startsWith("windows/ram/") || /^\/ram\//.test(id)) return { section: "ram" };
  if (id.startsWith("drive/")) return { section: "drives", drive: id.slice("drive/".length) };
  if (/^\/(nvme|ssd|hdd)\//.test(id)) return { section: "drives" };
  if (id === "windows/network/rate") return { section: "network" };
  return null;
}

// ---- The PC's open request (one detail dialog at a time) ----
let current: DetailTarget | null = null;
const listeners = new Set<() => void>();
const changed = () => { for (const listener of [...listeners]) listener(); };

/** Opens the detail dialog on the PC (replaces one that is open). */
export function openHardwareDetail(target: DetailTarget) { current = target; changed(); }
export function closeHardwareDetail() { if (current) { current = null; changed(); } }
/** The open request right now (tests, event handlers). */
export const currentHardwareDetail = () => current;
/** The open request, rendering again when it changes. */
export function useHardwareDetail(): DetailTarget | null {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => current);
}

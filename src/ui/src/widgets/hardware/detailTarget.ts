// Which hardware detail view a row of the hardware card opens (0.34), and the PC's way to open one: a tap on a row asks
// openHardwareDetail(), the dialog layer (shell/PanelDialogs.tsx, HardwareDetailHost) shows it. A phone or tablet opens
// its sheet in the card itself (widgets/Sensors.tsx). Small on purpose: it loads with the card; the views themselves
// load the first time one opens (hardwareDetailParts.ts).
import { useSyncExternalStore } from "react";
import type { Sensor } from "../../types";

export type DetailSection = "cpu" | "gpu" | "ram" | "drives" | "network" | "temps";
export const detailSections: readonly DetailSection[] = ["cpu", "gpu", "ram", "drives", "network", "temps"];
/** What to show: a section, for "gpu" the adapter of the tapped row ("/gpu-nvidia/0"), for "drives" its drive ("C:\"). */
export interface DetailTarget { section: DetailSection; adapter?: string; drive?: string }

/** The graphics adapter of a sensor id: "/gpu-nvidia/0/load/0" → "/gpu-nvidia/0"; null for other ids. */
export function adapterOf(id: string): string | null {
  return /^(\/gpu-[a-z-]+\/[^/]+)\//.exec(id)?.[1] ?? null;
}

/** The detail view of a sensor row, or null when it has none (a value outside these groups). A temperature opens the
 * temperatures; the processor, graphics, memory, drive and network rows their own view. */
export function detailOf(sensor: Pick<Sensor, "id" | "kind">): DetailTarget | null {
  const { id, kind } = sensor;
  if (kind === "Temperature") return { section: "temps" };
  if (id === "windows/cpu/load" || /^\/(intelcpu|amdcpu)\//.test(id)) return { section: "cpu" };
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

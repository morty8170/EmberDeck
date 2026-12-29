// Model names in the system widgets: "AMD Ryzen 7 7800X3D", "NVIDIA GeForce RTX 4070", "32 GB DDR5-6000". Each name
// comes in three lengths (full, short, plain label); the widget shows the longest one that fits (FitLabel), so a
// name is shortened by whole words and never cut off in the middle.
import { memoryInUse } from "./hardware";
import type { Sensor, Snapshot } from "./types";
import { msg, t } from "./i18n";

export type HardwareCategory = "CPU" | "GPU" | "RAM" | "VRAM";

// What a LibreHardwareMonitor sensor measures, for GPU rows whose names repeat ("GPU Core" is a load, a temperature
// and a clock). Left out when the name already says it ("GPU Fan", "GPU Hot Spot").
const kinds: Record<string, { label: string; implied?: RegExp }> = {
  Load: { label: msg("Last"), implied: /^VRAM/ },
  Temperature: { label: msg("Temperatur"), implied: /temp|hot.?spot|junction/i },
  Clock: { label: msg("Takt"), implied: /clock/i },
  Fan: { label: msg("Lüfter"), implied: /fan/i },
  Control: { label: msg("Steuerung") },
  Power: { label: msg("Leistungsaufnahme"), implied: /power/i },
  SmallData: { label: msg("Speicher"), implied: /memory (used|free|total)/i },
  Voltage: { label: msg("Spannung"), implied: /volt/i },
};
/** What a sensor measures, in a word, where its name does not say it. */
export function sensorKind({ kind, name }: Pick<Sensor, "kind" | "name">): string | undefined {
  const known = kinds[kind];
  return known && !known.implied?.test(name) ? t(known.label) : undefined;
}
/** Label options of a GPU sensor that is not the main load, longest first: "GPU Core · Temperatur", "GPU Core"; a name
 * without "GPU" gets it in front ("GPU · D3D Copy"). A chosen sensor that is missing stays plain "GPU". */
export function gpuSensorLabels(sensor: Sensor): string[] {
  if (!sensor.name || sensor.name === sensor.id) return ["GPU"];
  const name = /^VRAM\b/.test(sensor.name) ? t(sensor.name) : /\bgpu\b/i.test(sensor.name) ? sensor.name : `GPU · ${sensor.name}`;
  const kind = sensorKind(sensor);
  return kind ? [`${name} · ${kind}`, name] : [name];
}

/** Removes trademark signs and marketing parts Windows and the drivers add. */
export function cleanName(raw: string): string {
  return raw
    .replace(/\((R|TM|C)\)|[®™]/gi, "")
    .replace(/\b\d+(st|nd|rd|th) Gen\b/gi, "")
    .replace(/\b(\d+|Dual|Quad|Six|Eight|Twelve|Sixteen)-Core\b/gi, "")
    .replace(/\bwith Radeon Graphics\b/gi, "")
    .replace(/\bProcessor\b/gi, "")
    .replace(/\bCPU\b/g, "")
    .replace(/@\s*[\d.]+\s*GHz/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

const vendors = /^(AMD|Intel|NVIDIA|Qualcomm|Apple)\s+/i;

/** Without the maker and the family words that every model of it carries: "Ryzen 7 7800X3D", "RTX 4070". */
export function shortName(full: string, category: HardwareCategory): string {
  let short = full.replace(vendors, "");
  if (category === "GPU") short = short.replace(/^GeForce\s+/i, "").replace(/^Radeon\s+(?=(RX|Pro|R\d)\b)/i, "").replace(/\s+Graphics$/i, "");
  short = short.trim();
  // "AMD Radeon Graphics" (integrated) has no model number left: keep the family as it is.
  return /\d/.test(short) ? short : full.replace(vendors, "").trim() || full;
}

/** The processor's name: from the host (registry), otherwise from LibreHardwareMonitor's CPU sensors. */
export function processorName(snapshot: Pick<Snapshot, "hardwareNames" | "sensors">): string | undefined {
  const raw = snapshot.hardwareNames?.cpu
    ?? snapshot.sensors.find((s) => s.id.startsWith("/amdcpu/") || s.id.startsWith("/intelcpu/"))?.group;
  return raw ? cleanName(raw) || undefined : undefined;
}

/** Memory: total size and, if Windows reports it, type and speed ("32 GB DDR5-6000"). */
export function memoryName(snapshot: Pick<Snapshot, "hardwareNames" | "sensors">): { full: string; short: string } | undefined {
  const total = snapshot.sensors.find((s) => s.id === "windows/ram/total")?.value;
  if (total == null || !(total > 0)) return undefined;
  const size = `${Math.round(total)} GB`;
  const kind = snapshot.hardwareNames?.memory ?? "";
  const type = /^(LP)?DDR\d?/.exec(kind)?.[0];
  return { full: kind ? `${size} ${kind}` : size, short: type ? `${size} ${type}` : size };
}

/**
 * Label options for one system row, longest first: full name, short name, plain label. Off (setting "Modellnamen
 * zeigen") or unknown hardware: only the plain label.
 */
export function hardwareLabels(category: HardwareCategory, sensor: Sensor, snapshot: Pick<Snapshot, "hardwareNames" | "sensors">, enabled: boolean): string[] {
  if (!enabled) return [category];
  let full: string | undefined, short: string | undefined;
  if (category === "CPU") { full = processorName(snapshot); short = full && shortName(full, "CPU"); }
  else if (category === "GPU") { full = sensor.group ? cleanName(sensor.group) || undefined : undefined; short = full && shortName(full, "GPU"); }
  else if (category === "VRAM") {
    const n = Math.round(memoryInUse(snapshot.sensors, sensor.id)?.total ?? 0);
    if (n) { full = t("{n} GB Grafikspeicher", { n }); short = `${n} GB VRAM`; }
  }
  else { const memory = memoryName(snapshot); full = memory?.full; short = memory?.short; }
  return [...new Set([full, short, category].filter((x): x is string => !!x))];
}

/** The same options with one more step for narrow columns: the processor's model alone ("i7-14700K", "7800X3D"), the
 *  graphics card without its maker, the memory's size. */
export function columnLabels(names: string[], category: HardwareCategory): string[] {
  const short = category === "CPU" ? /(?:i[3579]-|Ultra \d )\d{3,5}\w*|\b\d{4}(?:X3D|[A-Z]{1,3})?\b/i.exec(names[0])?.[0]
    : category === "RAM" ? /^\d+ GB/.exec(names[0])?.[0]
    // "16 GB" alone would read like the PC's memory beside it.
    : category === "VRAM" ? undefined
    : names[0].replace(/^(?:NVIDIA|AMD) /i, "");
  if (names.length < 2 || !short || names.includes(short)) return names;
  const at = category === "GPU" ? 1 : names.length - 1;
  return [...names.slice(0, at), short, ...names.slice(at)];
}

/** The names for a cell that says its part beside them (the hardware card on a phone or tablet), longest first: a
 *  processor's or graphics card's without its series as one more step ("265K", "4070 Ti SUPER"), the graphics memory's without
 *  the part ("12 GB"), and no name at all as the last. */
export function cellLabels(names: string[]): string[] {
  const models = names.slice(0, -1).map((name) => name.replace(/ VRAM$/, "")), last = models.at(-1);
  if (last) models.push(last.replace(/^(?:i[3579]-|Ultra \d |Ryzen (?:AI )?(?:\d )?|RTX |GTX |RX |Arc )(?=.*\d)/, ""));
  return [...new Set([...models, ""])];
}

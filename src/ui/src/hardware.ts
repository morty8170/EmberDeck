import type {Sensor} from "./types";
import { num, withUnit } from "./numberFormat";

const cpuTemperature = (sensor: Sensor) => sensor.kind === "Temperature" && /^\/(intelcpu|amdcpu)\//.test(sensor.id) && !/distance|tjmax/i.test(sensor.name);
/** The processor's temperature, best source first: Intel's package; on AMD Ryzen the die temperature, "Core (Tctl/Tdie)"
 * on every model without an offset (both the same there, all from Zen 2 on), "Core (Tdie)" on the first X models, whose
 * "Core (Tctl)" runs 10-27 °C higher and only comes after the hottest CCD (or core); single CCDs and the core average
 * last. Sensors without a value never count (the host also removes impossible values such as 0 °C). */
const cpuPreference = [/package|tctl\/tdie/i, /^core \(tdie\)/i, /ccds max|core max/i, /tctl/i, /^ccd\d|core average/i];
export function processorTemperature(sensors: Sensor[]) {
  const candidates=sensors.filter(s=>cpuTemperature(s)&&s.value!==null);
  for (const preferred of cpuPreference) { const found=candidates.find(s=>preferred.test(s.name)); if (found) return found; }
  return candidates[0];
}
export function graphicsTemperature(sensors: Sensor[],group: string) {
  const candidates=sensors.filter(s=>s.group===group&&s.kind==="Temperature"&&s.value!==null);
  return candidates.find(s=>/^gpu core$|gpu temperature/i.test(s.name)) ?? candidates.find(s=>/hot.?spot/i.test(s.name));
}
/** The graphics card's main load ("GPU Core", "GPU Total", "D3D 3D"): the only GPU row that carries the model name,
 * the GPU symbol and the GPU temperature. Other GPU sensors (memory, temperature, clock, fan …) are named by
 * themselves, otherwise three rows would all read "RTX 4070". */
export const mainGpuLoad = (sensor: Sensor) => sensor.id === "unavailable/gpu/load"
  || (sensor.id.startsWith("/gpu-") && sensor.kind === "Load" && /gpu core|gpu total|d3d 3d/i.test(sensor.name));
/** The warning threshold of the hardware card compares only percent and degrees: a clock (about 4500 MHz) or a fan
 * (about 1200 RPM) would always be above it. The host's sensor alarm follows the same rule. */
export const thresholdUnit = (unit: string) => unit === "%" || unit === "°C";
// "/gpu-amd/1/load/0" → "/gpu-amd/1/": one graphics adapter.
const adapterOf = (id: string) => /^\/gpu-[^/]+\/[^/]+\//.exec(id)?.[0] ?? id;
// Dedicated video memory of an adapter in MB (LibreHardwareMonitor: "GPU Memory Total", "D3D Dedicated Memory Total").
function dedicatedMemory(sensors: Sensor[], adapter: string) {
  const total = sensors.find(s => s.id.startsWith(adapter) && /^(gpu memory total|d3d dedicated memory total)$/i.test(s.name) && s.value !== null);
  return total?.value == null ? 0 : total.unit === "GB" ? total.value * 1024 : total.value;
}
/** The graphics card that renders games: the adapter with the most dedicated video memory. An integrated Radeon or
 *  Intel GPU next to a graphics card has little or none; without memory values a non-Intel adapter is preferred. */
export function defaultSensorIds(sensors: Sensor[]) {
  const graphics=sensors.filter(mainGpuLoad);
  const rank=(s: Sensor)=>dedicatedMemory(sensors,adapterOf(s.id))*2+(s.id.startsWith("/gpu-intel")?0:1);
  const discrete=graphics.reduce<Sensor|undefined>((best,s)=>!best||rank(s)>rank(best)?s:best,undefined);
  return ["windows/cpu/load", discrete?.id ?? "unavailable/gpu/load", "windows/ram/load"];
}
/** How full the memory of the graphics card with the sensor `gpu` is (%), as the host works it out (HardwareService.AddGraphicsMemory).
 * A chip that uses the PC's memory has none. Not the library's own "GPU Memory" load: on AMD that says how busy the memory is. */
export const vramLoad = (sensors: Sensor[], gpu: string) => sensors.find((s) => s.id === adapterOf(gpu) + "load/vram");
export const isVramLoad = (id: string) => id.endsWith("/load/vram");
/** "5,0 / 12 GB". A graphics card's memory (`own`) is rounded down to a tenth, never to more than there is, but for what the driver
 * keeps for itself (15,98 are 16). The host gives a small one in MB. */
function sizes(used: number | null | undefined, total: number, unit: string, own: boolean) {
  const all = own ? Math.floor(total * 10 + .3) / 10 : Math.round(total);
  return `${used == null ? "—" : num(own ? Math.min(used, all) : used, unit === "MB" ? 0 : 1)} / ${withUnit(num(all, all % 1 ? 1 : 0), unit)}`;
}
/** What stands beside the load of the PC's memory ("windows/ram/load") or of a graphics card's (vramLoad): in use and all of it, and
 * how wide that can get, and all of it in MB as the history has it; null for every other sensor and without both values. */
export function memoryInUse(sensors: Sensor[], load: string) {
  const own = isVramLoad(load), at = (what: string) => sensors.find((s) => s.id === load.replace(/load(\/vram)?$/, own ? "vram/" : "") + what);
  const used = at("used")?.value ?? null, { value: total = null, unit = "" } = at("total") ?? {};
  return used === null || total === null ? null : { used, total, mb: unit === "MB" ? total : total * 1024, text: sizes(used, total, unit, own), widest: sizes(total, total, unit, own) };
}
/** The widest a text gets while its numbers change. */
export const zeros = (text: string) => text.replace(/\d/g, "0");
export interface CardMemory { of: string; value: number; unit: string; texts: string[]; rooms: string[] }
/** What the part of the graphics card with the load `gpu` says of its memory, in full and as its share, and the most either can
 * ever say (`rooms`): by that the hardware card chooses, so a growing number never changes the wording. While a reading is missing it says
 * so in its place (`last`: what it had before). Nothing for a chip that uses the PC's memory. */
export function cardMemory(sensors: Sensor[], gpu: string, last?: CardMemory): CardMemory | undefined {
  const of = adapterOf(gpu), at = (what: string) => sensors.find((s) => s.id === of + what);
  const all = at("vram/total") ?? (last?.of === of ? last : undefined);
  if (all?.value == null) return undefined;
  const { value, unit } = all, say = (used?: number | null, share?: number | null) => ["VRAM " + sizes(used, value, unit, true), "VRAM " + withUnit(share == null ? "—" : num(share), "%")];
  return { of, value, unit, texts: say(at("vram/used")?.value, at("load/vram")?.value), rooms: [...say(value, 100).map(zeros), ""] };
}
type CardSensors = { sensors: Sensor[]; hardwareNames?: unknown };
/** Equality for a sensor card (useSnapshot): true while every value the card shows is unchanged – its sensors (the
 * chosen ones or the defaults), the temperatures and memory figures it adds as details, and the hardware names. Other
 * sensors may change without rendering the card again. */
export function sameCardSensors(shownIds: string[] | undefined) {
  return (a: CardSensors, b: CardSensors) => {
    if (a.hardwareNames !== b.hardwareNames || a.sensors.length !== b.sensors.length) return false;
    const defaults = !shownIds?.length;
    const shown = defaults ? defaultSensorIds(b.sensors) : shownIds;
    if (defaults && defaultSensorIds(a.sensors).join() !== shown.join()) return false;
    const watched = new Set(shown);
    return b.sensors.every((y, i) => {
      const x = a.sensors[i];
      if (x.id !== y.id) return false;
      if (!watched.has(y.id) && y.kind !== "Temperature" && !/^windows\/ram\/[ut]/.test(y.id) && !(defaults && isVramLoad(y.id))) return true;
      return (["value", "name", "group", "unit", "kind", "min", "max"] as const).every((key) => x[key] === y[key]);
    });
  };
}

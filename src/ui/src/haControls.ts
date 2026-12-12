// Which finer Home Assistant controls a device offers, read from the attributes the host passes on (it checks every value
// again before calling Home Assistant). Garage doors, gates, doors and locks never reach the deck.
export type HaAttributes = {
  brightness?: number; supported_color_modes?: string[]; min_color_temp_kelvin?: number; max_color_temp_kelvin?: number; color_temp_kelvin?: number;
  current_position?: number; supported_features?: number; device_class?: string; temperature?: number; target_temp_step?: number;
  min_temp?: number; max_temp?: number; hvac_modes?: string[]; current_temperature?: number; volume_level?: number; is_volume_muted?: boolean; percentage?: number;
};
export type HaControl = { id: string; domain: string; state: string; name: string; attributes?: HaAttributes };

export type FineControls = {
  brightness?: number | null;
  colorTemp?: { min: number; max: number; value: number | null };
  percentage?: number | null;
  cover?: { open: boolean; close: boolean; stop: boolean; position: number | null | undefined };
  temperature?: { min: number; max: number; step: number; value: number | null };
  hvacModes?: string[];
  media?: { playPause: boolean; next: boolean; previous: boolean; volume: number | null | undefined };
};

const has = (features: number | undefined, bit: number) => ((features ?? 0) & bit) !== 0;
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;

export function fineControls(c: HaControl): FineControls | null {
  const a = c.attributes ?? {};
  const f = a.supported_features;
  const out: FineControls = {};
  switch (c.domain) {
    case "light": {
      const modes = a.supported_color_modes ?? [];
      if (modes.some((m) => m !== "onoff" && m !== "unknown")) out.brightness = num(a.brightness) === null ? null : Math.round((a.brightness! / 255) * 100);
      const min = num(a.min_color_temp_kelvin), max = num(a.max_color_temp_kelvin);
      if (modes.includes("color_temp") && min !== null && max !== null && min < max) out.colorTemp = { min: Math.ceil(min), max: Math.floor(max), value: num(a.color_temp_kelvin) };
      break;
    }
    case "fan": if (has(f, 1)) out.percentage = num(a.percentage); break;
    case "cover":
      if (["garage", "gate", "door"].includes(a.device_class ?? "")) return null;
      out.cover = { open: has(f, 1), close: has(f, 2), stop: has(f, 8), position: has(f, 4) ? num(a.current_position) : undefined };
      break;
    case "climate": {
      const min = num(a.min_temp), max = num(a.max_temp);
      if (has(f, 1) && min !== null && max !== null && min < max) out.temperature = { min, max, step: num(a.target_temp_step) && a.target_temp_step! > 0 ? a.target_temp_step! : 0.5, value: num(a.temperature) };
      if (a.hvac_modes?.length) out.hvacModes = a.hvac_modes;
      break;
    }
    case "media_player":
      out.media = { playPause: has(f, 1 | 16384), next: has(f, 32), previous: has(f, 16), volume: has(f, 4) ? (num(a.volume_level) === null ? null : Math.round(a.volume_level! * 100)) : undefined };
      break;
    default: return null;
  }
  return Object.keys(out).length ? out : null;
}

/** The next target temperature one step up or down, kept inside the device's range. */
export function stepTemperature(t: { min: number; max: number; step: number; value: number | null }, direction: 1 | -1): number {
  const start = t.value ?? (direction > 0 ? t.min - t.step : t.max + t.step);
  const next = Math.round((start + direction * t.step) / t.step) * t.step;
  return Math.round(Math.min(t.max, Math.max(t.min, next)) * 100) / 100;
}

/** Devices whose tap opens the finer controls instead of switching (no plain on/off). */
export const opensOnTap = (domain: string) => domain === "cover" || domain === "climate" || domain === "media_player";

// Numbers, units and clock hours in the interface language: "15,3 GB" and "62 %" in German, "15.3 GB" and "62%" in English.
// toFixed() always writes a point, so measured values use these helpers instead.
import { locale, percentSign } from "./i18n";

const formats = new Map<string, Intl.NumberFormat>();
/** A number with `least` to `most` decimals in the interface locale. The formats are kept: making one is slow. */
function written(value: number, least: number, most: number, signDisplay: "auto" | "exceptZero" = "auto"): string {
  const key = [locale(), least, most, signDisplay].join("|");
  let format = formats.get(key);
  if (!format) formats.set(key, format = new Intl.NumberFormat(locale(), { minimumFractionDigits: least, maximumFractionDigits: most, signDisplay }));
  return format.format(value);
}

/** A number with exactly `digits` decimals in the interface locale (German "15,3", English "15.3"). */
export const num = (value: number, digits = 0): string => written(value, digits, digits);

/** A value with its percent sign: "62 %" in German, "62%" in English. With exactly `digits` decimals; without them one where
 * the value has one ("2,5 %"). */
export const percent = (value: number, digits?: number): string => written(value, digits ?? 0, digits ?? 1) + percentSign();

/** A change in percent, plus and minus always there: "+3,42 %", in English "+3.42%". */
export const percentChange = (value: number, digits = 2): string => written(value, digits, digits, "exceptZero") + percentSign();

/** A value with its unit in one text: "62 %" or "62%", "45 °C". */
export const withUnit = (value: string, unit?: string): string => !unit ? value : unit === "%" ? value + percentSign() : `${value} ${unit}`;

/** The unit where it stands in smaller letters of its own beside the value. The percent sign brings its own gap: such an
 * element says `data-sign` for it, and its style leaves the space before other units out. */
export const unitText = (unit: string): string => unit === "%" ? percentSign() : unit;

/** A full hour as a time of day: "21:00" with the 24-hour clock, "9:00 pm" (or "PM") with the 12-hour clock. */
export function hourLabel(hour: number, clock24: boolean): string {
  return new Date(2000, 0, 1, hour).toLocaleTimeString(locale(), { hour: clock24 ? "2-digit" : "numeric", minute: "2-digit", hour12: !clock24 });
}

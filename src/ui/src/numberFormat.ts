// Numbers and clock hours in the interface language: "15,3 GB" in German, "15.3 GB" in English. toFixed() always
// writes a point, so measured values use these helpers instead.
import { locale } from "./i18n";

const formats = new Map<string, Intl.NumberFormat>();

/** A number with exactly `digits` decimals in the interface locale (German "15,3", English "15.3"). */
export function num(value: number, digits = 0): string {
  const key = `${locale()}|${digits}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
    formats.set(key, format);
  }
  return format.format(value);
}

/** A full hour as a time of day: "21:00" with the 24-hour clock, "9:00 pm" (or "PM") with the 12-hour clock. */
export function hourLabel(hour: number, clock24: boolean): string {
  return new Date(2000, 0, 1, hour).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit", hour12: !clock24 });
}

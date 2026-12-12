import { locale } from "./i18n";
/** Rate in Mbit/s, the unit internet lines are sold in (e.g. "250 Mbit/s"), or in MB/s like download windows; small values keep two decimals. */
export function rate(bytesPerSecond: number | null | undefined, unit: "mbit" | "mbyte" = "mbit") {
  if (bytesPerSecond == null) return "—";
  const mbit = bytesPerSecond * (unit === "mbit" ? 8 : 1) / 1_000_000;
  if (mbit === 0) return "0";
  // No-break space: stays on one line in small cards. The limit uses the decimal separator of the interface language.
  if (mbit < 0.01) return "<\u00a0" + (0.01).toLocaleString(locale(), { minimumFractionDigits: 2 });
  const digits = mbit < 1 ? 2 : mbit < 10 ? 1 : 0;
  return mbit.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export const rateUnitLabel = (unit: "mbit" | "mbyte" = "mbit") => unit === "mbit" ? "Mbit/s" : "MB/s";

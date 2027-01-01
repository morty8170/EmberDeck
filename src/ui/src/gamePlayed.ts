// When a game was played last, in the same words everywhere: the Gaming page, the game card, the library's sheet of a device.
import { locale, t } from "./i18n";

/** "Gestern gespielt": whole days by the calendar, not by hours. */
export function playedText(seconds: number | null | undefined, now = Date.now()): string | null {
  if (!seconds) return null;
  const day = (at: number) => new Date(at).setHours(0, 0, 0, 0), days = Math.round((day(now) - day(seconds * 1000)) / 86_400_000);
  return days <= 0 ? t("Heute gespielt") : days === 1 ? t("Gestern gespielt") : days < 14 ? t("Vor {days} Tagen", { days }) : days < 60 ? t("Vor {n} Wochen", { n: Math.round(days / 7) }) : new Date(seconds * 1000).toLocaleDateString(locale(), { month: "short", year: "numeric" });
}

import { locale, t } from "./i18n";

export function forecastStart(times:string[],locationTime:string):number {
  return Math.max(0,times.findIndex(time=>time>=locationTime));
}

/** The line under kept weather after a failed refresh (the host's stale answer, or a failed call in the interface):
 * "Stand 14:05 · Aktualisierung fehlgeschlagen". Null while the weather is current. */
export function weatherStaleNote(updatedAt: string | undefined, failed: boolean): string | null {
  if (!failed) return null;
  const at = updatedAt ? new Date(updatedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return t("Aktualisierung fehlgeschlagen");
  return t("Stand {time} · Aktualisierung fehlgeschlagen", { time: at.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) });
}

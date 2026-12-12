// When mode "auto" installs an update by itself, kept free of the interface so the rules can be tested on their own.
import { locale, t } from "../i18n";
import type { Profile, UpdateMode, UpdateState } from "../types";

export const updateAvailable = (u?: UpdateState): u is UpdateState & { latest: string } => u?.status === "available" && !!u.latest;
/** The update mode of a profile (missing = "auto"; profiles before 0.17 with the check switched off = "off"). */
export const updateModeOf = (s: Profile["settings"]): UpdateMode => s.updateMode ?? (s.updateCheck === false ? "off" : "auto");
/** Seconds between the notice and the automatic installation. */
export const autoUpdateDelay = 60;
/** Mode "auto" installs a release only once it is this old (time to pull a broken release); by hand at once. */
export const autoUpdateMinimumAge = 24 * 3600_000;
/** For all users Windows asks for permission: the countdown starts only when someone used the PC this recently. */
export const autoUpdatePresentSeconds = 120;

/** From when mode "auto" may install this release (publication + 24 h); null when the publication time is unknown. */
export function autoUpdateFrom(u?: UpdateState): number | null {
  const published = u?.publishedAt ? Date.parse(u.publishedAt) : NaN;
  return Number.isFinite(published) ? published + autoUpdateMinimumAge : null;
}
/** The version that is available did not arrive last time: no automatic attempt, only "Jetzt aktualisieren". */
export const updateFailed = (u?: UpdateState) => !!u?.latest && u.failedVersion === u.latest;

/**
 * Whether mode "auto" starts its countdown now: an installable, newer release at least 24 h old, no error, not the
 * version that failed last time, no game, not postponed with "Später". For all users (Windows asks for permission)
 * only while someone is at the PC, so the confirmation does not wait unattended with the panel locked.
 */
export function autoUpdateReady(u: UpdateState | undefined, c: { mode: UpdateMode; game: boolean; laterUntil: number; idleSeconds?: number; now: number }): boolean {
  if (c.mode !== "auto" || !updateAvailable(u) || !u.canInstall || u.error || c.game || c.now < c.laterUntil || updateFailed(u)) return false;
  const from = autoUpdateFrom(u);
  if (from === null || c.now < from) return false;
  return u.perUser !== false || (c.idleSeconds !== undefined && c.idleSeconds < autoUpdatePresentSeconds);
}
/** Mode "auto" waits for the release to be old enough: the time it will install it (for the notice). */
export function autoUpdateWaitingUntil(u: UpdateState | undefined, mode: UpdateMode, now: number): number | null {
  if (mode !== "auto" || !updateAvailable(u) || !u.canInstall || updateFailed(u)) return null;
  const from = autoUpdateFrom(u);
  return from !== null && now < from ? from : null;
}
const time = (at: number) => new Date(at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" });
/** Extra line about the automatic installation: waiting for the release age, a failed attempt, a game. */
export function autoUpdateNote(u: UpdateState | undefined, mode: UpdateMode, now: number, game: boolean): string | null {
  if (!updateAvailable(u)) return null;
  if (updateFailed(u)) return t("Das Update auf {latest} wurde nicht abgeschlossen; EmberDeck läuft weiter mit {current}. Es wird nicht noch einmal automatisch installiert. „Jetzt aktualisieren“ versucht es erneut als Reparatur, sonst das Setup von GitHub laden.", { latest: u.latest, current: u.current });
  const until = autoUpdateWaitingUntil(u, mode, now);
  if (until !== null) return t("Wird automatisch ab {time} installiert (neue Versionen erst nach 24 Stunden). Von Hand geht es sofort.", { time: time(until) });
  if (mode === "auto" && u.deferred === "game" && game) return t("Das Update wartet, bis das Spiel beendet ist.");
  return null;
}

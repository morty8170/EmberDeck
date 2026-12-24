// When mode "auto" installs an update by itself, kept free of the interface so the rules can be tested on their own.
import { locale, t } from "../i18n";
import type { Profile, UpdateMode, UpdateState } from "../types";

export const updateAvailable = (u?: UpdateState): u is UpdateState & { latest: string } => u?.status === "available" && !!u.latest;
/** The update mode of a profile (missing = "auto"). Updates can no longer be switched off (0.32): the old "off" and a
 * profile before 0.17 with the check switched off count as "manual". */
export const updateModeOf = (s: Profile["settings"]): UpdateMode =>
  s.updateMode === "off" || (s.updateMode === undefined && s.updateCheck === false) ? "manual" : s.updateMode ?? "auto";
/** The update is downloaded and verified (in the background), or the background download failed and "Jetzt
 * aktualisieren" loads it in the foreground as before: only then does the update show up by itself. Older hosts without
 * the background download (no `prepared` at all) count as ready. */
export const updateReady = (u?: UpdateState) => !!u && (u.prepared === undefined || u.prepared === "ready" || u.prepared === "failed");
/** Background attempts that must fail in a row before mode "auto" downloads in the foreground (with the "installing"
 * screen); one short drop of the connection only waits for the next quiet attempt (host UpdateService.AutoForegroundAfter). */
export const autoForegroundAfter = 3;
const autoReady = (u: UpdateState) => u.prepared !== "failed" ? updateReady(u) : (u.prepareFailures ?? autoForegroundAfter) >= autoForegroundAfter;
/** Seconds between the notice and the automatic installation. */
export const autoUpdateDelay = 60;
/** Mode "auto" installs a release only once it is this old (time to pull a broken release); by hand at once. The host's
 * UpdateService.MinimumAge says the same. */
export const autoUpdateMinimumAge = 30 * 60_000;
/** For all users Windows asks for permission: the countdown starts only when someone used the PC this recently. */
export const autoUpdatePresentSeconds = 120;

/** From when mode "auto" may install this release (publication + 30 min); null when the publication time is unknown. */
export function autoUpdateFrom(u?: UpdateState): number | null {
  const published = u?.publishedAt ? Date.parse(u.publishedAt) : NaN;
  return Number.isFinite(published) ? published + autoUpdateMinimumAge : null;
}
/** The version that is available did not arrive last time: no automatic attempt, only "Jetzt aktualisieren". */
export const updateFailed = (u?: UpdateState) => !!u?.latest && u.failedVersion === u.latest;

/**
 * Whether mode "auto" starts its countdown now: an installable, newer release at least 30 min old and downloaded (or the
 * background download failed), no error, not the version that failed last time, no game, not postponed with "Später". For all users (Windows asks for permission)
 * only while someone is at the PC, so the confirmation does not wait unattended with the panel locked.
 */
export function autoUpdateReady(u: UpdateState | undefined, c: { mode: UpdateMode; game: boolean; laterUntil: number; idleSeconds?: number; now: number }): boolean {
  if (c.mode !== "auto" || !updateAvailable(u) || !u.canInstall || u.error || c.game || c.now < c.laterUntil || updateFailed(u) || !autoReady(u)) return false;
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
/** A line of release notes as plain text: heading, list item or paragraph. */
export interface NotesBlock { kind: "heading" | "item" | "text"; text: string }
/**
 * GitHub release notes (Markdown) as plain text blocks for React, which shows them as text, never as HTML. Headings
 * and list items keep their structure; links keep only their text, images, emphasis marks, code ticks and HTML
 * comments go.
 */
export function releaseNotesBlocks(markdown: string): NotesBlock[] {
  const plain = (line: string) => line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const blocks: NotesBlock[] = [];
  for (const raw of markdown.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(raw);
    const item = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    const text = plain(heading?.[1] ?? item?.[1] ?? raw);
    if (!text || /^[-*_]{3,}$/.test(text)) continue;
    if (heading) blocks.push({ kind: "heading", text });
    else if (item) blocks.push({ kind: "item", text });
    // A wrapped line continues the item or paragraph before it.
    else if (/^\s+\S/.test(raw) && blocks.length && blocks[blocks.length - 1].kind !== "heading") blocks[blocks.length - 1].text += " " + text;
    else blocks.push({ kind: "text", text });
  }
  return blocks;
}

const time = (at: number) => new Date(at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" });
/** Extra line about the automatic installation: waiting for the release age, a failed attempt, a game. */
export function autoUpdateNote(u: UpdateState | undefined, mode: UpdateMode, now: number, game: boolean): string | null {
  if (!updateAvailable(u)) return null;
  if (updateFailed(u)) return t("Das Update auf {latest} wurde nicht abgeschlossen; EmberDeck läuft weiter mit {current}. Es wird nicht noch einmal automatisch installiert. „Jetzt aktualisieren“ versucht es erneut als Reparatur, sonst das Setup von GitHub laden.", { latest: u.latest, current: u.current });
  const until = autoUpdateWaitingUntil(u, mode, now);
  if (until !== null) return t("Wird automatisch ab {time} installiert (neue Versionen erst nach 30 Minuten). Von Hand geht es sofort.", { time: time(until) });
  if (mode === "auto" && u.deferred === "game" && game) return t("Das Update wartet, bis das Spiel beendet ist.");
  return null;
}

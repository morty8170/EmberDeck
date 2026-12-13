// "What happened before" for "Problem melden": the last steps in the interface (settings section, page number, view,
// dialog, card settings, interface errors), kept in memory only and handed to report.prepare. Never written anywhere
// else and gone with the window. Only own identifiers and short tokens: area and key are constants of the code, a value
// is an id, a number or a kind - never a name somebody typed (page names, card titles), a path or a message. The checks
// are the host's (Services/Report/Breadcrumbs.cs), so the host keeps every entry the interface sends.
import type { UiBreadcrumb } from "./types";

/** How many steps are kept; the oldest goes first. */
export const breadcrumbLimit = 50;
/** Area and key: lower-case identifiers ("settings", "nav.page" …). */
export const breadcrumbId = /^[a-z0-9][a-z0-9.-]{0,39}$/;
/** A value: a short token without spaces (section id, number, widget kind, command name). */
export const breadcrumbValue = /^[A-Za-z0-9._-]{0,40}$/;
/** The same step again within this time counts once (React's development mode runs effects twice). */
const repeatMs = 1000;

const ring: UiBreadcrumb[] = [];

/** Remembers one step. False (and nothing kept) when area, key or value break the rules above. */
export function addBreadcrumb(area: string, key: string, value?: string | number | null, now = Date.now()): boolean {
  const text = value === undefined || value === null ? "" : String(value);
  if (!breadcrumbId.test(area) || !breadcrumbId.test(key) || !breadcrumbValue.test(text)) return false;
  const last = ring.at(-1);
  if (last && last.area === area && last.key === key && (last.value ?? "") === text && now - last.at < repeatMs) return true;
  ring.push(text ? { at: now, area, key, value: text } : { at: now, area, key });
  if (ring.length > breadcrumbLimit) ring.splice(0, ring.length - breadcrumbLimit);
  return true;
}

/** A copy of the kept steps, oldest first (the `breadcrumbs` of report.prepare). */
export function snapshot(): UiBreadcrumb[] {
  return ring.map((crumb) => ({ ...crumb }));
}

/** Forgets every step (tests). */
export function clearBreadcrumbs() {
  ring.length = 0;
}

// Starting "Problem melden" from elsewhere: the button "Bericht erstellen" of an error message (ToastHost) and, later, the
// notice after an unexpected end. The settings open on the section, and the report remembers where it was started and
// which action failed (an own key such as the command name, never the message text).
import { openSettingsTab } from "../IntegrationGuide";
import type { ReportRequest } from "./types";

export type ReportStart = { source: NonNullable<ReportRequest["source"]>; errorKey?: string | null };

/** Window event for a "Problem melden" section that is already open (detail: ReportStart). */
export const reportStartEvent = "emberdeck:report-start";
/** A start that no section picked up within this time belongs to nothing any more. */
const keepMs = 10_000;

let pending: { start: ReportStart; at: number } | null = null;

/** Opens Einstellungen → Problem melden for an error (or another start). */
export function openReport(start: ReportStart) {
  pending = { start, at: Date.now() };
  openSettingsTab("report");
  window.dispatchEvent(new CustomEvent<ReportStart>(reportStartEvent, { detail: start }));
}

/** The start waiting for the section, if it is recent. Read during render (also twice in development mode), so it is
 *  cleared separately with `clearReportStart` once the section has taken it. */
export function pendingReportStart(now = Date.now()): ReportStart | null {
  return pending && now - pending.at < keepMs ? pending.start : null;
}

export function clearReportStart() {
  pending = null;
}

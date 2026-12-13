// The own key an error message hands to "Problem melden" (ReportRequest.errorKey): the action that failed, as the
// name of its host command, never the message text (which can carry a path or a name from outside). No imports: the
// deck context uses it for every failed command.

/** "ha.configure" → "ha.configure", "report.copySummary" → "report.copysummary"; undefined when nothing usable is left. */
export function errorKeyFor(command: string): string | undefined {
  const key = command.toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 40);
  return /^[a-z0-9]/.test(key) ? key : undefined;
}

// "Problem melden" (Settings → Problem melden): the payloads of report.prepare / report.save / report.copySummary /
// report.verbose. The host side of the same contract is src/EmberDeck/Services/Report/ReportTypes.cs and
// MainWindow.Report.cs / MainWindow.Context.cs. Types only.

/** The areas a person picks (ReportCategories in the host). */
export type ReportCategory = "start" | "display" | "widget" | "smarthome" | "agents" | "media" | "sensors" | "update" | "performance" | "other";
export type ReportFrequency = "always" | "sometimes" | "once";
/** One step the interface remembers in memory (page, view, settings section …): own identifiers and short tokens only. */
export type UiBreadcrumb = { at: number; area: string; key: string; value?: string };
export type ReportRequest = {
  category?: ReportCategory | null;
  frequency?: ReportFrequency | null;
  /** "Was ist passiert?" - the person's own words, one line (shown in the preview, checked for known personal values). */
  what?: string;
  expected?: string;
  steps?: string;
  /** Where the report was started. */
  source?: "panel" | "quick" | "toast" | "unclean";
  /** The error the toast was about (own error key such as "ha.auth.refused"), if any. */
  errorKey?: string | null;
  breadcrumbs?: UiBreadcrumb[];
};
export type ReportFinding = {
  rule: string;
  confidence: "sure" | "likely" | "possible";
  title: string;
  explanation: string;
  fix: string;
  /** "settings": open that settings section; "docs": open that guide below docs/; "sensorService" (target "start"):
   *  the button "Dienst starten" (sensorService.tsx). */
  action: { kind: "settings" | "docs" | "sensorService"; target: string } | null;
  docs: string | null;
};
export type ReportPreview = {
  id: string;
  /** Exactly the text that report.save writes. */
  text: string;
  /** The short summary at the top (at most 1500 characters, fits one Discord message). */
  summary: string;
  findings: ReportFinding[];
  /** Lines removed because they still contained a personal value after redaction. */
  removedLines: number;
  /** Hints in the interface language, e.g. that the person's own text contained their user name. */
  warnings: string[];
  bytes: number;
};
export type VerboseState = { on: boolean; until: number | null };

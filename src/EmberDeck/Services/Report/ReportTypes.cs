namespace EmberDeck.Services.Report;

// Shared types of "Problem melden" (Settings → Problem melden, the tray's quick report, the report after an unexpected
// end). The report is built from these fixed fields, never from foreign text (exception messages, event log or browser
// console texts, answers of Home Assistant or other services): see ProblemReport and ReportRedactor.
// The UI side of the same contract is src/ui/src/report/types.ts.

/// <summary>The areas a person picks in "Problem melden" (ReportCategory in src/ui/src/report/types.ts).</summary>
internal static class ReportCategories
{
    public const string Start = "start", Display = "display", Widget = "widget", SmartHome = "smarthome", Agents = "agents",
        Media = "media", Sensors = "sensors", Update = "update", Performance = "performance", Other = "other";
    public static readonly string[] All = [Start, Display, Widget, SmartHome, Agents, Media, Sensors, Update, Performance, Other];
    public static string? Known(string? value) => value != null && Array.IndexOf(All, value) >= 0 ? value : null;
}

/// <summary>One step of "what happened before": a host event kept in memory (Breadcrumbs). Area and Key are own
/// constant identifiers; Value is only a short token (state name, count, id of an own setting), never a title, path,
/// name or text from outside.</summary>
internal sealed record Breadcrumb(DateTimeOffset At, string Area, string Key, string? Value);

/// <summary>What Windows recorded about the last session's end and recent crashes of EmberDeck (CrashHistory): only
/// counts, codes and allowlisted classes. Read on demand (report, start after an unclean end), never subscribed.</summary>
internal sealed record CrashFacts(
    bool LastRunUnclean,
    /// <summary>Windows itself ended unexpectedly in that window (Kernel-Power 41, EventLog 6008): power cut or hard
    /// switch-off, not EmberDeck's fault.</summary>
    bool PowerLoss,
    /// <summary>Application Error 1000 / WER 1001 for EmberDeck.exe in the window (msedgewebview2.exe is not counted:
    /// the same runtime serves other programs; the embedded browser's failures are ProcessFailureCounts).</summary>
    int AppCrashes,
    /// <summary>Application Hang 1002 for EmberDeck.exe in the window.</summary>
    int AppHangs,
    /// <summary>.NET Runtime 1026 for EmberDeck.exe in the window.</summary>
    int RuntimeErrors,
    /// <summary>Allowlisted class of the faulting module: emberdeck, dotnet, webview2, graphics-nvidia, graphics-amd,
    /// graphics-intel, audio, windows, other.</summary>
    string? FaultModuleClass,
    /// <summary>Exception code as hex (0xc0000005) or null.</summary>
    string? ExceptionCode,
    /// <summary>.NET exception type name (pattern-checked type identifier) or null.</summary>
    string? ExceptionType,
    DateTimeOffset? LastAt,
    /// <summary>Windows shut down or restarted normally in that window (User32 1074, EventLog 6006, Kernel-General 13,
    /// followed by a start of Windows).</summary>
    bool Shutdown = false);

/// <summary>Counted crashes of the embedded browser (WebView2 ProcessFailed) in this session.</summary>
internal sealed record ProcessFailureCounts(int Gpu, int Renderer, int Browser, int Utility, int Unresponsive, string? LastKind, string? LastReason, DateTimeOffset? LastAt);

/// <summary>Moments the interface thread did not respond for 5 s or more in this session (HangWatchdog).</summary>
internal sealed record HangFacts(int Count, int LongestMs, DateTimeOffset? LastAt);

/// <summary>A short measurement taken only while a report is built (PerfSnapshot): EmberDeck and its WebView2 processes.</summary>
internal sealed record PerfFacts(
    /// <summary>Share of the whole PC's CPU (all cores = 100) over a window of about 2 s, host and WebView2 together.</summary>
    double? CpuPercent,
    double? HostWorkingSetMB,
    double? HostPrivateMB,
    int? Handles,
    int? GdiObjects,
    int? UserObjects,
    int WebViewProcesses,
    double? WebViewWorkingSetMB,
    double UptimeMinutes,
    /// <summary>Current update pace: shown, battery, hidden (or null when unknown).</summary>
    string? RefreshPace);

/// <summary>A suspected cause found by the rule set (ProblemRules). Texts are in the interface language (Loc.T).</summary>
internal sealed record Finding(
    /// <summary>Stable rule id, e.g. SYS-SAC, HA-TOKEN.</summary>
    string Rule,
    /// <summary>sure, likely or possible.</summary>
    string Confidence,
    string Title,
    string Explanation,
    string Fix,
    FindingAction? Action,
    /// <summary>Path of a guide below docs/ (for example "docs/troubleshooting.md#smart-app-control") or null.</summary>
    string? Docs);

/// <summary>What the fix button does: "settings" opens a settings section (Target = section id such as security, ha,
/// agents, display, integrations), "docs" opens a guide (Target = path below docs/).</summary>
internal sealed record FindingAction(string Kind, string Target);

using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using EmberDeck.Services.Remote;

namespace EmberDeck.Services.Report;

/// <summary>A finished report: exactly the text the preview shows, report.save writes and report.copySummary copies
/// (the summary is its first part).</summary>
internal sealed record ReportDocument(string Id, string Text, string Summary, IReadOnlyList<Finding> Findings, int RemovedLines, IReadOnlyList<string> Warnings, string FileName)
{
    public int Bytes => Encoding.UTF8.GetByteCount(Text);

    /// <summary>The answer of report.prepare (ReportPreview in src/ui/src/report/types.ts).</summary>
    public object Preview() => new { id = Id, text = Text, summary = Summary, findings = JsonOptions.Node(Findings), removedLines = RemovedLines, warnings = Warnings, bytes = Bytes };
}

/// <summary>
/// Writes a report as plain text in the interface language: a short summary first (at most 1500 characters, fits one
/// Discord message, ends with a divider line), then the sections with fixed "key: value" lines and "|"-separated rows.
/// Only fields of a fixed allowlist are written, each checked for its shape (a token, a number, an own status text);
/// unknown keys of the facts never appear. Times are relative ("vor 5 min"); the creation time only as date and hour.
/// Every line then passes through the <see cref="ReportRedactor"/>; lines that still hold something personal are
/// removed. The whole file aims for less than 200 KB (the oldest error groups go first) and never exceeds 1 MB.
/// </summary>
internal static partial class ReportText
{
    public const int SummaryMax = 1500, TargetBytes = 200_000, HardBytes = 1_000_000, CrumbsShown = 30, LineMax = 4000;

    /// <summary>One body line; log rows carry their last time so the oldest can be cut first, the person's own words
    /// are marked for the hint when one of their lines had to be removed.</summary>
    internal readonly record struct Line(string Text, DateTimeOffset? LogLast = null, bool User = false);

    public static ReportDocument Build(CollectedReport collected, ReportRequest request, ReportRedactor redactor, bool english, DateTimeOffset now, string id)
    {
        var w = new Words(english, now);
        var facts = collected.Facts;
        var findings = collected.Findings;
        var warnings = new List<string>();

        // The person's own words first through layers 1 and 2, noting what they held (hint in the preview).
        var hits = new ReportRedactor.Hits();
        var what = redactor.Clean(request.What, hits);
        var expected = redactor.Clean(request.Expected, hits);
        var steps = redactor.Clean(request.Steps, hits);
        warnings.AddRange(Warnings(hits, english));

        var summary = new List<string>();
        var flexible = new HashSet<int>();
        var userSummary = -1;
        void Flexible(string line) { flexible.Add(summary.Count); summary.Add(line); }
        summary.Add(w.T("== EmberDeck Fehlerbericht ==", "== EmberDeck problem report =="));
        summary.Add("schema: 1");
        summary.Add("ID: " + id);
        Safe(summary, w, () => [Created(w)]);
        Safe(summary, w, () => [VersionLine(facts, w)]);
        summary.Add($"{w.T("Bereich", "Area")}: {CategoryName(request.Category, w)} | {w.T("Häufigkeit", "Frequency")}: {FrequencyName(request.Frequency, w)} | {w.T("Quelle", "Source")}: {request.Source}");
        userSummary = summary.Count;
        Flexible($"{w.T("Was ist passiert", "What happened")}: {(what.Length > 0 ? what : w.T("(keine Angabe)", "(not given)"))}");
        Safe(summary, w, () => [Verdict(facts, findings, w)], flexible);
        Safe(summary, w, () => [SystemLine(facts, w)], flexible);
        Safe(summary, w, () => [ErrorsLine(facts, w)], flexible);
        summary.Add(w.T("----- Ende der Kurzfassung -----", "----- End of summary -----"));

        var body = new List<Line>();
        void Section(string title, Func<IEnumerable<string>> lines)
        {
            body.Add(new Line(""));
            body.Add(new Line(title));
            var part = new List<string>();
            Safe(part, w, () => lines());
            body.AddRange(part.Select(l => new Line(l)));
        }
        Section(w.T("== Verdachtsursachen ==", "== Suspected causes =="), () => FindingLines(facts, findings, w));
        body.Add(new Line(""));
        body.Add(new Line(w.T("== Nutzerangaben ==", "== Your details ==")));
        body.Add(new Line($"{w.T("Quelle", "Source")}: {request.Source}"));
        body.Add(new Line($"{w.T("Fehlerschlüssel", "Error key")}: {request.ErrorKey ?? "-"}"));
        if (expected.Length > 0) body.Add(new Line($"{w.T("Was erwartet", "Expected")}: {expected}", User: true));
        if (steps.Length > 0) body.Add(new Line($"{w.T("Schritte", "Steps")}: {steps}", User: true));
        if (expected.Length == 0 && steps.Length == 0) body.Add(new Line(w.T("(keine weiteren Angaben)", "(nothing else given)")));
        Section(w.T("== Systemfakten ==", "== System facts =="), () => SystemLines(facts, w));
        Section(w.T("== Handy & Tablet ==", "== Phone & tablet =="), () => RemoteLines(facts, w));
        Section(w.T("== Prüfungen ==", "== Checks =="), () => CheckLines(facts, w));
        body.Add(new Line(""));
        body.Add(new Line(w.T("== Fehlerübersicht (24 h) ==", "== Errors (24 h) ==")));
        var logRows = new List<Line>();
        try { logRows.AddRange(LogLines(facts, w)); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Warn("report-render", ex); logRows.Add(new Line(w.Missing("render"))); }
        body.AddRange(logRows);
        Section(w.T("== Letzte Aktionen ==", "== Recent actions =="), () => CrumbLines(collected.HostBreadcrumbs, request.UiBreadcrumbs, facts, w));
        Section(w.T("== Technische Details ==", "== Technical details =="), () => TechnicalLines(facts, w));
        body.Add(new Line(""));
        body.Add(new Line(w.T("== Ende ", "== End ") + id + " =="));

        // Layers 1 and 2 on every line, then the summary within its limit, then layer 3 (only removes lines).
        for (var i = 0; i < summary.Count; i++) summary[i] = Clip(redactor.Clean(summary[i]), LineMax);
        for (var i = 0; i < body.Count; i++) body[i] = body[i] with { Text = Clip(redactor.Clean(body[i].Text), LineMax) };
        FitSummary(summary, flexible);
        var removed = 0;
        var keptSummary = new List<string>();
        for (var i = 0; i < summary.Count; i++)
        {
            if (!redactor.Leaks(summary[i])) { keptSummary.Add(summary[i]); continue; }
            removed++;
            if (i == userSummary) warnings.Add(UserLineRemoved(english));
        }
        var keptBody = new List<Line>();
        foreach (var line in body)
        {
            if (!redactor.Leaks(line.Text)) { keptBody.Add(line); continue; }
            removed++;
            if (line.User) warnings.Add(UserLineRemoved(english));
        }
        var summaryText = string.Join("\n", keptSummary);
        keptBody = LimitSize(keptBody, Encoding.UTF8.GetByteCount(summaryText) + 1, english);
        var text = summaryText + "\n" + string.Join("\n", keptBody.Select(l => l.Text)) + "\n";
        return new ReportDocument(id, text, summaryText, findings, removed, warnings.Distinct().ToArray(), ReportFiles.FileName(id, english));
    }

    /// <summary>A report that could not be written (should never happen): the id, the version and the reason, so the
    /// person can still send something.</summary>
    public static ReportDocument Minimal(string id, bool english, string reason)
    {
        var w = new Words(english, DateTimeOffset.Now);
        var summary = string.Join("\n", w.T("== EmberDeck Fehlerbericht ==", "== EmberDeck problem report =="), "schema: 1", "ID: " + id,
            "Version: " + AppInfo.Version, w.Missing(reason), w.T("----- Ende der Kurzfassung -----", "----- End of summary -----"));
        var text = summary + "\n\n" + w.T("== Ende ", "== End ") + id + " ==\n";
        return new ReportDocument(id, text, summary, [], 0, [], ReportFiles.FileName(id, english));
    }

    // ---------------- summary ----------------

    private static string Created(Words w)
    {
        var local = w.Now;
        var offset = local.Offset;
        var zone = offset == TimeSpan.Zero ? "UTC"
            : "UTC" + (offset < TimeSpan.Zero ? "-" : "+") + Math.Abs(offset.Hours).ToString(CultureInfo.InvariantCulture)
              + (offset.Minutes != 0 ? ":" + Math.Abs(offset.Minutes).ToString("00", CultureInfo.InvariantCulture) : "");
        var day = local.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        return w.English
            ? $"Created: {day}, {local.Hour.ToString("00", CultureInfo.InvariantCulture)}:00 ({zone})"
            : $"Erstellt: {day}, {local.Hour.ToString(CultureInfo.InvariantCulture)} Uhr ({zone})";
    }

    private static string VersionLine(JsonObject facts, Words w)
    {
        var version = Str(At(facts, "app", "version")) is { } v && ProblemReport.VersionText().IsMatch(v) ? v : AppInfo.Version;
        var kind = Str(At(facts, "install")) switch { "setup" => "Setup", "portable" => "Portable", "dev" => "Dev", _ => "?" };
        var line = $"Version: {version} ({kind})";
        if (At(facts, "versionHistory") is JsonObject history && Time(At(history, "since")) is { } since)
        {
            var previous = Str(At(history, "previous")) is { } p && ProblemReport.VersionText().IsMatch(p) ? p : null;
            var sure = Bool(At(history, "sure")) == true;
            line += sure
                ? $" | {w.T("seit", "since")}: {w.Ago(since)}" + (previous != null ? $", {w.T("vorher", "previously")} {previous}" : "")
                : $" | {w.T("seit mindestens", "since at least")}: {w.Ago(since)}";
        }
        return line;
    }

    private static string Verdict(JsonObject facts, IReadOnlyList<Finding> findings, Words w)
    {
        var label = w.T("Kurzfazit", "In short") + ": ";
        if (findings.Count == 0)
            return label + (Str(At(facts, "unavailable", "rules")) is { } reason ? w.Missing(reason) : w.T("Keine bekannte Ursache erkannt", "No known cause found"));
        var first = findings[0];
        var count = findings.Count == 1 ? w.T("1 Verdachtsursache", "1 suspected cause") : $"{findings.Count} {w.T("Verdachtsursachen", "suspected causes")}";
        return $"{label}{count} – {RuleId(first.Rule)}: {OwnText(first.Title, 120)} ({Confidence(first.Confidence, w)})";
    }

    private static string SystemLine(JsonObject facts, Words w)
    {
        var system = At(facts, "system");
        var windows = string.Join(" ", new[] { Token(Str(At(system, "edition")), null), Token(Str(At(system, "displayVersion")), null) }.Where(t => t != null));
        var build = Str(At(system, "build")) is { } b && BuildText().IsMatch(b) ? b : "?";
        var monitors = At(facts, "monitors") as JsonArray ?? [];
        var shown = monitors.Take(4).Select(m => MonitorText(m, w)).ToList();
        if (monitors.Count > 4) shown.Add("+" + (monitors.Count - 4).ToString(CultureInfo.InvariantCulture));
        return $"System: Windows {(windows.Length > 0 ? windows + " " : "")}(Build {build}, {Token(Str(At(system, "osArchitecture")))}) | "
            + $"{w.T("Bildschirme", "Screens")}: {monitors.Count.ToString(CultureInfo.InvariantCulture)}{(shown.Count > 0 ? " – " + string.Join(", ", shown) : "")}";
    }

    private static string ErrorsLine(JsonObject facts, Words w)
    {
        var log = At(facts, "log");
        var errors = log is null ? w.Missing(Str(At(facts, "unavailable", "base")) ?? "base")
            : $"{N(Num(At(log, "problemKinds")))} {w.T("Arten", "kinds")}, {N((Num(At(log, "levels", "E")) ?? 0) + (Num(At(log, "levels", "W")) ?? 0))} {w.T("Einträge", "entries")}";
        return $"{w.T("Fehler 24 h", "Errors 24 h")}: {errors} | {w.T("Letzte Sitzung", "Last session")}: {LastSession(facts, w)}";
    }

    private static string LastSession(JsonObject facts, Words w)
    {
        var crash = At(facts, "context", "crash");
        if (crash is not JsonObject) return w.Missing(Str(At(facts, "unavailable", "crash")) ?? "crash");
        if (Bool(At(crash, "powerLoss")) == true) return w.T("Windows ausgegangen (Strom oder hart aus)", "Windows went off (power or hard off)");
        return Bool(At(crash, "lastRunUnclean")) == true ? w.T("unerwartet beendet", "ended unexpectedly") : w.T("sauber beendet", "ended normally");
    }

    // ---------------- sections ----------------

    private static IEnumerable<string> FindingLines(JsonObject facts, IReadOnlyList<Finding> findings, Words w)
    {
        if (findings.Count == 0)
        {
            yield return Str(At(facts, "unavailable", "rules")) is { } reason ? w.Missing(reason) : w.T("(keine)", "(none)");
            yield break;
        }
        yield return w.T("# Regel | Sicherheit | Titel | Lösung | Hilfe", "# Rule | Confidence | Title | Fix | Guide");
        foreach (var f in findings)
            yield return $"{RuleId(f.Rule)} | {Confidence(f.Confidence, w)} | {OwnText(f.Title, 160)} | {OwnText(f.Fix, 300)} | {(f.Docs is { } docs && DocsPath().IsMatch(docs) ? docs : "-")}";
    }

    private static IEnumerable<string> SystemLines(JsonObject facts, Words w)
    {
        var app = At(facts, "app");
        yield return $"EmberDeck: {(Str(At(app, "version")) is { } v && ProblemReport.VersionText().IsMatch(v) ? v : "?")}";
        var kind = Str(At(facts, "install")) switch { "setup" => "Setup", "portable" => "Portable", "dev" => "Dev", _ => "?" };
        var scope = Bool(At(app, "perUser")) switch { true => w.T("nur dieser Benutzer", "this user only"), false => w.T("alle Benutzer", "all users"), _ => "-" };
        yield return $"{w.T("Installation", "Installation")}: {kind}, {scope}";
        yield return $"{w.T("Datenordner", "Data folder")}: {Str(At(app, "dataDir")) switch { "portable" => "portable", "custom" => "custom", "default" => "default", _ => "-" }}";
        yield return $"{w.T("Sprache", "Language")}: {Token(Str(At(app, "language")))}";
        yield return $"{w.T("CPU-Sensordienst", "CPU sensor service")}: {w.YesNo(Bool(At(app, "cpuSensorService")))}";
        if (At(facts, "versionHistory") is JsonObject history && Time(At(history, "since")) is { } since)
            yield return $"{w.T("Version seit", "Version since")}: {w.Ago(since)}{(Bool(At(history, "sure")) == true ? "" : w.T(" (mindestens)", " (at least)"))}"
                + (Str(At(history, "previous")) is { } p && ProblemReport.VersionText().IsMatch(p) ? $", {w.T("vorher", "previously")} {p}" : "");

        var system = At(facts, "system");
        yield return $"Windows: {Token(Str(At(system, "edition")))} {Token(Str(At(system, "displayVersion")))}, Build {(Str(At(system, "build")) is { } b && BuildText().IsMatch(b) ? b : "?")}";
        yield return $"{w.T("Architektur", "Architecture")}: OS {Token(Str(At(system, "osArchitecture")))}, {w.T("Prozess", "process")} {Token(Str(At(system, "processArchitecture")))}";
        var gpus = (At(system, "gpuMakers") as JsonArray ?? []).Select(g => Token(Str(g))).ToArray();
        yield return $"Hardware: CPU {Token(Str(At(system, "cpuMaker")))}, {w.T("Grafik", "graphics")} {(gpus.Length > 0 ? string.Join(", ", gpus) : "-")}, Touch {w.YesNo(Bool(At(system, "touch")))}";
        yield return $"WebView2: {(Str(At(facts, "webview")) is { } wv && BrowserVersion().IsMatch(wv) ? wv : w.T("nicht gefunden", "not found"))}";
        yield return $".NET: {(Str(At(facts, "runtime", "dotnet")) ?? "-")}";

        var security = At(facts, "security");
        if (security is JsonObject)
        {
            yield return $"Smart App Control: {Token(Str(At(security, "smartAppControl", "state")))} ({w.T("Quelle", "source")} {Token(Str(At(security, "smartAppControl", "source")))}, {w.T("wieder einschalten", "re-enable")} {Token(Str(At(security, "smartAppControl", "reenable")))})";
            yield return $"SmartScreen: {Token(Str(At(security, "smartScreen")))}";
            yield return $"{w.T("Signatur", "Signature")}: {Token(Str(At(security, "signature", "state")))}";
            yield return $"{w.T("Sicherheit gesamt", "Security overall")}: {Token(Str(At(security, "summary")))}";
            var parts = (At(security, "components") as JsonArray ?? []).Take(12).Select(c =>
                $"{Token(Str(At(c, "id")))} {Token(Str(At(c, "state")))}" + (Str(At(c, "cause")) is { } cause ? $" ({Token(cause)}, {Token(Str(At(c, "evidence")))})" : ""));
            yield return $"{w.T("Sicherheit Teile", "Security parts")}: {string.Join(", ", parts)}";
        }
        else yield return $"{w.T("Sicherheit", "Security")}: {w.T("noch nicht geprüft", "not checked yet")}";
        yield return $"{w.T("Sicherheitsprüfung Fehler", "Security check error")}: {Token(Str(At(facts, "securityCheckError")))}";

        var integrations = At(facts, "integrations");
        yield return $"Home Assistant: {Status(Str(At(integrations, "homeAssistant")), w)}";
        yield return $"Codex: {Status(Str(At(integrations, "codex")), w)}";
        yield return $"Claude: {w.T("installiert", "installed")} {w.YesNo(Bool(At(integrations, "claude", "installed")))}, Status {Status(Str(At(integrations, "claude", "status")), w)}";
        yield return $"Discord: {w.T("bereit", "ready")} {w.YesNo(Bool(At(integrations, "discord", "ready")))}, {w.T("Meldung", "message")} {Status(Str(At(integrations, "discord", "message")), w)}";
        yield return $"{w.T("Wetter eingerichtet", "Weather set up")}: {w.YesNo(Bool(At(integrations, "weatherConfigured")))}";
        yield return $"{w.T("Netzwerk verbunden", "Network connected")}: {w.YesNo(Bool(At(integrations, "network")))}";

        var monitors = At(facts, "monitors") as JsonArray ?? [];
        if (monitors.Count == 0) yield return $"{w.T("Bildschirme", "Screens")}: 0";
        var index = 0;
        foreach (var monitor in monitors.Take(16))
            yield return $"{w.T("Bildschirm", "Screen")} {(++index).ToString(CultureInfo.InvariantCulture)}: {MonitorText(monitor, w)}";

        var sensors = At(facts, "sensors");
        yield return $"{w.T("Sensoren", "Sensors")}: {N(Num(At(sensors, "count")))}, {w.T("mit Wert", "with value")} {N(Num(At(sensors, "withValue")))}, {w.T("Fehler", "error")} {Status(Str(At(sensors, "error")), w)}, {w.T("CPU-Temperatur", "CPU temperature")} {Status(Str(At(sensors, "cpuTemperature")), w)}";
        yield return $"{w.T("CPU-Sensordienst Fehler", "CPU sensor service error")}: {SensorError(Str(At(facts, "cpuSensorError")), w)}";
        var audio = At(facts, "audio");
        yield return $"Audio: {w.T("Geräte", "devices")} {N(Num(At(audio, "devices")))}, {w.T("Sitzungen", "sessions")} {N(Num(At(audio, "sessions")))}, {w.T("Fehler", "error")} {Status(Str(At(audio, "error")), w)}";
        var media = At(facts, "media");
        yield return $"{w.T("Medien", "Media")}: {w.T("verfügbar", "available")} {w.YesNo(Bool(At(media, "available")))}, {w.T("Fehler", "error")} {Status(Str(At(media, "error")), w)}";

        var profile = At(facts, "profile");
        yield return $"{w.T("Profil", "Profile")}: {w.T("Stil", "style")} {Token(Str(At(profile, "style")))}, {w.T("Auto-Modus", "auto mode")} {w.YesNo(Bool(At(profile, "autoMode")))}, "
            + $"{w.T("weniger Bewegung", "reduced motion")} {w.YesNo(Bool(At(profile, "reducedMotion")))}, {w.T("UI-Skalierung", "UI scale")} {N(Num(At(profile, "uiScale")), 2)}";
        var dock = (At(profile, "dock") as JsonArray ?? []).Select(d => Token(Str(d))).ToArray();
        yield return $"{w.T("Menüleiste", "Menu bar")}: {dock.Length.ToString(CultureInfo.InvariantCulture)}{(dock.Length > 0 ? " (" + string.Join(", ", dock) + ")" : "")}";
        yield return $"{w.T("Verknüpfungen", "Shortcuts")}: {N(Num(At(profile, "shortcuts")))}";
        foreach (var (mode, layout) in (At(profile, "layouts") as JsonObject ?? []).Take(8))
        {
            var kinds = (At(layout, "widgets") as JsonObject ?? []).Take(40).Select(kv => $"{Token(kv.Key)} {N(Num(kv.Value))}").ToArray();
            var total = (At(layout, "widgets") as JsonObject ?? []).Sum(kv => Num(kv.Value) ?? 0);
            yield return $"Layout {Token(mode)}: {N(Num(At(layout, "pages")))} {w.T("Seiten", "pages")}, {N(total)} Widgets{(kinds.Length > 0 ? " (" + string.Join(", ", kinds) + ")" : "")}";
        }
    }

    /// <summary>"Handy &amp; Tablet" (facts.remote, RemoteDiagnostics): each text only as one of its known words ("?" for
    /// anything else), counts as numbers; other keys of the facts never appear.</summary>
    private static IEnumerable<string> RemoteLines(JsonObject facts, Words w)
    {
        // No section at all, or only why it could not be read (RemoteDiagnostics.Collect: "error:<Type>").
        if (At(facts, "remote") is not JsonObject remote || At(remote, "unavailable") is not null)
        {
            yield return $"{w.T("Handy & Tablet", "Phone & tablet")}: {w.Missing(Str(At(facts, "remote", "unavailable")) ?? "remote")}";
            yield break;
        }
        static string Word(JsonNode? node, IEnumerable<string> known) => Str(node) is not { } text ? "-" : text == "other" || known.Contains(text) ? text : "?";
        yield return $"{w.T("Nutzung", "Usage")}: {Word(At(remote, "usage"), RemoteDiagnostics.Usages)} | {w.T("an", "on")}: {w.YesNo(Bool(At(remote, "enabled")))} | "
            + $"{w.T("Bindung", "Binding")}: {Word(At(remote, "bindKind"), RemoteDiagnostics.BindKinds)} | {w.T("lauscht", "listening")}: {w.YesNo(Bool(At(remote, "listening")))} | "
            + $"{w.T("Grund", "Reason")}: {Word(At(remote, "reason"), RemoteDiagnostics.Reasons)}";
        yield return $"{w.T("Firewall-Regel", "Firewall rule")}: {Word(At(remote, "firewallRule"), RemoteDiagnostics.FirewallStates)} | "
            + $"{w.T("Netzwerk", "Network")}: {Word(At(remote, "networkCategory"), RemoteDiagnostics.Categories)} | {w.T("Adresse gewechselt", "Address changed")}: {w.YesNo(Bool(At(remote, "addressChanged")))}";
        var usb = At(remote, "usb");
        yield return $"USB: {w.T("an", "on")} {w.YesNo(Bool(At(usb, "enabled")))}, {w.T("lauscht", "listening")} {w.YesNo(Bool(At(usb, "listening")))}, "
            + $"{w.T("Grund", "reason")} {Word(At(usb, "reason"), RemoteDiagnostics.Reasons)}, adb {Word(At(usb, "adb"), RemoteDiagnostics.AdbStates)} ({Word(At(usb, "source"), RemoteDiagnostics.AdbSources)}), "
            + $"{w.T("Weiterleitung", "forwarding")} {w.YesNo(Bool(At(usb, "reverse")))}";
        var usbDevices = At(usb, "devices");
        var other = Num(At(usbDevices, "other"));
        yield return $"{w.T("USB-Geräte", "USB devices")}: {string.Join(", ", RemoteDiagnostics.UsbDeviceStates.Select(s => $"{s} {N(Num(At(usbDevices, s)))}"))}{(other > 0 ? $", other {N(other)}" : "")}";
        // The EmberDeck app of each device on the cable (numbered, never its serial or model) and of each paired device that
        // signed in as the app (its version and the WebView's major version).
        static string Version(JsonNode? node) => Str(node) is not { } text ? "-" : RemoteDiagnostics.Version(text) ?? "?";
        static string Whole(JsonNode? node) => Num(node) is { } n && n == Math.Floor(n) && n is >= 0 and <= int.MaxValue ? N(n) : "-";
        var apps = (At(usb, "apps") as JsonArray ?? []).Take(RemoteDiagnostics.MaxApps).ToArray();
        for (var i = 0; i < apps.Length; i++)
            yield return $"{w.T("EmberDeck-App am Kabel", "EmberDeck app on the cable")} {(i + 1).ToString(CultureInfo.InvariantCulture)}: {Word(At(apps[i], "state"), RemoteDiagnostics.AppStates)} | "
                + $"{w.T("installiert", "installed")} {Whole(At(apps[i], "installed"))} ({Version(At(apps[i], "installedName"))}) | "
                + $"{w.T("mitgeliefert", "shipped")} {Whole(At(apps[i], "shipped"))} ({Version(At(apps[i], "shippedName"))}) | Code {Word(At(apps[i], "code"), RemoteDiagnostics.AppCodes)}";
        var clients = (At(remote, "devices", "apps") as JsonArray ?? []).Take(RemoteDiagnostics.MaxApps).ToArray();
        if (clients.Length > 0)
            yield return $"{w.T("EmberDeck-App gekoppelt", "EmberDeck app paired")}: " + string.Join("; ", clients.Select(c =>
                $"app {Version(At(c, "version"))}, WebView {(Str(At(c, "webview")) is { Length: > 0 and <= 4 } major && major.All(char.IsAsciiDigit) ? major : "?")}"));
        var devices = At(remote, "devices");
        yield return $"{w.T("Geräte", "Devices")}: {N(Num(At(devices, "total")))} ({string.Join(", ", RemoteDiagnostics.Tiers.Select(t => $"{t} {N(Num(At(devices, t)))}"))})";
        var connected = At(remote, "connected");
        yield return $"{w.T("Verbunden", "Connected")}: {N(Num(At(connected, "total")))} ({w.T("sicher", "secure")} {N(Num(At(connected, "secure")))}, {w.T("unsicher", "insecure")} {N(Num(At(connected, "insecure")))})";
        // In the words of the device's settings: a layout without pages of its own shows the PC's, or the default pages when
        // the PC itself shows no dashboard.
        var layouts = At(remote, "layouts");
        var follows = Str(At(remote, "usage")) == "devices" ? w.T("Standardseiten", "default pages") : w.T("wie am PC", "same as the PC");
        yield return $"{w.T("Geräte-Layouts", "Device layouts")}: {follows} {N(Num(At(layouts, "auto")))}, {w.T("eigene Anordnung", "own arrangement")} {N(Num(At(layouts, "custom")))}";

        // The last opening of the pairing page over the cable (state, whether Android took it, the refusal code).
        var opened = At(usb, "opened");
        yield return opened is JsonObject
            ? $"{w.T("USB-Öffnung", "USB opening")}: {Word(At(opened, "state"), RemoteDiagnostics.OpenStates)} | Android {w.YesNo(Bool(At(opened, "ok")))} | Code {Word(At(opened, "code"), RemoteDiagnostics.RefusalCodes)}"
            : $"{w.T("USB-Öffnung", "USB opening")}: -";

        // The server's refusals: counts per code (only codes that occurred), the last one, when each listener served the page.
        if (At(remote, "refusals") is JsonObject refusals)
        {
            var counts = At(refusals, "counts");
            var seen = RemoteRefusalCodes.All.Select(c => (Code: c, Count: Num(At(counts, c)) ?? 0)).Where(c => c.Count > 0).ToArray();
            yield return $"{w.T("Abweisungen", "Refusals")}: {N(Num(At(refusals, "total")))}{(seen.Length > 0 ? " (" + string.Join(", ", seen.Select(c => $"{c.Code} {N(c.Count)}")) + ")" : "")}";
            var last = At(refusals, "last");
            yield return last is JsonObject
                ? $"{w.T("Letzte Abweisung", "Last refusal")}: {Word(At(last, "code"), RemoteDiagnostics.RefusalCodes)} | Route {Word(At(last, "route"), RemoteDiagnostics.RouteClasses)} | "
                    + $"Listener {Word(At(last, "listener"), RemoteDiagnostics.Listeners)} | {w.Ago(Time(At(last, "at")))}"
                : $"{w.T("Letzte Abweisung", "Last refusal")}: -";
            var served = At(refusals, "documentServed");
            yield return $"{w.T("Seite ausgeliefert", "Page served")}: loopback {w.Ago(Time(At(served, "loopback")))}, lan {w.Ago(Time(At(served, "lan")))}";
        }
        else yield return $"{w.T("Abweisungen", "Refusals")}: -";

        // The automatic diagnosis: each check with its code and only the allowed parameter words, then the phones' reports.
        if (At(remote, "diagnosis") is not JsonObject diagnosis)
        {
            yield return $"{w.T("Diagnose", "Diagnosis")}: -";
            yield break;
        }
        var checks = (At(diagnosis, "checks") as JsonArray ?? []).Take(RemoteDiagnostics.MaxChecks).ToArray();
        yield return $"{w.T("Diagnose", "Diagnosis")}: {w.T("läuft", "running")} {w.YesNo(Bool(At(diagnosis, "running")))} | {w.T("letzter Lauf", "last run")} {w.Ago(Time(At(diagnosis, "lastRun")))} | "
            + $"{w.T("Prüfungen", "checks")} {checks.Length.ToString(CultureInfo.InvariantCulture)}";
        foreach (var check in checks)
        {
            var parameters = At(check, "params") is JsonObject given
                ? RemoteCheckParams.All.Where(given.ContainsKey).Select(p => $"{p}={RemoteDiagnostics.ParamValue(p, Str(given[p]))}").ToArray()
                : [];
            yield return $"{w.T("Prüfung", "Check")} {Word(At(check, "id"), RemoteDiagnostics.CheckIds)}: {Word(At(check, "state"), RemoteDiagnostics.CheckStates)} "
                + $"({Word(At(check, "code"), RemoteDiagnostics.CheckCodes)}{(parameters.Length > 0 ? "; " + string.Join(", ", parameters) : "")})";
        }
        var phone = (At(diagnosis, "phone") as JsonArray ?? []).Take(RemoteDiagnostics.MaxPhone).ToArray();
        yield return $"{w.T("Handy-Meldungen", "Phone reports")}: {phone.Length.ToString(CultureInfo.InvariantCulture)}";
        foreach (var report in phone)
        {
            var device = Num(At(report, "device")) is { } n && n is >= 1 and <= RemoteDiagnostics.MaxPhone && n == Math.Floor(n) ? N(n) : "?";
            yield return $"{w.T("Handy-Meldung Gerät", "Phone report device")} {device}: {Word(At(report, "code"), RemoteDiagnostics.PhoneCodes)} | "
                + $"{w.T("Stufe", "stage")} {Word(At(report, "stage"), RemoteDiagnostics.PhoneStages)} | Listener {Word(At(report, "listener"), RemoteDiagnostics.Listeners)} | {w.Ago(Time(At(report, "at")))}";
        }
    }

    private static IEnumerable<string> CheckLines(JsonObject facts, Words w)
    {
        if (At(facts, "checks") is not JsonObject checks || checks.Count == 0)
        {
            yield return Str(At(facts, "unavailable", "checks")) is { } reason ? w.Missing(reason) : w.T("(keine)", "(none)");
            yield break;
        }
        var lines = new List<string>();
        void Walk(JsonObject node, string prefix, int depth)
        {
            foreach (var (key, value) in node)
            {
                if (lines.Count >= 200) return;
                if (!CheckKey().IsMatch(key)) continue;
                var name = prefix + key;
                switch (value)
                {
                    case JsonObject inner when depth < 3: Walk(inner, name + ".", depth + 1); break;
                    case JsonArray items: lines.Add($"{name}: {string.Join(", ", items.Take(20).Select(i => CheckValue(i, w)))}"); break;
                    default: lines.Add($"{name}: {CheckValue(value, w)}"); break;
                }
            }
        }
        Walk(checks, "", 0);
        foreach (var line in lines) yield return line;
    }

    private static IEnumerable<Line> LogLines(JsonObject facts, Words w)
    {
        var groups = At(facts, "log", "groups") as JsonArray;
        if (groups is null) { yield return new Line(w.Missing(Str(At(facts, "unavailable", "base")) ?? "base")); yield break; }
        // Notes (I) and the detailed log (V) are no errors.
        var rows = groups.OfType<JsonObject>().Where(g => Str(At(g, "level")) is not ("I" or "V"))
            .Select(g => (Group: g, Last: Time(At(g, "last"))))
            .OrderByDescending(r => r.Last ?? DateTimeOffset.MinValue).ToList();
        if (rows.Count == 0) { yield return new Line(w.T("(keine)", "(none)")); yield break; }
        yield return new Line(w.T("# Zuletzt | Stufe | Bereich | Typ | Code | Anzahl", "# Last | Level | Area | Type | Code | Count"));
        foreach (var (group, last) in rows)
            yield return new Line($"{w.Ago(last)} | {Level(Str(At(group, "level")))} | {Area(Str(At(group, "area")))} | {TypeText(Str(At(group, "type")))} | {Code(Num(At(group, "code")))} | {N(Num(At(group, "count")))}",
                LogLast: last ?? DateTimeOffset.MinValue);
    }

    private static IEnumerable<string> CrumbLines(IReadOnlyList<Breadcrumb> host, IReadOnlyList<Breadcrumb> ui, JsonObject facts, Words w)
    {
        var all = host.Select(c => (Source: "host", Crumb: c)).Concat(ui.Select(c => (Source: "ui", Crumb: c)))
            .Where(c => c.Crumb != null && ReportRequest.CrumbId().IsMatch(c.Crumb.Area ?? "") && ReportRequest.CrumbId().IsMatch(c.Crumb.Key ?? "")
                && (c.Crumb.Value == null || ReportRequest.CrumbValue().IsMatch(c.Crumb.Value)))
            .OrderBy(c => c.Crumb.At).TakeLast(CrumbsShown).ToList();
        if (all.Count == 0)
        {
            yield return Str(At(facts, "unavailable", "breadcrumbs")) is { } reason ? w.Missing(reason) : w.T("(keine)", "(none)");
            yield break;
        }
        yield return w.T("# Zeit | Quelle | Bereich | Schlüssel | Wert", "# Time | Source | Area | Key | Value");
        foreach (var (source, crumb) in all)
            yield return $"{w.Ago(crumb.At)} | {source} | {crumb.Area} | {crumb.Key} | {(string.IsNullOrEmpty(crumb.Value) ? "-" : crumb.Value)}";
    }

    private static IEnumerable<string> TechnicalLines(JsonObject facts, Words w)
    {
        var crash = At(facts, "context", "crash");
        if (crash is JsonObject)
        {
            yield return $"{w.T("Letzte Sitzung", "Last session")}: {w.T("unerwartet beendet", "ended unexpectedly")} {w.YesNo(Bool(At(crash, "lastRunUnclean")))}, {w.T("Windows ausgegangen", "Windows went off")} {w.YesNo(Bool(At(crash, "powerLoss")))}";
            yield return $"{w.T("Abstürze 24 h", "Crashes 24 h")}: App {N(Num(At(crash, "appCrashes")))}, {w.T("Hänger", "hangs")} {N(Num(At(crash, "appHangs")))}, .NET {N(Num(At(crash, "runtimeErrors")))} | "
                + $"{w.T("Modul", "module")} {Token(Str(At(crash, "faultModuleClass")))}, Code {(Str(At(crash, "exceptionCode")) is { } c && HexCode().IsMatch(c) ? c : "-")}, {w.T("Typ", "type")} {TypeText(Str(At(crash, "exceptionType")))} | {w.T("zuletzt", "last")} {w.Ago(Time(At(crash, "lastAt")))}";
        }
        else yield return $"{w.T("Abstürze", "Crashes")}: {w.Missing(Str(At(facts, "unavailable", "crash")) ?? "crash")}";

        var hangs = At(facts, "context", "hangs");
        yield return hangs is JsonObject
            ? $"{w.T("Hänger (Sitzung)", "Hangs (session)")}: {N(Num(At(hangs, "count")))}, {w.T("längster", "longest")} {N(Num(At(hangs, "longestMs")))} ms, {w.T("zuletzt", "last")} {w.Ago(Time(At(hangs, "lastAt")))}"
            : $"{w.T("Hänger (Sitzung)", "Hangs (session)")}: {w.Missing(Str(At(facts, "unavailable", "hangs")) ?? "hangs")}";

        var failures = At(facts, "context", "processFailures");
        yield return failures is JsonObject
            ? $"{w.T("Browser-Prozesse (Sitzung)", "Browser processes (session)")}: GPU {N(Num(At(failures, "gpu")))}, Renderer {N(Num(At(failures, "renderer")))}, Browser {N(Num(At(failures, "browser")))}, Utility {N(Num(At(failures, "utility")))}, "
              + $"{w.T("reagiert nicht", "unresponsive")} {N(Num(At(failures, "unresponsive")))} | {w.T("zuletzt", "last")} {Token(Str(At(failures, "lastKind")))} {Token(Str(At(failures, "lastReason")))} {w.Ago(Time(At(failures, "lastAt")))}"
            : $"{w.T("Browser-Prozesse (Sitzung)", "Browser processes (session)")}: {w.Missing(Str(At(facts, "unavailable", "processFailures")) ?? "processFailures")}";

        var perf = At(facts, "context", "perf");
        yield return perf is JsonObject
            ? $"{w.T("Leistung", "Performance")}: CPU {N(Num(At(perf, "cpuPercent")), 1)} %, Host {N(Num(At(perf, "hostWorkingSetMB")))} MB ({w.T("privat", "private")} {N(Num(At(perf, "hostPrivateMB")))} MB), Handles {N(Num(At(perf, "handles")))}, GDI {N(Num(At(perf, "gdiObjects")))}, USER {N(Num(At(perf, "userObjects")))} | "
              + $"WebView {N(Num(At(perf, "webViewProcesses")))} {w.T("Prozesse", "processes")}, {N(Num(At(perf, "webViewWorkingSetMB")))} MB | {w.T("Laufzeit", "uptime")} {N(Num(At(perf, "uptimeMinutes")))} min | {w.T("Takt", "pace")} {Token(Str(At(perf, "refreshPace")))}"
            : $"{w.T("Leistung", "Performance")}: {w.Missing(Str(At(facts, "unavailable", "perf")) ?? "perf")}";

        var process = At(facts, "process");
        yield return $"{w.T("Prozess", "Process")}: {w.T("Arbeitsspeicher", "working set")} {N(Num(At(process, "workingSetMB")))} MB, {w.T("CPU-Zeit", "CPU time")} {N(Num(At(process, "cpuSeconds")))} s";
        var levels = At(facts, "log", "levels");
        yield return $"{w.T("Log-Stufen 24 h", "Log levels 24 h")}: E {N(Num(At(levels, "E")))}, W {N(Num(At(levels, "W")))}, D {N(Num(At(levels, "D")))}, I {N(Num(At(levels, "I")))}, V {N(Num(At(levels, "V")))}";
        foreach (var group in (At(facts, "log", "groups") as JsonArray ?? []).OfType<JsonObject>().Where(g => Str(At(g, "at")) != null).Take(20))
            yield return $"{w.T("Fehlerort", "Error origin")}: {Area(Str(At(group, "area")))} | {TypeText(Str(At(group, "type")))} | {(Str(At(group, "at")) is { } at && OriginText().IsMatch(at) ? at : "?")}";

        if (At(facts, "unavailable") is JsonObject missing && missing.Count > 0)
            yield return $"{w.T("Nicht ermittelbar", "Not available")}: {string.Join(", ", missing.Select(kv => $"{Token(kv.Key)} ({Token(Str(kv.Value))})"))}";
    }

    // ---------------- limits ----------------

    /// <summary>Shortens the longest of the flexible lines (the person's words, the verdict, system and errors) until
    /// the summary fits <see cref="SummaryMax"/> characters; as a last resort lines are dropped from its end (the
    /// divider stays).</summary>
    internal static void FitSummary(List<string> lines, IReadOnlySet<int> flexible, int max = SummaryMax)
    {
        int Total() => lines.Sum(l => l.Length) + Math.Max(0, lines.Count - 1);
        while (Total() > max)
        {
            var longest = flexible.Where(i => i < lines.Count && lines[i].Length > 60).OrderByDescending(i => lines[i].Length).FirstOrDefault(-1);
            if (longest < 0) break;
            lines[longest] = Clip(lines[longest], Math.Max(60, lines[longest].Length - (Total() - max)));
        }
        while (Total() > max && lines.Count > 2) lines.RemoveAt(lines.Count - 2);
        if (Total() > max) for (var i = 0; i < lines.Count; i++) lines[i] = Clip(lines[i], Math.Max(1, max / Math.Max(1, lines.Count) - 1));
    }

    /// <summary>Keeps the file below <paramref name="target"/> bytes by dropping the oldest error groups first, and below
    /// <paramref name="hard"/> bytes in any case by cutting lines from the end; the last line (the end marker) stays and
    /// a note says how many lines were cut.</summary>
    internal static List<Line> LimitSize(List<Line> body, int fixedBytes, bool english, int target = TargetBytes, int hard = HardBytes)
    {
        static int Size(Line line) => Encoding.UTF8.GetByteCount(line.Text) + 1;
        var total = fixedBytes + body.Sum(Size);
        if (total <= target || body.Count == 0) return body;
        var result = new List<Line>(body);
        var cut = 0;
        foreach (var line in body.Where(l => l.LogLast != null).OrderBy(l => l.LogLast))
        {
            if (total <= target) break;
            var index = result.IndexOf(line);
            if (index < 0) continue;
            result.RemoveAt(index); total -= Size(line); cut++;
        }
        var end = result[^1];
        result.RemoveAt(result.Count - 1);
        total -= Size(end);
        var room = hard - Size(end) - 200;
        while (result.Count > 0 && total > room) { total -= Size(result[^1]); result.RemoveAt(result.Count - 1); cut++; }
        if (cut > 0) result.Add(new Line(english ? $"Shortened: {cut} lines (oldest error groups first)" : $"Gekürzt: {cut} Zeilen (älteste Fehlergruppen zuerst)"));
        result.Add(end);
        return result;
    }

    // ---------------- helpers ----------------

    /// <summary>Runs one part of the text; a part that fails (it should not) becomes "nicht ermittelbar: render".</summary>
    private static void Safe(List<string> target, Words w, Func<IEnumerable<string>> lines, HashSet<int>? flexible = null)
    {
        try
        {
            foreach (var line in lines().ToList()) { flexible?.Add(target.Count); target.Add(line); }
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Warn("report-render", ex);
            target.Add(w.Missing("render"));
        }
    }

    private static IEnumerable<string> Warnings(ReportRedactor.Hits hits, bool english)
    {
        string T(string de, string en) => english ? en : de;
        var kinds = hits.Kinds;
        if (kinds.Contains(ReportRedactor.Kind.User)) yield return T("Dein Text enthielt deinen Benutzernamen; er wurde ersetzt.", "Your text contained your user name; it was replaced.");
        if (kinds.Contains(ReportRedactor.Kind.Pc) || kinds.Contains(ReportRedactor.Kind.Domain)) yield return T("Dein Text enthielt den Namen deines PCs; er wurde ersetzt.", "Your text contained your PC's name; it was replaced.");
        if (kinds.Contains(ReportRedactor.Kind.Profile) || kinds.Contains(ReportRedactor.Kind.OneDrive) || kinds.Contains(ReportRedactor.Kind.Folder))
            yield return T("Dein Text enthielt einen persönlichen Ordnerpfad; er wurde ersetzt.", "Your text contained a personal folder path; it was replaced.");
        if (kinds.Contains(ReportRedactor.Kind.Sid)) yield return T("Dein Text enthielt die Kennung deines Windows-Kontos; sie wurde ersetzt.", "Your text contained your Windows account id; it was replaced.");
        if (kinds.Contains(ReportRedactor.Kind.Host)) yield return T("Dein Text enthielt die Adresse deines Home Assistant; sie wurde ersetzt.", "Your text contained your Home Assistant address; it was replaced.");
        if (kinds.Any(k => k > ReportRedactor.Kind.Folder)) yield return T("Dein Text enthielt Namen aus deinem Dashboard (Geräte, Titel, Konten); sie wurden ersetzt.", "Your text contained names from your dashboard (devices, titles, accounts); they were replaced.");
        if (hits.Patterns) yield return T("Dein Text enthielt Pfade, Adressen oder Schlüssel; sie wurden ersetzt.", "Your text contained paths, addresses or keys; they were replaced.");
    }

    private static string UserLineRemoved(bool english) => english
        ? "A line of your text was removed because it still contained personal data."
        : "Eine Zeile deines Textes wurde entfernt, weil sie noch persönliche Angaben enthielt.";

    private static string CategoryName(string? category, Words w) => category switch
    {
        ReportCategories.Start => w.T("Start", "Start") + " (start)",
        ReportCategories.Display => w.T("Anzeige", "Display") + " (display)",
        ReportCategories.Widget => "Widget (widget)",
        ReportCategories.SmartHome => w.T("Smart Home", "Smart home") + " (smarthome)",
        ReportCategories.Agents => w.T("KI-Agenten", "AI agents") + " (agents)",
        ReportCategories.Media => w.T("Medien", "Media") + " (media)",
        ReportCategories.Sensors => w.T("Sensoren", "Sensors") + " (sensors)",
        ReportCategories.Update => "Update (update)",
        ReportCategories.Performance => w.T("Leistung", "Performance") + " (performance)",
        ReportCategories.Other => w.T("Sonstiges", "Other") + " (other)",
        _ => w.T("nicht angegeben", "not given"),
    };

    private static string FrequencyName(string? frequency, Words w) => frequency switch
    {
        "always" => w.T("immer", "always") + " (always)",
        "sometimes" => w.T("manchmal", "sometimes") + " (sometimes)",
        "once" => w.T("einmal", "once") + " (once)",
        _ => w.T("nicht angegeben", "not given"),
    };

    private static string Confidence(string? confidence, Words w) => confidence switch
    {
        "sure" => w.T("sicher", "sure"), "likely" => w.T("wahrscheinlich", "likely"), "possible" => w.T("möglich", "possible"), _ => "?",
    };

    private static string MonitorText(JsonNode? monitor, Words w)
    {
        var scale = Num(At(monitor, "scale")) is { } s ? (s <= 4 ? s * 100 : s) : (double?)null;
        var flags = new List<string>();
        if (Bool(At(monitor, "primary")) == true) flags.Add(w.T("Haupt", "primary"));
        if (Bool(At(monitor, "portrait")) == true) flags.Add(w.T("hoch", "portrait"));
        if (Bool(At(monitor, "touch")) == true) flags.Add("Touch");
        return $"{N(Num(At(monitor, "width")))}x{N(Num(At(monitor, "height")))} @{N(scale)} %{(flags.Count > 0 ? " (" + string.Join(", ", flags) + ")" : "")}";
    }

    /// <summary>"IOException 0x80070005 &lt;time&gt;" of the CPU sensor service as type, code and relative time.</summary>
    private static string SensorError(string? text, Words w)
    {
        if (text == null) return "-";
        var parts = text.Split(' ');
        if (parts.Length != 3 || !TypeName().IsMatch(parts[0]) || !HexCode().IsMatch(parts[1])) return "?";
        return $"{parts[0]} {parts[1]}, {(DateTimeOffset.TryParse(parts[2], CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? w.Ago(at) : "-")}";
    }

    private static string CheckValue(JsonNode? value, Words w)
    {
        if (value is null) return "-";
        if (Bool(value) is { } flag) return flag ? "true" : "false";
        if (Num(value) is { } number) return N(number, 2);
        if (Str(value) is { } text) return text.Length == 0 ? "-" : StatusPattern().IsMatch(text) ? text : w.T("(verworfen)", "(dropped)");
        return w.T("(verworfen)", "(dropped)");
    }

    /// <summary>An own text of a rule (title, fix): one line, at most <paramref name="max"/> characters.</summary>
    private static string OwnText(string? text, int max) => ReportRequest.CleanText(text, max) is { Length: > 0 } clean ? clean : "-";
    private static string RuleId(string? rule) => rule != null && RulePattern().IsMatch(rule) ? rule : "?";
    private static string Level(string? level) => level is "E" or "W" or "D" or "I" or "V" ? level : "?";
    private static string Area(string? area) => area != null && AreaPattern().IsMatch(area) ? area : "?";
    private static string TypeText(string? type) => type == null ? "-" : TypeName().IsMatch(type) ? type : "?";
    private static string Code(double? code) => code is { } c && c >= int.MinValue && c <= int.MaxValue ? "0x" + ((int)c).ToString("X8", CultureInfo.InvariantCulture) : "-";
    private static string Token(string? text) => Token(text, "-") ?? "-";
    private static string? Token(string? text, string? missing) => text == null ? missing : TokenPattern().IsMatch(text) ? text : "?";
    private static string Status(string? text, Words w) => text == null ? "-" : !StatusPattern().IsMatch(text) ? "other" : w.English ? ReportStatus.InEnglish(text) : text;

    private static string N(double? value, int digits = 0)
    {
        if (value is not { } number || !double.IsFinite(number)) return "-";
        return Math.Round(number, digits).ToString(digits == 0 ? "0" : "0." + new string('#', digits), CultureInfo.InvariantCulture);
    }

    internal static string Clip(string text, int max) => text.Length <= max ? text : text[..Math.Max(0, max - 1)].TrimEnd() + "…";

    private static JsonNode? At(JsonNode? node, params string[] path)
    {
        foreach (var key in path)
            if (node is not JsonObject fields || !fields.TryGetPropertyValue(key, out node)) return null;
        return node;
    }
    private static string? Str(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    private static bool? Bool(JsonNode? node) => node is JsonValue value && value.TryGetValue<bool>(out var flag) ? flag : null;
    private static double? Num(JsonNode? node)
    {
        if (node is not JsonValue value) return null;
        if (value.TryGetValue<double>(out var d)) return d;
        if (value.TryGetValue<int>(out var i)) return i;
        if (value.TryGetValue<long>(out var l)) return l;
        if (value.TryGetValue<float>(out var f)) return f;
        if (value.TryGetValue<decimal>(out var m)) return (double)m;
        return null;
    }
    private static DateTimeOffset? Time(JsonNode? node)
    {
        if (node is not JsonValue value) return null;
        if (value.TryGetValue<DateTimeOffset>(out var time)) return time;
        if (value.TryGetValue<DateTime>(out var date)) return new DateTimeOffset(DateTime.SpecifyKind(date, date.Kind == DateTimeKind.Unspecified ? DateTimeKind.Utc : date.Kind));
        return value.TryGetValue<string>(out var text) && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed) ? parsed : null;
    }

    /// <summary>The interface language and the report's time for texts and relative times.</summary>
    private sealed class Words(bool english, DateTimeOffset now)
    {
        public bool English { get; } = english;
        public DateTimeOffset Now { get; } = now;
        public string T(string german, string englishText) => English ? englishText : german;
        public string YesNo(bool? value) => value switch { true => T("ja", "yes"), false => T("nein", "no"), _ => "-" };
        public string Missing(string reason) => T("nicht ermittelbar: ", "not available: ") + (ReasonPattern().IsMatch(reason) ? reason : "other");
        public string Ago(DateTimeOffset? at)
        {
            if (at is not { } time) return "-";
            var span = Now - time;
            if (span < TimeSpan.Zero) span = TimeSpan.Zero;
            var amount = span.TotalSeconds < 60 ? $"{(int)span.TotalSeconds} s"
                : span.TotalMinutes < 60 ? $"{(int)span.TotalMinutes} min"
                : span.TotalHours < 48 ? $"{(int)span.TotalHours} h"
                : $"{(int)span.TotalDays} d";
            return English ? amount + " ago" : "vor " + amount;
        }
    }

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._:+\-]{0,59}$", RegexOptions.CultureInvariant)]
    private static partial Regex TokenPattern();
    // An own short status text ("Verbunden", "Die Sensoren antworten nicht."): letters, digits and plain punctuation.
    [GeneratedRegex(@"^[\p{L}\p{N}][\p{L}\p{N} .,:;!?()'’/+%…\-–]{0,119}$", RegexOptions.CultureInvariant)]
    private static partial Regex StatusPattern();
    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9_.\-]{0,59}$", RegexOptions.CultureInvariant)]
    private static partial Regex CheckKey();
    [GeneratedRegex(@"^[A-Z][A-Z0-9]{1,15}(?:-[A-Z0-9]{1,20}){0,4}$", RegexOptions.CultureInvariant)]
    private static partial Regex RulePattern();
    [GeneratedRegex(@"^docs/[A-Za-z0-9/_.\-]{1,120}(?:#[A-Za-z0-9_\-]{1,80})?$", RegexOptions.CultureInvariant)]
    private static partial Regex DocsPath();
    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9_.:\-]{0,59}$", RegexOptions.CultureInvariant)]
    private static partial Regex AreaPattern();
    [GeneratedRegex(@"^[A-Za-z_][A-Za-z0-9_.`]{0,79}$", RegexOptions.CultureInvariant)]
    private static partial Regex TypeName();
    [GeneratedRegex(@"^0x[0-9A-Fa-f]{1,16}$", RegexOptions.CultureInvariant)]
    private static partial Regex HexCode();
    [GeneratedRegex(@"^[0-9]{3,6}(?:\.[0-9]{1,6})?$", RegexOptions.CultureInvariant)]
    private static partial Regex BuildText();
    [GeneratedRegex(@"^[0-9]{1,4}(?:\.[0-9]{1,6}){1,3}$", RegexOptions.CultureInvariant)]
    private static partial Regex BrowserVersion();
    [GeneratedRegex(@"^[A-Za-z0-9_.`<>\[\], ]{1,200}$", RegexOptions.CultureInvariant)]
    private static partial Regex OriginText();
    [GeneratedRegex(@"^[A-Za-z]{1,30}(?::[A-Za-z_][A-Za-z0-9_]{0,79})?$", RegexOptions.CultureInvariant)]
    private static partial Regex ReasonPattern();
}

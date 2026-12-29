using System.Net;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Report;

namespace EmberDeck.Tests;

/// <summary>The report text (ReportText): sections and fixed lines, the allowlist, the limits, the id, the request
/// checks and what report.save writes.</summary>
public sealed class ReportTextTests
{
    [Fact]
    public async Task The_report_has_its_summary_sections_and_end_in_order()
    {
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(what: "Das Wetter-Widget bleibt leer", expected: "Temperatur", steps: "Seite wechseln"), ReportCanaries.Redactor());
        var lines = report.Text.Split('\n');
        Assert.Equal("== EmberDeck Fehlerbericht ==", lines[0]);
        Assert.Equal("schema: 1", lines[1]);
        Assert.Equal("ID: " + ReportCanaries.Id, lines[2]);
        Assert.Matches(@"^Erstellt: 2026-12-13, 14 Uhr \(UTC\+1\)$", lines[3]);
        Assert.StartsWith("Version: 0.27.0 (Setup) | seit: vor 2 d, vorher 0.25.2", lines[4], StringComparison.Ordinal);
        Assert.Equal("Bereich: Smart Home (smarthome) | Häufigkeit: manchmal (sometimes) | Quelle: panel", lines[5]);
        Assert.Equal("Was ist passiert: Das Wetter-Widget bleibt leer", lines[6]);
        Assert.Equal("Kurzfazit: 1 Verdachtsursache – SYS-SAC: Smart App Control blockiert Teile (wahrscheinlich)", lines[7]);
        Assert.Equal("System: Windows Professional 24H2 (Build 26100.2605, X64) | Bildschirme: 2 – 2560x1440 @125 % (Haupt), 1540x720 @100 % (Touch)", lines[8]);
        Assert.Equal("Fehler 24 h: 2 Arten, 3 Einträge | Letzte Sitzung: unerwartet beendet", lines[9]);
        Assert.Equal("----- Ende der Kurzfassung -----", lines[10]);
        Assert.Equal(string.Join("\n", lines.Take(11)), report.Summary);
        Assert.StartsWith(report.Summary + "\n", report.Text, StringComparison.Ordinal);

        string[] sections = ["== Verdachtsursachen ==", "== Nutzerangaben ==", "== Systemfakten ==", "== Prüfungen ==", "== Fehlerübersicht (24 h) ==", "== Letzte Aktionen ==", "== Technische Details ==", "== Ende " + ReportCanaries.Id + " =="];
        var positions = sections.Select(s => Array.IndexOf(lines, s)).ToArray();
        Assert.All(positions, p => Assert.True(p > 10));
        Assert.Equal(positions.Order(), positions);
        Assert.Contains("SYS-SAC | wahrscheinlich | Smart App Control blockiert Teile | Smart App Control prüfen | docs/troubleshooting.md#smart-app-control", lines);
        Assert.Contains("Was erwartet: Temperatur", lines);
        Assert.Contains("Schritte: Seite wechseln", lines);
        Assert.Contains("ha.reachable: true", lines);
        Assert.Contains("ha.entities: 42", lines);
        Assert.Contains("vor 5 min | E | poll-fail-audio | COMException | 0x80004005 | 2", lines);
        Assert.Contains("vor 4 min | W | ha-connect | TimeoutException | 0x80131505 | 1", lines);
        Assert.DoesNotContain(lines, l => l.Contains("old-problem", StringComparison.Ordinal));
        Assert.Contains("vor 5 min | host | ha | state | connected", lines);
        Assert.Contains("WebView2: 131.0.2903.112", lines);
        Assert.Contains("Fehlerort: poll-fail-audio | COMException | AudioService.Current < MainWindow.PollAsync", lines);
        Assert.Contains(lines, l => l.StartsWith("Hänger (Sitzung): 2, längster 7400 ms, zuletzt vor 10 min", StringComparison.Ordinal));
        Assert.Contains(lines, l => l.StartsWith("Leistung: CPU 3.2 %", StringComparison.Ordinal));
        Assert.Equal("EmberDeck-Bericht-" + ReportCanaries.Id + ".txt", report.FileName);
        Assert.Equal(0, report.RemovedLines);
    }

    [Fact]
    public async Task The_English_report_uses_English_headings_and_file_name()
    {
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(category: null), ReportCanaries.Redactor(english: true), english: true);
        var lines = report.Text.Split('\n');
        Assert.Equal("== EmberDeck problem report ==", lines[0]);
        Assert.Matches(@"^Created: 2026-12-13, 14:00 \(UTC\+1\)$", lines[3]);
        Assert.Equal("Area: not given | Frequency: sometimes (sometimes) | Source: panel", lines[5]);
        Assert.Equal("What happened: (not given)", lines[6]);
        Assert.Contains("----- End of summary -----", lines);
        Assert.Contains("== Suspected causes ==", lines);
        Assert.Contains("== End " + ReportCanaries.Id + " ==", lines);
        Assert.Equal("EmberDeck-Report-" + ReportCanaries.Id + ".txt", report.FileName);
        Assert.StartsWith("Version: 0.27.0 (Setup) | since: 2 d ago, previously 0.25.2", lines[4], StringComparison.Ordinal);
        Assert.Contains("Home Assistant: Connected", lines);
        Assert.Contains("Codex: Connected", lines);
        Assert.Contains("Discord: ready yes, message Checking Discord.", lines);
    }

    [Fact]
    public void Every_status_text_of_the_host_has_an_English_text_for_the_report()
    {
        static string Describe(Exception error) => ServiceErrors.Describe(error, "Home Assistant");
        static string Refused(HttpStatusCode status) => ServiceErrors.Status(status, "Home Assistant");
        string[] statuses =
        [
            .. DiagnosticReport.DiscordMessages, HomeAssistantService.TokenInvalid, HomeAssistantService.ConfigBroken, HomeAssistantService.CertificateChanged,
            Describe(new AuthenticationException()), Describe(new HttpRequestException("x", new SocketException((int)SocketError.HostNotFound))),
            Describe(new SocketException((int)SocketError.ConnectionRefused)), Describe(new TimeoutException()), Describe(new JsonException()), Describe(new IOException()),
            Describe(new InvalidCastException()), Refused(HttpStatusCode.Unauthorized), Refused(HttpStatusCode.TooManyRequests), Refused(HttpStatusCode.BadGateway), Refused(HttpStatusCode.NotFound),
        ];
        Assert.All(statuses, german =>
        {
            var english = ReportStatus.InEnglish(german);
            Assert.NotEqual(german, english);
            Assert.DoesNotMatch("[äöüßÄÖÜ]|[{}]", english);
        });
        Assert.Equal("Home Assistant has a problem right now (error 502).", ReportStatus.InEnglish(Refused(HttpStatusCode.BadGateway)));
        Assert.Equal("Home Assistant answers with error 404.", ReportStatus.InEnglish(Refused(HttpStatusCode.NotFound)));
        // A technical word or a text nobody listed stays as it is.
        Assert.Equal("idle", ReportStatus.InEnglish("idle"));
    }

    [Fact]
    public async Task Unknown_fact_keys_never_appear()
    {
        const string canary = "CanaryLeakValue7Q";
        var sources = ReportCanaries.Sources(checks: (_, _, _) => Task.FromResult(new JsonObject { ["ok"] = true, ["bad key!"] = canary, ["text"] = canary + "\\x" }));
        var inner = sources.Base;
        sources = new ReportSources
        {
            Limit = Hang.Limit, // no part runs out of time on a busy PC
            Base = (lines, since) =>
            {
                var facts = inner(lines, since);
                facts["secret"] = canary;
                facts["system"]!["hostName"] = canary;
                facts["app"]!["dataDir"] = canary;
                facts["app"]!["repository"] = canary;
                facts["integrations"]!["homeAssistantUrl"] = canary;
                facts["monitors"]![0]!["deviceName"] = canary;
                facts["log"]!["groups"]![0]!["detail"] = canary;
                facts["security"] = new JsonObject { ["signature"] = new JsonObject { ["state"] = "trusted", ["publisher"] = canary }, ["components"] = new JsonArray(new JsonObject { ["id"] = "programs", ["state"] = "blocked", ["detail"] = canary }) };
                return facts;
            },
            LogLines = sources.LogLines, Crash = sources.Crash, BrowserFailures = sources.BrowserFailures, Hangs = sources.Hangs, Perf = sources.Perf,
            Checks = sources.Checks, Rules = sources.Rules, HostBreadcrumbs = sources.HostBreadcrumbs, Install = sources.Install,
        };
        // Switched off on purpose: only the allowlist of the renderer stands between the facts and the text here.
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, sources);
        Assert.DoesNotContain(canary, report.Text, StringComparison.Ordinal);
        Assert.Contains("Signatur: trusted", report.Text, StringComparison.Ordinal);
        Assert.Contains("ok: true", report.Text, StringComparison.Ordinal);
        Assert.Contains("text: (verworfen)", report.Text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_summary_never_exceeds_1500_characters()
    {
        var findings = Enumerable.Range(0, 50).Select(i => new Finding("RULE-" + i, "possible", new string('T', 400), "x", new string('F', 400), null, null)).ToArray();
        var snapshot = ReportCanaries.Snapshot();
        snapshot["monitors"] = new JsonArray(Enumerable.Range(0, 12).Select(_ => (JsonNode)new JsonObject { ["width"] = 3840, ["height"] = 2160, ["scale"] = 1.5, ["primary"] = true, ["portrait"] = true, ["touch"] = true }).ToArray());
        var sources = ReportCanaries.Sources(snapshot, rules: (_, _) => findings);
        // Short known values grow when replaced ("abcd" → "<gerät-12>"): the limit holds after redaction.
        var known = Enumerable.Range(0, 30).Select(i => new ReportRedactor.KnownValue("Wort" + (char)('a' + i % 26) + i, ReportRedactor.Kind.Device)).ToArray();
        var redactor = ReportRedactor.Create(known, false, "example-owner/EmberDeck");
        var what = string.Join(" ", known.Select(k => k.Value));
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(what: what), redactor, sources);
        Assert.True(report.Summary.Length <= ReportText.SummaryMax, report.Summary.Length.ToString());
        Assert.EndsWith("----- Ende der Kurzfassung -----", report.Summary, StringComparison.Ordinal);
        Assert.StartsWith(report.Summary + "\n", report.Text, StringComparison.Ordinal);

        var lines = Enumerable.Range(0, 12).Select(i => new string((char)('a' + i), 400)).ToList();
        ReportText.FitSummary(lines, new HashSet<int> { 3, 4, 5 });
        Assert.True(string.Join("\n", lines).Length <= ReportText.SummaryMax);
    }

    [Fact]
    public void The_file_stays_below_200_KB_by_cutting_the_oldest_error_groups_and_never_exceeds_1_MB()
    {
        var start = DateTimeOffset.UnixEpoch.AddYears(56);
        var body = Enumerable.Range(0, 5000).Select(i => new ReportText.Line($"log row {i} " + new string('x', 290), LogLast: start.AddMinutes(i))).ToList();
        body.Insert(0, new ReportText.Line("== Fehlerübersicht (24 h) =="));
        body.Add(new ReportText.Line("== Ende " + ReportCanaries.Id + " =="));
        var limited = ReportText.LimitSize(body, 1500, english: false);
        var bytes = limited.Sum(l => Encoding.UTF8.GetByteCount(l.Text) + 1) + 1500;
        Assert.True(bytes <= ReportText.TargetBytes, bytes.ToString());
        Assert.Equal("== Ende " + ReportCanaries.Id + " ==", limited[^1].Text);
        Assert.StartsWith("Gekürzt: ", limited[^2].Text, StringComparison.Ordinal);
        // The newest rows stay.
        Assert.Contains(limited, l => l.Text.StartsWith("log row 4999 ", StringComparison.Ordinal));
        Assert.DoesNotContain(limited, l => l.Text.StartsWith("log row 0 ", StringComparison.Ordinal));

        var plain = Enumerable.Range(0, 5000).Select(i => new ReportText.Line($"fact {i} " + new string('y', 400))).ToList();
        plain.Add(new ReportText.Line("== End =="));
        var hard = ReportText.LimitSize(plain, 1500, english: true);
        Assert.True(hard.Sum(l => Encoding.UTF8.GetByteCount(l.Text) + 1) + 1500 <= ReportText.HardBytes);
        Assert.Equal("== End ==", hard[^1].Text);
        Assert.StartsWith("Shortened: ", hard[^2].Text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_report_with_every_limit_reached_stays_small()
    {
        var log = Enumerable.Range(0, 3000).Select(i => ReportCanaries.Line(ReportCanaries.Now.AddMinutes(-i % 1400), "E", "area-" + i, "IOException", i, "Some.Type < Other.Method")).ToList();
        var checks = new JsonObject();
        for (var i = 0; i < 400; i++) checks["check-" + i] = new string('v', 100);
        var crumbs = Enumerable.Range(0, 80).Select(i => (JsonNode)new JsonObject { ["at"] = ReportCanaries.Now.AddSeconds(-i).ToUnixTimeMilliseconds(), ["area"] = "page", ["key"] = "open", ["value"] = "p" + i }).ToArray();
        var sources = ReportCanaries.Sources(checks: (_, _, _) => Task.FromResult(checks));
        sources = new ReportSources
        {
            Limit = sources.Limit, Base = sources.Base, LogLines = () => log, Crash = sources.Crash, BrowserFailures = sources.BrowserFailures, Hangs = sources.Hangs, Perf = sources.Perf,
            Checks = sources.Checks, Rules = sources.Rules, HostBreadcrumbs = sources.HostBreadcrumbs, Install = sources.Install,
        };
        var request = ReportRequest.Read(new JsonObject { ["what"] = new string('w', 500), ["expected"] = new string('e', 3000), ["steps"] = new string('s', 3000), ["breadcrumbs"] = new JsonArray(crumbs) });
        var report = await ReportCanaries.BuildAsync(request, ReportCanaries.Redactor(), sources);
        Assert.True(report.Bytes < ReportText.TargetBytes, report.Bytes.ToString());
        Assert.True(report.Summary.Length <= ReportText.SummaryMax);
        Assert.Equal(200, report.Text.Split('\n').Count(l => l.StartsWith("check-", StringComparison.Ordinal)));
        // The newest 30 steps: all of them from the interface here (the host's step is older).
        Assert.Equal(ReportText.CrumbsShown, report.Text.Split('\n').Count(l => l.Contains(" | ui | page | open | ", StringComparison.Ordinal)));
        Assert.DoesNotContain(" | host | ", report.Text, StringComparison.Ordinal);
    }

    [Fact]
    public void Report_ids_are_random_readable_and_dated()
    {
        var ids = Enumerable.Range(0, 1000).Select(_ => ReportId.New(ReportCanaries.Now)).ToArray();
        Assert.All(ids, id => Assert.Matches("^ED-261213-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$", id));
        Assert.All(ids, id => Assert.True(ReportId.Valid(id)));
        Assert.True(ids.Distinct().Count() > 990);
        Assert.DoesNotContain(ids, id => id[10..].IndexOfAny(['0', 'O', '1', 'I']) >= 0);
        Assert.False(ReportId.Valid("ED-261213-K7Q0"));
        Assert.False(ReportId.Valid(@"..\ED-261213-K7QF"));
    }

    [Fact]
    public async Task What_report_save_writes_is_exactly_the_preview()
    {
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(what: "Umlaute äöü – ok"), ReportCanaries.Redactor());
        var folder = Path.Combine(TestDataFolder.Root, "report-save-" + Guid.NewGuid().ToString("N"));
        var target = ReportFiles.Target;
        string path;
        try { ReportFiles.Target = () => folder; path = ReportFiles.Write(report); }
        finally { ReportFiles.Target = target; }
        Assert.Equal(Path.Combine(folder, "EmberDeck-Bericht-" + ReportCanaries.Id + ".txt"), path);
        var written = File.ReadAllBytes(path);
        Assert.Equal(new UTF8Encoding(false).GetBytes(report.Text), written);
        Assert.Equal(report.Bytes, written.Length);
        Assert.NotEqual(0xEF, written[0]);

        var preview = JsonSerializer.SerializeToNode(report.Preview(), JsonOptions.Default)!.AsObject();
        Assert.Equal(["id", "text", "summary", "findings", "removedLines", "warnings", "bytes"], preview.Select(kv => kv.Key));
        Assert.Equal(report.Text, preview["text"]!.GetValue<string>());
        Assert.Equal(report.Bytes, preview["bytes"]!.GetValue<int>());
        var finding = preview["findings"]![0]!.AsObject();
        Assert.Equal(["rule", "confidence", "title", "explanation", "fix", "action", "docs"], finding.Select(kv => kv.Key));
        Assert.Equal("settings", finding["action"]!["kind"]!.GetValue<string>());
        Assert.Equal("security", finding["action"]!["target"]!.GetValue<string>());
    }

    [Fact]
    public void A_bad_id_never_becomes_a_file_name()
    {
        var bad = new ReportDocument(@"..\..\x", "text", "text", [], 0, [], @"..\..\x.txt");
        var target = ReportFiles.Target;
        try
        {
            ReportFiles.Target = () => TestDataFolder.Root;
            Assert.Throws<InvalidDataException>(() => ReportFiles.Write(bad));
        }
        finally { ReportFiles.Target = target; }
    }

    [Fact]
    public void The_request_is_checked_and_cut_to_length()
    {
        var request = ReportRequest.Read(new JsonObject
        {
            ["category"] = "nonsense", ["frequency"] = "daily", ["source"] = "elsewhere", ["errorKey"] = "Bad Key!",
            ["what"] = "Zeile eins\r\nZeile\u0000 zwei\u202E\u200B  mit   Leerzeichen\n\n" + new string('x', 400),
            ["expected"] = new string('e', 1200),
        });
        Assert.Null(request.Category);
        Assert.Null(request.Frequency);
        Assert.Equal("panel", request.Source);
        Assert.Null(request.ErrorKey);
        Assert.StartsWith("Zeile eins / Zeile zwei mit Leerzeichen / xxx", request.What, StringComparison.Ordinal);
        Assert.Equal(ReportRequest.WhatMax, request.What.Length);
        Assert.Equal(ReportRequest.TextMax, request.Expected.Length);
        Assert.DoesNotContain(request.What, c => char.IsControl(c) || char.GetUnicodeCategory(c) == System.Globalization.UnicodeCategory.Format);

        var good = ReportRequest.Read(new JsonObject { ["category"] = "agents", ["frequency"] = "once", ["source"] = "toast", ["errorKey"] = "ha.auth.refused" });
        Assert.Equal(("agents", "once", "toast", "ha.auth.refused"), (good.Category, good.Frequency, good.Source, good.ErrorKey));
        Assert.Equal("quick", ReportRequest.Quick.Source);
        Assert.Throws<InvalidDataException>(() => ReportRequest.Read(new JsonObject { ["what"] = 5 }));
        Assert.Equal("", ReportRequest.Read(null).What);
        // A character is never cut in two.
        var emoji = ReportRequest.CleanText(new string('a', 199) + "😀", 200);
        Assert.Equal(199, emoji.Length);
    }

    [Fact]
    public void Interface_breadcrumbs_are_checked_and_the_newest_50_kept()
    {
        var at = ReportCanaries.Now.ToUnixTimeMilliseconds();
        var items = new JsonArray(
            new JsonObject { ["at"] = at, ["area"] = "settings", ["key"] = "open", ["value"] = "report" },
            new JsonObject { ["at"] = at, ["area"] = "Settings", ["key"] = "open" },
            new JsonObject { ["at"] = at, ["area"] = "page", ["key"] = "open", ["value"] = "Meine Seite" },
            new JsonObject { ["at"] = at, ["area"] = "page", ["key"] = "open", ["value"] = new string('v', 41) },
            new JsonObject { ["at"] = "now", ["area"] = "page", ["key"] = "open" },
            new JsonObject { ["area"] = "page", ["key"] = "open" },
            new JsonObject { ["at"] = at, ["area"] = "page", ["key"] = "open", ["value"] = 5 },
            new JsonObject { ["at"] = at, ["area"] = "page", ["key"] = "o pen" },
            "text");
        var kept = ReportRequest.ReadBreadcrumbs(items);
        var crumb = Assert.Single(kept);
        Assert.Equal(("settings", "open", "report"), (crumb.Area, crumb.Key, crumb.Value));
        Assert.Equal(ReportCanaries.Now.ToUnixTimeMilliseconds(), crumb.At.ToUnixTimeMilliseconds());

        var many = new JsonArray(Enumerable.Range(0, 60).Select(i => (JsonNode)new JsonObject { ["at"] = at + i, ["area"] = "view", ["key"] = "show", ["value"] = "v" + i }).ToArray());
        var newest = ReportRequest.ReadBreadcrumbs(many);
        Assert.Equal(ReportRequest.BreadcrumbMax, newest.Count);
        Assert.Equal("v59", newest[^1].Value);
        Assert.Equal("v10", newest[0].Value);
    }

    [Fact]
    public void Host_and_interface_steps_are_mixed_by_time()
    {
        var host = new[] { new Breadcrumb(ReportCanaries.Now.AddSeconds(-30), "ha", "state", "lost"), new Breadcrumb(ReportCanaries.Now.AddSeconds(-10), "ha", "state", "connected") };
        var request = ReportCanaries.Request() with { UiBreadcrumbs = [new Breadcrumb(ReportCanaries.Now.AddSeconds(-20), "settings", "open", "ha")] };
        var report = ReportText.Build(new CollectedReport(new JsonObject(), [], host), request, ReportCanaries.Redactor(), false, ReportCanaries.Now, ReportCanaries.Id);
        var lines = report.Text.Split('\n');
        var start = Array.IndexOf(lines, "== Letzte Aktionen ==");
        Assert.Equal("# Zeit | Quelle | Bereich | Schlüssel | Wert", lines[start + 1]);
        Assert.Equal("vor 30 s | host | ha | state | lost", lines[start + 2]);
        Assert.Equal("vor 20 s | ui | settings | open | ha", lines[start + 3]);
        Assert.Equal("vor 10 s | host | ha | state | connected", lines[start + 4]);
    }

    [Fact]
    public void Missing_parts_are_named_instead_of_failing()
    {
        var facts = new JsonObject { ["unavailable"] = new JsonObject { ["base"] = "timeout", ["crash"] = "error:IOException", ["rules"] = "timeout", ["perf"] = "timeout" } };
        var report = ReportText.Build(new CollectedReport(facts, [], []), ReportRequest.Quick, ReportCanaries.Redactor(), false, ReportCanaries.Now, ReportCanaries.Id);
        Assert.Contains("Kurzfazit: nicht ermittelbar: timeout", report.Summary, StringComparison.Ordinal);
        Assert.Contains("Fehler 24 h: nicht ermittelbar: timeout | Letzte Sitzung: nicht ermittelbar: error:IOException", report.Summary, StringComparison.Ordinal);
        Assert.Contains("Leistung: nicht ermittelbar: timeout", report.Text, StringComparison.Ordinal);
        Assert.Contains("Nicht ermittelbar: base (timeout), crash (error:IOException), rules (timeout), perf (timeout)", report.Text, StringComparison.Ordinal);
        Assert.Contains("Bereich: nicht angegeben | Häufigkeit: nicht angegeben | Quelle: quick", report.Summary, StringComparison.Ordinal);
        Assert.Contains("Version: " + AppInfo.Version + " (?)", report.Summary, StringComparison.Ordinal);
    }

    [Fact]
    public void Prepared_reports_are_kept_five_at_a_time_for_30_minutes()
    {
        var now = ReportCanaries.Now;
        var store = new ReportStore(() => now);
        ReportDocument Doc(int i) => new($"ED-261213-AAA{"23456789"[i]}", "t", "s", [], 0, [], "f");
        for (var i = 0; i < 6; i++) store.Add(Doc(i));
        Assert.Null(store.Get(Doc(0).Id));
        Assert.NotNull(store.Get(Doc(5).Id));
        Assert.NotNull(store.Get(Doc(1).Id));
        now = now.AddMinutes(31);
        Assert.Null(store.Get(Doc(5).Id));
        Assert.Null(store.Get(null));
    }

    [Fact]
    public void Report_commands_keep_their_names_and_the_tray_offers_the_quick_report()
    {
        var bridge = Repository.Read("src/EmberDeck/MainWindow.Bridge.cs");
        foreach (var command in new[] { "report.prepare", "report.save", "report.copySummary", "diagnostics.export", "diagnostics.copy" })
            Assert.Contains($"\"{command}\"", bridge, StringComparison.Ordinal);
        var tray = Repository.Read("src/EmberDeck/Services/TrayService.cs");
        Assert.Contains("Loc.T(\"Problem melden\", \"Report a problem\")", tray, StringComparison.Ordinal);
        Assert.Matches(new Regex(@"menu\.Items\.Add\(_show\); menu\.Items\.Add\(_report\); menu\.Items\.Add\(new WinForms\.ToolStripSeparator\(\)\)"), tray);
        // Explorer by its full path, the file selected; no save dialog any more.
        var files = Repository.Read("src/EmberDeck/Services/Report/ReportFiles.cs");
        Assert.Contains("Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), \"explorer.exe\"), \"/select,\\\"\"", files, StringComparison.Ordinal);
        Assert.DoesNotContain("SaveFileDialog", Repository.Read("src/EmberDeck/MainWindow.Report.cs"), StringComparison.Ordinal);
    }
}

/// <summary>Collecting the facts (ProblemReport): the shape the rules see, time limits, and parts that fail.</summary>
public sealed class ReportCollectTests
{
    [Fact]
    public async Task The_facts_have_the_agreed_shape()
    {
        JsonObject? seenByChecks = null, seenByRules = null;
        string? checkCategory = null;
        var sources = ReportCanaries.Sources(
            checks: (category, facts, _) => { checkCategory = category; seenByChecks = facts; return Task.FromResult(new JsonObject { ["ha.reachable"] = false }); },
            rules: (facts, _) => { seenByRules = facts; return []; });
        var request = ReportRequest.Read(new JsonObject { ["category"] = "smarthome", ["frequency"] = "always", ["source"] = "toast", ["errorKey"] = "ha.auth.refused" });
        var collected = await ProblemReport.CollectAsync(request, sources, ReportCanaries.Now, CancellationToken.None);
        var facts = collected.Facts;
        Assert.Equal("smarthome", checkCategory);
        Assert.Equal(1, facts["context"]!["crash"]!["appCrashes"]!.GetValue<int>());
        Assert.Equal("graphics-nvidia", facts["context"]!["crash"]!["faultModuleClass"]!.GetValue<string>());
        Assert.Equal(1, facts["context"]!["processFailures"]!["gpu"]!.GetValue<int>());
        Assert.Equal(7400, facts["context"]!["hangs"]!["longestMs"]!.GetValue<int>());
        Assert.Equal(3.2, facts["context"]!["perf"]!["cpuPercent"]!.GetValue<double>());
        Assert.Equal("shown", facts["context"]!["perf"]!["refreshPace"]!.GetValue<string>());
        Assert.Equal("smarthome", facts["user"]!["category"]!.GetValue<string>());
        Assert.Equal("always", facts["user"]!["frequency"]!.GetValue<string>());
        Assert.Equal("toast", facts["user"]!["source"]!.GetValue<string>());
        Assert.Equal("ha.auth.refused", facts["user"]!["errorKey"]!.GetValue<string>());
        Assert.Equal("setup", facts["install"]!.GetValue<string>());
        Assert.False(facts["checks"]!["ha.reachable"]!.GetValue<bool>());
        Assert.Empty(facts["unavailable"]!.AsObject());
        Assert.Equal("0.25.2", facts["versionHistory"]!["previous"]!.GetValue<string>());
        Assert.StartsWith(".NET ", facts["runtime"]!["dotnet"]!.GetValue<string>(), StringComparison.Ordinal);
        // The checks see everything but their own result; the rules see the checks too.
        Assert.NotNull(seenByChecks!["context"]);
        Assert.NotNull(seenByChecks["user"]);
        Assert.Null(seenByChecks["checks"]);
        Assert.False(seenByRules!["checks"]!["ha.reachable"]!.GetValue<bool>());
        Assert.Single(collected.HostBreadcrumbs);
        // The log covers the last 24 hours only.
        Assert.DoesNotContain(facts["log"]!["groups"]!.AsArray(), g => g!["area"]!.GetValue<string>() == "old-problem");
        Assert.Equal(2, facts["log"]!["problemKinds"]!.GetValue<int>());
    }

    [Fact]
    public async Task A_collector_whose_parts_all_throw_still_answers()
    {
        var sources = new ReportSources
        {
            Limit = Hang.Limit, // no part runs out of time on a busy PC
            Base = (_, _) => throw new IOException(),
            LogLines = () => throw new UnauthorizedAccessException(),
            Crash = () => throw new InvalidOperationException(),
            BrowserFailures = () => throw new NotImplementedException(),
            Hangs = () => throw new NullReferenceException(),
            Perf = _ => throw new System.ComponentModel.Win32Exception(5),
            Checks = (_, _, _) => Task.FromException<JsonObject>(new TimeoutException()),
            Rules = (_, _) => throw new KeyNotFoundException(),
            HostBreadcrumbs = () => throw new ArgumentException(),
            Install = () => throw new IOException(),
        };
        var collected = await ProblemReport.CollectAsync(ReportCanaries.Request(), sources, ReportCanaries.Now, CancellationToken.None);
        var missing = collected.Facts["unavailable"]!.AsObject();
        foreach (var part in new[] { "base", "crash", "processFailures", "hangs", "perf", "checks", "rules", "breadcrumbs", "install" })
            Assert.True(missing.ContainsKey(part), part);
        Assert.Equal("error:InvalidOperationException", missing["crash"]!.GetValue<string>());
        Assert.Equal("error:Win32Exception", missing["perf"]!.GetValue<string>());
        Assert.Equal(AppInfo.Version, collected.Facts["app"]!["version"]!.GetValue<string>());
        Assert.Empty(collected.Findings);
        Assert.Null(collected.Facts["context"]!["crash"]);
        var report = ReportText.Build(collected, ReportCanaries.Request(), ReportCanaries.Redactor(), false, ReportCanaries.Now, ReportCanaries.Id);
        Assert.Contains("Kurzfazit: nicht ermittelbar: error:KeyNotFoundException", report.Summary, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_collector_whose_parts_never_answer_does_not_hang()
    {
        using var gate = new ManualResetEventSlim(false);
        var never = new TaskCompletionSource<PerfFacts>();
        try
        {
            var sources = new ReportSources
            {
                Base = (_, _) => { gate.Wait(); return new JsonObject(); },
                LogLines = () => [],
                Crash = () => { gate.Wait(); return new CrashFacts(false, false, 0, 0, 0, null, null, null, null); },
                BrowserFailures = () => { gate.Wait(); return new ProcessFailureCounts(0, 0, 0, 0, 0, null, null, null); },
                Hangs = () => { gate.Wait(); return new HangFacts(0, 0, null); },
                Perf = _ => never.Task,
                // Honours the time limit by giving up (cancelled): counts as a timeout like a part that never answers.
                Checks = (_, _, cancel) => Task.Delay(Timeout.Infinite, cancel).ContinueWith(t => t.IsCanceled ? throw new OperationCanceledException(cancel) : new JsonObject(), TaskScheduler.Default),
                Rules = (_, _) => { gate.Wait(); return []; },
                HostBreadcrumbs = () => { gate.Wait(); return []; },
                Install = () => "dev",
                Limit = TimeSpan.FromMilliseconds(300),
            };
            // The parts answer only after this: a collector that waited for one would never come back.
            var collected = await Task.Run(() => ProblemReport.CollectAsync(ReportCanaries.Request(), sources, ReportCanaries.Now, CancellationToken.None)).WaitAsync(Hang.Limit);
            var missing = collected.Facts["unavailable"]!.AsObject();
            foreach (var part in new[] { "base", "crash", "processFailures", "hangs", "perf", "checks", "rules", "breadcrumbs" })
                Assert.Equal("timeout", missing[part]!.GetValue<string>());
            Assert.Equal("panel", collected.Facts["user"]!["source"]!.GetValue<string>());
        }
        finally { gate.Set(); never.TrySetCanceled(); }
    }

    [Fact]
    public void The_version_history_comes_from_the_start_lines()
    {
        var now = ReportCanaries.Now;
        var lines = new[]
        {
            ReportCanaries.Line(now.AddDays(-9), "I", "start", detail: "0.26.0 all-users win26100"),
            ReportCanaries.Line(now.AddDays(-5), "I", "start", detail: "0.27.0 all-users win26100"),
            ReportCanaries.Line(now.AddDays(-4), "I", "start", detail: "0.27.0 all-users win26100"),
            "not json", ReportCanaries.Line(now.AddDays(-3), "I", "start", detail: "garbage text"),
        };
        var history = ProblemReport.VersionHistory(lines, "0.27.0")!;
        Assert.Equal("0.26.0", history["previous"]!.GetValue<string>());
        Assert.True(history["sure"]!.GetValue<bool>());
        Assert.Equal(now.AddDays(-5).ToUniversalTime(), history["since"]!.GetValue<DateTimeOffset>());
        var unsure = ProblemReport.VersionHistory(lines.Skip(1), "0.27.0")!;
        Assert.False(unsure["sure"]!.GetValue<bool>());
        Assert.Null(ProblemReport.VersionHistory(lines, "0.28.0"));
    }

    [Fact]
    public void The_log_summary_can_cover_only_recent_lines_with_levels_and_origins()
    {
        var now = ReportCanaries.Now;
        var summary = DiagnosticReport.SummarizeLog(ReportCanaries.Log(), now.AddHours(-24));
        var groups = summary["groups"]!.AsArray();
        Assert.DoesNotContain(groups, g => g!["area"]!.GetValue<string>() is "old-problem" or "start");
        var audio = groups.Single(g => g!["area"]!.GetValue<string>() == "poll-fail-audio")!;
        Assert.Equal("E", audio["level"]!.GetValue<string>());
        Assert.Equal("AudioService.Current < MainWindow.PollAsync", audio["at"]!.GetValue<string>());
        Assert.Equal(2, summary["levels"]!["E"]!.GetValue<int>());
        Assert.Equal(1, summary["levels"]!["W"]!.GetValue<int>());
        Assert.Equal(1, summary["levels"]!["D"]!.GetValue<int>());
        Assert.Equal(2, summary["problemKinds"]!.GetValue<int>());
        // Without a start time everything counts, as before.
        Assert.Contains(DiagnosticReport.SummarizeLog(ReportCanaries.Log())["groups"]!.AsArray(), g => g!["area"]!.GetValue<string>() == "old-problem");
        // An origin that is not made of frames stays out.
        var odd = DiagnosticReport.SummarizeLog([ReportCanaries.Line(now, "E", "x", "IOException", 1, origin: @"D:\path\file.cs:line 4")]);
        Assert.Null(odd["groups"]![0]!["at"]);
        // The detailed log (V) is counted, but is no problem kind.
        var verbose = DiagnosticReport.SummarizeLog([ReportCanaries.Line(now, "V", "ha-event"), ReportCanaries.Line(now, "V", "ha-event")]);
        Assert.Equal(2, verbose["levels"]!["V"]!.GetValue<int>());
        Assert.Equal(0, verbose["problemKinds"]!.GetValue<int>());
    }

    [Fact]
    public void Only_the_end_of_a_large_log_is_read()
    {
        var folder = Path.Combine(TestDataFolder.Root, "report-log-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, "emberdeck.log");
        File.WriteAllLines(path + ".1", Enumerable.Range(0, 100).Select(i => ReportCanaries.Line(ReportCanaries.Now, "E", "old-" + i)));
        File.WriteAllLines(path, Enumerable.Range(0, 2000).Select(i => ReportCanaries.Line(ReportCanaries.Now, "V", "äreä-" + i)));
        var lines = DiagnosticReport.ReadLog(path, tailBytes: 5000);
        Assert.InRange(lines.Count, 40, 120);
        // Each part starts at a whole line (the cut one is dropped) and ends with the newest line.
        Assert.All(lines, l => Assert.NotNull(JsonNode.Parse(l)));
        Assert.Equal("äreä-1999", JsonNode.Parse(lines[^1])!["area"]!.GetValue<string>());
        Assert.Contains(lines, l => l.Contains("old-99", StringComparison.Ordinal));
        Assert.Equal(2100, DiagnosticReport.ReadLog(path).Count);
    }
}

using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Report;

namespace EmberDeck.Tests;

/// <summary>Artificial personal values (canaries) and the report pieces the tests build from them. Values that look
/// like secrets or private addresses are put together at run time, so the repository's own scanners never see them as
/// literals.</summary>
internal static class ReportCanaries
{
    public static readonly DateTimeOffset Now = new(2026, 12, 13, 14, 25, 0, TimeSpan.FromHours(1));
    public const string Id = "ED-261213-K7QF";

    public const string UserName = "Zoë Müller-Example";
    public const string ShortName = "ZOEMLL~1";
    public const string PcName = "CANARY-PC7";
    public const string HaHost = "canary-ha.example.com";
    public const string Entity = "Canary Küche";
    public const string Mac = "3C-52-82-AA-BB-CC";
    public const string Email = "canary@example.com";
    public static readonly string Profile = string.Join('\\', "C:", "Users", UserName);
    public static readonly string ShortProfile = string.Join('\\', "C:", "Users", ShortName);
    public static readonly string OneDrive = string.Join('\\', "D:", "Cloud", "OneDrive - Canary Org");
    public static readonly string DrivePath = string.Join('\\', "D:", "Canary Daten", "notizen.txt");
    public static readonly string Ip = string.Join('.', 192, 168, 77, 13);
    public static readonly string Jwt = string.Concat("ey", "JhbGciOiJIUzI1NiJ9", ".", "ey", "JzdWIiOiJjYW5hcnkifQ", ".", "c2lnbmF0dXJlLWNhbmFyeQ");
    public static readonly string BearerSecret = string.Concat(Enumerable.Repeat("q7Wz", 8));
    public static readonly string Bearer = "Bearer " + BearerSecret;
    public static readonly string Guid = new System.Guid(0x3f2504e0, 0x4f89, 0x11d3, 0x9a, 0x0c, 0x03, 0x05, 0xe8, 0x2c, 0x33, 0x01).ToString();
    public static readonly string Sid = "S-1-5-21-" + string.Join('-', "1111111111", "2222222222", "3333333333", "1001");
    public static readonly string Hex = string.Concat(Enumerable.Repeat("a1b2", 9));
    public static readonly string Base64 = string.Concat(Enumerable.Repeat("Zm9v", 11)) + "==";

    /// <summary>The values the redactor is told about (layer 1).</summary>
    public static ReportRedactor.KnownValue[] Known =>
    [
        new(UserName, ReportRedactor.Kind.User), new(ShortName, ReportRedactor.Kind.User), new(PcName, ReportRedactor.Kind.Pc),
        new(Profile, ReportRedactor.Kind.Profile), new(ShortProfile, ReportRedactor.Kind.Profile), new(OneDrive, ReportRedactor.Kind.OneDrive),
        new(HaHost, ReportRedactor.Kind.Host), new(Entity, ReportRedactor.Kind.Device), new(Sid, ReportRedactor.Kind.Sid),
    ];

    /// <summary>Every canary as it is looked for in the output (the bearer token by its secret part).</summary>
    public static string[] All => [UserName, ShortName, PcName, Profile, ShortProfile, OneDrive, DrivePath, HaHost, Entity, Ip, Mac, Email, Jwt, BearerSecret, Guid, Sid, Hex, Base64];
    /// <summary>The canaries as they are written into texts (the bearer token with its scheme).</summary>
    public static string[] Written => [UserName, ShortName, PcName, Profile, ShortProfile, OneDrive, DrivePath, HaHost, Entity, Ip, Mac, Email, Jwt, Bearer, Guid, Sid, Hex, Base64];
    /// <summary>Canaries that are replaced wherever they stand, also inside a word (identities of 5+ characters).</summary>
    public static readonly HashSet<string> Anywhere = [UserName, ShortName, PcName, Profile, ShortProfile, OneDrive, HaHost, Sid];

    public static ReportRedactor Redactor(bool english = false) => ReportRedactor.Create(Known, english, "example-owner/EmberDeck");

    /// <summary>The forms a leak can take: raw, JSON-escaped, URL-encoded, with "/" and in upper or lower case (the
    /// search ignores case anyway).</summary>
    public static IEnumerable<string> Forms(string value)
    {
        yield return value;
        yield return JsonSerializer.Serialize(value)[1..^1];
        yield return Uri.EscapeDataString(value);
        yield return value.Replace('\\', '/');
        yield return JsonSerializer.Serialize(value.Replace('\\', '/'))[1..^1];
        yield return value.ToUpperInvariant();
        yield return value.ToLowerInvariant();
    }

    /// <summary>The detector: every canary of which any form appears in the text (case-insensitive).</summary>
    public static string[] Leaked(string text) =>
        All.Where(c => Forms(c).Any(f => text.Contains(f, StringComparison.OrdinalIgnoreCase))).ToArray();

    /// <summary>One way of writing a canary into a text.</summary>
    public static readonly Func<string, string>[] Encodings =
    [
        v => v,
        v => JsonSerializer.Serialize(v)[1..^1],
        v => v.StartsWith("Bearer ", StringComparison.Ordinal) ? "Bearer " + Uri.EscapeDataString(v[7..]) : Uri.EscapeDataString(v),
        v => v.Replace('\\', '/'),
        v => v.ToUpperInvariant(),
        v => v.ToLowerInvariant(),
    ];

    public static ReportRequest Request(string what = "", string expected = "", string steps = "", string? category = ReportCategories.SmartHome) =>
        ReportRequest.Read(new JsonObject { ["category"] = category, ["frequency"] = "sometimes", ["source"] = "panel", ["what"] = what, ["expected"] = expected, ["steps"] = steps });

    public static JsonObject Snapshot() => JsonNode.Parse("""
        {"haStatus":"Verbunden","codex":{"status":"Verbunden"},"claude":{"installed":true,"status":"idle"},
         "discord":{"ready":true,"message":"Discord wird geprüft."},"media":{"available":true},
         "monitors":[{"width":2560,"height":1440,"scale":1.25,"primary":true},{"width":1540,"height":720,"scale":1,"touch":true}],
         "sensors":[{"id":"a","value":40},{"id":"b","value":null}],
         "resources":{"workingSetMB":181.4,"cpuSeconds":42}}
        """)!.AsObject();

    public static JsonObject ProfileJson() => JsonNode.Parse("""
        {"version":1,"layouts":{"standard":[{"widgets":[{"kind":"clock"},{"kind":"clock"},{"kind":"shortcuts"}]}]},
         "shortcuts":[{"id":"s"}],"settings":{"style":"ember","uiScale":1,"dockItems":["views","settings"]}}
        """)!.AsObject();

    public static JsonObject SystemFacts() => new()
    {
        ["edition"] = "Professional", ["build"] = "26100.2605", ["displayVersion"] = "24H2", ["osArchitecture"] = "X64",
        ["processArchitecture"] = "X64", ["cpuMaker"] = "Intel", ["gpuMakers"] = new JsonArray("NVIDIA"), ["touch"] = true,
    };

    public static string Line(DateTimeOffset at, string level, string area, string? type = null, int? code = null, string? origin = null, string? detail = null) =>
        new JsonObject
        {
            ["time"] = at.ToUniversalTime().ToString("o", CultureInfo.InvariantCulture), ["lvl"] = level, ["area"] = area, ["type"] = type, ["code"] = code,
            ["at"] = origin, ["detail"] = detail,
        }.ToJsonString();

    public static List<string> Log() =>
    [
        Line(Now.AddDays(-3), "I", "start", detail: "0.25.2 all-users win26100"),
        Line(Now.AddDays(-2), "I", "start", detail: AppInfo.Version + " all-users win26100"),
        Line(Now.AddDays(-2), "E", "old-problem", "IOException", -2147024864),
        Line(Now.AddHours(-3), "E", "poll-fail-audio", "COMException", -2147467259, "AudioService.Current < MainWindow.PollAsync"),
        Line(Now.AddMinutes(-5), "E", "poll-fail-audio", "COMException", -2147467259, "AudioService.Current < MainWindow.PollAsync"),
        Line(Now.AddMinutes(-4), "W", "ha-connect", "TimeoutException", -2146233083),
        Line(Now.AddMinutes(-3), "D", "launcher-file", "IOException", -2147024864),
    ];

    public static ReportSources Sources(JsonObject? snapshot = null, Func<string?, JsonObject, CancellationToken, Task<JsonObject>>? checks = null, Func<JsonObject, string?, IReadOnlyList<Finding>>? rules = null) => new()
    {
        Limit = Hang.Limit, // no part runs out of time on a busy PC
        Base = (lines, since) =>
        {
            var facts = DiagnosticReport.Build(snapshot ?? Snapshot(), ProfileJson(), lines,
                new { version = "0.27.0", portable = false, isolated = false, dataDir = @"x", perUser = false, cpuSensorService = true, language = "de" }, SystemFacts(), since);
            // Values that differ between PCs are fixed, so the text is the same everywhere.
            facts["webview"] = "131.0.2903.112"; facts["security"] = null; facts["cpuSensorError"] = null;
            return facts;
        },
        LogLines = Log,
        Crash = () => new CrashFacts(true, false, 1, 0, 0, "graphics-nvidia", "0xc0000005", "NullReferenceException", Now.AddHours(-2)),
        BrowserFailures = () => new ProcessFailureCounts(1, 0, 0, 0, 0, "gpu", "crashed", Now.AddMinutes(-30)),
        Hangs = () => new HangFacts(2, 7400, Now.AddMinutes(-10)),
        Perf = _ => Task.FromResult(new PerfFacts(3.2, 180, 150, 1200, 50, 40, 5, 400, 125, "shown")),
        Checks = checks ?? ((_, _, _) => Task.FromResult(new JsonObject { ["ha.reachable"] = true, ["ha.entities"] = 42 })),
        Rules = rules ?? ((_, _) => [new Finding("SYS-SAC", "likely", "Smart App Control blockiert Teile", "Erklärung", "Smart App Control prüfen", new FindingAction("settings", "security"), "docs/troubleshooting.md#smart-app-control")]),
        HostBreadcrumbs = () => [new Breadcrumb(Now.AddMinutes(-5), "ha", "state", "connected")],
        Install = () => "setup",
    };

    public static async Task<ReportDocument> BuildAsync(ReportRequest request, ReportRedactor redactor, ReportSources? sources = null, bool english = false)
    {
        var collected = await ProblemReport.CollectAsync(request, sources ?? Sources(), Now, CancellationToken.None);
        return ReportText.Build(collected, request, redactor, english, Now, Id);
    }
}

/// <summary>The privacy layers of a report (ReportRedactor): canaries never reach the text in any form, the checks
/// would notice if they did, versions survive, and the person is told when their own words held personal values.</summary>
public sealed class ReportRedactorTests
{
    private static string Spread(IEnumerable<string> values) => string.Join(" … ", values);

    /// <summary>All canaries, each written in the given form, spread over the person's texts and a few allowlisted facts.</summary>
    private static async Task<ReportDocument> CanaryReportAsync(Func<string, string> encode, ReportRedactor redactor)
    {
        var written = ReportCanaries.Written.Select(encode).ToArray();
        var request = ReportCanaries.Request(
            what: Spread(written.Take(3)),
            expected: Spread(written.Skip(3).Take(7)),
            steps: Spread(written.Skip(10)));
        var snapshot = ReportCanaries.Snapshot();
        snapshot["haStatus"] = "Fehler bei " + encode(ReportCanaries.HaHost);
        var sources = ReportCanaries.Sources(snapshot,
            checks: (_, _, _) => Task.FromResult(new JsonObject { ["ha.host"] = encode(ReportCanaries.HaHost), ["ha.name"] = encode(ReportCanaries.Entity), ["net.address"] = encode(ReportCanaries.Ip) }));
        return await ReportCanaries.BuildAsync(request, redactor, sources);
    }

    [Fact]
    public async Task No_canary_reaches_the_report_in_any_form()
    {
        foreach (var encode in ReportCanaries.Encodings)
        {
            var report = await CanaryReportAsync(encode, ReportCanaries.Redactor());
            Assert.True(report.Text.Length > 0);
            Assert.Empty(ReportCanaries.Leaked(report.Text));
            Assert.Empty(ReportCanaries.Leaked(report.Summary));
            Assert.Contains("<user>", report.Text, StringComparison.Ordinal);
        }
    }

    [Fact]
    public async Task Without_the_redactor_the_detector_finds_every_canary()
    {
        // The counter-check: the same report with the redactor switched off holds every canary, so the test above
        // would fail if a layer stopped working.
        var report = await CanaryReportAsync(v => v, ReportRedactor.None);
        Assert.Equal(ReportCanaries.All.OrderBy(c => c), ReportCanaries.Leaked(report.Text).OrderBy(c => c));
        Assert.Equal(0, report.RemovedLines);
    }

    [Fact]
    public void Canaries_at_random_places_with_line_breaks_never_survive()
    {
        var random = new Random(20261213);
        var redactor = ReportCanaries.Redactor();
        string[] filler = ["Das", "Widget", "zeigt", "nichts", "after", "update", "seit", "gestern", "und", "Fehler", "0x80004005", "beim", "Start"];
        string MixCase(string text) => string.Concat(text.Select(c => random.Next(2) == 0 ? char.ToUpperInvariant(c) : char.ToLowerInvariant(c)));
        for (var round = 0; round < 300; round++)
        {
            var words = Enumerable.Range(0, random.Next(5, 40)).Select(_ => filler[random.Next(filler.Length)]).ToList();
            var placed = new List<string>();
            for (var n = random.Next(1, 5); n > 0; n--)
            {
                var canary = ReportCanaries.Written[random.Next(ReportCanaries.Written.Length)];
                var form = ReportCanaries.Encodings[random.Next(ReportCanaries.Encodings.Length)](canary);
                if (random.Next(3) == 0) form = MixCase(form);
                var at = random.Next(words.Count + 1);
                // Identities are found inside words too; everything else stands as its own word, as it would in a text.
                if (ReportCanaries.Anywhere.Contains(canary) && words.Count > 0 && random.Next(2) == 0)
                {
                    var target = random.Next(words.Count);
                    var cut = random.Next(words[target].Length + 1);
                    words[target] = words[target][..cut] + form + words[target][cut..];
                }
                else words.Insert(at, form);
                placed.Add(canary);
            }
            var text = string.Concat(words.Select(w => w + (random.Next(5) == 0 ? (random.Next(2) == 0 ? "\n" : "\r\n") : " ")));
            var cleaned = redactor.Verify(text.Split('\n').Select(line => redactor.Clean(line.TrimEnd('\r'))), out _);
            var output = string.Join("\n", cleaned);
            Assert.True(ReportCanaries.Leaked(output).Length == 0, $"round {round}: {string.Join(", ", ReportCanaries.Leaked(output))} in {output}");

            // The same text as the person's own words in a full report.
            var request = ReportCanaries.Request(expected: text.Length > 1000 ? text[..1000] : text);
            var report = ReportText.Build(new CollectedReport(new JsonObject(), [], []), request, redactor, false, ReportCanaries.Now, ReportCanaries.Id);
            Assert.Empty(ReportCanaries.Leaked(report.Text));
        }
    }

    [Fact]
    public void Version_numbers_stay_while_addresses_go()
    {
        var redactor = ReportCanaries.Redactor();
        var text = redactor.Clean($"Windows 10.0.26100.2605, WebView2 131.0.2903.112, Build 26100.2605, EmberDeck 0.27.0, Code 0x80004005, Adresse {ReportCanaries.Ip}.");
        Assert.Contains("10.0.26100.2605", text, StringComparison.Ordinal);
        Assert.Contains("131.0.2903.112", text, StringComparison.Ordinal);
        Assert.Contains("26100.2605", text, StringComparison.Ordinal);
        Assert.Contains("0.27.0", text, StringComparison.Ordinal);
        Assert.Contains("0x80004005", text, StringComparison.Ordinal);
        Assert.Contains("Adresse <ip>.", text, StringComparison.Ordinal);
        Assert.DoesNotContain(ReportCanaries.Ip, text, StringComparison.Ordinal);
        Assert.False(redactor.Leaks(text));
    }

    [Theory]
    [InlineData("Link https://example.com/a?b=c hier", "Link <url> hier")]
    [InlineData("Datei file:///D:/Daten/x.txt", "Datei <path>")]
    [InlineData(@"Freigabe \\nas\share\ordner", "Freigabe <path>")]
    [InlineData("Host homeassistant.local:8123 und fritz.box", "Host <host>:8123 und <host>")]
    [InlineData("v6 fe80::1c2b:3d4e:5f6a:7b8c%12 und 2001:db8:0:0:0:0:2:1", "v6 <ip>%12 und <ip>")]
    [InlineData("Zeit 14:05:33 bleibt", "Zeit 14:05:33 bleibt")]
    [InlineData("MAC 3c:52:82:aa:bb:cc oder 3c52.82aa.bbcc", "MAC <mac> oder <mac>")]
    [InlineData("Mail canary%40example.com", "Mail <email>")]
    [InlineData("Hilfe docs/troubleshooting.md#smart-app-control-blocks-the-cpu-sensor-service bleibt", "Hilfe docs/troubleshooting.md#smart-app-control-blocks-the-cpu-sensor-service bleibt")]
    public void The_pattern_net_replaces_by_category(string input, string expected) => Assert.Equal(expected, ReportCanaries.Redactor().Clean(input));

    [Fact]
    public void Tokens_ids_and_paths_become_category_placeholders()
    {
        var redactor = ReportCanaries.Redactor();
        Assert.Equal("JWT <token>", redactor.Clean("JWT " + ReportCanaries.Jwt));
        Assert.Equal("Bearer <token>", redactor.Clean(ReportCanaries.Bearer));
        Assert.Equal("<token> <token>", redactor.Clean(ReportCanaries.Hex + " " + ReportCanaries.Base64));
        Assert.Equal("<guid>", redactor.Clean(ReportCanaries.Guid.ToUpperInvariant()));
        Assert.Equal("<path>", redactor.Clean(ReportCanaries.DrivePath));
        Assert.Equal("<path>", redactor.Clean("D%3A%5CCanary%20Daten%5Cnotizen.txt"));
        var other = string.Join('-', "S", "1", "5", "21", "4444", "5555", "1002");
        Assert.Equal("<sid>", redactor.Clean(other));
    }

    [Fact]
    public void Links_into_the_own_repository_stay_and_others_go()
    {
        var redactor = ReportCanaries.Redactor();
        const string help = "https://github.com/example-owner/EmberDeck/blob/main/docs/troubleshooting.md#smart-app-control";
        Assert.Equal("Siehe " + help, redactor.Clean("Siehe " + help));
        Assert.Equal("<url>", redactor.Clean("https://github.com/example-owner/EmberDeck/issues?q=" + ReportCanaries.Email));
        Assert.Equal("<url>", redactor.Clean("https://github.com/someone-else/repo"));
        Assert.False(redactor.Leaks("Siehe " + help));
    }

    [Fact]
    public void Known_values_get_one_placeholder_per_value_and_numbered_names()
    {
        var redactor = ReportRedactor.Create(
        [
            new("Canary Küche", ReportRedactor.Kind.Device), new("Canary Flur", ReportRedactor.Kind.Device), new("Canary Song", ReportRedactor.Kind.Title),
            new(ReportCanaries.UserName, ReportRedactor.Kind.User),
        ], english: false, "example-owner/EmberDeck");
        Assert.Equal("<gerät-1>, <gerät-2>, <gerät-1>, <titel-1>, <user>", redactor.Clean($"Canary Küche, Canary Flur, canary kueche, Canary Song, {ReportCanaries.UserName}"));
        var english = ReportRedactor.Create([new("Canary Küche", ReportRedactor.Kind.Device)], english: true, "example-owner/EmberDeck");
        Assert.Equal("<device-1>", english.Clean("Canary Küche"));
    }

    [Fact]
    public void A_placeholder_is_never_replaced_again()
    {
        // A user really called "user": <user> must not become <<user>>.
        var redactor = ReportRedactor.Create([new("user", ReportRedactor.Kind.User), new("name", ReportRedactor.Kind.Name)], false, "example-owner/EmberDeck");
        Assert.Equal("Hallo <user>, <user>", redactor.Clean("Hallo user, <user>"));
        Assert.False(redactor.Leaks("Hallo <user>, <user>"));
    }

    [Fact]
    public void Short_values_are_replaced_only_inside_paths_and_common_words_are_no_names()
    {
        var redactor = ReportRedactor.Create(
        [
            new("jo", ReportRedactor.Kind.User), new("Discord", ReportRedactor.Kind.Title), new("Licht", ReportRedactor.Kind.Device), new("abc", ReportRedactor.Kind.Name),
        ], false, "example-owner/EmberDeck");
        Assert.Equal("jo, joggen", redactor.Clean("jo, joggen"));
        Assert.Equal("Ordner <path>", redactor.Clean(@"Ordner D:\Daten\jo\Desktop"));
        Assert.Equal("ordner/<user>/x", redactor.Clean("ordner/jo/x"));
        // A path around a known value becomes one placeholder, not pieces.
        Assert.Equal("Pfad <path>", ReportCanaries.Redactor().Clean("Pfad " + ReportCanaries.Profile + @"\Downloads\x.txt"));
        // Names from the dashboard need 4 characters and must not be one of EmberDeck's own words.
        Assert.Equal("Discord: bereit, Licht an, abc", redactor.Clean("Discord: bereit, Licht an, abc"));
    }

    [Fact]
    public void The_final_check_removes_lines_the_first_layers_did_not_change()
    {
        // Known as "Zoe Mueller" (without diacritics), written with them: no variant of layer 1 matches, the final check
        // compares without diacritics and removes the line.
        var redactor = ReportRedactor.Create([new("Zoe Mueller", ReportRedactor.Kind.User)], false, "example-owner/EmberDeck");
        Assert.Equal("Hallo Zoë Mueller", redactor.Clean("Hallo Zoë Mueller"));
        var kept = redactor.Verify(["schema: 1", "Hallo Zoë Mueller", "Fehler 24 h: 0 Arten", "Pfad " + ReportCanaries.DrivePath], out var removed);
        Assert.Equal(["schema: 1", "Fehler 24 h: 0 Arten"], kept);
        Assert.Equal(2, removed);
        Assert.Equal(4, ReportRedactor.None.Verify(["a", "Hallo Zoë Mueller", "c", ReportCanaries.DrivePath], out var none).Count);
        Assert.Equal(0, none);
    }

    [Fact]
    public async Task Own_words_with_personal_values_give_a_hint()
    {
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(what: $"Ich bin {ReportCanaries.UserName} auf {ReportCanaries.PcName}", steps: "Licht Canary Küche, " + ReportCanaries.Ip), ReportCanaries.Redactor());
        Assert.Contains("Dein Text enthielt deinen Benutzernamen; er wurde ersetzt.", report.Warnings);
        Assert.Contains("Dein Text enthielt den Namen deines PCs; er wurde ersetzt.", report.Warnings);
        Assert.Contains(report.Warnings, w => w.StartsWith("Dein Text enthielt Namen aus deinem Dashboard", StringComparison.Ordinal));
        Assert.Contains("Dein Text enthielt Pfade, Adressen oder Schlüssel; sie wurden ersetzt.", report.Warnings);
        Assert.Contains("Was ist passiert: Ich bin <user> auf <pc>", report.Summary, StringComparison.Ordinal);
        var plain = await ReportCanaries.BuildAsync(ReportCanaries.Request(what: "Das Wetter-Widget bleibt leer"), ReportCanaries.Redactor());
        Assert.Empty(plain.Warnings);
        var english = await ReportCanaries.BuildAsync(ReportCanaries.Request(what: ReportCanaries.UserName), ReportCanaries.Redactor(english: true), english: true);
        Assert.Contains("Your text contained your user name; it was replaced.", english.Warnings);
    }

    [Fact]
    public void Names_are_collected_from_the_snapshot_and_the_profile()
    {
        var snapshot = JsonNode.Parse("""
            {"haControls":[{"id":"light.canary_flurlicht","name":"Canary Küche","state":"on"}],
             "media":{"title":"Canary Song Title","artist":"Canary Artist Band"},
             "discord":{"user":{"username":"canary_account_x"}},
             "sensors":[{"name":"CPU Package"}]}
            """);
        var profile = JsonNode.Parse("""{"settings":{"weather":{"name":"Canaryhausen"}},"layouts":{"standard":[{"name":"Canary Seite","widgets":[{"kind":"ha","entity":"switch.canary_steckdose"}]}]}}""");
        var redactor = ReportRedactor.ForThisPc(snapshot, profile, english: false);
        var text = redactor.Clean("Canary Küche, canary flurlicht, Canary Song Title von Canary Artist Band, canary_account_x, Canaryhausen, Canary Seite, canary steckdose, CPU Package");
        foreach (var name in new[] { "Canary Küche", "flurlicht", "Song Title", "Artist Band", "canary_account_x", "Canaryhausen", "Canary Seite", "steckdose" })
            Assert.DoesNotContain(name, text, StringComparison.OrdinalIgnoreCase);
        // Hardware names are no personal names.
        Assert.Contains("CPU Package", text, StringComparison.Ordinal);
        Assert.Contains("<gerät-", text, StringComparison.Ordinal);
        Assert.Contains("<titel-", text, StringComparison.Ordinal);
        Assert.Contains("<konto-", text, StringComparison.Ordinal);
    }

    [Fact]
    public void This_PCs_own_names_are_known_values()
    {
        var redactor = ReportRedactor.ForThisPc(null, null, english: false);
        var profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var text = redactor.Clean($"{Environment.MachineName} {profile} {profile.Replace('\\', '/')}");
        if (Environment.MachineName.Length >= 3) Assert.DoesNotContain(Environment.MachineName, text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(profile, text, StringComparison.OrdinalIgnoreCase);
        if (Environment.UserName.Length >= 3) Assert.True(redactor.Leaks("x " + Environment.UserName + " y"));
    }
}

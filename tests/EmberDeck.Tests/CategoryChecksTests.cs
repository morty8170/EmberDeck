using System.Diagnostics;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Report;
using SelfTest = EmberDeck.Services.Diagnostics;

namespace EmberDeck.Tests;

/// <summary>The extra checks of "Problem melden" and the command-line self-test: states as codes from EmberDeck's own
/// texts, time limits, never an exception, and fixed fields only (no text from elsewhere). The checks run against the
/// real Windows of the test machine, with an in-memory credential store and artificial facts.</summary>
public sealed class CategoryChecksTests
{
    /// <summary>What a value of the checks may look like: identifiers, states, version numbers.</summary>
    private static readonly Regex FixedText = new(@"^[A-Za-z0-9 ._:%/+\-]{0,80}$");

    private static IEnumerable<string> Strings(JsonNode? node) => node switch
    {
        JsonObject obj => obj.SelectMany(p => Strings(p.Value).Prepend(p.Key)),
        JsonArray array => array.SelectMany(Strings),
        JsonValue value when value.GetValueKind() == JsonValueKind.String => [ReportFacts.Text(value)!],
        _ => [],
    };

    private static void AssertFixedFields(JsonNode checks) => Assert.All(Strings(checks), text => Assert.Matches(FixedText, text));

    /* ---------------- states as codes ---------------- */

    [Fact]
    public void HomeAssistantStatesComeFromTheServicesOwnTexts()
    {
        string Describe(Exception ex) => CategoryChecks.HaState(ServiceErrors.Describe(ex, "Home Assistant"));
        Assert.Equal("off", CategoryChecks.HaState("Nicht eingerichtet"));
        Assert.Equal("connecting", CategoryChecks.HaState("Verbinde …"));
        Assert.Equal("connected", CategoryChecks.HaState("Verbunden"));
        Assert.Equal("tokenInvalid", CategoryChecks.HaState(HomeAssistantService.TokenInvalid));
        Assert.Equal("configBroken", CategoryChecks.HaState(HomeAssistantService.ConfigBroken));
        Assert.Equal("certificateChanged", CategoryChecks.HaState(HomeAssistantService.CertificateChanged));
        Assert.Equal("certificateUntrusted", Describe(new AuthenticationException()));
        Assert.Equal("notFound", Describe(new HttpRequestException("x", new SocketException((int)SocketError.HostNotFound))));
        Assert.Equal("refused", Describe(new SocketException((int)SocketError.ConnectionRefused)));
        Assert.Equal("timeout", Describe(new TimeoutException()));
        Assert.Equal("interrupted", Describe(new IOException()));
        Assert.Equal("unreachable", Describe(new InvalidCastException()));
        Assert.Equal("interrupted", CategoryChecks.HaState("Verbindung zu Home Assistant unterbrochen."));
        Assert.Equal("authFailed", CategoryChecks.HaState("Home-Assistant-Anmeldung fehlgeschlagen."));
        Assert.Equal("subscriptionRefused", CategoryChecks.HaState("Home-Assistant-Abonnement abgelehnt."));
        Assert.Equal("tokenMissing", CategoryChecks.HaState("Home-Assistant-Zugangstoken fehlt."));
        Assert.Equal("other", CategoryChecks.HaState("Home-Assistant-Nachricht ist zu groß."));
        Assert.Equal("other", CategoryChecks.HaState("something from elsewhere"));
        Assert.Equal("unknown", CategoryChecks.HaState(null));
        var source = Repository.Read("src/EmberDeck/Services/HomeAssistantService.cs");
        Assert.All(new[] { "\"Nicht eingerichtet\"", "\"Verbinde …\"", "\"Verbunden\"", "\"Verbindung zu Home Assistant unterbrochen.\"", "\"Home-Assistant-Anmeldung fehlgeschlagen.\"",
            "\"Home-Assistant-Abonnement abgelehnt.\"", "\"Home-Assistant-Zugangstoken fehlt.\"" }, literal => Assert.Contains(literal, source));
    }

    [Fact]
    public void CpuHintsBecomeCodes()
    {
        var hints = new Dictionary<string, string>
        {
            ["Der CPU-Sensordienst liefert noch keinen Messwert."] = "noSample",
            ["Der CPU-Sensordienst ist gestoppt. „Dienst starten“ startet ihn wieder."] = "serviceStopped",
            ["Der CPU-Sensordienst ist nicht installiert. Ihn richtet nur das Setup „Für alle Benutzer“ ein."] = "serviceMissing",
            ["Der veröffentlichte Wert des CPU-Sensordienstes ist nicht lesbar."] = "unreadable",
            ["Die CPU-Temperatur misst der EmberDeck-Dienst bei Intel-Prozessoren und AMD Ryzen (ab Zen)."] = "unsupported",
            ["Für die CPU-Temperatur fehlt der Treiber PawnIO. Das EmberDeck-Setup installiert ihn mit: Setup erneut ausführen (Reparieren)."] = "pawnio",
            ["Der CPU-Sensordienst meldet einen Lesefehler des Treibers (Einzelheiten im Diagnosebericht)."] = "driverError",
            ["Der CPU-Sensordienst läuft. Der Treiber liefert noch keine gültige Package-Temperatur."] = "noPackage",
            ["Der letzte Wert des CPU-Sensordienstes ist veraltet."] = "stale",
        };
        // The texts are the dashboard's own (CpuSensorAccess): a changed text must change the mapping too.
        var source = Repository.Read("src/EmberDeck/Services/CpuSensorAccess.cs");
        foreach (var (hint, code) in hints)
        {
            Assert.Contains("\"" + hint + "\"", source);
            Assert.Equal(code, CategoryChecks.CpuIssue(hint));
        }
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        Assert.Equal("stale", CategoryChecks.CpuIssue(CpuSensorAccess.Interpret(CpuSample.Pack(now - 600, 60), now, () => "x").Issue));
        Assert.Equal("implausible", CategoryChecks.CpuIssue(HardwareService.ImplausibleServiceTemperature));
        // Reports of earlier versions carry the old hint; it still counts as "no sample".
        Assert.Equal("noSample", CategoryChecks.CpuIssue("Der CPU-Sensordienst liefert noch keinen Messwert. Das Windows-Setup richtet ihn automatisch ein."));
        Assert.Equal("ok", CategoryChecks.CpuIssue("ok"));
        Assert.Equal("ok", CategoryChecks.CpuIssue(null));
        Assert.Equal("other", CategoryChecks.CpuIssue("something from elsewhere"));
    }

    [Fact]
    public void AgentStatesComeFromTheAdaptersOwnTexts()
    {
        Assert.Equal(["connected", "paused", "disconnected", "other", "unknown"],
            new[] { "Verbunden", "Bereit (pausiert)", "Nicht verbunden", "x", null }.Select(CategoryChecks.CodexState));
        Assert.Equal(["hooks", "signedIn", "off", "other", "unknown"],
            new[] { "Lokale Hooks eingerichtet", "CLI angemeldet", "Nicht verbunden", "x", null }.Select(CategoryChecks.ClaudeState));
        var codex = Repository.Read("src/EmberDeck/Agents/CodexAdapter.Connection.cs");
        var claude = Repository.Read("src/EmberDeck/Agents/ClaudeAdapter.cs");
        Assert.All(new[] { "\"Verbunden\"", "\"Bereit (pausiert)\"" }, literal => Assert.Contains(literal, codex));
        Assert.All(new[] { "\"Lokale Hooks eingerichtet\"", "\"CLI angemeldet\"" }, literal => Assert.Contains(literal, claude));
        // Not ready: the same words and codes for both.
        var states = new Dictionary<string, string>
        {
            [EmberDeck.Agents.AgentSetup.Missing] = "missing", [EmberDeck.Agents.AgentSetup.Installing] = "installing", [EmberDeck.Agents.AgentSetup.SignedOut] = "signedOut",
            [EmberDeck.Agents.AgentSetup.OtherAccount] = "otherAccount", [EmberDeck.Agents.AgentSetup.SigningIn] = "signingIn", [EmberDeck.Agents.AgentSetup.Failed] = "failed",
        };
        foreach (var (setup, code) in states)
            Assert.Equal((code, code), (CategoryChecks.CodexState(EmberDeck.Agents.AgentConnection.Status(setup)), CategoryChecks.ClaudeState(EmberDeck.Agents.AgentConnection.Status(setup))));
        foreach (var setup in new[] { EmberDeck.Agents.AgentSetup.Off, EmberDeck.Agents.AgentSetup.Checking }) Assert.Equal("Nicht verbunden", EmberDeck.Agents.AgentConnection.Status(setup));
    }

    [Fact]
    public void UpdateStatesAndErrorsBecomeCodes()
    {
        var errors = new Dictionary<string, string>
        {
            ["GitHub begrenzt gerade die Anfragen. Später erneut versuchen."] = "rateLimit",
            ["Update-Prüfung fehlgeschlagen. Verbindung prüfen und erneut versuchen."] = "checkFailed",
            ["Update abgebrochen: Die Windows-Bestätigung wurde abgelehnt."] = "declined",
            ["Die Signatur des Updates ist ungültig. Es wurde nichts installiert."] = "verification",
            ["Die Prüfsumme des Installers stimmt nicht. Es wurde nichts installiert."] = "verification",
            ["Diese Version kann Updates nicht prüfen. Bitte die neue Version von GitHub laden."] = "noRepository",
            ["Update fehlgeschlagen. Nichts wurde verändert; später erneut versuchen oder die neue Version von GitHub laden."] = "failed",
        };
        var source = Repository.Read("src/EmberDeck/Services/UpdateService.cs");
        foreach (var (error, code) in errors)
        {
            Assert.Contains("\"" + error + "\"", source);
            Assert.Equal(code, CategoryChecks.UpdateError(error));
        }
        Assert.Equal("blocked", CategoryChecks.UpdateError(AppControl.UpdateMessage));
        Assert.Equal("none", CategoryChecks.UpdateError(null));
        Assert.Equal("other", CategoryChecks.UpdateError("something from elsewhere"));
        Assert.Equal("available", CategoryChecks.UpdateStatus("available"));
        Assert.Equal("other", CategoryChecks.UpdateStatus("C:\\x"));
        Assert.Equal("unknown", CategoryChecks.UpdateStatus(null));
    }

    [Theory]
    [InlineData("143.0.3650.80", "143.0.3650.80", 143, "ok")]
    [InlineData("130.0.2849.56", "130.0.2849.56", 130, "ok")]
    [InlineData("118.0.2088.46", "118.0.2088.46", 118, "old")]
    [InlineData("132.0.2957.11 beta", "132.0.2957.11", 132, "ok")]
    [InlineData(null, "missing", null, "missing")]
    [InlineData("C:\\Users\\<user>\\webview", "unknown", null, "unknown")]
    public void WebViewVersionsAreDigitsOnly(string? version, string clean, int? major, string state) =>
        Assert.Equal((clean, major, state), CategoryChecks.WebViewState(version));

    [Theory]
    [InlineData("""{"version":"9.0.0","at":"2026-12-12T10:00:00Z","count":2,"failed":true}""", true)]
    [InlineData("""{"version":"9.0.0","at":"2026-12-12T10:00:00Z","count":1,"failed":false}""", false)]
    [InlineData("""{"version":"0.26.0","failed":true}""", false)]
    [InlineData("""{"version":"0.1.0","failed":true}""", false)]
    [InlineData("""{"failed":true}""", false)]
    [InlineData("not json", false)]
    [InlineData(null, false)]
    public void AFailedAttemptCountsOnlyForANewerVersion(string? record, bool failed) => Assert.Equal(failed, CategoryChecks.FailedAttempt(record, "0.26.0"));

    private static readonly MonitorInfo Main = new(@"\\?\DISPLAY#AAA0001#4&1a&0&UID1#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440);
    private static readonly MonitorInfo Panel = new(@"\\?\DISPLAY#BBB0002#4&2b&0&UID2#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}", @"\\.\DISPLAY2", false, 2560, 0, 1280, 800, 1.25, false, true);

    [Fact]
    public void TheChosenScreenAndItsTouchAreFoundLikeTheSetupDoes()
    {
        string State(JsonObject o, string key) => ReportFacts.Str(o, key)!;
        var ok = CategoryChecks.Display([Main, Panel], Panel.Id, true);
        Assert.Equal(("present", "ok", 2), (State(ok, "assigned"), State(ok, "touch"), (int)ReportFacts.Num(ok, "monitors")!));
        Assert.True(ReportFacts.Is(ok, "scalesDiffer"));
        Assert.Equal("elsewhere", State(CategoryChecks.Display([Main, Panel], Main.Id, true), "touch"));
        var gone = CategoryChecks.Display([Main], Panel.Id, true);
        Assert.Equal(("missing", "unknown"), (State(gone, "assigned"), State(gone, "touch")));
        Assert.False(ReportFacts.Is(gone, "scalesDiffer"));
        Assert.Equal("none", State(CategoryChecks.Display([Main, Panel], "", true), "assigned"));
        Assert.Equal("unknown", State(CategoryChecks.Display([Main, Panel], null, true), "assigned"));
        Assert.Equal("none", State(CategoryChecks.Display([Main, Panel], Panel.Id, false), "touch"));
        // A driver that names no screen for its touch: only the general hint, never "elsewhere".
        Assert.Equal("unknown", State(CategoryChecks.Display([Main, Panel with { Touch = false }], Panel.Id, true), "touch"));
        // The panel on another port keeps its model code: still found (MonitorService.Resolve).
        var moved = Panel with { Id = @"\\?\DISPLAY#BBB0002#7&9c&0&UID7#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}" };
        Assert.Equal("present", State(CategoryChecks.Display([Main, moved], Panel.Id, true), "assigned"));
        // No device path or name in the result.
        Assert.DoesNotContain("DISPLAY", ok.ToJsonString(), StringComparison.Ordinal);
    }

    /* ---------------- running the checks ---------------- */

    public static TheoryData<string?> Categories
    {
        get
        {
            var data = new TheoryData<string?>();
            foreach (var category in ReportCategories.All) data.Add(category);
            data.Add(null);
            return data;
        }
    }

    [Theory]
    [MemberData(nameof(Categories))]
    public async Task ChecksStayWithinTheirTimeAndGiveFixedFieldsOnly(string? category)
    {
        CredentialStore.TestStore.Value = new();
        Assert.Equal((1500, 2500), (CategoryChecks.CheckLimit.TotalMilliseconds, CategoryChecks.TotalLimit.TotalMilliseconds));
        var watch = Stopwatch.StartNew();
        var checks = await CategoryChecks.RunAsync(category, ProblemRulesTests.Facts(), CancellationToken.None, new CheckSources(Capture: () => []));
        // Real time is the subject here (the real checks of this PC under the real limit): the ten seconds beside it are for
        // a busy PC to get its turn. What the limits do to the millisecond says AHangingOrFailingCheckGivesUnknown.
        Assert.True(watch.Elapsed < CategoryChecks.TotalLimit + TimeSpan.FromSeconds(10), $"{watch.Elapsed}");
        AssertFixedFields(checks);
        Assert.Equal(category ?? "none", ReportFacts.Str(checks, "category"));
        Assert.True(checks.ContainsKey("system") && checks.ContainsKey("webview") && checks.ContainsKey("ms"));
        var expected = category switch
        {
            null or "other" => new[] { "display", "sensors", "integrations", "update", "capture" },
            "start" => ["display", "update"],
            "display" => ["display", "capture"],
            "widget" => ["display", "sensors", "integrations", "capture"],
            "smarthome" or "agents" or "media" => ["integrations"],
            "sensors" => ["sensors"],
            "update" => ["update"],
            "performance" => ["display", "sensors", "capture"],
            _ => [],
        };
        Assert.Equal(expected.Order(), new[] { "display", "sensors", "integrations", "update", "capture" }.Where(checks.ContainsKey).Order());
        // Under the real limit a busy PC may not get to it; what it says when it does is checked with a clock that stands still.
        Assert.Contains(ReportFacts.Str(checks, "webview.version"), new[] { "143.0.3650.80", null });
    }

    [Fact]
    public async Task TheWindowsOwnStatesFillTheirFieldsWithoutCopyingThem()
    {
        CredentialStore.TestStore.Value = new() { ["github-token"] = "placeholder" };
        var sources = new CheckSources(
            Snapshot: JsonNode.Parse("""{"update":{"status":"error","error":"Update-Prüfung fehlgeschlagen. Verbindung prüfen und erneut versuchen.","notes":"secret notes"}}"""),
            Profile: JsonNode.Parse("""{"settings":{"displayId":"\\\\?\\DISPLAY#ZZZ9999#9&9z&0&UID9#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}","weather":{"latitude":1.5}}}"""),
            GitHubRate: JsonNode.Parse("""{"authenticated":false,"login":"someone","limit":60,"remaining":0,"reset":1765000000}"""));
        var facts = ProblemRulesTests.Facts();
        var checks = await CategoryChecks.RunAsync(null, facts, CancellationToken.None, sources, new SteppedTime()); // no check runs out of time on a busy PC
        AssertFixedFields(checks);
        // The facts' webview version is used as it is (no second query).
        Assert.Equal("143.0.3650.80", ReportFacts.Str(checks, "webview.version"));
        Assert.Equal("error", ReportFacts.Str(checks, "update.status"));
        Assert.Equal("checkFailed", ReportFacts.Str(checks, "update.error"));
        Assert.Equal("missing", ReportFacts.Str(checks, "display.assigned"));
        Assert.Equal(0, ReportFacts.Num(checks, "integrations.githubRemaining"));
        Assert.True(ReportFacts.Is(checks, "integrations.githubToken"));
        Assert.True(ReportFacts.Is(checks, "integrations.githubRateKnown"));
        Assert.True(ReportFacts.IsNot(checks, "integrations.discordApp"));
        Assert.Equal("off", ReportFacts.Str(checks, "integrations.spotify"));
        var json = checks.ToJsonString();
        Assert.All(new[] { "ZZZ9999", "someone", "secret", "placeholder", "latitude" }, text => Assert.DoesNotContain(text, json, StringComparison.Ordinal));
        // Merged into the facts, the rules use them.
        facts["checks"] = checks;
        Assert.Contains(ProblemRules.Evaluate(facts, "update"), f => f.Rule == "UPD-CHECK");
        Assert.Contains(ProblemRules.Evaluate(facts, "display"), f => f.Rule == "DSP-MISSING");
    }

    /// <summary>Captures (capture-design 15.4): words of their own lists, counts and yes or no; whatever else comes in does not go out.</summary>
    [Fact]
    public void CapturesAreToldInStatesCountsAndCodesOnly()
    {
        var good = CategoryChecks.CaptureCheck(JsonNode.Parse("""
            { "shots": "ok", "clips": "noEncoder", "mode": "games", "state": "paused", "reason": "battery", "quality": "full", "used": "normal", "sound": false, "seconds": 60,
              "encoderOk": true, "screens": 3, "kept": 24, "waiting": 2, "shotFolder": "own", "clipFolder": "cloud", "spaceLow": true, "lastError": "gone" }
            """)!.AsObject());
        AssertFixedFields(good);
        Assert.Equal("""{"shots":"ok","clips":"noEncoder","mode":"games","state":"paused","reason":"battery","quality":"full","used":"normal","sound":false,"seconds":60,"encoderOk":true,"screens":3,"kept":24,"waiting":2,"shotFolder":"own","clipFolder":"cloud","spaceLow":true,"lastError":"gone"}""", good.ToJsonString());
        var names = new JsonObject();
        foreach (var (field, _) in good) names[field] = @"D:\Privat\Skyline Drift";
        foreach (var other in new[] { "title", "game", "folder" }) names[other] = "Skyline Drift";
        var told = CategoryChecks.CaptureCheck(names);
        AssertFixedFields(told);
        Assert.Equal(good.Select(f => f.Key), told.Select(f => f.Key));
        Assert.DoesNotContain("Skyline", told.ToJsonString(), StringComparison.Ordinal);
        Assert.DoesNotContain("Privat", told.ToJsonString(), StringComparison.Ordinal);
        AssertFixedFields(CategoryChecks.CaptureCheck([]));
    }

    [Fact]
    public async Task TextFromElsewhereNeverReachesTheChecks()
    {
        CredentialStore.TestStore.Value = new();
        const string Personal = "C:\\Users\\<user>\\someone secret person@example.com";
        var facts = ProblemRulesTests.Facts($$"""
        {
          "webview": "{{Personal.Replace("\\", "\\\\")}}",
          "sensors": { "cpuTemperature": "{{Personal.Replace("\\", "\\\\")}}" },
          "integrations": { "homeAssistant": "Home Assistant: {{Personal.Replace("\\", "\\\\")}}", "codex": "{{Personal.Replace("\\", "\\\\")}}",
                            "claude": { "installed": "yes", "status": "{{Personal.Replace("\\", "\\\\")}}" } }
        }
        """);
        var checks = await CategoryChecks.RunAsync(null, facts, CancellationToken.None);
        AssertFixedFields(checks);
        var json = checks.ToJsonString();
        Assert.All(new[] { "someone", "secret", "example.com", "Users" }, text => Assert.DoesNotContain(text, json, StringComparison.Ordinal));
        Assert.Equal(["other", "other", "other", "unknown", "unknown"],
            new[] { "integrations.ha", "integrations.codex", "integrations.claude", "integrations.claudeCli", "webview.state" }.Select(path => ReportFacts.Str(checks, path)));
        Assert.Equal("other", ReportFacts.Str(checks, "sensors.cpuIssue"));
    }

    [Fact]
    public async Task ACancelledReportGetsUnknownAtOnceInsteadOfAnError()
    {
        using var cancel = new CancellationTokenSource();
        cancel.Cancel();
        // The time stands still, so no limit can end anything: the answer is there without waiting for one.
        var checks = await CategoryChecks.RunAsync(null, ProblemRulesTests.Facts(), cancel.Token, null, new SteppedTime()).WaitAsync(Hang.Limit);
        Assert.All(new[] { "system", "webview", "display", "sensors", "integrations", "update" }, name => Assert.Equal("unknown", ReportFacts.Str(checks, name)));
        Assert.NotNull(ReportFacts.Num(checks, "ms"));
        // Odd facts do not stop the checks either.
        AssertFixedFields(await CategoryChecks.RunAsync("garbage", JsonNode.Parse("""{"sensors":[1],"integrations":"x","log":{"groups":"y"}}""")!.AsObject(), CancellationToken.None));
    }

    [Fact]
    public async Task AHangingOrFailingCheckGivesUnknown()
    {
        using var gate = new ManualResetEventSlim();
        try
        {
            var time = new SteppedTime();
            var hanging = CategoryChecks.Bounded(() => { gate.Wait(); return new JsonObject(); }, CancellationToken.None, time);
            time.Advance(CategoryChecks.CheckLimit - TimeSpan.FromMilliseconds(1));
            Assert.False(hanging.IsCompleted);
            time.Advance(TimeSpan.FromMilliseconds(1));
            Assert.Equal("unknown", ReportFacts.Text(await hanging.WaitAsync(Hang.Limit)));
        }
        finally { gate.Set(); }
        Assert.Equal("unknown", ReportFacts.Text(await CategoryChecks.Bounded(() => throw new UnauthorizedAccessException("C:\\Users\\<user>\\data"), CancellationToken.None)));
    }

    /* ---------------- the command-line self-test ---------------- */

    [Fact]
    public void TheSelfTestKeepsFixedFieldsOnly()
    {
        var failure = JsonOptions.Node(SelfTest.Failure(new IOException("C:\\Users\\<user>\\someone\\file.txt")));
        Assert.Equal("""{"type":"IOException","code":-2146232800}""", failure.ToJsonString());
        var monitors = JsonOptions.Node(SelfTest.Monitors([Main, Panel])).ToJsonString();
        Assert.DoesNotContain("DISPLAY", monitors, StringComparison.Ordinal);
        Assert.Contains("\"scale\":1.25", monitors, StringComparison.Ordinal);
        var audio = JsonOptions.Node(SelfTest.Audio(JsonNode.Parse("""{"devices":[{"name":"Someone's headset"}],"sessions":[{"name":"chat.exe"},{"name":"game.exe"}]}""")));
        Assert.Equal("""{"devices":1,"sessions":2}""", audio.ToJsonString());
        var media = JsonOptions.Node(SelfTest.Media(JsonNode.Parse("""{"available":true,"source":"Player.exe","title":"A song","artist":"Someone","album":"An album","playing":true,"sessions":["a","b"],"controls":{"play":true,"next":true,"seek":false}}"""))).ToJsonString();
        Assert.All(new[] { "song", "Someone", "album", "Player" }, text => Assert.DoesNotContain(text, media, StringComparison.Ordinal));
        Assert.Contains("\"sessions\":2", media, StringComparison.Ordinal);
        Assert.Equal("""{"count":2,"withValue":1}""", JsonOptions.Node(SelfTest.Sensors([new("a", "Some CPU", "CPU", "Load", "%", 3), new("b", "Some GPU", "GPU", "Load", "%", null)])).ToJsonString());
        var codex = JsonOptions.Node(SelfTest.Codex(JsonNode.Parse("""{"status":"Verbunden","account":{"type":"chatgpt","email":"someone@example.com"},"limits":{"plan":"x"},"sessions":[{"title":"a secret task","cwd":"C:\\x"}]}""")!)).ToJsonString();
        Assert.Equal("""{"status":"connected","authType":"chatgpt","sessionCount":1,"limitsAvailable":true}""", codex);
        // The source itself: no exception message goes into the self-test any more.
        Assert.DoesNotContain(".Message", Repository.Read("src/EmberDeck/Services/Diagnostics.cs"), StringComparison.Ordinal);
    }
}

using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Report;

namespace EmberDeck.Tests;

/// <summary>The rule set of "Problem melden": every rule with a fixture that matches and one that does not, the order
/// (chosen area first, then certainty), texts in both languages, actions and guides that exist, and no exception on
/// missing or odd facts. All facts are artificial.</summary>
public sealed class ProblemRulesTests
{
    /// <summary>A healthy PC: nothing in these facts is a known cause, in any area.</summary>
    private const string Healthy = """
    {
      "report": "EmberDeck-Diagnose", "createdAt": "2026-12-13T12:00:00+00:00",
      "app": { "version": "0.26.0", "portable": false, "isolated": false, "perUser": false, "cpuSensorService": true, "touch": true },
      "windows": "Microsoft Windows NT 10.0.26100.0",
      "system": { "edition": "Professional", "build": "26100.1", "osArchitecture": "X64", "processArchitecture": "X64", "cpuMaker": "Intel", "gpuMakers": ["NVIDIA"], "touch": true },
      "webview": "143.0.3650.80",
      "monitors": [ { "width": 2560, "height": 1440, "scale": 1, "primary": true, "portrait": false, "touch": false },
                    { "width": 1280, "height": 800, "scale": 1, "primary": false, "portrait": false, "touch": true } ],
      "sensors": { "count": 20, "withValue": 18, "error": null, "cpuTemperature": "ok" },
      "audio": { "devices": 3, "sessions": 2, "error": null },
      "media": { "available": true, "error": null },
      "integrations": { "homeAssistant": "Verbunden", "codex": "Verbunden", "claude": { "installed": true, "status": "CLI angemeldet" },
                        "discord": { "ready": true, "message": null }, "weatherConfigured": true, "network": true },
      "profile": { "style": "ember", "autoMode": false, "reducedMotion": true, "uiScale": 1, "dock": ["views", "audio", "discord"], "shortcuts": 2,
                   "layouts": { "home": { "pages": 1, "widgets": { "clock": 1, "storage": 1, "github": 1, "discord": 1 } } } },
      "security": { "smartAppControl": { "state": "off", "source": "defender" }, "smartScreen": "on", "signature": { "state": "notSigned", "publisher": null },
                    "components": [ { "id": "restart", "state": "ok", "evidence": "probe" }, { "id": "cpuSensor", "state": "ok", "evidence": "probe" } ],
                    "summary": "ok", "reenableHint": false },
      "log": { "groups": [], "recent": [] },
      "context": {
        "crash": { "lastRunUnclean": false, "powerLoss": false, "appCrashes": 0, "appHangs": 0, "runtimeErrors": 0, "faultModuleClass": null },
        "processFailures": { "gpu": 0, "renderer": 0, "browser": 0, "utility": 0, "unresponsive": 0 },
        "hangs": { "count": 0, "longestMs": 0 },
        "perf": { "cpuPercent": 2.5, "webViewProcesses": 4, "uptimeMinutes": 30, "refreshPace": "shown" } },
      "checks": {
        "category": "none",
        "system": { "admin": true, "dataFreeGB": 120, "dataDriveLow": false },
        "webview": { "version": "143.0.3650.80", "major": 143, "state": "ok" },
        "display": { "monitors": 2, "scalesDiffer": false, "assigned": "present", "touch": "ok" },
        "sensors": { "cpuIssue": "ok", "cpuService": "running", "cpuSupported": true, "pawnIo": true },
        "integrations": { "ha": "connected", "agentsOff": false, "codex": "connected", "codexCli": "found", "claude": "signedIn", "claudeCli": "found",
                          "discordApp": true, "githubToken": true, "githubRemaining": 4990, "githubRateKnown": true, "spotify": "connected", "spotifyPause": "none" },
        "update": { "canInstall": true, "failedAttempt": false, "status": "current", "error": "none" } },
      "user": { "category": null, "frequency": "sometimes", "source": "panel", "errorKey": null }
    }
    """;

    /// <summary>The healthy facts with a patch merged in (objects merge, everything else replaces; null clears).</summary>
    internal static JsonObject Facts(string patch = "{}")
    {
        var facts = JsonNode.Parse(Healthy)!.AsObject();
        Merge(facts, JsonNode.Parse(patch)!.AsObject());
        return facts;
    }
    private static void Merge(JsonObject target, JsonObject patch)
    {
        foreach (var (key, value) in patch.ToArray())
            if (value is JsonObject inner && target[key] is JsonObject existing) Merge(existing, inner);
            else target[key] = value?.DeepClone();
    }

    private static ProblemRule Rule(string id) => ProblemRuleSet.All.Single(r => r.Id == id);

    /// <summary>Per rule at least one fixture that matches and one close one that does not.</summary>
    public static readonly TheoryData<string, string, bool> Fixtures = new()
    {
        { "SYS-SAC", """{"security":{"components":[{"id":"restart","state":"blocked","evidence":"probe","cause":"smartAppControl"}]}}""", true },
        { "SYS-SAC", """{"security":{"components":[{"id":"restart","state":"suspected","evidence":"event","cause":"smartAppControl"}]}}""", false },
        { "SYS-POLICY", """{"security":{"components":[{"id":"modules","state":"blocked","evidence":"launch","cause":"appLocker"}]}}""", true },
        { "SYS-POLICY", """{"security":{"components":[{"id":"modules","state":"blocked","evidence":"launch","cause":"smartAppControl"}]}}""", false },
        { "SYS-SAC-RISK", """{"security":{"smartAppControl":{"state":"on"},"summary":"attention"}}""", true },
        { "SYS-SAC-RISK", """{"security":{"smartAppControl":{"state":"on"},"signature":{"state":"trusted"}}}""", false },
        { "SYS-SAC-RISK", """{"security":{"smartAppControl":{"state":"on"},"components":[{"id":"restart","state":"blocked","cause":"smartAppControl"}]}}""", false },
        { "SYS-ARM", """{"system":{"osArchitecture":"Arm64","processArchitecture":"X64"}}""", true },
        { "SYS-ARM", """{"system":{"osArchitecture":"X64","processArchitecture":"X64"}}""", false },
        { "WV-OLD", """{"checks":{"webview":{"version":"118.0.2088.46","major":118,"state":"old"}}}""", true },
        { "WV-OLD", """{"webview":"118.0.2088.46","checks":{"webview":null}}""", true },
        { "WV-OLD", """{"webview":"130.0.2849.56","checks":{"webview":null}}""", false },
        { "DISK-LOW", """{"checks":{"system":{"dataDriveLow":true,"dataFreeGB":0}}}""", true },
        { "DISK-LOW", """{"checks":{"system":{"dataDriveLow":"unknown","dataFreeGB":"unknown"}}}""", false },
        { "CRASH-POWER", """{"context":{"crash":{"lastRunUnclean":true,"powerLoss":true}}}""", true },
        { "CRASH-POWER", """{"context":{"crash":{"lastRunUnclean":true,"powerLoss":false}}}""", false },
        { "GPU-CRASH", """{"context":{"processFailures":{"gpu":2,"lastKind":"gpu"}}}""", true },
        { "GPU-CRASH", """{"context":{"crash":{"appCrashes":1,"faultModuleClass":"graphics-nvidia"}}}""", true },
        { "GPU-CRASH", """{"context":{"processFailures":{"renderer":1}}}""", false },
        { "CRASH-LAST", """{"context":{"crash":{"lastRunUnclean":true,"appCrashes":1,"faultModuleClass":"webview2","exceptionCode":"0xc0000005"}}}""", true },
        { "CRASH-LAST", """{"context":{"crash":{"runtimeErrors":1,"exceptionType":"InvalidOperationException"}}}""", true },
        { "CRASH-LAST", """{"context":{"crash":{"appCrashes":1,"faultModuleClass":"graphics-amd"}}}""", false },
        { "CRASH-LAST", """{"context":{"crash":{"appCrashes":1,"powerLoss":true}}}""", false },
        { "HANG-UI", """{"context":{"hangs":{"count":2,"longestMs":9000}}}""", true },
        { "HANG-UI", """{"context":{"hangs":{"count":0,"longestMs":0}}}""", false },
        { "ERR-REPEAT", """{"log":{"groups":[{"area":"sensors","type":"IOException","code":-2147024893,"count":120,"first":"2026-12-13T08:00:00+00:00","last":"2026-12-13T11:30:00+00:00"}]}}""", true },
        { "ERR-REPEAT", """{"log":{"groups":[{"area":"sensors","type":"IOException","code":-2147024893,"count":120,"first":"2026-12-09T08:00:00+00:00","last":"2026-12-10T11:30:00+00:00"}]}}""", false },
        { "ERR-REPEAT", """{"log":{"groups":[{"area":"spotify-pause","type":"InvalidDataException","code":-2146233087,"count":300,"first":"2026-12-13T08:00:00+00:00","last":"2026-12-13T11:30:00+00:00"}]}}""", false },
        { "PERF-MOTION", """{"context":{"perf":{"cpuPercent":14.2}},"profile":{"reducedMotion":false}}""", true },
        { "PERF-MOTION", """{"context":{"perf":{"cpuPercent":14.2}},"profile":{"reducedMotion":true}}""", false },
        { "DSP-MISSING", """{"checks":{"display":{"assigned":"missing"}}}""", true },
        { "DSP-MISSING", """{"checks":{"display":{"assigned":"none"}}}""", false },
        { "TOUCH-MAP", """{"checks":{"display":{"touch":"elsewhere"}}}""", true },
        { "TOUCH-MAP", """{"checks":{"display":{"touch":"unknown"}}}""", false },
        { "DSP-SCALE", """{"checks":{"display":{"scalesDiffer":true}}}""", true },
        { "DSP-SCALE", """{"monitors":[{"width":2560,"height":1440,"scale":1},{"width":1080,"height":1920,"scale":1.25,"portrait":true}],"checks":{"display":null}}""", true },
        { "DSP-SCALE", """{"monitors":[{"width":2560,"height":1440,"scale":1.5},{"width":1080,"height":1920,"scale":1.5}],"checks":{"display":null}}""", false },
        { "SENS-AMD-RANGE", """{"checks":{"sensors":{"cpuIssue":"implausible"}}}""", true },
        { "SENS-AMD-RANGE", """{"sensors":{"cpuTemperature":"Der CPU-Sensordienst meldet einen unmöglichen Wert (zum Beispiel 0 °C). Die CPU-Temperatur bleibt deshalb leer."},"checks":{"sensors":null}}""", true },
        { "SENS-AMD-RANGE", """{"checks":{"sensors":{"cpuIssue":"stale"}}}""", false },
        { "SENS-AMD-OLD", """{"system":{"cpuMaker":"AMD"},"checks":{"sensors":{"cpuIssue":"unsupported","cpuSupported":false}}}""", true },
        { "SENS-AMD-OLD", """{"system":{"cpuMaker":"other"},"checks":{"sensors":{"cpuIssue":"unsupported","cpuSupported":false}}}""", false },
        { "SENS-PAWNIO", """{"checks":{"sensors":{"cpuIssue":"pawnio","pawnIo":false}}}""", true },
        { "SENS-PAWNIO", """{"checks":{"sensors":{"cpuIssue":"driverError"}}}""", false },
        { "SENS-CPU-SERVICE", """{"checks":{"sensors":{"cpuIssue":"noSample","cpuService":"absent"}}}""", true },
        { "SENS-CPU-SERVICE", """{"app":{"perUser":true,"cpuSensorService":false},"sensors":{"cpuTemperature":"Der CPU-Sensordienst liefert noch keinen Messwert. Das Windows-Setup richtet ihn automatisch ein."},"checks":{"sensors":null}}""", true },
        { "SENS-CPU-SERVICE", """{"checks":{"sensors":{"cpuIssue":"noSample","cpuService":"running"}}}""", false },
        { "SENS-CPU-SERVICE", """{"checks":{"sensors":{"cpuIssue":"noSample","cpuService":"absent","cpuSupported":false}}}""", false },
        { "SENS-CPU-STOPPED", """{"checks":{"sensors":{"cpuIssue":"stale","cpuService":"stopped"}}}""", true },
        { "SENS-CPU-STOPPED", """{"checks":{"sensors":{"cpuIssue":"serviceStopped","cpuService":"stopped","setupStartError":1053}}}""", true },
        { "SENS-CPU-STOPPED", """{"checks":{"sensors":{"cpuIssue":"serviceStopped","cpuService":"unknown"}}}""", true },
        { "SENS-CPU-STOPPED", """{"checks":{"sensors":{"cpuIssue":"noSample","cpuService":"running"}}}""", false },
        { "SENS-CPU-SERVICE", """{"checks":{"sensors":{"cpuIssue":"serviceMissing","cpuService":"absent"}}}""", true },
        { "SENS-CPU-STOPPED", """{"checks":{"sensors":{"cpuIssue":"stale","cpuService":"stopped"}},"security":{"components":[{"id":"cpuSensor","state":"blocked","evidence":"service","cause":"smartAppControl"}]}}""", false },
        { "SENS-DRIVE-ADMIN", """{"system":{"build":"19045.5000"},"checks":{"system":{"admin":false}}}""", true },
        { "SENS-DRIVE-ADMIN", """{"system":{"build":"19045.5000"},"checks":{"system":{"admin":false}},"profile":{"layouts":{"home":{"widgets":{"storage":0}}}}}""", false },
        { "SENS-DRIVE-ADMIN", """{"system":{"build":"19045.5000"},"checks":{"system":{"admin":"unknown"}}}""", false },
        { "SENS-DRIVE-ADMIN", """{"checks":{"system":{"admin":false}}}""", false },
        { "SENS-DRIVE-ADMIN", """{"system":{"build":null},"checks":{"system":{"admin":false}}}""", false },
        { "HA-TOKEN", """{"checks":{"integrations":{"ha":"tokenInvalid"}}}""", true },
        { "HA-TOKEN", """{"integrations":{"homeAssistant":"Token ungültig – bitte in den Einstellungen neu eintragen."},"checks":{"integrations":{"ha":"unknown"}}}""", true },
        { "HA-TOKEN", """{"checks":{"integrations":{"ha":"connected"}}}""", false },
        { "HA-CERT", """{"checks":{"integrations":{"ha":"certificateChanged"}}}""", true },
        { "HA-CERT", """{"checks":{"integrations":{"ha":"configBroken"}}}""", false },
        { "HA-CONFIG", """{"checks":{"integrations":{"ha":"configBroken"}}}""", true },
        { "HA-CONFIG", """{"checks":{"integrations":{"ha":"certificateUntrusted"}}}""", false },
        { "HA-SUBSCRIBE", """{"checks":{"integrations":{"ha":"subscriptionRefused"}}}""", true },
        { "HA-SUBSCRIBE", """{"checks":{"integrations":{"ha":"connected"}}}""", false },
        { "HA-UNREACHABLE", """{"checks":{"integrations":{"ha":"timeout"}}}""", true },
        { "HA-UNREACHABLE", """{"integrations":{"homeAssistant":"Home Assistant: Adresse nicht gefunden. Internetverbindung und Adresse prüfen."},"checks":{"integrations":null}}""", true },
        { "HA-UNREACHABLE", """{"checks":{"integrations":{"ha":"connecting"}}}""", false },
        { "HA-UNREACHABLE", """{"integrations":{"homeAssistant":"Nicht eingerichtet"},"checks":{"integrations":null}}""", false },
        { "AI-OFF", """{"checks":{"integrations":{"agentsOff":true}}}""", true },
        { "AI-OFF", """{"checks":{"integrations":{"agentsOff":false}}}""", false },
        { "AI-CLAUDE-LOGIN", """{"integrations":{"claude":{"installed":true,"status":"Nicht angemeldet"}},"checks":{"integrations":{"claude":"unknown"}}}""", true },
        { "AI-CLAUDE-LOGIN", """{"integrations":{"claude":{"installed":true,"status":"Lokale Hooks eingerichtet"}},"checks":{"integrations":{"claude":"hooks"}}}""", false },
        { "AI-CLAUDE-CLI", """{"integrations":{"claude":{"installed":false,"status":"Nicht installiert"}}}""", true },
        { "AI-CLAUDE-CLI", """{"integrations":{"claude":{"installed":false}},"checks":{"integrations":{"agentsOff":true}}}""", false },
        { "AI-CODEX-CLI", """{"integrations":{"codex":"Nicht installiert"},"checks":{"integrations":{"codexCli":"missing","codex":"missing"}}}""", true },
        { "AI-CODEX-LOGIN", """{"integrations":{"codex":"Nicht angemeldet"},"checks":{"integrations":null}}""", true },
        { "AI-CODEX-LOGIN", """{"checks":{"integrations":{"codex":"otherAccount"}}}""", true },
        { "AI-CODEX-LOGIN", """{"checks":{"integrations":{"codex":"signedOut","agentsOff":true}}}""", false },
        { "AI-CODEX-LOGIN", """{"checks":{"integrations":{"codex":"paused"}}}""", false },
        { "AI-CODEX-CLI", """{"integrations":{"codex":"Bereit (pausiert)"},"checks":{"integrations":{"codexCli":"missing","codex":"paused"}}}""", false },
        { "SPOT-PAUSE", """{"log":{"groups":[{"area":"spotify-pause","type":"InvalidDataException","code":-2146233087,"count":3,"first":"2026-12-13T09:00:00+00:00","last":"2026-12-13T10:00:00+00:00"}]}}""", true },
        { "SPOT-PAUSE", """{"checks":{"integrations":{"spotifyPause":"recent"}}}""", true },
        { "SPOT-PAUSE", """{"log":{"groups":[{"area":"spotify-pause","type":"InvalidDataException","code":-2146233087,"count":3,"first":"2026-12-10T09:00:00+00:00","last":"2026-12-10T10:00:00+00:00"}]}}""", false },
        { "SPOT-PAUSE", """{"checks":{"integrations":{"spotifyPause":"recent","spotify":"off"}}}""", false },
        { "MEDIA-ERROR", """{"media":{"available":false,"error":"Die Windows-Mediensteuerung antwortet gerade nicht."}}""", true },
        { "MEDIA-ERROR", """{"media":{"available":false,"error":null}}""", false },
        { "MEDIA-NONE", """{"media":{"available":false,"error":null}}""", true },
        { "MEDIA-NONE", """{"media":{"available":false,"error":"Windows-Mediensteuerung ist nicht verfügbar."}}""", false },
        { "DC-APP", """{"integrations":{"discord":{"ready":false}},"checks":{"integrations":{"discordApp":false}}}""", true },
        { "DC-APP", """{"integrations":{"discord":{"ready":false,"message":"Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen."}},"checks":{"integrations":null}}""", true },
        { "DC-APP", """{"integrations":{"discord":{"ready":true}},"checks":{"integrations":{"discordApp":false}}}""", false },
        { "DC-APP", """{"integrations":{"discord":{"ready":false}},"checks":{"integrations":{"discordApp":false}},"profile":{"dock":["views"],"layouts":{"home":{"widgets":{"discord":0}}}}}""", false },
        { "DC-REJECTED", """{"integrations":{"discord":{"ready":false,"message":"Discord hat die Anwendung abgelehnt. Client-ID und Secret in den Einstellungen prüfen."}}}""", true },
        { "DC-REJECTED", """{"integrations":{"discord":{"ready":false,"message":"other"}}}""", false },
        { "DC-OFFLINE", """{"integrations":{"discord":{"ready":false,"message":"Die lokale Discord-Verbindung ist momentan nicht erreichbar."}}}""", true },
        { "DC-OFFLINE", """{"integrations":{"discord":{"ready":false,"message":"Die lokale Discord-Verbindung ist momentan nicht erreichbar."}},"profile":{"dock":["views"],"layouts":{"home":{"widgets":{"discord":0}}}}}""", false },
        { "GH-LIMIT", """{"checks":{"integrations":{"githubToken":false,"githubRemaining":"unknown","githubRateKnown":false}}}""", true },
        { "GH-LIMIT", """{"checks":{"integrations":{"githubToken":false,"githubRemaining":0}}}""", true },
        { "GH-LIMIT", """{"checks":{"integrations":{"githubToken":false,"githubRemaining":40}}}""", false },
        { "GH-LIMIT", """{"checks":{"integrations":{"githubToken":true,"githubRemaining":0}}}""", false },
        { "UPD-HALF", """{"checks":{"update":{"failedAttempt":true}}}""", true },
        { "UPD-HALF", """{"checks":{"update":{"failedAttempt":"unknown"}}}""", false },
        { "UPD-COPY", """{"app":{"portable":true,"isolated":true}}""", true },
        { "UPD-COPY", """{"app":{"isolated":true}}""", true },
        { "UPD-COPY", """{"app":{"portable":false,"isolated":false}}""", false },
        { "UPD-CHECK", """{"checks":{"update":{"status":"error","error":"checkFailed"}}}""", true },
        { "UPD-CHECK", """{"checks":{"update":{"status":"available","error":"declined"}}}""", false },
    };

    [Theory]
    [MemberData(nameof(Fixtures))]
    public void EachRuleMatchesItsFixture(string id, string patch, bool expected)
    {
        var facts = Facts(patch);
        Assert.Equal(expected, Rule(id).When(facts));
        // Without a category every rule may match: the result follows the rule.
        Assert.Equal(expected, ProblemRules.Evaluate(facts, null).Any(f => f.Rule == id));
    }

    [Fact]
    public void EveryRuleHasAMatchingAndANonMatchingFixture()
    {
        var fixtures = Fixtures.Select(row => ((string)row[0], (bool)row[2])).ToArray();
        foreach (var rule in ProblemRuleSet.All)
        {
            Assert.Contains((rule.Id, true), fixtures);
            Assert.Contains((rule.Id, false), fixtures);
        }
        Assert.All(fixtures, f => Assert.Contains(ProblemRuleSet.All, r => r.Id == f.Item1));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("start")]
    [InlineData("display")]
    [InlineData("widget")]
    [InlineData("smarthome")]
    [InlineData("agents")]
    [InlineData("media")]
    [InlineData("sensors")]
    [InlineData("update")]
    [InlineData("performance")]
    [InlineData("other")]
    [InlineData("not-an-area")]
    public void HealthyFactsGiveNoFindings(string? category) => Assert.Empty(ProblemRules.Evaluate(Facts(), category));

    [Fact]
    public void TheChosenAreaComesFirstThenGeneralRulesAndOtherAreasStayOut()
    {
        var facts = Facts("""
        {
          "checks": { "integrations": { "ha": "timeout" }, "display": { "assigned": "missing" } },
          "security": { "components": [ { "id": "cpuSensor", "state": "blocked", "evidence": "service", "cause": "smartAppControl" } ] },
          "context": { "crash": { "appCrashes": 1, "faultModuleClass": "dotnet" } }
        }
        """);
        // Smart home: its own rule, then the general ones by certainty; the screen rule belongs to another area.
        Assert.Equal(["HA-UNREACHABLE", "SYS-SAC", "CRASH-LAST"], ProblemRules.Evaluate(facts, "smarthome").Select(f => f.Rule));
        // Without an area every matching rule is listed, most certain first.
        Assert.Equal(["SYS-SAC", "DSP-MISSING", "HA-UNREACHABLE", "CRASH-LAST"], ProblemRules.Evaluate(facts, null).Select(f => f.Rule));
        Assert.Equal(ProblemRules.Evaluate(facts, null).Select(f => f.Rule), ProblemRules.Evaluate(facts, "other").Select(f => f.Rule));
        // An unknown area behaves like none.
        Assert.Equal(ProblemRules.Evaluate(facts, null).Select(f => f.Rule), ProblemRules.Evaluate(facts, "garbage").Select(f => f.Rule));
    }

    [Fact]
    public void WithinTheAreaTheMostCertainComesFirstAndTheAreaBeatsCertainty()
    {
        var facts = Facts("""
        {
          "checks": { "display": { "assigned": "missing", "touch": "elsewhere", "scalesDiffer": true } },
          "context": { "processFailures": { "gpu": 1 } },
          "security": { "components": [ { "id": "restart", "state": "blocked", "evidence": "probe", "cause": "smartAppControl" } ] }
        }
        """);
        // Display: sure, then likely (in declaration order: the graphics crash is a general rule that lists display),
        // then possible; the general Smart App Control rule is sure but not a display rule, so it follows.
        Assert.Equal(["DSP-MISSING", "GPU-CRASH", "TOUCH-MAP", "DSP-SCALE", "SYS-SAC"], ProblemRules.Evaluate(facts, "display").Select(f => f.Rule));
        var update = Facts("""{ "checks": { "update": { "failedAttempt": true, "error": "checkFailed" } }, "app": { "portable": true } }""");
        Assert.Equal(["UPD-HALF", "UPD-COPY", "UPD-CHECK"], ProblemRules.Evaluate(update, "update").Select(f => f.Rule));
    }

    [Fact]
    public void DiscordStatesAreTheOnesTheDiagnosticReportKeeps()
    {
        // Any other Discord text reaches the facts only as "other": a rule on it would never match.
        Assert.Contains(ProblemRuleSet.DiscordAppMissing, DiagnosticReport.DiscordMessages);
        Assert.Contains(ProblemRuleSet.DiscordClosed, DiagnosticReport.DiscordMessages);
        Assert.All(ProblemRuleSet.DiscordRefused, message => Assert.Contains(message, DiagnosticReport.DiscordMessages));
    }

    [Fact]
    public void FindingsCarryTheRuleAndTheCurrentLanguage()
    {
        var finding = ProblemRules.Evaluate(Facts("""{ "checks": { "integrations": { "ha": "tokenInvalid" } } }"""), "smarthome").Single();
        var rule = Rule("HA-TOKEN");
        Assert.Equal(("HA-TOKEN", "sure"), (finding.Rule, finding.Confidence));
        Assert.Equal(Loc.English ? rule.Title.En : rule.Title.De, finding.Title);
        Assert.Equal(Loc.English ? rule.Fix.En : rule.Fix.De, finding.Fix);
        Assert.Equal(new FindingAction("settings", "ha"), finding.Action);
        Assert.Equal("docs/troubleshooting.md#a-token-key-or-secret-is-rejected", finding.Docs);
    }

    [Fact]
    public void RuleIdsAreUniqueAndStable()
    {
        Assert.Equal(ProblemRuleSet.All.Length, ProblemRuleSet.All.Select(r => r.Id).Distinct(StringComparer.Ordinal).Count());
        Assert.All(ProblemRuleSet.All, r => Assert.Matches("^[A-Z]{2,6}(-[A-Z]{2,12}){1,2}$", r.Id));
        // The ids the report and the documentation refer to.
        string[] named = ["SYS-SAC", "SYS-ARM", "WV-OLD", "GPU-CRASH", "DSP-MISSING", "DSP-SCALE", "TOUCH-MAP", "SENS-CPU-SERVICE", "SENS-AMD-OLD",
            "SENS-AMD-RANGE", "SENS-DRIVE-ADMIN", "HA-UNREACHABLE", "HA-TOKEN", "HA-CERT", "AI-CLAUDE-CLI", "AI-CODEX-CLI", "SPOT-PAUSE", "GH-LIMIT",
            "DC-APP", "UPD-HALF", "DISK-LOW", "ERR-REPEAT", "CRASH-LAST", "CRASH-POWER", "HANG-UI"];
        Assert.All(named, id => Assert.Contains(ProblemRuleSet.All, r => r.Id == id));
    }

    [Fact]
    public void EveryRuleHasGermanAndEnglishTexts()
    {
        foreach (var rule in ProblemRuleSet.All)
            foreach (var (text, limit) in new[] { (rule.Title, 60), (rule.Explanation, 300), (rule.Fix, 300) })
            {
                Assert.False(string.IsNullOrWhiteSpace(text.De), rule.Id);
                Assert.False(string.IsNullOrWhiteSpace(text.En), rule.Id);
                Assert.NotEqual(text.De, text.En);
                Assert.True(text.De.Length <= limit && text.En.Length <= limit, $"{rule.Id}: text longer than {limit}");
                // English without German letters, German quotes or the German settings path.
                Assert.DoesNotMatch("[äöüÄÖÜß„]|Einstellungen →", text.En);
                Assert.DoesNotContain("Settings →", text.De);
            }
        // Explanations are one or two sentences.
        Assert.All(ProblemRuleSet.All, r => Assert.InRange(Regex.Matches(r.Explanation.En, @"[.!?](\s|$)").Count, 1, 2));
    }

    [Fact]
    public void RulesUseKnownAreasCertaintiesAndSettingsSections()
    {
        foreach (var rule in ProblemRuleSet.All)
        {
            Assert.Contains(rule.Confidence, Certainty.All);
            Assert.NotEmpty(rule.Areas);
            Assert.All(rule.Areas, area => Assert.Contains(area, ReportCategories.All));
            if (rule.Action is { } action)
            {
                Assert.Contains(action.Kind, new[] { "settings", "docs", "sensorService" });
                if (action.Kind == "settings") Assert.Contains(action.Target, ProblemRuleSet.SettingsSections);
                else if (action.Kind == "sensorService") Assert.Equal(ProblemRuleSet.StartService, action);
                else Assert.True(GuideExists(action.Target), $"{rule.Id}: {action.Target}");
            }
        }
        // The settings dialog really has these sections.
        var dialog = Repository.Read("src/ui/src/dialogs/SettingsDialog.tsx");
        Assert.All(ProblemRuleSet.SettingsSections.Where(s => s != "report"), id => Assert.Contains($"[\"{id}\",", dialog));
    }

    [Fact]
    public void GuidesPointToExistingFilesAndHeadings()
    {
        foreach (var rule in ProblemRuleSet.All.Where(r => r.Docs != null))
            Assert.True(GuideExists(rule.Docs!), $"{rule.Id}: {rule.Docs}");
        Assert.False(GuideExists("docs/troubleshooting.md#no-such-heading"));
        Assert.False(GuideExists("docs/no-such-guide.md"));
        Assert.False(GuideExists("../SECURITY.md"));
    }

    /// <summary>A guide below docs/ and, after "#", one of its headings as GitHub links it.</summary>
    private static bool GuideExists(string link)
    {
        var parts = link.Split('#', 2);
        if (!parts[0].StartsWith("docs/", StringComparison.Ordinal) || parts[0].Contains("..", StringComparison.Ordinal)) return false;
        var path = Path.Combine(Repository.Root, parts[0]);
        if (!File.Exists(path)) return false;
        return parts.Length == 1 || File.ReadLines(path).Where(l => l.StartsWith('#')).Select(Slug).Contains(parts[1]);
    }

    /// <summary>GitHub's anchor of a Markdown heading: lower case, punctuation removed, spaces as hyphens.</summary>
    internal static string Slug(string heading)
    {
        var text = heading.TrimStart('#').Trim().ToLowerInvariant();
        return new string(text.Where(c => char.IsLetterOrDigit(c) || c is ' ' or '-' or '_').ToArray()).Replace(' ', '-');
    }

    [Theory]
    [InlineData("## Discord is \"not connected\"", "discord-is-not-connected")]
    [InlineData("## Online services: GitHub, feeds, markets, Steam friends, Spotify", "online-services-github-feeds-markets-steam-friends-spotify")]
    [InlineData("## In EmberDeck: Settings → Security & compatibility", "in-emberdeck-settings--security--compatibility")]
    public void SlugsFollowGitHub(string heading, string slug) => Assert.Equal(slug, Slug(heading));

    [Theory]
    [InlineData("{}")]
    [InlineData("""{"security":"x","checks":[1,2],"context":{"crash":"y","hangs":{"count":"many"}},"log":{"groups":[1,"a",{"area":5,"last":7}]}}""")]
    [InlineData("""{"profile":{"layouts":{"home":3,"gaming":{"widgets":[1]}},"dock":"discord"},"monitors":{"scale":2},"integrations":{"claude":"x","homeAssistant":17}}""")]
    [InlineData("""{"app":[],"system":{"osArchitecture":64},"sensors":{"cpuTemperature":true},"media":{"available":"no","error":3},"createdAt":"yesterday"}""")]
    public void RulesNeverThrowOnMissingOrOddFacts(string json)
    {
        var facts = JsonNode.Parse(json)!.AsObject();
        foreach (var rule in ProblemRuleSet.All) rule.When(facts);
        foreach (var category in ReportCategories.All.Cast<string?>().Append(null)) ProblemRules.Evaluate(facts, category);
    }

    [Fact]
    public async Task RulesReadTheShapeTheReportCoreBuilds()
    {
        // The facts as the report core puts them together: the diagnostic report, the context records, the checks.
        CredentialStore.TestStore.Value = new() { ["spotify-refresh"] = "placeholder" };
        var hourAgo = DateTimeOffset.UtcNow.AddHours(-1).ToString("O", System.Globalization.CultureInfo.InvariantCulture);
        var snapshot = new JsonObject
        {
            ["haStatus"] = HomeAssistantService.TokenInvalid,
            ["cpuTemperatureIssue"] = "Für die CPU-Temperatur fehlt der Treiber PawnIO. Das EmberDeck-Setup installiert ihn mit: Setup erneut ausführen (Reparieren).",
            ["sensors"] = new JsonArray(),
            ["monitors"] = JsonOptions.Node(new[] { new MonitorInfo("a", "b", true, 0, 0, 1920, 1080), new MonitorInfo("c", "d", false, 1920, 0, 1080, 1920, 1.5, true, true) }),
            ["discord"] = new JsonObject { ["ready"] = false, ["message"] = ProblemRuleSet.DiscordAppMissing },
            ["security"] = JsonOptions.Node(new SecurityCheck.Report(DateTimeOffset.UtcNow, new { build = 26100 }, new { state = "on", source = "defender" }, "on",
                new { state = "notSigned", publisher = (string?)null }, [new SecurityCheck.Component("cpuSensor", "blocked", "service", "smartAppControl", DateTimeOffset.UtcNow, null)], "blocked", false)),
        };
        var profile = JsonNode.Parse("""{"settings":{"dockItems":["views","discord"],"reducedMotion":false},"layouts":{"home":[{"widgets":[{"kind":"storage"},{"kind":"discord"}]}]}}""");
        string[] log = [$$"""{"time":"{{hourAgo}}","lvl":"E","sid":"AB12","area":"spotify-pause","type":"InvalidDataException","code":-2146233087}"""];
        var facts = DiagnosticReport.Build(snapshot, profile, log, new { version = "0.26.0", portable = false, isolated = false, perUser = false, cpuSensorService = true },
            new JsonObject { ["osArchitecture"] = "X64", ["cpuMaker"] = "AMD" });
        facts["context"] = JsonOptions.Node(new
        {
            crash = new CrashFacts(true, false, 1, 0, 0, "graphics-nvidia", "0xc0000005", null, DateTimeOffset.UtcNow),
            processFailures = new ProcessFailureCounts(0, 0, 0, 0, 0, null, null, null),
            hangs = new HangFacts(0, 0, null),
            perf = new PerfFacts(12.5, 300, 200, 900, 400, 300, 5, 600, 45, "shown"),
        });
        facts["checks"] = await CategoryChecks.RunAsync(null, facts, CancellationToken.None, null, new SteppedTime()); // no check runs out of time on a busy PC
        facts["user"] = new JsonObject { ["category"] = null, ["frequency"] = "always", ["source"] = "panel", ["errorKey"] = null };
        var rules = ProblemRules.Evaluate(facts, null).Select(f => f.Rule).ToArray();
        Assert.Superset(new HashSet<string> { "SYS-SAC", "HA-TOKEN", "SENS-PAWNIO", "GPU-CRASH", "DSP-SCALE", "SPOT-PAUSE", "DC-APP", "PERF-MOTION" }, rules.ToHashSet());
        Assert.DoesNotContain("CRASH-LAST", rules); // the faulting module was the graphics driver
        Assert.DoesNotContain("SENS-CPU-STOPPED", rules);
        // In the smart home area: its rule first, then the general ones.
        Assert.Equal(["HA-TOKEN", "SYS-SAC", "GPU-CRASH"], ProblemRules.Evaluate(facts, "smarthome").Select(f => f.Rule));
    }

    [Fact]
    public void FactsBuiltInMemoryReadLikeParsedOnes()
    {
        // The report core builds the facts with JsonOptions.Node (records, DateTimeOffset, ints), not from text.
        var facts = new JsonObject
        {
            ["createdAt"] = DateTimeOffset.Parse("2026-12-13T12:00:00+00:00", System.Globalization.CultureInfo.InvariantCulture),
            ["context"] = JsonOptions.Node(new { crash = new CrashFacts(true, false, 2, 0, 0, "dotnet", "0xe0434352", "NullReferenceException", DateTimeOffset.UtcNow), hangs = new HangFacts(1, 7000, null) }),
            ["log"] = new JsonObject { ["groups"] = new JsonArray(new JsonObject { ["area"] = "spotify-pause", ["count"] = 2, ["last"] = "2026-12-13T11:00:00+00:00" }) },
        };
        Assert.Equal(2, ReportFacts.Num(facts, "context.crash.appCrashes"));
        Assert.True(ReportFacts.Is(facts, "context.crash.lastRunUnclean"));
        Assert.Equal("dotnet", ReportFacts.Str(facts, "context.crash.faultModuleClass"));
        Assert.Equal(new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero), ReportFacts.Now(facts));
        var rules = ProblemRules.Evaluate(facts, null).Select(f => f.Rule).ToArray();
        Assert.Contains("CRASH-LAST", rules);
        Assert.Contains("HANG-UI", rules);
        Assert.Contains("SPOT-PAUSE", rules);
    }
}

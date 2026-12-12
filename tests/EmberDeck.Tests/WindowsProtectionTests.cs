using System.ComponentModel;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Smart App Control detection, start probe, signature and the evaluation of blocked parts. Pure logic plus a
/// few calls against the real Windows of the test machine (marked as such).</summary>
// Shares the detection index cache of GameService.Pick with the other detection tests.
[Collection("game-detection")]
public sealed class WindowsProtectionTests
{
    [Theory]
    [InlineData("On", "On")]
    [InlineData("off", "Off")]
    [InlineData("Eval", "Evaluation")]
    [InlineData("", "Unknown")]
    [InlineData(null, "Unknown")]
    [InlineData("something new", "Unknown")]
    public void DefenderStateIsReadWithoutGuessing(string? value, string expected) => Assert.Equal(expected, WindowsProtection.FromDefender(value).ToString());

    [Theory]
    [InlineData(0, "Off")]
    [InlineData(1, "On")]
    [InlineData(2, "Evaluation")]
    [InlineData(7, "Unknown")]
    public void PolicyValueFollowsMicrosoftsDocumentation(int value, string expected) => Assert.Equal(expected, WindowsProtection.FromPolicy(value).ToString());

    [Fact]
    public void DefenderWinsThenPolicyThenUnknownAndOldWindowsHasNoSmartAppControl()
    {
        Assert.Equal(SmartAppControlState.Unavailable, WindowsProtection.Combine(19045, "On", 1).State); // Windows 10
        Assert.Equal(SmartAppControlState.Unavailable, WindowsProtection.Combine(22000, null, null).State); // Windows 11 21H2
        var defender = WindowsProtection.Combine(26100, "Off", 1);
        Assert.Equal((SmartAppControlState.Off, "defender"), (defender.State, defender.Source));
        var policy = WindowsProtection.Combine(26100, null, 2);
        Assert.Equal((SmartAppControlState.Evaluation, "policy"), (policy.State, policy.Source));
        Assert.Equal(SmartAppControlState.Unknown, WindowsProtection.Combine(26100, null, "text").State);
    }

    [Theory]
    [InlineData(22631, 4000, "reset")]
    [InlineData(26100, 8115, "reset")]
    [InlineData(26100, 8116, "direct")]
    [InlineData(26200, 9000, "direct")]
    [InlineData(28000, 1895, "reset")]
    [InlineData(28000, 1896, "direct")]
    [InlineData(26300, 10248, "check")]
    [InlineData(29000, 1, "direct")]
    public void TurningSmartAppControlOnAgainDependsOnTheBuild(int build, int revision, string expected) => Assert.Equal(expected, WindowsProtection.ReenableWay(build, revision));

    [Fact]
    public void WindowsSecurityPagesFallBackFromSpecificToGeneral()
    {
        Assert.Equal(["windowsdefender://smartapp/", "windowsdefender://appbrowser/", "windowsdefender:", "ms-settings:windowsdefender"], WindowsProtection.SettingsUris(26100, true, SmartAppControlState.On));
        Assert.Equal("windowsdefender://smartapp/", WindowsProtection.SettingsUris(26100, true, SmartAppControlState.Evaluation)[0]);
        // Off or not offered: Windows Security has no Smart App Control page (the link would land on its start page).
        Assert.Equal("windowsdefender://appbrowser/", WindowsProtection.SettingsUris(26300, true, SmartAppControlState.Off)[0]);
        Assert.Equal("windowsdefender://appbrowser/", WindowsProtection.SettingsUris(26100, true, SmartAppControlState.Unknown)[0]);
        Assert.Equal("windowsdefender://appbrowser/", WindowsProtection.SettingsUris(19045, true, SmartAppControlState.Unavailable)[0]);
        // Without Windows Security registered, never a windowsdefender: link (Windows would offer a Store search).
        Assert.Equal(["ms-settings:windowsdefender"], WindowsProtection.SettingsUris(26100, false, SmartAppControlState.On));
    }

    [Fact]
    public void CommonNameIsTheOnlyPartOfTheSignerShown()
    {
        Assert.Equal("Example Open Source Developer", WindowsProtection.CommonName("CN=Example Open Source Developer, O=Example, L=City, E=mail@example.com, C=DE"));
        Assert.Null(WindowsProtection.CommonName("O=No Common Name"));
        Assert.Null(WindowsProtection.CommonName(null));
    }

    /* ---------------- real Windows of the test machine ---------------- */

    [Fact]
    public void RealWindows_SystemProgramMayStartAndMissingFileIsMissing()
    {
        Assert.Equal(StartProbe.Allowed, WindowsProtection.ProbeStart(Path.Combine(Environment.SystemDirectory, "cmd.exe"), out _));
        Assert.Equal(StartProbe.Missing, WindowsProtection.ProbeStart(Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N") + ".exe"), out _));
    }

    [Fact]
    public void RealWindows_MicrosoftSignedFileIsTrustedAndTestAssemblyIsNotSigned()
    {
        var microsoft = WindowsProtection.ReadSignature(typeof(object).Assembly.Location);
        Assert.Equal(SignatureState.Trusted, microsoft.State);
        Assert.False(string.IsNullOrEmpty(microsoft.Publisher)); // ".NET" (Microsoft's .NET signing certificate)
        Assert.Equal(SignatureState.NotSigned, WindowsProtection.ReadSignature(typeof(WindowsProtectionTests).Assembly.Location).State);
    }

    [Fact]
    public void RealWindows_SmartAppControlStateIsAKnownValue()
    {
        var status = WindowsProtection.ReadSmartAppControl();
        Assert.Contains(status.Source, new[] { "defender", "policy", "build", "none" });
        if (WindowsProtection.WindowsVersion().Build < WindowsProtection.SmartAppControlBuild) Assert.Equal(SmartAppControlState.Unavailable, status.State);
    }

    [Fact]
    public async Task RealWindows_FullCheckRunsWithoutAdminRightsAndNamesEveryCorePart()
    {
        var report = await new SecurityCheck().RunAsync();
        var json = JsonOptions.Node(report)!;
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "emberdeck-security-check.json"), json.ToJsonString(JsonOptions.Pretty));
        Assert.Contains(report.Components, c => c.Id == "restart");
        Assert.Contains(report.Components, c => c.Id == "cpuSensor");
        Assert.Contains(report.Summary, new[] { "ok", "attention", "blocked" });
        Assert.NotNull(json["smartAppControl"]?["state"]);
    }

    /* ---------------- events and evaluation ---------------- */

    private const string BlockXml = """
        <Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event"><System><Provider Name="Microsoft-Windows-CodeIntegrity"/><EventID>3077</EventID><TimeCreated SystemTime="2026-12-10T08:50:27.1234567Z"/></System>
        <EventData><Data Name="File Name">\Device\HarddiskVolume3\Program Files\EmberDeck\EmberDeck.exe</Data><Data Name="Process Name">\Device\HarddiskVolume3\Program Files\EmberDeck\EmberDeck.exe</Data><Data Name="PolicyName">VerifiedAndReputableDesktop</Data></EventData></Event>
        """;
    private static readonly Dictionary<string, string> Drives = new() { [@"\Device\HarddiskVolume3"] = "C:" };

    [Fact]
    public void CodeIntegrityBlockIsMappedToTheEmberDeckPart()
    {
        var e = SecurityCheck.ParseBlockEvent(BlockXml, Drives, @"C:\Program Files\EmberDeck\", @"C:\Users\x\AppData\Local\EmberDeck\updates");
        Assert.NotNull(e);
        Assert.Equal(("restart", "EmberDeck.exe", false, true), (e!.Part, e.File, e.Audit, e.SmartAppControl));
        Assert.Equal(new DateTimeOffset(2026, 12, 10, 8, 50, 27, TimeSpan.Zero), new DateTimeOffset(e.Time.Year, e.Time.Month, e.Time.Day, e.Time.Hour, e.Time.Minute, e.Time.Second, TimeSpan.Zero));
        // Files of other programs are never reported.
        Assert.Null(SecurityCheck.ParseBlockEvent(BlockXml.Replace(@"Program Files\EmberDeck\EmberDeck.exe</Data><Data Name=""Process", @"Tools\other.exe</Data><Data Name=""Process"), Drives, @"C:\Program Files\EmberDeck\", @"C:\x\updates"));
    }

    [Theory]
    [InlineData(@"C:\Program Files\EmberDeck\EmberDeck.exe", "restart")]
    [InlineData(@"C:\Program Files\EmberDeck\Sensor\EmberDeck.CpuSensor.exe", "cpuSensor")]
    [InlineData(@"C:\Program Files\EmberDeck\Sensor\HidSharp.dll", "cpuSensor")]
    [InlineData(@"C:\Program Files\EmberDeck\unins000.exe", "uninstaller")]
    [InlineData(@"C:\Program Files\EmberDeck\NAudio.dll", "modules")]
    [InlineData(@"C:\Users\x\AppData\Local\EmberDeck\updates\0.22.0\EmberDeck-Setup-0.22.0-silent.exe", "update")]
    [InlineData(@"C:\Program Files\Other\EmberDeck.exe", null)]
    public void BlockedFilesBelongToParts(string file, string? part) => Assert.Equal(part, SecurityCheck.PartOf(file, @"C:\Program Files\EmberDeck", @"C:\Users\x\AppData\Local\EmberDeck\updates"));

    [Fact]
    public void DevicePathsBecomeDrivePaths()
    {
        Assert.Equal(@"C:\Program Files\EmberDeck\EmberDeck.exe", SecurityCheck.ToDosPath(@"\Device\HarddiskVolume3\Program Files\EmberDeck\EmberDeck.exe", Drives));
        Assert.Equal(@"\Device\HarddiskVolume9\x.exe", SecurityCheck.ToDosPath(@"\Device\HarddiskVolume9\x.exe", Drives));
    }

    [Fact]
    public void ServiceManagerEventIsRead()
    {
        const string xml = """
            <Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event"><System><EventID>7000</EventID><TimeCreated SystemTime="2026-12-10T08:53:40.0000000Z"/></System>
            <EventData><Data Name="param1">EmberDeck CPU-Sensor</Data><Data Name="param2">%%4551</Data></EventData></Event>
            """;
        var e = SecurityCheck.ParseServiceEvent(xml);
        Assert.Equal(("EmberDeck CPU-Sensor", "%%4551"), (e!.Value.Name, e.Value.Reason));
    }

    private static SecurityCheck.Inputs Inputs(SmartAppControlState sac = SmartAppControlState.Off, StartProbe app = StartProbe.Allowed, int appError = 0,
        bool serviceInstalled = true, StartProbe service = StartProbe.Allowed, bool running = true, bool startBlocked = false,
        SecurityCheck.BlockEvent[]? events = null, AppControl.Block[]? launches = null) =>
        new(sac, SignatureState.NotSigned, new(app, appError), serviceInstalled ? new(service, 0) : null, null,
            new(serviceInstalled, @"C:\Program Files\EmberDeck\Sensor\EmberDeck.CpuSensor.exe", running, startBlocked, startBlocked ? DateTimeOffset.UtcNow : null),
            events ?? [], launches ?? []);

    [Fact]
    public void ProvenBlockIsBlockedAndNamesTheCause()
    {
        var c = SecurityCheck.Evaluate(Inputs(SmartAppControlState.On, StartProbe.Blocked, 4551)).Single(x => x.Id == "restart");
        Assert.Equal(("blocked", "probe", "smartAppControl"), (c.State, c.Evidence, c.Cause));
        // The same error with Smart App Control off comes from another policy (App Control for Business).
        Assert.Equal("appControl", SecurityCheck.Evaluate(Inputs(SmartAppControlState.Off, StartProbe.Blocked, 4551)).Single(x => x.Id == "restart").Cause);
        Assert.Equal("appLocker", SecurityCheck.Evaluate(Inputs(SmartAppControlState.Off, StartProbe.Blocked, 1260)).Single(x => x.Id == "restart").Cause);
    }

    [Fact]
    public void ServiceManagerProofBlocksTheSensorServiceButAStoppedServiceAloneDoesNot()
    {
        Assert.Equal(("blocked", "service"), Pick(SecurityCheck.Evaluate(Inputs(SmartAppControlState.On, running: false, startBlocked: true)), "cpuSensor"));
        Assert.Equal(("ok", "probe"), Pick(SecurityCheck.Evaluate(Inputs(SmartAppControlState.On, running: false)), "cpuSensor"));
        var earlier = new SecurityCheck.BlockEvent(DateTimeOffset.UtcNow.AddHours(-2), "EmberDeck.CpuSensor.exe", "cpuSensor", false, true);
        Assert.Equal(("suspected", "event"), Pick(SecurityCheck.Evaluate(Inputs(SmartAppControlState.On, running: false, events: [earlier])), "cpuSensor"));
        Assert.Equal(("absent", "none"), Pick(SecurityCheck.Evaluate(Inputs(serviceInstalled: false)), "cpuSensor"));
    }

    [Fact]
    public void EarlierBlockThatNoLongerAppliesIsHistoryNotAProblem()
    {
        var earlier = new SecurityCheck.BlockEvent(DateTimeOffset.UtcNow.AddHours(-1), "EmberDeck.exe", "restart", false, true);
        var restart = SecurityCheck.Evaluate(Inputs(events: [earlier])).Single(x => x.Id == "restart");
        Assert.Equal("ok", restart.State);
        Assert.Equal(earlier.Time, restart.LastBlocked);
    }

    [Fact]
    public void RealStartsShowOnlyWhenTheyHappened()
    {
        Assert.DoesNotContain(SecurityCheck.Evaluate(Inputs()), c => c.Id is "programs" or "update" or "modules");
        var launch = new AppControl.Block("programs", "tool.exe", DateTimeOffset.UtcNow);
        var programs = SecurityCheck.Evaluate(Inputs(launches: [launch])).Single(x => x.Id == "programs");
        Assert.Equal(("blocked", "launch", "tool.exe"), (programs.State, programs.Evidence, programs.Detail));
    }

    [Fact]
    public void SummaryNeverWarnsAboutSmartAppControlAloneOnceSigned()
    {
        var ok = SecurityCheck.Evaluate(Inputs(SmartAppControlState.On));
        Assert.Equal("attention", SecurityCheck.Summary(ok, SmartAppControlState.On, SignatureState.NotSigned));
        Assert.Equal("ok", SecurityCheck.Summary(ok, SmartAppControlState.On, SignatureState.Trusted));
        Assert.Equal("ok", SecurityCheck.Summary(ok, SmartAppControlState.Off, SignatureState.NotSigned));
        Assert.Equal("blocked", SecurityCheck.Summary(SecurityCheck.Evaluate(Inputs(SmartAppControlState.On, StartProbe.Blocked, 4551)), SmartAppControlState.On, SignatureState.Trusted));
    }

    [Fact]
    public void DiagnosticsKeepStatesButDropProgramNames()
    {
        var report = JsonNode.Parse("""{"summary":"blocked","components":[{"id":"programs","state":"blocked","detail":"private-tool.exe"}]}""");
        var safe = SecurityCheck.ForDiagnostics(report)!.ToJsonString();
        Assert.Contains("\"blocked\"", safe);
        Assert.DoesNotContain("private-tool", safe);
    }

    [Fact]
    public void BlockedLibraryLoadCountsAsApplicationControl()
    {
        Assert.True(AppControl.Blocked(new FileLoadException("blocked") { HResult = unchecked((int)0x800711C7) }));
        Assert.True(AppControl.Blocked(new Win32Exception(1260)));
        Assert.False(AppControl.Blocked(new FileLoadException("other") { HResult = unchecked((int)0x80070002) }));
        Assert.Equal("tool.exe", AppControl.FileName(new Win32Exception(4551, @"An error occurred trying to start process 'C:\Users\x\Tools\tool.exe' with working directory 'C:\Users\x'.")));
    }

    private static (string, string) Pick(SecurityCheck.Component[] list, string id) { var c = list.Single(x => x.Id == id); return (c.State, c.Evidence); }
}

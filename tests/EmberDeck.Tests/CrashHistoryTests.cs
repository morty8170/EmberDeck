using System.Text.Json;
using EmberDeck.Services.Report;
using static EmberDeck.Services.Report.CrashHistory;

namespace EmberDeck.Tests;

/// <summary>What Windows recorded about EmberDeck's crashes, read from event XML (artificial fixtures in the shape
/// wevtapi renders them): only EmberDeck.exe counts, only a module class, an exception code and a type survive, and a
/// power loss is told apart. Plus the hang watchdog's decisions on a simulated clock.</summary>
public sealed class CrashHistoryTests
{
    private static readonly DateTimeOffset At = new(2026, 12, 13, 9, 0, 0, TimeSpan.Zero);
    // Folder and mail names that must never come out of the parser (the user's name segment stays a placeholder).
    private const string Canary = "canary-folder";

    private static string Event(string provider, int id, DateTimeOffset at, string data) => $"""
        <Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event">
          <System>
            <Provider Name="{provider}" />
            <EventID Qualifiers="0">{id}</EventID>
            <Level>2</Level>
            <TimeCreated SystemTime="{at.UtcDateTime.ToString("o", System.Globalization.CultureInfo.InvariantCulture)}" />
            <Channel>Application</Channel>
            <Computer>desk.example.com</Computer>
          </System>
          <EventData>{data}</EventData>
        </Event>
        """;

    private static string AppError(DateTimeOffset at, string app = "EmberDeck.exe", string module = "nvwgf2umx.dll", string code = "c0000005") => Event("Application Error", 1000, at, $"""
        <Data Name="AppName">{app}</Data><Data Name="AppVersion">0.26.0.0</Data><Data Name="AppTimeStamp">6750a1b2</Data>
        <Data Name="ModuleName">{module}</Data><Data Name="ModuleVersion">32.0.15.6094</Data><Data Name="ModuleTimeStamp">66e1f2a3</Data>
        <Data Name="ExceptionCode">{code}</Data><Data Name="FaultingOffset">00000000001a2b3c</Data><Data Name="ProcessId">0x1f40</Data>
        <Data Name="ProcessCreationTime">0x1db4d5e6f7a8b9c</Data><Data Name="AppPath">C:\Users\%USERNAME%\{Canary}\AppData\Local\Programs\EmberDeck\{app}</Data>
        <Data Name="ModulePath">C:\Users\%USERNAME%\{Canary}\AppData\Local\Temp\{module}</Data><Data Name="IntegratorReportId">00000000-0000-0000-0000-000000000001</Data>
        <Data Name="PackageFullName"></Data><Data Name="PackageRelativeAppId"></Data>
        """);

    private static string Runtime(DateTimeOffset at, string app = "EmberDeck.exe") => Event(".NET Runtime", 1026, at, $"""
        <Data>Application: {app}
        CoreCLR Version: 10.0.125.57005
        .NET Version: 10.0.1
        Description: The process was terminated due to an unhandled exception.
        Exception Info: System.InvalidOperationException: The file C:\Users\%USERNAME%\{Canary}\Documents\secret.txt of {Canary}@example.com is in use.
           at EmberDeck.MainWindow.PollAsync()
        </Data>
        """);

    private static string Report(DateTimeOffset at, string name = "APPCRASH", string app = "EmberDeck.exe") => Event("Windows Error Reporting", 1001, at, $"""
        <Data>1234567890</Data><Data>4</Data><Data>{name}</Data><Data>Not available</Data><Data>0</Data>
        <Data>{app}</Data><Data>0.26.0.0</Data><Data>6750a1b2</Data><Data>ucrtbase.dll</Data><Data>10.0.26100.1</Data><Data>66e1f2a3</Data>
        <Data>c0000409</Data><Data>000000000009e4f2</Data><Data></Data><Data></Data>
        <Data>C:\Users\%USERNAME%\{Canary}\AppData\Local\Temp\WER.tmp.mdmp</Data><Data>C:\ProgramData\Microsoft\Windows\WER\ReportArchive\AppCrash_{app}</Data>
        """);

    [Fact]
    public void An_application_error_of_EmberDeck_keeps_module_class_and_code_only()
    {
        var crash = Parse(AppError(At))!.Value;
        Assert.Equal(new CrashEvent(CrashKind.Crash, At, "graphics-nvidia", "0xc0000005"), crash);
        // The same layout without names (older Windows builds): by position.
        var positional = Event("Application Error", 1000, At, """
            <Data>EmberDeck.exe</Data><Data>0.26.0.0</Data><Data>6750a1b2</Data><Data>KERNELBASE.dll</Data><Data>10.0.26100.1</Data>
            <Data>66e1f2a3</Data><Data>e0434352</Data><Data>000000000005f39c</Data>
            """);
        Assert.Equal(new CrashEvent(CrashKind.Crash, At, "windows", "0xe0434352"), Parse(positional));
    }

    [Fact]
    public void Other_programs_and_the_shared_WebView2_runtime_are_not_counted()
    {
        Assert.Null(Parse(AppError(At, app: "msedgewebview2.exe", module: "EmbeddedBrowserWebView.dll")));
        Assert.Null(Parse(AppError(At, app: "Game.exe")));
        Assert.Null(Parse(Runtime(At, app: "OtherTool.exe")));
        Assert.Null(Parse(Report(At, app: "msedgewebview2.exe")));
        Assert.Null(Parse(Event("Application Hang", 1002, At, """<Data Name="AppName">Game.exe</Data>""")));
        Assert.Null(Parse(Event("Some Provider", 1000, At, """<Data Name="AppName">EmberDeck.exe</Data>""")));
        Assert.Null(Parse("<Event><broken"));
        Assert.Null(Parse(Event("Application Error", 1000, At, "").Replace("SystemTime=", "Other=")));
    }

    [Fact]
    public void A_dotnet_crash_keeps_only_the_exception_type()
    {
        var runtime = Parse(Runtime(At))!.Value;
        Assert.Equal(new CrashEvent(CrashKind.Runtime, At, ExceptionType: "System.InvalidOperationException"), runtime);
        Assert.Equal("EmberDeck.Services.UpdateException", ExceptionTypeIn("Exception Info: EmberDeck.Services.UpdateException: x"));
        Assert.Null(ExceptionTypeIn("Exception Info: Contoso.Library.CustomException: x"));
    }

    [Fact]
    public void Nothing_of_a_path_name_or_message_reaches_the_facts()
    {
        var events = new[] { AppError(At), Runtime(At.AddSeconds(1)), Report(At.AddSeconds(2)), Report(At.AddMinutes(30)) }
            .Select(Parse).OfType<CrashEvent>().ToList();
        var facts = Summarize(events, At.AddHours(-1), unclean: true);
        var json = JsonSerializer.Serialize(facts);
        Assert.DoesNotContain(Canary, json);
        Assert.DoesNotContain("secret", json);
        Assert.DoesNotContain("example.com", json);
        Assert.DoesNotContain("Users", json);
        Assert.DoesNotContain(".exe", json);
        Assert.DoesNotContain(".dll", json);
        // The WER report two seconds after the crash is the same crash; the one half an hour later is another.
        Assert.Equal(2, facts.AppCrashes);
        Assert.Equal(1, facts.RuntimeErrors);
        Assert.True(facts.LastRunUnclean);
        Assert.False(facts.PowerLoss);
        // Module class and code of the newest crash (the later WER report), type of the .NET Runtime event.
        Assert.Equal(("windows", "0xc0000409", "System.InvalidOperationException"), (facts.FaultModuleClass, facts.ExceptionCode, facts.ExceptionType));
        Assert.Equal(At.AddMinutes(30), facts.LastAt);
    }

    [Fact]
    public void Hangs_reports_and_power_losses_are_told_apart()
    {
        var hang = Event("Application Hang", 1002, At, """<Data Name="AppName">EmberDeck.exe</Data><Data Name="ExeFileName">C:\Users\%USERNAME%\canary-folder\EmberDeck.exe</Data>""");
        var hangReport = Report(At.AddSeconds(20), name: "AppHangB1");
        var lateHangReport = Report(At.AddHours(2), name: "AppHangB1");
        var kernelPower = Event("Microsoft-Windows-Kernel-Power", 41, At.AddHours(3), """<Data Name="BugcheckCode">0</Data>""");
        var unexpected = Event("EventLog", 6008, At.AddHours(3).AddSeconds(9), """<Data>09:00:00</Data><Data>13.12.2026</Data>""");
        var events = new[] { hang, hangReport, lateHangReport, kernelPower, unexpected }.Select(Parse).OfType<CrashEvent>().ToList();
        Assert.Equal([CrashKind.Hang, CrashKind.ReportedHang, CrashKind.ReportedHang, CrashKind.PowerLoss, CrashKind.PowerLoss], events.Select(e => e.Kind));
        var facts = Summarize(events, At.AddMinutes(-1), unclean: true);
        Assert.Equal((0, 2, 0, true), (facts.AppCrashes, facts.AppHangs, facts.RuntimeErrors, facts.PowerLoss));
        // The power loss is not an event of EmberDeck: the last one stays the late hang report.
        Assert.Equal(At.AddHours(2), facts.LastAt);
        // Only the window counts.
        var later = Summarize(events, At.AddHours(2).AddMinutes(30), unclean: true);
        Assert.Equal((0, 0, true, (DateTimeOffset?)null), (later.AppHangs, later.AppCrashes, later.PowerLoss, later.LastAt));
    }

    [Fact]
    public void The_hint_blames_the_power_cut_only_without_a_crash_of_EmberDeck()
    {
        var empty = Empty(true);
        Assert.True(EmberDeck.MainWindow.UncleanByPowerLoss(empty with { PowerLoss = true }));
        Assert.False(EmberDeck.MainWindow.UncleanByPowerLoss(empty));
        Assert.False(EmberDeck.MainWindow.UncleanByPowerLoss(empty with { PowerLoss = true, AppCrashes = 1 }));
        Assert.False(EmberDeck.MainWindow.UncleanByPowerLoss(empty with { PowerLoss = true, RuntimeErrors = 1 }));
        Assert.False(EmberDeck.MainWindow.UncleanByPowerLoss(empty with { PowerLoss = true, AppHangs = 1 }));
    }

    [Fact]
    public void A_normal_shutdown_or_restart_of_Windows_is_told_apart()
    {
        // User32 1074 (a program or the user started the shutdown/restart, also with Fast Startup), EventLog 6006 and
        // Kernel-General 13 (the system went down normally). Wininit's own event 13 is something else.
        var initiated = Event("User32", 1074, At.AddHours(1), """<Data Name="param1">C:\Windows\Explorer.EXE (DESK)</Data><Data Name="param7">DESK\canary-folder</Data>""");
        var stopped = Event("EventLog", 6006, At.AddHours(1).AddSeconds(20), "");
        var kernel = Event("Microsoft-Windows-Kernel-General", 13, At.AddHours(1).AddSeconds(26), "");
        Assert.Equal([CrashKind.Shutdown, CrashKind.Shutdown, CrashKind.Shutdown], new[] { initiated, stopped, kernel }.Select(Parse).Select(e => e!.Value.Kind));
        Assert.Null(Parse(Event("Microsoft-Windows-Wininit", 13, At, "")));
        Assert.Null(Parse(Event("User32", 1075, At, "")));
        // The next boot (Kernel-General 12; Kernel-Boot 27 also after Fast Startup) proves Windows really went down.
        var started = Event("Microsoft-Windows-Kernel-General", 12, At.AddHours(1).AddMinutes(2), "");
        var booted = Event("Microsoft-Windows-Kernel-Boot", 27, At.AddHours(1).AddMinutes(2), """<Data Name="BootType">1</Data>""");
        Assert.Equal([CrashKind.Boot, CrashKind.Boot], new[] { started, booted }.Select(Parse).Select(e => e!.Value.Kind));
        List<CrashEvent> Of(params string[] xml) => xml.Select(Parse).OfType<CrashEvent>().ToList();
        var facts = Summarize(Of(initiated, stopped, kernel, started), At, unclean: true);
        Assert.Equal((true, false, 0, (DateTimeOffset?)null), (facts.Shutdown, facts.PowerLoss, facts.AppCrashes, facts.LastAt));
        Assert.DoesNotContain(Canary, JsonSerializer.Serialize(facts));
        Assert.True(Summarize(Of(initiated, booted), At, unclean: true).Shutdown);
        // A shutdown that was only started (1074) and then cancelled, with no boot after it, is no shutdown.
        Assert.False(Summarize(Of(initiated), At, unclean: true).Shutdown);
        Assert.False(Summarize(Of(booted, Event("User32", 1074, At.AddHours(3), "")), At, unclean: true).Shutdown);
        // Only the window counts: a shutdown before the run started says nothing about how it ended.
        Assert.False(Summarize(Of(initiated, started), At.AddHours(1).AddMinutes(1), unclean: true).Shutdown);
    }

    [Fact]
    public void After_a_normal_shutdown_without_a_crash_or_hang_no_hint_follows()
    {
        var empty = Empty(true);
        Assert.True(EmberDeck.MainWindow.UncleanByShutdown(empty with { Shutdown = true }));
        Assert.False(EmberDeck.MainWindow.UncleanByShutdown(empty));
        // A real crash, hang or .NET error of EmberDeck in that run is still reported.
        Assert.False(EmberDeck.MainWindow.UncleanByShutdown(empty with { Shutdown = true, AppCrashes = 1 }));
        Assert.False(EmberDeck.MainWindow.UncleanByShutdown(empty with { Shutdown = true, AppHangs = 1 }));
        Assert.False(EmberDeck.MainWindow.UncleanByShutdown(empty with { Shutdown = true, RuntimeErrors = 1 }));
        // Windows also went down hard in that window: the calm power-loss note stays.
        Assert.False(EmberDeck.MainWindow.UncleanByShutdown(empty with { Shutdown = true, PowerLoss = true }));
        // The hang watchdog noted a hang in that run's marker (for example the window froze before Windows asked it):
        // reported, even when Windows wrote no hang event of its own.
        Assert.False(EmberDeck.MainWindow.UncleanByShutdown(empty with { Shutdown = true }, hangInRun: true));
        // The notice checks the shutdown before it adds anything.
        var notice = Repository.Read("src/EmberDeck/MainWindow.Context.cs");
        var body = notice[notice.IndexOf("private async Task NoticeUncleanExitAsync()", StringComparison.Ordinal)..];
        Assert.True(body.IndexOf("UncleanByShutdown(facts, RunMarker.Previous?.Hang == true)", StringComparison.Ordinal) is var check and >= 0 && check < body.IndexOf("_notifications.Add(", StringComparison.Ordinal));
    }

    [Fact]
    public void After_an_update_without_a_crash_or_hang_no_hint_follows()
    {
        // The marker names the version of the run it belongs to: another one now means that a setup closed EmberDeck in
        // between, by force if it had to.
        var empty = Empty(true);
        Assert.True(EmberDeck.MainWindow.UncleanByUpdate(empty, "0.35.2", "0.35.3"));
        Assert.True(EmberDeck.MainWindow.UncleanByUpdate(empty, "0.35.3", "0.35.2")); // back to an older version
        // The same version (nothing was installed) or a marker without one says nothing about an update.
        Assert.False(EmberDeck.MainWindow.UncleanByUpdate(empty, "0.35.3", "0.35.3"));
        Assert.False(EmberDeck.MainWindow.UncleanByUpdate(empty, null, "0.35.3"));
        // What really went wrong in that run is still reported.
        Assert.False(EmberDeck.MainWindow.UncleanByUpdate(empty with { AppCrashes = 1 }, "0.35.2", "0.35.3"));
        Assert.False(EmberDeck.MainWindow.UncleanByUpdate(empty with { AppHangs = 1 }, "0.35.2", "0.35.3"));
        Assert.False(EmberDeck.MainWindow.UncleanByUpdate(empty with { RuntimeErrors = 1 }, "0.35.2", "0.35.3"));
        Assert.False(EmberDeck.MainWindow.UncleanByUpdate(empty with { PowerLoss = true }, "0.35.2", "0.35.3"));
        Assert.False(EmberDeck.MainWindow.UncleanByUpdate(empty, "0.35.2", "0.35.3", hangInRun: true));
        var notice = Repository.Read("src/EmberDeck/MainWindow.Context.cs");
        var body = notice[notice.IndexOf("private async Task NoticeUncleanExitAsync()", StringComparison.Ordinal)..];
        Assert.True(body.IndexOf("UncleanByUpdate(facts, RunMarker.Previous?.Version, AppInfo.Version, RunMarker.Previous?.Hang == true)", StringComparison.Ordinal) is var check and >= 0 && check < body.IndexOf("_notifications.Add(", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("EmberDeck.exe", "emberdeck")]
    [InlineData("EmberDeck.dll", "emberdeck")]
    [InlineData("coreclr.dll", "dotnet")]
    [InlineData("clrjit.dll", "dotnet")]
    [InlineData("System.Private.CoreLib.dll", "dotnet")]
    [InlineData("EmbeddedBrowserWebView.dll", "webview2")]
    [InlineData("msedge.dll", "webview2")]
    [InlineData("nvwgf2umx.dll", "graphics-nvidia")]
    [InlineData("nvd3dumx.dll", "graphics-nvidia")]
    [InlineData("nvoglv64.dll", "graphics-nvidia")]
    [InlineData("atiumd64.dll", "graphics-amd")]
    [InlineData("amdxc64.dll", "graphics-amd")]
    [InlineData("igd10iumd64.dll", "graphics-intel")]
    [InlineData("AudioSes.dll", "audio")]
    [InlineData("audiodg.exe", "audio")]
    [InlineData("ntdll.dll", "windows")]
    [InlineData("KERNELBASE.dll", "windows")]
    [InlineData("ucrtbase.dll", "windows")]
    [InlineData("user32.dll", "windows")]
    [InlineData("combase.dll", "windows")]
    [InlineData(@"C:\Users\%USERNAME%\canary-folder\Tools\hook.dll", "other")]
    [InlineData("unknown", "other")]
    public void A_faulting_module_becomes_one_of_a_few_classes(string module, string expected) => Assert.Equal(expected, ModuleClass(module));

    [Fact]
    public void Codes_are_hex_or_nothing()
    {
        Assert.Equal("0xc0000005", Code("c0000005"));
        Assert.Equal("0xc0000005", Code("0xC0000005"));
        Assert.Equal("0x00000409", Code("409"));
        Assert.Null(Code("access violation"));
        Assert.Null(Code("123456789"));
        Assert.Null(ModuleClass(null));
        Assert.Null(ModuleClass("  "));
    }

    [Fact]
    public void Both_logs_are_asked_with_providers_ids_and_the_window()
    {
        var asked = new List<(string Channel, string Query, int Max)>();
        IEnumerable<string> Reader(string channel, string query, int max)
        {
            asked.Add((channel, query, max));
            return channel == "Application" ? [AppError(At.AddMinutes(5))] : [Event("EventLog", 6008, At.AddMinutes(7), "")];
        }
        var facts = Collect(At, At.AddHours(1), unclean: false, Reader);
        Assert.Equal(["Application", "System"], asked.Select(a => a.Channel));
        Assert.Contains("@Name='Application Error'", asked[0].Query);
        Assert.Contains("@Name='.NET Runtime'", asked[0].Query);
        Assert.Contains("EventID=1026", asked[0].Query);
        Assert.Contains("timediff(@SystemTime) <= 3601000", asked[0].Query);
        Assert.Contains("EventID=41", asked[1].Query);
        Assert.Contains("@Name='EventLog'", asked[1].Query);
        Assert.Contains("@Name='User32'", asked[1].Query);
        Assert.Contains("@Name='Microsoft-Windows-Kernel-General'", asked[1].Query);
        Assert.Contains("EventID=1074", asked[1].Query);
        Assert.Contains("EventID=6006", asked[1].Query);
        Assert.Contains("EventID=13", asked[1].Query);
        Assert.Contains("EventID=12", asked[1].Query);
        Assert.Contains("@Name='Microsoft-Windows-Kernel-Boot'", asked[1].Query);
        Assert.Contains("EventID=27", asked[1].Query);
        Assert.Equal((1, true, false), (facts.AppCrashes, facts.PowerLoss, facts.LastRunUnclean));
    }

    [Fact]
    public async Task Reading_the_real_logs_never_throws_and_stays_within_its_limit()
    {
        // Without admin rights both logs are readable; a refused one simply reads as nothing.
        var facts = CrashHistory.Read(DateTimeOffset.UtcNow.AddHours(-1));
        Assert.True(facts.AppCrashes >= 0 && facts.AppHangs >= 0 && facts.RuntimeErrors >= 0);

        // A log that never answers: the read gives up and reports nothing while the log still hangs.
        Assert.Equal(TimeSpan.FromSeconds(2), CrashHistory.Limit);
        using var hanging = new ManualResetEventSlim();
        try
        {
            var given = await Task.Run(() => CrashHistory.Read(At, (_, _, _) => { hanging.Wait(); return [AppError(At.AddMinutes(5))]; })).WaitAsync(Hang.Limit);
            Assert.Equal(CrashHistory.Empty(given.LastRunUnclean), given);
        }
        finally { hanging.Set(); }
    }

    // ---------- HangWatchdog: decisions on a simulated clock (ms) ----------

    private static DateTimeOffset Wall(long ms) => At.AddMilliseconds(ms);

    /// <summary>Beats every second and looks every 5 s from <paramref name="from"/> to <paramref name="to"/>, as the
    /// two timers would while the interface answers.</summary>
    private static void Healthy(HangDetector detector, long from, long to)
    {
        for (var t = from + 1000; t <= to; t += 1000)
        {
            Assert.Equal((null, false), detector.Beat(t, Wall(t)));
            if (t % 5000 == 0) Assert.False(detector.Check(t, Wall(t)));
        }
    }

    [Fact]
    public void A_thread_that_answers_never_counts()
    {
        var detector = new HangDetector(0);
        Healthy(detector, 0, 120_000);
        Assert.Equal(new HangFacts(0, 0, null), detector.Facts());
    }

    [Fact]
    public void A_hang_is_seen_by_the_watching_thread_and_measured_when_it_ends()
    {
        var detector = new HangDetector(0);
        Healthy(detector, 0, 10_000);
        // The interface thread stops after its beat at 10 s; the watching thread keeps looking.
        Assert.True(detector.Check(15_000, Wall(15_000)));               // 5 s without a beat: a hang, logged once
        Assert.False(detector.Check(20_000, Wall(20_000)));              // still the same hang
        Assert.False(detector.Check(25_000, Wall(25_000)));
        Assert.Equal((17_500L, false), detector.Beat(27_500, Wall(27_500))); // answers again after 17.5 s
        Assert.Equal(new HangFacts(1, 17_500, Wall(15_000)), detector.Facts());
        Healthy(detector, 27_500, 60_000);
        Assert.Equal(1, detector.Facts().Count);
    }

    [Fact]
    public void A_short_hang_between_two_looks_is_counted_by_the_next_beat()
    {
        var detector = new HangDetector(0);
        Healthy(detector, 0, 12_000);
        Assert.False(detector.Check(15_000, Wall(15_000)));              // 3 s since the beat at 12 s
        Assert.Equal((6_500L, true), detector.Beat(18_500, Wall(18_500))); // 6.5 s stall, counted by the beat
        Assert.False(detector.Check(20_000, Wall(20_000)));
        Assert.Equal(new HangFacts(1, 6_500, Wall(18_500)), detector.Facts());
        // A gap just under 5 s is no hang.
        Assert.Equal((null, false), detector.Beat(23_400, Wall(23_400)));
        Assert.Equal(1, detector.Facts().Count);
    }

    [Fact]
    public void Standby_and_a_frozen_process_are_no_hang()
    {
        var detector = new HangDetector(0);
        Healthy(detector, 0, 10_000);
        // Windows announces standby; the threads stop until the resume.
        detector.Suspend(10_500);
        Assert.False(detector.Check(15_000, Wall(15_000)));
        detector.Resume(16_000);
        Assert.Equal((null, false), detector.Beat(16_500, Wall(16_500)));
        Healthy(detector, 16_000, 30_000);
        // No resume notice at all: after the grace time the watch works again.
        detector.Suspend(30_100);
        Assert.Equal((null, false), detector.Beat(37_000, Wall(37_000))); // gap while resting
        Healthy(detector, 37_000, 100_000);
        Assert.True(detector.Check(110_000, Wall(110_000)));            // a real hang after the grace time counts again
        detector.Beat(111_000, Wall(111_000));
        Assert.Equal(1, detector.Facts().Count);

        // Modern standby, a debugger, a paused VM: both threads stood still for minutes.
        var frozen = new HangDetector(0);
        Healthy(frozen, 0, 10_000);
        Assert.False(frozen.Check(250_000, Wall(250_000)));             // the watching thread itself was 240 s late
        Assert.Equal((null, false), frozen.Beat(250_200, Wall(250_200)));
        // The beat came first after the freeze: the watching thread has not looked for too long, so no hang either.
        var beatFirst = new HangDetector(0);
        Healthy(beatFirst, 0, 10_000);
        Assert.Equal((null, false), beatFirst.Beat(250_000, Wall(250_000)));
        Assert.False(beatFirst.Check(250_100, Wall(250_100)));
        Assert.Equal(new HangFacts(0, 0, null), frozen.Facts());
        Assert.Equal(new HangFacts(0, 0, null), beatFirst.Facts());
    }
}

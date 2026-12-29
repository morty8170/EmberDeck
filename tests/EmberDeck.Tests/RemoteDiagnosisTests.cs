using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The contract of the automatic diagnosis (RemoteDiagnosis.cs): only fixed words reach the interface, the
/// runner turns a broken or slow check into "check-failed", the base checks read the status, refusals and phone reports,
/// and a phone's report frame is read strictly.</summary>
public sealed class RemoteDiagnosisTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 15, 12, 0, 0, TimeSpan.Zero);
    // An artificial address, built from bytes.
    private static readonly string Home = new IPAddress([192, 168, 0, 20]).ToString();

    private static RemoteStatus Status(bool listening = true, string? reason = null, string firewall = "ok", string category = "private",
        string? interfaceId = null, RemoteUsbInfo? usb = null, DateTimeOffset? addressChangedAt = null) => new(
        "devices", true, listening, listening ? Home : null, RemoteConfig.DefaultPort, interfaceId, reason, firewall, category, false, true, null, [],
        [new RemoteInterfaceInfo("{eth}", "Ethernet", Home)], addressChangedAt, usb ?? RemoteUsbInfo.Of(false, false, null, UsbStatus.Unknown));

    private static RemoteCheckContext Context(RemoteStatus status, RemoteRefusalSnapshot? refusals = null, IReadOnlyList<RemotePhoneReport>? phone = null) =>
        new(status, refusals, phone ?? [], new NoNetwork(), new NoFirewall(), "EmberDeck.exe", false, T0);

    private static RemoteRefusalSnapshot Snapshot(RemoteRefusal? last = null, DateTimeOffset? loopback = null, DateTimeOffset? lan = null) =>
        new(RemoteRefusalCodes.All.ToDictionary(c => c, c => last?.Code == c ? 1L : 0L), last, loopback, lan);

    /* ---------------- the contract ---------------- */

    [Fact]
    public void Lists_hold_each_entry_once()
    {
        foreach (var list in new[] { RemoteCheckIds.All, RemoteCheckStates.All, RemoteCheckCodes.All, RemoteCheckParams.All, RemotePhoneStages.All, RemotePhoneCodes.All })
            Assert.Equal(list.Count, list.Distinct(StringComparer.Ordinal).Count());
    }

    [Fact]
    public void A_check_takes_only_fixed_words()
    {
        var ok = RemoteDiagnosticCheck.Of(RemoteCheckIds.NetworkProfile, RemoteCheckStates.Ok, RemoteCheckCodes.Ok, (RemoteCheckParams.Category, "private"));
        Assert.Equal("private", ok.Params![RemoteCheckParams.Category]);
        Assert.Null(RemoteDiagnosticCheck.Of(RemoteCheckIds.PortFree, RemoteCheckStates.Ok, RemoteCheckCodes.Ok).Params);
        Assert.Throws<ArgumentException>(() => RemoteDiagnosticCheck.Of("wifi-name", RemoteCheckStates.Ok, RemoteCheckCodes.Ok));
        Assert.Throws<ArgumentException>(() => RemoteDiagnosticCheck.Of(RemoteCheckIds.PortFree, "good", RemoteCheckCodes.Ok));
        Assert.Throws<ArgumentException>(() => RemoteDiagnosticCheck.Of(RemoteCheckIds.PortFree, RemoteCheckStates.Ok, "port 47823 busy"));
        Assert.Throws<ArgumentException>(() => RemoteDiagnosticCheck.Of(RemoteCheckIds.PortFree, RemoteCheckStates.Ok, RemoteCheckCodes.Ok, ("address", "x")));
        // No address, adapter name or path can pass as a parameter value.
        foreach (var value in new[] { Home, IPAddress.IPv6Loopback.ToString(), "Ethernet 2", "C:\\tmp", "", new string('a', 33) })
            Assert.Throws<ArgumentException>(() => RemoteDiagnosticCheck.Of(RemoteCheckIds.AdapterVirtual, RemoteCheckStates.Fail, RemoteCheckCodes.AdapterVirtual, (RemoteCheckParams.AdapterKind, value)));
    }

    [Fact]
    public void Status_serialises_the_diagnosis_in_camel_case()
    {
        var view = new RemoteDiagnosticsView([RemoteDiagnosticCheck.Of(RemoteCheckIds.FirewallRule, RemoteCheckStates.Fail, RemoteCheckCodes.RuleMissing)], false, T0,
            RemoteRefusalsView.From(Snapshot(new RemoteRefusal(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, true, T0))),
            [new RemotePhoneReport("dev1", "E-INIT-TIMEOUT", RemotePhoneStages.Init, "lan", T0)]);
        var json = JsonSerializer.SerializeToNode(Status() with { Diagnostics = view }, JsonOptions.Default)!["diagnostics"]!;
        Assert.Equal("firewall-rule", json["checks"]![0]!["id"]!.GetValue<string>());
        Assert.Equal("rule-missing", json["checks"]![0]!["code"]!.GetValue<string>());
        Assert.Null(json["checks"]![0]!["params"]);
        Assert.Equal(1, json["refusals"]!["counts"]!["fetch-site"]!.GetValue<long>());
        Assert.Equal(0, json["refusals"]!["counts"]!["busy"]!.GetValue<long>());
        Assert.Equal("loopback", json["refusals"]!["last"]!["listener"]!.GetValue<string>());
        Assert.Equal("doc", json["refusals"]!["last"]!["routeClass"]!.GetValue<string>());
        Assert.Null(json["refusals"]!["documentServed"]!["lan"]);
        Assert.Equal("E-INIT-TIMEOUT", json["phone"]![0]!["code"]!.GetValue<string>());
        Assert.Equal("dev1", json["phone"]![0]!["deviceId"]!.GetValue<string>());
        Assert.False(json["running"]!.GetValue<bool>());
        Assert.NotNull(json["lastRun"]);
    }

    /* ---------------- phone reports ---------------- */

    [Fact]
    public void Phone_report_frame_is_read_strictly()
    {
        RemotePhoneReport? Read(string json) => RemotePhoneReport.TryRead(JsonNode.Parse(json)!.AsObject(), "dev1", false, T0);

        var report = Read("""{"t":"diag","stage":"init","code":"E-INIT-TIMEOUT","ago":30,"extra":"ignored"}""")!;
        Assert.Equal(new RemotePhoneReport("dev1", "E-INIT-TIMEOUT", "init", "lan", T0.AddSeconds(-30)), report);
        Assert.Equal(new RemotePhoneReport("dev1", null, "ready", "loopback", T0),
            RemotePhoneReport.TryRead(JsonNode.Parse("""{"t":"diag","stage":"ready","code":null}""")!.AsObject(), "dev1", true, T0));
        Assert.NotNull(Read("""{"t":"diag","stage":"boot"}"""));
        foreach (var bad in new[]
        {
            """{"t":"vis","stage":"boot"}""", """{"t":"diag"}""", """{"t":"diag","stage":"Boot"}""", """{"t":"diag","stage":"boot","code":"E-SOMETHING"}""",
            """{"t":"diag","stage":"boot","code":42}""", """{"t":"diag","stage":"ready","code":"E-INIT-TIMEOUT"}""", """{"t":"diag","stage":"boot","ago":-1}""",
            """{"t":"diag","stage":"boot","ago":1.5}""", """{"t":"diag","stage":"boot","ago":"5"}""", """{"t":"diag","stage":"boot","ago":604801}""",
        })
            Assert.Null(Read(bad));
    }

    [Fact]
    public void Phone_log_keeps_the_newest_twenty_and_forgets_a_device()
    {
        var log = new RemotePhoneLog();
        for (var i = 0; i < 25; i++) log.Add(new RemotePhoneReport(i % 2 == 0 ? "a" : "b", null, RemotePhoneStages.Ready, "lan", T0.AddSeconds(i)));
        var all = log.Snapshot();
        Assert.Equal(RemotePhoneLog.Capacity, all.Count);
        Assert.Equal(T0.AddSeconds(24), all[0].At);
        log.Forget("a");
        Assert.All(log.Snapshot(), r => Assert.Equal("b", r.DeviceId));
        log.Clear();
        Assert.Empty(log.Snapshot());
    }

    /// <summary>Review N3: newest first by time, not by arrival – a failed start sent later (with its age) goes behind the
    /// newer "ready"; when the log is full the oldest by time goes.</summary>
    [Fact]
    public void Phone_log_orders_by_time_not_by_arrival()
    {
        var log = new RemotePhoneLog();
        log.Add(new RemotePhoneReport("a", null, RemotePhoneStages.Ready, "lan", T0));
        log.Add(new RemotePhoneReport("a", "E-BOOT-ERROR", RemotePhoneStages.Boot, "lan", T0.AddMinutes(-3)));
        log.Add(new RemotePhoneReport("b", null, RemotePhoneStages.Link, "lan", T0.AddSeconds(5)));
        log.Add(new RemotePhoneReport("c", null, RemotePhoneStages.Init, "lan", T0.AddSeconds(5))); // same time: the later arrival first
        Assert.Equal(["c", "b", "a", "a"], log.Snapshot().Select(r => r.DeviceId));
        Assert.Equal("E-BOOT-ERROR", log.Snapshot()[^1].Code);
        for (var i = 0; i < RemotePhoneLog.Capacity; i++) log.Add(new RemotePhoneReport("d", null, RemotePhoneStages.Ready, "lan", T0.AddSeconds(10 + i)));
        Assert.All(log.Snapshot(), r => Assert.Equal("d", r.DeviceId));
        // A report older than all the log holds does not push a newer one out.
        log.Add(new RemotePhoneReport("e", "E-LOAD-FAILED", RemotePhoneStages.Load, "lan", T0.AddDays(-1)));
        Assert.Equal(RemotePhoneLog.Capacity, log.Snapshot().Count);
        Assert.DoesNotContain(log.Snapshot(), r => r.DeviceId == "e");
    }

    /* ---------------- the runner ---------------- */

    /// <summary>Not over <see cref="RemoteDiagnosisRunner.Current"/>: a quick run is over, and that null, before the test asks.</summary>
    internal static Task Finished(RemoteDiagnosisRunner runner) => Hang.Until(() => !runner.Running, "the end of the run");

    [Fact]
    public async Task Runner_orders_the_checks_and_turns_failures_into_check_failed()
    {
        var gate = new TaskCompletionSource<RemoteDiagnosticCheck>(TaskCreationOptions.RunContinuationsAsynchronously);
        var runner = new RemoteDiagnosisRunner(
        [
            new Fixed(RemoteCheckIds.PhoneBoot, _ => throw new InvalidOperationException("boom")),
            new Fixed(RemoteCheckIds.NetworkProfile, _ => gate.Task),
            new Fixed(RemoteCheckIds.PortFree, _ => Task.FromResult(RemoteDiagnosticCheck.Of(RemoteCheckIds.ListenerLan, RemoteCheckStates.Ok, RemoteCheckCodes.Ok))),
        ], () => T0);
        var changes = 0;
        runner.Changed += () => Interlocked.Increment(ref changes);
        Assert.True(runner.TryStart(() => Context(Status())));
        Assert.False(runner.TryStart(() => Context(Status())));
        Assert.True(runner.Running);
        Assert.Equal([RemoteCheckIds.NetworkProfile, RemoteCheckIds.PortFree, RemoteCheckIds.PhoneBoot], runner.Results.Select(r => r.Id));
        Assert.All(runner.Results, r => Assert.Equal(RemoteCheckStates.Running, r.State));
        gate.SetResult(RemoteDiagnosticCheck.Of(RemoteCheckIds.NetworkProfile, RemoteCheckStates.Warn, RemoteCheckCodes.ProfileUnknown));
        await Finished(runner);
        var results = runner.Results;
        Assert.Equal(RemoteCheckCodes.ProfileUnknown, results[0].Code);
        // A result under another id, and a check that throws: "unknown" with "check-failed".
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed), (results[1].State, results[1].Code));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed), (results[2].State, results[2].Code));
        Assert.False(runner.Running);
        Assert.Equal(T0, runner.LastRun);
        Assert.True(changes >= 5);
    }

    /// <summary>Finding M3: a check that blocks synchronously (a COM or WMI call that hangs) is left behind after its time
    /// limit – the run ends instead of staying "running" for good, a new run is possible, and it does not start that
    /// check again (no second thread tied up) until it came back.</summary>
    [Fact]
    public async Task Runner_leaves_a_blocking_check_behind_and_a_new_run_is_possible()
    {
        using var hang = new ManualResetEventSlim(false);
        // Stepped: with a short real limit a busy PC cut off the check beside it as well.
        var time = new SteppedTime();
        var starts = 0;
        var runner = new RemoteDiagnosisRunner(
        [
            new Fixed(RemoteCheckIds.FirewallBlocking, _ =>
            {
                Interlocked.Increment(ref starts);
                hang.Wait(); // synchronous, before any await
                return Task.FromResult(RemoteDiagnosticCheck.Of(RemoteCheckIds.FirewallBlocking, RemoteCheckStates.Ok, RemoteCheckCodes.Ok));
            }),
            new Fixed(RemoteCheckIds.PortFree, _ => Task.FromResult(RemoteDiagnosticCheck.Of(RemoteCheckIds.PortFree, RemoteCheckStates.Ok, RemoteCheckCodes.Ok))),
        ], () => T0, time: time);
        try
        {
            Assert.True(runner.TryStart(() => Context(Status())));
            await Hang.Until(() => Volatile.Read(ref starts) == 1, "the check hangs");
            time.Advance(RemoteDiagnosisRunner.CheckTimeout - TimeSpan.FromMilliseconds(1));
            Assert.True(runner.Running);
            time.Advance(TimeSpan.FromMilliseconds(1));
            await Finished(runner);
            Assert.Equal(T0, runner.LastRun);
            var first = runner.Results.ToDictionary(r => r.Id, r => r);
            Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed), (first[RemoteCheckIds.FirewallBlocking].State, first[RemoteCheckIds.FirewallBlocking].Code));
            Assert.Equal(RemoteCheckStates.Ok, first[RemoteCheckIds.PortFree].State);

            // "Erneut prüfen" while it still hangs: a new run, which says "check-failed" for it at once.
            Assert.True(runner.TryStart(() => Context(Status())));
            await Finished(runner);
            Assert.Equal(RemoteCheckCodes.CheckFailed, runner.Results.Single(r => r.Id == RemoteCheckIds.FirewallBlocking).Code);
            Assert.Equal(1, Volatile.Read(ref starts));

            // It comes back (its late result counts for nothing); the next run starts it again.
            hang.Set();
            await Hang.Until(() =>
            {
                if (runner.Running) return false;
                if (runner.Results.Single(r => r.Id == RemoteCheckIds.FirewallBlocking).State == RemoteCheckStates.Ok) return true;
                Assert.True(runner.TryStart(() => Context(Status())));
                return false;
            }, "the check came back");
            Assert.Equal(2, Volatile.Read(ref starts));
        }
        finally { hang.Set(); runner.Dispose(); }
    }

    [Fact]
    public void Runner_refuses_unknown_and_doubled_ids()
    {
        Assert.Throws<ArgumentException>(() => new RemoteDiagnosisRunner([new Fixed("wlan", _ => throw new NotSupportedException())]));
        Assert.Throws<ArgumentException>(() => new RemoteDiagnosisRunner([new Fixed(RemoteCheckIds.PortFree, _ => throw new NotSupportedException()), new Fixed(RemoteCheckIds.PortFree, _ => throw new NotSupportedException())]));
    }

    [Fact]
    public void Standard_checks_cover_every_id_once()
    {
        Assert.Equal(RemoteCheckIds.All, RemoteChecks.Standard.Select(c => c.Id));
    }

    /* ---------------- the base checks ---------------- */

    private static RemoteDiagnosticCheck Run(string id, RemoteCheckContext context) =>
        FakeProbes.Checks().Single(c => c.Id == id).RunAsync(context, CancellationToken.None).Result;

    [Fact]
    public void Base_checks_read_the_network_side_of_the_status()
    {
        Assert.Equal(RemoteCheckStates.Ok, Run(RemoteCheckIds.NetworkProfile, Context(Status())).State);
        Assert.Equal(RemoteCheckCodes.ProfilePublic, Run(RemoteCheckIds.NetworkProfile, Context(Status(false, RemoteReasons.PublicProfile, category: "public"))).Code);
        Assert.Equal(RemoteCheckCodes.ProfileDomain, Run(RemoteCheckIds.NetworkProfile, Context(Status(category: "domain"))).Code);
        // The firewall rule is read again (here: unreadable); the rest in RemoteNetworkChecksTests.
        Assert.Equal(RemoteCheckCodes.RuleUnreadable, Run(RemoteCheckIds.FirewallRule, Context(Status(firewall: "unknown"))).Code);
        Assert.Equal(RemoteCheckCodes.AdapterMissing, Run(RemoteCheckIds.AdapterChoice, Context(Status(interfaceId: "{gone}"))).Code);
        Assert.Equal(RemoteCheckCodes.NoAddress, Run(RemoteCheckIds.AdapterChoice, Context(Status(false, RemoteReasons.NoAddress))).Code);
        Assert.Equal(RemoteCheckStates.Warn, Run(RemoteCheckIds.AdapterChoice, Context(Status(addressChangedAt: T0))).State);
        Assert.Equal(RemoteCheckCodes.Off, Run(RemoteCheckIds.ListenerLan, Context(Status(false, RemoteReasons.Off))).Code);
        var notListening = Run(RemoteCheckIds.ListenerLan, Context(Status(false, RemoteReasons.PublicProfile)));
        Assert.Equal((RemoteCheckCodes.NotListening, "publicProfile"), (notListening.Code, notListening.Params![RemoteCheckParams.Reason]));
        var port = Run(RemoteCheckIds.PortFree, Context(Status(false, RemoteReasons.PortReserved)));
        Assert.Equal((RemoteCheckCodes.PortReserved, "lan"), (port.Code, port.Params![RemoteCheckParams.Listener]));
    }

    [Fact]
    public void Base_checks_read_the_usb_mode()
    {
        Assert.Equal(RemoteCheckCodes.Off, Run(RemoteCheckIds.UsbAdb, Context(Status())).Code);
        var missing = Status(usb: RemoteUsbInfo.Of(true, true, null, new UsbStatus("missing", null, [], false)));
        Assert.Equal(RemoteCheckCodes.AdbMissing, Run(RemoteCheckIds.UsbAdb, Context(missing)).Code);
        var unauthorized = Status(usb: RemoteUsbInfo.Of(true, true, null, new UsbStatus("ok", "path", [new UsbDevice("ser1", "unauthorized")], false)));
        Assert.Equal(RemoteCheckCodes.DeviceUnauthorized, Run(RemoteCheckIds.UsbDevice, Context(unauthorized)).Code);
        var none = Status(usb: RemoteUsbInfo.Of(true, true, null, new UsbStatus("ok", "path", [], false)));
        Assert.Equal(RemoteCheckCodes.NoDevice, Run(RemoteCheckIds.UsbDevice, Context(none)).Code);
        var noReverse = Status(usb: RemoteUsbInfo.Of(true, true, null, new UsbStatus("ok", "path", [new UsbDevice("ser1", "device")], false)));
        Assert.Equal(RemoteCheckCodes.ReverseMissing, Run(RemoteCheckIds.UsbReverse, Context(noReverse)).Code);
        var reverse = Status(usb: RemoteUsbInfo.Of(true, true, null, new UsbStatus("ok", "path", [new UsbDevice("ser1", "device", null, true)], true)));
        Assert.Equal(RemoteCheckStates.Ok, Run(RemoteCheckIds.UsbReverse, Context(reverse)).State);
        // H-I1: a rule on every address of the phone (its adb could not set the loopback rule) works, but the help says so.
        var wide = Status(usb: RemoteUsbInfo.Of(true, true, null, new UsbStatus("ok", "path", [new UsbDevice("ser1", "device", null, true), new UsbDevice("ser2", "device", null, true, Wide: true)], true)));
        var wideCheck = Run(RemoteCheckIds.UsbReverse, Context(wide));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.ReverseWide), (wideCheck.State, wideCheck.Code));
        var busy = Status(usb: RemoteUsbInfo.Of(true, false, RemoteReasons.PortInUse, UsbStatus.Unknown));
        // Only the cable: a hint, the home network works.
        Assert.Equal(("loopback", RemoteCheckCodes.PortInUse, RemoteCheckStates.Warn), Run(RemoteCheckIds.PortFree, Context(busy)) is var cable ? (cable.Params![RemoteCheckParams.Listener], cable.Code, cable.State) : default);
    }

    [Fact]
    public void Phone_checks_follow_the_newest_signal()
    {
        Assert.Equal(RemoteCheckCodes.NotReached, Run(RemoteCheckIds.PhoneReached, Context(Status())).Code);
        var refused = Snapshot(new RemoteRefusal(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, true, T0.AddSeconds(5)), loopback: T0);
        var check = Run(RemoteCheckIds.PhoneReached, Context(Status(), refused));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.PageRefused, "fetch-site", "loopback"),
            (check.State, check.Code, check.Params![RemoteCheckParams.Refusal], check.Params[RemoteCheckParams.Listener]));
        var servedLater = Snapshot(new RemoteRefusal(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, true, T0), lan: T0.AddSeconds(5));
        var ok = Run(RemoteCheckIds.PhoneReached, Context(Status(), servedLater));
        Assert.Equal((RemoteCheckStates.Ok, "lan"), (ok.State, ok.Params![RemoteCheckParams.Listener]));
        // An asset refusal says nothing about the page.
        Assert.Equal(RemoteCheckCodes.NotReached, Run(RemoteCheckIds.PhoneReached, Context(Status(), Snapshot(new RemoteRefusal(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Asset, false, T0)))).Code);
        var noResponse = Status(usb: RemoteUsbInfo.Of(true, true, null, UsbStatus.Unknown, opened: new RemoteUsbOpened("ser1", true, RemoteUsbOpenStates.NoResponse)));
        Assert.Equal(RemoteCheckCodes.NoRequest, Run(RemoteCheckIds.PhoneReached, Context(noResponse)).Code);

        Assert.Equal(RemoteCheckCodes.NoReport, Run(RemoteCheckIds.PhoneBoot, Context(Status())).Code);
        var failed = Run(RemoteCheckIds.PhoneBoot, Context(Status(), phone: [new RemotePhoneReport("d", null, "ready", "lan", T0), new RemotePhoneReport("d", "E-LOAD-FAILED", "load", "lan", T0.AddSeconds(1))]));
        Assert.Equal((RemoteCheckCodes.PhoneError, "E-LOAD-FAILED", "load"), (failed.Code, failed.Params![RemoteCheckParams.BootCode], failed.Params[RemoteCheckParams.Stage]));
        Assert.Equal(RemoteCheckStates.Ok, Run(RemoteCheckIds.PhoneBoot, Context(Status(), phone: [new RemotePhoneReport("d", null, "ready", "lan", T0)])).State);
    }

    /// <summary>An error a minute ago, then "ready" of the same device (the emulator run): a warning with the code, so the
    /// check and the dialog's step name the same thing; an old error is past; another device's error still fails.</summary>
    [Fact]
    public void Phone_boot_warns_after_a_recent_error_and_fails_while_a_device_still_fails()
    {
        var recovered = Run(RemoteCheckIds.PhoneBoot, Context(Status(), phone: [new RemotePhoneReport("d", null, "ready", "loopback", T0), new RemotePhoneReport("d", "E-BOOT-ERROR", "boot", "loopback", T0.AddMinutes(-1))]));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.PhoneError, "E-BOOT-ERROR"), (recovered.State, recovered.Code, recovered.Params![RemoteCheckParams.BootCode]));
        var past = Run(RemoteCheckIds.PhoneBoot, Context(Status(), phone: [new RemotePhoneReport("d", null, "ready", "lan", T0), new RemotePhoneReport("d", "E-BOOT-ERROR", "boot", "lan", T0.AddHours(-25))]));
        Assert.Equal((RemoteCheckStates.Ok, RemoteCheckCodes.Ok), (past.State, past.Code));
        var other = Run(RemoteCheckIds.PhoneBoot, Context(Status(), phone: [new RemotePhoneReport("a", null, "ready", "lan", T0), new RemotePhoneReport("b", "E-LOAD-TIMEOUT", "load", "lan", T0.AddMinutes(-5))]));
        Assert.Equal((RemoteCheckStates.Fail, "E-LOAD-TIMEOUT"), (other.State, other.Params![RemoteCheckParams.BootCode]));
    }

    /* ---------------- the EmberDeck app (Android app plan, lane L2 task 2.3) ---------------- */

    [Fact]
    public void SignatureCodeOffersRemoveAndReinstall()
    {
        var step = RemoteAppSteps.For(AndroidAppCodes.InstallSignature);
        // „Andere App entfernen und neu installieren“, asked first: the pairing on the phone goes with the other app.
        Assert.Equal([RemoteAppSteps.Remove, RemoteAppSteps.Browser], step.Actions);
        Assert.True(step.AsksFirst);
        Assert.Contains("Kopplung", step.German, StringComparison.Ordinal);
        Assert.Contains("pairing", step.English, StringComparison.Ordinal);
        // No other code removes anything, and none asks.
        Assert.All(AndroidAppCodes.All.Where(c => c != AndroidAppCodes.InstallSignature), code =>
        {
            Assert.DoesNotContain(RemoteAppSteps.Remove, RemoteAppSteps.For(code).Actions);
            Assert.False(RemoteAppSteps.For(code).AsksFirst);
        });
    }

    [Fact]
    public void RestrictedCodeNamesMakerSettings()
    {
        var step = RemoteAppSteps.For(AndroidAppCodes.InstallRestricted);
        Assert.Equal(RemoteAppSteps.Install, step.Actions[0]);
        // The switches by their names on the phone: Xiaomi „Über USB installieren“, Samsung „Automatische Sperre“.
        foreach (var name in new[] { "Xiaomi", "„Über USB installieren“", "Samsung", "„Automatische Sperre“" })
            Assert.Contains(name, step.German, StringComparison.Ordinal);
        foreach (var name in new[] { "Xiaomi", "“Install via USB”", "Samsung", "“Auto Blocker”" })
            Assert.Contains(name, step.English, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_app_code_has_a_step_with_known_buttons()
    {
        Assert.Equal(AndroidAppCodes.All, RemoteAppSteps.All.Select(s => s.Code));
        foreach (var step in RemoteAppSteps.All)
        {
            Assert.NotEmpty(step.Actions);
            Assert.All(step.Actions, action => Assert.Contains(action, RemoteAppSteps.Actions));
            Assert.False(string.IsNullOrWhiteSpace(step.German));
            Assert.False(string.IsNullOrWhiteSpace(step.English));
            Assert.Equal(step.Code, RemoteAppSteps.For(step.Code).Code);
        }
        // Where the app cannot be installed at all, the browser is the way; the installation codes offer to try again.
        Assert.Equal([RemoteAppSteps.Browser], RemoteAppSteps.For(AndroidAppCodes.Missing).Actions);
        Assert.Equal([RemoteAppSteps.Browser], RemoteAppSteps.For(AndroidAppCodes.InstallAndroid).Actions);
        Assert.Equal(RemoteAppSteps.Install, RemoteAppSteps.For(AndroidAppCodes.InstallTimeout).Actions[0]);
        Assert.Equal(RemoteAppSteps.Retry, RemoteAppSteps.For(AndroidAppCodes.Unreachable).Actions[0]);
        // Notifications the PC cannot read: app and EmberDeck do not fit together, and no browser has notifications.
        Assert.Equal([RemoteAppSteps.Install, RemoteAppSteps.Retry], RemoteAppSteps.For(AndroidAppCodes.Notice).Actions);
        Assert.Equal(["app-install", "app-remove", "app-browser", "retry"], RemoteAppSteps.Actions);
        Assert.Throws<ArgumentException>(() => RemoteAppSteps.For("E-BOOT-ERROR"));
    }

    private static RemoteStatus WithApps(params AndroidAppState?[] apps) => Status(usb: RemoteUsbInfo.Of(true, true, null,
        new UsbStatus("ok", "path", [.. apps.Select((app, i) => new UsbDevice("ser" + i, "device", null, true, app)), new UsbDevice("ser9", "unauthorized")], true)));

    private static AndroidAppState App(string state, int? installed, string? code = null) => new(state, installed, 3, code);

    [Fact]
    public void App_checks_read_the_app_of_each_device_on_the_cable()
    {
        // The USB mode off, or nothing on the cable that was looked at: nothing to say.
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.Off), Pair(Run(RemoteCheckIds.AppInstalled, Context(Status()))));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.Off), Pair(Run(RemoteCheckIds.AppInstall, Context(Status()))));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.NotRun), Pair(Run(RemoteCheckIds.AppInstalled, Context(WithApps((AndroidAppState?)null)))));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.NotRun), Pair(Run(RemoteCheckIds.AppInstall, Context(WithApps((AndroidAppState?)null)))));

        // "EmberDeck-App auf dem Handy": missing / outdated / newer warn, current is in order; a failed update counts by
        // the version the phone has.
        Assert.Equal((RemoteCheckStates.Ok, RemoteCheckCodes.Ok), Pair(Run(RemoteCheckIds.AppInstalled, Context(WithApps(App(AndroidAppStates.Current, 3))))));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.AppMissing), Pair(Run(RemoteCheckIds.AppInstalled, Context(WithApps(App(AndroidAppStates.Current, 3), App(AndroidAppStates.Missing, null))))));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.AppOutdated), Pair(Run(RemoteCheckIds.AppInstalled, Context(WithApps(App(AndroidAppStates.Failed, 2, AndroidAppCodes.InstallRestricted))))));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.AppNewer), Pair(Run(RemoteCheckIds.AppInstalled, Context(WithApps(App(AndroidAppStates.Newer, 4))))));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.AppInstalling), Pair(Run(RemoteCheckIds.AppInstalled, Context(WithApps(App(AndroidAppStates.Installing, 2))))));
        var unavailable = Run(RemoteCheckIds.AppInstalled, Context(WithApps(new AndroidAppState(AndroidAppStates.Unavailable, null, 0, AndroidAppCodes.Missing))));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.AppUnavailable, AndroidAppCodes.Missing), (unavailable.State, unavailable.Code, unavailable.Params![RemoteCheckParams.AppCode]));

        // "Letzte App-Installation": the code of a failed one, E-APP-MISSING without an APK, else in order.
        var failed = Run(RemoteCheckIds.AppInstall, Context(WithApps(App(AndroidAppStates.Current, 3), App(AndroidAppStates.Failed, 2, AndroidAppCodes.InstallRestricted))));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.AppInstallFailed, AndroidAppCodes.InstallRestricted), (failed.State, failed.Code, failed.Params![RemoteCheckParams.AppCode]));
        var noApk = Run(RemoteCheckIds.AppInstall, Context(WithApps(new AndroidAppState(AndroidAppStates.Unavailable, null, 0, AndroidAppCodes.Missing))));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.AppInstallFailed, AndroidAppCodes.Missing), (noApk.State, noApk.Code, noApk.Params![RemoteCheckParams.AppCode]));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.AppInstalling), Pair(Run(RemoteCheckIds.AppInstall, Context(WithApps(App(AndroidAppStates.Installing, null))))));
        Assert.Equal((RemoteCheckStates.Ok, RemoteCheckCodes.Ok), Pair(Run(RemoteCheckIds.AppInstall, Context(WithApps(App(AndroidAppStates.Current, 3))))));
        // Never installed and nothing failed: nothing to say about an installation.
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.NotRun), Pair(Run(RemoteCheckIds.AppInstall, Context(WithApps(App(AndroidAppStates.Missing, null))))));
    }

    private static (string, string) Pair(RemoteDiagnosticCheck check) => (check.State, check.Code);

    [Fact]
    public void App_start_reads_the_codes_the_app_reported_and_phone_boot_leaves_them_alone()
    {
        // The app keeps its own codes (E-APP-UNREACHABLE …) and the phone page reports them once it runs.
        Assert.NotNull(RemotePhoneReport.TryRead(new JsonObject { ["t"] = "diag", ["stage"] = "boot", ["code"] = "E-APP-UNREACHABLE", ["ago"] = 30L }, "d", true, T0));
        foreach (var code in AndroidAppCodes.Reported)
            Assert.Equal(code, RemotePhoneReport.TryRead(new JsonObject { ["t"] = "diag", ["stage"] = "boot", ["code"] = code }, "d", true, T0)!.Code);
        // Only the app's own codes: the installation's codes come from the PC, never from a phone.
        Assert.Null(RemotePhoneReport.TryRead(new JsonObject { ["t"] = "diag", ["stage"] = "boot", ["code"] = "E-APP-INSTALL-RESTRICTED" }, "d", true, T0));
        Assert.Null(RemotePhoneReport.TryRead(new JsonObject { ["t"] = "diag", ["stage"] = "boot", ["code"] = "E-APP-OTHER" }, "d", true, T0));

        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.NoReport), Pair(Run(RemoteCheckIds.AppStart, Context(Status()))));
        // The app's newest code: fails, with the code; phone-boot says nothing about it.
        var reports = new[] { new RemotePhoneReport("d", null, "ready", "loopback", T0.AddMinutes(-10)), new RemotePhoneReport("d", AndroidAppCodes.Unreachable, "boot", "lan", T0.AddMinutes(-1)) };
        var failing = Run(RemoteCheckIds.AppStart, Context(Status(), phone: reports));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.AppError, AndroidAppCodes.Unreachable), (failing.State, failing.Code, failing.Params![RemoteCheckParams.AppCode]));
        Assert.Equal((RemoteCheckStates.Ok, RemoteCheckCodes.Ok), Pair(Run(RemoteCheckIds.PhoneBoot, Context(Status(), phone: reports))));
        // Started fine since: a warning while it is recent, then past.
        var recovered = Run(RemoteCheckIds.AppStart, Context(Status(), phone: [.. reports, new RemotePhoneReport("d", null, "ready", "lan", T0)]));
        Assert.Equal((RemoteCheckStates.Warn, AndroidAppCodes.Unreachable), (recovered.State, recovered.Params![RemoteCheckParams.AppCode]));
        var old = Run(RemoteCheckIds.AppStart, Context(Status(), phone: [new RemotePhoneReport("d", AndroidAppCodes.Renderer, "boot", "lan", T0.AddHours(-30)), new RemotePhoneReport("d", null, "ready", "lan", T0)]));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.NoReport), Pair(old));
        // A device that signed in as the app, without app codes: the app starts.
        var device = new RemoteDeviceInfo("d", "Demo-Pixel", "phone", "view", ["system"], false, false, null, null, true, true, T0, T0) { LastClient = "app 1.0.0 · WebView 124" };
        Assert.Equal((RemoteCheckStates.Ok, RemoteCheckCodes.Ok), Pair(Run(RemoteCheckIds.AppStart, Context(Status() with { Devices = [device] }))));
    }

    /* ---------------- fakes ---------------- */

    private sealed class Fixed(string id, Func<RemoteCheckContext, Task<RemoteDiagnosticCheck>> run) : IRemoteCheck
    {
        public string Id { get; } = id;
        public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext context, CancellationToken cancel) => run(context);
    }

    private sealed class NoNetwork : INetworkWatch
    {
        public event Action? Changed { add { } remove { } }
        public NetworkCategory CategoryFor(IPAddress local) => NetworkCategory.Unknown;
        public IReadOnlyList<(string Id, string Name, IPAddress Address)> LanAddresses() => [];
        public void Watch(bool on) { }
    }

    private sealed class NoFirewall : IFirewallRule
    {
        public bool? Check(int port, string exe) => null;
        public Task<bool> AddAsync(int port, string exe, bool testCopy) => Task.FromResult(false);
        public Task<bool> RemoveAsync(int port, string exe, bool testCopy) => Task.FromResult(false);
    }
}

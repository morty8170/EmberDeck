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
        await runner.Current!;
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
        var starts = 0;
        var runner = new RemoteDiagnosisRunner(
        [
            new Fixed(RemoteCheckIds.FirewallBlocking, _ =>
            {
                Interlocked.Increment(ref starts);
                hang.Wait(TimeSpan.FromSeconds(30)); // synchronous, before any await
                return Task.FromResult(RemoteDiagnosticCheck.Of(RemoteCheckIds.FirewallBlocking, RemoteCheckStates.Ok, RemoteCheckCodes.Ok));
            }),
            new Fixed(RemoteCheckIds.PortFree, _ => Task.FromResult(RemoteDiagnosticCheck.Of(RemoteCheckIds.PortFree, RemoteCheckStates.Ok, RemoteCheckCodes.Ok))),
        ], () => T0, TimeSpan.FromMilliseconds(100));
        try
        {
            Assert.True(runner.TryStart(() => Context(Status())));
            await runner.Current!.WaitAsync(TimeSpan.FromSeconds(10));
            Assert.False(runner.Running);
            Assert.Equal(T0, runner.LastRun);
            var first = runner.Results.ToDictionary(r => r.Id, r => r);
            Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed), (first[RemoteCheckIds.FirewallBlocking].State, first[RemoteCheckIds.FirewallBlocking].Code));
            Assert.Equal(RemoteCheckStates.Ok, first[RemoteCheckIds.PortFree].State);

            // "Erneut prüfen" while it still hangs: a new run, which says "check-failed" for it at once.
            Assert.True(runner.TryStart(() => Context(Status())));
            await runner.Current!.WaitAsync(TimeSpan.FromSeconds(10));
            Assert.Equal(RemoteCheckCodes.CheckFailed, runner.Results.Single(r => r.Id == RemoteCheckIds.FirewallBlocking).Code);
            Assert.Equal(1, Volatile.Read(ref starts));

            // It comes back (its late result counts for nothing); the next run starts it again.
            hang.Set();
            var watch = System.Diagnostics.Stopwatch.StartNew();
            while (true)
            {
                Assert.True(runner.TryStart(() => Context(Status())));
                await runner.Current!.WaitAsync(TimeSpan.FromSeconds(10));
                if (runner.Results.Single(r => r.Id == RemoteCheckIds.FirewallBlocking).State == RemoteCheckStates.Ok) break;
                Assert.True(watch.Elapsed < TimeSpan.FromSeconds(10), "the check came back");
                await Task.Delay(20);
            }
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
        var busy = Status(usb: RemoteUsbInfo.Of(true, false, RemoteReasons.PortInUse, UsbStatus.Unknown));
        Assert.Equal(("loopback", RemoteCheckCodes.PortInUse), (Run(RemoteCheckIds.PortFree, Context(busy)).Params![RemoteCheckParams.Listener], Run(RemoteCheckIds.PortFree, Context(busy)).Code));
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

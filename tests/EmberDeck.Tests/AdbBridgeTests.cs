using System.Diagnostics;
using System.Text;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The USB mode's adb side (AdbBridge) with a fake process starter: every new device in state "device" gets
/// "adb reverse" for the server's port, again after it reconnects; unauthorized and offline devices are only reported;
/// the stop removes only EmberDeck's own rule and ends the adb server only when EmberDeck started it; a server version
/// conflict is a state of its own and never restarted in a loop.</summary>
public sealed class AdbBridgeTests
{
    private const int Port = 47823;
    private const string Folder = @"C:\Tools\platform-tools";
    private static readonly DateTimeOffset T0 = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    /// <summary>adb on PATH (not hash-pinned) or in a chosen folder, as AdbLocatorTests builds it.</summary>
    private sealed class FakeEnv : IAdbEnvironment
    {
        public readonly Dictionary<string, string> Vars = new(StringComparer.OrdinalIgnoreCase);
        public readonly Dictionary<string, string> Files = new(StringComparer.OrdinalIgnoreCase);
        public string? GetVariable(string name) => Vars.GetValueOrDefault(name);
        public bool FileExists(string path) => Files.ContainsKey(path);
        public Stream OpenRead(string path) => new MemoryStream(Encoding.UTF8.GetBytes(Files[path]));
        public IEnumerable<KeyValuePair<string, string?>> Variables() => Vars.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value));
        public Process? Start(ProcessStartInfo info) => throw new InvalidOperationException("The tests never start a process.");
    }

    private static FakeEnv OnPath()
    {
        var env = new FakeEnv();
        env.Vars["PATH"] = Folder;
        foreach (var file in AdbLocator.Files) env.Files[Path.Combine(Folder, file)] = "content-" + file;
        return env;
    }

    private const string DaemonStarted = "* daemon not running; starting now at tcp:5037\n* daemon started successfully\n";

    /// <summary>The fake adb: answers "devices -l" with <see cref="Devices"/> (and <see cref="Error"/> on stderr, once),
    /// keeps the reverse rules per serial (<see cref="Rules"/>, the ones on every address also in <see cref="Wide"/>;
    /// "reverse --list" reads them back), answers every other call with exit code 0 unless <see cref="Fail"/> names it,
    /// throws where <see cref="Throw"/> says, reports a freshly started server where <see cref="StartsServer"/> says;
    /// records each call. The loopback rule ("reverse tcp:localhost:P tcp:P", which the real bridge sends through the adb
    /// server's protocol) is refused with the device's message where <see cref="LoopbackRefusal"/> names one; like a newer
    /// adbd every rule is named "tcp:P" (listed and removed so), or, with <see cref="OldNames"/>, the loopback rule keeps
    /// "tcp:localhost:P" as an older adbd does.</summary>
    private sealed class FakeAdb
    {
        public readonly List<string> Calls = [];
        public readonly HashSet<string> Rules = [];
        public readonly HashSet<string> Wide = [];
        public string Devices = "List of devices attached\n";
        public string? Error;
        public Func<string, bool> Fail = _ => false;
        public Func<string, Exception?> Throw = _ => null;
        public Func<string, bool> StartsServer = _ => false;
        /// <summary>What "reverse --list" prints on stdout for a serial instead of the kept rules (the phone's adbd answers).</summary>
        public Func<string, string?> ListOutput = _ => null;
        /// <summary>The device's (or server's) message refusing the loopback rule for a serial, or null.</summary>
        public Func<string, string?> LoopbackRefusal = _ => null;
        public bool OldNames;

        public Task<AdbRun> Run(AdbTool tool, IReadOnlyList<string> args, CancellationToken cancel)
        {
            Assert.Equal(Path.Combine(Folder, "adb.exe"), tool.ExePath);
            var line = string.Join(' ', args);
            lock (Calls) Calls.Add(line);
            if (Throw(line) is { } error) throw error;
            var started = StartsServer(line) ? DaemonStarted : "";
            if (started.Length > 0) { Rules.Clear(); Wide.Clear(); } // a new server knows no rules
            if (line == "devices -l")
            {
                var stderr = started + (Error ?? "");
                Error = null;
                return Task.FromResult(new AdbRun(0, Devices, stderr));
            }
            if (Fail(line)) return Task.FromResult(new AdbRun(1, "", started + "error: failed"));
            var serial = args.Count > 1 && args[0] == "-s" ? args[1] : null;
            var output = "";
            if (serial != null && line.EndsWith($" reverse tcp:localhost:{Port} tcp:{Port}", StringComparison.Ordinal))
            {
                // The device's own refusal is exit code 1; the server's or the connection's ("adb server …") 2.
                if (LoopbackRefusal(serial) is { } refusal)
                    return Task.FromResult(new AdbRun(refusal.StartsWith("adb server", StringComparison.Ordinal) ? 2 : 1, "", started + "error: " + refusal + "\n"));
                Rules.Add(serial);
                Wide.Remove(serial);
            }
            else if (serial != null && line.EndsWith($" reverse tcp:{Port} tcp:{Port}", StringComparison.Ordinal)) { Rules.Add(serial); Wide.Add(serial); }
            else if (serial != null && line.EndsWith($" reverse --remove tcp:{Port}", StringComparison.Ordinal))
            {
                if (!Rules.Contains(serial) || (OldNames && !Wide.Contains(serial)))
                    return Task.FromResult(new AdbRun(1, "", started + $"error: listener 'tcp:{Port}' not found\n"));
                Rules.Remove(serial);
                Wide.Remove(serial);
            }
            else if (serial != null && line.EndsWith($" reverse --remove tcp:localhost:{Port}", StringComparison.Ordinal))
            {
                if (!OldNames || !Rules.Contains(serial) || Wide.Contains(serial))
                    return Task.FromResult(new AdbRun(1, "", started + $"error: listener 'tcp:localhost:{Port}' not found\n"));
                Rules.Remove(serial);
            }
            else if (serial != null && line.EndsWith(" reverse --list", StringComparison.Ordinal))
            {
                var name = OldNames && !Wide.Contains(serial) ? $"tcp:localhost:{Port}" : $"tcp:{Port}";
                output = ListOutput(serial) ?? (Rules.Contains(serial) ? $"UsbFfs tcp:8081 tcp:8081\nUsbFfs {name} tcp:{Port}\n" : "UsbFfs tcp:8081 tcp:8081\n");
            }
            return Task.FromResult(new AdbRun(0, output, started));
        }

        public List<string> Taken() { lock (Calls) return [.. Calls]; }
        public int Count(string line) { lock (Calls) return Calls.Count(c => c == line); }
    }

    private static string List(params (string Serial, string State)[] devices) =>
        "List of devices attached\n" + string.Concat(devices.Select(d => $"{d.Serial,-22} {d.State} usb:1-1 product:x model:Testgeraet device:x transport_id:1\n")) + "\n";

    private DateTimeOffset _now = T0;

    private AdbBridge Bridge(FakeAdb adb, FakeEnv? env = null, AdbChoice? choice = null) =>
        new(new AdbLocator(env ?? OnPath()), choice, Port, adb.Run, () => _now);

    /// <summary>An adb side that looks after the EmberDeck app (this build ships none: only opening it matters here).</summary>
    private AdbBridge WithApp(FakeAdb adb) => new(new AdbLocator(OnPath()), null, Port, adb.Run, () => _now, new AndroidAppSupport(null));
    /// <summary>The state of a device whose EmberDeck ships no app.</summary>
    private static readonly AndroidAppState NoApk = new(AndroidAppStates.Unavailable, null, 0, AndroidAppCodes.Missing);

    /// <summary>EmberDeck's rule: the phone side on the phone's own 127.0.0.1 (H-I1, ruling R44).</summary>
    private static string Reverse(string serial) => $"-s {serial} reverse tcp:localhost:{Port} tcp:{Port}";
    /// <summary>adb's own rule on every address of the phone (the fallback for an adbd that refuses the loopback rule).</summary>
    private static string WideReverse(string serial) => $"-s {serial} reverse tcp:{Port} tcp:{Port}";
    /// <summary>A device as <see cref="List"/> lists it (adb's "model:Testgeraet"), with EmberDeck's rule or without.</summary>
    private static UsbDevice D(string serial, string state, bool reversed = false, bool wide = false) => new(serial, state, "Testgeraet", reversed, Wide: wide);
    private static string Remove(string serial) => $"-s {serial} reverse --remove tcp:{Port}";

    /* ---------------- the brief's cases ---------------- */

    [Fact]
    public async Task New_device_gets_reverse()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(["devices -l", Reverse("TEST0001")], adb.Taken());
        var status = bridge.Status;
        Assert.Equal("ok", status.Adb);
        Assert.Equal("path", status.Source);
        Assert.True(status.Reverse);
        Assert.Equal([D("TEST0001", "device", reversed: true)], status.Devices);

        // Once per connection: the next rounds only look.
        await bridge.PollAsync();
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        Assert.Equal(3, adb.Count("devices -l"));
    }

    [Fact]
    public async Task Reconnected_device_gets_reverse_again()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        // Cable out: the device is gone (adb forgets its rules with it) …
        adb.Devices = List();
        await bridge.PollAsync();
        Assert.False(bridge.Status.Reverse);
        Assert.Empty(bridge.Status.Devices);
        // … and back.
        adb.Devices = List(("TEST0001", "device"));
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
        // Offline in between (the phone restarts) counts the same.
        adb.Devices = List(("TEST0001", "offline"));
        await bridge.PollAsync();
        Assert.Equal("offline", Assert.Single(bridge.Status.Devices).State);
        adb.Devices = List(("TEST0001", "device"));
        await bridge.PollAsync();
        Assert.Equal(3, adb.Count(Reverse("TEST0001")));
    }

    [Fact]
    public async Task Unauthorized_is_reported_not_retried_in_loop()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "unauthorized")) };
        var bridge = Bridge(adb);
        for (var i = 0; i < 5; i++) await bridge.PollAsync();
        // Only the look at the list, nothing that would make the phone ask again and again.
        Assert.All(adb.Taken(), call => Assert.Equal("devices -l", call));
        Assert.Equal(D("TEST0001", "unauthorized"), Assert.Single(bridge.Status.Devices));
        Assert.False(bridge.Status.Reverse);

        // "Immer zulassen" on the phone: from then on it is a device like any other.
        adb.Devices = List(("TEST0001", "device"));
        await bridge.PollAsync();
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        Assert.True(bridge.Status.Reverse);
    }

    [Fact]
    public async Task Stop_removes_only_own_rule()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device"), ("TEST0002", "unauthorized")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        await bridge.StopAsync();
        var calls = adb.Taken();
        // Only the rule for EmberDeck's port, only on the device that got it; other programs' rules stay.
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
        Assert.DoesNotContain(calls, c => c.Contains("TEST0002 reverse", StringComparison.Ordinal));
        Assert.DoesNotContain(calls, c => c.Contains("--remove-all", StringComparison.Ordinal));
        Assert.DoesNotContain("kill-server", calls);
        Assert.False(bridge.Status.Reverse);
        Assert.Empty(bridge.Status.Devices);

        // A second stop has nothing left to remove.
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
    }

    [Fact]
    public async Task Server_not_killed_when_foreign()
    {
        // The adb server ran already (Android Studio, another tool): EmberDeck leaves it running.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        await bridge.StopAsync();
        Assert.DoesNotContain("kill-server", adb.Taken());

        // Started by EmberDeck's first look: ended with the stop.
        var own = new FakeAdb { Devices = List(("TEST0001", "device")), Error = "* daemon not running; starting now at tcp:5037\n* daemon started successfully\n" };
        var mine = Bridge(own);
        await mine.PollAsync();
        await mine.StopAsync();
        var calls = own.Taken();
        Assert.Equal(1, own.Count("kill-server"));
        Assert.True(calls.IndexOf(Remove("TEST0001")) < calls.IndexOf("kill-server"));
    }

    [Fact]
    public async Task Version_mismatch_is_reported()
    {
        var adb = new FakeAdb
        {
            Devices = List(("TEST0001", "device")),
            Error = "adb server version (40) doesn't match this client (41); killing...\n* daemon started successfully\n",
        };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal("versionMismatch", bridge.Status.Adb);
        Assert.False(bridge.Status.Reverse);
        Assert.Empty(bridge.Status.Devices);
        // No rule on a server that the other adb will replace; the server EmberDeck just started goes again at once.
        Assert.Equal(["devices -l", "kill-server"], adb.Taken());

        // Never restarted in a loop: no further adb call until the USB mode starts again.
        for (var i = 0; i < 3; i++) await bridge.PollAsync();
        Assert.Equal(2, adb.Taken().Count);
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count("kill-server"));
        Assert.Equal("versionMismatch", bridge.Status.Adb);
    }

    /* ---------------- more ---------------- */

    [Fact]
    public async Task Missing_or_changed_adb_runs_nothing()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var missing = Bridge(adb, new FakeEnv());
        await missing.PollAsync();
        Assert.Equal("missing", missing.Status.Adb);
        Assert.Null(missing.Status.Source);

        // A chosen folder whose files changed: the person confirms again, nothing falls back to another adb.
        var env = OnPath();
        var choice = new AdbLocator(env).Choose(Folder);
        env.Files[Path.Combine(Folder, "adb.exe")] = "replaced";
        var changed = Bridge(adb, env, choice);
        await changed.PollAsync();
        Assert.Equal("hashChanged", changed.Status.Adb);
        Assert.Empty(adb.Taken());

        // Check looks without starting anything.
        var chosen = new AdbLocator(OnPath()).Choose(Folder);
        var check = Bridge(adb, OnPath(), chosen);
        check.Check();
        Assert.Equal(("ok", "chosen"), (check.Status.Adb, check.Status.Source));
        Assert.Empty(adb.Taken());
    }

    [Fact]
    public async Task Wireless_device_is_listed_but_never_gets_a_rule()
    {
        // Ruling R30: "adb tcpip" is plain text in the network (SR-25), so a device reached through the network never gets
        // the rule that would make its link look secure. A documentation address (TEST-NET-1) with the port Wi-Fi debugging
        // shows and the mDNS name of "Wireless debugging"; the phone on the cable still gets its rule.
        const string Wifi = "192.0.2.20:37000", Mdns = "adb-TEST0002-AbCdEf._adb-tls-connect._tcp";
        var adb = new FakeAdb { Devices = List((Wifi, "device"), (Mdns, "device"), ("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        await bridge.PollAsync();
        Assert.Equal(["devices -l", Reverse("TEST0001"), "devices -l"], adb.Taken());
        Assert.Equal([D(Wifi, "wireless"), D(Mdns, "wireless"), D("TEST0001", "device", reversed: true)], bridge.Status.Devices);
        Assert.True(bridge.Status.Reverse);

        // Only the wireless device: listed, no rule, nothing reaches EmberDeck.
        var wireless = new FakeAdb { Devices = List((Wifi, "device")) };
        var alone = Bridge(wireless);
        await alone.PollAsync();
        Assert.Equal(["devices -l"], wireless.Taken());
        Assert.False(alone.Status.Reverse);
        Assert.Equal("wireless", Assert.Single(alone.Status.Devices).State);
        await alone.StopAsync();
        Assert.Equal(["devices -l"], wireless.Taken());
        Assert.True(AdbBridge.OnCable("R58M12345AB"));
        Assert.False(AdbBridge.OnCable(Wifi));
    }

    [Fact]
    public async Task Emulator_gets_the_rule_like_the_cable()
    {
        // The Android emulator's adb link is TCP on 127.0.0.1 of this PC and never crosses the network: it counts like the
        // cable (and can be used to try the USB mode without a phone). Network transports stay excluded.
        const string Emulator = "emulator-5554", Wifi = "192.0.2.10:5555", Mdns = "adb-TEST0003-XyZ123._adb-tls-connect._tcp";
        var adb = new FakeAdb { Devices = List((Emulator, "device"), (Wifi, "device"), (Mdns, "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(["devices -l", Reverse(Emulator)], adb.Taken());
        Assert.Equal([D(Emulator, "device", reversed: true), D(Wifi, "wireless"), D(Mdns, "wireless")], bridge.Status.Devices);
        Assert.True(bridge.Status.Reverse);
        Assert.Equal([Emulator], adb.Rules);
        Assert.True(AdbBridge.OnCable(Emulator));
        Assert.False(AdbBridge.OnCable(Wifi));
        Assert.False(AdbBridge.OnCable(Mdns));
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count(Remove(Emulator)));
        Assert.Empty(adb.Rules);
    }

    [Fact]
    public async Task Rules_gone_after_a_foreign_restart_are_set_again()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Contains("TEST0001", adb.Rules);
        // Another tool restarted the adb server between two rounds without EmberDeck seeing it: the rule is gone.
        adb.Rules.Clear();
        for (var i = 1; i < AdbBridge.VerifyEvery - 1; i++) await bridge.PollAsync();
        Assert.Equal(0, adb.Count("-s TEST0001 reverse --list"));
        // Every tenth round the rules are read back, and the missing one is set again.
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
        Assert.Contains("TEST0001", adb.Rules);
        Assert.True(bridge.Status.Reverse);

        // After an adb error they are read back in the next round that runs.
        adb.Throw = line => line == "devices -l" ? new TimeoutException() : null;
        await bridge.PollAsync();
        Assert.Equal("failed", bridge.Status.Adb);
        adb.Throw = _ => null;
        adb.Rules.Clear();
        _now += AdbBridge.RetryAfter;
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(3, adb.Count(Reverse("TEST0001")));
        Assert.Equal("ok", bridge.Status.Adb);
    }

    [Fact]
    public async Task Verify_soon_reads_the_rules_back_in_the_next_round_and_sets_a_missing_one()
    {
        // The page opened over the cable never reached EmberDeck (RemoteController: "noResponse"): the rule may be gone.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        adb.Rules.Clear();
        await bridge.PollAsync();
        Assert.Equal(0, adb.Count("-s TEST0001 reverse --list"));
        bridge.VerifySoon();
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
        Assert.Contains("TEST0001", adb.Rules);
        // Once only: the round after it reads nothing back.
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
    }

    [Fact]
    public async Task A_server_started_by_a_reverse_call_counts_as_restarted()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        // The server died after the look at the list; the rule for the new device starts a new one (without TEST0001's rule).
        adb.Devices = List(("TEST0001", "device"), ("TEST0002", "device"));
        adb.StartsServer = line => line == Reverse("TEST0002");
        await bridge.PollAsync();
        adb.StartsServer = _ => false;
        Assert.Equal(["TEST0002"], adb.Rules);
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
        Assert.Equal(["TEST0001", "TEST0002"], adb.Rules.Order());
        // EmberDeck's call started it: the stop ends it.
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count("kill-server"));
        Assert.Empty(adb.Rules);
    }

    [Fact]
    public async Task An_adb_error_keeps_the_rules_for_the_stop()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device"), ("TEST0002", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(2, adb.Rules.Count);
        // adb hangs once: the status says so, but EmberDeck still knows which devices carry its rule.
        adb.Throw = line => line == "devices -l" ? new TimeoutException() : null;
        await bridge.PollAsync();
        Assert.Equal("failed", bridge.Status.Adb);
        Assert.False(bridge.Status.Reverse);
        adb.Throw = _ => null;
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
        Assert.Equal(1, adb.Count(Remove("TEST0002")));
        Assert.Empty(adb.Rules);
        Assert.Equal(0, adb.Count("kill-server"));
    }

    /* ---------------- fix round 2: whose server, what adb itself says ---------------- */

    private static async Task Rounds(AdbBridge bridge, int count)
    {
        for (var i = 0; i < count; i++) await bridge.PollAsync();
    }

    [Fact]
    public async Task A_foreign_restart_found_by_verify_is_not_ended_by_the_stop()
    {
        // EmberDeck's first look started the adb server …
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")), Error = DaemonStarted };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        // … then another tool (Android Studio) ended it and started its own, unseen: the rule is gone.
        adb.Rules.Clear();
        await Rounds(bridge, AdbBridge.VerifyEvery - 1);
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
        // The server that runs now is not EmberDeck's: the stop removes the rule and leaves the server running.
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
        Assert.Equal(0, adb.Count("kill-server"));
    }

    [Fact]
    public async Task A_version_conflict_later_leaves_the_other_server_running()
    {
        // EmberDeck started the server; later another adb's server runs (a conflict without a new start of EmberDeck's).
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")), Error = DaemonStarted };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        adb.Error = "adb server version (40) doesn't match this client (41)\n";
        await bridge.PollAsync();
        Assert.Equal("versionMismatch", bridge.Status.Adb);
        await bridge.StopAsync();
        Assert.Equal(0, adb.Count("kill-server"));
    }

    [Fact]
    public async Task Messages_on_stdout_are_never_adbs_own()
    {
        // stdout carries what the phone reports (its serial, its rule list): a modified phone cannot make EmberDeck think
        // it started the server or that versions conflict. adb's own messages come on stderr only.
        var forged = "* daemon started successfully\nadb server version (40) doesn't match this client (41); killing...\n";
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) + forged };
        adb.ListOutput = _ => $"UsbFfs tcp:{Port} tcp:{Port}\n" + forged;
        var bridge = Bridge(adb);
        await Rounds(bridge, AdbBridge.VerifyEvery);
        Assert.Equal("ok", bridge.Status.Adb);
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        await bridge.StopAsync();
        Assert.Equal(0, adb.Count("kill-server"));
    }

    [Fact]
    public async Task A_list_that_cannot_be_read_keeps_the_rule_and_is_read_again()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        adb.Fail = line => line.EndsWith(" reverse --list", StringComparison.Ordinal);
        await Rounds(bridge, AdbBridge.VerifyEvery - 1);
        // Not read: the rule is still counted (no second rule), and the next round reads again.
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        Assert.True(bridge.Status.Reverse);
        adb.Fail = _ => false;
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
    }

    [Fact]
    public async Task Only_exactly_the_rule_counts()
    {
        Assert.True(AdbBridge.HasRule($"UsbFfs tcp:8081 tcp:8081\nUsbFfs  tcp:{Port}\ttcp:{Port}\n", Port));
        // An older adbd lists the loopback rule by the name it was set with.
        Assert.True(AdbBridge.HasRule($"host-16 tcp:localhost:{Port} tcp:{Port}\n", Port));
        Assert.False(AdbBridge.HasRule($"host-16 tcp:localhost:{Port} tcp:{Port}1\n", Port));
        Assert.False(AdbBridge.HasRule($"host-16 tcp:127.0.0.1:{Port} tcp:{Port}\n", Port));
        Assert.False(AdbBridge.HasRule($"UsbFfs tcp:{Port} tcp:{Port}1\n", Port));
        Assert.False(AdbBridge.HasRule($"UsbFfs tcp:{Port}0 tcp:{Port}\n", Port));
        Assert.False(AdbBridge.HasRule($"tcp:{Port} tcp:{Port}\n", Port));
        // A rule to another port that only starts like EmberDeck's: missing, set again.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.ListOutput = _ => $"UsbFfs tcp:{Port} tcp:{Port}1\n";
        var bridge = Bridge(adb);
        await Rounds(bridge, AdbBridge.VerifyEvery);
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
    }

    [Fact]
    public void A_serial_with_a_dot_or_colon_counts_as_network()
    {
        Assert.True(AdbBridge.OnCable("R58M12345AB"));
        Assert.True(AdbBridge.OnCable("emulator-5554"));
        Assert.False(AdbBridge.OnCable("phone.lan"));
        Assert.False(AdbBridge.OnCable("adb-TEST0004-AbCdEf._adb-tls-connect._tcp"));
        Assert.False(AdbBridge.OnCable("192.0.2.10:5555"));
        Assert.Equal("wireless", Assert.Single(AdbBridge.ParseDevices("List of devices attached\nphone.lan device\n")).State);
    }

    [Fact]
    public async Task Odd_serials_are_ignored()
    {
        // A serial comes from the device; one that could read as an option or carries odd characters is never passed on.
        var adb = new FakeAdb { Devices = "List of devices attached\n-a device\nx;y device\n" + new string('A', 200) + " device\nTEST0001 device\n" };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(["devices -l", Reverse("TEST0001")], adb.Taken());
        Assert.Equal("TEST0001", Assert.Single(bridge.Status.Devices).Serial);
    }

    [Fact]
    public async Task Failed_reverse_waits_before_the_next_try()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")), Fail = line => line.Contains(" reverse ", StringComparison.Ordinal) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        Assert.False(bridge.Status.Reverse);
        _now += AdbBridge.RetryAfter;
        adb.Fail = _ => false;
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
        Assert.True(bridge.Status.Reverse);
    }

    [Fact]
    public async Task A_restarted_adb_server_gets_the_rule_again()
    {
        // Another tool ended the adb server and a new one started with EmberDeck's next look: its rules are gone.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        adb.Error = "* daemon not running; starting now at tcp:5037\n* daemon started successfully\n";
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
    }

    [Fact]
    public void Parses_the_device_list()
    {
        var devices = AdbBridge.ParseDevices("* daemon started successfully\nList of devices attached\nA1\tdevice\nB2  unauthorized usb:1\nC3 offline\nD4 authorizing\nE5 no permissions (user in plugdev)\nA1 device\n" +
            "adb: device unauthorized.\nwarning something happened\nF6 recovery\n192.0.2.5:5555 unauthorized\nemulator-5554 offline\n\n");
        Assert.Equal([new("A1", "device"), new("B2", "unauthorized"), new("C3", "offline"), new("D4", "unauthorized"), new("E5", "offline"), new("F6", "offline"),
            new("192.0.2.5:5555", "wireless"), new("emulator-5554", "offline")], devices);
    }

    [Fact]
    public async Task Start_polls_until_stopped()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        var changes = 0;
        bridge.Changed += () => Interlocked.Increment(ref changes);
        Assert.False(bridge.Running);
        bridge.Start();
        Assert.True(bridge.Running);
        var watch = Stopwatch.StartNew();
        while (adb.Count(Reverse("TEST0001")) == 0)
        {
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5), "first round");
            await Task.Delay(10);
        }
        await bridge.StopAsync();
        Assert.False(bridge.Running);
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
        Assert.True(Volatile.Read(ref changes) > 0);
    }

    /* ---------------- USB assistant (R37) ---------------- */

    [Fact]
    public void The_model_becomes_a_readable_name_and_nothing_else()
    {
        var devices = AdbBridge.ParseDevices("List of devices attached\n" +
            "TEST0001 device usb:1-1 product:x model:Pixel_7_Pro device:x transport_id:1\n" +
            "TEST0002 device usb:1-2 model:<script>alert(1)</script>\n" +
            "TEST0003 unauthorized usb:1-3 transport_id:3\n" +
            "TEST0004 device model:" + new string('A', 60) + "\n");
        Assert.Equal(new string?[] { "Pixel 7 Pro", "scriptalert1script", null, new string('A', 40) }, devices.Select(d => d.Model));
    }

    [Fact]
    public async Task The_app_opens_on_the_phone_with_exactly_the_intent_and_the_own_address()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device"), ("TEST0002", "unauthorized")) };
        var bridge = WithApp(adb);
        Task<bool> Open(string serial, string url) => bridge.App!.OpenAsync(serial, url, null);
        await bridge.PollAsync();
        const string Url = "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv";
        Assert.True(await Open("TEST0001", Url));
        // The explicit component: no other app on the phone and no browser can take it.
        Assert.Equal(string.Join(' ', AndroidApp.OpenArgs("TEST0001", Url, null)), adb.Taken()[^1]);
        Assert.DoesNotContain("android.intent.action.VIEW", adb.Taken()[^1], StringComparison.Ordinal);

        // Never anything else into the device's shell: another address, a shell word, an unready or unlisted device.
        var before = adb.Taken().Count;
        foreach (var (serial, url) in new[]
        {
            ("TEST0001", "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv;reboot"),
            // A line break at the end ("$" would let it through; adb would hand it to the device's shell).
            ("TEST0001", Url + "\n"),
            ("TEST0001\n", Url),
            ("TEST0001", "http://127.0.0.1:47823/#pair=AbCd EfGhIjKlMnOpQrSt"),
            ("TEST0001", "http://192.0.2.20:47823/#pair=AbCdEfGhIjKlMnOpQrStUv"),
            // The name "localhost" never (ruling R44): it may resolve to ::1 first, which the rule does not hold.
            ("TEST0001", "http://localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv"),
            ("TEST0001", "http://[::1]:47823/#pair=AbCdEfGhIjKlMnOpQrStUv"),
            ("TEST0001", "https://example.com/"),
            ("TEST0002", Url),
            ("TEST9999", Url),
            ("-d", Url),
            ("192.0.2.20:5555", Url),
        })
            Assert.False(await Open(serial, url), serial + " " + url);
        Assert.Equal(before, adb.Taken().Count);

        // The phone answers that it could not (no app): not opened.
        adb.Fail = line => line.Contains(" am start ", StringComparison.Ordinal);
        Assert.False(await Open("TEST0001", Url));
    }

    [Fact]
    public void An_adb_found_outside_a_choice_is_pinned_and_a_change_is_refused()
    {
        var env = OnPath();
        var locator = new AdbLocator(env);
        var tool = locator.Find().Tool!;
        Assert.Equal(AdbSource.Path, tool.Source);
        var pin = locator.Choose(tool.Folder);
        env.Files[Path.Combine(Folder, "adb.exe")] = "swapped";
        // AdbLocator.Start checks the pinned hashes from the held files whatever the source: a swap is refused.
        Assert.Throws<InvalidOperationException>(() => locator.Start(tool, ["devices"], pin));
    }

    /* ---------------- final review: the real locator, the pin across failures, the rule per device ---------------- */

    /// <summary>adb on PATH behind the real <see cref="AdbLocator.Start"/> and the bridge's own runner: only the program is
    /// a stand-in – cmd.exe (by its full path) prints what adb would ("devices -l": <see cref="Devices"/>; "am start": a
    /// started intent) and exits with 0. Records each argument list adb was started with.</summary>
    private sealed class CmdEnv : IAdbEnvironment
    {
        public readonly Dictionary<string, string> Vars = new(StringComparer.OrdinalIgnoreCase) { ["PATH"] = Folder };
        public readonly Dictionary<string, string> Files = new(StringComparer.OrdinalIgnoreCase);
        private readonly List<string> _started = [];
        public string Devices = "List of devices attached\n";
        public CmdEnv() { foreach (var file in AdbLocator.Files) Files[Path.Combine(Folder, file)] = "content-" + file; }
        public string? GetVariable(string name) => Vars.GetValueOrDefault(name);
        public bool FileExists(string path) => Files.ContainsKey(path);
        public Stream OpenRead(string path) => new MemoryStream(Encoding.UTF8.GetBytes(Files[path]));
        public IEnumerable<KeyValuePair<string, string?>> Variables() => Vars.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value));
        public List<string> Taken() { lock (_started) return [.. _started]; }
        public Process? Start(ProcessStartInfo info)
        {
            Assert.Equal(Path.Combine(Folder, "adb.exe"), info.FileName);
            var line = string.Join(' ', info.ArgumentList);
            lock (_started) _started.Add(line);
            var output = line == "devices -l" ? Devices : line.Contains(" am start ", StringComparison.Ordinal) ? "Starting: Intent" : "";
            var lines = output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            // Plain letters, digits, spaces, colons and dashes only: nothing cmd would read as its own.
            Assert.All(lines, l => Assert.Matches("^[A-Za-z0-9 :_.-]+$", l));
            var cmd = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"))
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
                Arguments = lines.Length == 0 ? "/d /c exit 0" : "/d /c \"" + string.Join("&", lines.Select(l => "echo " + l)) + "\"",
            };
            return Process.Start(cmd);
        }
    }

    [Fact]
    public async Task The_app_opens_through_the_real_locator_and_its_argument_check()
    {
        // The "-a" of the app's intent belongs to "am start", not to adb. With the real AdbLocator.Start (no
        // fake runner) the call goes through, and nothing counts as a broken adb.
        var env = new CmdEnv { Devices = "List of devices attached\nTEST0001 device usb:1-1 model:Testgeraet\n" };
        // The loopback rule goes through the adb server's protocol, here a stand-in (never the real server on 5037).
        using var server = new FakeAdbServer();
        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY" : "OKAYOKAY000547823";
        var bridge = new AdbBridge(new AdbLocator(env), null, Port, now: () => _now, app: new AndroidAppSupport(null), adbServer: server.Port);
        await bridge.PollAsync();
        Assert.Equal(("ok", true), (bridge.Status.Adb, bridge.Status.Reverse));
        // adb.exe never got the rule (its client would refuse the loopback spec); the server got it for this device.
        Assert.Equal(["devices -l"], env.Taken());
        Assert.Equal(["host:transport:TEST0001", $"reverse:forward:tcp:localhost:{Port};tcp:{Port}"], server.Requests());
        const string Url = "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv";
        Assert.True(await bridge.App!.OpenAsync("TEST0001", Url, null));
        Assert.Equal(string.Join(' ', AndroidApp.OpenArgs("TEST0001", Url, null)), env.Taken()[^1]);
        Assert.Equal("ok", bridge.Status.Adb);
        Assert.Equal(new UsbDevice("TEST0001", "device", "Testgeraet", true, NoApk), Assert.Single(bridge.Status.Devices));
        // The next round runs right away (no "failed", no 30-second pause).
        await bridge.PollAsync();
        Assert.Equal(2, env.Taken().Count(c => c == "devices -l"));
    }

    [Fact]
    public async Task An_argument_adb_must_never_get_is_refused_without_breaking_the_adb()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Throw = line => line.Contains(" am start ", StringComparison.Ordinal) ? new AdbArgumentException("refused") : null;
        var bridge = WithApp(adb);
        await bridge.PollAsync();
        Assert.False(await bridge.App!.OpenAsync("TEST0001", "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv", null));
        // Refused, but adb is not taken for broken: still "ok", the next round asks adb again at once.
        Assert.Equal("ok", bridge.Status.Adb);
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count("devices -l"));
    }

    [Fact]
    public async Task After_an_adb_error_only_the_pinned_adb_runs_again()
    {
        // adb from PATH, pinned in the first round. adb hangs once …
        var env = OnPath();
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb, env);
        await bridge.PollAsync();
        adb.Throw = line => line == "devices -l" ? new TimeoutException() : null;
        await bridge.PollAsync();
        Assert.Equal("failed", bridge.Status.Adb);
        adb.Throw = _ => null;

        // … meanwhile another adb turns up earlier in the search order (the Android SDK): never taken behind the person's
        // back (FakeAdb.Run asserts the pinned path).
        env.Vars["ANDROID_HOME"] = @"D:\Android";
        env.Files[@"D:\Android\platform-tools\adb.exe"] = "other";
        _now += AdbBridge.RetryAfter;
        await bridge.PollAsync();
        Assert.Equal("ok", bridge.Status.Adb);
        Assert.Equal(3, adb.Count("devices -l"));

        // The pinned adb's files change after the next error: "hashChanged", and nothing runs again – also not once the
        // files are back – until the USB mode starts again.
        adb.Throw = line => line == "devices -l" ? new TimeoutException() : null;
        await bridge.PollAsync();
        adb.Throw = _ => null;
        env.Files[Path.Combine(Folder, "adb.exe")] = "swapped";
        _now += AdbBridge.RetryAfter;
        await bridge.PollAsync();
        Assert.Equal("hashChanged", bridge.Status.Adb);
        var calls = adb.Taken().Count;
        env.Files[Path.Combine(Folder, "adb.exe")] = "content-adb.exe";
        _now += AdbBridge.RetryAfter;
        await bridge.PollAsync();
        Assert.Equal("hashChanged", bridge.Status.Adb);
        // The stop does not run the changed adb either.
        await bridge.StopAsync();
        Assert.Equal(calls, adb.Taken().Count);

        // The USB mode starts again: adb is looked for and pinned afresh.
        env.Vars.Remove("ANDROID_HOME");
        bridge.Start();
        var watch = Stopwatch.StartNew();
        while (bridge.Status.Adb != "ok")
        {
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5), "restart");
            await Task.Delay(10);
        }
        await bridge.StopAsync();
    }

    [Fact]
    public async Task The_app_opens_only_on_a_device_with_its_own_rule()
    {
        // Ready ("device") is not enough – without EmberDeck's rule the phone's 127.0.0.1 may be another app's.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")), Fail = line => line.EndsWith($" tcp:{Port} tcp:{Port}", StringComparison.Ordinal) || line.EndsWith($" tcp:localhost:{Port} tcp:{Port}", StringComparison.Ordinal) };
        var bridge = WithApp(adb);
        await bridge.PollAsync();
        Assert.Equal(D("TEST0001", "device") with { App = NoApk }, Assert.Single(bridge.Status.Devices));
        var before = adb.Taken().Count;
        Assert.False(await bridge.App!.OpenAsync("TEST0001", "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv", null));
        Assert.Equal(before, adb.Taken().Count);
        adb.Fail = _ => false;
        _now += AdbBridge.RetryAfter;
        await bridge.PollAsync();
        Assert.Equal(D("TEST0001", "device", reversed: true) with { App = NoApk }, Assert.Single(bridge.Status.Devices));
        Assert.True(await bridge.App!.OpenAsync("TEST0001", "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv", null));
    }

    /* ---------------- H-I1 (ruling R44): the rule on the phone's own loopback ---------------- */

    [Fact]
    public async Task The_rule_listens_on_the_phones_loopback_and_never_on_every_address()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb);
        await Rounds(bridge, AdbBridge.VerifyEvery);
        // Only the loopback rule; adb's own rule on every address ("tcp:P", [::] on the phone) never.
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        Assert.Equal(0, adb.Count(WideReverse("TEST0001")));
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(D("TEST0001", "device", reversed: true), Assert.Single(bridge.Status.Devices));
        Assert.Empty(adb.Wide);
        // A newer adbd names it "tcp:P": the stop removes it so.
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
        Assert.Empty(adb.Rules);
    }

    [Fact]
    public async Task An_adbd_that_cannot_listen_on_its_loopback_alone_gets_adbs_own_rule_and_it_is_said()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.LoopbackRefusal = _ => "cannot bind listener: listening on specified hostname currently unsupported";
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(["devices -l", Reverse("TEST0001"), WideReverse("TEST0001")], adb.Taken());
        // The phone reaches the PC, and the status says the rule listens on every address (the troubleshooter's warning).
        Assert.True(bridge.Status.Reverse);
        Assert.Equal(D("TEST0001", "device", reversed: true, wide: true), Assert.Single(bridge.Status.Devices));
        await Rounds(bridge, 3);
        Assert.Equal(1, adb.Count(WideReverse("TEST0001")));
        // Cable out and back with an adbd that can: the loopback rule, no longer marked.
        adb.Devices = List();
        await bridge.PollAsync();
        adb.LoopbackRefusal = _ => null;
        adb.Rules.Clear();
        adb.Wide.Clear();
        adb.Devices = List(("TEST0001", "device"));
        await bridge.PollAsync();
        Assert.Equal(D("TEST0001", "device", reversed: true), Assert.Single(bridge.Status.Devices));
        Assert.Equal(1, adb.Count(WideReverse("TEST0001")));

        // Review FX3 I-2: the stop removes adb's own rule by its name only.
        var other = new FakeAdb { Devices = List(("TEST0002", "device")), LoopbackRefusal = _ => "cannot bind listener: listening on specified hostname currently unsupported" };
        var second = Bridge(other);
        await second.PollAsync();
        Assert.Equal(D("TEST0002", "device", reversed: true, wide: true), Assert.Single(second.Status.Devices));
        await second.StopAsync();
        Assert.Equal(1, other.Count(Remove("TEST0002")));
        Assert.Equal(0, other.Count($"-s TEST0002 reverse --remove tcp:localhost:{Port}"));
    }

    [Fact]
    public async Task A_failure_of_the_adb_server_or_the_connection_is_never_a_reason_for_every_address()
    {
        // Review FX3 I-2: another tool restarted the adb server, adbd restarts ("FAIL closed"), or the answer broke off -
        // nothing about the phone. The rule failed and is tried again; adb's own rule on every address is never set.
        foreach (var failure in new[] { "adb server not reachable (SocketException)", "adb server: closed", "adb server: device 'TEST0001' not found" })
        {
            var adb = new FakeAdb { Devices = List(("TEST0001", "device")), LoopbackRefusal = _ => failure };
            var bridge = Bridge(adb);
            await bridge.PollAsync();
            Assert.Equal(["devices -l", Reverse("TEST0001")], adb.Taken());
            Assert.False(bridge.Status.Reverse, failure);
            Assert.Equal(D("TEST0001", "device"), Assert.Single(bridge.Status.Devices));
            await bridge.PollAsync();
            Assert.Equal(1, adb.Count(Reverse("TEST0001")));
            adb.LoopbackRefusal = _ => null;
            _now += AdbBridge.RetryAfter;
            await bridge.PollAsync();
            Assert.Equal(D("TEST0001", "device", reversed: true), Assert.Single(bridge.Status.Devices));
            Assert.Equal(0, adb.Count(WideReverse("TEST0001")));
        }
    }

    [Fact]
    public async Task A_failed_retry_of_a_wide_device_never_forgets_a_rule_that_is_still_there()
    {
        // Follow-up of review FX3: the retry fails before adb's own rule was removed (the adb server errs) - the device
        // stays known as wide, the rules are read back, and the stop removes the rule.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.LoopbackRefusal = _ => "cannot bind listener: listening on specified hostname currently unsupported";
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(D("TEST0001", "device", reversed: true, wide: true), Assert.Single(bridge.Status.Devices));
        adb.LoopbackRefusal = _ => "adb server not reachable (SocketException)";
        _now += AdbBridge.RetryAfter;
        await bridge.PollAsync();
        Assert.Equal(0, adb.Count(Remove("TEST0001")));
        Assert.Equal(D("TEST0001", "device", reversed: true, wide: true), Assert.Single(bridge.Status.Devices));
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(D("TEST0001", "device", reversed: true, wide: true), Assert.Single(bridge.Status.Devices));
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
        Assert.Empty(adb.Rules);

        // The retry fails after adb's own rule was removed (the server errs on the second try): read back, the rule is
        // missing, and the loopback rule is set again.
        var other = new FakeAdb { Devices = List(("TEST0002", "device")) };
        var serverDown = false;
        other.LoopbackRefusal = serial => other.Rules.Contains(serial) ? "cannot bind listener: Address already in use"
            : serverDown ? "adb server: closed" : "cannot bind listener: listening on specified hostname currently unsupported";
        var second = Bridge(other);
        await second.PollAsync();
        Assert.True(Assert.Single(second.Status.Devices).Wide);
        serverDown = true;
        _now += AdbBridge.RetryAfter;
        await second.PollAsync();
        Assert.Equal(1, other.Count(Remove("TEST0002")));
        Assert.Empty(other.Rules);
        other.LoopbackRefusal = _ => null;
        await second.PollAsync();
        Assert.Equal(1, other.Count("-s TEST0002 reverse --list"));
        await second.PollAsync();
        Assert.Equal(D("TEST0002", "device", reversed: true), Assert.Single(second.Status.Devices));
        Assert.Contains("TEST0002", other.Rules);
        Assert.Empty(other.Wide);
    }

    [Fact]
    public async Task A_device_on_every_address_is_tried_with_the_loopback_rule_again_a_few_times()
    {
        // Review FX3 I-2: wide is not for the whole cable session. Every RetryAfter (WideTries times while it stays
        // connected) adb's own rule is removed and the loopback rule tried again; still refused, adb's own rule again.
        var refuse = true;
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.LoopbackRefusal = serial => adb.Rules.Contains(serial) ? "cannot bind listener: Address already in use"
            : refuse ? "cannot bind listener: listening on specified hostname currently unsupported" : null;
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.True(Assert.Single(bridge.Status.Devices).Wide);
        await Rounds(bridge, 3);
        Assert.Equal(1, adb.Count(WideReverse("TEST0001")));
        for (var i = 1; i <= AdbBridge.WideTries; i++)
        {
            _now += AdbBridge.RetryAfter;
            await bridge.PollAsync();
            Assert.Equal(i, adb.Count(Remove("TEST0001")));
            Assert.Equal(i + 1, adb.Count(WideReverse("TEST0001")));
            Assert.Equal(D("TEST0001", "device", reversed: true, wide: true), Assert.Single(bridge.Status.Devices));
        }
        // Then it stays until the cable is plugged in again.
        _now += AdbBridge.RetryAfter;
        await Rounds(bridge, 2);
        Assert.Equal(AdbBridge.WideTries, adb.Count(Remove("TEST0001")));

        // A device whose adbd refused only for a moment: the next try is the loopback rule, no longer marked.
        var other = new FakeAdb { Devices = List(("TEST0002", "device")) };
        other.LoopbackRefusal = serial => other.Rules.Contains(serial) ? "cannot bind listener: Address already in use"
            : refuse ? "cannot bind listener: listening on specified hostname currently unsupported" : null;
        var second = Bridge(other);
        await second.PollAsync();
        Assert.True(Assert.Single(second.Status.Devices).Wide);
        refuse = false;
        _now += AdbBridge.RetryAfter;
        await second.PollAsync();
        Assert.Equal(D("TEST0002", "device", reversed: true), Assert.Single(second.Status.Devices));
        Assert.Empty(other.Wide);
    }

    [Fact]
    public async Task An_older_rule_on_the_port_is_removed_and_the_loopback_rule_set_again()
    {
        // EmberDeck's own rule from an earlier version (every address) or from a crash holds the port on the phone: newer
        // adbd name every rule "tcp:P", so the loopback rule ("tcp:localhost:P") finds it busy.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Rules.Add("TEST0001");
        adb.Wide.Add("TEST0001");
        adb.LoopbackRefusal = serial => adb.Rules.Contains(serial) ? "cannot bind listener: Address already in use" : null;
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(["devices -l", Reverse("TEST0001"), Remove("TEST0001"), Reverse("TEST0001")], adb.Taken());
        Assert.Equal(D("TEST0001", "device", reversed: true), Assert.Single(bridge.Status.Devices));
        Assert.Contains("TEST0001", adb.Rules);
        Assert.Empty(adb.Wide);
    }

    [Fact]
    public async Task A_port_held_by_an_app_on_the_phone_or_a_device_not_ready_is_no_reason_for_every_address()
    {
        // Busy, and no rule of adb's to remove: an app on the phone holds the port. adb's own rule would fail the same way.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")), LoopbackRefusal = _ => "cannot bind listener: Address already in use" };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(["devices -l", Reverse("TEST0001"), Remove("TEST0001")], adb.Taken());
        Assert.False(bridge.Status.Reverse);
        Assert.Equal(D("TEST0001", "device"), Assert.Single(bridge.Status.Devices));
        // It waits like any failed rule, then tries the loopback rule again.
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        adb.LoopbackRefusal = _ => null;
        _now += AdbBridge.RetryAfter;
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count(Reverse("TEST0001")));
        Assert.Equal(D("TEST0001", "device", reversed: true), Assert.Single(bridge.Status.Devices));
        Assert.Equal(0, adb.Count(WideReverse("TEST0001")));

        // The device left between the list and the rule.
        var gone = new FakeAdb { Devices = List(("TEST0002", "device")), LoopbackRefusal = _ => "adb server: device 'TEST0002' not found" };
        var other = Bridge(gone);
        await other.PollAsync();
        Assert.Equal(["devices -l", Reverse("TEST0002")], gone.Taken());
        Assert.False(other.Status.Reverse);
    }

    [Fact]
    public async Task An_older_adbd_lists_and_removes_the_loopback_rule_by_its_own_name()
    {
        // An older adbd keeps the name "tcp:localhost:P": read back, it still counts; the stop removes it by that name.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")), OldNames = true };
        var bridge = Bridge(adb);
        await Rounds(bridge, AdbBridge.VerifyEvery);
        Assert.Equal(1, adb.Count("-s TEST0001 reverse --list"));
        Assert.Equal(1, adb.Count(Reverse("TEST0001")));
        Assert.True(bridge.Status.Reverse);
        await bridge.StopAsync();
        Assert.Equal(1, adb.Count(Remove("TEST0001")));
        Assert.Equal(1, adb.Count($"-s TEST0001 reverse --remove tcp:localhost:{Port}"));
        Assert.Empty(adb.Rules);
    }
}

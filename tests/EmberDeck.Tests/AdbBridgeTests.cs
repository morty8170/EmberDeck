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
    /// keeps the reverse rules per serial (<see cref="Rules"/>; "reverse --list" reads them back), answers every other
    /// call with exit code 0 unless <see cref="Fail"/> names it, throws where <see cref="Throw"/> says, reports a freshly
    /// started server where <see cref="StartsServer"/> says; records each call.</summary>
    private sealed class FakeAdb
    {
        public readonly List<string> Calls = [];
        public readonly HashSet<string> Rules = [];
        public string Devices = "List of devices attached\n";
        public string? Error;
        public Func<string, bool> Fail = _ => false;
        public Func<string, Exception?> Throw = _ => null;
        public Func<string, bool> StartsServer = _ => false;
        /// <summary>What "reverse --list" prints on stdout for a serial instead of the kept rules (the phone's adbd answers).</summary>
        public Func<string, string?> ListOutput = _ => null;

        public Task<AdbRun> Run(AdbTool tool, IReadOnlyList<string> args, CancellationToken cancel)
        {
            Assert.Equal(Path.Combine(Folder, "adb.exe"), tool.ExePath);
            var line = string.Join(' ', args);
            lock (Calls) Calls.Add(line);
            if (Throw(line) is { } error) throw error;
            var started = StartsServer(line) ? DaemonStarted : "";
            if (started.Length > 0) Rules.Clear(); // a new server knows no rules
            if (line == "devices -l")
            {
                var stderr = started + (Error ?? "");
                Error = null;
                return Task.FromResult(new AdbRun(0, Devices, stderr));
            }
            if (Fail(line)) return Task.FromResult(new AdbRun(1, "", started + "error: failed"));
            var serial = args.Count > 1 && args[0] == "-s" ? args[1] : null;
            var output = "";
            if (serial != null && line.EndsWith($" reverse tcp:{Port} tcp:{Port}", StringComparison.Ordinal)) Rules.Add(serial);
            else if (serial != null && line.EndsWith($" reverse --remove tcp:{Port}", StringComparison.Ordinal)) Rules.Remove(serial);
            else if (serial != null && line.EndsWith(" reverse --list", StringComparison.Ordinal))
                output = ListOutput(serial) ?? (Rules.Contains(serial) ? $"UsbFfs tcp:8081 tcp:8081\nUsbFfs tcp:{Port} tcp:{Port}\n" : "UsbFfs tcp:8081 tcp:8081\n");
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

    private static string Reverse(string serial) => $"-s {serial} reverse tcp:{Port} tcp:{Port}";
    /// <summary>A device as <see cref="List"/> lists it (adb's "model:Testgeraet").</summary>
    private static UsbDevice D(string serial, string state) => new(serial, state, "Testgeraet");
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
        Assert.Equal([D("TEST0001", "device")], status.Devices);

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
        Assert.Equal([D(Wifi, "wireless"), D(Mdns, "wireless"), D("TEST0001", "device")], bridge.Status.Devices);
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
        Assert.Equal([D(Emulator, "device"), D(Wifi, "wireless"), D(Mdns, "wireless")], bridge.Status.Devices);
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
    public async Task The_page_opens_on_the_phone_with_exactly_the_intent_and_the_own_address()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device"), ("TEST0002", "unauthorized")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        const string Url = "http://localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv";
        Assert.True(await bridge.OpenAsync("TEST0001", Url));
        // As a link tapped in a browser (category BROWSABLE): only apps that take web links may answer.
        Assert.Equal($"-s TEST0001 shell am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d {Url}", adb.Taken()[^1]);

        // Never anything else into the device's shell: another address, a shell word, an unready or unlisted device.
        var before = adb.Taken().Count;
        foreach (var (serial, url) in new[]
        {
            ("TEST0001", "http://localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv;reboot"),
            // A line break at the end ("$" would let it through; adb would hand it to the device's shell).
            ("TEST0001", Url + "\n"),
            ("TEST0001\n", Url),
            ("TEST0001", "http://localhost:47823/#pair=AbCd EfGhIjKlMnOpQrSt"),
            ("TEST0001", "http://192.0.2.20:47823/#pair=AbCdEfGhIjKlMnOpQrStUv"),
            ("TEST0001", "https://example.com/"),
            ("TEST0002", Url),
            ("TEST9999", Url),
            ("-d", Url),
            ("192.0.2.20:5555", Url),
        })
            Assert.False(await bridge.OpenAsync(serial, url), serial + " " + url);
        Assert.Equal(before, adb.Taken().Count);

        // The phone answers that it could not (no browser): not opened.
        adb.Fail = line => line.Contains(" am start ", StringComparison.Ordinal);
        Assert.False(await bridge.OpenAsync("TEST0001", Url));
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
}

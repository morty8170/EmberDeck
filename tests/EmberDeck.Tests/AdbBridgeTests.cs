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

    /// <summary>The fake adb: answers "devices -l" with <see cref="Devices"/> (and <see cref="Error"/> on stderr, once),
    /// every other call with exit code 0 unless <see cref="Fail"/> names it; records each call.</summary>
    private sealed class FakeAdb
    {
        public readonly List<string> Calls = [];
        public string Devices = "List of devices attached\n";
        public string? Error;
        public Func<string, bool> Fail = _ => false;

        public Task<AdbRun> Run(AdbTool tool, IReadOnlyList<string> args, CancellationToken cancel)
        {
            Assert.Equal(Path.Combine(Folder, "adb.exe"), tool.ExePath);
            var line = string.Join(' ', args);
            lock (Calls) Calls.Add(line);
            if (line == "devices -l")
            {
                var error = Error ?? "";
                Error = null;
                return Task.FromResult(new AdbRun(0, Devices, error));
            }
            return Task.FromResult(Fail(line) ? new AdbRun(1, "", "error: failed") : new AdbRun(0, "", ""));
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
        Assert.Equal([new UsbDevice("TEST0001", "device")], status.Devices);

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
        Assert.Equal(new UsbDevice("TEST0001", "unauthorized"), Assert.Single(bridge.Status.Devices));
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
    public async Task Wireless_device_is_treated_the_same()
    {
        // A documentation address (TEST-NET-1) with the port "Wireless debugging" shows.
        var adb = new FakeAdb { Devices = List(("192.0.2.20:37000", "device")) };
        var bridge = Bridge(adb);
        await bridge.PollAsync();
        Assert.Equal(1, adb.Count(Reverse("192.0.2.20:37000")));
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
            "adb: device unauthorized.\nwarning something happened\nF6 recovery\n\n");
        Assert.Equal([new("A1", "device"), new("B2", "unauthorized"), new("C3", "offline"), new("D4", "unauthorized"), new("E5", "offline"), new("F6", "offline")], devices);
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
}

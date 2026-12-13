using System.Diagnostics;
using System.Net;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The phone and tablet display on the PC (RemoteController): the server runs only by usage, switch, a private
/// network and the firewall rule; it stops with the reason when the network becomes public or the address changes
/// (Review Focus 2); device changes never leave a live session with old rights.</summary>
public sealed class RemoteControllerTests : IDisposable
{
    private const string Exe = @"C:\Program Files\EmberDeck\EmberDeck.exe";
    private static readonly DateTimeOffset T0 = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
    private static readonly TimeSpan StopWithin = TimeSpan.FromSeconds(5);

    // Artificial addresses, built from bytes.
    private static readonly IPAddress Home = new([192, 168, 0, 20]);
    private static readonly IPAddress HomeNew = new([192, 168, 0, 21]);
    private static readonly IPAddress Wlan = new([10, 0, 0, 7]);

    private readonly string _folder = Path.Combine(Path.GetTempPath(), "emberdeck-remote-controller-" + Guid.NewGuid().ToString("N"));
    private readonly FakeNetwork _network = new();
    private readonly FakeServer _server = new();
    private readonly FakeFirewall _firewall = new();
    private readonly DemandService _demand = new();
    private readonly AudioSpectrum _spectrum = new();
    private readonly NetworkService _ping = new();
    private readonly HaInterest _ha = new();
    private readonly RemoteDeviceStore _devices;
    private readonly RemoteHub _hub;
    private JsonNode? _profile;
    private RemoteController? _controller;

    public RemoteControllerTests()
    {
        Directory.CreateDirectory(_folder);
        _devices = new RemoteDeviceStore(Path.Combine(_folder, RemoteDeviceStore.FileName));
        _hub = new RemoteHub(_demand, _spectrum, _ping, _ha, () => _profile);
        _network.Add("{eth}", "Ethernet", Home, NetworkCategory.Private);
    }

    public void Dispose()
    {
        _controller?.Dispose();
        _spectrum.Dispose();
        try { Directory.Delete(_folder, true); } catch (IOException) { /* a scanner may hold a file for a moment */ }
    }

    private string ConfigPath => Path.Combine(_folder, RemoteConfig.FileName);

    private RemoteController Controller(RemoteUsage usage = RemoteUsage.Devices, bool enabled = true, bool isolated = false, IRemoteServer? server = null, bool noServer = false)
    {
        new RemoteConfig(usage, enabled, RemoteConfig.DefaultPort, null, true, false).Save(ConfigPath);
        _controller = new RemoteController(noServer ? null : server ?? _server, _hub, _devices, _network, _firewall, Exe, isolated, ConfigPath, () => T0);
        return _controller;
    }

    private static async Task Eventually(Func<bool> condition, string what, TimeSpan? within = null)
    {
        var watch = Stopwatch.StartNew();
        while (!condition())
        {
            if (watch.Elapsed > (within ?? StopWithin)) Assert.Fail("Timed out waiting for: " + what);
            await Task.Delay(10);
        }
    }

    private RemoteDevice Pair(string id, RemoteTier tier = RemoteTier.View, string? layout = null)
    {
        _devices.Add(new RemoteDevice(id, "Testgerät", "phone", tier, RemoteScopes.Default, false, layout, null, Enumerable.Repeat((byte)0x42, 32).ToArray(), T0, T0));
        return _devices.Find(id)!;
    }

    private RemoteSession Connect(RemoteDevice device, Link link)
    {
        var session = new RemoteSession("s" + Guid.NewGuid().ToString("N")[..8], device, link.Send, link.Close);
        _hub.Add(session);
        return session;
    }

    /* ---------------- network (Review Focus 2) ---------------- */

    [Fact]
    public async Task Public_profile_stops_server()
    {
        var controller = Controller();
        await controller.Start();
        Assert.True(_server.Listening);
        Assert.Equal(new RemoteBinding(Home, RemoteConfig.DefaultPort, false), _server.Starts.Single());
        Assert.True(_network.Watching);
        var running = controller.Status();
        Assert.True(running.Listening);
        Assert.Null(running.Reason);
        Assert.Equal(Home.ToString(), running.Address);
        Assert.Equal("private", running.Category);
        Assert.Equal("ok", running.Firewall);

        // Windows switches the network to "Öffentlich": stopped with the reason, within the five seconds.
        _network.SetCategory(Home, NetworkCategory.Public);
        var watch = Stopwatch.StartNew();
        _network.Raise();
        await Eventually(() => !_server.Listening && controller.Status().Reason == RemoteReasons.PublicProfile, "stop on a public network");
        Assert.True(watch.Elapsed < StopWithin);
        Assert.Equal(["stopped"], _server.Stops);
        var stopped = controller.Status();
        Assert.False(stopped.Listening);
        Assert.Null(stopped.Address);
        Assert.Equal("public", stopped.Category);

        // No start again while it stays public …
        _network.Raise();
        await Task.Delay(200);
        Assert.Single(_server.Starts);
        Assert.False(_server.Listening);

        // … and by itself once it is private again.
        _network.SetCategory(Home, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => _server.Listening, "start when private again");
        Assert.Equal(2, _server.Starts.Count);
        Assert.Null(controller.Status().Reason);
    }

    [Fact]
    public async Task Address_change_stops_server_with_reason()
    {
        var controller = Controller();
        await controller.Start();
        Assert.True(_server.Listening);

        // The address goes away (cable out, standby): stopped, reason "addressChanged" while there is none.
        _network.Clear();
        _network.Raise();
        await Eventually(() => !_server.Listening && controller.Status().Reason == RemoteReasons.AddressChanged, "stop when the address goes");
        Assert.Equal(["stopped"], _server.Stops);
        Assert.Single(_server.Starts);

        // It comes back (after standby): the server starts again on its own.
        _network.Add("{eth}", "Ethernet", Home, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => _server.Listening, "start when the address is back");

        // The adapter gets another address (DHCP): stopped at once, then listening on the new address.
        _network.Clear();
        _network.Add("{eth}", "Ethernet", HomeNew, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => _server.Stops.Count == 2 && _server.Listening, "move to the new address");
        Assert.Equal(HomeNew, _server.Binding!.Address);
        Assert.Equal(HomeNew.ToString(), controller.Status().Address);

        // The new address is on a public network: stopped and not started on it.
        _network.Clear();
        _network.Add("{wifi}", "WLAN", Wlan, NetworkCategory.Public);
        _network.Raise();
        await Eventually(() => !_server.Listening && controller.Status().Reason == RemoteReasons.PublicProfile, "no start on a public network");
        Assert.Equal(3, _server.Starts.Count);
    }

    [Fact]
    public async Task Missing_firewall_rule_does_not_bind()
    {
        _firewall.Rule = false;
        var controller = Controller();
        await controller.Start();
        Assert.Empty(_server.Starts);
        var status = controller.Status();
        Assert.Equal(RemoteReasons.NoFirewallRule, status.Reason);
        Assert.Equal("missing", status.Firewall);

        // A firewall that cannot be read counts as missing too (never bind on a guess).
        _firewall.Rule = null;
        await controller.Restart();
        Assert.Empty(_server.Starts);
        Assert.Equal("unknown", controller.Status().Firewall);
        Assert.Equal(RemoteReasons.NoFirewallRule, controller.Status().Reason);

        // "Freigeben": the rule for this program and port (Windows asks), then the server starts.
        await controller.AddFirewallRule();
        Assert.Equal([(RemoteConfig.DefaultPort, Exe, false)], _firewall.Added);
        Assert.True(_server.Listening);
        Assert.Equal("ok", controller.Status().Firewall);

        // Removing it stops the server.
        await controller.RemoveFirewallRule();
        Assert.False(_server.Listening);
        Assert.Equal(RemoteReasons.NoFirewallRule, controller.Status().Reason);
    }

    [Fact]
    public async Task A_test_copy_gets_its_own_rule_only_through_the_button()
    {
        _firewall.Rule = false;
        var controller = Controller(isolated: true);
        await controller.Start();
        Assert.Empty(_firewall.Added); // never by itself
        await controller.AddFirewallRule();
        Assert.Equal([(RemoteConfig.DefaultPort, Exe, true)], _firewall.Added);
        Assert.True(controller.Status().Isolated);
    }

    [Fact]
    public async Task Port_in_use_and_no_address_are_reasons_not_errors()
    {
        _server.Next = RemoteStartResult.PortInUse;
        var controller = Controller();
        await controller.Start();
        Assert.Equal(RemoteReasons.PortInUse, controller.Status().Reason);
        _server.Next = RemoteStartResult.PortReserved;
        await controller.Restart();
        Assert.Equal(RemoteReasons.PortReserved, controller.Status().Reason);

        _network.Clear();
        _server.Next = RemoteStartResult.Ok;
        await controller.Restart();
        Assert.Equal(RemoteReasons.NoAddress, controller.Status().Reason);

        // A chosen adapter that is not there: no start on another one.
        _network.Add("{wifi}", "WLAN", Wlan, NetworkCategory.Private);
        await controller.Configure(null, true, "{eth}", null, null);
        Assert.Equal(RemoteReasons.NoAddress, controller.Status().Reason);
        Assert.False(_server.Listening);
        await controller.Configure(null, true, null, null, null);
        Assert.True(_server.Listening);
        Assert.Equal(Wlan, _server.Binding!.Address);
        Assert.Equal([new RemoteInterfaceInfo("{wifi}", "WLAN", Wlan.ToString())], controller.Status().Interfaces);
    }

    [Fact]
    public async Task Without_a_server_the_status_says_not_available()
    {
        var controller = Controller(noServer: true);
        await controller.Start();
        Assert.Equal(RemoteReasons.NotAvailable, controller.Status().Reason);
        Assert.Throws<InvalidOperationException>(() => controller.StartPairing());
    }

    /* ---------------- usage, switch, configuration ---------------- */

    [Fact]
    public async Task Usage_switch_roundtrip_keeps_devices_and_follows_with_the_server()
    {
        Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        var controller = Controller(RemoteUsage.Panel, enabled: false);
        await controller.Start();
        Assert.False(_server.Listening);
        Assert.Equal(RemoteReasons.Off, controller.Status().Reason);
        Assert.False(_network.Watching);

        // Choosing phones and tablets switches the server on and saves it.
        await controller.ApplyUsage(RemoteUsage.Devices);
        Assert.True(_server.Listening);
        Assert.Equal((RemoteUsage.Devices, true), (RemoteConfig.Load(ConfigPath).Usage, RemoteConfig.Load(ConfigPath).Enabled));
        await controller.ApplyUsage(RemoteUsage.Both);
        Assert.True(_server.Listening);
        Assert.Single(_server.Starts); // no restart between devices and both
        await controller.ApplyUsage(RemoteUsage.Panel);
        Assert.False(_server.Listening);
        Assert.Equal(RemoteReasons.Off, controller.Status().Reason);
        Assert.Equal("panel", controller.Status().Usage);
        Assert.False(_network.Watching);
        // Paired devices stay (paused), with their layouts.
        Assert.Single(_devices.All);
        Assert.Single(controller.Status().Devices);

        // Emergency stop and back.
        await controller.ApplyUsage(RemoteUsage.Devices);
        await controller.SetEnabled(false);
        Assert.False(_server.Listening);
        Assert.Equal(RemoteReasons.Off, controller.Status().Reason);
        Assert.False(RemoteConfig.Load(ConfigPath).Enabled);
        await controller.SetEnabled(true);
        Assert.True(_server.Listening);
    }

    [Fact]
    public async Task A_new_port_restarts_the_server_and_needs_its_rule()
    {
        var controller = Controller();
        await controller.Start();
        _firewall.Rule = false; // the rule names the old port
        await controller.Configure(47900, false, null, startHidden: false, enabled: null);
        Assert.False(_server.Listening);
        Assert.Equal(RemoteReasons.NoFirewallRule, controller.Status().Reason);
        var saved = RemoteConfig.Load(ConfigPath);
        Assert.Equal((47900, false), (saved.Port, saved.StartHidden));
        Assert.Equal(47900, controller.Status().Port);
    }

    [Fact]
    public void Port_must_be_integer_in_range()
    {
        static JsonNode Args(string json) => JsonNode.Parse(json)!;
        Assert.Equal(47900, RemoteController.ParsePort(Args("""{"port":47900}""")));
        Assert.Equal(1024, RemoteController.ParsePort(Args("""{"port":1024}""")));
        Assert.Equal(65535, RemoteController.ParsePort(Args("""{"port":65535}""")));
        Assert.Null(RemoteController.ParsePort(Args("{}")));
        Assert.Null(RemoteController.ParsePort(Args("""{"port":null}""")));
        foreach (var bad in new[] { "47900.5", "1023", "65536", "0", "-1", "1e12", "\"47900\"", "true", "[47900]" })
        {
            var error = Assert.Throws<InvalidDataException>(() => RemoteController.ParsePort(Args("{\"port\":" + bad + "}")));
            Assert.Equal("Ungültige Anfrage: port", error.Message);
        }
    }

    /* ---------------- pairing ---------------- */

    [Fact]
    public async Task Pairing_offers_the_address_with_the_secret_in_the_fragment()
    {
        var controller = Controller();
        await controller.Start();
        var status = controller.StartPairing();
        var pairing = status.Pairing!;
        Assert.StartsWith("http://" + Home + ":47823/#pair=", pairing.Url);
        Assert.Equal(22, pairing.Url[(pairing.Url.IndexOf("#pair=", StringComparison.Ordinal) + 6)..].Length); // 128 bits, base64url
        Assert.Matches("^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$", pairing.Code);
        Assert.Equal(T0 + RemotePairing.QrLifetime, pairing.Expires);
        Assert.Equal(T0 + RemotePairing.ManualLifetime, pairing.ManualExpires);
        Assert.True(_server.Pairing.IsOpen(T0));

        controller.CancelPairing();
        Assert.Null(controller.Status().Pairing);
        Assert.False(_server.Pairing.IsOpen(T0));

        // A server that stops ends the pairing window too.
        controller.StartPairing();
        await controller.SetEnabled(false);
        Assert.False(_server.Pairing.IsOpen(T0));
        Assert.Throws<InvalidOperationException>(() => controller.StartPairing());

        var ula = new IPAddress([0xfd, 0x12, 0x34, 0x56, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
        Assert.Equal("http://[fd12:3456::1]:47823/#pair=abc", RemoteController.PairUrl(new RemoteBinding(ula, 47823, false), "abc"));
    }

    [Fact]
    public async Task A_new_connection_is_reported_with_the_device_name()
    {
        var controller = Controller();
        var names = new List<string>();
        controller.Connected += names.Add;
        await controller.Start();
        _server.Open("Testgerät");
        Assert.Equal(["Testgerät"], names);
    }

    [Fact]
    public async Task Stopping_for_an_update_says_so_and_nothing_restarts_it_by_itself()
    {
        var controller = Controller();
        await controller.Start();
        await controller.StopAsync("update");
        Assert.Equal(["update"], _server.Stops);
        Assert.False(_network.Watching);
        _network.Raise();
        await Task.Delay(200);
        Assert.Single(_server.Starts);
        await controller.Restart(); // the update did not happen
        Assert.True(_server.Listening);
    }

    /* ---------------- devices ---------------- */

    [Fact]
    public void Device_set_updates_live_session_rights()
    {
        var controller = Controller();
        var device = Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        var link = new Link();
        var session = Connect(device, link);
        _demand.Set(Holders.Remote(session.SessionId), "sensors", true);
        _demand.Set(Holders.Panel, "storage", true);

        // "Bedienen" granted: the stored record changes and the live session never keeps the old rights – it is closed at
        // once (no lease, no further command) and the device signs in again with the new ones.
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, RemoteTier.Control, null, null, false, null));
        Assert.Equal(RemoteTier.Control, _devices.Find(device.Id)!.Tier);
        Assert.True(session.IsClosed);
        Assert.Empty(_hub.Sessions);
        Assert.False(_demand.Active("sensors"));
        Assert.True(_demand.Active("storage")); // the panel's lease stays
        Assert.Equal("control", controller.Status().Devices.Single().Tier);

        // Fewer data areas, too.
        var again = Connect(_devices.Find(device.Id)!, new Link());
        Assert.Equal(RemoteTier.Control, again.Tier);
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, null, RemoteScopes.System, null, false, null));
        Assert.True(again.IsClosed);
        Assert.Equal(RemoteScopes.System, _devices.Find(device.Id)!.Scopes);

        // A new layout alone reaches the session directly, without closing it.
        var third = Connect(_devices.Find(device.Id)!, new Link());
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, null, null, null, true, "b"));
        Assert.False(third.IsClosed);
        Assert.Equal("b", third.LayoutId);
        Assert.Equal("b", _devices.Find(device.Id)!.LayoutId);
        // Unchanged values change nothing.
        controller.SetDevice(new RemoteDeviceChange(device.Id, "Testgerät", RemoteTier.Control, RemoteScopes.System, false, false, null));
        Assert.False(third.IsClosed);
        // Unassigning the layout (layoutId null given).
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, null, null, null, true, null));
        Assert.Null(third.LayoutId);

        Assert.Throws<InvalidOperationException>(() => controller.SetDevice(new RemoteDeviceChange("dev-ZZZZZZZZZZZZZZZZZZZZ", "x", null, null, null, false, null)));
    }

    [Fact]
    public void Device_changes_are_read_strictly()
    {
        static JsonNode Args(string json) => JsonNode.Parse(json)!;
        var change = RemoteDeviceChange.Read(Args("""{"id":"dev-AAAAAAAAAAAAAAAAAAAA","tier":"control","scopes":["system","media"],"haScripts":true,"layoutId":null}"""));
        Assert.Equal(new RemoteDeviceChange("dev-AAAAAAAAAAAAAAAAAAAA", null, RemoteTier.Control, RemoteScopes.System | RemoteScopes.Media, true, true, null), change);
        Assert.False(RemoteDeviceChange.Read(Args("""{"id":"dev-AAAAAAAAAAAAAAAAAAAA"}""")).LayoutGiven);
        foreach (var bad in new[]
        {
            """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","tier":"admin"}""", """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","scopes":["system","files"]}""",
            """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","scopes":"system"}""", """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","haScripts":"yes"}""",
            """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","layoutId":""}""", """{"id":"../x"}""", """{}""",
        })
            Assert.Throws<InvalidDataException>(() => RemoteDeviceChange.Read(Args(bad)));
    }

    [Fact]
    public async Task Remove_revokes_live_session()
    {
        var controller = Controller();
        var device = Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        var link = new Link();
        var session = Connect(device, link);

        controller.RemoveDevice(device.Id);
        Assert.Null(_devices.Find(device.Id));
        Assert.Equal(RemoteCloseCodes.Revoked, await session.Closed.WaitAsync(TimeSpan.FromSeconds(2)));
        Assert.Contains(link.Log, l => l.Contains("\"revoked\"", StringComparison.Ordinal));

        // Removing every device revokes every live session.
        var first = Connect(Pair("dev-BBBBBBBBBBBBBBBBBBBB"), new Link());
        var second = Connect(Pair("dev-CCCCCCCCCCCCCCCCCCCC"), new Link());
        controller.RemoveAllDevices();
        Assert.Empty(_devices.All);
        Assert.Equal(RemoteCloseCodes.Revoked, await first.Closed.WaitAsync(TimeSpan.FromSeconds(2)));
        Assert.Equal(RemoteCloseCodes.Revoked, await second.Closed.WaitAsync(TimeSpan.FromSeconds(2)));
    }

    [Fact]
    public void Identify_needs_a_connected_device()
    {
        var controller = Controller();
        var device = Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        Assert.Throws<InvalidOperationException>(() => controller.Identify(device.Id));
        var link = new Link();
        Connect(device, link);
        controller.Identify(device.Id);
    }

    [Fact]
    public void Devices_never_reach_the_panel_only_commands()
    {
        // remote.* is panel only: the device command table's allowlist has none of them.
        Assert.DoesNotContain(RemoteCommandTable.Names, name => name.StartsWith("remote.", StringComparison.Ordinal));
        var bridge = Repository.Read("src/EmberDeck/MainWindow.Bridge.cs");
        foreach (var command in new[] { "remote.status", "remote.usage", "remote.configure", "remote.firewall", "remote.pair.start", "remote.pair.cancel", "remote.device.set", "remote.device.identify", "remote.device.remove", "remote.device.removeAll" })
            Assert.Contains($"{{ \"{command}\", ", bridge, StringComparison.Ordinal);
        Assert.DoesNotContain("Placeholder", Repository.Read("src/EmberDeck/MainWindow.Remote.cs"), StringComparison.Ordinal);
    }

    /* ---------------- what goes out ---------------- */

    [Fact]
    public async Task A_device_gets_the_home_assistant_controls_of_its_own_dashboard()
    {
        _profile = JsonNode.Parse("""
            { "version": 1, "layouts": { "standard": [ { "id": "p1", "name": "Start", "widgets": [
              { "id": "w1", "kind": "home", "x": 0, "y": 0, "w": 4, "h": 3, "config": { "haEntities": ["light.hall"] } } ] } ] } }
            """);
        var link = new Link();
        Connect(Pair("dev-AAAAAAAAAAAAAAAAAAAA") with { Scopes = RemoteScopes.Default | RemoteScopes.Calendar }, link);
        JsonArray Controls(params string[] ids) => [.. ids.Select(id => (JsonNode)new JsonObject { ["id"] = id, ["domain"] = id[..id.IndexOf('.')], ["state"] = "on", ["name"] = id })];

        _hub.PublishState(new JsonObject { ["time"] = "a", ["haControls"] = Controls("light.hall", "switch.desk", "calendar.home") });
        await Eventually(() => link.Events("snapshot").Count == 1, "snapshot");
        Assert.Equal(["light.hall", "calendar.home"], Ids(link.Events("snapshot")[0]["data"]!["haControls"]!));

        _hub.PublishPatch(new JsonObject { ["haControls"] = Controls("switch.desk", "light.hall") });
        await Eventually(() => link.Events("patch").Count == 1, "patch");
        Assert.Equal(["light.hall"], Ids(link.Events("patch")[0]["data"]!["haControls"]!));

        static string[] Ids(JsonNode controls) => [.. controls.AsArray().Select(c => c!["id"]!.GetValue<string>())];
    }

    /* ---------------- fakes ---------------- */

    private sealed class FakeNetwork : INetworkWatch
    {
        private readonly object _gate = new();
        private readonly List<(string Id, string Name, IPAddress Address)> _addresses = [];
        private readonly Dictionary<IPAddress, NetworkCategory> _categories = [];
        private volatile bool _watching;
        public bool Watching => _watching;
        public event Action? Changed;

        public void Add(string id, string name, IPAddress address, NetworkCategory category)
        {
            lock (_gate) { _addresses.Add((id, name, address)); _categories[address] = category; }
        }
        public void SetCategory(IPAddress address, NetworkCategory category) { lock (_gate) _categories[address] = category; }
        public void Clear() { lock (_gate) _addresses.Clear(); }
        public void Raise() => Changed?.Invoke();

        public NetworkCategory CategoryFor(IPAddress local) { lock (_gate) return _categories.TryGetValue(local, out var c) ? c : NetworkCategory.Unknown; }
        public IReadOnlyList<(string Id, string Name, IPAddress Address)> LanAddresses() { lock (_gate) return [.. _addresses]; }
        public void Watch(bool on) => _watching = on;
    }

    private sealed class FakeServer : IRemoteServer
    {
        private readonly object _gate = new();
        private readonly List<RemoteBinding> _starts = [];
        private readonly List<string> _stops = [];
        public RemoteStartResult Next { get; set; } = RemoteStartResult.Ok;
        public List<RemoteBinding> Starts { get { lock (_gate) return [.. _starts]; } }
        public List<string> Stops { get { lock (_gate) return [.. _stops]; } }
        public bool Listening { get; private set; }
        public RemoteBinding? Binding { get; private set; }
        public RemotePairing Pairing { get; } = new();
        public event Action<string>? SessionOpened;

        public Task<RemoteStartResult> StartAsync(RemoteBinding binding)
        {
            lock (_gate)
            {
                if (Listening) throw new InvalidOperationException("already listening");
                _starts.Add(binding);
                if (Next == RemoteStartResult.Ok) { Binding = binding; Listening = true; }
            }
            return Task.FromResult(Next);
        }

        public Task StopAsync(string reason)
        {
            Assert.True(RemoteHub.StopReasons.Contains(reason), reason);
            lock (_gate) { _stops.Add(reason); Listening = false; Binding = null; }
            return Task.CompletedTask;
        }

        public void Open(string name) => SessionOpened?.Invoke(name);
    }

    private sealed class FakeFirewall : IFirewallRule
    {
        public bool? Rule { get; set; } = true;
        public List<(int Port, string Exe, bool TestCopy)> Added { get; } = [];
        public bool? Check(int port, string exe) => Rule;
        public Task<bool> AddAsync(int port, string exe, bool testCopy)
        {
            Added.Add((port, exe, testCopy));
            Rule = true;
            return Task.FromResult(true);
        }
        public Task<bool> RemoveAsync(int port, string exe, bool testCopy)
        {
            Rule = false;
            return Task.FromResult(true);
        }
    }

    /// <summary>The socket side of a session: records every frame and the close.</summary>
    private sealed class Link
    {
        private readonly List<string> _log = [];
        public Func<string, CancellationToken, Task> Send => (text, _) => { lock (_log) _log.Add(text); return Task.CompletedTask; };
        public Func<int, Task> Close => code => { lock (_log) _log.Add("close:" + code); return Task.CompletedTask; };
        public List<string> Log { get { lock (_log) return [.. _log]; } }
        public List<JsonObject> Events(string name) => [.. Log.Where(l => l.StartsWith('{')).Select(l => JsonNode.Parse(l)!.AsObject()).Where(f => f["event"]?.GetValue<string>() == name)];
    }
}

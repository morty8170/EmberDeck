using System.Diagnostics;
using System.Net;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The phone and tablet display on the PC (RemoteController): the server runs only by usage, switch, a private
/// network and the firewall rule; it stops with the reason when the network becomes public or the address changes
/// (Review Focus 2); device changes never leave a live session with old rights.</summary>
public sealed partial class RemoteControllerTests : IDisposable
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
    // What the server and the adb side did, in order (USB mode).
    private readonly List<string> _order = [];
    private readonly FakeServer _server;
    private readonly List<FakeUsb> _bridges = [];
    private readonly FakeFirewall _firewall = new();
    private readonly DemandService _demand = new();
    private readonly AudioSpectrum _spectrum = new();
    private readonly NetworkService _ping = new();
    private readonly HaInterest _ha = new();
    private readonly RemoteDeviceStore _devices;
    private readonly RemoteHub _hub;
    private JsonNode? _profile;
    private RemoteController? _controller;
    private DateTimeOffset _clock = T0;

    public RemoteControllerTests()
    {
        _server = new FakeServer(_order);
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

    private RemoteController Controller(RemoteUsage usage = RemoteUsage.Devices, bool enabled = true, bool isolated = false, IRemoteServer? server = null, bool noServer = false,
        bool usbEnabled = false, Func<IProgress<AdbDownloadProgress>, CancellationToken, Task<AdbChoice>>? download = null)
    {
        new RemoteConfig(usage, enabled, RemoteConfig.DefaultPort, null, true, usbEnabled).Save(ConfigPath);
        _controller = new RemoteController(noServer ? null : server ?? _server, _hub, _devices, _network, _firewall, Exe, isolated, ConfigPath, () => _clock, Bridge, download, _waits.Wait,
            FakeProbes.Checks()) // the diagnosis probes nothing of the test PC
        { Clients = _clients };
        return _controller;
    }

    /// <summary>The controller's waits (the open window): recorded, ended by the test (a fake clock).</summary>
    private readonly FakeWaits _waits = new();

    /// <summary>The adb sides start with no adb found (Check and the first round say "missing").</summary>
    private bool _adbMissing;
    /// <summary>When set, the adb sides made from now on wait in Start until it is set.</summary>
    private ManualResetEventSlim? _holdStart;
    /// <summary>What the server keeps of each device's last hello (shared with the controller).</summary>
    private readonly RemoteClients _clients = new();

    /// <summary>The app the next adb side made looks after (null: none).</summary>
    private AndroidApp? _nextApp;
    private IUsbBridge Bridge(int port, AdbChoice? choice)
    {
        var usb = new FakeUsb(port, choice, _order) { Hold = _holdStart, App = _nextApp };
        if (_adbMissing && choice == null) usb.Status = new UsbStatus("missing", null, [], false);
        lock (_bridges) _bridges.Add(usb);
        return usb;
    }

    private FakeUsb LastBridge { get { lock (_bridges) return _bridges[^1]; } }

    private List<string> Order() { lock (_order) return [.. _order]; }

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

        // It comes back (after standby): the server starts again on its own – on the same address, so the paired devices
        // find it and nothing asks for a new pairing.
        _network.Add("{eth}", "Ethernet", Home, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => _server.Listening, "start when the address is back");
        Assert.Null(controller.Status().AddressChangedAt);

        // The adapter gets another address (DHCP): stopped at once, then listening on the new address (new pairings work);
        // the status says since when the paired devices look for the old one.
        _clock = T0.AddMinutes(5);
        _network.Clear();
        _network.Add("{eth}", "Ethernet", HomeNew, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => _server.Stops.Count == 2 && _server.Listening, "move to the new address");
        Assert.Equal(HomeNew, _server.Binding!.Address);
        var moved = controller.Status();
        Assert.Equal(HomeNew.ToString(), moved.Address);
        Assert.Null(moved.Reason);
        Assert.Equal(T0.AddMinutes(5), moved.AddressChangedAt);

        // The new address is on a public network: stopped and not started on it.
        _network.Clear();
        _network.Add("{wifi}", "WLAN", Wlan, NetworkCategory.Public);
        _network.Raise();
        await Eventually(() => !_server.Listening && controller.Status().Reason == RemoteReasons.PublicProfile, "no start on a public network");
        Assert.Equal(3, _server.Starts.Count);
    }

    [Fact]
    public async Task A_new_address_is_noted_until_the_next_pairing()
    {
        var controller = Controller();
        await controller.Start();
        Assert.Null(controller.Status().AddressChangedAt);

        _network.Clear();
        _network.Add("{eth}", "Ethernet", HomeNew, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => controller.Status().AddressChangedAt != null, "new address noted");
        var json = System.Text.Json.JsonSerializer.Serialize(controller.Status(), JsonOptions.Default);
        Assert.Contains("\"addressChangedAt\":\"2026-12-13T12:00:00+00:00\"", json, StringComparison.Ordinal);

        // Opening the pairing answers it …
        controller.StartPairing();
        Assert.Null(controller.Status().AddressChangedAt);

        // … and so does an allowed pairing (another move first).
        _network.Clear();
        _network.Add("{eth}", "Ethernet", Home, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => controller.Status().AddressChangedAt != null && _server.Binding?.Address.Equals(Home) == true, "moved back");
        controller.PairingConfirmed();
        Assert.Null(controller.Status().AddressChangedAt);
    }

    [Fact]
    public async Task Chosen_automatically_the_first_address_on_a_private_network_is_used()
    {
        // A public WLAN listed first, the private Ethernet second: the server takes the private one.
        _network.Clear();
        _network.Add("{wifi}", "WLAN", Wlan, NetworkCategory.Public);
        _network.Add("{eth}", "Ethernet", Home, NetworkCategory.Private);
        var controller = Controller();
        await controller.Start();
        Assert.Equal(Home, _server.Binding!.Address);
        Assert.Null(controller.Status().InterfaceId);

        // A chosen adapter is used as chosen (and its network decides).
        await controller.Configure(null, true, "{wifi}", null, null);
        Assert.False(_server.Listening);
        Assert.Equal(RemoteReasons.PublicProfile, controller.Status().Reason);
        Assert.Equal("{wifi}", controller.Status().InterfaceId);

        // The bound network turns public while another adapter is private: it moves there (chosen automatically).
        await controller.Configure(null, true, null, null, null);
        Assert.Equal(Home, _server.Binding!.Address);
        _network.Add("{eth2}", "Ethernet 2", HomeNew, NetworkCategory.Private);
        _network.SetCategory(Home, NetworkCategory.Public);
        _network.Raise();
        await Eventually(() => _server.Binding?.Address.Equals(HomeNew) == true, "move to the other private network");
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
        // Between devices and both the switch stays off (only leaving "panel" switches it on).
        await controller.ApplyUsage(RemoteUsage.Both);
        Assert.False(_server.Listening);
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

        // The same device again within ten minutes (it woke up, the WLAN flickered): no second notification; another
        // device gets its own; after ten minutes the first one is announced again.
        _clock = T0.AddMinutes(9);
        _server.Open("Testgerät");
        _server.Open("Küche");
        Assert.Equal(["Testgerät", "Küche"], names);
        _clock = T0.AddMinutes(11);
        _server.Open("Testgerät");
        Assert.Equal(["Testgerät", "Küche", "Testgerät"], names);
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

    /* ---------------- USB mode (Task 21a) ---------------- */

    [Fact]
    public async Task Usb_mode_listens_on_loopback_beside_the_lan_and_starts_adb()
    {
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.True(_server.Listening);
        Assert.Equal([RemoteConfig.DefaultPort], _server.LoopbackStarts);
        Assert.Equal(new RemoteBinding(IPAddress.Loopback, RemoteConfig.DefaultPort, true), _server.LoopbackBinding);
        var bridge = LastBridge;
        Assert.True(bridge.Running);
        Assert.Equal((RemoteConfig.DefaultPort, (AdbChoice?)null), (bridge.Port, bridge.Choice));
        // The listener first, then adb (no rule to a port nobody listens on).
        Assert.True(Order().IndexOf("loopback-start") < Order().IndexOf("bridge-start"));

        bridge.Status = new UsbStatus("ok", "chosen", [new UsbDevice("TEST0001", "device"), new UsbDevice("TEST0002", "unauthorized")], true);
        var usb = controller.Status().Usb!;
        Assert.Equal((true, true, null, "ok", "chosen", true), (usb.Enabled, usb.Listening, usb.Reason, usb.Adb, usb.Source, usb.Reverse));
        Assert.Equal(["TEST0001 device", "TEST0002 unauthorized"], usb.Devices.Select(d => d.Serial + " " + d.State));
        var json = System.Text.Json.JsonSerializer.Serialize(controller.Status(), JsonOptions.Default);
        Assert.Contains("\"usb\":{\"enabled\":true,\"listening\":true,\"reason\":null,\"adb\":\"ok\",\"source\":\"chosen\",\"devices\":[{\"serial\":\"TEST0001\",\"state\":\"device\",\"model\":null,\"reversed\":false,\"app\":null,\"wide\":false}", json, StringComparison.Ordinal);
        Assert.Contains("\"download\":null,\"opened\":null", json, StringComparison.Ordinal);

        // What adb reports reaches the interface.
        var changed = 0;
        controller.Changed += () => Interlocked.Increment(ref changed);
        bridge.Raise();
        Assert.Equal(1, changed);
    }

    [Fact]
    public async Task Usb_mode_needs_no_firewall_rule_or_private_network()
    {
        _firewall.Rule = false;
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.False(_server.Listening);
        Assert.Equal(RemoteReasons.NoFirewallRule, controller.Status().Reason);
        Assert.NotNull(_server.LoopbackBinding);
        Assert.True(LastBridge.Running);
        Assert.True(controller.Status().Usb!.Listening);

        // A network that turns public stops the LAN listener only.
        _firewall.Rule = true;
        await controller.Restart();
        Assert.True(_server.Listening);
        _network.SetCategory(Home, NetworkCategory.Public);
        _network.Raise();
        await Eventually(() => !_server.Listening, "LAN stop on a public network");
        Assert.Empty(_server.LoopbackStops);
        Assert.NotNull(_server.LoopbackBinding);
        Assert.True(LastBridge.Running);

        // Pairing over the cable works without the LAN listener: the phone opens its 127.0.0.1.
        var pairing = controller.StartPairing().Pairing!;
        Assert.StartsWith("http://127.0.0.1:47823/#pair=", pairing.Url);
    }

    [Fact]
    public async Task Usb_mode_follows_its_switch_the_usage_and_the_emergency_stop()
    {
        var controller = Controller();
        await controller.Start();
        Assert.Empty(_server.LoopbackStarts);
        Assert.False(controller.Status().Usb!.Enabled);
        // Off, adb is only looked for (the settings say whether it is there).
        Assert.True(LastBridge.Checks > 0);
        Assert.False(LastBridge.Running);

        await controller.SetUsb(true);
        Assert.True(RemoteConfig.Load(ConfigPath).UsbEnabled);
        Assert.NotNull(_server.LoopbackBinding);
        Assert.True(LastBridge.Running);
        Assert.True(_server.Listening); // the LAN listener was not touched
        Assert.Single(_server.Starts);

        _order.Clear();
        await controller.SetUsb(false);
        Assert.False(RemoteConfig.Load(ConfigPath).UsbEnabled);
        Assert.Null(_server.LoopbackBinding);
        Assert.False(LastBridge.Running);
        // The devices get bye over the cable first, then the rule goes, and only then the port is released (finding A1-3:
        // never a rule that points at a free port).
        Assert.Equal(["loopback-bye", "bridge-stop", "loopback-stop"], Order());
        Assert.True(_server.Listening);

        await controller.SetUsb(true);
        await controller.SetEnabled(false);
        Assert.Null(_server.LoopbackBinding);
        Assert.False(LastBridge.Running);
        await controller.SetEnabled(true);
        Assert.NotNull(_server.LoopbackBinding);
        await controller.ApplyUsage(RemoteUsage.Panel);
        Assert.Null(_server.LoopbackBinding);
        Assert.False(LastBridge.Running);
        Assert.True(RemoteConfig.Load(ConfigPath).UsbEnabled); // the panel alone pauses it, the switch stays
    }

    [Fact]
    public async Task Busy_loopback_port_is_a_usb_reason_and_starts_no_adb()
    {
        // Another program on 127.0.0.1 with this port: no rule would ever send the phone to it.
        _server.NextLoopback = RemoteStartResult.PortInUse;
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        var usb = controller.Status().Usb!;
        Assert.Equal((false, RemoteReasons.PortInUse), (usb.Listening, usb.Reason));
        Assert.All(_bridges, b => Assert.Equal(0, b.Starts));
        Assert.True(_server.Listening);

        _server.NextLoopback = RemoteStartResult.Ok;
        await controller.Restart();
        Assert.Null(controller.Status().Usb!.Reason);
        Assert.True(LastBridge.Running);
    }

    [Fact]
    public async Task A_new_adb_folder_or_port_restarts_the_usb_mode_with_it()
    {
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        var first = LastBridge;
        var choice = new AdbChoice(@"C:\Tools\platform-tools", new Dictionary<string, string> { ["adb.exe"] = new('a', 64) });
        await controller.SetAdb(choice);
        Assert.Equal(choice, RemoteConfig.Load(ConfigPath).Adb);
        Assert.False(first.Running);
        Assert.NotSame(first, LastBridge);
        Assert.Equal(choice, LastBridge.Choice);
        Assert.True(LastBridge.Running);
        Assert.Single(_server.LoopbackStarts); // the listener stays, only adb restarts

        await controller.Configure(47900, false, null, null, null);
        Assert.Equal([RemoteConfig.DefaultPort, 47900], _server.LoopbackStarts);
        Assert.Equal(47900, LastBridge.Port);
        Assert.True(LastBridge.Running);
        Assert.Equal(choice, LastBridge.Choice);
    }

    [Fact]
    public async Task Stopping_for_an_update_ends_the_usb_mode_too()
    {
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        _order.Clear();
        await controller.StopAsync("update");
        Assert.Equal(["update"], _server.LoopbackStops);
        // Closing: the USB mode first (adb's rules are gone before the slower LAN stop), in the same order as above.
        Assert.Equal(["loopback-bye", "bridge-stop", "loopback-stop", "lan-stop"], Order());
        Assert.False(LastBridge.Running);
        Assert.False(controller.Status().Usb!.Listening);
        await controller.Restart();
        Assert.NotNull(_server.LoopbackBinding);
        Assert.True(LastBridge.Running);
    }

    [Fact]
    public async Task The_close_still_stops_adb_after_the_window_is_gone()
    {
        // EmberDeck closes: the stop starts (BeginRemoteStop), the window disposes the controller right after (EndRemote),
        // the stop is still busy with the LAN listener. adb must still lose its rules and its server.
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        var bridge = LastBridge;
        var held = new TaskCompletionSource();
        _server.StopHeld = held.Task;
        var stopping = controller.StopAsync("stopped");
        controller.Dispose();
        _controller = null;
        var changes = 0;
        controller.Changed += () => Interlocked.Increment(ref changes);
        held.SetResult();
        await stopping.WaitAsync(StopWithin);
        Assert.False(bridge.Running);
        Assert.Equal(1, bridge.Stops);
        Assert.Null(_server.LoopbackBinding);
        // No event from the adb side reaches the closed window any more.
        var before = Volatile.Read(ref changes);
        bridge.Raise();
        Assert.Equal(before, Volatile.Read(ref changes));
    }

    /* ---------------- USB assistant (R37) ---------------- */

    private static readonly AdbChoice Downloaded = new(@"C:\Data\EmberDeck\tools\platform-tools",
        new Dictionary<string, string> { ["adb.exe"] = new string('a', 64), ["AdbWinApi.dll"] = new string('b', 64), ["AdbWinUsbApi.dll"] = new string('c', 64) });

    [Fact]
    public async Task Switching_usb_on_with_adb_missing_loads_the_tools_and_pins_them()
    {
        _adbMissing = true;
        var loads = 0;
        var release = new TaskCompletionSource();
        var controller = Controller(download: async (progress, cancel) =>
        {
            Interlocked.Increment(ref loads);
            progress.Report(new AdbDownloadProgress(3_500_000, 7_000_000));
            await release.Task.WaitAsync(cancel);
            return Downloaded;
        });
        await controller.Start();
        // Nothing is loaded before the person switches the USB mode on.
        Assert.Equal(0, loads);
        await controller.SetUsb(true);
        await Eventually(() => controller.Status().Usb!.Download is { State: "running", Total: 7_000_000 }, "progress");
        Assert.Equal(1, loads);
        // A second click does not start a second download.
        controller.StartDownload();
        Assert.Equal(1, loads);
        release.SetResult();
        await Eventually(() => RemoteConfig.Load(ConfigPath).Adb == Downloaded, "pinned");
        Assert.Equal("done", controller.Status().Usb!.Download!.State);
        // The adb side was rebuilt with the download.
        await Eventually(() => LastBridge.Choice == Downloaded && LastBridge.Running, "bridge with the download");
    }

    [Fact]
    public async Task A_failed_download_says_why_a_cancelled_one_leaves_nothing_and_adb_present_loads_nothing()
    {
        _adbMissing = true;
        var controller = Controller(download: (_, _) => throw new AdbDownloadException("checksum"));
        await controller.Start();
        await controller.SetUsb(true);
        await Eventually(() => controller.Status().Usb!.Download is { State: "failed", Error: "checksum" }, "failure shown");
        Assert.Null(RemoteConfig.Load(ConfigPath).Adb);
        controller.Dispose();
        _controller = null;

        var cancelled = Controller(download: async (_, cancel) => { await Task.Delay(Timeout.Infinite, cancel); return Downloaded; });
        await cancelled.Start();
        await cancelled.SetUsb(true);
        await Eventually(() => cancelled.Status().Usb!.Download?.State == "running", "running");
        // Switching off cancels it; the state goes away (nothing to retry, nothing left).
        await cancelled.SetUsb(false);
        await Eventually(() => cancelled.Status().Usb!.Download == null, "cancelled");
        cancelled.Dispose();
        _controller = null;

        _adbMissing = false;
        var loads = 0;
        var present = Controller(download: (_, _) => { loads++; return Task.FromResult(Downloaded); });
        await present.Start();
        await present.SetUsb(true);
        Assert.Equal(0, loads);
        Assert.Null(present.Status().Usb!.Download);
    }

    [Fact]
    public async Task The_switch_is_the_consent_on_and_off_quickly_or_a_retry_while_off_loads_nothing()
    {
        _adbMissing = true;
        var loads = 0;
        var controller = Controller(download: (_, _) => { Interlocked.Increment(ref loads); return Task.FromResult(Downloaded); });
        await controller.Start();
        // "On" is still in its turn (the adb side starting) when "off" follows.
        using var hold = _holdStart = new ManualResetEventSlim(false);
        lock (_bridges) foreach (var made in _bridges) made.Hold = hold;
        var on = controller.SetUsb(true);
        await Eventually(() => { lock (_bridges) return _bridges.Count > 0 && _bridges[^1].Starts > 0; }, "on is starting the adb side");
        var off = controller.SetUsb(false);
        hold.Set();
        await Task.WhenAll(on, off);
        Assert.False(controller.Config.UsbEnabled);
        Assert.Equal(0, Volatile.Read(ref loads));
        Assert.Null(controller.Status().Usb?.Download);
        // "remote.adb.download" with the switch off: no request either.
        controller.StartDownload();
        Assert.Equal(0, Volatile.Read(ref loads));
        Assert.Null(controller.Status().Usb?.Download);
    }

    [Fact]
    public async Task Opening_on_the_phone_opens_a_cable_pairing_once_with_the_models_name()
    {
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        var bridge = LastBridge;
        bridge.Status = new UsbStatus("ok", "path", [new UsbDevice("TEST0001", "device", "Testmodell", Reversed: true), new UsbDevice("TEST0002", "unauthorized"),
            new UsbDevice("TEST0003", "device", "Ohne Regel")], true);
        // Only a device that is ready and has EmberDeck's own rule (finding A1-4).
        await Assert.ThrowsAsync<InvalidOperationException>(() => controller.OpenOnPhone("TEST0002"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => controller.OpenOnPhone("TEST0003"));
        Assert.Empty(bridge.Opened);
        var status = await controller.OpenOnPhone("TEST0001");
        var (serial, url) = Assert.Single(bridge.Opened);
        Assert.Equal("TEST0001", serial);
        // Over the cable: the phone's own 127.0.0.1 (never the name localhost, ruling R44), the one-time cable secret (not the QR secret of the window).
        Assert.Matches(AdbBridge.PairUrlPattern(), url);
        Assert.StartsWith("http://127.0.0.1:47823/#pair=", url);
        Assert.DoesNotContain(url, status.Pairing!.Url);
        // Android took the intent; whether the page loaded says the server (waiting now).
        Assert.Equal(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.Opening), status.Usb!.Opened);
        Assert.True(_server.Pairing.IsOpen(T0));
        // The phone did not open it: the status says so (the assistant then shows address and code).
        bridge.Opens = false;
        Assert.Equal(new RemoteUsbOpened("TEST0001", false, RemoteUsbOpenStates.Failed), (await controller.OpenOnPhone("TEST0001")).Usb!.Opened);
        // The first opening's wait ended with the second one: its window changes nothing any more.
        _waits.EndAll();
        await Task.Delay(20);
        Assert.Equal(RemoteUsbOpenStates.Failed, controller.Status().Usb!.Opened!.State);
        Assert.Equal(0, bridge.Verifies);
    }

    private async Task<(RemoteController Controller, FakeUsb Bridge)> ReadyToOpen()
    {
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        var bridge = LastBridge;
        bridge.Status = new UsbStatus("ok", "path", [new UsbDevice("TEST0001", "device", "Testmodell", Reversed: true)], true);
        return (controller, bridge);
    }

    /// <summary>What the phone's page does with the address adb opened: pairs over the cable with its one-time secret
    /// (the last address opened, or <paramref name="url"/>). Returns the pairing's result.</summary>
    private PairResult PhonePairs(FakeUsb bridge, string? url = null)
    {
        url ??= bridge.Opened[^1].Url;
        return PairWith(RemoteCrypto.FromB64Url(url[(url.IndexOf("#pair=", StringComparison.Ordinal) + 6)..]), "Android");
    }

    private PairResult PairWith(byte[] secret, string name)
    {
        var nonceS = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        var frame = new JsonObject
        {
            ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = name,
            ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, name)),
        };
        return _server.Pairing.TryVerify(nonceS, frame, _clock, out _, loopback: true);
    }

    [Fact]
    public async Task An_intent_without_a_request_is_no_response_for_now_and_a_late_page_or_pairing_still_counts()
    {
        // "am start" ended with 0 (the old false success), but the browser did not ask the loopback listener in time – for
        // example while Android asks which app opens the link (finding M1).
        var (controller, bridge) = await ReadyToOpen();
        var changes = 0;
        controller.Changed += () => Interlocked.Increment(ref changes);
        var status = await controller.OpenOnPhone("TEST0001");
        Assert.Equal(RemoteUsbOpenStates.Opening, status.Usb!.Opened!.State);
        // Waits exactly the window, on the fake clock; nothing changes before it ends.
        Assert.Equal([RemoteController.OpenWindow], _waits.Asked);
        Assert.Equal(TimeSpan.FromSeconds(12), RemoteController.OpenWindow);
        Assert.Equal(RemoteUsbOpenStates.Opening, controller.Status().Usb!.Opened!.State);
        Assert.Equal(0, bridge.Verifies);
        var before = Volatile.Read(ref changes);
        _waits.EndAll();
        await Eventually(() => controller.Status().Usb!.Opened!.State == RemoteUsbOpenStates.NoResponse, "no response after the window");
        Assert.Equal(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.NoResponse), controller.Status().Usb!.Opened);
        // The adb rule is read back and set again, and the interface hears of it.
        await Eventually(() => Volatile.Read(ref bridge.Verifies) == 1 && Volatile.Read(ref changes) > before, "the rule read back and the change raised");
        // Still watched until the cable secret runs out (120 s from the opening; the fake clock stands still).
        await Eventually(() => _waits.Asked.Count == 2, "watched on");
        Assert.Equal(RemotePairing.QrLifetime, _waits.Asked[1]);
        // The page arrives late: loaded; its pairing over the cable: confirmed.
        _server.Serve(loopback: true);
        Assert.Equal(RemoteUsbOpenStates.Loaded, controller.Status().Usb!.Opened!.State);
        Assert.Equal(PairResult.Ok, PhonePairs(bridge));
        Assert.Equal(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.Confirmed), controller.Status().Usb!.Opened);
        Assert.Equal(1, bridge.Verifies);
    }

    [Fact]
    public async Task After_the_cable_secret_ran_out_nothing_changes_the_state_any_more()
    {
        var (controller, _) = await ReadyToOpen();
        await controller.OpenOnPhone("TEST0001");
        _waits.EndAll();
        await Eventually(() => _waits.Asked.Count == 2, "watched until the secret runs out");
        _waits.EndAll();
        await Task.Delay(20);
        // No opening is watched any more: a page or a refusal says nothing about it.
        _server.Serve(loopback: true);
        _server.Refuse(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, loopback: true);
        Assert.Equal(RemoteUsbOpenStates.NoResponse, controller.Status().Usb!.Opened!.State);
    }

    [Fact]
    public async Task A_refused_page_says_the_servers_code_until_a_page_follows()
    {
        var (controller, bridge) = await ReadyToOpen();
        await controller.OpenOnPhone("TEST0001");
        // Refusals elsewhere say nothing about the opening: the LAN listener, a build file, the WebSocket.
        _server.Refuse(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, loopback: false);
        _server.Refuse(RemoteRefusalCodes.Origin, RemoteRouteClasses.Asset, loopback: true);
        _server.Refuse(RemoteRefusalCodes.WsOrigin, RemoteRouteClasses.Ws, loopback: true);
        Assert.Equal(RemoteUsbOpenStates.Opening, controller.Status().Usb!.Opened!.State);
        _server.Refuse(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, loopback: true);
        Assert.Equal(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.Refused, RemoteRefusalCodes.FetchSite), controller.Status().Usb!.Opened);
        // The window that ends later changes nothing: no "noResponse" over a refusal, no second check of the rule.
        _waits.EndAll();
        await Task.Delay(20);
        Assert.Equal(RemoteUsbOpenStates.Refused, controller.Status().Usb!.Opened!.State);
        Assert.Equal(0, bridge.Verifies);
        // Typed in by hand, the page loads after all; a refusal after that is not the opening's any more.
        _server.Serve(loopback: true);
        _server.Refuse(RemoteRefusalCodes.Rate, RemoteRouteClasses.Doc, loopback: true);
        Assert.Equal(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.Loaded), controller.Status().Usb!.Opened);
    }

    [Fact]
    public async Task Only_the_pairing_with_this_openings_cable_secret_confirms_a_served_page_is_only_loaded()
    {
        // Finding M2: a second phone on the cable reloading its page, or a browser on the PC at 127.0.0.1, also gets the
        // page from the loopback listener – that proves nothing about the phone this opening went to.
        var (controller, bridge) = await ReadyToOpen();
        await controller.OpenOnPhone("TEST0001");
        _server.Serve(loopback: false);
        Assert.Equal(RemoteUsbOpenStates.Opening, controller.Status().Usb!.Opened!.State);
        _server.Serve(loopback: true);
        Assert.Equal(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.Loaded), controller.Status().Usb!.Opened);
        // A pairing by QR code is no proof either (another device may use it).
        var url = controller.Status().Pairing!.Url;
        Assert.Equal(PairResult.Ok, PairWith(RemoteCrypto.FromB64Url(url[(url.IndexOf("#pair=", StringComparison.Ordinal) + 6)..]), "Anderes"));
        Assert.Equal(RemoteUsbOpenStates.Loaded, controller.Status().Usb!.Opened!.State);

        // A new opening (that pairing used the window up): its own secret confirms it, even before "am start" returns.
        bridge.DuringOpen = () => Assert.Equal(PairResult.Ok, PhonePairs(bridge));
        var status = await controller.OpenOnPhone("TEST0001");
        Assert.Equal(RemoteUsbOpenStates.Confirmed, status.Usb!.Opened!.State);
        bridge.DuringOpen = null;
        _waits.EndAll();
        await Task.Delay(20);
        Assert.Equal(RemoteUsbOpenStates.Confirmed, controller.Status().Usb!.Opened!.State);
        Assert.Equal(0, bridge.Verifies);
        // An older opening's secret never confirms a newer one.
        await controller.OpenOnPhone("TEST0001");
        Assert.Equal(PairResult.Wrong, PhonePairs(bridge, bridge.Opened[^2].Url));
        Assert.Equal(RemoteUsbOpenStates.Opening, controller.Status().Usb!.Opened!.State);
    }

    [Fact]
    public async Task Opening_again_keeps_the_cable_secret_only_while_the_page_is_still_opening()
    {
        var (controller, bridge) = await ReadyToOpen();
        RemoteUsbOpened Opened() => controller.Status().Usb!.Opened!;
        await controller.OpenOnPhone("TEST0001");
        // A second click while the page may still be loading on the phone: the same address again, that page stays valid.
        await controller.OpenOnPhone("TEST0001");
        Assert.Equal(2, bridge.Opened.Count);
        Assert.Equal(bridge.Opened[0].Url, bridge.Opened[1].Url);
        Assert.Equal(RemoteUsbOpenStates.Opening, Opened().State);
        // The first page pairs with it: this opening is confirmed. The window is used up: the next opening gets a new secret.
        Assert.Equal(PairResult.Ok, PhonePairs(bridge, bridge.Opened[0].Url));
        Assert.Equal(RemoteUsbOpenStates.Confirmed, Opened().State);
        await controller.OpenOnPhone("TEST0001");
        Assert.NotEqual(bridge.Opened[1].Url, bridge.Opened[2].Url);

        // Security review N1: after "noResponse" the link may have gone to another app on the phone. "Erneut am Handy
        // öffnen" makes a new window, and a secret caught on the way no longer pairs.
        _waits.EndAll();
        await Eventually(() => Opened().State == RemoteUsbOpenStates.NoResponse, "no response");
        await controller.OpenOnPhone("TEST0001");
        Assert.NotEqual(bridge.Opened[2].Url, bridge.Opened[3].Url);
        Assert.Equal(PairResult.Wrong, PhonePairs(bridge, bridge.Opened[2].Url));
        // Refused or loaded (some browser holds the page already): a new window as well.
        _server.Refuse(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, loopback: true);
        Assert.Equal(RemoteUsbOpenStates.Refused, Opened().State);
        await controller.OpenOnPhone("TEST0001");
        Assert.NotEqual(bridge.Opened[3].Url, bridge.Opened[4].Url);
        _server.Serve(loopback: true);
        Assert.Equal(RemoteUsbOpenStates.Loaded, Opened().State);
        await controller.OpenOnPhone("TEST0001");
        Assert.NotEqual(bridge.Opened[4].Url, bridge.Opened[5].Url);
        // Failed (Android did not take it; that click still reused the opening one): the next one is a new window.
        bridge.Opens = false;
        Assert.Equal(RemoteUsbOpenStates.Failed, (await controller.OpenOnPhone("TEST0001")).Usb!.Opened!.State);
        Assert.Equal(bridge.Opened[5].Url, bridge.Opened[6].Url);
        bridge.Opens = true;
        await controller.OpenOnPhone("TEST0001");
        Assert.NotEqual(bridge.Opened[6].Url, bridge.Opened[7].Url);
        // Still opening, but the secret runs out soon: a new window too.
        _clock = T0 + RemotePairing.QrLifetime - RemoteController.ReuseLeft;
        await controller.OpenOnPhone("TEST0001");
        Assert.NotEqual(bridge.Opened[7].Url, bridge.Opened[8].Url);
    }

    /// <summary>Code review N1: two openings at once (the assistant by itself and "Erneut am Handy öffnen", here for two
    /// devices) never leave the status, the watch and the open window apart: the opening the status names is confirmed by
    /// its own page.</summary>
    [Fact]
    public async Task Openings_at_the_same_time_keep_the_status_and_the_window_together()
    {
        var (controller, bridge) = await ReadyToOpen();
        bridge.Status = new UsbStatus("ok", "path", [new UsbDevice("TEST0001", "device", "Testmodell", Reversed: true), new UsbDevice("TEST0002", "device", "Zweites", Reversed: true)], true);
        for (var round = 0; round < 20; round++)
        {
            int before;
            lock (bridge.Opened) before = bridge.Opened.Count;
            using var go = new ManualResetEventSlim(false);
            var both = new[] { "TEST0001", "TEST0002" }.Select(serial => Task.Run(async () => { go.Wait(StopWithin); return await controller.OpenOnPhone(serial); })).ToArray();
            go.Set();
            await Task.WhenAll(both);
            var opened = controller.Status().Usb!.Opened!;
            Assert.Equal(RemoteUsbOpenStates.Opening, opened.State);
            string url;
            lock (bridge.Opened) url = bridge.Opened.Skip(before).Last(o => o.Serial == opened.Serial).Url;
            Assert.Equal(PairResult.Ok, PhonePairs(bridge, url));
            Assert.Equal(new RemoteUsbOpened(opened.Serial, true, RemoteUsbOpenStates.Confirmed), controller.Status().Usb!.Opened);
        }
    }

    [Fact]
    public async Task An_exception_from_adb_ends_the_opening_as_failed()
    {
        // Finding N1: never left on "opening" (the assistant hides "Erneut am Handy öffnen" then).
        var (controller, bridge) = await ReadyToOpen();
        bridge.Throws = new IOException("adb went away");
        var status = await controller.OpenOnPhone("TEST0001");
        Assert.Equal(new RemoteUsbOpened("TEST0001", false, RemoteUsbOpenStates.Failed), status.Usb!.Opened);
        Assert.Empty(_waits.Asked);
        // A page that arrives later says nothing about it.
        _server.Serve(loopback: true);
        Assert.Equal(RemoteUsbOpenStates.Failed, controller.Status().Usb!.Opened!.State);
    }

    /* ---------------- the EmberDeck app over the cable (Android app plan, lane L2) ---------------- */

    /// <summary>The app of a fake adb side: every call is recorded and answered by <paramref name="answer"/> (default: the
    /// intent started, "Success").</summary>
    private static (AndroidApp App, List<string> Calls) FakeApp(AndroidAppPackage? apk = null, Func<string, AdbRun?>? answer = null)
    {
        var calls = new List<string>();
        var app = new AndroidApp(apk, _ => true, _ => true, (args, _) =>
        {
            var line = string.Join(' ', args);
            lock (calls) calls.Add(line);
            return Task.FromResult<AdbRun?>(answer?.Invoke(line) ?? new AdbRun(0, line.Contains(" am start ", StringComparison.Ordinal) ? "Starting: Intent" : "Success\n", ""));
        }, () => T0);
        return (app, calls);
    }

    [Fact]
    public async Task OpenViaAppPairsWithViaApp()
    {
        var (controller, bridge) = await ReadyToOpen();
        var (app, calls) = FakeApp();
        bridge.App = app;
        // The LAN listener runs on the home address: the app learns it beside the cable.
        Assert.True(controller.Status().Listening);
        var result = await controller.OpenApp("TEST0001");
        Assert.True(result["ok"]!.GetValue<bool>());
        Assert.False(result.ContainsKey("code"));
        // The app opened by its component, never the browser's VIEW intent.
        Assert.Empty(bridge.Opened);
        var call = Assert.Single(calls);
        var url = call.Split(' ')[Array.IndexOf(call.Split(' '), "url") + 1];
        Assert.Matches(AdbBridge.PairUrlPattern(), url);
        Assert.Equal(string.Join(' ', AndroidApp.OpenArgs("TEST0001", url, "http://" + Home + ":47823/")), call);
        Assert.Equal(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.Opening), controller.Status().Usb!.Opened);

        // The app pairs over the cable with the window's one-time secret: "app", under the model's name, and confirmed.
        var nonceS = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        var secret = RemoteCrypto.FromB64Url(url[(url.IndexOf("#pair=", StringComparison.Ordinal) + 6)..]);
        var frame = new JsonObject
        {
            ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = "EmberDeck",
            ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, "EmberDeck")),
        };
        Assert.Equal(PairResult.Ok, _server.Pairing.TryVerify(nonceS, frame, _clock, out var pending, loopback: true));
        Assert.Equal((RemotePairVia.App, "Testmodell"), (pending!.Via, pending.Name));
        Assert.Equal(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.Confirmed), controller.Status().Usb!.Opened);
    }

    [Fact]
    public async Task An_app_opening_nothing_answers_is_sent_once_more_with_the_same_address()
    {
        // Integration B5 (L1 round 5): the app restarts its process after a cable gap before it trusts the cable again and
        // leaves the pairing code of that start unused. When nothing reached the loopback listener after a while, the same
        // start goes out once more (same window, same one-time secret, same Wi-Fi address), then "noResponse" as always.
        var (controller, bridge) = await ReadyToOpen();
        var (app, calls) = FakeApp();
        bridge.App = app;
        await controller.OpenApp("TEST0001");
        var first = Assert.Single(calls);
        Assert.Equal([RemoteController.AppOpenAgainAfter], _waits.Asked);
        Assert.Equal(TimeSpan.FromSeconds(10), RemoteController.AppOpenAgainAfter);
        _waits.EndAll();
        await Eventually(() => { lock (calls) return calls.Count == 2; }, "sent again");
        Assert.Equal(first, calls[1]);
        Assert.Equal(RemoteUsbOpenStates.Opening, controller.Status().Usb!.Opened!.State);
        // Then the usual window from the second start.
        await Eventually(() => _waits.Asked.Count == 2, "the window after it");
        Assert.Equal(RemoteController.OpenWindow, _waits.Asked[1]);
        _waits.EndAll();
        await Eventually(() => controller.Status().Usb!.Opened!.State == RemoteUsbOpenStates.NoResponse, "no response");
        // Never a third time; the pairing with the first address still counts.
        await Eventually(() => _waits.Asked.Count == 3, "watched on");
        Assert.Equal(2, calls.Count);
        Assert.Equal(PairResult.Ok, PairWith(RemoteCrypto.FromB64Url(first.Split(' ')[Array.IndexOf(first.Split(' '), "url") + 1].Split("#pair=")[1]), "EmberDeck"));
        Assert.Equal(RemoteUsbOpenStates.Confirmed, controller.Status().Usb!.Opened!.State);
    }

    [Fact]
    public async Task An_app_opening_that_was_answered_or_a_browser_opening_is_never_sent_again()
    {
        var (controller, bridge) = await ReadyToOpen();
        var (app, calls) = FakeApp();
        bridge.App = app;
        await controller.OpenApp("TEST0001");
        // The app's page reached the loopback listener before the 10 s: no second start.
        _server.Serve(loopback: true);
        _waits.EndAll();
        await Eventually(() => _waits.Asked.Count == 2, "watched on");
        Assert.Single(calls);
        Assert.Equal(RemoteUsbOpenStates.Loaded, controller.Status().Usb!.Opened!.State);
        // The browser's opening keeps its single start and its window (unchanged).
        await controller.OpenOnPhone("TEST0001");
        Assert.Equal(RemoteController.OpenWindow, _waits.Asked[^1]);
        Assert.Single(bridge.Opened);
    }

    [Fact]
    public async Task An_app_opening_never_reuses_a_browser_window_and_without_the_lan_the_app_knows_only_the_cable()
    {
        // The browser opening is still "opening": the app gets a window of its own (its pairing must say "app").
        var (controller, bridge) = await ReadyToOpen();
        var (app, calls) = FakeApp();
        bridge.App = app;
        await controller.OpenOnPhone("TEST0001");
        var browserUrl = bridge.Opened[^1].Url;
        await controller.OpenApp("TEST0001");
        var appCall = Assert.Single(calls);
        Assert.DoesNotContain(browserUrl, appCall);
        // Opened again for the app while it is still "opening": the same address goes out again.
        await controller.OpenApp("TEST0001");
        Assert.Equal(appCall, calls[^1]);
        // The browser's opening after it gets a window of its own again.
        await controller.OpenOnPhone("TEST0001");
        Assert.DoesNotContain(bridge.Opened[^1].Url, appCall);
    }

    [Fact]
    public async Task Without_the_lan_the_app_knows_only_the_cable()
    {
        // Only the USB mode runs (the network is public): no Wi-Fi address for the app.
        _network.SetCategory(Home, NetworkCategory.Public);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.False(controller.Status().Listening);
        var bridge = LastBridge;
        bridge.Status = new UsbStatus("ok", "path", [new UsbDevice("TEST0001", "device", "Testmodell", Reversed: true)], true);
        var (app, calls) = FakeApp();
        bridge.App = app;
        Assert.True((await controller.OpenApp("TEST0001"))["ok"]!.GetValue<bool>());
        Assert.DoesNotContain("--es lan", Assert.Single(calls));
    }

    [Fact]
    public async Task The_app_commands_need_a_ready_device_and_say_what_happened()
    {
        var (controller, bridge) = await ReadyToOpen();
        bridge.Status = new UsbStatus("ok", "path", [new UsbDevice("TEST0001", "device", "Testmodell", Reversed: true), new UsbDevice("TEST0002", "unauthorized")], true);
        // No app on this adb side (a build that cannot look after it): nothing to do.
        await Assert.ThrowsAsync<InvalidOperationException>(() => controller.InstallApp("TEST0001"));

        var (app, calls) = FakeApp();
        bridge.App = app;
        await Assert.ThrowsAsync<InvalidOperationException>(() => controller.InstallApp("TEST0002"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => controller.RemoveApp("TEST9999"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => controller.OpenApp("TEST0002"));
        Assert.Empty(calls);
        // No APK in this build: "E-APP-MISSING", nothing runs.
        var missing = await controller.InstallApp("TEST0001");
        Assert.Equal((false, AndroidAppCodes.Missing), (missing["ok"]!.GetValue<bool>(), missing["code"]!.GetValue<string>()));
        Assert.Empty(calls);
        // Android refuses the installation: the code of the case.
        var apk = Path.Combine(_folder, "EmberDeck.apk");
        File.WriteAllText(apk, "apk");
        var package = new AndroidAppPackage(apk, 3) { Sha256 = Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData("apk"u8)) };
        var (refusing, refused) = FakeApp(package, line => line.Contains(" install ", StringComparison.Ordinal)
            ? new AdbRun(1, "", "Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match]\n") : null);
        bridge.App = refusing;
        var signature = await controller.InstallApp("TEST0001");
        Assert.Equal((false, AndroidAppCodes.InstallSignature), (signature["ok"]!.GetValue<bool>(), signature["code"]!.GetValue<string>()));
        Assert.Equal($"-s TEST0001 install -r {apk}", Assert.Single(refused));
        // "Andere App entfernen": the app goes, then the installation works.
        var removed = await controller.RemoveApp("TEST0001");
        Assert.True(removed["ok"]!.GetValue<bool>());
        Assert.Equal($"-s TEST0001 uninstall {AndroidApp.Package}", refused[^1]);
        var (installing, _) = FakeApp(package);
        bridge.App = installing;
        var ok = await controller.InstallApp("TEST0001");
        Assert.True(ok["ok"]!.GetValue<bool>());
        Assert.False(ok.ContainsKey("code"));
        // The USB mode off: nothing is ready over USB.
        await controller.SetUsb(false);
        await Assert.ThrowsAsync<InvalidOperationException>(() => controller.InstallApp("TEST0001"));
    }

    [Fact]
    public async Task The_automatic_update_is_saved_and_reaches_the_adb_side()
    {
        var (controller, bridge) = await ReadyToOpen();
        var (app, _) = FakeApp();
        bridge.App = app;
        Assert.True(controller.Status().AppAutoUpdate);
        await controller.SetAppAutoUpdate(false);
        Assert.False(app.AutoUpdate);
        Assert.False(RemoteConfig.Load(ConfigPath).AppAutoUpdate);
        Assert.False(controller.Status().AppAutoUpdate);
        // A new adb side (another port) starts with the saved choice.
        var (next, _) = FakeApp();
        _nextApp = next;
        await controller.Configure(47900, false, null, null, null);
        Assert.NotSame(bridge, LastBridge);
        Assert.Same(next, LastBridge.App);
        Assert.False(next.AutoUpdate);
        await controller.SetAppAutoUpdate(true);
        Assert.True(next.AutoUpdate);
        Assert.True(RemoteConfig.Load(ConfigPath).AppAutoUpdate);
    }

    [Fact]
    public void The_status_shows_the_apps_line_the_server_keeps_without_touching_the_record()
    {
        // Review I2: the hello's line lives in memory (RemoteClients); the status, the diagnosis and "Problem melden" show it.
        var controller = Controller();
        Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        Assert.Null(Assert.Single(controller.Status().Devices).LastClient);
        _clients.Set("dev-AAAAAAAAAAAAAAAAAAAA", "app 1.0.0 · WebView 124");
        Assert.Equal("app 1.0.0 · WebView 124", Assert.Single(controller.Status().Devices).LastClient);
        Assert.Null(_devices.Find("dev-AAAAAAAAAAAAAAAAAAAA")!.LastClient);
        // Signed in from a browser since: no app line.
        _clients.Set("dev-AAAAAAAAAAAAAAAAAAAA", null);
        Assert.Null(Assert.Single(controller.Status().Devices).LastClient);
    }

    [Fact]
    public async Task Devices_hear_of_the_shipped_app_only_while_it_updates_itself()
    {
        // The phone on Wi-Fi says "plug in the cable for the update" only when plugging in really updates it.
        var controller = Controller();
        var apk = new AndroidAppPackage(Path.Combine(_folder, "EmberDeck.apk"), 3);
        Assert.Equal(3, controller.AppShippedForDevices(apk));
        Assert.Null(controller.AppShippedForDevices(null));
        await controller.SetAppAutoUpdate(false);
        Assert.Null(controller.AppShippedForDevices(apk));
        await controller.SetAppAutoUpdate(true);
        Assert.Equal(3, controller.AppShippedForDevices(apk));
    }

    [Fact]
    public void The_open_states_are_the_contracts_words()
    {
        Assert.Equal(["opening", "confirmed", "loaded", "refused", "noResponse", "failed"], RemoteUsbOpenStates.All);
        var json = System.Text.Json.JsonSerializer.Serialize(new RemoteUsbOpened("TEST0001", true, RemoteUsbOpenStates.Refused, RemoteRefusalCodes.FetchSite), JsonOptions.Default);
        Assert.Equal("{\"serial\":\"TEST0001\",\"ok\":true,\"state\":\"refused\",\"code\":\"fetch-site\"}", json);
    }

    [Fact]
    public async Task Pairing_starts_over_the_cable_alone()
    {
        _network.SetCategory(Home, NetworkCategory.Public);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.False(controller.Status().Listening);
        Assert.True(controller.Status().Usb!.Listening);
        var status = controller.StartPairing();
        Assert.StartsWith("http://127.0.0.1:47823/#pair=", status.Pairing!.Url);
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

        // "PC-Aktionen" (R42) on and off: stored, shown in the status, and the session signs in again each time.
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, null, null, null, false, null, PcActions: true));
        Assert.True(third.IsClosed);
        Assert.True(_devices.Find(device.Id)!.PcActions);
        Assert.True(controller.Status().Devices.Single().PcActions);
        var fourth = Connect(_devices.Find(device.Id)!, new Link());
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, null, null, null, false, null, PcActions: true));
        Assert.False(fourth.IsClosed);
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, null, null, null, false, null, PcActions: false));
        Assert.True(fourth.IsClosed);
        Assert.False(_devices.Find(device.Id)!.PcActions);

        Assert.Throws<InvalidOperationException>(() => controller.SetDevice(new RemoteDeviceChange("dev-ZZZZZZZZZZZZZZZZZZZZ", "x", null, null, null, false, null)));
    }

    [Fact]
    public void Nur_ansehen_switches_the_own_grants_off_for_good()
    {
        // Review I-2: "Bedienen" with PC actions and Home Assistant scripts, then "Nur ansehen": both off in the store (as
        // every surface shows them), the session closed; back to "Bedienen" they stay off until they are chosen again.
        var controller = Controller();
        var device = Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, RemoteTier.Control, null, true, false, null, PcActions: true));
        Assert.True(_devices.Find(device.Id)!.PcActions);
        Assert.True(_devices.Find(device.Id)!.HaScripts);
        var session = Connect(_devices.Find(device.Id)!, new Link());
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, RemoteTier.View, null, null, false, null));
        Assert.True(session.IsClosed);
        Assert.False(_devices.Find(device.Id)!.PcActions);
        Assert.False(_devices.Find(device.Id)!.HaScripts);
        Assert.False(controller.Status().Devices.Single().PcActions);
        var again = Connect(_devices.Find(device.Id)!, new Link());
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, RemoteTier.Control, null, null, false, null));
        Assert.True(again.IsClosed);
        Assert.False(_devices.Find(device.Id)!.PcActions);
        Assert.False(_devices.Find(device.Id)!.HaScripts);
        // Asked for under "Nur ansehen" (an old interface, a hand-made request): stored off all the same.
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, RemoteTier.View, null, true, false, null, PcActions: true));
        Assert.False(_devices.Find(device.Id)!.PcActions);
        Assert.False(_devices.Find(device.Id)!.HaScripts);
    }

    /// <summary>The rights of its own of E10, by their command field name.</summary>
    private static RemoteDeviceChange NewRight(string id, string right, bool? on, RemoteTier? tier = null) =>
        new(id, null, tier, null, null, false, null)
        {
            PcControl = right == "pcControl" ? on : null, DiscordControl = right == "discordControl" ? on : null, AgentApprovals = right == "agentApprovals" ? on : null,
        };
    private static bool Holds(RemoteDevice device, string right) =>
        right switch { "pcControl" => device.PcControl, "discordControl" => device.DiscordControl, _ => device.AgentApprovals };

    [Theory]
    [InlineData("pcControl")]
    [InlineData("discordControl")]
    [InlineData("agentApprovals")]
    public void A_new_right_is_stored_and_every_change_of_it_signs_the_device_in_again(string right)
    {
        // Review T0, Important 1: granting and revoking "PC-Steuerung", "Discord bedienen" or "KI-Freigaben" never leaves a
        // live session with the old rights (as for "PC-Aktionen"); "Nur ansehen" switches it off for good.
        var controller = Controller();
        var device = Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, RemoteTier.Control, null, null, false, null));
        bool Stored() => Holds(_devices.Find(device.Id)!, right);
        bool Shown() => controller.Status().Devices.Single() is var info && right switch { "pcControl" => info.PcControl, "discordControl" => info.DiscordControl, _ => info.AgentApprovals };

        var first = Connect(_devices.Find(device.Id)!, new Link());
        controller.SetDevice(NewRight(device.Id, right, true));
        Assert.True(first.IsClosed);
        Assert.True(Stored());
        Assert.True(Shown());
        // Unchanged: the session stays; revoked: closed at once.
        var second = Connect(_devices.Find(device.Id)!, new Link());
        controller.SetDevice(NewRight(device.Id, right, true));
        Assert.False(second.IsClosed);
        controller.SetDevice(NewRight(device.Id, right, false));
        Assert.True(second.IsClosed);
        Assert.False(Stored());
        Assert.False(Shown());

        // Back to "Nur ansehen": off for good, the session closed; asked for under "Nur ansehen": stored off.
        controller.SetDevice(NewRight(device.Id, right, true));
        var third = Connect(_devices.Find(device.Id)!, new Link());
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, RemoteTier.View, null, null, false, null));
        Assert.True(third.IsClosed);
        Assert.False(Stored());
        controller.SetDevice(new RemoteDeviceChange(device.Id, null, RemoteTier.Control, null, null, false, null));
        Assert.False(Stored());
        controller.SetDevice(NewRight(device.Id, right, true, RemoteTier.View));
        Assert.False(Stored());
    }

    [Fact]
    public void Device_changes_are_read_strictly()
    {
        static JsonNode Args(string json) => JsonNode.Parse(json)!;
        var change = RemoteDeviceChange.Read(Args("""{"id":"dev-AAAAAAAAAAAAAAAAAAAA","tier":"control","scopes":["system","media"],"haScripts":true,"layoutId":null}"""));
        Assert.Equal(new RemoteDeviceChange("dev-AAAAAAAAAAAAAAAAAAAA", null, RemoteTier.Control, RemoteScopes.System | RemoteScopes.Media, true, true, null), change);
        Assert.False(RemoteDeviceChange.Read(Args("""{"id":"dev-AAAAAAAAAAAAAAAAAAAA"}""")).LayoutGiven);
        Assert.Null(change.PcActions);
        Assert.True(RemoteDeviceChange.Read(Args("""{"id":"dev-AAAAAAAAAAAAAAAAAAAA","pcActions":true}""")).PcActions);
        Assert.False(RemoteDeviceChange.Read(Args("""{"id":"dev-AAAAAAAAAAAAAAAAAAAA","pcActions":false}""")).PcActions);
        // The rights of its own of E10: missing or null stays as it is, true/false as sent.
        Assert.Equal((null, null, null), (change.PcControl, change.DiscordControl, change.AgentApprovals));
        var rights = RemoteDeviceChange.Read(Args("""{"id":"dev-AAAAAAAAAAAAAAAAAAAA","pcControl":true,"discordControl":false,"agentApprovals":null}"""));
        Assert.Equal((true, false, (bool?)null), (rights.PcControl, rights.DiscordControl, rights.AgentApprovals));
        foreach (var bad in new[]
        {
            """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","pcControl":1}""", """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","discordControl":"true"}""",
            """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","agentApprovals":{}}""",
            """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","tier":"admin"}""", """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","scopes":["system","files"]}""",
            """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","scopes":"system"}""", """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","haScripts":"yes"}""",
            """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","pcActions":1}""", """{"id":"dev-AAAAAAAAAAAAAAAAAAAA","pcActions":"true"}""",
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
    public async Task Ending_EmberDeck_removes_every_session_with_its_leases_at_once()
    {
        // EmberDeck closes: the server's stop may be under way (one session closing already) or skipped (Windows signing
        // out, the uninstaller). The window removes every session with its leases before its services go, so no later
        // removal reaches a disposed service – and every device still gets bye "stopped" and 4503, not a plain 1000.
        var firstLink = new Link();
        var secondLink = new Link();
        var first = Connect(Pair("dev-AAAAAAAAAAAAAAAAAAAA"), firstLink);
        var second = Connect(Pair("dev-BBBBBBBBBBBBBBBBBBBB"), secondLink);
        _demand.Set(Holders.Remote(first.SessionId), "sensors", true);
        _demand.Set(Holders.Remote(second.SessionId), "storage", true);
        first.End(new JsonObject { ["t"] = "bye", ["reason"] = "update" }, RemoteCloseCodes.Shutdown);
        _hub.RemoveAll();
        Assert.True(first.IsClosed && second.IsClosed);
        Assert.Empty(_hub.Sessions);
        Assert.False(_demand.Active("sensors") || _demand.Active("storage"));
        Assert.False(_hub.Remove(second)); // a removal that arrives later finds nothing
        Assert.Equal(RemoteCloseCodes.Shutdown, await first.Closed.WaitAsync(TimeSpan.FromSeconds(2)));
        Assert.Equal(RemoteCloseCodes.Shutdown, await second.Closed.WaitAsync(TimeSpan.FromSeconds(2)));
        Assert.Contains(secondLink.Log, l => l.Contains("\"bye\"", StringComparison.Ordinal) && l.Contains("\"stopped\"", StringComparison.Ordinal));
        // The first close counts: the session that was told "update" keeps that.
        Assert.Contains(firstLink.Log, l => l.Contains("\"update\"", StringComparison.Ordinal));
        Assert.DoesNotContain(firstLink.Log, l => l.Contains("\"stopped\"", StringComparison.Ordinal));
    }

    [Fact]
    public async Task After_an_allowed_pairing_the_status_goes_out_again_once_the_device_is_stored()
    {
        // The server stores the device only after the PC's answer: the status follows once the list has it.
        var controller = Controller();
        var seen = new List<int>();
        controller.Changed += () => { lock (seen) seen.Add(_devices.All.Count); };
        controller.PairingConfirmed();
        await Task.Delay(150);
        Pair("dev-NEWDEVICEAAAAAAAAAAAA");
        await Eventually(() => { lock (seen) return seen.Contains(1); }, "status with the stored device");
        lock (seen) Assert.Equal(0, seen[0]); // the first one went out before (the hint about a new address is answered)
    }

    [Fact]
    public async Task The_lazy_server_never_holds_up_the_status_while_it_is_built()
    {
        // Building the server (phone page read and compressed) happens on the first start; the status on the UI thread
        // reads Listening/Binding meanwhile and must not wait for it.
        using var building = new ManualResetEventSlim();
        using var release = new ManualResetEventSlim();
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => true);
        var lazy = new LazyRemoteServer(() =>
        {
            building.Set();
            release.Wait(TimeSpan.FromSeconds(10));
            return new RemoteServer(_hub, RemoteCommandTable.Build(host, () => _profile, new RemoteHostHooks
            {
                Snapshot = () => [], ImageBase = caller => ((RemoteSession)caller).ImageBase,
                Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            }), _devices, step => step(), RemoteStatic.Empty, new RemotePictures(new RemotePictures.Sources()));
        });
        // The test PC may have no private LAN address: the first start here is the USB mode's loopback listener.
        var start = Task.Run(() => lazy.StartLoopbackAsync(0));
        Assert.True(building.Wait(TimeSpan.FromSeconds(5)));
        var watch = Stopwatch.StartNew();
        Assert.False(lazy.Listening);
        Assert.Null(lazy.Binding);
        Assert.Null(lazy.LoopbackBinding);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(1), "the status waited for the build");
        release.Set();
        try { Assert.Equal(RemoteStartResult.Ok, await start); }
        finally { await lazy.StopLoopbackAsync("stopped"); }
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
        var session = Connect(Pair("dev-AAAAAAAAAAAAAAAAAAAA") with { Scopes = RemoteScopes.Default | RemoteScopes.Calendar }, link);
        // Worked out when the session joined, kept on it for its projection.
        Assert.Equal(["light.hall"], session.HaEntities!.Order());
        JsonArray Controls(params string[] ids) => [.. ids.Select(id => (JsonNode)new JsonObject { ["id"] = id, ["domain"] = id[..id.IndexOf('.')], ["state"] = "on", ["name"] = id })];
        JsonObject State(string time) => new() { ["time"] = time, ["haControls"] = Controls("light.hall", "switch.desk", "calendar.home") };

        _hub.PublishState(State("a"));
        await Eventually(() => link.Events("snapshot").Count == 1, "snapshot");
        Assert.Equal(["light.hall", "calendar.home"], Ids(link.Events("snapshot")[0]["data"]!["haControls"]!));

        _hub.PublishPatch(new JsonObject { ["haControls"] = Controls("switch.desk", "light.hall") });
        await Eventually(() => link.Events("patch").Count == 1, "patch");
        Assert.Equal(["light.hall"], Ids(link.Events("patch")[0]["data"]!["haControls"]!));

        // The PC saves a dashboard that shows the desk switch too: the next update carries it.
        _profile = JsonNode.Parse("""
            { "version": 1, "layouts": { "standard": [ { "id": "p1", "name": "Start", "widgets": [
              { "id": "w1", "kind": "home", "x": 0, "y": 0, "w": 4, "h": 3, "config": { "haEntities": ["light.hall", "switch.desk"] } } ] } ] },
              "deviceLayouts": [ { "id": "b", "name": "Nur Schalter", "form": "phone", "mode": "auto", "hidden": ["w1"] } ] }
            """);
        _hub.PublishProfile(_profile);
        Assert.Equal(["light.hall", "switch.desk"], session.HaEntities!.Order());
        _hub.PublishState(State("b"));
        await Eventually(() => link.Events("delta").Count == 1, "delta with the new entity");
        Assert.Equal(["light.hall", "switch.desk", "calendar.home"], Ids(link.Events("delta")[0]["data"]!["haControls"]!));

        // Another layout that hides the widget: nothing but the calendars.
        _hub.Reassign("dev-AAAAAAAAAAAAAAAAAAAA", "b");
        Assert.Empty(session.HaEntities!);
        _hub.PublishState(State("c"));
        await Eventually(() => link.Events("delta").Count == 2, "delta after the new layout");
        Assert.Equal(["calendar.home"], Ids(link.Events("delta")[1]["data"]!["haControls"]!));

        static string[] Ids(JsonNode controls) => [.. controls.AsArray().Select(c => c!["id"]!.GetValue<string>())];
    }

    /* ---------------- the real server behind the lazy seam (loopback smoke test) ---------------- */

    [Fact]
    public async Task The_real_server_starts_lazily_serves_the_page_and_sends_the_challenge()
    {
        var root = Path.Combine(_folder, "wwwroot");
        Directory.CreateDirectory(root);
        File.WriteAllText(Path.Combine(root, "remote.html"), "<!doctype html><html><head><title>EmberDeck</title></head><body></body></html>");
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => true);
        var built = 0;
        var lazy = new LazyRemoteServer(() =>
        {
            built++;
            return new RemoteServer(_hub, RemoteCommandTable.Build(host, () => _profile, new RemoteHostHooks
            {
                Snapshot = () => [], ImageBase = caller => ((RemoteSession)caller).ImageBase,
                Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            }), _devices, step => step(), RemoteStatic.Load(root), new RemotePictures(new RemotePictures.Sources()));
        });

        // Status, stop and listening never build it (a PC that only uses the panel never pays for it).
        Assert.False(lazy.Listening);
        Assert.Null(lazy.Binding);
        Assert.Null(lazy.LoopbackBinding);
        await lazy.StopAsync("stopped");
        await lazy.StopLoopbackAsync("stopped");
        Assert.Equal(0, built);

        // The loopback listener (the test PC may have no private LAN address).
        Assert.Equal(RemoteStartResult.Ok, await lazy.StartLoopbackAsync(0));
        Assert.Equal(1, built);
        try
        {
            var hostName = "127.0.0.1:" + lazy.LoopbackBinding!.Port;
            using (var http = new HttpClient())
            {
                using var request = new HttpRequestMessage(HttpMethod.Get, "http://" + hostName + "/");
                using var page = await http.SendAsync(request);
                Assert.Equal(HttpStatusCode.OK, page.StatusCode);
                Assert.Contains("<title>EmberDeck</title>", await page.Content.ReadAsStringAsync(), StringComparison.Ordinal);
                Assert.Contains("frame-ancestors 'none'", string.Join(";", page.Headers.GetValues("Content-Security-Policy")), StringComparison.Ordinal);
                Assert.Equal("nosniff", page.Headers.GetValues("X-Content-Type-Options").Single());
                Assert.False(page.Headers.Contains("Server"));
            }

            using var socket = new System.Net.WebSockets.ClientWebSocket();
            socket.Options.SetRequestHeader("Origin", "http://" + hostName);
            await socket.ConnectAsync(new Uri("ws://" + hostName + "/ws"), CancellationToken.None);
            var buffer = new byte[4096];
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            var received = await socket.ReceiveAsync(buffer, timeout.Token);
            var challenge = JsonNode.Parse(System.Text.Encoding.UTF8.GetString(buffer, 0, received.Count))!;
            Assert.Equal("challenge", challenge["t"]!.GetValue<string>());
            Assert.Equal(1, challenge["v"]!.GetValue<int>());
            Assert.False(string.IsNullOrEmpty(challenge["nonceS"]!.GetValue<string>()));
        }
        finally { await lazy.StopLoopbackAsync("stopped"); }
        Assert.Null(lazy.LoopbackBinding);
        Assert.Equal(1, built);
    }

    /* ---------------- diagnosis (2.3) ---------------- */

    [Fact]
    public async Task Diagnose_runs_the_checks_and_raises_the_status()
    {
        var controller = Controller();
        await controller.Start();
        Assert.Empty(controller.Status().Diagnostics!.Checks);
        Assert.Null(controller.Status().Diagnostics!.LastRun);
        var changes = 0;
        controller.Changed += () => Interlocked.Increment(ref changes);
        // Without run: only the status.
        Assert.False(controller.Diagnose(false).Diagnostics!.Running);
        Assert.Null(controller.DiagnosisRun);
        var started = controller.Diagnose(true);
        Assert.Equal(RemoteCheckIds.All.Count, started.Diagnostics!.Checks.Length);
        if (controller.DiagnosisRun is { } run) await run;
        var done = controller.Status().Diagnostics!;
        Assert.False(done.Running);
        Assert.Equal(_clock, done.LastRun);
        Assert.Equal(RemoteCheckIds.All, done.Checks.Select(c => c.Id));
        Assert.Equal(RemoteCheckStates.Ok, done.Checks.Single(c => c.Id == RemoteCheckIds.ListenerLan).State);
        Assert.Equal(RemoteCheckStates.Ok, done.Checks.Single(c => c.Id == RemoteCheckIds.NetworkProfile).State);
        Assert.Equal(RemoteCheckCodes.Off, done.Checks.Single(c => c.Id == RemoteCheckIds.UsbAdb).Code);
        // The start at once, the rest bundled after the quiet time (RaiseThrottle).
        await Eventually(() => Volatile.Read(ref changes) >= 2, "the run's start and end raised");
        // A fake server without refusals: every count is zero.
        Assert.Equal(0, done.Refusals.Total);
        Assert.Equal(RemoteRefusalCodes.All.Count, done.Refusals.Counts.Count);
    }

    /// <summary>Review N7: a run's changes (start, every check, end) go out bundled – the first at once, the rest together
    /// after the quiet time – so the host builds the status with the adapter list on its UI thread a few times, not
    /// fifteen. Signal never waits.</summary>
    [Fact]
    public async Task A_burst_of_changes_is_raised_at_once_and_once_more_after_the_quiet_time()
    {
        var raised = 0;
        var throttle = new RaiseThrottle(TimeSpan.FromMilliseconds(300), () => Interlocked.Increment(ref raised));
        for (var i = 0; i < 50; i++) throttle.Signal();
        Assert.Equal(1, Volatile.Read(ref raised));
        await Eventually(() => Volatile.Read(ref raised) == 2, "the bundled rest");
        await Task.Delay(700);
        Assert.Equal(2, Volatile.Read(ref raised));
        // A single change later: raised at once, nothing after it.
        throttle.Signal();
        Assert.Equal(3, Volatile.Read(ref raised));
        await Task.Delay(700);
        Assert.Equal(3, Volatile.Read(ref raised));
    }

    /// <summary>Review N2 and N3: a report that was on its way while its device was removed never reaches the status or a
    /// check; the reports are newest first by their time, not by their arrival.</summary>
    [Fact]
    public async Task Phone_reports_of_a_device_removed_meanwhile_are_dropped_and_ordered_by_time()
    {
        var controller = Controller();
        await controller.Start();
        const string gone = "dev-AAAAAAAAAAAAAAAAAAAA", kept = "dev-BBBBBBBBBBBBBBBBBBBB";
        Pair(gone);
        Pair(kept);
        controller.PhoneReported(new RemotePhoneReport(kept, null, RemotePhoneStages.Ready, "lan", _clock));
        // Kept on the phone and sent after its next sign-in with its age: older than the "ready" that came first.
        controller.PhoneReported(new RemotePhoneReport(kept, "E-LOAD-TIMEOUT", RemotePhoneStages.Load, "lan", _clock - TimeSpan.FromMinutes(3)));
        Assert.Equal(new string?[] { null, "E-LOAD-TIMEOUT" }, controller.Status().Diagnostics!.Phone.Select(p => p.Code));
        // The race: looked up before the removal, added after the device's reports were forgotten (here the device leaves
        // the list without the controller).
        controller.PhoneReported(new RemotePhoneReport(gone, "E-BOOT-ERROR", RemotePhoneStages.Boot, "lan", _clock));
        _devices.Remove(gone);
        Assert.DoesNotContain(controller.Status().Diagnostics!.Phone, p => p.DeviceId == gone);
        controller.Diagnose(true);
        if (controller.DiagnosisRun is { } run) await run;
        // Only the kept device's reports count: an error just now, then "ready" – a warning with its code, never the
        // removed device's E-BOOT-ERROR.
        var boot = controller.Status().Diagnostics!.Checks.Single(c => c.Id == RemoteCheckIds.PhoneBoot);
        Assert.Equal((RemoteCheckStates.Warn, "E-LOAD-TIMEOUT"), (boot.State, boot.Params![RemoteCheckParams.BootCode]));
    }

    [Fact]
    public void Phone_reports_only_of_paired_devices_and_gone_with_the_device()
    {
        var controller = Controller();
        const string id = "dev-AAAAAAAAAAAAAAAAAAAA";
        Pair(id);
        controller.PhoneReported(new RemotePhoneReport("dev-BBBBBBBBBBBBBBBBBBBB", "E-BOOT-ERROR", RemotePhoneStages.Boot, "lan", T0));
        Assert.Empty(controller.Status().Diagnostics!.Phone);
        controller.PhoneReported(new RemotePhoneReport(id, "E-INIT-TIMEOUT", RemotePhoneStages.Init, "lan", T0));
        Assert.Equal("E-INIT-TIMEOUT", Assert.Single(controller.Status().Diagnostics!.Phone).Code);
        controller.RemoveDevice(id);
        Assert.Empty(controller.Status().Diagnostics!.Phone);
    }

    private static JsonObject Diag(string json) => JsonNode.Parse(json)!.AsObject();

    [Fact]
    public void Diag_frame_of_a_session_reaches_the_diagnosis()
    {
        var controller = Controller();
        var session = Connect(Pair("dev-AAAAAAAAAAAAAAAAAAAA"), new Link());
        session.Now = () => _clock;
        Assert.True(session.HandleControl(Diag("""{"t":"diag","stage":"init","code":"E-INIT-TIMEOUT","ago":30}""")));
        var report = Assert.Single(controller.Status().Diagnostics!.Phone);
        Assert.Equal("dev-AAAAAAAAAAAAAAAAAAAA", report.DeviceId);
        Assert.Equal("E-INIT-TIMEOUT", report.Code);
        Assert.Equal(RemotePhoneStages.Init, report.Stage);
        Assert.Equal("lan", report.Listener);
        Assert.Equal(_clock - TimeSpan.FromSeconds(30), report.At);
        // The check phone-boot reads it.
        var check = RemoteChecks.PhoneBoot(new RemoteCheckContext(controller.Status(), null, [report], _network, _firewall, Exe, false, _clock));
        Assert.Equal(RemoteCheckCodes.PhoneError, check.Code);
        Assert.Equal("E-INIT-TIMEOUT", check.Params![RemoteCheckParams.BootCode]);
    }

    [Fact]
    public void Diag_frames_that_are_not_a_report_are_dropped()
    {
        var controller = Controller();
        var session = Connect(Pair("dev-AAAAAAAAAAAAAAAAAAAA"), new Link());
        foreach (var bad in new[]
        {
            """{"t":"diag","stage":"init","code":"E-WHATEVER"}""",
            """{"t":"diag","stage":"fly","code":null}""",
            """{"t":"diag","stage":"ready","code":"E-INIT-TIMEOUT"}""",
            """{"t":"diag","stage":"boot","code":"E-BOOT-ERROR","ago":-1}""",
            """{"t":"diag","stage":"boot","code":"E-BOOT-ERROR","ago":999999999}""",
            """{"t":"diag","stage":"boot","code":"E-BOOT-ERROR","ago":"5"}""",
            """{"t":"diag","stage":"boot","code":42}""",
        })
            Assert.True(session.HandleControl(Diag(bad)));
        Assert.Empty(controller.Status().Diagnostics!.Phone);
        // Extra fields are never kept; the device is always the session's own, whatever the frame says.
        session.HandleControl(Diag("""{"t":"diag","stage":"ready","code":null,"deviceId":"dev-BBBBBBBBBBBBBBBBBBBB","url":"http://x"}"""));
        Assert.Equal("dev-AAAAAAAAAAAAAAAAAAAA", Assert.Single(controller.Status().Diagnostics!.Phone).DeviceId);
    }

    [Fact]
    public void Diag_frames_are_capped_per_session()
    {
        var controller = Controller();
        var device = Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        var session = Connect(device, new Link());
        for (var i = 0; i < RemoteSession.MaxPhoneReports + 5; i++)
            session.HandleControl(Diag("""{"t":"diag","stage":"link","code":null}"""));
        Assert.Equal(RemoteSession.MaxPhoneReports, controller.Status().Diagnostics!.Phone.Length);
        // A new session of the device starts its own count.
        var again = Connect(device, new Link());
        again.HandleControl(Diag("""{"t":"diag","stage":"ready"}"""));
        Assert.Equal(RemoteSession.MaxPhoneReports + 1, controller.Status().Diagnostics!.Phone.Length);
    }

    [Fact]
    public async Task Diag_frame_of_a_removed_device_or_closed_session_is_ignored()
    {
        var controller = Controller();
        var device = Pair("dev-AAAAAAAAAAAAAAAAAAAA");
        var session = Connect(device, new Link());
        controller.RemoveDevice(device.Id);
        // The frame raced the removal: the device is no longer in the list.
        session.HandleControl(Diag("""{"t":"diag","stage":"boot","code":"E-BOOT-ERROR"}"""));
        Assert.Empty(controller.Status().Diagnostics!.Phone);

        var other = Connect(Pair("dev-BBBBBBBBBBBBBBBBBBBB"), new Link());
        other.Close(RemoteSession.Normal);
        await other.Closed.WaitAsync(StopWithin);
        other.HandleControl(Diag("""{"t":"diag","stage":"boot","code":"E-BOOT-ERROR"}"""));
        Assert.Empty(controller.Status().Diagnostics!.Phone);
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

    private sealed class FakeServer(List<string> order) : IRemoteServer
    {
        private readonly object _gate = new();
        private readonly List<RemoteBinding> _starts = [];
        private readonly List<string> _stops = [];
        private readonly List<int> _loopbackStarts = [];
        private readonly List<string> _loopbackStops = [];
        public RemoteStartResult Next { get; set; } = RemoteStartResult.Ok;
        public RemoteStartResult NextLoopback { get; set; } = RemoteStartResult.Ok;
        public List<RemoteBinding> Starts { get { lock (_gate) return [.. _starts]; } }
        public List<string> Stops { get { lock (_gate) return [.. _stops]; } }
        public List<int> LoopbackStarts { get { lock (_gate) return [.. _loopbackStarts]; } }
        public List<string> LoopbackStops { get { lock (_gate) return [.. _loopbackStops]; } }
        public bool Listening { get; private set; }
        public RemoteBinding? Binding { get; private set; }
        public RemoteBinding? LoopbackBinding { get; private set; }
        public RemotePairing Pairing { get; } = new();
        public event Action<string>? SessionOpened;

        public Task<RemoteStartResult> StartLoopbackAsync(int port)
        {
            lock (_gate)
            {
                if (LoopbackBinding != null) throw new InvalidOperationException("already listening on loopback");
                _loopbackStarts.Add(port);
                if (NextLoopback == RemoteStartResult.Ok) LoopbackBinding = new RemoteBinding(IPAddress.Loopback, port, true);
                lock (order) order.Add("loopback-start");
            }
            return Task.FromResult(NextLoopback);
        }

        public Task ByeLoopbackAsync(string reason)
        {
            Assert.True(RemoteHub.StopReasons.Contains(reason), reason);
            if (LoopbackBinding == null) return Task.CompletedTask;
            lock (order) order.Add("loopback-bye");
            return Task.CompletedTask;
        }

        public Task StopLoopbackAsync(string reason)
        {
            Assert.True(RemoteHub.StopReasons.Contains(reason), reason);
            lock (_gate) { _loopbackStops.Add(reason); LoopbackBinding = null; }
            lock (order) order.Add("loopback-stop");
            return Task.CompletedTask;
        }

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

        /// <summary>Holds the LAN stop until it completes (a slow stop when EmberDeck closes).</summary>
        public Task StopHeld { get; set; } = Task.CompletedTask;

        public async Task StopAsync(string reason)
        {
            Assert.True(RemoteHub.StopReasons.Contains(reason), reason);
            await StopHeld;
            lock (_gate) { _stops.Add(reason); Listening = false; Binding = null; }
            lock (order) order.Add("lan-stop");
        }

        public void Open(string name) => SessionOpened?.Invoke(name);

        public event Action<RemoteRefusal>? Refused;
        public event Action<RemoteDocumentServed>? DocumentServed;
        /// <summary>A refusal as the real server announces it (code, route class, listener).</summary>
        public void Refuse(string code, string route, bool loopback) => Refused?.Invoke(new RemoteRefusal(code, route, loopback, T0));
        /// <summary>The page went out with 200 on a listener.</summary>
        public void Serve(bool loopback) => DocumentServed?.Invoke(new RemoteDocumentServed(loopback, T0));
    }

    /// <summary>The controller's waits on a fake clock: each asked time is recorded; <see cref="EndAll"/> lets the running
    /// ones end, a cancelled one ends as cancelled.</summary>
    private sealed class FakeWaits
    {
        private readonly object _gate = new();
        private readonly List<TimeSpan> _asked = [];
        private readonly List<TaskCompletionSource> _running = [];
        public List<TimeSpan> Asked { get { lock (_gate) return [.. _asked]; } }

        public Task Wait(TimeSpan span, CancellationToken cancel)
        {
            var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            cancel.Register(() => done.TrySetCanceled(cancel));
            lock (_gate) { _asked.Add(span); _running.Add(done); }
            return done.Task;
        }

        public void EndAll()
        {
            List<TaskCompletionSource> running;
            lock (_gate) { running = [.. _running]; _running.Clear(); }
            foreach (var done in running) done.TrySetResult();
        }
    }

    /// <summary>The adb side of the USB mode: records its port, choice, checks, starts and stops.</summary>
    private sealed class FakeUsb(int port, AdbChoice? choice, List<string> order) : IUsbBridge
    {
        public int Port { get; } = port;
        public AdbChoice? Choice { get; } = choice;
        public UsbStatus Status { get; set; } = new("ok", "path", [], false);
        public bool Running { get; private set; }
        public int Checks, Starts, Stops;
        public event Action? Changed;
        public void Check() => Interlocked.Increment(ref Checks);
        /// <summary>When set, Start waits for it (a turn that is still running).</summary>
        public ManualResetEventSlim? Hold;
        public void Start()
        {
            Interlocked.Increment(ref Starts);
            Hold?.Wait(StopWithin);
            Running = true;
            lock (order) order.Add("bridge-start");
        }
        public Task StopAsync()
        {
            Interlocked.Increment(ref Stops);
            Running = false;
            lock (order) order.Add("bridge-stop");
            return Task.CompletedTask;
        }
        public void Raise() => Changed?.Invoke();
        /// <summary>What adb was asked to open, per serial; <see cref="Opens"/> decides whether the phone opened it.</summary>
        public readonly List<(string Serial, string Url)> Opened = [];
        public bool Opens = true;
        /// <summary>Runs while "am start" runs (the browser may ask for the page before it returns).</summary>
        public Action? DuringOpen;
        /// <summary>When set, "am start" throws it (adb gone mid-call).</summary>
        public Exception? Throws;
        public Task<bool> OpenAsync(string serial, string url)
        {
            lock (Opened) Opened.Add((serial, url));
            DuringOpen?.Invoke();
            if (Throws != null) throw Throws;
            return Task.FromResult(Opens);
        }
        public int Verifies;
        public void VerifySoon() => Interlocked.Increment(ref Verifies);
        /// <summary>The EmberDeck app this side looks after (a real AndroidApp over a recording fake call).</summary>
        public AndroidApp? App { get; set; }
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

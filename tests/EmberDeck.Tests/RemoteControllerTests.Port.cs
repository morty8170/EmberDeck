using System.Net;
using System.Net.Sockets;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

// The port of the server is taken or reserved (RemoteController.Port.cs): with no paired device another one is simply used;
// a paired device knows only this address and a typed port is a choice, so those are never changed without a click.
public sealed partial class RemoteControllerTests
{
    private const string Phone = "dev-AAAAAAAAAAAAAAAAAAAA";
    private const int Default = RemoteConfig.DefaultPort;

    /// <summary>What the last two status lines need: listening or why not, the port, and who holds it.</summary>
    private (bool Listening, string? Reason, int Port) Now() => _controller!.Status() is var s ? (s.Listening, s.Reason, s.Port) : default;

    [Fact]
    public async Task With_no_paired_device_a_taken_port_gives_way_to_the_next_free_one()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        ports.Reserve(Default + 1);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.Equal((true, null, Default + 2), Now());
        // One port for every way, and it is kept.
        Assert.Equal([Default + 2], _server.Starts.Select(b => b.Port));
        Assert.Equal([Default + 2], _server.LoopbackStarts);
        Assert.Equal(Default + 2, LastBridge.Port);
        Assert.True(LastBridge.Running);
        var saved = RemoteConfig.Load(ConfigPath);
        Assert.Equal((Default + 2, false), (saved.Port, saved.PortChosen));
        // Nothing waits, nobody is asked.
        Assert.Empty(_waits.Asked);
        Assert.Null(controller.Status().PortHolder);
        // The same one the next time, also when the first one is free again.
        ports.Free(Default);
        await controller.Restart();
        Assert.Equal((true, null, Default + 2), Now());
    }

    [Fact]
    public async Task Switched_on_by_hand_it_gives_way_too()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller(RemoteUsage.Panel, enabled: false);
        await controller.Start();
        Assert.Equal(Default, RemoteConfig.Load(ConfigPath).Port); // switched off nothing is looked at
        await controller.ApplyUsage(RemoteUsage.Devices);
        Assert.Equal((true, null, Default + 1), Now());
    }

    /// <summary>The rule names the port: nobody is asked to allow one EmberDeck cannot have.</summary>
    [Fact]
    public async Task The_firewall_is_asked_for_the_free_port()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        _firewall.Rule = false;
        var controller = Controller();
        await controller.Start();
        Assert.Equal((false, RemoteReasons.NoFirewallRule, Default + 1), Now());
        Assert.Empty(_firewall.Added);
        await controller.AddFirewallRule();
        Assert.Equal([(Default + 1, Exe, false)], _firewall.Added);
        Assert.Equal((true, null, Default + 1), Now());
    }

    [Fact]
    public async Task With_a_paired_device_the_port_stays_and_the_status_says_who_has_it()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts { Who = new RemotePortHolder(true, null) };
        ports.Take(Default);
        _firewall.Rule = false; // the port is said first: the rule would not help
        var controller = Controller();
        await controller.Start();
        // First it only waits a moment: an EmberDeck that is just closing gives the port back.
        Assert.Equal((false, null, Default), Now());
        Assert.Equal([RemoteController.PortSoon], _waits.Asked);
        _waits.EndAll();
        await Eventually(() => Now().Reason == RemoteReasons.PortInUse, "the reason is said");
        Assert.Equal(new RemotePortHolder(true, null), controller.Status().PortHolder);
        Assert.Equal((Default, false), (RemoteConfig.Load(ConfigPath).Port, RemoteConfig.Load(ConfigPath).PortChosen));
        Assert.Empty(_server.Starts);
        // It goes on by itself once the port is free.
        await Eventually(() => _waits.Asked.Count == 2, "the next look");
        Assert.Equal(RemoteController.PortLater, _waits.Asked[1]);
        ports.Free(Default);
        _firewall.Rule = true;
        _waits.EndAll();
        await Eventually(() => Now().Listening, "start on the same port");
        Assert.Equal((true, null, Default), Now());
        Assert.Null(controller.Status().PortHolder);
    }

    [Fact]
    public async Task An_emberdeck_that_is_just_closing_is_never_mentioned()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller();
        var said = new List<string?>();
        controller.Changed += () => { lock (said) said.Add(controller.Status().Reason); };
        await controller.Start();
        ports.Free(Default);
        _waits.EndAll();
        await Eventually(() => Now().Listening, "start on the same port");
        lock (said) Assert.DoesNotContain(RemoteReasons.PortInUse, said);
    }

    /// <summary>A list that cannot be read may hold devices: none of them is cut off on a guess.</summary>
    [Fact]
    public async Task A_device_list_that_cannot_be_read_counts_as_paired()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        Pair(Phone);
        var controller = Controller();
        File.WriteAllText(Path.Combine(_folder, RemoteDeviceStore.FileName), "not a list");
        await controller.Start();
        Assert.Equal(Default, RemoteConfig.Load(ConfigPath).Port);
    }

    [Fact]
    public async Task A_typed_port_is_a_choice_and_only_said_to_be_taken()
    {
        var ports = _ports = new FakePorts { Who = new RemotePortHolder(false, "Beispiel") };
        ports.Take(47900);
        ports.Reserve(47901);
        var controller = Controller();
        await controller.Start();
        // Typed just now: the answer comes at once.
        await controller.Configure(47900, false, null, null, null);
        Assert.Equal((false, RemoteReasons.PortInUse, 47900), Now());
        Assert.Equal("Beispiel", controller.Status().PortHolder!.Name);
        Assert.True(RemoteConfig.Load(ConfigPath).PortChosen);
        await controller.Configure(47901, false, null, null, null);
        Assert.Equal((false, RemoteReasons.PortReserved, 47901), Now());
        // Also at the next start.
        controller.Dispose();
        var next = new RemoteController(_server, _hub, _devices, _network, _firewall, Exe, false, ConfigPath, () => _clock, delay: _waits.Wait, checks: FakeProbes.Checks(), ports: ports);
        _controller = next;
        await next.Start();
        Assert.Equal(47901, next.Status().Port);
        Assert.False(next.Status().Listening);
        // The button takes a free one; from then on EmberDeck may choose by itself again.
        await next.TakeFreePort();
        Assert.Equal((true, null, Default), Now());
        Assert.False(RemoteConfig.Load(ConfigPath).PortChosen);
    }

    [Fact]
    public async Task The_button_takes_a_free_port_with_paired_devices_too_and_keeps_them_in_the_list()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        await controller.TakeFreePort();
        Assert.Equal((true, null, Default + 1), Now());
        Assert.Equal([Default + 1], _server.LoopbackStarts);
        Assert.Single(controller.Status().Devices);
    }

    [Fact]
    public async Task The_button_leaves_a_port_alone_that_is_free_again()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller();
        await controller.Start();
        ports.Free(Default);
        await controller.TakeFreePort();
        Assert.Equal((true, null, Default), Now());
    }

    [Fact]
    public async Task Without_any_free_port_near_it_windows_gives_one()
    {
        var ports = _ports = new FakePorts { Gives = new([51000, 51001]) };
        for (var port = Default; port < Default + 50; port++) ports.Take(port);
        ports.Take(51000, IPAddress.Loopback); // free at home, taken on 127.0.0.1: every way needs it
        var controller = Controller();
        await controller.Start();
        Assert.Equal((true, null, 51001), Now());

        // None at all: said, not guessed, and the button says it as well.
        ports.Take(51001);
        await controller.Restart();
        Assert.False(controller.Status().Listening);
        await Assert.ThrowsAsync<InvalidOperationException>(controller.TakeFreePort);
        Assert.Equal((false, RemoteReasons.PortInUse, 51001), Now());
    }

    /// <summary>Every way uses one port: when only the cable's is taken, the home network moves with it.</summary>
    [Fact]
    public async Task One_taken_way_moves_all_of_them()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default, IPAddress.Loopback);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.Equal(Default + 1, _server.Binding!.Port);
        Assert.Equal(Default + 1, _server.LoopbackBinding!.Port);
        // Never adb with a rule to another program's port.
        Assert.All(_bridges, b => Assert.True(b.Port == Default + 1 || b.Starts == 0));

        // With a paired device the home network goes on, and the cable says why it does not.
        await controller.StopAsync("stopped");
        Pair(Phone);
        ports.Take(Default + 1, IPAddress.Loopback);
        await controller.Restart();
        Assert.Equal((true, null, Default + 1), Now());
        _waits.EndAll();
        await Eventually(() => controller.Status().Usb!.Reason == RemoteReasons.PortInUse, "the cable's reason");
        Assert.True(controller.Status().Listening);
    }

    [Fact]
    public async Task A_network_that_comes_later_with_the_port_taken_moves_them_as_well()
    {
        _network.Clear();
        var ports = _ports = new FakePorts();
        ports.Take(Default, Home);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.Equal(Default, _server.LoopbackBinding!.Port);
        _network.Add("{eth}", "Ethernet", Home, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => _server.Binding?.Port == Default + 1 && _server.LoopbackBinding?.Port == Default + 1, "both on the next port");
    }

    [Fact]
    public async Task When_the_last_device_is_removed_the_port_may_change_again()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller();
        await controller.Start();
        controller.RemoveDevice(Phone);
        _waits.EndAll();
        await Eventually(() => Now().Listening, "start on another port");
        Assert.Equal((true, null, Default + 1), Now());
    }

    [Fact]
    public async Task Switched_off_nothing_looks_any_more()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller();
        await controller.Start();
        await controller.SetEnabled(false);
        Assert.Equal((false, RemoteReasons.Off, Default), Now());
        _waits.EndAll();
        await Task.Delay(50);
        Assert.Single(_waits.Asked);
    }

    /* ---------------- the ports of this PC ---------------- */

    [Fact]
    public void A_port_another_program_listens_on_is_taken_and_has_a_holder()
    {
        var ports = new RemotePorts();
        using var other = new TcpListener(IPAddress.Loopback, 0) { ExclusiveAddressUse = true };
        other.Start();
        var port = ((IPEndPoint)other.LocalEndpoint).Port;
        Assert.NotNull(ports.Taken(IPAddress.Loopback, port));
        var holder = ports.Holder(port, own: 0);
        Assert.NotNull(holder);
        Assert.False(holder.EmberDeck);
        Assert.False(string.IsNullOrWhiteSpace(holder.Name));
        // EmberDeck's own listener on another way is not the one that is in the way.
        Assert.Null(ports.Holder(port));
        other.Stop();
        Assert.Null(ports.Taken(IPAddress.Loopback, port));
        Assert.Null(ports.Holder(port, own: 0));
    }

    [Fact]
    public void Looking_at_a_port_keeps_nothing()
    {
        var ports = new RemotePorts();
        var port = ports.Given();
        Assert.True(RemoteConfig.ValidPort(port));
        for (var i = 0; i < 3; i++) Assert.Null(ports.Taken(IPAddress.Loopback, port));
        // An address this PC does not have says nothing about the port.
        Assert.Null(ports.Taken(new IPAddress([192, 0, 2, 1]), port));
    }

    private FakePorts? _ports;

    /// <summary>The ports of a PC: taken everywhere or at one address, reserved, and those Windows gives (then none EmberDeck may use).</summary>
    private sealed class FakePorts : IRemotePorts
    {
        private readonly object _gate = new();
        private readonly Dictionary<(int, IPAddress?), string> _held = [];
        public Queue<int> Gives { get; init; } = new();
        public RemotePortHolder? Who { get; init; }
        public void Take(int port, IPAddress? at = null) { lock (_gate) _held[(port, at)] = RemoteReasons.PortInUse; }
        public void Reserve(int port) { lock (_gate) _held[(port, null)] = RemoteReasons.PortReserved; }
        public void Free(int port) { lock (_gate) foreach (var key in _held.Keys.Where(k => k.Item1 == port).ToList()) _held.Remove(key); }
        public string? Taken(IPAddress address, int port) { lock (_gate) return _held.GetValueOrDefault((port, null)) ?? _held.GetValueOrDefault((port, address)); }
        public int Given() { lock (_gate) return Gives.TryDequeue(out var port) ? port : 1; }
        public RemotePortHolder? Holder(int port) => Who;
    }
}

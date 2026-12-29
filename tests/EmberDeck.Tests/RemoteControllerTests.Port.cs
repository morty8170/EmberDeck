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
    }

    /// <summary>The installer's firewall rule is for the usual port: one clash must not cost it for good. As long as nobody is
    /// paired nobody knows another one.</summary>
    [Fact]
    public async Task Until_a_device_is_paired_every_start_prefers_the_usual_port_again()
    {
        var ports = _ports = new FakePorts();
        _firewall.Ports = [Default];
        ports.Take(Default);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.Equal((false, RemoteReasons.NoFirewallRule, Default + 1), Now());
        ports.Free(Default);
        await controller.StopAsync("stopped");
        await controller.Restart();
        Assert.Equal((true, null, Default), Now());
        Assert.Equal(Default, _server.LoopbackBinding!.Port);
        Assert.Equal(Default, RemoteConfig.Load(ConfigPath).Port);
    }

    /// <summary>Going back must cost nothing: who has allowed the other port already does not have to say yes to Windows again.</summary>
    [Theory]
    [InlineData(false, 1)] // allowed for the port in use alone: it stays
    [InlineData(true, 0)] // for the usual one as well (the installer's rule): back to that
    public async Task A_port_that_was_allowed_is_not_given_up_for_one_that_was_not(bool usualAllowed, int stays)
    {
        var ports = _ports = new FakePorts();
        _firewall.Ports = usualAllowed ? [Default] : [];
        ports.Take(Default);
        var controller = Controller();
        await controller.Start();
        await controller.AddFirewallRule();
        Assert.Equal((true, null, Default + 1), Now());
        ports.Free(Default);
        await controller.StopAsync("stopped");
        await controller.Restart();
        Assert.Equal((true, null, Default + stays), Now());
        Assert.Single(_firewall.Added);
    }

    [Fact]
    public async Task A_paired_device_keeps_the_port_it_knows_at_every_start()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller();
        await controller.Start();
        Pair(Phone);
        ports.Free(Default);
        await controller.StopAsync("stopped");
        await controller.Restart();
        Assert.Equal((true, null, Default + 1), Now());
    }

    /// <summary>The way home was allowed for the port in use a moment ago: it is not given up in the middle of a run.</summary>
    [Fact]
    public async Task Allowing_the_firewall_does_not_change_the_port()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        _firewall.Rule = false;
        var controller = Controller();
        await controller.Start();
        ports.Free(Default);
        await controller.AddFirewallRule();
        Assert.Equal([(Default + 1, Exe, false)], _firewall.Added);
        Assert.Equal((true, null, Default + 1), Now());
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
        Assert.Equal("unknown", controller.Status().Firewall);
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

    /// <summary>Another EmberDeck that has the port for its cable alone: the home network works, so nothing of it is given up. The
    /// cable says why it does not work and goes on by itself.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_clash_on_the_cable_alone_never_moves_the_port(bool paired)
    {
        if (paired) Pair(Phone);
        var ports = _ports = new FakePorts();
        _firewall.Ports = [Default];
        ports.Take(Default, IPAddress.Loopback);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.Equal((true, null, Default), Now());
        // Never adb with a rule to another program's port.
        Assert.All(_bridges, b => Assert.Equal(0, b.Starts));
        _waits.EndAll();
        await Eventually(() => controller.Status().Usb!.Reason == RemoteReasons.PortInUse, "the cable's reason");
        Assert.Equal((true, null, Default), Now());
        await Eventually(() => _waits.Asked.Count == 2, "the next look");
        ports.Free(Default);
        _waits.EndAll();
        await Eventually(() => controller.Status().Usb!.Listening, "the cable goes on by itself");
        Assert.Single(_server.Starts); // the home network was never touched
        Assert.Equal(Default, RemoteConfig.Load(ConfigPath).Port);
    }

    /// <summary>At a start with Windows the network often comes a moment later: the cable's clash until then changes nothing for it.</summary>
    [Fact]
    public async Task Without_a_home_network_yet_the_cables_clash_does_not_move_the_port_either()
    {
        _network.Clear();
        var ports = _ports = new FakePorts();
        ports.Take(Default, IPAddress.Loopback);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        Assert.Equal(Default, RemoteConfig.Load(ConfigPath).Port);
        _network.Add("{eth}", "Ethernet", Home, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => Now() == (true, null, Default), "the home network on the usual port");
    }

    /// <summary>The offer in the cable's part: every way uses one port, so all of them go to the free one.</summary>
    [Fact]
    public async Task The_button_frees_the_cable_by_moving_every_way()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default, IPAddress.Loopback);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        await controller.TakeFreePort();
        Assert.Equal((true, null, Default + 1), Now());
        Assert.Equal(Default + 1, _server.LoopbackBinding!.Port);
    }

    /// <summary>Given up for the cable by hand, although the home network could use it: the next start does not take that back.</summary>
    [Fact]
    public async Task A_port_given_up_for_the_cable_is_a_choice()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default, IPAddress.Loopback);
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        await controller.TakeFreePort();
        await controller.StopAsync("stopped");
        await controller.Restart();
        Assert.Equal((true, null, Default + 1), Now());
        Assert.Equal(Default + 1, _server.LoopbackBinding!.Port);
    }

    /* ---------------- the port before the firewall ---------------- */

    /// <summary>Windows would ask for administrator rights for a port that cannot be used, and nothing would work afterwards.</summary>
    [Fact]
    public async Task Nobody_is_asked_to_allow_a_port_that_is_taken()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        _firewall.Rule = false;
        var controller = Controller();
        await controller.Start();
        await Assert.ThrowsAsync<InvalidOperationException>(controller.AddFirewallRule);
        Assert.Empty(_firewall.Added);
        // The rule is read again once there is a port for it.
        ports.Free(Default);
        _waits.EndAll();
        await Eventually(() => Now().Reason == RemoteReasons.NoFirewallRule, "the rule is what is left");
        Assert.Equal("missing", controller.Status().Firewall);
        await controller.AddFirewallRule();
        Assert.Equal((true, null, Default), Now());
    }

    /* ---------------- a look that fails ---------------- */

    /// <summary>A scanner or a backup holds remote.json for a moment, so the free port cannot be kept.</summary>
    [Fact]
    public async Task While_the_new_port_cannot_be_saved_the_reason_is_said_and_it_is_tried_again()
    {
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller();
        var lines = new List<string>();
        void Heard(string line) { if (line.Contains("\"area\":\"remote-port\"", StringComparison.Ordinal)) lock (lines) lines.Add(line); }
        EmberDeck.Services.Log.Offered += Heard;
        File.SetAttributes(ConfigPath, FileAttributes.ReadOnly);
        try
        {
            await controller.Start();
            for (var look = 1; look <= 3; look++)
            {
                await Eventually(() => _waits.Asked.Count == look, "look " + look);
                _waits.EndAll();
            }
            await Eventually(() => _waits.Asked.Count == 4, "still looking");
            Assert.Equal((false, RemoteReasons.PortInUse, Default), Now());
            lock (lines) Assert.Single(lines);
        }
        finally
        {
            File.SetAttributes(ConfigPath, FileAttributes.Normal);
            EmberDeck.Services.Log.Offered -= Heard;
        }
        _waits.EndAll();
        await Eventually(() => Now() == (true, null, Default + 1), "the free port once it can be saved");
    }

    [Fact]
    public async Task A_look_that_fails_is_not_the_last_one()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller();
        await controller.Start();
        ports.Broken = true;
        _waits.EndAll();
        await Eventually(() => _waits.Asked.Count == 2, "the next look after the failure");
        // Never "Startet …" for good.
        Assert.Equal(RemoteReasons.PortInUse, Now().Reason);
        ports.Broken = false;
        ports.Free(Default);
        _waits.EndAll();
        await Eventually(() => Now().Listening, "start on the same port");
    }

    [Fact]
    public async Task Off_and_on_again_looks_after_a_moment_not_after_the_long_wait()
    {
        Pair(Phone);
        var ports = _ports = new FakePorts();
        ports.Take(Default);
        var controller = Controller();
        await controller.Start();
        _waits.EndAll();
        await Eventually(() => _waits.Asked.Count == 2, "the long wait");
        await controller.SetEnabled(false);
        await controller.SetEnabled(true);
        Assert.Equal([RemoteController.PortSoon, RemoteController.PortLater, RemoteController.PortSoon], _waits.Asked);
        _waits.EndAll();
        await Eventually(() => Now().Reason == RemoteReasons.PortInUse, "said again");
        await Eventually(() => _waits.Asked.Count == 4, "one look at a time");
        await Task.Delay(50);
        Assert.Equal(4, _waits.Asked.Count);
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
        /// <summary>Windows cannot be asked right now.</summary>
        public bool Broken { get; set; }
        public string? Taken(IPAddress address, int port) { if (Broken) throw new InvalidOperationException("broken"); lock (_gate) return _held.GetValueOrDefault((port, null)) ?? _held.GetValueOrDefault((port, address)); }
        public int Given() { lock (_gate) return Gives.TryDequeue(out var port) ? port : 1; }
        public RemotePortHolder? Holder(int port) => Who;
    }
}

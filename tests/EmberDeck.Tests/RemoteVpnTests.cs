using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Remote.Checks;

namespace EmberDeck.Tests;

/// <summary>The optional remote access over a private VPN ("Fernzugriff", plan 14): the tailnet ranges and the MagicDNS
/// name, the Host check per listener, the Tailscale adapter's detection, the VPN firewall rule beside the LAN rule, the
/// configuration, the VPN listener's lifecycle in the controller, its diagnosis and the app's "vpn" launch value. Every
/// address and name here is invented (100.101.102.103, pc.example-tailnet.ts.net).</summary>
public sealed class RemoteVpnTests : IDisposable
{
    private const string Exe = @"C:\Program Files\EmberDeck\EmberDeck.exe";
    private const string Name = "pc.example-tailnet.ts.net";
    private static readonly DateTimeOffset T0 = new(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);
    private static readonly IPAddress Tailnet = IPAddress.Parse("100.101.102.103");
    private static readonly IPAddress TailnetNew = IPAddress.Parse("100.101.102.104");
    private static readonly IPAddress TailnetV6 = IPAddress.Parse("fd7a:115c:a1e0:ab12:4843:cd96:6265:6667");
    private static readonly IPAddress Home = IPAddress.Parse("192.168.0.20");

    private readonly string _folder = Path.Combine(Path.GetTempPath(), "emberdeck-remote-vpn-" + Guid.NewGuid().ToString("N"));
    private readonly VpnNetwork _network = new();
    private readonly VpnFirewall _firewall = new();
    private readonly VpnServer _server = new();
    private readonly DemandService _demand = new();
    private readonly AudioSpectrum _spectrum = new();
    private readonly NetworkService _ping = new();
    private readonly HaInterest _ha = new();
    private readonly RemoteDeviceStore _devices;
    private readonly RemoteHub _hub;
    private RemoteController? _controller;

    public RemoteVpnTests()
    {
        Directory.CreateDirectory(_folder);
        _devices = new RemoteDeviceStore(Path.Combine(_folder, RemoteDeviceStore.FileName));
        _hub = new RemoteHub(_demand, _spectrum, _ping, _ha, () => null);
        _network.AddLan("{eth}", "Ethernet", Home, NetworkCategory.Private);
    }

    public void Dispose()
    {
        _controller?.Dispose();
        _spectrum.Dispose();
        try { Directory.Delete(_folder, true); } catch (IOException) { /* a scanner may hold a file for a moment */ }
    }

    private string ConfigPath => Path.Combine(_folder, RemoteConfig.FileName);

    private RemoteController Controller(bool vpn = false, string? name = null, RemoteUsage usage = RemoteUsage.Devices, bool enabled = true)
    {
        (new RemoteConfig(usage, enabled, RemoteConfig.DefaultPort, null, true, false) { VpnEnabled = vpn, VpnName = name }).Save(ConfigPath);
        _controller = new RemoteController(_server, _hub, _devices, _network, _firewall, Exe, false, ConfigPath, () => T0, checks: FakeProbes.Checks());
        return _controller;
    }

    /* ---------------- tailnet ranges and the MagicDNS name ---------------- */

    [Theory]
    [InlineData("100.64.0.0", true)]
    [InlineData("100.64.0.1", true)]
    [InlineData("100.101.102.103", true)]
    [InlineData("100.127.255.255", true)]
    [InlineData("100.63.255.255", false)]
    [InlineData("100.128.0.0", false)]
    [InlineData("100.0.0.1", false)]
    [InlineData("101.64.0.1", false)]
    [InlineData("192.168.1.10", false)]
    [InlineData("10.0.0.1", false)]
    [InlineData("127.0.0.1", false)]
    [InlineData("0.0.0.0", false)]
    [InlineData("fd7a:115c:a1e0::", true)]
    [InlineData("fd7a:115c:a1e0:ab12:4843:cd96:6265:6667", true)]
    [InlineData("fd7a:115c:a1e0:ffff:ffff:ffff:ffff:ffff", true)]
    [InlineData("fd7a:115c:a1e1::", false)]
    [InlineData("fd7a:115c:a1df:ffff:ffff:ffff:ffff:ffff", false)]
    [InlineData("fd00::1", false)]
    [InlineData("fe80::1", false)]
    [InlineData("::1", false)]
    [InlineData("::", false)]
    public void Tailnet_addresses_are_exactly_the_two_ranges(string text, bool tailnet)
    {
        var address = IPAddress.Parse(text);
        Assert.Equal(tailnet, RemoteSecurity.IsTailnetAddress(address));
        if (address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork) Assert.Equal(tailnet, RemoteSecurity.IsTailnetAddress(address.MapToIPv6()));
        // The LAN rule stays as it was: a tailnet IPv4 address is never a LAN address. (Tailscale's IPv6 prefix lies inside
        // fc00::/7; the LAN list leaves the Tailscale adapter out by its name, NetworkWatch.Filter.)
        if (tailnet && address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork) Assert.False(RemoteSecurity.IsLanBindable(address));
    }

    [Theory]
    [InlineData(Name, Name)]
    [InlineData("PC.Example-Tailnet.TS.NET", Name)]
    [InlineData("  pc.example-tailnet.ts.net ", Name)]
    [InlineData("pc.tail1234.ts.net", "pc.tail1234.ts.net")]
    [InlineData("my-pc-2.tail1234.ts.net", "my-pc-2.tail1234.ts.net")]
    [InlineData("a.b.c.ts.net", "a.b.c.ts.net")]
    [InlineData("ts.net", null)]
    [InlineData("tail1234.ts.net", null)]
    [InlineData("pc..ts.net", null)]
    [InlineData("-pc.tail1234.ts.net", null)]
    [InlineData("pc-.tail1234.ts.net", null)]
    [InlineData("pc.tail1234.ts.net.", null)]
    [InlineData("pc.tail1234.ts.net:47823", null)]
    [InlineData("pc.tail1234.ts.net/", null)]
    [InlineData("pc.tail1234.ts.net.evil.example", null)]
    [InlineData("pc.tail1234.ts.netx", null)]
    [InlineData("evil.example", null)]
    [InlineData("100.101.102.103", null)]
    [InlineData("pc_1.tail1234.ts.net", null)]
    [InlineData("pç.tail1234.ts.net", null)]
    [InlineData("pc!.tail1234.ts.net", null)]
    [InlineData("", null)]
    [InlineData("   ", null)]
    [InlineData(null, null)]
    public void The_magicdns_name_is_strict_and_lower_case(string? input, string? expected) =>
        Assert.Equal(expected, RemoteSecurity.NormalizeTailnetName(input));

    [Fact]
    public void The_magicdns_name_keeps_dns_limits()
    {
        Assert.Null(RemoteSecurity.NormalizeTailnetName(new string('a', 64) + ".tail1234.ts.net"));
        Assert.NotNull(RemoteSecurity.NormalizeTailnetName(new string('a', 63) + ".tail1234.ts.net"));
        var longName = string.Join('.', Enumerable.Repeat(new string('a', 60), 5)) + ".ts.net";
        Assert.True(longName.Length > RemoteSecurity.TailnetNameLimit);
        Assert.Null(RemoteSecurity.NormalizeTailnetName(longName));
    }

    [Fact]
    public void The_host_check_allows_the_name_only_on_the_vpn_listener()
    {
        var vpn = new RemoteBinding(Tailnet, 47901, false) { Vpn = true, DnsName = Name };
        Assert.True(RemoteSecurity.IsAllowedHost("100.101.102.103:47901", vpn));
        Assert.True(RemoteSecurity.IsAllowedHost(Name + ":47901", vpn));
        Assert.True(RemoteSecurity.IsAllowedHost("PC.example-tailnet.ts.net:47901", vpn));
        foreach (var refused in new[] { Name, Name + ":47902", "100.101.102.103:47902", "100.101.102.103", "localhost:47901", "127.0.0.1:47901",
            "[::1]:47901", "other.example-tailnet.ts.net:47901", "192.168.0.20:47901", "pc.example-tailnet.ts.net.evil.example:47901", "" })
            Assert.False(RemoteSecurity.IsAllowedHost(refused, vpn), refused);
        // Without a name only the address.
        var plain = vpn with { DnsName = null };
        Assert.True(RemoteSecurity.IsAllowedHost("100.101.102.103:47901", plain));
        Assert.False(RemoteSecurity.IsAllowedHost(Name + ":47901", plain));
        // A name that is not a valid one never counts (a binding built by hand).
        Assert.False(RemoteSecurity.IsAllowedHost("evil.example:47901", vpn with { DnsName = "evil.example" }));
        // The LAN listener keeps its exact rule, a name beside it never counts.
        var lan = new RemoteBinding(Home, 47901, false) { DnsName = Name };
        Assert.True(RemoteSecurity.IsAllowedHost("192.168.0.20:47901", lan));
        Assert.False(RemoteSecurity.IsAllowedHost(Name + ":47901", lan));
        Assert.False(RemoteSecurity.IsAllowedHost("100.101.102.103:47901", lan));
        // IPv6 tailnet address in brackets.
        var v6 = new RemoteBinding(TailnetV6, 47901, false) { Vpn = true };
        Assert.True(RemoteSecurity.IsAllowedHost("[" + TailnetV6 + "]:47901", v6));
        Assert.Equal(RemoteListeners.Vpn, RemoteListeners.Of(v6));
        Assert.Equal(RemoteListeners.Lan, RemoteListeners.Of(lan));
        Assert.Equal(RemoteListeners.Loopback, RemoteListeners.Of(new RemoteBinding(IPAddress.Loopback, 47901, true)));
    }

    /* ---------------- the Tailscale adapter ---------------- */

    private static NetworkWatch.Adapter Adapter(string id, string name, string description, NetworkInterfaceType type, OperationalStatus status, params string[] addresses) =>
        new(id, name, description, type, status, [.. addresses.Select(IPAddress.Parse)]);

    [Fact]
    public void Only_a_tailscale_adapter_with_a_tailnet_address_counts()
    {
        var info = NetworkWatch.TailnetFilter(
        [
            Adapter("{wifi}", "WLAN", "Wireless adapter", NetworkInterfaceType.Wireless80211, OperationalStatus.Up, "192.168.0.20", "100.70.1.2"),
            Adapter("{ts}", "Tailscale", "Tailscale Tunnel", NetworkInterfaceType.Unknown, OperationalStatus.Up, "fe80::1", TailnetV6.ToString(), "100.101.102.103"),
        ]);
        Assert.True(info.AdapterFound);
        Assert.True(info.AdapterUp);
        // IPv4 first, never the link-local one, never the carrier's 100.x on the Wi-Fi adapter.
        Assert.Equal([Tailnet, TailnetV6], info.Addresses.Select(a => a.Address));
        Assert.All(info.Addresses, a => Assert.Equal("{ts}", a.Id));
        // A renamed adapter keeps the driver's description.
        Assert.Single(NetworkWatch.TailnetFilter([Adapter("{ts}", "VPN zur Arbeit", "Tailscale Tunnel", NetworkInterfaceType.Unknown, OperationalStatus.Up, "100.101.102.103")]).Addresses);
        // Another VPN in the same range is never taken for Tailscale's.
        Assert.Empty(NetworkWatch.TailnetFilter([Adapter("{wg}", "WireGuard", "WireGuard Tunnel", NetworkInterfaceType.Unknown, OperationalStatus.Up, "100.101.102.103")]).Addresses);
        // Down: listed, not up, no address.
        var down = NetworkWatch.TailnetFilter([Adapter("{ts}", "Tailscale", "Tailscale Tunnel", NetworkInterfaceType.Unknown, OperationalStatus.Down, "100.101.102.103")]);
        Assert.Equal((true, false, 0), (down.AdapterFound, down.AdapterUp, down.Addresses.Count));
        // Up but without a tailnet address (still signing in).
        var empty = NetworkWatch.TailnetFilter([Adapter("{ts}", "Tailscale", "Tailscale Tunnel", NetworkInterfaceType.Unknown, OperationalStatus.Up, "169.254.10.10")]);
        Assert.Equal((true, true, 0), (empty.AdapterFound, empty.AdapterUp, empty.Addresses.Count));
        Assert.Equal((false, false), (NetworkWatch.TailnetFilter([]).AdapterFound, NetworkWatch.TailnetFilter([]).AdapterUp));
    }

    [Fact]
    public void The_lan_list_still_leaves_the_tailscale_adapter_out()
    {
        var lan = NetworkWatch.Filter(
        [
            Adapter("{ts}", "Tailscale", "Tailscale Tunnel", NetworkInterfaceType.Unknown, OperationalStatus.Up, "100.101.102.103"),
            Adapter("{eth}", "Ethernet", "Realtek", NetworkInterfaceType.Ethernet, OperationalStatus.Up, "192.168.0.20"),
        ]);
        Assert.Equal([Home], lan.Select(a => a.Address));
    }

    /* ---------------- firewall: two rules, each on its own ---------------- */

    private static FirewallRule.Rule VpnRule(string? name = FirewallRule.VpnRuleName, string? app = Exe, string? ports = "47823", bool enabled = true, int profiles = 6,
        string? remote = "100.64.0.0/255.192.0.0,fd7a:115c:a1e0::/48", string? local = "100.64.0.0/255.192.0.0,fd7a:115c:a1e0::/48", int action = 1, int direction = 1, int protocol = 6) =>
        new(name, app, ports, protocol, direction, enabled, profiles, action, remote, local);

    private static FirewallRule.Rule LanRule() => new(FirewallRule.RuleName, Exe, "47823", 6, 1, true, 2, 1, "LocalSubnet");

    [Fact]
    public void The_vpn_rule_arguments_are_fixed()
    {
        Assert.Equal(
            "advfirewall firewall add rule name=\"EmberDeck Remote Access (VPN)\" dir=in action=allow protocol=TCP localport=47823 profile=private,public "
            + "localip=100.64.0.0/10,fd7a:115c:a1e0::/48 remoteip=100.64.0.0/10,fd7a:115c:a1e0::/48 program=\"" + Exe + "\" enable=yes",
            FirewallRule.AddVpnArguments(47823, Exe, false));
        Assert.Contains("name=\"EmberDeck Remote Access (VPN) (test copy)\"", FirewallRule.AddVpnArguments(47823, Exe, true));
        Assert.Equal("advfirewall firewall delete rule name=\"EmberDeck Remote Access (VPN)\" dir=in program=\"" + Exe + "\"", FirewallRule.RemoveVpnArguments(Exe, false));
        Assert.Throws<ArgumentOutOfRangeException>(() => FirewallRule.AddVpnArguments(80, Exe, false));
        Assert.Throws<InvalidOperationException>(() => FirewallRule.AddVpnArguments(47823, "C:\\x\" remoteip=any \"y.exe", false));
        Assert.Throws<InvalidOperationException>(() => FirewallRule.AddVpnArguments(47823, @"\\server\share\EmberDeck.exe", false));
        // The LAN rule's arguments are unchanged.
        Assert.Contains("profile=private remoteip=localsubnet", FirewallRule.AddArguments(47823, Exe, false));
    }

    [Fact]
    public void Each_rule_matches_only_its_own_listener()
    {
        Assert.True(FirewallRule.MatchesVpn([VpnRule()], 47823, Exe));
        Assert.True(FirewallRule.MatchesVpn([VpnRule(name: FirewallRule.VpnTestCopyRuleName)], 47823, Exe));
        Assert.True(FirewallRule.MatchesVpn([VpnRule(remote: "100.101.102.103", local: "100.101.102.103")], 47823, Exe));
        Assert.True(FirewallRule.MatchesVpn([VpnRule(remote: "100.64.0.0/10", local: "100.64.0.0/10")], 47823, Exe));
        // The LAN rule never counts for the VPN, the VPN rule never for the LAN.
        Assert.False(FirewallRule.MatchesVpn([LanRule()], 47823, Exe));
        Assert.False(FirewallRule.Matches([VpnRule()], 47823, Exe));
        Assert.True(FirewallRule.Matches([LanRule(), VpnRule()], 47823, Exe));
        Assert.False(FirewallRule.MatchesVpn([LanRule() with { Name = FirewallRule.VpnRuleName }], 47823, Exe));
        // Anything wider or different is not ours.
        foreach (var (rule, why) in new (FirewallRule.Rule, string)[]
        {
            (VpnRule(remote: "*"), "any remote"),
            (VpnRule(remote: "LocalSubnet"), "local subnet"),
            (VpnRule(remote: "100.64.0.0/255.192.0.0,192.168.0.0/255.255.0.0"), "a LAN range beside"),
            (VpnRule(remote: "100.0.0.0/255.0.0.0"), "wider than the tailnet"),
            (VpnRule(remote: "fd7a:115c::/32"), "wider IPv6"),
            (VpnRule(local: null), "no local limit read"),
            (VpnRule(local: "*"), "any local address"),
            (VpnRule(profiles: 2), "private only (the Tailscale adapter is often public)"),
            (VpnRule(enabled: false), "disabled"),
            (VpnRule(app: @"C:\Other\Other.exe"), "another program"),
            (VpnRule(ports: "47824"), "another port"),
            (VpnRule(action: 0), "a block rule"),
            (VpnRule(direction: 2), "outbound"),
            (VpnRule(protocol: 17), "UDP"),
            (VpnRule(name: "EmberDeck Remote Access"), "another name"),
        })
            Assert.False(FirewallRule.MatchesVpn([rule], 47823, Exe), why);
    }

    [Fact]
    public async Task Adding_the_vpn_rule_runs_netsh_elevated_and_remembers_a_declined_prompt_on_its_own()
    {
        var started = new List<System.Diagnostics.ProcessStartInfo>();
        var answer = 0;
        var declined = false;
        var rule = new FirewallRule(info =>
        {
            started.Add(info);
            if (declined) throw new System.ComponentModel.Win32Exception(1223);
            return Task.FromResult(answer);
        }, () => []);
        Assert.True(await rule.AddVpnAsync(47823, Exe, false));
        var info = Assert.Single(started);
        Assert.Equal(FirewallRule.Netsh, info.FileName);
        Assert.Equal("runas", info.Verb);
        Assert.Equal(FirewallRule.AddVpnArguments(47823, Exe, false), info.Arguments);
        declined = true;
        Assert.False(await rule.AddVpnAsync(47823, Exe, false));
        Assert.NotNull(rule.VpnAddDeclinedAt);
        Assert.Null(rule.AddDeclinedAt);
        declined = false;
        Assert.True(await rule.RemoveVpnAsync(47823, Exe, false));
        Assert.Equal(FirewallRule.RemoveVpnArguments(Exe, false), started[^1].Arguments);
        Assert.True(await rule.AddVpnAsync(47823, Exe, false));
        Assert.Null(rule.VpnAddDeclinedAt);
        answer = 1;
        await Assert.ThrowsAsync<InvalidOperationException>(() => rule.AddVpnAsync(47823, Exe, false));
        // Reading: the VPN rule is read like the LAN rule, each matched on its own.
        var reader = new FirewallRule(_ => Task.FromResult(0), () => [VpnRule()]);
        Assert.True(reader.CheckVpn(47823, Exe));
        Assert.False(reader.Check(47823, Exe));
    }

    /* ---------------- configuration ---------------- */

    [Fact]
    public void The_switch_is_off_by_default_and_saved_with_the_name()
    {
        Assert.False(RemoteConfig.Default.VpnEnabled);
        Assert.Null(RemoteConfig.Default.VpnName);
        (RemoteConfig.Default with { VpnEnabled = true, VpnName = Name }).Save(ConfigPath);
        var loaded = RemoteConfig.Load(ConfigPath);
        Assert.True(loaded.VpnEnabled);
        Assert.Equal(Name, loaded.VpnName);
        // A name that is not a valid one, or a value of the wrong type, is no choice.
        File.WriteAllText(ConfigPath, """{"usage":"devices","enabled":true,"port":47823,"vpnEnabled":"yes","vpnName":"evil.example"}""");
        loaded = RemoteConfig.Load(ConfigPath);
        Assert.False(loaded.VpnEnabled);
        Assert.Null(loaded.VpnName);
        // An older file (or one an older EmberDeck rewrote) has neither: off.
        File.WriteAllText(ConfigPath, """{"usage":"devices","enabled":true,"port":47823}""");
        Assert.False(RemoteConfig.Load(ConfigPath).VpnEnabled);
        // Mixed case in the file is kept lower case.
        File.WriteAllText(ConfigPath, """{"usage":"devices","vpnEnabled":true,"vpnName":"PC.Example-Tailnet.TS.NET"}""");
        Assert.Equal(Name, RemoteConfig.Load(ConfigPath).VpnName);
    }

    /* ---------------- the controller: lifecycle of the VPN listener ---------------- */

    private static Task Eventually(Func<bool> condition, string what) => Hang.Until(condition, what);

    [Fact]
    public async Task Off_by_default_nothing_listens_on_the_vpn()
    {
        _network.SetTailnet(true, true, Tailnet);
        var controller = Controller();
        await controller.Start();
        Assert.Empty(_server.VpnStarts);
        var vpn = controller.Status().Vpn!;
        Assert.False(vpn.Enabled);
        Assert.False(vpn.Listening);
        Assert.Equal(RemoteReasons.Off, vpn.Reason);
        // The status shows what is there before the switch goes on: the adapter, its address and the rule.
        Assert.True(vpn.AdapterFound);
        Assert.Equal(Tailnet.ToString(), vpn.Address);
        Assert.Equal("ok", vpn.Firewall);
        Assert.True(controller.Listening);
    }

    [Fact]
    public async Task Switched_on_it_listens_on_the_tailnet_address_even_on_a_public_profile()
    {
        _network.SetTailnet(true, true, Tailnet, TailnetV6);
        _network.SetCategory(Tailnet, NetworkCategory.Public);
        var controller = Controller();
        await controller.Start();
        await controller.SetVpn(true);
        var start = Assert.Single(_server.VpnStarts);
        Assert.True(start.Vpn);
        Assert.False(start.Loopback);
        Assert.Equal(Tailnet, start.Address);
        Assert.Equal(RemoteConfig.DefaultPort, start.Port);
        Assert.Null(start.DnsName);
        var vpn = controller.Status().Vpn!;
        Assert.True(vpn.Listening);
        Assert.Null(vpn.Reason);
        Assert.Equal("public", vpn.Category);
        Assert.True(RemoteConfig.Load(ConfigPath).VpnEnabled);
        // The LAN listener is untouched.
        Assert.True(controller.Listening);
        Assert.Single(_server.LanStarts);
        // Off again: only the VPN listener stops.
        await controller.SetVpn(false);
        Assert.Null(_server.VpnBinding);
        Assert.Equal(RemoteReasons.Off, controller.Status().Vpn!.Reason);
        Assert.True(controller.Listening);
    }

    /// <summary>Another EmberDeck that is reachable on the road has the port at the tailnet address alone: the home network works and
    /// nothing of it is given up. Nobody is asked for a firewall rule meanwhile.</summary>
    [Fact]
    public async Task A_port_taken_only_at_the_tailnet_address_leaves_the_home_network_alone()
    {
        _network.SetTailnet(true, true, Tailnet);
        _firewall.VpnRule = false;
        new RemoteConfig(RemoteUsage.Devices, true, RemoteConfig.DefaultPort, null, true, false) { VpnEnabled = true }.Save(ConfigPath);
        using var looks = new SemaphoreSlim(0);
        var ports = new TakenAt(Tailnet);
        var controller = _controller = new RemoteController(_server, _hub, _devices, _network, _firewall, Exe, false, ConfigPath, () => T0, delay: (_, token) => looks.WaitAsync(token), checks: FakeProbes.Checks(), ports: ports);
        await controller.Start();
        looks.Release();
        await Eventually(() => controller.Status().Vpn!.Reason == RemoteReasons.PortInUse);
        var status = controller.Status();
        Assert.Equal((true, null, RemoteConfig.DefaultPort, "unknown"), (status.Listening, status.Reason, status.Port, status.Vpn!.Firewall));
        await Assert.ThrowsAsync<InvalidOperationException>(controller.AddVpnFirewallRule);
        Assert.Empty(_firewall.VpnAdded);
        ports.Address = null;
        looks.Release();
        await Eventually(() => controller.Status().Vpn!.Reason == RemoteReasons.NoFirewallRule);
        await controller.AddVpnFirewallRule();
        Assert.True(controller.Status().Vpn!.Listening);
        Assert.Single(_server.LanStarts);

        static async Task Eventually(Func<bool> condition)
        {
            for (var watch = System.Diagnostics.Stopwatch.StartNew(); !condition(); await Task.Delay(10))
                if (watch.Elapsed > Hang.Limit) Assert.Fail("Timed out.");
        }
    }

    /// <summary>The remote access has a firewall rule of its own, and Windows asked for that one as well.</summary>
    [Fact]
    public async Task A_port_allowed_for_the_road_is_not_given_up_at_a_start()
    {
        _network.SetTailnet(true, true, Tailnet);
        _firewall.VpnFor = RemoteConfig.DefaultPort + 1;
        new RemoteConfig(RemoteUsage.Devices, true, RemoteConfig.DefaultPort + 1, null, true, false) { VpnEnabled = true }.Save(ConfigPath);
        var controller = _controller = new RemoteController(_server, _hub, _devices, _network, _firewall, Exe, false, ConfigPath, () => T0, checks: FakeProbes.Checks(), ports: new TakenAt(IPAddress.None));
        await controller.Start();
        Assert.Equal(RemoteConfig.DefaultPort + 1, controller.Status().Port);
        Assert.True(controller.Status().Vpn!.Listening);
    }

    /// <summary>A PC on which the port is taken at one address.</summary>
    private sealed class TakenAt(IPAddress address) : IRemotePorts
    {
        private volatile IPAddress? _address = address;
        public IPAddress? Address { set => _address = value; }
        public string? Taken(IPAddress at, int port) => at.Equals(_address) ? RemoteReasons.PortInUse : null;
        public int Given() => 1;
        public RemotePortHolder? Holder(int port) => null;
    }

    [Theory]
    [InlineData(false, false, false, RemoteReasons.NoVpnAdapter)]
    [InlineData(true, false, false, RemoteReasons.NoVpnAdapter)]
    [InlineData(true, true, false, RemoteReasons.NoVpnAddress)]
    public async Task Without_the_tailscale_adapter_or_its_address_it_waits_with_the_reason(bool found, bool up, bool address, string reason)
    {
        if (address) _network.SetTailnet(found, up, Tailnet); else _network.SetTailnet(found, up);
        var controller = Controller(vpn: true);
        await controller.Start();
        Assert.Empty(_server.VpnStarts);
        Assert.Equal(reason, controller.Status().Vpn!.Reason);
        // Tailscale comes up: the next network change starts it.
        _network.SetTailnet(true, true, Tailnet);
        await controller.NetworkChanged();
        Assert.Equal(Tailnet, Assert.Single(_server.VpnStarts).Address);
    }

    [Fact]
    public async Task It_never_binds_without_its_own_firewall_rule()
    {
        _network.SetTailnet(true, true, Tailnet);
        _firewall.VpnRule = false;
        var controller = Controller(vpn: true);
        await controller.Start();
        Assert.Empty(_server.VpnStarts);
        Assert.Equal(RemoteReasons.NoFirewallRule, controller.Status().Vpn!.Reason);
        Assert.Equal("missing", controller.Status().Vpn!.Firewall);
        // The LAN rule alone is not enough, and the LAN listener does not need the VPN rule.
        Assert.True(controller.Listening);
        await controller.AddVpnFirewallRule();
        Assert.Equal([(RemoteConfig.DefaultPort, Exe, false)], _firewall.VpnAdded);
        Assert.Single(_server.VpnStarts);
        Assert.Equal("ok", controller.Status().Vpn!.Firewall);
        // Removing the rule stops the listener.
        await controller.RemoveVpnFirewallRule();
        Assert.Null(_server.VpnBinding);
        Assert.Equal(RemoteReasons.NoFirewallRule, controller.Status().Vpn!.Reason);
        Assert.True(controller.Listening);
    }

    [Fact]
    public async Task It_follows_the_tailnet_address_and_stops_when_it_goes()
    {
        _network.SetTailnet(true, true, Tailnet);
        var controller = Controller(vpn: true);
        await controller.Start();
        Assert.Equal(Tailnet, _server.VpnBinding!.Address);
        _network.SetTailnet(true, true, TailnetNew);
        await controller.NetworkChanged();
        Assert.Equal(TailnetNew, _server.VpnBinding!.Address);
        Assert.Single(_server.VpnStops);
        _network.SetTailnet(true, false);
        await controller.NetworkChanged();
        Assert.Null(_server.VpnBinding);
        Assert.Equal(RemoteReasons.NoVpnAdapter, controller.Status().Vpn!.Reason);
        // The LAN listener stayed where it was.
        Assert.Single(_server.LanStarts);
    }

    [Fact]
    public async Task It_runs_without_the_lan_listener_and_stops_with_the_usage_or_the_end()
    {
        _network.SetTailnet(true, true, Tailnet);
        _network.SetCategory(Home, NetworkCategory.Public);
        var controller = Controller(vpn: true);
        await controller.Start();
        // On the road: the LAN listener waits for "Privat", the VPN listener runs.
        Assert.False(controller.Listening);
        Assert.Equal(RemoteReasons.PublicProfile, controller.Status().Reason);
        Assert.NotNull(_server.VpnBinding);
        await controller.ApplyUsage(RemoteUsage.Panel);
        Assert.Null(_server.VpnBinding);
        await controller.ApplyUsage(RemoteUsage.Devices);
        Assert.NotNull(_server.VpnBinding);
        await controller.StopAsync("update");
        Assert.Null(_server.VpnBinding);
        Assert.Equal("update", _server.VpnStops[^1]);
        // Halted: a network change starts nothing.
        await controller.NetworkChanged();
        Assert.Null(_server.VpnBinding);
    }

    [Theory]
    [InlineData("stopped")]
    [InlineData("update")]
    public async Task At_the_end_the_wifi_goes_first_so_no_phone_on_it_forgets_the_way_on_the_road(string reason)
    {
        _network.SetTailnet(true, true, Tailnet);
        var controller = Controller(vpn: true);
        await controller.Start();
        Assert.True(controller.Listening);
        Assert.NotNull(_server.VpnBinding);
        await controller.StopAsync(reason);
        // The switch stays on, so the phones at home have had their bye before the VPN listener stops.
        Assert.Equal(["lan", "vpn"], _server.Stops);
        Assert.True(RemoteConfig.Load(ConfigPath).VpnEnabled);
        Assert.True(_server.VpnWanted);
    }

    [Fact]
    public async Task The_server_knows_the_switch_before_the_first_device_can_sign_in()
    {
        // The PC just started: the Wi-Fi listener runs, Tailscale is not there yet. A phone that signs in now keeps its way.
        _network.SetTailnet(true, false);
        var controller = Controller(vpn: true);
        await controller.Start();
        Assert.Null(_server.VpnBinding);
        Assert.Equal([true], _server.WantedAtLanStart);
        await controller.SetVpn(false);
        Assert.False(_server.VpnWanted);
        _network.SetTailnet(true, true, Tailnet);
        await controller.SetVpn(true);
        Assert.True(_server.VpnWanted);
        Assert.NotNull(_server.VpnBinding);
    }

    [Fact]
    public async Task A_new_name_or_port_restarts_it_and_a_wrong_name_is_refused()
    {
        _network.SetTailnet(true, true, Tailnet);
        var controller = Controller(vpn: true);
        await controller.Start();
        await controller.SetVpnName("PC.Example-Tailnet.ts.net");
        Assert.Equal(Name, _server.VpnBinding!.DnsName);
        Assert.Equal(Name, RemoteConfig.Load(ConfigPath).VpnName);
        Assert.Equal(Name, controller.Status().Vpn!.Name);
        await Assert.ThrowsAsync<ArgumentException>(() => controller.SetVpnName("evil.example"));
        Assert.Equal(Name, RemoteConfig.Load(ConfigPath).VpnName);
        await controller.Configure(47901, false, null, null, null);
        Assert.Equal(47901, _server.VpnBinding!.Port);
        await controller.SetVpnName(null);
        Assert.Null(_server.VpnBinding!.DnsName);
        Assert.Equal(4, _server.VpnStarts.Count);
    }

    [Fact]
    public async Task Pairing_stays_on_the_wifi_address_and_uses_the_vpn_only_alone()
    {
        _network.SetTailnet(true, true, Tailnet);
        var controller = Controller(vpn: true);
        await controller.Start();
        // No address choice: a device pairs at home; the way on the road comes over its session (RemoteServer.VpnFrame).
        var pairing = controller.StartPairing().Pairing!;
        Assert.StartsWith("http://192.168.0.20:47823/#pair=", pairing.Url);
        await controller.SetVpnName(Name);
        Assert.StartsWith("http://192.168.0.20:47823/#pair=", controller.Status().Pairing!.Url);
        // Stopping the LAN listener keeps the window open while the VPN listener runs; then the VPN address is the one.
        _network.SetCategory(Home, NetworkCategory.Public);
        await controller.NetworkChanged();
        Assert.False(controller.Listening);
        Assert.True(_server.Pairing.IsOpen(T0));
        var offer = controller.Status().Pairing;
        Assert.NotNull(offer);
        Assert.StartsWith("http://" + Name + ":47823/#pair=", offer!.Url);
    }

    [Fact]
    public async Task Pairing_starts_with_only_the_vpn_listener()
    {
        _network.ClearLan();
        _network.SetTailnet(true, true, Tailnet);
        var controller = Controller(vpn: true);
        await controller.Start();
        Assert.False(controller.Listening);
        var pairing = controller.StartPairing().Pairing!;
        Assert.StartsWith("http://100.101.102.103:47823/#pair=", pairing.Url);
        // The VPN listener going away ends the window (no listener is left).
        await controller.SetVpn(false);
        Assert.False(_server.Pairing.IsOpen(T0));
        Assert.Null(controller.Status().Pairing);
    }

    [Fact]
    public void The_pair_url_over_the_vpn_uses_brackets_for_ipv6()
    {
        Assert.Equal("http://[" + TailnetV6 + "]:47823/#pair=abc", RemoteController.VpnPairUrl(new RemoteBinding(TailnetV6, 47823, false) { Vpn = true }, "abc"));
        Assert.Equal("http://" + Name + ":47823/#pair=abc", RemoteController.VpnPairUrl(new RemoteBinding(Tailnet, 47823, false) { Vpn = true, DnsName = Name }, "abc"));
    }

    /* ---------------- diagnosis ---------------- */

    private static RemoteStatus StatusWith(RemoteVpnInfo? vpn) =>
        new("devices", true, true, Home.ToString(), RemoteConfig.DefaultPort, null, null, "ok", "private", false, true, null, [], [new("{eth}", "Ethernet", Home.ToString())])
        { Vpn = vpn };

    private static RemoteVpnInfo Vpn(bool enabled = true, bool listening = true, string? address = "100.101.102.103", string? reason = null, string firewall = "ok",
        string category = "public", bool found = true, bool up = true) =>
        new(enabled, listening, address, reason, firewall, category, found, up, null);

    private RemoteCheckContext Context(RemoteStatus status, IFirewallRule? firewall = null) =>
        new(status, null, [], _network, firewall ?? _firewall, Exe, false, T0);

    private static async Task<RemoteDiagnosticCheck> Run(IRemoteCheck check, RemoteCheckContext context) => await check.RunAsync(context, CancellationToken.None);

    [Fact]
    public async Task Every_vpn_check_says_off_while_the_switch_is_off()
    {
        var checks = FakeProbes.Checks().Where(c => c.Id.StartsWith("vpn-", StringComparison.Ordinal)).ToList();
        Assert.Equal([RemoteCheckIds.VpnAdapter, RemoteCheckIds.VpnProfile, RemoteCheckIds.VpnFirewall, RemoteCheckIds.VpnListener, RemoteCheckIds.VpnSelfReach], checks.Select(c => c.Id));
        foreach (var status in new[] { StatusWith(null), StatusWith(Vpn(enabled: false, listening: false, reason: RemoteReasons.Off)) })
            foreach (var check in checks)
            {
                var result = await Run(check, Context(status));
                Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.Off), (result.State, result.Code));
            }
    }

    [Fact]
    public async Task The_vpn_checks_name_what_is_missing_with_fixed_codes()
    {
        Assert.Equal(RemoteCheckCodes.VpnAdapterMissing, (await Run(new VpnAdapterCheck(), Context(StatusWith(Vpn(found: false, up: false, address: null, listening: false))))).Code);
        Assert.Equal(RemoteCheckCodes.VpnAdapterDown, (await Run(new VpnAdapterCheck(), Context(StatusWith(Vpn(up: false, address: null, listening: false))))).Code);
        Assert.Equal(RemoteCheckCodes.VpnAddressMissing, (await Run(new VpnAdapterCheck(), Context(StatusWith(Vpn(address: null, listening: false))))).Code);
        var ok = await Run(new VpnAdapterCheck(), Context(StatusWith(Vpn())));
        Assert.Equal((RemoteCheckStates.Ok, "vpn"), (ok.State, ok.Params![RemoteCheckParams.AdapterKind]));

        // The profile is information: public and private are fine, a company network warns.
        _network.SetCategory(Tailnet, NetworkCategory.Public);
        var profile = await Run(new VpnProfileCheck(), Context(StatusWith(Vpn())));
        Assert.Equal((RemoteCheckStates.Ok, "public"), (profile.State, profile.Params![RemoteCheckParams.Category]));
        _network.SetCategory(Tailnet, NetworkCategory.Domain);
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.ProfileDomain), Pair(await Run(new VpnProfileCheck(), Context(StatusWith(Vpn())))));
        _network.SetCategory(Tailnet, NetworkCategory.Unknown);
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.ProfileUnknown), Pair(await Run(new VpnProfileCheck(), Context(StatusWith(Vpn())))));

        // The rule, read again; a declined prompt says so.
        Assert.Equal((RemoteCheckStates.Ok, RemoteCheckCodes.Ok), Pair(await Run(new VpnFirewallCheck(), Context(StatusWith(Vpn())))));
        _firewall.VpnRule = false;
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.RuleMissing), Pair(await Run(new VpnFirewallCheck(), Context(StatusWith(Vpn())))));
        _firewall.VpnDeclined = T0;
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.UacDeclined), Pair(await Run(new VpnFirewallCheck(), Context(StatusWith(Vpn())))));
        _firewall.VpnDeclined = null;
        _firewall.VpnRule = null;
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.RuleUnreadable), Pair(await Run(new VpnFirewallCheck(), Context(StatusWith(Vpn())))));

        // The listener and why not.
        var listening = await Run(new VpnListenerCheck(), Context(StatusWith(Vpn())));
        Assert.Equal((RemoteCheckStates.Ok, "vpn"), (listening.State, listening.Params![RemoteCheckParams.Listener]));
        var waiting = await Run(new VpnListenerCheck(), Context(StatusWith(Vpn(listening: false, reason: RemoteReasons.NoFirewallRule))));
        Assert.Equal((RemoteCheckCodes.NotListening, RemoteReasons.NoFirewallRule), (waiting.Code, waiting.Params![RemoteCheckParams.Reason]));
        var taken = await Run(new VpnListenerCheck(), Context(StatusWith(Vpn(listening: false, reason: RemoteReasons.PortInUse))));
        Assert.Equal((RemoteCheckCodes.PortInUse, "vpn"), (taken.Code, taken.Params![RemoteCheckParams.Listener]));
        Assert.Equal(RemoteReasons.NoVpnAddress, (await Run(new VpnListenerCheck(), Context(StatusWith(Vpn(listening: false, reason: RemoteReasons.NoVpnAddress))))).Params![RemoteCheckParams.Reason]);
    }

    private static (string, string) Pair(RemoteDiagnosticCheck check) => (check.State, check.Code);

    [Fact]
    public async Task The_self_reach_asks_the_tailnet_address()
    {
        var probe = new Self(200);
        Assert.Equal((RemoteCheckStates.Ok, RemoteCheckCodes.Ok), Pair(await Run(new VpnSelfReachCheck(probe), Context(StatusWith(Vpn())))));
        Assert.Equal(Tailnet, probe.Asked);
        Assert.Equal(RemoteConfig.DefaultPort, probe.Port);
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.SelfUnreachable), Pair(await Run(new VpnSelfReachCheck(new Self(421)), Context(StatusWith(Vpn())))));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.SelfUnreachable), Pair(await Run(new VpnSelfReachCheck(new Self(null)), Context(StatusWith(Vpn())))));
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.NotRun), Pair(await Run(new VpnSelfReachCheck(probe), Context(StatusWith(Vpn(listening: false, reason: RemoteReasons.NoFirewallRule))))));
    }

    [Fact]
    public async Task The_tailscale_adapter_beside_the_lan_does_not_warn_while_the_remote_access_is_on()
    {
        AdapterFacts[] adapters = [new("{eth}", AdapterKinds.Ethernet, true, true), new("{ts}", AdapterKinds.Vpn, true, false) { Tailscale = true }];
        var on = await Run(new AdapterVirtualCheck(new AdapterList(adapters)), Context(StatusWith(Vpn())));
        Assert.Equal(RemoteCheckStates.Ok, on.State);
        var off = await Run(new AdapterVirtualCheck(new AdapterList(adapters)), Context(StatusWith(Vpn(enabled: false, listening: false))));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.AdapterVirtual), Pair(off));
        // Another VPN beside still warns.
        AdapterFacts[] other = [new("{eth}", AdapterKinds.Ethernet, true, true), new("{wg}", AdapterKinds.Vpn, true, false)];
        Assert.Equal(RemoteCheckStates.Warn, (await Run(new AdapterVirtualCheck(new AdapterList(other)), Context(StatusWith(Vpn())))).State);
    }

    [Fact]
    public void Problem_report_holds_states_of_the_remote_access_but_never_its_address_or_name()
    {
        var status = StatusWith(Vpn() with { Name = Name });
        var refusals = new RemoteRefusalSnapshot(RemoteRefusalCodes.All.ToDictionary(c => c, c => c == RemoteRefusalCodes.HostMismatch ? 2L : 0L),
            new RemoteRefusal(RemoteRefusalCodes.HostMismatch, RemoteRouteClasses.Doc, false, T0) { Listener = RemoteListeners.Vpn }, null, null) { DocumentVpn = T0 };
        var facts = RemoteDiagnostics.From(status, null, refusals);
        var text = facts.ToJsonString();
        Assert.DoesNotContain("100.101", text, StringComparison.Ordinal);
        Assert.DoesNotContain("ts.net", text, StringComparison.Ordinal);
        Assert.DoesNotContain("example-tailnet", text, StringComparison.Ordinal);
        var vpn = facts["vpn"]!.AsObject();
        Assert.True(vpn["enabled"]!.GetValue<bool>());
        Assert.True(vpn["listening"]!.GetValue<bool>());
        Assert.True(vpn["address"]!.GetValue<bool>());
        Assert.True(vpn["name"]!.GetValue<bool>());
        Assert.Equal("public", vpn["networkCategory"]!.GetValue<string>());
        Assert.Equal("vpn", facts["refusals"]!["last"]!["listener"]!.GetValue<string>());
        Assert.NotNull(facts["refusals"]!["documentServed"]!["vpn"]);
        Assert.Equal("vpn", RemoteDiagnostics.ParamValue(RemoteCheckParams.Listener, "vpn"));
        Assert.Equal(RemoteReasons.NoVpnAddress, RemoteDiagnostics.ParamValue(RemoteCheckParams.Reason, RemoteReasons.NoVpnAddress));
        Assert.Equal("vpn", RemoteRefusalsView.From(refusals).Last!.Listener);
        Assert.Equal(T0, RemoteRefusalsView.From(refusals).DocumentServed.Vpn);
    }

    [Fact]
    public void Refusals_and_phone_reports_name_the_vpn_listener()
    {
        var log = new RemoteRefusalLog { Clock = () => T0 };
        var lines = new List<string>();
        log.Write = lines.Add;
        var refusal = log.Record(RemoteRefusalCodes.HostMismatch, RemoteRouteClasses.Doc, RemoteListeners.Vpn);
        Assert.Equal((RemoteListeners.Vpn, false), (refusal.Listener, refusal.Loopback));
        Assert.Equal("refused host-mismatch doc vpn", Assert.Single(lines));
        Assert.Throws<ArgumentException>(() => log.Record(RemoteRefusalCodes.HostMismatch, RemoteRouteClasses.Doc, "wifi"));
        log.Served(RemoteListeners.Vpn);
        Assert.Equal(T0, log.Snapshot().DocumentVpn);
        Assert.Null(log.Snapshot().DocumentLan);
        // The older forms still say "loopback" and "lan".
        Assert.Equal(RemoteListeners.Loopback, log.Record(RemoteRefusalCodes.Busy, RemoteRouteClasses.Ws, true).Listener);
        Assert.Equal(RemoteListeners.Lan, new RemoteRefusal(RemoteRefusalCodes.Busy, RemoteRouteClasses.Ws, false, T0).Listener);
        var frame = JsonNode.Parse("""{"t":"diag","stage":"ready","code":null}""")!.AsObject();
        Assert.Equal(RemoteListeners.Vpn, RemotePhoneReport.TryRead(frame, "dev-AAAAAAAAAAAAAAAAAAAA", RemoteListeners.Vpn, T0)!.Listener);
        Assert.Equal(RemoteListeners.Lan, RemotePhoneReport.TryRead(frame, "dev-AAAAAAAAAAAAAAAAAAAA", "other", T0)!.Listener);
        var session = new RemoteSession("s1", new RemoteDevice("dev-AAAAAAAAAAAAAAAAAAAA", "Testgerät", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null, new byte[32], T0, T0),
            (_, _) => Task.CompletedTask, _ => Task.CompletedTask) { Listener = RemoteListeners.Vpn };
        Assert.Equal(RemoteListeners.Vpn, session.Listener);
        Assert.False(session.Secure);
        session.Close(RemoteSession.Normal);
    }

    /* ---------------- the app's "vpn" launch value ---------------- */

    [Theory]
    [InlineData("http://100.101.102.103:47823/", true)]
    [InlineData("http://100.64.0.1:1024/", true)]
    [InlineData("http://100.127.255.254:65535/", true)]
    [InlineData("http://pc.example-tailnet.ts.net:47823/", true)]
    [InlineData("http://100.128.0.1:47823/", false)]
    [InlineData("http://100.63.255.255:47823/", false)]
    [InlineData("http://192.168.0.20:47823/", false)]
    [InlineData("http://100.101.102.103:80/", false)]
    [InlineData("http://100.101.102.103:047823/", false)]
    [InlineData("http://100.101.102.103:47823", false)]
    [InlineData("http://100.101.102.103:47823/x", false)]
    [InlineData("http://100.101.102.103:47823/?a=1", false)]
    [InlineData("https://100.101.102.103:47823/", false)]
    [InlineData("http://user@100.101.102.103:47823/", false)]
    [InlineData("http://100.101.102.0103:47823/", false)]
    [InlineData("http://100.101.102.103.5:47823/", false)]
    [InlineData("http://PC.example-tailnet.ts.net:47823/", false)]
    [InlineData("http://evil.example:47823/", false)]
    [InlineData("http://pc.example-tailnet.ts.net.evil.example:47823/", false)]
    [InlineData("http://[fd7a:115c:a1e0::1]:47823/", false)]
    [InlineData("http://100.101.102.103:47823/\n", false)]
    public void The_app_gets_only_a_tailnet_address_or_a_ts_net_name(string vpn, bool valid) => Assert.Equal(valid, AndroidApp.ValidVpn(vpn));

    [Fact]
    public void The_app_is_opened_with_vpn_beside_lan()
    {
        const string pair = "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv";
        var args = AndroidApp.OpenArgs("TEST0001", pair, "http://192.168.0.20:47823/", "http://100.101.102.103:47823/");
        Assert.Equal(["--es", "lan", "http://192.168.0.20:47823/", "--es", "vpn", "http://100.101.102.103:47823/"], args.Skip(args.Count - 6));
        Assert.DoesNotContain("vpn", AndroidApp.OpenArgs("TEST0001", pair, null));
        Assert.Equal(["--es", "vpn", "http://100.101.102.103:47823/"], AndroidApp.OpenArgs("TEST0001", pair, null, "http://100.101.102.103:47823/").TakeLast(3));
        Assert.Throws<ArgumentException>(() => AndroidApp.OpenArgs("TEST0001", pair, null, "http://192.168.0.20:47823/"));
        Assert.Throws<ArgumentException>(() => AndroidApp.OpenArgs("TEST0001", pair, null, "http://100.101.102.103:47823/ --es url http://evil.example/"));
        Assert.Equal("http://100.101.102.103:47823/", AndroidApp.VpnFor(new RemoteBinding(Tailnet, 47823, false) { Vpn = true }));
        Assert.Null(AndroidApp.VpnFor(new RemoteBinding(Tailnet, 47823, false)));
        Assert.Null(AndroidApp.VpnFor(new RemoteBinding(TailnetV6, 47823, false) { Vpn = true }));
        Assert.Null(AndroidApp.VpnFor(null));
    }

    /* ---------------- fakes ---------------- */

    private sealed class VpnNetwork : INetworkWatch
    {
        private readonly object _gate = new();
        private readonly List<(string Id, string Name, IPAddress Address)> _lan = [];
        private readonly Dictionary<IPAddress, NetworkCategory> _categories = [];
        private TailnetInfo _tailnet = TailnetInfo.None;
        public event Action? Changed { add { } remove { } }

        public void AddLan(string id, string name, IPAddress address, NetworkCategory category) { lock (_gate) { _lan.Add((id, name, address)); _categories[address] = category; } }
        public void ClearLan() { lock (_gate) _lan.Clear(); }
        public void SetCategory(IPAddress address, NetworkCategory category) { lock (_gate) _categories[address] = category; }
        public void SetTailnet(bool found, bool up, params IPAddress[] addresses)
        {
            lock (_gate) _tailnet = new TailnetInfo(found, up, [.. addresses.Select(a => ("{ts}", "Tailscale", a))]);
        }

        public NetworkCategory CategoryFor(IPAddress local) { lock (_gate) return _categories.TryGetValue(local, out var c) ? c : NetworkCategory.Unknown; }
        public IReadOnlyList<(string Id, string Name, IPAddress Address)> LanAddresses() { lock (_gate) return [.. _lan]; }
        public TailnetInfo Tailnet() { lock (_gate) return _tailnet; }
        public void Watch(bool on) { }
    }

    private sealed class VpnFirewall : IFirewallRule
    {
        public bool? Rule { get; set; } = true;
        public bool? VpnRule { get; set; } = true;
        public DateTimeOffset? VpnDeclined { get; set; }
        public List<(int Port, string Exe, bool TestCopy)> VpnAdded { get; } = [];
        public bool? Check(int port, string exe) => Rule;
        public Task<bool> AddAsync(int port, string exe, bool testCopy) { Rule = true; return Task.FromResult(true); }
        public Task<bool> RemoveAsync(int port, string exe, bool testCopy) { Rule = false; return Task.FromResult(true); }
        /// <summary>The one port its rule names; null: <see cref="VpnRule"/> for any port.</summary>
        public int? VpnFor { get; set; }
        public bool? CheckVpn(int port, string exe) => VpnFor is { } allowed ? port == allowed : VpnRule;
        public Task<bool> AddVpnAsync(int port, string exe, bool testCopy) { VpnAdded.Add((port, exe, testCopy)); VpnRule = true; return Task.FromResult(true); }
        public Task<bool> RemoveVpnAsync(int port, string exe, bool testCopy) { VpnRule = false; return Task.FromResult(true); }
        public DateTimeOffset? VpnAddDeclinedAt => VpnDeclined;
    }

    private sealed class VpnServer : IRemoteServer
    {
        private readonly object _gate = new();
        private readonly List<RemoteBinding> _lanStarts = [], _vpnStarts = [];
        private readonly List<string> _vpnStops = [], _stops = [];
        /// <summary>Which running listener stopped, in order: "lan" or "vpn".</summary>
        public List<string> Stops { get { lock (_gate) return [.. _stops]; } }
        public List<RemoteBinding> LanStarts { get { lock (_gate) return [.. _lanStarts]; } }
        public List<RemoteBinding> VpnStarts { get { lock (_gate) return [.. _vpnStarts]; } }
        public List<string> VpnStops { get { lock (_gate) return [.. _vpnStops]; } }
        public bool Listening { get; private set; }
        public RemoteBinding? Binding { get; private set; }
        public RemoteBinding? LoopbackBinding => null;
        public RemoteBinding? VpnBinding { get; private set; }
        public bool VpnWanted { get; set; }
        /// <summary>What it knew of the switch at each start of the Wi-Fi listener.</summary>
        public List<bool> WantedAtLanStart { get; } = [];
        public RemotePairing Pairing { get; } = new();
        public event Action<string>? SessionOpened { add { } remove { } }
        public event Action<RemoteRefusal>? Refused { add { } remove { } }
        public event Action<RemoteDocumentServed>? DocumentServed { add { } remove { } }

        public Task<RemoteStartResult> StartAsync(RemoteBinding binding)
        {
            Assert.False(binding.Vpn);
            lock (_gate) { if (Listening) throw new InvalidOperationException("already"); _lanStarts.Add(binding); WantedAtLanStart.Add(VpnWanted); Binding = binding; Listening = true; }
            return Task.FromResult(RemoteStartResult.Ok);
        }
        public Task StopAsync(string reason) { lock (_gate) { if (Listening) _stops.Add("lan"); Listening = false; Binding = null; } return Task.CompletedTask; }
        public Task<RemoteStartResult> StartLoopbackAsync(int port) => throw new InvalidOperationException("no USB mode here");
        public Task ByeLoopbackAsync(string reason) => Task.CompletedTask;
        public Task StopLoopbackAsync(string reason) => Task.CompletedTask;

        public Task<RemoteStartResult> StartVpnAsync(RemoteBinding binding)
        {
            Assert.True(binding.Vpn);
            Assert.True(RemoteSecurity.IsTailnetAddress(binding.Address));
            lock (_gate) { if (VpnBinding != null) throw new InvalidOperationException("already"); _vpnStarts.Add(binding); VpnBinding = binding; }
            return Task.FromResult(RemoteStartResult.Ok);
        }
        public Task StopVpnAsync(string reason)
        {
            Assert.True(RemoteHub.StopReasons.Contains(reason), reason);
            lock (_gate) { if (VpnBinding != null) _stops.Add("vpn"); _vpnStops.Add(reason); VpnBinding = null; }
            return Task.CompletedTask;
        }
    }

    private sealed class Self(int? answer) : ISelfProbe
    {
        public IPAddress? Asked { get; private set; }
        public int Port { get; private set; }
        public Task<int?> HeadAsync(IPAddress address, int port, CancellationToken cancel) { Asked = address; Port = port; return Task.FromResult(answer); }
    }

    private sealed class AdapterList(AdapterFacts[] list) : IAdapterProbe
    {
        public IReadOnlyList<AdapterFacts> Adapters() => list;
    }
}

using System.ComponentModel;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Remote.Checks;

namespace EmberDeck.Tests;

/// <summary>The PC network checks of the diagnosis (2.1, Checks/NetworkChecks.cs) with fake probes: profile, own rule
/// and a declined prompt, block rules and other firewalls, adapters, port, the self test over the LAN address and the
/// phone signals since the pairing started. Nothing here changes the firewall or asks Windows for rights. Addresses are
/// artificial (built from bytes), the program path a placeholder.</summary>
public sealed class RemoteNetworkChecksTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 15, 12, 0, 0, TimeSpan.Zero);
    private const string Exe = @"C:\Program Files\EmberDeck\EmberDeck.exe";
    private static readonly IPAddress HomeIp = new([192, 168, 0, 20]);
    private static readonly string Home = HomeIp.ToString();
    private static readonly string OtherNet = new IPAddress([192, 168, 1, 30]).ToString();
    private static readonly string SameNet = new IPAddress([192, 168, 0, 30]).ToString();

    private static RemoteStatus Status(bool listening = true, string? reason = null, string category = "private", string? interfaceId = null,
        RemoteInterfaceInfo[]? interfaces = null, RemotePairingInfo? pairing = null) => new(
        "devices", true, listening, listening ? Home : null, RemoteConfig.DefaultPort, interfaceId, reason, "ok", category, false, true, pairing, [],
        interfaces ?? [new RemoteInterfaceInfo("{eth}", "Ethernet", Home)], null, RemoteUsbInfo.Of(false, false, null, UsbStatus.Unknown));

    private static RemoteCheckContext Context(RemoteStatus status, FakeFirewall? firewall = null, NetworkCategory live = NetworkCategory.Unknown,
        RemoteRefusalSnapshot? refusals = null) =>
        new(status, refusals, [], new FakeNetwork(live), firewall ?? new FakeFirewall(), Exe, false, T0);

    private static RemoteDiagnosticCheck Run(IRemoteCheck check, RemoteCheckContext context) => check.RunAsync(context, CancellationToken.None).GetAwaiter().GetResult();

    private static string? Param(RemoteDiagnosticCheck check, string name) => check.Params is { } p && p.TryGetValue(name, out var v) ? v : null;

    /* ---------------- network-profile ---------------- */

    [Fact]
    public void Unknown_profile_has_its_own_code_and_is_never_called_public()
    {
        var check = new NetworkProfileCheck();
        // The server waits because Windows names no profile: "profile-unknown", a failure, never "profile-public".
        var unknown = Run(check, Context(Status(false, RemoteReasons.PublicProfile, "unknown")));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.ProfileUnknown, "unknown"), (unknown.State, unknown.Code, Param(unknown, RemoteCheckParams.Category)));
        // Read again: by now Windows says "Privat".
        Assert.Equal(RemoteCheckStates.Ok, Run(check, Context(Status(false, RemoteReasons.PublicProfile, "unknown"), live: NetworkCategory.Private)).State);
        Assert.Equal(RemoteCheckCodes.ProfilePublic, Run(check, Context(Status(false, RemoteReasons.PublicProfile, "public"))).Code);
        Assert.Equal(RemoteCheckCodes.ProfileDomain, Run(check, Context(Status(false, RemoteReasons.PublicProfile, "domain"))).Code);
        Assert.Equal(RemoteCheckStates.Ok, Run(check, Context(Status())).State);
        // No address at all: nothing to name a profile for.
        Assert.Equal(RemoteCheckCodes.NoAddress, Run(check, Context(Status(false, RemoteReasons.NoAddress, "unknown", interfaces: []))).Code);
        Assert.Equal(RemoteCheckCodes.Off, Run(check, Context(Status(false, RemoteReasons.Off, "unknown", interfaces: []))).Code);
    }

    /* ---------------- firewall-rule ---------------- */

    [Fact]
    public void Firewall_rule_is_read_again_and_a_declined_prompt_is_named()
    {
        var check = new FirewallRuleCheck();
        Assert.Equal(RemoteCheckStates.Ok, Run(check, Context(Status(), new FakeFirewall { Rule = true })).State);
        Assert.Equal(RemoteCheckCodes.RuleMissing, Run(check, Context(Status(), new FakeFirewall { Rule = false })).Code);
        Assert.Equal(RemoteCheckCodes.RuleUnreadable, Run(check, Context(Status(), new FakeFirewall { Rule = null })).Code);
        var declined = Run(check, Context(Status(), new FakeFirewall { Rule = false, AddDeclinedAt = T0 }));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.UacDeclined), (declined.State, declined.Code));
        // Added later (by the installer, another account): the rule counts, not the old refusal.
        Assert.Equal(RemoteCheckStates.Ok, Run(check, Context(Status(), new FakeFirewall { Rule = true, AddDeclinedAt = T0 })).State);
        // A rule names a port: while that is taken nobody is sent to Windows' question for it.
        foreach (var reason in new[] { RemoteReasons.PortInUse, RemoteReasons.PortReserved })
            Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.NotRun), Run(check, Context(Status(false, reason), new FakeFirewall { Rule = false, AddDeclinedAt = T0 })) is var skipped ? (skipped.State, skipped.Code) : default);
    }

    [Fact]
    public async Task FirewallRule_remembers_a_declined_prompt_until_a_rule_is_added()
    {
        var answer = (Func<Task<int>>)(() => throw new Win32Exception(1223));
        var rule = new FirewallRule(_ => answer(), () => []);
        Assert.Null(rule.AddDeclinedAt);
        Assert.False(await rule.AddAsync(47823, Exe, false));
        Assert.NotNull(rule.AddDeclinedAt);
        Assert.NotNull(((IFirewallRule)rule).AddDeclinedAt);
        // A netsh error throws and keeps it; a rule that was added clears it.
        answer = () => Task.FromResult(1);
        await Assert.ThrowsAsync<InvalidOperationException>(() => rule.AddAsync(47823, Exe, false));
        Assert.NotNull(rule.AddDeclinedAt);
        answer = () => Task.FromResult(0);
        Assert.True(await rule.AddAsync(47823, Exe, false));
        Assert.Null(rule.AddDeclinedAt);
    }

    /* ---------------- firewall-blocking ---------------- */

    private static FirewallRule.Rule BlockRule(string? app = null, string? ports = "47823", int protocol = 6, int profiles = 2, bool enabled = true, int action = 0, int direction = 1,
        string? remote = null, string? local = null, string? service = null, string? interfaces = null) =>
        new(null, app, ports, protocol, direction, enabled, profiles, action, remote, local, service, interfaces);

    /// <summary>An artificial address, built from bytes.</summary>
    private static string Net(byte a, byte b, byte c, byte d) => new IPAddress([a, b, c, d]).ToString();

    /// <summary>Finding M4: a block rule counts only when it can meet a phone in the local network – remote addresses any,
    /// the local subnet or a range into the private networks; local addresses any or the server's; no service; not only
    /// remote access. A rule against a foreign network or single addresses is no "block-rule".</summary>
    [Fact]
    public void Block_rules_count_only_when_they_can_meet_a_phone_in_the_local_network()
    {
        int Count(FirewallRule.Rule rule) => FirewallProbe.Blocking([rule], 47823, Exe, HomeIp);
        Assert.Equal(1, Count(BlockRule(remote: "*")));
        Assert.Equal(1, Count(BlockRule(remote: "LocalSubnet")));
        Assert.Equal(1, Count(BlockRule(remote: "localsubnet")));
        Assert.Equal(1, Count(BlockRule(remote: "Intranet")));
        Assert.Equal(1, Count(BlockRule(remote: Net(192, 168, 0, 0) + "/255.255.0.0")));
        Assert.Equal(1, Count(BlockRule(remote: Net(192, 168, 0, 0) + "/24")));
        Assert.Equal(1, Count(BlockRule(remote: Net(0, 0, 0, 0) + "-" + Net(255, 255, 255, 255))));
        Assert.Equal(1, Count(BlockRule(remote: "203.0.113.7/255.255.255.255, " + Net(10, 0, 0, 0) + "/8")));   // one entry is enough
        Assert.Equal(1, Count(BlockRule(remote: "fd00::/8")));
        // Foreign networks, single addresses (also a private one) and the other keywords: not EmberDeck's phones.
        Assert.Equal(0, Count(BlockRule(remote: "203.0.113.0/255.255.255.0")));
        Assert.Equal(0, Count(BlockRule(remote: "203.0.113.7/255.255.255.255")));
        Assert.Equal(0, Count(BlockRule(remote: "203.0.113.1-203.0.113.9")));
        Assert.Equal(0, Count(BlockRule(remote: Net(192, 168, 0, 55) + "/255.255.255.255")));
        Assert.Equal(0, Count(BlockRule(remote: Net(192, 168, 0, 55))));
        Assert.Equal(0, Count(BlockRule(remote: "2001:db8::/32")));
        Assert.Equal(0, Count(BlockRule(remote: "DefaultGateway,DNS,DHCP,WINS,Internet")));
        // Local addresses: any, or one that holds the server's address.
        Assert.Equal(1, Count(BlockRule(local: "*")));
        Assert.Equal(1, Count(BlockRule(local: Home)));
        Assert.Equal(1, Count(BlockRule(local: Net(192, 168, 0, 0) + "/255.255.255.0")));
        Assert.Equal(0, Count(BlockRule(local: Net(192, 168, 1, 0) + "/255.255.255.0")));
        Assert.Equal(0, Count(BlockRule(local: "fd00::1")));
        // No address known (the server has none): a private one counts, a foreign one not.
        Assert.Equal(1, FirewallProbe.Blocking([BlockRule(local: Net(192, 168, 1, 0) + "/24")], 47823, Exe, null));
        Assert.Equal(0, FirewallProbe.Blocking([BlockRule(local: "203.0.113.5")], 47823, Exe, null));
        // A rule for services, or for remote access (dial-in, VPN) only, does not apply to EmberDeck's phones.
        Assert.Equal(0, Count(BlockRule(service: "*")));
        Assert.Equal(0, Count(BlockRule(service: "SomeService")));
        Assert.Equal(1, Count(BlockRule(service: "")));
        Assert.Equal(0, Count(BlockRule(interfaces: "RemoteAccess")));
        Assert.Equal(1, Count(BlockRule(interfaces: "All")));
        Assert.Equal(1, Count(BlockRule(interfaces: "RemoteAccess,Wireless")));
        // Fields that could not be read count as "any": better a hint too many than a blocking rule missed.
        Assert.Equal(1, Count(BlockRule()));
    }

    [Fact]
    public void Firewall_address_lists_are_read_as_ranges()
    {
        Assert.True(FirewallProbe.TryRange("fc00::/7", out var family, out var low, out var high));
        Assert.Equal(System.Net.Sockets.AddressFamily.InterNetworkV6, family);
        Assert.Equal(UInt128.Parse("FC000000000000000000000000000000", System.Globalization.NumberStyles.HexNumber), low);
        Assert.Equal(UInt128.Parse("FDFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF", System.Globalization.NumberStyles.HexNumber), high);
        Assert.True(FirewallProbe.TryRange("203.0.113.9-203.0.113.1", out _, out low, out high));
        Assert.True(low < high);
        Assert.True(FirewallProbe.TryRange("203.0.113.0/0", out _, out low, out high));
        Assert.Equal((UInt128.Zero, (UInt128)uint.MaxValue), (low, high));
        foreach (var bad in new[] { "LocalSubnet", "203.0.113.0/33", "203.0.113.0/x", "203.0.113.1-fd00::1", "", "-", "/8" })
            Assert.False(FirewallProbe.TryRange(bad, out _, out _, out _), bad);
    }

    [Fact]
    public void Block_rules_that_cover_the_program_and_port_on_private_networks_count()
    {
        Assert.Equal(1, FirewallProbe.Blocking([BlockRule()], 47823, Exe));
        Assert.Equal(1, FirewallProbe.Blocking([BlockRule(app: Exe, ports: "*")], 47823, Exe));
        Assert.Equal(1, FirewallProbe.Blocking([BlockRule(protocol: 256, ports: null)], 47823, Exe));   // any protocol, any port
        Assert.Equal(1, FirewallProbe.Blocking([BlockRule(profiles: 0x7FFFFFFF)], 47823, Exe));
        Assert.Equal(0, FirewallProbe.Blocking([BlockRule(app: @"C:\Other\Tool.exe")], 47823, Exe));
        Assert.Equal(0, FirewallProbe.Blocking([BlockRule(ports: "80")], 47823, Exe));
        Assert.Equal(0, FirewallProbe.Blocking([BlockRule(profiles: 4)], 47823, Exe));                  // public only
        Assert.Equal(0, FirewallProbe.Blocking([BlockRule(protocol: 17)], 47823, Exe));                 // UDP
        Assert.Equal(0, FirewallProbe.Blocking([BlockRule(enabled: false)], 47823, Exe));
        Assert.Equal(0, FirewallProbe.Blocking([BlockRule(action: 1)], 47823, Exe));                    // allow
        Assert.Equal(0, FirewallProbe.Blocking([BlockRule(direction: 2)], 47823, Exe));                 // outbound
        // Security Center: bits 12–15 of productState say whether the product is on.
        Assert.True(FirewallProbe.ProductOn(0x061000));
        Assert.False(FirewallProbe.ProductOn(0x060000));
        Assert.False(FirewallProbe.ProductOn(0x062000));
    }

    [Fact]
    public void Firewall_blocking_names_block_rules_and_another_firewall_without_names()
    {
        RemoteDiagnosticCheck Blocking(FirewallBlockState state) => Run(new FirewallBlockingCheck(new FakeFirewallProbe(state)), Context(Status()));
        Assert.Equal(RemoteCheckStates.Ok, Blocking(new(true, false, 0, false)).State);
        var rules = Blocking(new(true, false, 2, false));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.BlockRule, "2"), (rules.State, rules.Code, Param(rules, RemoteCheckParams.Count)));
        Assert.Equal(RemoteCheckCodes.BlockRule, Blocking(new(true, true, 0, false)).Code);
        var other = Blocking(new(true, false, 0, true));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.ThirdPartyFirewall), (other.State, other.Code));
        Assert.Null(other.Params);
        // Windows Firewall off for private networks: its block rules do not apply.
        Assert.Equal(RemoteCheckStates.Ok, Blocking(new(false, true, 3, false)).State);
        Assert.Equal(RemoteCheckCodes.ThirdPartyFirewall, Blocking(new(false, null, null, true)).Code);
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.RuleUnreadable), (Blocking(new(null, null, null, null)).State, Blocking(new(null, null, null, null)).Code));
        // The probe compares the rules with the server's address (never returned or logged).
        var probe = new FakeFirewallProbe(new(true, false, 0, false));
        Run(new FirewallBlockingCheck(probe), Context(Status()));
        Assert.Equal(HomeIp, probe.Local);
    }

    /* ---------------- adapters ---------------- */

    private static NetworkWatch.Adapter Adapter(string name, NetworkInterfaceType type, string description = "", OperationalStatus status = OperationalStatus.Up, IPAddress? address = null) =>
        new("{" + name + "}", name, description, type, status, [address ?? HomeIp]);

    [Fact]
    public void Adapter_kinds_are_fixed_words()
    {
        Assert.Equal(AdapterKinds.Wifi, AdapterKinds.Of(Adapter("WLAN", NetworkInterfaceType.Wireless80211)));
        Assert.Equal(AdapterKinds.Ethernet, AdapterKinds.Of(Adapter("Ethernet", NetworkInterfaceType.Ethernet)));
        // A guest's own adapter in a virtual machine is its real one.
        Assert.Equal(AdapterKinds.Ethernet, AdapterKinds.Of(Adapter("Ethernet", NetworkInterfaceType.Ethernet, "Microsoft Hyper-V Network Adapter")));
        Assert.Equal(AdapterKinds.Virtual, AdapterKinds.Of(Adapter("vEthernet (External)", NetworkInterfaceType.Ethernet, "Hyper-V Virtual Ethernet Adapter")));
        Assert.Equal(AdapterKinds.Virtual, AdapterKinds.Of(Adapter("vEthernet (WSL)", NetworkInterfaceType.Ethernet)));
        Assert.Equal(AdapterKinds.Vpn, AdapterKinds.Of(Adapter("Tailscale", NetworkInterfaceType.Unknown, "Tailscale Tunnel")));
        Assert.Equal(AdapterKinds.Vpn, AdapterKinds.Of(Adapter("Work", NetworkInterfaceType.Ppp)));
        Assert.Equal(AdapterKinds.Other, AdapterKinds.Of(Adapter("Bluetooth-Netzwerkverbindung", NetworkInterfaceType.Ethernet, "Bluetooth Device (Personal Area Network)")));
        Assert.Null(AdapterKinds.Of(Adapter("Loopback Pseudo-Interface 1", NetworkInterfaceType.Loopback, address: IPAddress.Loopback)));
        var facts = AdapterKinds.Facts([Adapter("WLAN", NetworkInterfaceType.Wireless80211, status: OperationalStatus.Down), Adapter("x", NetworkInterfaceType.Loopback)]);
        Assert.Equal(new AdapterFacts("{WLAN}", AdapterKinds.Wifi, false, true), Assert.Single(facts));
    }

    [Fact]
    public void Adapter_virtual_finds_a_virtual_choice_an_address_only_on_a_switch_and_a_vpn()
    {
        RemoteDiagnosticCheck Virtual(RemoteStatus status, params AdapterFacts[] adapters) => Run(new AdapterVirtualCheck(new FakeAdapters(adapters)), Context(status));
        var eth = new AdapterFacts("{eth}", AdapterKinds.Ethernet, true, true);
        var ok = Virtual(Status(), eth);
        Assert.Equal((RemoteCheckStates.Ok, "ethernet"), (ok.State, Param(ok, RemoteCheckParams.AdapterKind)));
        // The adapter in use is virtual (a name the filter did not know).
        var chosen = Virtual(Status(), new AdapterFacts("{eth}", AdapterKinds.Virtual, true, true));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.AdapterVirtual, "virtual"), (chosen.State, chosen.Code, Param(chosen, RemoteCheckParams.AdapterKind)));
        Assert.Equal(RemoteCheckStates.Warn, Virtual(Status(), new AdapterFacts("{eth}", AdapterKinds.Other, true, true)).State);
        // The private address sits only on a Hyper-V switch: EmberDeck finds no address.
        var onSwitch = Virtual(Status(false, RemoteReasons.NoAddress, interfaces: []),
            new AdapterFacts("{eth}", AdapterKinds.Ethernet, true, false), new AdapterFacts("{vswitch}", AdapterKinds.Virtual, true, true));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.AdapterVirtual, "virtual"), (onSwitch.State, onSwitch.Code, Param(onSwitch, RemoteCheckParams.AdapterKind)));
        // A VPN beside the home network: a hint.
        var vpn = Virtual(Status(), eth, new AdapterFacts("{vpn}", AdapterKinds.Vpn, true, false));
        Assert.Equal((RemoteCheckStates.Warn, "vpn"), (vpn.State, Param(vpn, RemoteCheckParams.AdapterKind)));
        Assert.Equal(RemoteCheckStates.Ok, Virtual(Status(), eth, new AdapterFacts("{vpn}", AdapterKinds.Vpn, false, false)).State);
        Assert.Equal(RemoteCheckCodes.NoAddress, Virtual(Status(false, RemoteReasons.NoAddress, interfaces: [])).Code);
    }

    [Fact]
    public void Adapter_choice_warns_when_chosen_automatically_between_networks()
    {
        var check = RemoteChecks.Standard.Single(c => c.Id == RemoteCheckIds.AdapterChoice);
        RemoteInterfaceInfo[] apart = [new("{eth}", "Ethernet", Home), new("{wlan}", "WLAN", OtherNet)];
        var multiple = Run(check, Context(Status(interfaces: apart)));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.AdapterMultiple, "2"), (multiple.State, multiple.Code, Param(multiple, RemoteCheckParams.Count)));
        // Both in the same network, one adapter with two addresses, or chosen by hand: fine.
        Assert.Equal(RemoteCheckStates.Ok, Run(check, Context(Status(interfaces: [new("{eth}", "Ethernet", Home), new("{wlan}", "WLAN", SameNet)]))).State);
        Assert.Equal(RemoteCheckStates.Ok, Run(check, Context(Status(interfaces: [new("{eth}", "Ethernet", Home), new("{eth}", "Ethernet", OtherNet)]))).State);
        Assert.Equal(RemoteCheckStates.Ok, Run(check, Context(Status(interfaceId: "{eth}", interfaces: apart))).State);
    }

    /* ---------------- port-free, self-reach-lan ---------------- */

    [Fact]
    public void Port_free_probes_only_while_EmberDeck_does_not_listen()
    {
        var port = RemoteConfig.DefaultPort;
        RemoteDiagnosticCheck Free(RemoteStatus status, params IPEndPoint[] listeners) => Run(new PortFreeCheck(new FakePorts(listeners)), Context(status));
        // Listening: its own listener, nothing to probe (the fake throws when asked).
        Assert.Equal(RemoteCheckStates.Ok, Run(new PortFreeCheck(new FakePorts(null)), Context(Status())).State);
        Assert.Equal(RemoteCheckCodes.PortInUse, Free(Status(false, RemoteReasons.PortInUse)).Code);
        var taken = Free(Status(false, RemoteReasons.PublicProfile), new IPEndPoint(IPAddress.Any, port));
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.PortInUse, "lan"), (taken.State, taken.Code, Param(taken, RemoteCheckParams.Listener)));
        Assert.Equal("loopback", Param(Free(Status(false, RemoteReasons.PublicProfile), new IPEndPoint(IPAddress.Loopback, port)), RemoteCheckParams.Listener));
        Assert.Equal(RemoteCheckStates.Ok, Free(Status(false, RemoteReasons.PublicProfile), new IPEndPoint(IPAddress.Any, port + 1)).State);
    }

    [Fact]
    public void Self_reach_says_whether_the_server_answers_on_its_LAN_address()
    {
        RemoteDiagnosticCheck Reach(RemoteStatus status, int? answer) => Run(new SelfReachCheck(new FakeSelf(answer)), Context(status));
        Assert.Equal(RemoteCheckStates.Ok, Reach(Status(), 200).State);
        Assert.Equal((RemoteCheckStates.Fail, RemoteCheckCodes.SelfUnreachable), (Reach(Status(), null).State, Reach(Status(), null).Code));
        Assert.Equal(RemoteCheckCodes.SelfUnreachable, Reach(Status(), 421).Code);
        Assert.Equal((RemoteCheckStates.Unknown, RemoteCheckCodes.NotRun), (Reach(Status(false, RemoteReasons.PublicProfile), 200).State, Reach(Status(false, RemoteReasons.PublicProfile), 200).Code));
        Assert.Equal(RemoteCheckCodes.Off, Reach(Status(false, RemoteReasons.Off), 200).Code);
        // The address goes to the probe only, never into the result.
        var asked = new FakeSelf(200);
        var ok = Run(new SelfReachCheck(asked), Context(Status()));
        Assert.Equal(HomeIp, asked.Asked);
        Assert.Null(ok.Params);
    }

    [Fact]
    public async Task SelfProbe_sends_HEAD_with_the_host_header_and_no_proxy()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        var serve = Task.Run(async () =>
        {
            using var client = await listener.AcceptTcpClientAsync();
            using var stream = client.GetStream();
            var buffer = new byte[4096];
            var text = new StringBuilder();
            while (!text.ToString().Contains("\r\n\r\n", StringComparison.Ordinal))
            {
                var read = await stream.ReadAsync(buffer);
                if (read == 0) break;
                text.Append(Encoding.ASCII.GetString(buffer, 0, read));
            }
            await stream.WriteAsync(Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"));
            return text.ToString();
        });
        Assert.Equal(200, await new SelfProbe().HeadAsync(IPAddress.Loopback, port, CancellationToken.None));
        var request = await serve;
        Assert.StartsWith("HEAD / HTTP/1.1\r\n", request, StringComparison.Ordinal);
        Assert.Contains("\r\nHost: 127.0.0.1:" + port + "\r\n", request, StringComparison.Ordinal);
        listener.Stop();
        // Nothing listens any more: no answer, no exception.
        Assert.Null(await new SelfProbe().HeadAsync(IPAddress.Loopback, port, CancellationToken.None));
    }

    /* ---------------- phone-reached ---------------- */

    [Fact]
    public void Phone_reached_counts_only_signals_since_the_pairing_started()
    {
        var check = RemoteChecks.Standard.Single(c => c.Id == RemoteCheckIds.PhoneReached);
        // Opened 60 s ago (the manual code lives 10 minutes).
        RemotePairingInfo Opened(TimeSpan ago) => new("http://example.invalid/", "AAAA-BBBB-CCCC-DDDD", T0 - ago + RemotePairing.QrLifetime, T0 - ago + RemotePairing.ManualLifetime);
        RemoteRefusalSnapshot Served(DateTimeOffset lan) => new(RemoteRefusalCodes.All.ToDictionary(c => c, _ => 0L), null, null, lan);
        var quiet = Run(check, Context(Status(pairing: Opened(TimeSpan.FromSeconds(60))), refusals: Served(T0.AddMinutes(-5))));
        Assert.Equal((RemoteCheckStates.Warn, RemoteCheckCodes.NotReached, "lan"), (quiet.State, quiet.Code, Param(quiet, RemoteCheckParams.Listener)));
        var reached = Run(check, Context(Status(pairing: Opened(TimeSpan.FromSeconds(60))), refusals: Served(T0.AddSeconds(-10))));
        Assert.Equal((RemoteCheckStates.Ok, "lan"), (reached.State, Param(reached, RemoteCheckParams.Listener)));
        // Just opened: too early to say.
        Assert.Equal(RemoteCheckStates.Unknown, Run(check, Context(Status(pairing: Opened(TimeSpan.FromSeconds(5))))).State);
        // Without a pairing window every signal counts.
        Assert.Equal(RemoteCheckStates.Ok, Run(check, Context(Status(), refusals: Served(T0.AddMinutes(-5)))).State);
        // A refusal of the page from before the window does not count either.
        var oldRefusal = new RemoteRefusalSnapshot(RemoteRefusalCodes.All.ToDictionary(c => c, _ => 0L),
            new RemoteRefusal(RemoteRefusalCodes.HostMismatch, RemoteRouteClasses.Doc, false, T0.AddMinutes(-5)), null, null);
        Assert.Equal(RemoteCheckCodes.NotReached, Run(check, Context(Status(pairing: Opened(TimeSpan.FromSeconds(60))), refusals: oldRefusal)).Code);
    }

    /* ---------------- the runner with every check ---------------- */

    [Fact]
    public async Task Runner_runs_every_check_with_fake_probes()
    {
        var runner = new RemoteDiagnosisRunner(FakeProbes.Checks(
            new FirewallBlockState(true, false, 1, true),
            [new AdapterFacts("{eth}", AdapterKinds.Ethernet, true, true)],
            [], 200), () => T0);
        Assert.True(runner.TryStart(() => Context(Status(), new FakeFirewall { Rule = false, AddDeclinedAt = T0 }, NetworkCategory.Private)));
        await RemoteDiagnosisTests.Finished(runner);
        var results = runner.Results.ToDictionary(r => r.Id, r => r);
        Assert.Equal(RemoteCheckIds.All, runner.Results.Select(r => r.Id));
        Assert.DoesNotContain(runner.Results, r => r.State == RemoteCheckStates.Running || r.Code == RemoteCheckCodes.CheckFailed);
        Assert.Equal(RemoteCheckCodes.UacDeclined, results[RemoteCheckIds.FirewallRule].Code);
        Assert.Equal(RemoteCheckCodes.BlockRule, results[RemoteCheckIds.FirewallBlocking].Code);
        Assert.Equal(RemoteCheckStates.Ok, results[RemoteCheckIds.AdapterVirtual].State);
        Assert.Equal(RemoteCheckStates.Ok, results[RemoteCheckIds.SelfReachLan].State);
        Assert.Equal(RemoteCheckStates.Ok, results[RemoteCheckIds.PortFree].State);
        // No parameter carries an address or a name.
        foreach (var value in runner.Results.SelectMany(r => r.Params?.Values ?? []))
        {
            Assert.Matches(RemoteDiagnosticCheck.ValuePattern, value);
            Assert.DoesNotContain(".", value, StringComparison.Ordinal);
        }
    }

    /* ---------------- fakes ---------------- */

    private sealed class FakeNetwork(NetworkCategory category) : INetworkWatch
    {
        public event Action? Changed { add { } remove { } }
        public NetworkCategory CategoryFor(IPAddress local) => category;
        public IReadOnlyList<(string Id, string Name, IPAddress Address)> LanAddresses() => [];
        public void Watch(bool on) { }
    }

    private sealed class FakeFirewall : IFirewallRule
    {
        public bool? Rule { get; init; } = true;
        public DateTimeOffset? AddDeclinedAt { get; init; }
        public bool? Check(int port, string exe) => Rule;
        public Task<bool> AddAsync(int port, string exe, bool testCopy) => throw new NotSupportedException("The checks never add a rule.");
        public Task<bool> RemoveAsync(int port, string exe, bool testCopy) => throw new NotSupportedException("The checks never remove a rule.");
    }

    private sealed class FakeFirewallProbe(FirewallBlockState state) : IFirewallProbe
    {
        public IPAddress? Local { get; private set; }
        public FirewallBlockState Read(int port, string exe, IPAddress? local) { Local = local; return state; }
    }

    private sealed class FakeAdapters(AdapterFacts[] adapters) : IAdapterProbe
    {
        public IReadOnlyList<AdapterFacts> Adapters() => adapters;
    }

    private sealed class FakePorts(IPEndPoint[]? listeners) : IPortProbe
    {
        public IReadOnlyList<IPEndPoint> TcpListeners() => listeners ?? throw new InvalidOperationException("Not to be asked.");
    }

    private sealed class FakeSelf(int? answer) : ISelfProbe
    {
        public IPAddress? Asked { get; private set; }
        public Task<int?> HeadAsync(IPAddress address, int port, CancellationToken cancel) { Asked = address; return Task.FromResult(answer); }
    }
}

/// <summary>The standard checks with fixed probes, for tests that run the whole diagnosis (no firewall, adapter, port or
/// HTTP access of the test PC).</summary>
internal static class FakeProbes
{
    public static IReadOnlyList<IRemoteCheck> Checks(FirewallBlockState? firewall = null, IReadOnlyList<AdapterFacts>? adapters = null,
        IReadOnlyList<IPEndPoint>? listeners = null, int? selfAnswer = 200) =>
        RemoteChecks.With(new Firewall(firewall ?? new FirewallBlockState(true, false, 0, false)), new AdapterList(adapters ?? []), new Ports(listeners ?? []), new Self(selfAnswer));

    private sealed class Firewall(FirewallBlockState state) : IFirewallProbe { public FirewallBlockState Read(int port, string exe, IPAddress? local) => state; }
    private sealed class AdapterList(IReadOnlyList<AdapterFacts> list) : IAdapterProbe { public IReadOnlyList<AdapterFacts> Adapters() => list; }
    private sealed class Ports(IReadOnlyList<IPEndPoint> list) : IPortProbe { public IReadOnlyList<IPEndPoint> TcpListeners() => list; }
    private sealed class Self(int? answer) : ISelfProbe { public Task<int?> HeadAsync(IPAddress address, int port, CancellationToken cancel) => Task.FromResult(answer); }
}

using System.Net;
using System.Net.NetworkInformation;
using EmberDeck.Services.Remote;
using Xunit.Abstractions;

namespace EmberDeck.Tests;

/// <summary>The PC's network for the phone and tablet display (E6): private LAN addresses of real adapters only, the
/// Windows network profile, and a change signal fast enough to stop the server within five seconds.</summary>
public sealed class NetworkWatchTests(ITestOutputHelper output)
{
    // Addresses built from bytes: artificial test values (no real network).
    private static IPAddress V4(byte a, byte b, byte c, byte d) => new([a, b, c, d]);
    private static IPAddress Ula() => new([0xfd, 0x12, 0x34, 0x56, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    private static IPAddress LinkLocal() => new([0xfe, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7]);

    private static NetworkWatch.Adapter Adapter(string id, string name, string description, IPAddress[] addresses,
        NetworkInterfaceType type = NetworkInterfaceType.Ethernet, OperationalStatus status = OperationalStatus.Up) =>
        new(id, name, description, type, status, addresses);

    [Fact]
    public void Lan_addresses_skip_virtual_adapters()
    {
        var home = V4(192, 168, 0, 20);
        var wlan = V4(10, 0, 0, 7);
        var found = NetworkWatch.Filter(
        [
            Adapter("{eth}", "Ethernet", "Intel(R) Ethernet Connection", [Ula(), LinkLocal(), home, V4(203, 0, 113, 5)]),
            Adapter("{wsl}", "vEthernet (WSL)", "Hyper-V Virtual Ethernet Adapter", [V4(172, 20, 0, 1)]),
            Adapter("{hv}", "vEthernet (Default Switch)", "Hyper-V Virtual Ethernet Adapter #2", [V4(172, 21, 0, 1)]),
            Adapter("{docker}", "vEthernet (DockerNAT)", "Docker Desktop", [V4(10, 0, 75, 1)]),
            Adapter("{vbox}", "Ethernet 3", "VirtualBox Host-Only Ethernet Adapter", [V4(192, 168, 56, 1)]),
            Adapter("{wg}", "Heim-VPN", "WireGuard Tunnel", [V4(10, 6, 0, 2)]),
            Adapter("{ts}", "Tailscale", "Tailscale Tunnel", [V4(100, 64, 0, 3)]),
            Adapter("{tap}", "Ethernet 4", "TAP-Windows Adapter V9", [V4(10, 8, 0, 6)]),
            // A tunnel that Windows lists as Ethernet (only its name says so).
            Adapter("{corp}", "Firmen-Tunnel", "Sophos Ethernet Adapter", [V4(10, 9, 0, 2)]),
            Adapter("{tun}", "Teredo", "Teredo Tunneling Pseudo-Interface", [Ula()], NetworkInterfaceType.Tunnel),
            Adapter("{lo}", "Loopback Pseudo-Interface 1", "Software Loopback Interface 1", [IPAddress.Loopback], NetworkInterfaceType.Loopback),
            Adapter("{down}", "Ethernet 2", "Realtek PCIe GbE", [V4(192, 168, 0, 30)], status: OperationalStatus.Down),
            Adapter("{wifi}", "WLAN", "Intel(R) Wi-Fi 6E AX211", [wlan], NetworkInterfaceType.Wireless80211),
            // In a virtual machine its own adapter is the real one.
            Adapter("{vm}", "Ethernet 5", "Microsoft Hyper-V Network Adapter", [V4(10, 1, 0, 4)]),
        ]);
        Assert.Equal(
            [("{eth}", "Ethernet", home), ("{wifi}", "WLAN", wlan), ("{vm}", "Ethernet 5", V4(10, 1, 0, 4)), ("{eth}", "Ethernet", Ula())],
            found);
    }

    [Fact]
    public void Network_profiles_map_from_the_network_list_manager()
    {
        Assert.Equal(NetworkCategory.Public, NetworkWatch.Map(0));
        Assert.Equal(NetworkCategory.Private, NetworkWatch.Map(1));
        Assert.Equal(NetworkCategory.Domain, NetworkWatch.Map(2));
        Assert.Equal(NetworkCategory.Unknown, NetworkWatch.Map(7));
    }

    /// <summary>A watch on stand-ins (finding A3-5/A3-6: independent of the PC's real network): the fingerprint the checks
    /// compare, and the handler Windows' address-change event would call.</summary>
    private sealed class FakeNetwork
    {
        private string _now = "{eth}|address|Private";
        public int Reads;
        public Action? Handler;
        public int Subscriptions;
        public void Change(string now) => Volatile.Write(ref _now, now);
        public NetworkWatch Watch() => new(() => { Interlocked.Increment(ref Reads); return Volatile.Read(ref _now); },
            handler => { Handler = handler; if (handler != null) Subscriptions++; });
    }

    private static async Task<TimeSpan> TimeToChanged(NetworkWatch watch, Action change)
    {
        var changed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        watch.Changed += () => changed.TrySetResult();
        var clock = System.Diagnostics.Stopwatch.StartNew();
        change();
        await changed.Task.WaitAsync(TimeSpan.FromSeconds(10));
        return clock.Elapsed;
    }

    [Fact]
    public async Task A_profile_change_is_reported_well_within_five_seconds()
    {
        // A profile change ("Privat" → "Öffentlich") comes without an address change: the next check sees it, then it is
        // settled; the controller then stops the server (about 1.5 s for the sessions' bye and close). Together within the
        // five seconds of E6.
        Assert.True(NetworkWatch.Check + NetworkWatch.SettleAtMost + TimeSpan.FromSeconds(1.5) <= TimeSpan.FromSeconds(5));
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        await WaitFor(() => Volatile.Read(ref network.Reads) >= 1);
        var took = await TimeToChanged(watch, () => network.Change("{eth}|address|Public"));
        // By design at most Check + Settle (3 s); measured with room for a busy machine.
        Assert.True(took < NetworkWatch.Check + NetworkWatch.Settle + TimeSpan.FromSeconds(1.5), $"reported after {took}");
    }

    [Fact]
    public async Task A_burst_of_address_changes_is_reported_once_within_the_settle_limit()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        var raised = 0;
        watch.Changed += () => Interlocked.Increment(ref raised);
        watch.Watch(true);
        Assert.NotNull(network.Handler);
        // An adapter flapping: a change every 200 ms keeps resetting the settle time, the signal still comes at the limit.
        var took = await TimeToChanged(watch, () => _ = Task.Run(async () =>
        {
            for (var i = 0; i < 15; i++) { network.Handler?.Invoke(); await Task.Delay(200); }
        }));
        Assert.True(took < NetworkWatch.SettleAtMost + TimeSpan.FromSeconds(1.5), $"reported after {took}");
        Assert.Equal(1, Volatile.Read(ref raised));
    }

    private static async Task WaitFor(Func<bool> condition)
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        while (!condition())
        {
            Assert.True(clock.Elapsed < TimeSpan.FromSeconds(5), "timed out");
            await Task.Delay(10);
        }
    }

    [Fact]
    public void This_pc_is_read_without_errors()
    {
        // The real adapters and their Windows profiles (COM Network List Manager). Only checks that reading works; the
        // values depend on the PC (written to the test output, never into the repository).
        var watch = new NetworkWatch();
        foreach (var (_, name, address) in watch.LanAddresses())
        {
            var category = watch.CategoryFor(address);
            Assert.True(Enum.IsDefined(category));
            output.WriteLine($"{name}: {category}");
        }
        Assert.Equal(NetworkCategory.Unknown, watch.CategoryFor(V4(203, 0, 113, 99)));
        // The list is kept (the status asks often) and read again only after a change or a while.
        Assert.Same(watch.LanAddresses(), watch.LanAddresses());
    }

    [Fact]
    public void Watching_can_be_switched_on_and_off_and_raises_nothing_while_quiet()
    {
        // On stand-ins (finding A3-5): the real network of the test machine may change at any time.
        var network = new FakeNetwork();
        using var watch = network.Watch();
        var raised = 0;
        watch.Changed += () => Interlocked.Increment(ref raised);
        watch.Watch(true);
        watch.Watch(true);
        Assert.Equal(1, network.Subscriptions);
        var handler = network.Handler;
        Assert.NotNull(handler);
        Thread.Sleep(300);
        watch.Watch(false);
        watch.Watch(false);
        Assert.Null(network.Handler);
        Assert.Equal(0, Volatile.Read(ref raised));
        // A late event after the end does nothing.
        handler!();
        Thread.Sleep(NetworkWatch.Settle + TimeSpan.FromMilliseconds(300));
        Assert.Equal(0, Volatile.Read(ref raised));
    }

    [Fact]
    public void Starting_to_watch_reads_the_addresses_anew()
    {
        // A list kept while not watching may be from before a network change (up to 10 s): switching the watch on (the
        // server is wanted) must not start on it.
        using var watch = new NetworkWatch();
        var kept = watch.LanAddresses();
        Assert.Same(kept, watch.LanAddresses());
        watch.Watch(true);
        Assert.NotSame(kept, watch.LanAddresses());
        watch.Watch(false);
    }
}

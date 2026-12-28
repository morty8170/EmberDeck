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
    /// compare, the handler Windows' address-change event would call, and time that passes only when the test says so.</summary>
    private sealed class FakeNetwork
    {
        private string _now = "{eth}|address|Private";
        public int Reads;
        public Action? Handler;
        public int Subscriptions;
        public string? LastRead;
        /// <summary>Runs once inside the next reading, after it has seen the network (a reading that takes its time).</summary>
        public Action? DuringRead;
        public HeldTime Time { get; } = new();
        /// <summary>When a change was reported.</summary>
        public List<TimeSpan> Reports { get; } = [];
        public void Change(string now) => Volatile.Write(ref _now, now);
        public NetworkWatch Watch(TimeProvider? time = null)
        {
            var watch = new NetworkWatch(Read, handler => { Handler = handler; if (handler != null) Subscriptions++; }, time ?? Time);
            watch.Changed += () => { lock (Reports) Reports.Add(Time.Passed); };
            return watch;
        }
        private string Read()
        {
            var seen = Volatile.Read(ref _now);
            Interlocked.Increment(ref Reads);
            Interlocked.Exchange(ref DuringRead, null)?.Invoke();
            return LastRead = seen;
        }
    }

    private static TimeSpan Ms(int ms) => TimeSpan.FromMilliseconds(ms);
    /// <summary>Longer than any check, settle time and limit together.</summary>
    private static readonly TimeSpan Long = TimeSpan.FromSeconds(20);

    [Fact]
    public void A_profile_change_is_reported_well_within_five_seconds()
    {
        // A profile change ("Privat" → "Öffentlich") comes without an address change: the next check sees it, then it is
        // settled; the controller then stops the server (about 1.5 s for the sessions' bye and close). Together within the
        // five seconds of E6.
        Assert.True(NetworkWatch.Check + NetworkWatch.SettleAtMost + TimeSpan.FromSeconds(1.5) <= TimeSpan.FromSeconds(5));
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.Pass(Ms(1)); // the first check has read; the change comes right behind it, the longest way
        network.Change("{eth}|address|Public");
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Check + NetworkWatch.Settle], network.Reports);
    }

    [Fact]
    public void A_burst_of_address_changes_is_reported_once_within_the_settle_limit()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        Assert.NotNull(network.Handler);
        // An adapter flapping: a change every 200 ms keeps resetting the settle time, the signal still comes at the limit.
        for (var i = 0; i < 8; i++) { network.Handler(); network.Time.Pass(Ms(200)); }
        Assert.Equal([NetworkWatch.SettleAtMost], network.Reports);
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.SettleAtMost], network.Reports);
    }

    [Fact]
    public void A_change_at_the_limit_while_the_callback_waits_for_a_thread_is_not_a_second_report()
    {
        // GitHub, 2026-12-28: the timer had fired at the limit, its callback still waited for a thread, and the next change
        // of the same burst armed it again.
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        for (var i = 0; i < 7; i++) { network.Handler!(); network.Time.Pass(Ms(200)); }
        network.Handler!();
        network.Time.Advance(Ms(100));
        Assert.Equal(1, network.Time.Waiting);
        network.Handler!();
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.SettleAtMost], network.Reports);
    }

    [Fact]
    public void A_change_before_the_limit_while_the_callback_waits_for_a_thread_is_not_a_second_report()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        network.Handler!();
        network.Time.Advance(NetworkWatch.Settle);
        Assert.Equal(1, network.Time.Waiting);
        network.Handler!(); // still flapping: settle on, at most up to the limit
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.SettleAtMost], network.Reports);
    }

    [Fact]
    public void A_change_while_a_report_reads_is_reported_too()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        network.Handler!();
        network.Time.Advance(NetworkWatch.Settle);
        network.DuringRead = () => { network.Change("{eth}|other|Private"); network.Handler!(); };
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Settle, NetworkWatch.Settle * 2], network.Reports);
        Assert.Equal("{eth}|other|Private", network.LastRead);
    }

    [Fact]
    public void A_change_while_the_report_is_taken_is_reported_too()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        var more = true;
        watch.Changed += () => { if (more) { more = false; network.Handler!(); } };
        watch.Watch(true);
        network.Handler!();
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Settle, NetworkWatch.Settle * 2], network.Reports);
    }

    [Theory]
    [InlineData(false)] // Windows said it, no check has seen it yet
    [InlineData(true)]  // a check had already seen it: the next one finds no difference to what it knows
    public void A_report_whose_reading_fails_is_made_up_for_by_the_next_check(bool checkSawIt)
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        network.Change("{eth}|address|Public");
        if (checkSawIt) network.Time.Pass(NetworkWatch.Check);
        else network.Handler!();
        network.Time.Advance(NetworkWatch.Settle);
        network.DuringRead = () => throw new InvalidOperationException("test");
        network.Time.RunWaiting(); // the report
        Assert.Null(network.DuringRead);
        Assert.Empty(network.Reports);
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Check * (checkSawIt ? 2 : 1) + NetworkWatch.Settle], network.Reports);
    }

    [Fact]
    public void A_listener_that_fails_is_not_told_again_and_again()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Changed += () => throw new InvalidOperationException("test");
        watch.Watch(true);
        network.Handler!();
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Settle], network.Reports);
    }

    [Fact]
    public void A_change_right_after_switching_on_is_reported()
    {
        // The controller reads the network right after it has switched the watch on. What changes from then on must be
        // reported, also when no thread was free for a check yet.
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Change("{eth}|address|Public");
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Check + NetworkWatch.Settle], network.Reports);
    }

    [Fact]
    public void A_first_reading_that_fails_does_not_hide_a_change()
    {
        // Nobody knows what the network was like: the next check has it looked at once more, and only once.
        var network = new FakeNetwork();
        using var watch = network.Watch();
        network.DuringRead = () => throw new InvalidOperationException("test");
        watch.Watch(true);
        network.Time.RunWaiting();
        Assert.Null(network.DuringRead);
        network.Change("{eth}|address|Public");
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Check + NetworkWatch.Settle], network.Reports);
    }

    [Fact]
    public void A_check_that_sees_the_change_while_the_report_reads_it_does_not_report_it_again()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        network.Time.Advance(NetworkWatch.Check - NetworkWatch.Settle);
        network.Handler!();
        network.Time.Advance(Ms(900));
        network.Change("{eth}|address|Public");
        network.Time.Advance(Ms(100)); // the report and the check fall due together
        var report = network.Time.Take();
        var check = network.Time.Take();
        network.DuringRead = () => { var other = new Thread(() => check()) { IsBackground = true }; other.Start(); Assert.True(other.Join(Hang)); };
        report();
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Check], network.Reports);
    }

    [Theory]
    [InlineData(false)] // the check read before the change: it must not take the older state for a new change
    [InlineData(true)]  // the check read the change itself: the report that waits already covers it
    public void A_slow_check_beside_a_report_does_not_make_a_second_one(bool checkSawIt)
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        network.Time.Advance(NetworkWatch.Check - NetworkWatch.Settle);
        network.Handler!();
        if (checkSawIt) network.Change("{eth}|address|Public");
        network.Time.Advance(NetworkWatch.Settle);
        var report = network.Time.Take();
        var check = network.Time.Take();
        Thread? other = null;
        network.DuringRead = () =>
        {
            network.Change("{eth}|address|Public");
            other = new Thread(() => report()) { IsBackground = true };
            other.Start();
            // The report either comes through or waits for this reading to end.
            Assert.True(SpinWait.SpinUntil(() => (other.ThreadState & (ThreadState.Stopped | ThreadState.WaitSleepJoin)) != 0, Hang));
        };
        check();
        Assert.True(other!.Join(Hang));
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.Check], network.Reports);
        Assert.Equal("{eth}|address|Public", network.LastRead);
    }

    /// <summary>Only ends a test that hangs; no time is judged.</summary>
    private static readonly TimeSpan Hang = TimeSpan.FromSeconds(60);

    [Theory]
    [InlineData(-3600)]
    [InlineData(3600)]
    public void A_jump_of_the_clock_neither_delays_nor_splits_the_report(int seconds)
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Handler!();
        network.Time.Pass(Ms(200));
        network.Time.SetClock(network.Time.GetUtcNow().AddSeconds(seconds));
        for (var i = 0; i < 7; i++) { network.Handler!(); network.Time.Pass(Ms(200)); }
        network.Time.Pass(Long);
        Assert.Equal([NetworkWatch.SettleAtMost], network.Reports);
    }

    [Fact]
    public async Task On_the_pcs_own_timers_a_change_is_reported()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch(TimeProvider.System);
        var changed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        watch.Changed += () => changed.TrySetResult();
        watch.Watch(true);
        network.Handler!();
        await changed.Task.WaitAsync(Hang);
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
        watch.Watch(true);
        watch.Watch(true);
        Assert.Equal(1, network.Subscriptions);
        var handler = network.Handler;
        Assert.NotNull(handler);
        network.Time.Pass(Long);
        Assert.True(network.Reads > 1); // it did look
        watch.Watch(false);
        watch.Watch(false);
        Assert.Null(network.Handler);
        Assert.Empty(network.Reports);
        // A late event after the end does nothing, and nothing is read any more.
        var reads = network.Reads;
        handler();
        network.Time.Pass(Long);
        Assert.Empty(network.Reports);
        Assert.Equal(reads, network.Reads);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)] // on again at once: the new watch starts afresh
    public void Switching_off_ends_a_report_whose_callback_waits(bool onAgain)
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        network.Handler!();
        network.Time.Advance(NetworkWatch.Settle);
        Assert.Equal(1, network.Time.Waiting);
        watch.Watch(false);
        if (onAgain) watch.Watch(true);
        network.Time.Pass(Long);
        Assert.Empty(network.Reports);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Switching_off_ends_a_report_that_reads(bool onAgain)
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        network.Handler!();
        network.Time.Advance(NetworkWatch.Settle);
        network.DuringRead = () => { watch.Watch(false); if (onAgain) watch.Watch(true); };
        network.Time.Pass(Long);
        Assert.Empty(network.Reports);
    }

    [Fact]
    public void A_check_of_an_earlier_watch_does_not_count_for_the_next_one()
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        // The first check still reads the older network while the watch ends and starts again on the newer one.
        network.DuringRead = () => { network.Change("{eth}|other|Private"); watch.Watch(false); watch.Watch(true); };
        network.Time.Pass(Long);
        Assert.Empty(network.Reports);
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public void A_reading_of_an_earlier_watch_does_not_cost_the_next_one_a_change(bool report, bool changeBeforeItEnds)
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        watch.Watch(true);
        network.Time.RunWaiting();
        if (report) network.Handler!();
        network.Time.Advance(report ? NetworkWatch.Settle : NetworkWatch.Check);
        var earlier = network.Time.Take();
        // On a thread of its own: a lock lets its own thread in again and would hide the fault.
        using var reads = new ManualResetEventSlim();
        using var goOn = new ManualResetEventSlim();
        network.DuringRead = () => { reads.Set(); goOn.Wait(Hang); };
        var other = new Thread(() => earlier()) { IsBackground = true };
        other.Start();
        Assert.True(reads.Wait(Hang));
        void End() { goOn.Set(); Assert.True(other.Join(Hang)); }

        watch.Watch(false);
        watch.Watch(true);
        var on = network.Time.Passed;
        network.Time.RunWaiting();
        if (!changeBeforeItEnds) End();
        network.Change("{eth}|address|Public");
        if (changeBeforeItEnds) End();
        network.Time.Pass(Long);
        Assert.Equal([on + NetworkWatch.Check + NetworkWatch.Settle], network.Reports);
    }

    [Fact]
    public void An_older_reading_of_the_adapters_does_not_replace_a_newer_one()
    {
        // A slow reading that began before a change must not become the kept list after a newer one has been read.
        NetworkWatch.Adapter Lan(byte d) => Adapter("{eth}", "Ethernet", "Intel(R) Ethernet Connection", [V4(192, 168, 0, d)]);
        NetworkWatch.Adapter Vpn(byte d) => Adapter("{ts}", "Tailscale", "Tailscale Tunnel", [V4(100, 64, 0, d)]);
        var reading = 0;
        NetworkWatch? watch = null;
        using var made = watch = new NetworkWatch(() => "", _ => { }, new HeldTime(), () =>
        {
            if (++reading > 1) return [Lan(2), Vpn(2)];
            Assert.Equal(V4(192, 168, 0, 2), watch!.LanAddresses().Single().Address); // the newer one, meanwhile
            return [Lan(1), Vpn(1)];
        });
        watch.LanAddresses();
        Assert.Equal(V4(192, 168, 0, 2), watch.LanAddresses().Single().Address);
        Assert.Equal(V4(100, 64, 0, 2), watch.Tailnet().Addresses.Single().Address);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-3600)] // the PC's clock was set back meanwhile
    public void An_unwatched_address_list_is_kept_for_ten_seconds_whatever_the_clock_says(int seconds)
    {
        var network = new FakeNetwork();
        using var watch = network.Watch();
        var kept = watch.LanAddresses();
        network.Time.SetClock(network.Time.GetUtcNow().AddSeconds(seconds));
        network.Time.Pass(TimeSpan.FromSeconds(9));
        Assert.Same(kept, watch.LanAddresses());
        network.Time.Pass(TimeSpan.FromSeconds(1));
        Assert.NotSame(kept, watch.LanAddresses());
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

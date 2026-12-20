using System.Net;
using System.Net.NetworkInformation;

namespace EmberDeck.Services;

/// <summary>
/// Throughput of the active network adapter (bytes since the last read) and latency to the router and to the
/// internet (1.1.1.1). Pings run in the background every 5 seconds, but only while the interface shows a ping
/// (network widget, the gaming view's ping tile, a built widget with a ping value): it asks with
/// <see cref="Ping"/> and renews that request (per holder, see <see cref="Holders"/>); without a renewal for
/// <see cref="Lease"/> pinging stops by itself.
/// </summary>
public sealed class NetworkService
{
    /// <summary>How long one request keeps the ping running (the interface renews it every few seconds).</summary>
    internal static readonly TimeSpan Lease = TimeSpan.FromSeconds(15);
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);

    private long _received, _sent;
    private DateTimeOffset _at;
    private string _adapterId = "";
    private double? _pingRouter, _pingInternet;
    private int _lossInternet;
    private readonly Queue<bool> _recent = new();
    private DateTimeOffset _pinged;
    private readonly Dictionary<string, DateTimeOffset> _wanted = [];
    private bool _pinging;
    private readonly object _gate = new();

    internal static readonly IPAddress DefaultTarget = IPAddress.Parse("1.1.1.1");
    /// <summary>Where the internet ping goes (settings → Formate → Ping-Ziel, profile setting "pingTarget").</summary>
    public IPAddress Target { get; set; } = DefaultTarget;

    /// <summary>The ping target of a profile: an IP address only (no host name, so pinging needs no name lookup);
    /// anything else, an unspecified, broadcast or multicast address, means the default 1.1.1.1.</summary>
    public static IPAddress TargetOf(JsonNode? profile)
    {
        try
        {
            return profile?["settings"]?["pingTarget"] is JsonValue value && value.TryGetValue<string>(out var text) && text.Length <= 45
                && IPAddress.TryParse(text, out var address) && text.Contains(address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? '.' : ':')
                && !address.Equals(IPAddress.Any) && !address.Equals(IPAddress.IPv6Any) && !address.Equals(IPAddress.Broadcast) && !address.IsIPv6Multicast
                && !(address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && address.GetAddressBytes()[0] is >= 224 and <= 239)
                ? address : DefaultTarget;
        }
        catch (InvalidOperationException) { return DefaultTarget; }
    }

    /// <summary>A holder's display shows a ping (<paramref name="enabled"/>) or no longer does; pinging goes on while
    /// any holder still shows it.</summary>
    public void Ping(string holder, bool enabled, DateTimeOffset? now = null)
    {
        lock (_gate)
        {
            var time = now ?? DateTimeOffset.UtcNow;
            if (enabled)
            {
                // A newly shown ping should not wait up to five seconds for its first value.
                if (!Wanted(time)) _pinged = default;
                _wanted[holder] = time + Lease;
            }
            else
            {
                _wanted.Remove(holder);
                if (!Wanted(time)) Stop();
            }
        }
    }

    /// <summary>The holder is gone (session ended): its request ends at once.</summary>
    public void Release(string holder) => Ping(holder, false);

    /// <summary>True while any holder's request is valid.</summary>
    internal bool Wanted(DateTimeOffset now) { lock (_gate) return _wanted.Values.Any(until => now < until); }

    /// <summary>The last internet ping in ms while something shows a ping, else null (the hardware history keeps it).</summary>
    public double? PingInternet { get { lock (_gate) return _pingInternet; } }

    /// <summary>True when <see cref="Read"/> at <paramref name="now"/> would start a ping; pure, for tests.</summary>
    internal bool PingDue(DateTimeOffset now) { lock (_gate) return Wanted(now) && !_pinging && now - _pinged > Interval; }

    // Old latency values and the loss history are not shown again after a pause.
    private void Stop()
    {
        _wanted.Clear();
        _pingRouter = null; _pingInternet = null;
        _recent.Clear(); _lossInternet = 0;
    }

    /// <summary>The adapter Windows uses for the internet (best route to 1.1.1.1), so a VPN or a second connection with a
    /// faster link does not show the wrong adapter; null when Windows does not say (then the fastest one is used).</summary>
    private static int? DefaultRouteIndex()
    {
        try { return GetBestInterface(BitConverter.ToUInt32(IPAddress.Parse("1.1.1.1").GetAddressBytes(), 0), out var index) == 0 ? (int)index : null; }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { return null; }
    }
    [System.Runtime.InteropServices.DllImport("iphlpapi.dll")] private static extern int GetBestInterface(uint destination, out uint index);

    /// <summary>How long the chosen adapter is kept; reading the gateways of all adapters is the expensive part of a
    /// read. A network change (address, availability) or a vanished adapter chooses again at once.</summary>
    internal static readonly TimeSpan AdapterCache = TimeSpan.FromSeconds(10);
    private (string? AdapterId, IPAddress? Gateway, DateTimeOffset At)? _chosen;
    private volatile bool _networkChanged;
    internal int AdapterLookups { get; private set; }
    public NetworkService()
    {
        NetworkChange.NetworkAddressChanged += (_, _) => _networkChanged = true;
        NetworkChange.NetworkAvailabilityChanged += (_, _) => _networkChanged = true;
    }
    /// <summary>The adapter with an IPv4 gateway that Windows uses for the internet (else the fastest one) and that
    /// gateway, or nulls.</summary>
    private (string? AdapterId, IPAddress? Gateway, DateTimeOffset At) Choose(NetworkSnapshot.Adapter[] adapters, DateTimeOffset now)
    {
        AdapterLookups++;
        var route = DefaultRouteIndex();
        var adapter = adapters
            .Where(a => a.Interface.NetworkInterfaceType != NetworkInterfaceType.Tunnel)
            .Select(a => (n: a.Interface, props: a.Interface.GetIPProperties()))
            .Where(x => x.props.GatewayAddresses.Any(g => g.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)))
            .OrderByDescending(x => route != null && x.props.GetIPv4Properties()?.Index == route).ThenByDescending(x => x.n.Speed).FirstOrDefault();
        return (adapter.n?.Id, adapter.n == null ? null : adapter.props.GatewayAddresses.First(g => g.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork).Address, now);
    }

    public object Read()
    {
        var now = DateTimeOffset.UtcNow;
        // The adapters and counters the sensor reader already took in this update (one enumeration instead of two).
        var adapters = NetworkSnapshot.Current();
        if (_networkChanged || _chosen is not { } known || now - known.At > AdapterCache
            || (known.AdapterId != null && !adapters.Any(a => a.Interface.Id == known.AdapterId)))
        { _networkChanged = false; _chosen = Choose(adapters, now); }
        var (chosenId, gateway, _) = _chosen.Value;
        var current = chosenId == null ? null : adapters.FirstOrDefault(a => a.Interface.Id == chosenId);
        if (current == null || gateway == null) return new { connected = false };
        var adapter = (n: current.Interface, gateway);
        var (down, up) = Rates(current.Interface.Id, current.Received, current.Sent, current.At);
        bool start;
        lock (_gate)
        {
            // An expired request (interface closed, view changed without saying so) ends like an explicit stop.
            if (!Wanted(now) && _wanted.Count > 0) Stop();
            start = Wanted(now) && !_pinging && now - _pinged > Interval;
            if (start) { _pinging = true; _pinged = now; }
        }
        if (start) _ = PingAsync(gateway);
        lock (_gate)
            return new
            {
                connected = true, name = adapter.n.Name, wireless = adapter.n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211,
                linkMbps = adapter.n.Speed > 0 ? adapter.n.Speed / 1_000_000 : (long?)null,
                downBytes = down, upBytes = up, pingRouter = _pingRouter, pingInternet = _pingInternet,
                lossPercent = _recent.Count == 0 ? (int?)null : _lossInternet * 100 / _recent.Count,
            };
    }

    private double? _down, _up;
    /// <summary>Bytes per second since the last reading of the same adapter. A second read of the same shared counters
    /// (an extra update right after a request) keeps the last rates instead of showing none.</summary>
    internal (double? Down, double? Up) Rates(string adapterId, long received, long sent, DateTimeOffset at)
    {
        if (adapterId == _adapterId && at == _at) return (_down, _up);
        double? down = null, up = null;
        if (adapterId == _adapterId && _at != default)
        {
            var seconds = (at - _at).TotalSeconds;
            if (seconds > 0.2) { down = Math.Max(0, (received - _received) / seconds); up = Math.Max(0, (sent - _sent) / seconds); }
        }
        _adapterId = adapterId; _received = received; _sent = sent; _at = at;
        (_down, _up) = (down, up);
        return (down, up);
    }

    private async Task PingAsync(IPAddress gateway)
    {
        double? router = null, internet = null; bool ok = false, failed = false;
        try
        {
            using var ping = new Ping();
            var routerReply = await ping.SendPingAsync(gateway, 1000);
            router = routerReply.Status == IPStatus.Success ? routerReply.RoundtripTime : null;
            var internetReply = await ping.SendPingAsync(Target, 1500);
            ok = internetReply.Status == IPStatus.Success;
            internet = ok ? internetReply.RoundtripTime : null;
        }
        catch (Exception ex) when (ex is PingException or InvalidOperationException) { failed = true; }
        finally
        {
            lock (_gate)
            {
                _pinging = false;
                // Stopped while the ping was under way: the result belongs to no one.
                if (Wanted(DateTimeOffset.UtcNow))
                {
                    _pingRouter = router; _pingInternet = internet;
                    if (!failed)
                    {
                        _recent.Enqueue(ok); if (!ok) _lossInternet++;
                        while (_recent.Count > 20) { if (!_recent.Dequeue()) _lossInternet--; }
                    }
                }
            }
        }
    }
}

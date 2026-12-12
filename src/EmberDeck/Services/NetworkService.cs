using System.Net;
using System.Net.NetworkInformation;

namespace EmberDeck.Services;

/// <summary>
/// Throughput of the active network adapter (bytes since the last read) and latency to the router and to the
/// internet (1.1.1.1). Pings run in the background every 5 seconds, but only while the interface shows a ping
/// (network widget, the gaming view's ping tile, a built widget with a ping value): it asks with
/// <see cref="Request"/> and renews that request; without a renewal for <see cref="Lease"/> pinging stops by itself.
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
    private DateTimeOffset _wantedUntil;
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

    /// <summary>The interface shows a ping (<paramref name="enabled"/>) or no longer does.</summary>
    public void Request(bool enabled, DateTimeOffset? now = null)
    {
        lock (_gate)
        {
            var time = now ?? DateTimeOffset.UtcNow;
            if (enabled)
            {
                // A newly shown ping should not wait up to five seconds for its first value.
                if (!Wanted(time)) _pinged = default;
                _wantedUntil = time + Lease;
            }
            else Stop();
        }
    }

    /// <summary>True while a request is valid.</summary>
    internal bool Wanted(DateTimeOffset now) => now < _wantedUntil;

    /// <summary>True when <see cref="Read"/> at <paramref name="now"/> would start a ping; pure, for tests.</summary>
    internal bool PingDue(DateTimeOffset now) { lock (_gate) return Wanted(now) && !_pinging && now - _pinged > Interval; }

    // Old latency values and the loss history are not shown again after a pause.
    private void Stop()
    {
        _wantedUntil = default;
        _pingRouter = null; _pingInternet = null;
        _recent.Clear(); _lossInternet = 0;
    }

    public object Read()
    {
        var adapter = NetworkInterface.GetAllNetworkInterfaces()
            .Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType is not (NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel))
            .Select(n => (n, props: n.GetIPProperties()))
            .Where(x => x.props.GatewayAddresses.Any(g => g.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)))
            .OrderByDescending(x => x.n.Speed).FirstOrDefault();
        if (adapter.n == null) return new { connected = false };
        var stats = adapter.n.GetIPStatistics();
        var now = DateTimeOffset.UtcNow;
        double? down = null, up = null;
        if (adapter.n.Id == _adapterId && _at != default)
        {
            var seconds = (now - _at).TotalSeconds;
            if (seconds > 0.2) { down = Math.Max(0, (stats.BytesReceived - _received) / seconds); up = Math.Max(0, (stats.BytesSent - _sent) / seconds); }
        }
        _adapterId = adapter.n.Id; _received = stats.BytesReceived; _sent = stats.BytesSent; _at = now;
        var gateway = adapter.props.GatewayAddresses.First(g => g.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork).Address;
        bool start;
        lock (_gate)
        {
            // An expired request (interface closed, view changed without saying so) ends like an explicit stop.
            if (!Wanted(now) && _wantedUntil != default) Stop();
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

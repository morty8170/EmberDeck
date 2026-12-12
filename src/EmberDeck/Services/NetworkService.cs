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
        // The adapters and counters the sensor reader already took in this update (one enumeration instead of two).
        var adapter = NetworkSnapshot.Current()
            .Where(a => a.Interface.NetworkInterfaceType != NetworkInterfaceType.Tunnel)
            .Select(a => (a, n: a.Interface, props: a.Interface.GetIPProperties()))
            .Where(x => x.props.GatewayAddresses.Any(g => g.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)))
            .OrderByDescending(x => x.n.Speed).FirstOrDefault();
        if (adapter.n == null) return new { connected = false };
        var (down, up) = Rates(adapter.n.Id, adapter.a.Received, adapter.a.Sent, adapter.a.At);
        var now = DateTimeOffset.UtcNow;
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
            var internetReply = await ping.SendPingAsync(IPAddress.Parse("1.1.1.1"), 1500);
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

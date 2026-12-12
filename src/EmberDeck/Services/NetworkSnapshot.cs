using System.Net.NetworkInformation;

namespace EmberDeck.Services;

/// <summary>
/// The network adapters that are up, with their byte counters, read once per update and shared by the sensor reader
/// (total rate of all adapters) and the network widget (main adapter). Before, each enumerated all adapters itself.
/// </summary>
internal static class NetworkSnapshot
{
    /// <param name="At">When the counters were read (rates divide by the time between two readings).</param>
    internal sealed record Adapter(NetworkInterface Interface, long Received, long Sent, DateTimeOffset At);

    private static readonly object Gate = new();
    private static Adapter[] _last = [];
    private static DateTimeOffset _at;

    /// <summary>Adapters that are up (loopback excluded), at most <see cref="ProcessList.MaxAge"/> old.</summary>
    public static Adapter[] Current() => Current(Read, DateTimeOffset.UtcNow);

    internal static Adapter[] Current(Func<DateTimeOffset, Adapter[]> read, DateTimeOffset now)
    {
        lock (Gate)
        {
            if (_at != default && now >= _at && now - _at < ProcessList.MaxAge) return _last;
            _last = read(now);
            _at = now;
            return _last;
        }
    }

    internal static void Reset() { lock (Gate) { _last = []; _at = default; } }

    private static Adapter[] Read(DateTimeOffset now) =>
        [.. NetworkInterface.GetAllNetworkInterfaces()
            .Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback)
            .Select(n => { var s = n.GetIPStatistics(); return new Adapter(n, s.BytesReceived, s.BytesSent, now); })];
}

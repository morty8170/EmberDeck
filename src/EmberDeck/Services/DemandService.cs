namespace EmberDeck.Services;

/// <summary>
/// Host data that is only collected while something on screen shows it (drives, wireless batteries, power plans,
/// network values, and the regular agent checks: "agents" while an agent or limits widget or the KI-Center is shown; a
/// shown ping also keeps the network read, see NetworkService.Ping). "sensors" makes the sensors follow every update
/// instead of every 15 s, "discord" keeps Discord's voice state checked (see HostSchedule). "processes" reads the top
/// programs (ProcessSampler) only while a hardware detail view is open, "hdr" HDR of the screens (HdrService) and "files" what
/// phones sent (RemoteFilesView) only while the panel shows it (for "hdr" a device asks "display.list"; "files" no device ever gets).
/// A display renews a topic every 10 s ("demand.set"); without a renewal for 25 s its lease is off again, so a
/// closed or reloaded interface never leaves a reader running. Leases belong to a holder (see <see cref="Holders"/>):
/// a topic is active while any holder's lease is.
/// </summary>
public sealed class DemandService
{
    public static readonly string[] Topics = ["storage", "batteries", "power", "network", "agents", "sensors", "discord", "processes", "hdr", "files"];
    private readonly Dictionary<string, Dictionary<string, DateTimeOffset>> _until = [];
    private readonly Func<DateTimeOffset> _now;
    private readonly object _gate = new();
    public DemandService(Func<DateTimeOffset>? now = null) => _now = now ?? (() => DateTimeOffset.UtcNow);

    public bool Set(string holder, string topic, bool enabled)
    {
        if (!Topics.Contains(topic)) throw new InvalidDataException("Unbekannte Datenquelle.");
        lock (_gate)
        {
            if (enabled)
            {
                if (!_until.TryGetValue(topic, out var holders)) _until[topic] = holders = [];
                holders[holder] = _now().AddSeconds(25);
            }
            else if (_until.TryGetValue(topic, out var holders))
            {
                holders.Remove(holder);
                if (holders.Count == 0) _until.Remove(topic);
            }
        }
        return true;
    }

    /// <summary>The holder is gone (session ended): all its leases end at once.</summary>
    public void Release(string holder)
    {
        lock (_gate)
        {
            foreach (var topic in _until.Keys.ToList())
            {
                _until[topic].Remove(holder);
                if (_until[topic].Count == 0) _until.Remove(topic);
            }
        }
    }

    /// <summary>True while any holder's lease for the topic is valid.</summary>
    public bool Active(string topic)
    {
        lock (_gate)
        {
            if (!_until.TryGetValue(topic, out var holders)) return false;
            var now = _now();
            return holders.Values.Any(until => until > now);
        }
    }
}

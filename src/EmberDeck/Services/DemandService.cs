namespace EmberDeck.Services;

/// <summary>
/// Host data that is only collected while something on screen shows it (drives, wireless batteries, power plans,
/// network values, and the regular agent checks: "agents" while an agent or limits widget or the KI-Center is shown; a
/// shown ping also keeps the network read, see NetworkService.Request). "sensors" makes the sensors follow every update
/// instead of every 15 s, "discord" keeps Discord's voice state checked (see HostSchedule).
/// The interface renews a topic every 10 s ("demand.set"); without a renewal for 25 s the topic is off again, so a
/// closed or reloaded interface never leaves a reader running.
/// </summary>
public sealed class DemandService
{
    public static readonly string[] Topics = ["storage", "batteries", "power", "network", "agents", "sensors", "discord"];
    private readonly Dictionary<string, DateTimeOffset> _until = [];
    private readonly Func<DateTimeOffset> _now;
    private readonly object _gate = new();
    public DemandService(Func<DateTimeOffset>? now = null) => _now = now ?? (() => DateTimeOffset.UtcNow);

    public bool Set(string topic, bool enabled)
    {
        if (!Topics.Contains(topic)) throw new InvalidDataException("Unbekannte Datenquelle.");
        lock (_gate)
        {
            if (enabled) _until[topic] = _now().AddSeconds(25);
            else _until.Remove(topic);
        }
        return true;
    }

    public bool Active(string topic) { lock (_gate) return _until.TryGetValue(topic, out var until) && until > _now(); }
}

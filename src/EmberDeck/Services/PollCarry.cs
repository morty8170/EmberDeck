namespace EmberDeck.Services;

/// <summary>
/// Parts of the regular update that report their changes (a version counted with their Changed event or read): Home
/// Assistant switches, the agents and Discord. The update builds and compares such a part only after a change and at
/// least every 30 s (values that age by themselves, such as limit windows); otherwise it keeps the part of the last update
/// as it is, without a new copy and without serialising it again only to find out that nothing changed.
/// </summary>
internal sealed class PollCarry
{
    public static readonly TimeSpan MaxAge = TimeSpan.FromSeconds(30);
    private readonly Dictionary<string, (long Version, DateTimeOffset At)> _built = [];

    /// <summary>True when the part must be built again: never built, another version, older than <see cref="MaxAge"/>
    /// or the clock was set back.</summary>
    public bool Due(string key, long version, DateTimeOffset now) =>
        !_built.TryGetValue(key, out var built) || built.Version != version || now < built.At || now - built.At >= MaxAge;

    public void Built(string key, long version, DateTimeOffset now) => _built[key] = (version, now);

    /// <summary>Moves the carried parts of the last state into the new one (the last state is replaced right after, in the
    /// same step). A part that a push replaced during the update is in the new state already and stays as it is. Returns
    /// the moved keys: they are known to equal what was sent.</summary>
    public static HashSet<string> Carry(JsonObject state, JsonNode last, IEnumerable<string> keys)
    {
        var moved = new HashSet<string>(StringComparer.Ordinal);
        if (last is not JsonObject old) return moved;
        foreach (var key in keys)
        {
            if (state.ContainsKey(key) || !old.TryGetPropertyValue(key, out var node)) continue;
            old.Remove(key);
            state[key] = node;
            moved.Add(key);
        }
        return moved;
    }

    /// <summary>The top-level keys of <paramref name="state"/> that differ from what was sent (removed keys as null);
    /// <paramref name="sent"/> is updated. Keys in <paramref name="unchanged"/> are not serialised.</summary>
    public static JsonObject Delta(JsonObject state, Dictionary<string, string> sent, IReadOnlySet<string> unchanged)
    {
        var delta = new JsonObject();
        foreach (var (key, value) in state)
        {
            if (unchanged.Contains(key) && sent.ContainsKey(key)) continue;
            var json = value?.ToJsonString() ?? "null";
            if (sent.TryGetValue(key, out var old) && old == json) continue;
            sent[key] = json; delta[key] = value?.DeepClone();
        }
        foreach (var key in sent.Keys.Where(k => !state.ContainsKey(k)).ToList()) { sent.Remove(key); delta[key] = null; }
        return delta;
    }
}

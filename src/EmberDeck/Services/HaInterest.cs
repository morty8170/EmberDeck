namespace EmberDeck.Services;

/// <summary>
/// The Home Assistant entities the displays show ("ha.watch"), one set per holder. The host sends the union; null
/// until some holder said so (then every controllable entity goes out).
/// </summary>
public sealed class HaInterest
{
    private readonly Dictionary<string, HashSet<string>> _byHolder = [];
    private readonly object _gate = new();

    /// <summary>Replaces what <paramref name="holder"/> shows.</summary>
    public void Set(string holder, IReadOnlyCollection<string> entities)
    {
        lock (_gate) _byHolder[holder] = new HashSet<string>(entities, StringComparer.Ordinal);
    }

    /// <summary>The holder is gone (session ended): its entities are no longer of interest.</summary>
    public void Release(string holder) { lock (_gate) _byHolder.Remove(holder); }

    /// <summary>Everything any holder shows, or null while nobody said anything.</summary>
    public IReadOnlySet<string>? Union()
    {
        lock (_gate)
        {
            if (_byHolder.Count == 0) return null;
            var all = new HashSet<string>(StringComparer.Ordinal);
            foreach (var set in _byHolder.Values) all.UnionWith(set);
            return all;
        }
    }
}

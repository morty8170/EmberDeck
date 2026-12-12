namespace EmberDeck.Services;

/// <summary>Counts, per part of the regular update, how many updates in a row had to use the fallback (time-out or
/// error). From three on the part's value counts as old and is marked as such instead of passing for current.</summary>
public sealed class PollParts
{
    public const int StaleAfter = 3;
    private readonly Dictionary<string, int> _misses = [];
    public void Record(string part, bool ok)
    {
        lock (_misses) _misses[part] = ok ? 0 : _misses.GetValueOrDefault(part) + 1;
    }
    public bool Stale(string part) { lock (_misses) return _misses.GetValueOrDefault(part) >= StaleAfter; }
}

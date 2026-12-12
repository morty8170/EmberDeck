namespace EmberDeck.Services;

/// <summary>At most <c>count</c> attempts within <c>window</c> (e.g. reloading the crashed interface): stops an endless
/// restart loop when something keeps failing.</summary>
public sealed class RestartBudget(int count, TimeSpan window)
{
    private readonly Queue<DateTime> _attempts = new();

    public bool TryUse(DateTime utcNow)
    {
        while (_attempts.Count > 0 && utcNow - _attempts.Peek() >= window) _attempts.Dequeue();
        if (_attempts.Count >= count) return false;
        _attempts.Enqueue(utcNow);
        return true;
    }
}

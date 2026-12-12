namespace EmberDeck.Services;

/// <summary>
/// One renewal at a time for a value that expires (an access token): callers that find it expired wait for the same
/// renewal instead of starting their own, and look again after waiting. Two parallel token refreshes with the same
/// refresh token can make the second one fail (the first rotated it) and end the connection.
/// </summary>
public sealed class RenewOnce<T> where T : class
{
    private readonly SemaphoreSlim _gate = new(1, 1);

    /// <param name="current">The value if it is still valid, otherwise null.</param>
    /// <param name="renew">Gets a new value (and stores it so <paramref name="current"/> returns it).</param>
    public async Task<T> GetAsync(Func<T?> current, Func<Task<T>> renew)
    {
        if (current() is { } valid) return valid;
        await _gate.WaitAsync();
        try { return current() ?? await renew(); }
        finally { _gate.Release(); }
    }
}

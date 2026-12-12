namespace EmberDeck.Services;

/// <summary>
/// Keeps one slow or failing part of the regular update from stopping the others: a slow part waits at most
/// <see cref="PartLimit"/> and then uses its fallback, a part that throws uses it too, and three misses in a row mark the
/// part as old (<see cref="PollParts"/>). Quick parts that may throw go through <see cref="Try{T}"/>. Problems are written
/// with Log.Warn/Log.Error, which count repeats of the same problem for 10 minutes and write them once, so a part that
/// keeps failing is logged at most every 10 minutes.
/// </summary>
public sealed class PollGuard(TimeSpan limit)
{
    /// <summary>The time limit of a slow part of the update.</summary>
    public static readonly TimeSpan PartLimit = TimeSpan.FromSeconds(8);
    private readonly PollParts _fallbacks = new();

    public PollGuard() : this(PartLimit) { }

    /// <summary>Waits at most 8 s for a slow part of the update. A part that takes longer keeps running in the background
    /// (the next update waits for that same run instead of starting a second one) and this update uses the fallback; a
    /// part that throws uses the fallback too. Both are logged at most every 10 minutes per part.</summary>
    public async Task<T> BoundedAsync<T>(string part, Task<T> task, T fallback)
    {
        try { var value = await task.WaitAsync(limit); _fallbacks.Record(part, true); return value; }
        catch (TimeoutException ex) { Log.Warn("poll-slow-" + part, ex); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); }
        _fallbacks.Record(part, false);
        return fallback;
    }

    /// <summary>True after three updates in a row that had to use the fallback for this part: its value is then marked
    /// as old instead of passing for current.</summary>
    public bool Stale(string part) => _fallbacks.Stale(part);

    /// <summary>A quick part of the update that may throw: logged (at most every 10 minutes), the update goes on.</summary>
    public static T? Try<T>(string part, Func<T> read, T? fallback)
    {
        try { return read(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); return fallback; }
    }

    public static void Try(string part, Action action)
    {
        try { action(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); }
    }
}

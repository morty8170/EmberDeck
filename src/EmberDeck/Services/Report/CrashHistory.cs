namespace EmberDeck.Services.Report;

/// <summary>Reads what Windows recorded about EmberDeck's recent crashes and the last session's end (on demand only).
/// CONTRACT STUB (owned by the context stream): keep the public signatures.</summary>
internal static class CrashHistory
{
    /// <summary>Crash facts since <paramref name="since"/> (default: the last 24 hours).</summary>
    public static CrashFacts Read(DateTimeOffset? since = null) => new(App.LastRunUnclean, false, 0, 0, 0, null, null, null, null);
}

/// <summary>Counts the embedded browser's process failures of this session.
/// CONTRACT STUB (owned by the context stream): keep the public signatures.</summary>
internal static class ProcessFailures
{
    public static ProcessFailureCounts Snapshot() => new(0, 0, 0, 0, 0, null, null, null);
}

/// <summary>Watches the interface thread with a cheap timer and counts hangs of 5 s or more.
/// CONTRACT STUB (owned by the context stream): keep the public signatures.</summary>
internal static class HangWatchdog
{
    public static HangFacts Snapshot() => new(0, 0, null);
}

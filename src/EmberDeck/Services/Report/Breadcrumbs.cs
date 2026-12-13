namespace EmberDeck.Services.Report;

/// <summary>The last host events in memory, written out only into a report or next to a serious error.
/// CONTRACT STUB (owned by the context stream): keep the public signatures.</summary>
internal static class Breadcrumbs
{
    /// <summary>Remembers one event. Area and key: own identifiers; value: a short token or null.</summary>
    public static void Add(string area, string key, string? value = null) { }

    /// <summary>The kept events, oldest first.</summary>
    public static IReadOnlyList<Breadcrumb> Snapshot() => [];
}

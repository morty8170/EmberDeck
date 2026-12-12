namespace EmberDeck.Services;

/// <summary>A file in the data folder while EmberDeck runs. Still there at the next start means the last run did not
/// end normally (crash, power cut, ended in the task manager).</summary>
public static class RunMarker
{
    private static string MarkerPath => AppPaths.FilePath("running.marker");
    /// <summary>Sets the marker; true when the previous run left it behind.</summary>
    public static bool Begin()
    {
        try
        {
            var unclean = File.Exists(MarkerPath);
            File.WriteAllText(MarkerPath, Environment.ProcessId.ToString(System.Globalization.CultureInfo.InvariantCulture));
            return unclean;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return false; }
    }
    public static void End()
    {
        try { File.Delete(MarkerPath); }
        // The next start then wrongly reports that this run did not end normally; the log says why.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("run-marker", ex); }
    }
}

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

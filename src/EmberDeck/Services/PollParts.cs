namespace EmberDeck.Services;

/// <summary>A file in the data folder while EmberDeck runs. Still there at the next start means the last run did not
/// end normally (crash, power cut, ended in the task manager). It holds the run's session id (as on its log lines),
/// start time (UTC), version and whether a hang was seen, so the next start knows which session ended and since when to look for what Windows
/// recorded about it (CrashHistory).</summary>
public static class RunMarker
{
    /// <summary>A run as its marker describes it. Fields a marker of an older version lacks are null; the start then
    /// falls back to the time the marker was written (at the start of that run).
    /// Hang: the hang watchdog reported a hang in that run (NoteHang).</summary>
    internal sealed record Run(string? Session, DateTimeOffset? Started, string? Version, bool Hang = false);
    private static string MarkerPath => AppPaths.FilePath("running.marker");
    /// <summary>The run that did not end normally (set by <see cref="Begin()"/>), or null after a normal end.</summary>
    internal static Run? Previous { get; private set; }

    /// <summary>Sets the marker; true when the previous run left it behind.</summary>
    public static bool Begin() => Begin(Log.Session, DateTimeOffset.UtcNow, AppInfo.Version);
    internal static bool Begin(string session, DateTimeOffset started, string version)
    {
        lock (Gate)
        {
            Reset();
            try
            {
                var path = MarkerPath;
                Previous = File.Exists(path) ? Parse(Read(path), File.GetLastWriteTimeUtc(path)) : null;
                var run = new Run(session, started, version);
                File.WriteAllText(path, Content(run));
                _run = run;
                return Previous != null;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return false; }
        }
    }

    private static readonly object Gate = new();
    /// <summary>This run while its marker is set (to write it back after a cancelled session end, or with a hang).</summary>
    private static Run? _run;
    private static bool _sessionEnding;
    /// <summary>Sets the marker again when the announced end did not come (see SessionEnding).</summary>
    private static ITimer? _rearm;
    /// <summary>How long an announced session end may take before EmberDeck counts it as cancelled.</summary>
    internal static readonly TimeSpan RearmAfter = TimeSpan.FromSeconds(60);

    private static string Content(Run run) => run.Hang
        ? JsonSerializer.Serialize(new { sid = run.Session, started = run.Started, version = run.Version, pid = Environment.ProcessId, hang = true })
        : JsonSerializer.Serialize(new { sid = run.Session, started = run.Started, version = run.Version, pid = Environment.ProcessId });

    private static void Reset() { _run = null; _sessionEnding = false; _rearm?.Dispose(); _rearm = null; }

    /// <summary>Windows announces the end of the session (shut down, restart, sign out, also with Fast Startup; an
    /// installer through the Restart Manager): the marker goes right away. Windows may end the process any time after
    /// WM_ENDSESSION, long before the window has closed and OnExit ran; that left the marker behind and the next start
    /// reported an unexpected end after every normal shutdown. Called on the window thread, only a file delete. Not every
    /// cancel reaches EmberDeck (WPF asks on its own window, which hears no WM_ENDSESSION false): without
    /// <see cref="SessionEnded"/> within <see cref="RearmAfter"/> the marker is set again.</summary>
    public static void SessionEnding() => SessionEnding(RearmAfter);
    internal static void SessionEnding(TimeSpan rearmAfter, TimeProvider? time = null)
    {
        lock (Gate)
        {
            if (_run == null || _sessionEnding) return;
            _sessionEnding = true;
            _rearm?.Dispose();
            ITimer? timer = null;
            // The callback waits for this lock, so it always sees its own timer; an older one does nothing.
            timer = _rearm = (time ?? TimeProvider.System).CreateTimer(_ => { lock (Gate) if (_rearm == timer) SessionContinues(); }, null, rearmAfter, Timeout.InfiniteTimeSpan);
            try { File.Delete(MarkerPath); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("run-marker", ex); }
        }
    }

    /// <summary>WM_ENDSESSION true: the session ends for certain (also a forced end without the query). The marker goes
    /// if it is still there, and nothing sets it again.</summary>
    public static void SessionEnded()
    {
        lock (Gate)
        {
            if (_run == null) return;
            _sessionEnding = true;
            _rearm?.Dispose(); _rearm = null;
            try { File.Delete(MarkerPath); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("run-marker", ex); }
        }
    }

    /// <summary>The announced end was cancelled (another program refused, WM_ENDSESSION false, or the grace time ran out):
    /// EmberDeck keeps running, so the marker is set again and a later crash still counts.</summary>
    public static void SessionContinues()
    {
        lock (Gate)
        {
            _rearm?.Dispose(); _rearm = null;
            if (_run == null || !_sessionEnding) return;
            try { File.WriteAllText(MarkerPath, Content(_run)); _sessionEnding = false; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("run-marker", ex); }
        }
    }

    /// <summary>The hang watchdog reported a hang: the marker says so, so the next start reports an unclean end of this
    /// run even when Windows shut down normally afterwards and wrote no hang event (CrashHistory's shutdown check).
    /// Written once per run; while the session ends only remembered.</summary>
    public static void NoteHang()
    {
        lock (Gate)
        {
            if (_run == null || _run.Hang) return;
            _run = _run with { Hang = true };
            if (_sessionEnding) return;
            try { File.WriteAllText(MarkerPath, Content(_run)); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("run-marker", ex); }
        }
    }

    private static string? Read(string path)
    {
        try { return new FileInfo(path).Length <= 4096 ? File.ReadAllText(path) : null; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return null; /* still a marker: the run counts as unclean without details */ }
    }

    /// <summary>Reads a marker's content: a session of four hex characters, a start time and a version token are kept,
    /// anything else is dropped. A marker of an older version (only the process id) or a cut-off one gives the time it
    /// was written as the start.</summary>
    internal static Run Parse(string? text, DateTime writtenUtc)
    {
        var fallback = new Run(null, new DateTimeOffset(DateTime.SpecifyKind(writtenUtc, DateTimeKind.Utc)), null);
        if (string.IsNullOrWhiteSpace(text) || text.TrimStart()[0] != '{') return fallback;
        try
        {
            if (JsonNode.Parse(text) is not JsonObject marker) return fallback;
            string? Text(string key) => marker[key] is JsonValue value && value.TryGetValue<string>(out var s) ? s : null;
            var session = Text("sid") is { Length: 4 } sid && sid.All(char.IsAsciiHexDigit) ? sid : null;
            var started = Text("started") is { } stamp && DateTimeOffset.TryParse(stamp, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal, out var at) ? at : fallback.Started;
            var version = Text("version") is { Length: > 0 and <= 20 } v && Report.Breadcrumbs.IsToken(v) ? v : null;
            var hang = marker["hang"] is JsonValue flag && flag.TryGetValue<bool>(out var h) && h;
            return new Run(session, started, version, hang);
        }
        catch (JsonException) { return fallback; /* a damaged marker still means an unclean end */ }
    }
    public static void End()
    {
        lock (Gate) Reset();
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

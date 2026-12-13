namespace EmberDeck.Services;

// The detailed log of "Problem melden" ("Ausführliches Protokoll für die nächste Sitzung"): extra lines (level V) from
// a few points of the host, written only while it is on. Off, a Log.Debug call costs one field read.
public static partial class Log
{
    /// <summary>File in the data folder that keeps the detailed log on across one restart.</summary>
    internal const string VerboseFile = "verbose-log.json";
    /// <summary>The detailed log switches itself off after this long at the latest.</summary>
    internal static readonly TimeSpan VerboseLimit = TimeSpan.FromHours(24);
    private static volatile bool _verbose;
    private static long _verboseUntil;

    /// <summary>Whether the detailed log is on. A caller whose detail costs something to build checks this first.</summary>
    public static bool Verbose => _verbose;

    /// <summary>A line of the detailed log (level V): only while it is on, nothing otherwise. Like every line it holds
    /// short technical facts (counts, durations, own state names), never text from outside.</summary>
    public static void Debug(string area, string detail)
    {
        if (!_verbose) return;
        var now = DateTimeOffset.UtcNow;
        if (now.ToUnixTimeMilliseconds() >= Interlocked.Read(ref _verboseUntil)) { SwitchVerbose(false, now, AppPaths.FilePath(VerboseFile)); return; }
        Write("V", area, null, detail, now);
    }

    /// <summary>What <see cref="VerboseFile"/> holds: until when at the latest (Unix ms), the session that switched it
    /// on, and the next session (the one it was meant for) once that has started.</summary>
    internal sealed record VerboseMode(long Until, string By, string? Next);

    /// <summary>The decision at a session's start: the mode to keep (null: delete the file) and whether it is on.
    /// "For the next session": on during the rest of the session that switched it on and the whole next one, at most
    /// <see cref="VerboseLimit"/>; the session after that finds it ended.</summary>
    internal static (VerboseMode? Keep, bool On) VerboseAtStart(VerboseMode? saved, string session, DateTimeOffset now)
    {
        if (saved == null || now.ToUnixTimeMilliseconds() >= saved.Until || saved.Until - now.ToUnixTimeMilliseconds() > (long)VerboseLimit.TotalMilliseconds) return (null, false);
        if (saved.Next == null) return (saved with { Next = session }, true);
        return saved.Next == session ? (saved, true) : (null, false);
    }

    /// <summary>At start (once the single-instance check passed): reads <see cref="VerboseFile"/> and applies
    /// <see cref="VerboseAtStart"/>.</summary>
    public static void BeginVerbose() => BeginVerbose(AppPaths.FilePath(VerboseFile), Session, DateTimeOffset.UtcNow);
    internal static bool BeginVerbose(string path, string session, DateTimeOffset now)
    {
        var (keep, on) = VerboseAtStart(ReadMode(path), session, now);
        try
        {
            if (keep != null) AtomicFile.WriteAllText(path, JsonSerializer.Serialize(new { until = keep.Until, by = keep.By, next = keep.Next }));
            else if (File.Exists(path)) File.Delete(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Warn("verbose-log", ex); }
        Apply(on ? keep!.Until : null);
        if (on) Info("verbose", "on");
        return on;
    }

    /// <summary>Switches the detailed log on (for the rest of this session and the next one, at most 24 h) or off.
    /// Returns until when it runs (Unix ms) or null when it is off.</summary>
    public static long? SwitchVerbose(bool on) => SwitchVerbose(on, DateTimeOffset.UtcNow, AppPaths.FilePath(VerboseFile));
    internal static long? SwitchVerbose(bool on, DateTimeOffset now, string path)
    {
        long? until = on ? now.Add(VerboseLimit).ToUnixTimeMilliseconds() : null;
        try
        {
            if (until is { } end) AtomicFile.WriteAllText(path, JsonSerializer.Serialize(new { until = end, by = Session, next = (string?)null }));
            else if (File.Exists(path)) File.Delete(path);
        }
        // Not kept across the restart then; it still runs in this session.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Warn("verbose-log", ex); }
        var was = _verbose;
        Apply(until);
        if (was != on) { Info("verbose", on ? "on" : "off"); Report.Breadcrumbs.Add("log", "verbose", on ? "on" : "off"); }
        return until;
    }

    /// <summary>Until when the detailed log runs (Unix ms), or null when it is off or its time is over.</summary>
    public static long? VerboseUntil(DateTimeOffset now)
    {
        if (!_verbose) return null;
        var until = Interlocked.Read(ref _verboseUntil);
        return now.ToUnixTimeMilliseconds() < until ? until : null;
    }

    private static void Apply(long? until)
    {
        Interlocked.Exchange(ref _verboseUntil, until ?? 0);
        _verbose = until != null;
    }

    private static VerboseMode? ReadMode(string path)
    {
        try
        {
            if (AtomicFile.TryReadJson(path, "verbose-log") is not { } node) return null;
            if (node["until"] is not JsonValue until || !until.TryGetValue<long>(out var end)) return null;
            string? Text(string key) => node[key] is JsonValue value && value.TryGetValue<string>(out var text) && text.Length <= 8 ? text : null;
            return new VerboseMode(end, Text("by") ?? "", Text("next"));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException) { Warn("verbose-log", ex); return null; }
    }
}

using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services;

public static class JsonOptions
{
    public static readonly JsonSerializerOptions Default = new(JsonSerializerDefaults.Web);
    public static readonly JsonSerializerOptions Pretty = new(Default) { WriteIndented = true };
    public static JsonNode Node(object value) => JsonSerializer.SerializeToNode(value, Default)!;
}
public static class AppPaths
{
    /// <summary>File next to EmberDeck.exe that makes it a portable copy: all data then lives in .\data.</summary>
    public const string PortableMarker = "EmberDeck.portable";
    /// <summary>Windows PowerShell by full path. A bare "powershell.exe" is looked up in the working directory first
    /// (CreateProcess, ShellExecute, cmd), so a project folder could put its own program in its place.</summary>
    public static string PowerShell { get; } = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
    public static string DefaultRoot { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EmberDeck");
    public static string Root { get; private set; } = DefaultRoot;
    public static bool Portable { get; private set; }
    /// <summary>Not the normal per-user folder (portable copy or --data-dir for tests and a clean first run).</summary>
    public static bool Isolated => !string.Equals(Path.GetFullPath(Root), Path.GetFullPath(DefaultRoot), StringComparison.OrdinalIgnoreCase);
    /// <summary>A copy started with --data-dir (tests, showcase pictures, trying things out), not a portable copy.
    /// Whether a program drives it: AgentStart.DrivenCopy.</summary>
    public static bool TestCopy => Isolated && !Portable;
    public static string FilePath(string name) { Directory.CreateDirectory(Root); return Path.Combine(Root, name); }
    /// <summary>
    /// Chooses the data folder once at start-up, before anything reads or writes data: --data-dir=&lt;path&gt;
    /// wins, then the portable marker next to the executable, otherwise %LOCALAPPDATA%\EmberDeck.
    /// </summary>
    public static void Configure(IEnumerable<string> args, string baseDirectory)
    {
        var explicitDir = args.FirstOrDefault(a => a.StartsWith("--data-dir=", StringComparison.Ordinal))?["--data-dir=".Length..].Trim('"');
        if (!string.IsNullOrWhiteSpace(explicitDir)) { Root = Path.GetFullPath(explicitDir); Portable = false; return; }
        if (File.Exists(Path.Combine(baseDirectory, PortableMarker))) { Root = Path.Combine(baseDirectory, "data"); Portable = true; return; }
        Root = DefaultRoot; Portable = false;
    }
}
public static partial class Log
{
    private static readonly object Gate = new();
    /// <summary>Four hex characters per program run, on every line, so lines of one session belong together.</summary>
    internal static readonly string Session = Convert.ToHexString(RandomNumberGenerator.GetBytes(2));
    /// <summary>Window in which repeats of the same problem are only counted.</summary>
    internal static readonly TimeSpan RepeatWindow = TimeSpan.FromMinutes(10);
    private static readonly Dictionary<string, (DateTimeOffset Since, int Repeats)> Seen = [];
    /// <summary>Lines one area may write per <see cref="BudgetWindow"/>; further lines are only counted (see Write).</summary>
    internal const int AreaBudget = 20;
    internal static readonly TimeSpan BudgetWindow = TimeSpan.FromMinutes(1);
    private static readonly Dictionary<string, (DateTimeOffset Since, int Written)> Budget = [];
    /// <summary>Log files not written for this long are deleted (at start and once a day while EmberDeck runs).</summary>
    internal static readonly TimeSpan Retention = TimeSpan.FromDays(14);
    /// <summary>Size at which emberdeck.log becomes emberdeck.log.1; larger while the detailed log is on.</summary>
    internal const long RotateBytes = 2_000_000, VerboseRotateBytes = 10_000_000;
    internal static readonly string[] LogFiles = ["emberdeck.log", "emberdeck.log.1"];
    private static DateTime _prunedAt;
    /// <summary>Areas whose errors mean EmberDeck itself failed (unhandled errors): the last host events go with them.</summary>
    private static readonly HashSet<string> SeriousAreas = new(StringComparer.Ordinal) { "fatal", "ui", "task" };
    /// <summary>At most one line with the last host events per this window (a crash loop writes it once).</summary>
    internal static readonly TimeSpan BreadcrumbWindow = TimeSpan.FromMinutes(5);
    private static DateTimeOffset _breadcrumbsAt = DateTimeOffset.MinValue;

    /// <summary>Every line as it would be written, before repeats and the budget hold any back. Nobody listens but tests that
    /// search the log for something that must never get there: a line that was only counted would hide it from them.</summary>
    internal static event Action<string>? Offered;

    private static string Truncate(string text) => text.Length > 120 ? text[..120] : text;

    /// <summary>Something failed. Repeats of the same problem (area, type, code, detail) within 10 minutes are counted
    /// and written once as "repeated" with the next occurrence after that. An unhandled error (area fatal, ui or task)
    /// also writes the last 20 host events (Breadcrumbs) as one line, at most once in 5 minutes.</summary>
    /// <param name="detail">Optional short technical detail without personal data (e.g. an API path and a wait time).</param>
    public static void Error(string area, Exception error, string? detail = null)
    {
        var now = DateTimeOffset.UtcNow;
        if (Write("E", area, error, detail, now) && SeriousAreas.Contains(area)) WriteBreadcrumbs(now);
    }

    /// <summary>One line "breadcrumbs" with the newest 20 host events ("-12s display.monitors=2; …"): own identifiers
    /// and tokens only (Breadcrumbs refuses anything else). Throttled to one line per <see cref="BreadcrumbWindow"/>.</summary>
    internal static bool WriteBreadcrumbs(DateTimeOffset now)
    {
        lock (Gate)
        {
            if (now >= _breadcrumbsAt && now - _breadcrumbsAt < BreadcrumbWindow) return false;
            _breadcrumbsAt = now;
        }
        var crumbs = Report.Breadcrumbs.Compact(20, now);
        return crumbs.Length > 0 && Write("I", "breadcrumbs", null, null, now, crumbs: crumbs);
    }
    /// <summary>An expected state worth knowing (panel missing at autostart, a slow part): level W.</summary>
    public static void Warn(string area, Exception error, string? detail = null) => Write("W", area, error, detail, DateTimeOffset.UtcNow);
    /// <summary>A plain note without an error (for example the start of a session): level I.</summary>
    public static void Info(string area, string detail) => Write("I", area, null, detail, DateTimeOffset.UtcNow);
    /// <summary>Window in which repeats of a swallowed failure are only counted (see <see cref="Swallow(string, Exception)"/>).</summary>
    internal static readonly TimeSpan SwallowWindow = TimeSpan.FromHours(1);
    /// <summary>An expected failure the caller handles by carrying on (a launcher file another program holds, an optional
    /// picture that could not be fetched): level D, and repeats of the same problem are only counted for an hour, so a
    /// part that fails on every update cannot fill the log but a quietly missing part stays traceable. Like every line
    /// it holds the area, the error's type, code and origin, never its message (that can carry paths, addresses or
    /// names).</summary>
    public static void Swallow(string area, Exception error) => Swallow(area, error, DateTimeOffset.UtcNow);
    internal static void Swallow(string area, Exception error, DateTimeOffset now) => Write("D", area, error, null, now, SwallowWindow);

    /// <summary>Writes one line; false when it was only counted (a repeat, or over the area's budget) or could not be
    /// written.</summary>
    /// <param name="crumbs">Only for the "breadcrumbs" line: the compact host events (Breadcrumbs.Compact).</param>
    internal static bool Write(string level, string area, Exception? error, string? detail, DateTimeOffset now, TimeSpan? window = null, string? crumbs = null)
    {
        // Never log provider payloads, commands, credentials or user prompts. Paths, the user name, e-mail addresses and
        // token-like strings are removed from the detail (before counting repeats, so they count as one problem).
        if (detail != null) detail = Truncate(Scrub(detail));
        lock (Gate)
        {
            try
            {
                Offered?.Invoke(Line(0));
                var key = $"{area}|{error?.GetType().Name}|{error?.HResult}|{detail}";
                var known = Seen.TryGetValue(key, out var seen);
                if (error != null && known && now - seen.Since < (window ?? RepeatWindow)) { Seen[key] = (seen.Since, seen.Repeats + 1); return false; }
                // At most 20 lines per area and minute: a part that fails in many different ways, or a busy point of the
                // detailed log, cannot fill the log. An extra line is counted under its own problem, and the count goes
                // out as "repeated" with that problem's next written line (MinValue: not written yet, so the next one is).
                if (!WithinBudget(area, now))
                {
                    Seen[key] = (known ? seen.Since : DateTimeOffset.MinValue, seen.Repeats + 1);
                    if (Seen.Count > 500) Seen.Clear();
                    return false;
                }
                var repeated = known ? seen.Repeats : 0;
                if (error != null) Seen[key] = (now, 0); else if (known) Seen.Remove(key);
                if (Seen.Count > 500) Seen.Clear();
                var file = AppPaths.FilePath("emberdeck.log");
                PruneDaily(Path.GetDirectoryName(file)!);
                if (File.Exists(file) && new FileInfo(file).Length > (_verbose ? VerboseRotateBytes : RotateBytes)) File.Move(file, file + ".1", true);
                File.AppendAllText(file, Line(repeated) + Environment.NewLine);
                return true;
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                // A logger must never turn an error path into a crash: a read-only log, missing rights (antivirus, reset
                // ACL) or an odd path only lose this line. Out of memory is not hidden.
                return false;
            }
        }

        string Line(int repeated) => JsonSerializer.Serialize(new
        {
            time = now, lvl = level, sid = Session, area, type = error?.GetType().Name, code = error?.HResult, detail,
            at = error == null ? null : Origin(error), repeated = repeated > 0 ? repeated : (int?)null,
            crumbs = crumbs == null ? null : Scrub(crumbs),
        }, LineOptions);
    }

    /// <summary>Counts a line against its area's budget (<see cref="AreaBudget"/> per <see cref="BudgetWindow"/>); false
    /// when the area has used it up. A clock set back starts a new window.</summary>
    private static bool WithinBudget(string area, DateTimeOffset now)
    {
        if (Budget.TryGetValue(area, out var budget) && now >= budget.Since && now - budget.Since < BudgetWindow)
        {
            if (budget.Written >= AreaBudget) return false;
            Budget[area] = (budget.Since, budget.Written + 1);
            return true;
        }
        if (Budget.Count > 500) Budget.Clear();
        Budget[area] = (now, 1);
        return true;
    }

    /// <summary>Once a day while EmberDeck runs (by the real clock, not the line's time): <see cref="Prune"/>.</summary>
    private static void PruneDaily(string directory)
    {
        var today = DateTime.UtcNow;
        if (today - _prunedAt < TimeSpan.FromDays(1) && today >= _prunedAt) return;
        _prunedAt = today;
        Prune(directory, today);
    }

    /// <summary>Deletes emberdeck.log and emberdeck.log.1 when they were last written more than <see cref="Retention"/>
    /// ago (a deck not used for weeks, the rotated file of a quiet log). A file that cannot be deleted stays.</summary>
    internal static int Prune(string directory, DateTime utcNow)
    {
        var removed = 0;
        foreach (var name in LogFiles)
            try
            {
                var file = Path.Combine(directory, name);
                if (File.Exists(file) && utcNow - File.GetLastWriteTimeUtc(file) > Retention) { File.Delete(file); removed++; }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* stays until the next try; logging it would write into the same folder */ }
        return removed;
    }

    /// <summary>At start: <see cref="Prune"/> the data folder's logs.</summary>
    public static void Prune()
    {
        lock (Gate) { _prunedAt = DateTime.UtcNow; Prune(AppPaths.Root, _prunedAt); }
    }

    private static readonly JsonSerializerOptions LineOptions = new() { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull };
    /// <summary>Where an error came from: the top three stack frames as "Type.Method" (async methods by their own name),
    /// without file paths, line numbers or values. Null for an error that was never thrown.</summary>
    internal static string? Origin(Exception error)
    {
        var frames = new System.Diagnostics.StackTrace(error, false).GetFrames()
            .Select(f => f.GetMethod()).OfType<System.Reflection.MethodBase>()
            .Select(m =>
            {
                var type = m.DeclaringType;
                // Async/iterator state machines: "<PollAsync>d__12.MoveNext" → "MainWindow.PollAsync".
                if (type?.Name is ['<', ..] name && type.DeclaringType is { } outer) return $"{outer.Name}.{name[1..name.IndexOf('>')]}";
                return $"{type?.Name ?? "?"}.{m.Name}";
            })
            .Take(3).ToArray();
        return frames.Length == 0 ? null : string.Join(" < ", frames);
    }
}
public static class TaskExtensions
{
    /// <summary>Starts work without waiting for it. A failure is logged (repeats counted, see Log.Error) instead of
    /// vanishing unobserved.</summary>
    public static void Forget(this Task task, string area)
    {
        if (task.IsCompleted) { if (task.IsFaulted) Log.Error(area, task.Exception!.GetBaseException()); return; }
        task.ContinueWith(t => Log.Error(area, t.Exception!.GetBaseException()), CancellationToken.None,
            TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
    }
}
public sealed class ProfileStore(string? directory = null)
{
    private readonly string _directory = directory ?? AppPaths.Root;
    /// <summary>The pause (ms) before <see cref="Save"/> tries again to swap the files; tests let the reader go in it.</summary>
    internal Action<int> Pause { get; init; } = Thread.Sleep;
    /// <summary>
    /// Set by <see cref="Read"/> when a profile file exists but neither it nor the backup could be read. Then the
    /// UI must not treat the start as a first run (that would replace the file); it offers recovery instead.
    /// </summary>
    public string? Unreadable { get; private set; }
    /// <summary>Set by <see cref="Read"/> when profile.json could not be read and the previous version
    /// (profile.backup.json) was loaded instead: the time that version was saved. The unreadable file has then been
    /// kept as profile.unreadable-…json, and the interface says once that an older state is shown.</summary>
    public DateTime? RecoveredFrom { get; private set; }
    /// <summary>Largest profile accepted for saving (UTF-8 bytes of the JSON the interface sends; sizeLimits.ts). The interface lets
    /// what the person has grow to 2 MB, as large as a file may be; the rest is room for the marks an import or an update puts on it.</summary>
    public const int MaxSaveBytes = 2_200_000;
    /// <summary>Largest profile file read back. The file is written indented, which can make it several times larger
    /// than the JSON that passed <see cref="MaxSaveBytes"/>; a saved profile must never become unreadable by that.</summary>
    public const int MaxFileBytes = 8_000_000;
    public JsonNode? Read()
    {
        Unreadable = null; RecoveredFrom = null;
        string? error = null;
        foreach (var name in new[] { "profile.json", "profile.backup.json" })
            try
            {
                var path = Path.Combine(_directory, name);
                if (!File.Exists(path)) continue;
                var profile = Validate(File.ReadAllText(path), MaxFileBytes);
                if (error != null)
                {
                    // Falling back must not stay silent, and the file that failed (perhaps from a newer version) must
                    // survive the next two saves, which rotate profile.json into profile.backup.json and overwrite it.
                    try { Preserve(); }
                    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("profile-preserve", ex); }
                    RecoveredFrom = File.GetLastWriteTime(path);
                }
                return profile;
            }
            catch (Exception ex) when (ex is IOException or JsonException or InvalidDataException or UnauthorizedAccessException)
            { Log.Error("profile-read", ex); error ??= ex is InvalidDataException ? ex.Message : "Die Profildatei ist beschädigt oder nicht lesbar."; }
        Unreadable = error;
        return null;
    }
    /// <summary>The previous version (profile.backup.json) for the recovery dialog, checked like a saved profile.</summary>
    public JsonNode ReadBackup()
    {
        var path = Path.Combine(_directory, "profile.backup.json");
        if (!File.Exists(path)) throw new InvalidDataException("Keine Vorversion vorhanden.");
        try { return Validate(File.ReadAllText(path), MaxFileBytes); }
        catch (JsonException) { throw new InvalidDataException("Die Profildatei ist beschädigt oder nicht lesbar."); }
    }
    /// <summary>Copies the current profile file to a name that is never rotated, before it is replaced on purpose.</summary>
    public string? Preserve()
    {
        var path = Path.Combine(_directory, "profile.json");
        if (!File.Exists(path)) return null;
        // Two copies within one second (the automatic one at start and the one before a repair) get their own names.
        var stamp = $"profile.unreadable-{DateTime.Now:yyyyMMdd-HHmmss}";
        var target = Path.Combine(_directory, stamp + ".json");
        for (var n = 2; File.Exists(target); n++) target = Path.Combine(_directory, $"{stamp}-{n}.json");
        File.Copy(path, target, false);
        return Path.GetFileName(target);
    }
    public void Save(string json)
    {
        var parsed = Validate(json); Directory.CreateDirectory(_directory);
        // Which version wrote the profile: a later start of an older version can say so (settings.savedBy).
        if (parsed["settings"] is JsonObject settings) settings["savedBy"] = AppInfo.Version;
        var text = parsed.ToJsonString(JsonOptions.Pretty);
        // The limit for reading applies to what is really written, so a saved profile can always be read again.
        if (Encoding.UTF8.GetByteCount(text) > MaxFileBytes) throw new InvalidDataException("Profil ist zu groß zum Speichern.");
        var path = Path.Combine(_directory, "profile.json"); var temp = path + ".tmp";
        // Straight to the disk before the swap: after a power cut profile.json is the old or the new state, not empty.
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            stream.Write(Encoding.UTF8.GetBytes(text));
            stream.Flush(true);
        }
        // Whoever reads one of the two files at this moment (a scanner, EmberDeck itself: RemoteFolderSources) keeps Windows from
        // swapping them. Nothing has changed then, and a few milliseconds later it works.
        for (var tries = 0; ; tries++)
            try
            {
                if (File.Exists(path)) File.Replace(temp, path, Path.Combine(_directory, "profile.backup.json")); else File.Move(temp, path);
                break;
            }
            catch (IOException ex) when (tries < 10 && (ex.HResult & 0xFFFF) is 32 or 1175 or 1176) { Pause(20); }
        Report.Breadcrumbs.Add("profile", "saved");
    }
    /// <summary>Profile setting "uiScale" (1–2) zooms the whole interface like Windows display scaling.
    /// Small touch panels often report a wrong physical size, so Windows stays at 100 % there.</summary>
    public static double UiScale(JsonNode? profile)
    {
        try { return profile?["settings"]?["uiScale"] is JsonValue value && value.TryGetValue<double>(out var scale) && double.IsFinite(scale) ? Math.Clamp(scale, 1, 2) : 1; }
        catch (InvalidOperationException) { return 1; }
    }
    /// <summary>Profile setting "keepCursor": touching the panel leaves the mouse cursor where it was (default on).</summary>
    public static bool KeepCursor(JsonNode? profile)
    {
        try { return profile?["settings"]?["keepCursor"] is not JsonValue value || !value.TryGetValue<bool>(out var keep) || keep; }
        catch (InvalidOperationException) { return true; }
    }
    public static JsonNode Validate(string json, int maxBytes = MaxSaveBytes)
    {
        if (Encoding.UTF8.GetByteCount(json) > maxBytes) throw new InvalidDataException(maxBytes == MaxSaveBytes ? "Profil überschreitet 2 MB." : "Profil überschreitet 8 MB.");
        var node = JsonNode.Parse(json, documentOptions: new() { MaxDepth = 32 });
        if (node is not JsonObject || node["version"] is not JsonValue version || !version.TryGetValue<int>(out var number) || number != 1 || node["layouts"] is not JsonObject) throw new InvalidDataException("Ungültiges Profilformat oder unbekannte Profilversion.");
        return node;
    }
}
/// <summary>Small configuration files: written completely or not at all, and read tolerantly.</summary>
public static class AtomicFile
{
    /// <summary>Writes to "&lt;file&gt;.tmp" (straight to the disk) and then replaces the file, so a power cut or crash
    /// leaves either the old or the new content, never half a file.</summary>
    /// <param name="backup">Optional: the previous content is kept there (File.Replace).</param>
    public static void WriteAllBytes(string path, byte[] bytes, string? backup = null)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
        var temp = path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
            stream.Write(bytes);
        if (backup != null && File.Exists(path)) File.Replace(temp, path, backup);
        else File.Move(temp, path, true);
    }
    public static void WriteAllText(string path, string text, string? backup = null) => WriteAllBytes(path, Encoding.UTF8.GetBytes(text), backup);

    /// <summary>A JSON object file, or null when it is missing. A damaged file (cut off, not an object, the literal null)
    /// is moved aside as "&lt;file&gt;.broken" and treated as missing, so the feature can be set up again in the
    /// interface instead of failing for good.</summary>
    public static JsonObject? TryReadJson(string path, string area)
    {
        if (!File.Exists(path)) return null;
        try
        {
            if (JsonNode.Parse(File.ReadAllText(path)) is JsonObject value) return value;
            throw new InvalidDataException(); // not a JSON object (only logged by type)
        }
        catch (Exception ex) when (ex is JsonException or InvalidDataException)
        {
            Log.Error(area + "-broken", ex);
            try { File.Move(path, path + ".broken", true); }
            catch (Exception move) when (move is IOException or UnauthorizedAccessException) { Log.Error(area + "-broken", move); }
            return null;
        }
    }
}
public static class Secrets
{
    public static void Set(string value, string origin) => AtomicFile.WriteAllBytes(AppPaths.FilePath("ha-token.bin"), ProtectedData.Protect(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { value, origin })), null, DataProtectionScope.CurrentUser));
    public static string? Read(string origin)
    {
        var path = AppPaths.FilePath("ha-token.bin");
        if (!File.Exists(path)) return null;
        var stored = JsonNode.Parse(ProtectedData.Unprotect(File.ReadAllBytes(path), null, DataProtectionScope.CurrentUser));
        if (stored?["origin"]?.GetValue<string>() != origin) throw new InvalidDataException("Für eine andere Home-Assistant-Adresse ist ein neuer Token erforderlich.");
        return stored["value"]?.GetValue<string>();
    }
    /// <summary>Deletes the saved Home Assistant token (settings → Home Assistant → "Token löschen").</summary>
    public static void Delete()
    {
        var path = AppPaths.FilePath("ha-token.bin");
        if (File.Exists(path)) File.Delete(path);
    }
}

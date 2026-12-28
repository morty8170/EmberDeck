using System.Collections.Frozen;
using System.Text.RegularExpressions;
using EmberDeck.Services.Report;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The folders files from phones and tablets never go into (<see cref="RemoteFolderRules"/>), gathered anew for each file:
/// those of Windows, of EmberDeck and of installed programs with everything below; and exactly the ones something is started
/// from: the search path (EmberDeck starts the AI agents from it), and each program, script and start folder any saved
/// profile names, wherever in the profile it stands; and the projects of the AI agents with the folders above them. A
/// shortcut made or imported later that points into the receiving folder so stops receiving instead of opening a way. Reads
/// the profiles from the drive, not the interface's copy: this never runs on the interface's thread.
/// </summary>
/// <param name="data">EmberDeck's data folder (with profile.json, its backup and profiles\).</param>
/// <param name="program">EmberDeck's program folder.</param>
/// <param name="path">The search path; null: that of this process.</param>
/// <param name="more">Further folders something is started from: the chosen adb folder.</param>
/// <param name="projects">The projects of the AI agents (<see cref="Projects"/>).</param>
internal sealed partial class RemoteFolderSources(string data, string program, Func<string?>? path = null, Func<IEnumerable<string>>? more = null, Func<IEnumerable<string>>? projects = null)
{
    private readonly object _gate = new();
    /// <summary>What one saved profile starts from, and whether it could be understood.</summary>
    private sealed record SavedProfile(DateTime Written, long Length, bool Readable, string[] Folders);
    private readonly Dictionary<string, SavedProfile> _profiles = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>The rules now; null when a saved profile cannot be read right now (nothing is received then).</summary>
    public RemoteFolderRules? Read()
    {
        try
        {
            var exactly = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            void Refuse(string? folder)
            {
                if (RemoteUploadFolder.OnDrive(folder?.Trim().Trim('"'))) exactly.Add(folder!.Trim().Trim('"'));
            }
            Refuse(Path.GetPathRoot(Of(Environment.SpecialFolder.Windows)));
            Refuse(Of(Environment.SpecialFolder.UserProfile));
            Refuse(Of(Environment.SpecialFolder.DesktopDirectory));
            Refuse(Path.Combine(Of(Environment.SpecialFolder.UserProfile), "Downloads"));
            Refuse(ReportFiles.Folder());
            foreach (var entry in ((path ?? (() => Environment.GetEnvironmentVariable("PATH")))() ?? "").Split(Path.PathSeparator)) Refuse(entry);
            foreach (var folder in more?.Invoke() ?? []) Refuse(folder);
            if (Profiles() is not { } started) return null;
            foreach (var folder in started) Refuse(folder);
            return new([.. Windows().Where(RemoteUploadFolder.OnDrive)], exactly) { Above = [.. (projects?.Invoke() ?? []).Where(RemoteUploadFolder.OnDrive)] };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Log.Warn("remote-file", ex);
            return null;
        }
    }

    /// <summary>The project folders in the state of an AI agent (ClaudeAdapter.Snapshot, CodexAdapter.Snapshot): it reads its
    /// instructions and hooks there by name.</summary>
    public static IEnumerable<string> Projects(JsonNode? agent) =>
        ((agent as JsonObject)?["sessions"] as JsonArray ?? []).OfType<JsonObject>()
            .Select(session => session["cwd"] is JsonValue value && value.TryGetValue<string>(out var folder) ? folder : "").Where(RemoteUploadFolder.OnDrive);

    private static string Of(Environment.SpecialFolder folder) => Environment.GetFolderPath(folder);

    private IEnumerable<string> Windows()
    {
        yield return data;
        yield return program;
        foreach (var folder in new[]
        {
            Environment.SpecialFolder.Windows, Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.CommonApplicationData,
            Environment.SpecialFolder.ApplicationData, Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolder.StartMenu, Environment.SpecialFolder.Startup,
            Environment.SpecialFolder.CommonStartMenu, Environment.SpecialFolder.CommonStartup,
        }) yield return Of(folder);
        // PowerShell runs a script there by name each time it starts.
        foreach (var shell in new[] { "WindowsPowerShell", "PowerShell" }) yield return Path.Combine(Of(Environment.SpecialFolder.MyDocuments), shell);
        // The whole AppData, LocalLow included, unless Windows keeps it under another name.
        if (Path.GetDirectoryName(Of(Environment.SpecialFolder.ApplicationData)) is { } parent && Path.GetFileName(parent).Equals("AppData", StringComparison.OrdinalIgnoreCase)) yield return parent;
    }

    /* ---------------- profiles ---------------- */

    /// <summary>The start folders of all saved profiles. The previous version (profile.backup.json) always counts: EmberDeck
    /// runs with it when profile.json is damaged or missing (ProfileStore.Read). Null: there is a profile, but neither can be
    /// read.</summary>
    private List<string>? Profiles()
    {
        string profile = Path.Combine(data, "profile.json"), backup = Path.Combine(data, "profile.backup.json");
        var files = new List<string> { profile, backup };
        var others = Path.Combine(data, "profiles");
        if (Directory.Exists(others)) files.AddRange(Directory.EnumerateFiles(others, "*.json"));
        lock (_gate)
        {
            var found = files.ToDictionary(file => file, OfProfile, StringComparer.OrdinalIgnoreCase);
            foreach (var gone in _profiles.Keys.Except(files, StringComparer.OrdinalIgnoreCase).ToList()) _profiles.Remove(gone);
            var (now, before) = (found[profile], found[backup]);
            if (now is not { Readable: true } && before is not { Readable: true } && (now != null || before != null)) return null;
            // Another saved profile that cannot be read starts nothing: EmberDeck cannot switch to it either.
            return [.. found.Values.OfType<SavedProfile>().SelectMany(saved => saved.Folders)];
        }
    }

    /// <summary>One saved profile, read again only when the file changed; null when there is none.</summary>
    private SavedProfile? OfProfile(string file)
    {
        for (var tries = 0; ; tries++)
        {
            try
            {
                var info = new FileInfo(file);
                var known = _profiles.TryGetValue(file, out var kept);
                if (!info.Exists)
                {
                    // Saving swaps the file; one that was just there is looked for again.
                    if (known && tries < 3) { Thread.Sleep(40); continue; }
                    _profiles.Remove(file);
                    return null;
                }
                if (known && kept!.Written == info.LastWriteTimeUtc && kept.Length == info.Length) return kept;
                // As text like ProfileStore reads it, so whatever EmberDeck understands is understood here (UTF-16 with its
                // mark, a broken character in a name).
                var folders = StartFolders(File.ReadAllText(file));
                return _profiles[file] = new(info.LastWriteTimeUtc, info.Length, folders != null, folders ?? []);
            }
            catch (IOException) when (tries < 3) { Thread.Sleep(40); }
        }
    }

    /// <summary>Null when the text is no JSON.</summary>
    private static string[]? StartFolders(string json)
    {
        var found = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        try
        {
            using var profile = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = 64 });
            Walk(profile.RootElement, found);
        }
        // ArgumentException: half a character.
        catch (Exception ex) when (ex is JsonException or ArgumentException) { return null; }
        return [.. found];
    }

    /// <summary>Every place in a profile that names something to start: the target of a program or script, any start folder,
    /// any other text that is the path of a program, and each script a program is told to run. By shape, not by a list of
    /// places, so a new kind of entry is covered without anybody thinking of this. Opening a folder starts nothing.</summary>
    private static void Walk(JsonElement node, HashSet<string> found)
    {
        if (node.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in node.EnumerateArray()) Walk(item, found);
            return;
        }
        if (node.ValueKind == JsonValueKind.String) { Take(node, found, always: false); return; }
        if (node.ValueKind != JsonValueKind.Object) return;
        var starts = node.EnumerateObject().Any(p => p.NameEquals("type") && Text(p.Value) is "app" or "script");
        foreach (var field in node.EnumerateObject())
        {
            if (field.NameEquals("workingDirectory") || field.NameEquals("cwd")) { if (Text(field.Value) is { } folder && RemoteUploadFolder.OnDrive(folder)) found.Add(folder); }
            else if (field.Value.ValueKind == JsonValueKind.String && field.NameEquals("arguments")) InArguments(field.Value, found);
            else if (field.Value.ValueKind == JsonValueKind.String) Take(field.Value, found, always: starts && field.NameEquals("target"));
            else Walk(field.Value, found);
        }
    }

    private static void Take(JsonElement value, HashSet<string> found, bool always)
    {
        if (Text(value) is not { } file || !RemoteUploadFolder.OnDrive(file)) return;
        if (!always && !RemoteUploadFolder.Programs.Contains(Path.GetExtension(file).TrimStart('.'))) return;
        if (Path.GetDirectoryName(file) is { } folder) found.Add(folder);
    }

    /// <summary>Files interpreters run or load beyond <see cref="RemoteUploadFolder.Programs"/>.</summary>
    private static readonly FrozenSet<string> Scripts =
        new[] { "jar", "pyw", "pyz", "mjs", "cjs", "ts", "jse", "vbe", "rb", "pl", "php", "lua", "sh", "r", "tcl" }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>A path up to the first character no path holds. Spaces belong to it: where the path ends is only known by the
    /// endings in it, so each one counts.</summary>
    [GeneratedRegex(@"(?<![A-Za-z0-9])[A-Za-z]:[\\/](?:(?![A-Za-z]:[\\/])[^:*?""<>|\r\n])*", RegexOptions.CultureInvariant)]
    private static partial Regex Paths();
    [GeneratedRegex(@"\.(\w+)(?![\w\\/])", RegexOptions.CultureInvariant)]
    private static partial Regex Endings();

    /// <summary>The folders of the scripts in the arguments of a program ("-File C:\…\a.ps1"), however they are quoted.</summary>
    private static void InArguments(JsonElement value, HashSet<string> found)
    {
        // Windows starts nothing with longer ones.
        if (Text(value) is not { Length: <= short.MaxValue } text) return;
        foreach (Match match in Paths().Matches(Environment.ExpandEnvironmentVariables(text)))
        {
            var path = match.Value;
            var before = -1;
            foreach (Match ending in Endings().Matches(path))
            {
                if (!RemoteUploadFolder.Programs.Contains(ending.Groups[1].Value) && !Scripts.Contains(ending.Groups[1].Value)) continue;
                var name = path.LastIndexOfAny(['\\', '/'], ending.Index);
                if (name != before && Path.GetDirectoryName(path[..ending.Index]) is { } folder) found.Add(folder);
                before = name;
            }
        }
    }

    private static string? Text(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.String) return null;
        try { return value.GetString(); }
        // Half a character: no path Windows knows.
        catch (InvalidOperationException) { return null; }
    }
}

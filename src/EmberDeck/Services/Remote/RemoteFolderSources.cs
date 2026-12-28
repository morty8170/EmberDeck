using EmberDeck.Services.Report;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The folders files from phones and tablets never go into (<see cref="RemoteFolderRules"/>), gathered anew for each file:
/// those of Windows, of EmberDeck and of installed programs with everything below; and exactly the ones something is started
/// from: the search path (EmberDeck starts the AI agents from it), and each program, script and start folder any saved
/// profile names, wherever in the profile it stands. A shortcut made or imported later that points into the receiving folder
/// so stops receiving instead of opening a way. Reads the profiles from the drive, not the interface's copy: this never runs
/// on the interface's thread.
/// </summary>
/// <param name="data">EmberDeck's data folder (with profile.json and profiles\).</param>
/// <param name="program">EmberDeck's program folder.</param>
/// <param name="path">The search path; null: that of this process.</param>
/// <param name="more">Further folders something is started in: projects of the AI agents, the chosen adb folder.</param>
internal sealed class RemoteFolderSources(string data, string program, Func<string?>? path = null, Func<IEnumerable<string>>? more = null)
{
    private readonly object _gate = new();
    private readonly Dictionary<string, (DateTime Written, long Length, string[] Folders)> _profiles = new(StringComparer.OrdinalIgnoreCase);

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
            foreach (var folder in Profiles()) Refuse(folder);
            return new([.. Windows().Where(RemoteUploadFolder.OnDrive)], exactly);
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

    private List<string> Profiles()
    {
        var files = new List<string> { Path.Combine(data, "profile.json") };
        var others = Path.Combine(data, "profiles");
        if (Directory.Exists(others)) files.AddRange(Directory.EnumerateFiles(others, "*.json"));
        lock (_gate)
        {
            var folders = files.SelectMany(OfProfile).ToList();
            foreach (var gone in _profiles.Keys.Except(files, StringComparer.OrdinalIgnoreCase).ToList()) _profiles.Remove(gone);
            return folders;
        }
    }

    /// <summary>The start folders in one saved profile, read again only when the file changed.</summary>
    private string[] OfProfile(string file)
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
                    return [];
                }
                if (known && kept.Written == info.LastWriteTimeUtc && kept.Length == info.Length) return kept.Folders;
                var folders = StartFolders(File.ReadAllBytes(file));
                _profiles[file] = (info.LastWriteTimeUtc, info.Length, folders);
                return folders;
            }
            catch (IOException) when (tries < 3) { Thread.Sleep(40); }
        }
    }

    private static string[] StartFolders(byte[] json)
    {
        var found = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        // A byte order mark is no JSON; a file that is none starts nothing either (EmberDeck cannot read it).
        ReadOnlyMemory<byte> text = json is [0xEF, 0xBB, 0xBF, ..] ? json.AsMemory(3) : json;
        try
        {
            using var profile = JsonDocument.Parse(text, new JsonDocumentOptions { MaxDepth = 64 });
            Walk(profile.RootElement, found);
        }
        catch (JsonException) { return []; }
        return [.. found];
    }

    /// <summary>Every place in a profile that names something to start: the target of a program or script, any start folder,
    /// and any other text that is the path of a program. By shape, not by a list of places, so a new kind of entry is
    /// covered without anybody thinking of this. Opening a folder starts nothing.</summary>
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

    private static string? Text(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.String) return null;
        try { return value.GetString(); }
        // Half a character: no path Windows knows.
        catch (InvalidOperationException) { return null; }
    }
}

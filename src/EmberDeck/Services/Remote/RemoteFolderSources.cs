using System.Collections.Frozen;
using System.Text;
using System.Text.RegularExpressions;
using EmberDeck.Agents;
using EmberDeck.Services.Report;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The folders files from phones and tablets never go into (<see cref="RemoteFolderRules"/>), gathered anew for each file:
/// those of Windows, of EmberDeck and of installed programs with everything below; and exactly the ones something is started
/// from: every folder EmberDeck looks for the AI agents in, with the search path (AgentSearch.Folders), and each program, script and start folder any saved
/// profile names, wherever in the profile it stands; and the projects of the AI agents, those they ran in and those a step
/// sends them to, with the folders above them. A shortcut made or imported later that points into the receiving folder so
/// stops receiving instead of opening a way. Reads
/// the profiles from the drive, not the interface's copy: this never runs on the interface's thread.
/// </summary>
/// <param name="data">EmberDeck's data folder (with profile.json, its backup and profiles\).</param>
/// <param name="program">EmberDeck's program folder.</param>
/// <param name="search">Where the AI agents' programs are looked for, with the search path; null: as the search does it now.</param>
/// <param name="more">Further folders something is started from: the chosen adb folder.</param>
/// <param name="projects">The projects the AI agents ran in (<see cref="Projects"/>).</param>
internal sealed partial class RemoteFolderSources(string data, string program, Func<SearchPlaces>? search = null, Func<IEnumerable<string>>? more = null, Func<IEnumerable<string>>? projects = null)
{
    /// <summary>What the target of a step names, as far as these rules care.</summary>
    internal enum StepTarget
    {
        /// <summary>No folder and no file: an address, an id, a word.</summary>
        NoPath,
        /// <summary>A folder or a file that is only opened. Nothing starts from there, unless it is a program after all.</summary>
        Opened,
        /// <summary>A program or a script: it loads what lies beside it.</summary>
        Started,
        /// <summary>The folder an AI agent works in: it reads its instructions there by name, and in every folder above.</summary>
        Project,
    }

    /// <summary>Every kind of <see cref="Steps.StepTable"/>, wherever in a profile a step of it stands (RemoteUploadFolderTests
    /// compares the two). A kind that is missing here, or comes from a later version, counts as <see cref="StepTarget.Project"/>,
    /// the strictest: forgetting one refuses too much and never too little.</summary>
    internal static readonly FrozenDictionary<string, StepTarget> Targets = new Dictionary<string, StepTarget>
    {
        ["app"] = StepTarget.Started, ["script"] = StepTarget.Started,
        ["claude"] = StepTarget.Project, ["codex"] = StepTarget.Project,
        ["folder"] = StepTarget.Opened, ["file"] = StepTarget.Opened,
        ["package"] = StepTarget.NoPath, ["game"] = StepTarget.NoPath, ["url"] = StepTarget.NoPath, ["focus"] = StepTarget.NoPath, ["tool"] = StepTarget.NoPath,
        ["system"] = StepTarget.NoPath, ["settings"] = StepTarget.NoPath, ["hotkey"] = StepTarget.NoPath, ["text"] = StepTarget.NoPath, ["capture"] = StepTarget.NoPath,
        ["media"] = StepTarget.NoPath, ["spotify"] = StepTarget.NoPath, ["volume"] = StepTarget.NoPath, ["mic"] = StepTarget.NoPath, ["audiodevice"] = StepTarget.NoPath,
        ["audio"] = StepTarget.NoPath, ["sleeptimer"] = StepTarget.NoPath, ["hdr"] = StepTarget.NoPath, ["brightness"] = StepTarget.NoPath, ["oled"] = StepTarget.NoPath,
        ["power"] = StepTarget.NoPath, ["dnd"] = StepTarget.NoPath, ["powerplan"] = StepTarget.NoPath, ["view"] = StepTarget.NoPath, ["theme"] = StepTarget.NoPath,
        ["timer"] = StepTarget.NoPath, ["speedtest"] = StepTarget.NoPath, ["emberdeck"] = StepTarget.NoPath, ["discord"] = StepTarget.NoPath, ["ha"] = StepTarget.NoPath,
        ["wait"] = StepTarget.NoPath,
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private readonly object _gate = new();
    /// <summary>What one saved profile starts from.</summary>
    /// <param name="Folders">Null: it could not be understood.</param>
    /// <param name="Projects">Where it sends AI agents; refused with every folder above.</param>
    /// <param name="TooMuch">It names more than <see cref="Found"/> takes.</param>
    private sealed record SavedProfile(DateTime Written, long Length, string[]? Folders, string[] Projects, bool TooMuch);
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
            // The next check starts a "codex.exe" that lies in one of them.
            var places = (search ?? SearchPlaces.Now)();
            foreach (var entry in (places.Path ?? "").Split(Path.PathSeparator)) Refuse(entry);
            foreach (var folder in AgentSearch.Folders(places)) Refuse(folder);
            foreach (var folder in more?.Invoke() ?? []) Refuse(folder);
            if (Profiles() is not { } saved) return null;
            foreach (var folder in saved.SelectMany(profile => profile.Folders ?? [])) Refuse(folder);
            // An agent that ran already, and the ones a step sends there: before its first task nobody has heard of its folder.
            var agents = (projects?.Invoke() ?? []).Concat(saved.SelectMany(profile => profile.Projects)).Where(RemoteUploadFolder.OnDrive);
            return new([.. Windows().Where(RemoteUploadFolder.OnDrive)], exactly) { Above = [.. agents.Distinct(StringComparer.OrdinalIgnoreCase)] };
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

    /// <summary>What all saved profiles start from. The previous version (profile.backup.json) always counts: EmberDeck
    /// runs with it when profile.json is damaged or missing (ProfileStore.Read). Null: there is a profile, but neither can be
    /// read.</summary>
    private List<SavedProfile>? Profiles()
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
            if (now?.Folders == null && before?.Folders == null && (now != null || before != null)) return null;
            // Not cut off at the limit: what is left out would be a way around the rules.
            if (found.Values.Any(saved => saved is { TooMuch: true })) return null;
            // Another saved profile that cannot be read starts nothing: EmberDeck cannot switch to it either.
            return [.. found.Values.OfType<SavedProfile>()];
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
                var found = StartFolders(file, info.Length);
                if (found is { TooMuch: true }) Log.Info("remote-file", "a saved profile names too many programs, no files are received");
                return _profiles[file] = new(info.LastWriteTimeUtc, info.Length, found == null ? null : [.. found.Folders], [.. found?.Projects ?? []], found is { TooMuch: true });
            }
            catch (Exception ex) when (tries < 3 && ex is IOException or UnauthorizedAccessException) { Thread.Sleep(40); }
        }
    }

    /// <summary>What one profile starts from. It may come from somebody else, so what it can cost is bounded: a script in
    /// arguments keeps everything before its name as its folder, and 149 KB of names one after the other took 1.4 GB. The
    /// limits are far above what a person builds (100 tiles with 12 steps each); beyond them nothing is received.</summary>
    internal sealed class Found
    {
        private const int MaxFolders = 10_000, MaxLetters = 1_000_000;
        private int _count;
        private long _letters;
        private FrozenDictionary<string, string>? _variables;
        public HashSet<string> Folders { get; } = new(StringComparer.OrdinalIgnoreCase);
        /// <summary>Those of AI agents.</summary>
        public HashSet<string> Projects { get; } = new(StringComparer.OrdinalIgnoreCase);
        public bool TooMuch { get; private set; }
        /// <summary>The variables of this process, looked up once for a whole profile.</summary>
        public FrozenDictionary<string, string> Variables => _variables ??= Environment.GetEnvironmentVariables().Cast<System.Collections.DictionaryEntry>()
            .ToFrozenDictionary(v => (string)v.Key, v => (string?)v.Value ?? "", StringComparer.OrdinalIgnoreCase);

        public void Add(string folder) => Add(folder, Folders);
        public void AddProject(string folder) => Add(folder, Projects);

        private void Add(string folder, HashSet<string> to)
        {
            // Also one that is known already: reading it took its time.
            if (++_count > MaxFolders) TooMuch = true;
            Spend(folder.Length);
            if (!TooMuch) { to.Add(folder); return; }
            Folders.Clear();
            Projects.Clear();
        }

        /// <summary>Counts work that brought no folder.</summary>
        public void Spend(long letters) => TooMuch |= (_letters += letters) > MaxLetters;
    }

    /// <summary>Null when EmberDeck could not read the profile either (ProfileStore.Read): no JSON, or too large.</summary>
    private static Found? StartFolders(string file, long length)
    {
        // At most four bytes a character (UTF-32).
        if (length > 4L * ProfileStore.MaxFileBytes) return null;
        // As text like ProfileStore reads it, so whatever EmberDeck understands is understood here (UTF-16 with its mark, a
        // broken character in a name). Saving swaps the file and must not fail because of this look at it: all is shared.
        string json;
        using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        using (var reader = new StreamReader(stream, Encoding.UTF8, detectEncodingFromByteOrderMarks: true)) json = reader.ReadToEnd();
        if (Encoding.UTF8.GetByteCount(json) > ProfileStore.MaxFileBytes) return null;
        var found = new Found();
        try
        {
            using var profile = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = 64 });
            Walk(profile.RootElement, found);
        }
        // ArgumentException: half a character.
        catch (Exception ex) when (ex is JsonException or ArgumentException) { return null; }
        return found;
    }

    /// <summary>Every place in a profile that names something to start: the target of a program or script, the project of an AI
    /// agent, any start folder, any other text that is the path of a program, and each script a program or an agent is told to
    /// run. By shape, not by a list of places, so a new kind of entry is covered without anybody thinking of this; what a kind
    /// of step means by its target stands in <see cref="Targets"/>. Opening a folder starts nothing.</summary>
    private static void Walk(JsonElement node, Found found)
    {
        if (found.TooMuch) return;
        if (node.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in node.EnumerateArray()) Walk(item, found);
            return;
        }
        if (node.ValueKind == JsonValueKind.String) { Take(Text(node, found), found, always: false); return; }
        if (node.ValueKind != JsonValueKind.Object) return;
        var fields = new List<(string? Name, JsonElement Value)>();
        foreach (var field in node.EnumerateObject())
        {
            if (found.TooMuch) return;
            fields.Add((Text(() => field.Name, found), field.Value));
        }
        string? Of(string name) => fields.Find(f => f.Name == name) is { Name: not null } field ? Text(field.Value, found) : null;
        // Something without a type is no step: its texts count by what they are.
        var names = Of("type") is { } type ? Targets.GetValueOrDefault(type, StepTarget.Project) : StepTarget.NoPath;
        // Once for the whole object: it may hold "arguments" again and again. An agent starts in its project.
        var start = new Lazy<string?>(() => StartFolder(Of("workingDirectory") ?? (names == StepTarget.Project ? Of("target") : null), Of("target")));
        foreach (var (name, value) in fields)
        {
            if (value.ValueKind != JsonValueKind.String) { if (name is not ("workingDirectory" or "cwd")) Walk(value, found); }
            else if (name is "workingDirectory" or "cwd") { if (Text(value, found) is { } folder && RemoteUploadFolder.OnDrive(folder)) found.Add(folder); }
            else if (name == "arguments") InArguments(Text(value, found), start.Value, found);
            else
            {
                var text = Text(value, found);
                if (names == StepTarget.Project && name == "target" && RemoteUploadFolder.OnDrive(text)) found.AddProject(text!);
                Take(text, found, always: names == StepTarget.Started && name == "target");
            }
        }
    }

    private static void Take(string? file, Found found, bool always)
    {
        if (!RemoteUploadFolder.OnDrive(file)) return;
        if (!always && !RemoteUploadFolder.IsProgram(file!)) return;
        if (Path.GetDirectoryName(file) is { } folder) found.Add(folder);
    }

    /// <summary>Where a program starts, as LauncherService starts it: its start folder, else its own. Null: it does not start.</summary>
    private static string? StartFolder(string? chosen, string? program)
    {
        var folder = string.IsNullOrWhiteSpace(chosen) ? Path.GetDirectoryName(program) : chosen;
        return RemoteUploadFolder.OnDrive(folder) && !folder!.Contains('\0') ? folder : null;
    }

    /// <summary>A path up to the first character no path holds. Spaces belong to it: where the path ends is only known by the
    /// endings in it, so each one counts.</summary>
    [GeneratedRegex(@"(?<![A-Za-z0-9])[A-Za-z]:[\\/](?:(?![A-Za-z]:[\\/])[^:*?""<>|\r\n])*", RegexOptions.CultureInvariant)]
    private static partial Regex Paths();
    [GeneratedRegex(@"\.(\w+)(?![\w\\/])", RegexOptions.CultureInvariant)]
    private static partial Regex Endings();
    /// <summary>What stands between quotes, or between characters no path holds.</summary>
    [GeneratedRegex(@"[^""<>|*?\x00-\x1F]+", RegexOptions.CultureInvariant)]
    private static partial Regex Pieces();

    /// <summary>What stands between two paths in one word: a class path, commands one after the other, a list, a block. A folder
    /// may be called like this as well, so the word as it stands counts, too.</summary>
    private static readonly char[] Between = [';', ',', '&', '|', '(', ')', '{', '}'];

    /// <summary>The text with its variables put in as Windows does (LauncherService starts programs with that), in one pass. A
    /// foreign profile may name thousands of them, and each can stand for 32,000 characters: that counts. A percent sign that
    /// belongs to no variable, as in a web address, costs nothing.</summary>
    internal static string Expanded(string text, Found found)
    {
        if (!text.Contains('%')) return text;
        var variables = found.Variables.GetAlternateLookup<ReadOnlySpan<char>>();
        var whole = new StringBuilder(text.Length);
        for (var at = 0; at < text.Length;)
        {
            var end = text[at] == '%' ? text.IndexOf('%', at + 1) : -1;
            if (end < 0 || !variables.TryGetValue(text.AsSpan(at + 1, end - at - 1), out var value)) { whole.Append(text[at++]); continue; }
            found.Spend(value.Length);
            whole.Append(value);
            at = end + 1;
            // Windows starts nothing with longer ones.
            if (found.TooMuch || whole.Length > short.MaxValue) return text;
        }
        return whole.Length > short.MaxValue ? text : whole.ToString();
    }

    /// <summary>The folders of the scripts in the arguments of a program ("-File C:\…\a.ps1", "tools\a.py"), however they are
    /// quoted.</summary>
    /// <param name="start">Where the program starts: a script without a drive is looked for from there.</param>
    private static void InArguments(string? arguments, string? start, Found found)
    {
        // Windows starts nothing with longer ones.
        if (arguments is not { Length: <= short.MaxValue } text) return;
        InText(Expanded(text, found), start, found);
        // As an address its characters may be written in another way.
        if (text.Contains("file:", StringComparison.OrdinalIgnoreCase) && Uri.UnescapeDataString(text) is var plain && plain != text) InText(Expanded(plain, found), start, found);
    }

    private static void InText(string whole, string? start, Found found)
    {
        foreach (Match match in Paths().Matches(whole))
            foreach (var folder in ScriptFolders(match.Value))
            {
                found.Add(Path.TrimEndingDirectorySeparator(folder));
                if (found.TooMuch) return;
            }
        if (start == null) return;
        foreach (Match piece in Pieces().Matches(whole))
        {
            // A folder's name may hold an apostrophe, and PowerShell quotes with it: both readings count.
            Words(piece.Value);
            if (piece.ValueSpan.Contains('\'')) foreach (var part in piece.Value.Split('\'')) Words(part);
        }

        void Words(string text)
        {
            // Quoted as a whole, or a word of its own.
            Parts(text.Trim());
            if (text.Contains(' ')) foreach (var word in text.Split(' ', StringSplitOptions.RemoveEmptyEntries)) Parts(word);
        }

        void Parts(string word)
        {
            FromStart(word);
            if (word.IndexOfAny(Between) < 0) return;
            foreach (var part in word.Split(Between, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)) FromStart(part);
        }

        void FromStart(string word)
        {
            if (found.TooMuch || RemoteUploadFolder.OnDrive(word)) return;
            Resolve(word);
            // "--script=a\b.js", "/script:a\b.vbs", "-javaagent:a\b.jar=8080:c.yaml", "--import=file:a/b.mjs", "@a\b.js". No path holds a
            // colon; a folder's name may hold an equals sign, so what follows the first one counts as a whole, too.
            if (word.IndexOfAny(['=', ':']) >= 0)
                foreach (var part in word.Split(':', StringSplitOptions.RemoveEmptyEntries))
                {
                    if (part.Length < word.Length) Resolve(part);
                    if (part.IndexOf('=') is var option and >= 0) Resolve(part[(option + 1)..]);
                    if (part.Contains('=')) foreach (var value in part.Split('=', StringSplitOptions.RemoveEmptyEntries)) Resolve(value);
                }
            if (word.TrimStart('&', '(', '@', '{', ';', ',') is var bare && bare.Length < word.Length) Resolve(bare);
        }

        void Resolve(string path)
        {
            // A drive of its own was looked at above; two slashes in front are a host.
            if (path.Contains(':') || path is ['\\' or '/', '\\' or '/', ..]) return;
            foreach (var folder in ScriptFolders(path))
            {
                if (found.TooMuch) return;
                found.Spend(folder.Length);
                found.Add(Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder, start)));
            }
        }
    }

    /// <summary>The folder of each script in a path, with its slash at the end; none for a name alone.</summary>
    private static IEnumerable<string> ScriptFolders(string path)
    {
        int slash = -1, before = -1, from = 0;
        foreach (Match ending in Endings().Matches(path))
        {
            var next = path.AsSpan(from, ending.Index - from).LastIndexOfAny('\\', '/');
            if (next >= 0) slash = from + next;
            from = ending.Index;
            if (slash == before || (!RemoteUploadFolder.IsProgram(ending.Value) && !ending.Value.Equals(".ts", StringComparison.OrdinalIgnoreCase))) continue;
            before = slash;
            yield return path[..(slash + 1)];
        }
    }

    private static string? Text(JsonElement value, Found found) => value.ValueKind == JsonValueKind.String ? Text(value.GetString, found) : null;

    private static string? Text(Func<string?> read, Found found)
    {
        try { return read(); }
        // Half a character: no path Windows knows, and no name of a place either. Each one costs an exception.
        catch (InvalidOperationException) { found.Spend(200); return null; }
    }
}

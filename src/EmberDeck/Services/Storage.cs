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
    /// Such a copy sends no requests that use the person's AI subscriptions.</summary>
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
public static class Log
{
    private static readonly object Gate = new();
    /// <param name="detail">Optional short technical detail without personal data (e.g. an API path and a wait time).</param>
    public static void Error(string area, Exception error, string? detail = null)
    {
        // Never log provider payloads, commands, credentials or user prompts.
        lock (Gate)
        {
            try
            {
                var file = AppPaths.FilePath("emberdeck.log");
                if (File.Exists(file) && new FileInfo(file).Length > 2_000_000) File.Move(file, file + ".1", true);
                var line = detail == null
                    ? JsonSerializer.Serialize(new { time = DateTimeOffset.UtcNow, area, type = error.GetType().Name, code = error.HResult })
                    : JsonSerializer.Serialize(new { time = DateTimeOffset.UtcNow, area, type = error.GetType().Name, code = error.HResult, detail = detail.Length > 120 ? detail[..120] : detail });
                File.AppendAllText(file, line + Environment.NewLine);
            }
            catch (IOException) { }
        }
    }
}
public sealed class ProfileStore(string? directory = null)
{
    private readonly string _directory = directory ?? AppPaths.Root;
    /// <summary>
    /// Set by <see cref="Read"/> when a profile file exists but neither it nor the backup could be read. Then the
    /// UI must not treat the start as a first run (that would replace the file); it offers recovery instead.
    /// </summary>
    public string? Unreadable { get; private set; }
    /// <summary>Set by <see cref="Read"/> when profile.json could not be read and the previous version
    /// (profile.backup.json) was loaded instead: the time that version was saved. The unreadable file has then been
    /// kept as profile.unreadable-…json, and the interface says once that an older state is shown.</summary>
    public DateTime? RecoveredFrom { get; private set; }
    /// <summary>Largest profile accepted for saving (UTF-8 bytes of the JSON the interface sends; sizeLimits.ts).</summary>
    public const int MaxSaveBytes = 2_000_000;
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
        if (File.Exists(path)) File.Replace(temp, path, Path.Combine(_directory, "profile.backup.json")); else File.Move(temp, path);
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
    public static void WriteAllBytes(string path, byte[] bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
        var temp = path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
            stream.Write(bytes);
        File.Move(temp, path, true);
    }
    public static void WriteAllText(string path, string text) => WriteAllBytes(path, Encoding.UTF8.GetBytes(text));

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
    public static void Set(string value, string origin) => File.WriteAllBytes(AppPaths.FilePath("ha-token.bin"), ProtectedData.Protect(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { value, origin })), null, DataProtectionScope.CurrentUser));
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

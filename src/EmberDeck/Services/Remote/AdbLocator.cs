using System.Diagnostics;
using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>The platform-tools folder the user picked plus the SHA-256 (lower-case hex) of each file at that moment.
/// A caller persists this (remote.json, "adb": { folder, sha256 }) and hands it back to <see cref="AdbLocator.Find"/>.
/// Equal when folder (ignoring case) and every hash are equal.</summary>
public sealed record AdbChoice(string Folder, IReadOnlyDictionary<string, string> Sha256)
{
    public bool Equals(AdbChoice? other) =>
        other is not null && string.Equals(Folder, other.Folder, StringComparison.OrdinalIgnoreCase) && Sha256.Count == other.Sha256.Count
        && Sha256.All(h => other.Sha256.TryGetValue(h.Key, out var hash) && string.Equals(h.Value, hash, StringComparison.OrdinalIgnoreCase));

    public override int GetHashCode() => StringComparer.OrdinalIgnoreCase.GetHashCode(Folder);
}

/// <summary>A usable adb: the full path of adb.exe and where it came from.</summary>
public sealed record AdbTool(string ExePath, string Folder, AdbSource Source);

public enum AdbSource { Chosen, Path, AndroidSdk }

/// <summary>Result of a lookup. <see cref="Tool"/> is null when nothing usable was found; <see cref="HashChanged"/> is true
/// when the chosen folder still exists but its files differ from the remembered hashes (the user must confirm again).</summary>
public sealed record AdbLookup(AdbTool? Tool, bool HashChanged, string? ChangedFile = null);

/// <summary>File and environment access of <see cref="AdbLocator"/>, replaceable in tests.</summary>
public interface IAdbEnvironment
{
    string? GetVariable(string name);
    bool FileExists(string path);
    /// <summary>Opens for reading with FileShare.Read, so nobody can write the file while it is checked.</summary>
    Stream OpenRead(string path);
    /// <summary>Current process environment (name, value).</summary>
    IEnumerable<KeyValuePair<string, string?>> Variables();
    Process? Start(ProcessStartInfo info);
}

public sealed class SystemAdbEnvironment : IAdbEnvironment
{
    public string? GetVariable(string name) => Environment.GetEnvironmentVariable(name);
    public bool FileExists(string path) => File.Exists(path);
    public Stream OpenRead(string path) => new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
    public Process? Start(ProcessStartInfo info) => Process.Start(info);
    public IEnumerable<KeyValuePair<string, string?>> Variables() =>
        Environment.GetEnvironmentVariables().Cast<System.Collections.DictionaryEntry>()
            .Select(e => new KeyValuePair<string, string?>((string)e.Key, e.Value as string));
}

/// <summary>Finds a user-provided adb (Android platform-tools; never bundled, SDK licence) and secures its use: only
/// drive-letter folders, SHA-256 of adb.exe and its two DLLs remembered when chosen and checked before every start,
/// start by full path with a scrubbed environment and never with -a (which would expose the adb server to the network).</summary>
public sealed class AdbLocator(IAdbEnvironment? env = null)
{
    public const string ExeName = "adb.exe";
    /// <summary>The files whose hashes are remembered: the program and the two DLLs it loads from its own folder.</summary>
    public static readonly IReadOnlyList<string> Files = [ExeName, "AdbWinApi.dll", "AdbWinUsbApi.dll"];

    private readonly IAdbEnvironment _env = env ?? new SystemAdbEnvironment();

    /// <summary>Order: the folder the user chose (hash must still match), then PATH, then the Android Studio SDK folder.
    /// PATH and SDK finds are user-installed and not hash-pinned; the first time they are used the caller should offer
    /// <see cref="Choose"/> to pin them.</summary>
    public AdbLookup Find(AdbChoice? chosen = null)
    {
        var changed = false;
        string? changedFile = null;
        if (chosen is not null)
        {
            var verdict = Verify(chosen, out var file);
            if (verdict == AdbVerdict.Ok) return new(new AdbTool(Path.Combine(chosen.Folder, ExeName), chosen.Folder, AdbSource.Chosen), false);
            if (verdict == AdbVerdict.Changed) { changed = true; changedFile = file; }
        }
        foreach (var dir in (_env.GetVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            if (TryTool(dir.Trim('"'), AdbSource.Path) is { } fromPath) return new(fromPath, changed, changedFile);
        var local = _env.GetVariable("LOCALAPPDATA");
        if (!string.IsNullOrWhiteSpace(local) && TryTool(Path.Combine(local, "Android", "Sdk", "platform-tools"), AdbSource.AndroidSdk) is { } sdk)
            return new(sdk, changed, changedFile);
        return new(null, changed, changedFile);
    }

    private AdbTool? TryTool(string folder, AdbSource source)
    {
        try { LauncherService.RequireDrivePath(folder, "Ordner"); }
        catch (InvalidDataException) { return null; }
        var exe = Path.Combine(folder, ExeName);
        return _env.FileExists(exe) ? new AdbTool(exe, folder, source) : null;
    }

    /// <summary>The user picked a folder (dialog). Refuses network/device paths and folders without adb.exe, then remembers
    /// the SHA-256 of adb.exe and (if present) both DLLs.</summary>
    public AdbChoice Choose(string folder)
    {
        LauncherService.RequireDrivePath(folder, "Ordner");
        folder = Path.TrimEndingDirectorySeparator(folder);
        if (!_env.FileExists(Path.Combine(folder, ExeName))) throw new FileNotFoundException("In diesem Ordner liegt keine adb.exe.");
        var hashes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var name in Files)
        {
            var path = Path.Combine(folder, name);
            if (_env.FileExists(path)) hashes[name] = Hash(path);
            else if (name == ExeName) throw new FileNotFoundException("In diesem Ordner liegt keine adb.exe.");
        }
        return new AdbChoice(folder, hashes);
    }

    public enum AdbVerdict { Ok, Missing, Changed }

    /// <summary>Compares the files in the folder with the remembered hashes. A file that was remembered but is gone, one
    /// that appeared later, or any differing hash counts as changed; no adb.exe at all is missing.</summary>
    public AdbVerdict Verify(AdbChoice choice, out string? file)
    {
        file = null;
        try { LauncherService.RequireDrivePath(choice.Folder, "Ordner"); }
        catch (InvalidDataException) { return AdbVerdict.Missing; }
        if (!_env.FileExists(Path.Combine(choice.Folder, ExeName))) return AdbVerdict.Missing;
        foreach (var name in Files)
        {
            var path = Path.Combine(choice.Folder, name);
            var exists = _env.FileExists(path);
            var known = choice.Sha256.TryGetValue(name, out var expected);
            if (exists != known) { file = name; return AdbVerdict.Changed; }
            if (exists && !string.Equals(Hash(path), expected, StringComparison.OrdinalIgnoreCase)) { file = name; return AdbVerdict.Changed; }
        }
        return AdbVerdict.Ok;
    }

    private string Hash(string path)
    {
        using var stream = _env.OpenRead(path);
        return Convert.ToHexStringLower(SHA256.HashData(stream));
    }

    /// <summary>The only way to start adb. adb.exe and the DLLs next to it are opened with FileShare.Read (no write, rename
    /// or delete by anyone else), a chosen adb is verified against the remembered hashes from those very handles, the
    /// process is started, and the handles are released only afterwards. A swap between check and start is therefore not
    /// possible for the same user either. Throws InvalidOperationException when a chosen adb changed or was not confirmed.</summary>
    public Process? Start(AdbTool tool, IEnumerable<string> arguments, AdbChoice? chosen = null)
    {
        var args = arguments.ToList();
        if (args.Any(IsListenAllFlag)) throw new InvalidDataException("adb darf nicht mit -a gestartet werden.");
        var changed = new InvalidOperationException("adb hat sich geändert und muss neu bestätigt werden.");
        var isChosen = tool.Source == AdbSource.Chosen;
        if (isChosen && (chosen is null || !SamePath(chosen.Folder, tool.Folder) || !SamePath(Path.Combine(chosen.Folder, ExeName), tool.ExePath)))
            throw changed;
        var info = BuildStartInfo(tool, args);
        var handles = new List<Stream>();
        try
        {
            foreach (var name in Files)
            {
                var path = Path.Combine(tool.Folder, name);
                var exists = _env.FileExists(path);
                if (isChosen && exists != chosen!.Sha256.ContainsKey(name)) throw changed;
                if (!exists) continue;
                Stream handle;
                try { handle = _env.OpenRead(path); }
                catch (IOException) { throw changed; }
                handles.Add(handle);
                if (isChosen && !string.Equals(Convert.ToHexStringLower(SHA256.HashData(handle)), chosen!.Sha256[name], StringComparison.OrdinalIgnoreCase))
                    throw changed;
            }
            return _env.Start(info);
        }
        finally { foreach (var h in handles) h.Dispose(); }
    }

    private static bool SamePath(string a, string b) =>
        string.Equals(Path.TrimEndingDirectorySeparator(a), Path.TrimEndingDirectorySeparator(b), StringComparison.OrdinalIgnoreCase);

    /// <summary>Start info for adb: full path, no shell, scrubbed environment, working directory = adb's folder.</summary>
    private ProcessStartInfo BuildStartInfo(AdbTool tool, List<string> args)
    {
        LauncherService.RequireDrivePath(tool.ExePath, "Programm");
        var info = new ProcessStartInfo(tool.ExePath)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = tool.Folder,
        };
        foreach (var a in args) info.ArgumentList.Add(a);
        info.Environment.Clear();
        foreach (var kv in ScrubEnvironment(_env.Variables())) info.Environment[kv.Key] = kv.Value;
        return info;
    }

    /// <summary>Drops ADB_* and ANDROID_ADB_* (server address, port, trace, key paths) so a poisoned environment cannot
    /// redirect adb to a foreign server.</summary>
    public static Dictionary<string, string?> ScrubEnvironment(IEnumerable<KeyValuePair<string, string?>> source)
    {
        var result = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
        foreach (var (name, value) in source)
        {
            if (name.StartsWith("ADB_", StringComparison.OrdinalIgnoreCase) || name.StartsWith("ANDROID_ADB_", StringComparison.OrdinalIgnoreCase)) continue;
            result[name] = value;
        }
        return result;
    }

    private static bool IsListenAllFlag(string a) =>
        a == "-a" || (a.Length > 1 && a[0] == '-' && a[1] != '-' && a.Skip(1).All(char.IsAsciiLetter) && a.Contains('a'));
}

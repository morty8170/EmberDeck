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

/// <summary>An argument adb must never get (<see cref="AdbLocator.CheckArguments"/>): refused before anything starts. Not a
/// sign of a broken or changed adb.</summary>
public sealed class AdbArgumentException(string message) : ArgumentException(message);

/// <summary>A usable adb: the full path of adb.exe and where it came from.</summary>
public sealed record AdbTool(string ExePath, string Folder, AdbSource Source);

/// <summary>Where adb came from: a folder the person chose, EmberDeck's own download (data folder, tools\platform-tools,
/// pinned like a chosen folder), the Android SDK, a known install place (winget, scoop, Chocolatey: platform-tools or
/// scrcpy) or PATH.</summary>
public enum AdbSource { Chosen, Path, AndroidSdk, Downloaded, Installed }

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
    /// <summary>The folders directly in <paramref name="folder"/> whose names match <paramref name="pattern"/> (with * as
    /// a wildcard); none when the folder is missing or cannot be read.</summary>
    IEnumerable<string> Directories(string folder, string pattern) => [];
}

public sealed class SystemAdbEnvironment : IAdbEnvironment
{
    public string? GetVariable(string name) => Environment.GetEnvironmentVariable(name);
    public bool FileExists(string path) => File.Exists(path);
    public IEnumerable<string> Directories(string folder, string pattern)
    {
        try { return Directory.Exists(folder) ? Directory.GetDirectories(folder, pattern) : []; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { return []; }
    }
    public Stream OpenRead(string path) => new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
    public Process? Start(ProcessStartInfo info) => Process.Start(info);
    public IEnumerable<KeyValuePair<string, string?>> Variables() =>
        Environment.GetEnvironmentVariables().Cast<System.Collections.DictionaryEntry>()
            .Select(e => new KeyValuePair<string, string?>((string)e.Key, e.Value as string));
}

/// <summary>Finds adb (Android platform-tools; never bundled, SDK licence: the person's own install or EmberDeck's
/// download after the person's click, AdbDownloader) and secures its use: only drive-letter folders, SHA-256 of adb.exe and
/// its two DLLs pinned (remembered when chosen or downloaded, for the session when found elsewhere) and checked from held
/// handles before every start, start by full path with a scrubbed environment and never with -a (which would expose the
/// adb server to the network).</summary>
/// <param name="env">File and environment access (tests: a fake).</param>
/// <param name="downloaded">The folder EmberDeck downloads into (data folder, tools\platform-tools): a choice of that
/// folder counts as EmberDeck's download.</param>
public sealed class AdbLocator(IAdbEnvironment? env = null, string? downloaded = null)
{
    public const string ExeName = "adb.exe";
    /// <summary>The files whose hashes are remembered: the program and the two DLLs it loads from its own folder.</summary>
    public static readonly IReadOnlyList<string> Files = [ExeName, "AdbWinApi.dll", "AdbWinUsbApi.dll"];

    /// <summary>Known install places below an environment folder (* matches one folder name): winget's and scoop's
    /// platform-tools and scrcpy packages (scrcpy ships adb next to itself) and Chocolatey's adb package. Drive paths only.</summary>
    internal static readonly IReadOnlyList<(string Variable, string Path)> KnownPlaces =
    [
        ("LOCALAPPDATA", @"Microsoft\WinGet\Packages\Google.PlatformTools_*\platform-tools"),
        ("LOCALAPPDATA", @"Microsoft\WinGet\Packages\Genymobile.scrcpy_*\scrcpy-win64-*"),
        ("USERPROFILE", @"scoop\apps\adb\current\platform-tools"),
        ("USERPROFILE", @"scoop\apps\scrcpy\current"),
        ("ProgramData", @"chocolatey\lib\adb\tools\platform-tools"),
    ];

    private readonly IAdbEnvironment _env = env ?? new SystemAdbEnvironment();
    private readonly string? _downloaded = downloaded is null ? null : Path.TrimEndingDirectorySeparator(downloaded);

    /// <summary>Order (R37): the folder the person chose or EmberDeck downloaded (hashes must still match), the Android
    /// Studio SDK (%LOCALAPPDATA%\Android\Sdk, ANDROID_HOME, ANDROID_SDK_ROOT), the known install places, then PATH. A
    /// chosen folder that changed is reported (<see cref="AdbLookup.HashChanged"/>); finds outside a choice are pinned for
    /// the session by the caller (<see cref="Choose"/> before the first start).</summary>
    public AdbLookup Find(AdbChoice? chosen = null)
    {
        var changed = false;
        string? changedFile = null;
        if (chosen is not null)
        {
            var verdict = Verify(chosen, out var file);
            if (verdict == AdbVerdict.Ok)
                return new(new AdbTool(Path.Combine(chosen.Folder, ExeName), chosen.Folder, IsDownloaded(chosen.Folder) ? AdbSource.Downloaded : AdbSource.Chosen), false);
            if (verdict == AdbVerdict.Changed) { changed = true; changedFile = file; }
        }
        foreach (var sdk in SdkFolders())
            if (TryTool(sdk, AdbSource.AndroidSdk) is { } fromSdk) return new(fromSdk, changed, changedFile);
        foreach (var place in InstalledFolders())
            if (TryTool(place, AdbSource.Installed) is { } installed) return new(installed, changed, changedFile);
        foreach (var dir in (_env.GetVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            if (TryTool(dir.Trim('"'), AdbSource.Path) is { } fromPath) return new(fromPath, changed, changedFile);
        return new(null, changed, changedFile);
    }

    /// <summary>A folder is EmberDeck's own download folder.</summary>
    public bool IsDownloaded(string folder) => _downloaded != null && SamePath(folder, _downloaded);

    private IEnumerable<string> SdkFolders()
    {
        if (_env.GetVariable("LOCALAPPDATA") is { Length: > 0 } local) yield return Path.Combine(local, "Android", "Sdk", "platform-tools");
        foreach (var name in (string[])["ANDROID_HOME", "ANDROID_SDK_ROOT"])
            if (_env.GetVariable(name) is { Length: > 0 } root) yield return Path.Combine(root.Trim('"'), "platform-tools");
    }

    /// <summary>The known install places that exist (a * folder expanded through the environment, newest name first).</summary>
    private IEnumerable<string> InstalledFolders()
    {
        foreach (var (variable, relative) in KnownPlaces)
        {
            if (_env.GetVariable(variable) is not { Length: > 0 } root) continue;
            IEnumerable<string> folders = [root];
            foreach (var part in relative.Split('\\'))
                folders = part.Contains('*')
                    ? folders.SelectMany(f => _env.Directories(f, part).OrderDescending(StringComparer.OrdinalIgnoreCase)).ToList()
                    : folders.Select(f => Path.Combine(f, part)).ToList();
            foreach (var folder in folders) yield return folder;
        }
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
    /// or delete by anyone else), verified against the pinned hashes (<paramref name="chosen"/> for its folder: chosen,
    /// downloaded or pinned for the session – whatever the source, an adb without its pin never starts) from those very
    /// handles, the process is started, and the handles are released only afterwards. A swap between check and start is
    /// therefore not possible for the same user either. Throws InvalidOperationException when the adb changed or comes
    /// without its pin, and <see cref="AdbArgumentException"/> for arguments adb must never get (<see cref="CheckArguments"/>).</summary>
    public Process? Start(AdbTool tool, IEnumerable<string> arguments, AdbChoice? chosen = null)
    {
        var args = arguments.ToList();
        CheckArguments(args);
        var changed = new InvalidOperationException("adb hat sich geändert und muss neu bestätigt werden.");
        var isChosen = chosen is not null && SamePath(chosen.Folder, tool.Folder) && SamePath(Path.Combine(chosen.Folder, ExeName), tool.ExePath);
        if (!isChosen) throw changed;
        var info = BuildStartInfo(tool, args);
        var handles = new List<Stream>();
        try
        {
            foreach (var name in Files)
            {
                var path = Path.Combine(tool.Folder, name);
                var exists = _env.FileExists(path);
                if (exists != chosen!.Sha256.ContainsKey(name)) throw changed;
                if (!exists) continue;
                Stream handle;
                try { handle = _env.OpenRead(path); }
                catch (IOException) { throw changed; }
                handles.Add(handle);
                if (!string.Equals(Convert.ToHexStringLower(SHA256.HashData(handle)), chosen.Sha256[name], StringComparison.OrdinalIgnoreCase))
                    throw changed;
            }
            return _env.Start(info);
        }
        finally { foreach (var h in handles) h.Dispose(); }
    }

    /// <summary>adb's global options take these values as the next argument (or attached: "-sSERIAL").</summary>
    private static readonly string[] ValueOptions = ["-s", "-t", "-H", "-P"];

    /// <summary>
    /// adb reads its global options before the sub-command ("adb [-d|-e|-s SERIAL|-t ID|-H HOST|-P PORT|-a|-L SOCKET]
    /// COMMAND …"); everything after the first word that is no option belongs to the sub-command (so "shell am start -a
    /// android.intent.action.VIEW" passes: that -a is the intent's action). Before the sub-command never: "-a" (the
    /// server would listen on every interface), anything else written as one dash and letters with an "a" in it, "-L"
    /// (the server's listen socket, which could name the network as well), the server modes "server", "nodaemon" and
    /// "fork-server" (adb keeps reading global options after them) and "--reply-fd"; a value of -s/-t/-H/-P that reads as
    /// an option is refused too (fail-closed). Throws <see cref="AdbArgumentException"/>.
    /// </summary>
    public static void CheckArguments(IReadOnlyList<string> args)
    {
        for (var i = 0; i < args.Count; i++)
        {
            var a = args[i];
            if (a is "server" or "nodaemon" or "fork-server" or "--reply-fd")
                throw new AdbArgumentException("adb darf nicht als Server gestartet werden.");
            if (!a.StartsWith('-')) return; // the sub-command: its own arguments follow
            if (Array.IndexOf(ValueOptions, a) >= 0)
            {
                if (i + 1 >= args.Count || args[i + 1].StartsWith('-')) throw new AdbArgumentException("adb-Option ohne gültigen Wert.");
                i++;
                continue;
            }
            if (a.Length > 2 && Array.IndexOf(ValueOptions, a[..2]) >= 0) continue; // "-sSERIAL": the value is attached
            if (a.StartsWith("-L", StringComparison.Ordinal)) throw new AdbArgumentException("adb darf keinen eigenen Server-Socket bekommen.");
            if (IsListenAllFlag(a)) throw new AdbArgumentException("adb darf nicht mit -a gestartet werden.");
        }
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

using System.Collections.Frozen;

namespace EmberDeck.Services.Remote;

/// <summary>Folders that may not receive files: <paramref name="Below"/> with everything below them, <paramref name="Exactly"/>
/// only themselves (something is started from there; Windows looks for a program's libraries beside it, not below).</summary>
internal sealed record RemoteFolderRules(IReadOnlyCollection<string> Below, IReadOnlyCollection<string> Exactly)
{
    /// <summary>Folders that are refused with every folder above them: an AI agent reads its instructions in its project folder
    /// and in each folder above it.</summary>
    public IReadOnlyCollection<string> Above { get; init; } = [];
}

/// <summary>What is wrong with a folder for receiving files. The first value is also what a forgotten answer says.</summary>
internal enum RemoteFolderState
{
    /// <summary>Something starts from there.</summary>
    Refused,
    Fine,
    /// <summary>No folder, not a full path, or not reachable.</summary>
    Missing,
    Network,
    /// <summary>The folder itself is a link or another reparse point.</summary>
    Link,
    /// <summary>It holds a program or script (when it is chosen, or the standard folder was there before the first file).</summary>
    Programs,
    /// <summary>The drive cannot keep the mark of the web (FAT32, exFAT).</summary>
    NoMark,
    /// <summary>It cannot be told right now, because a saved profile or the choice cannot be read. Nothing is received, but
    /// another try a moment later is worth it.</summary>
    Unknown,
}

/// <summary>
/// The one folder files from phones and tablets go into. A device chooses the name of a file and its content, so no folder
/// is taken from which something is started or read by name: otherwise "Dateien an den PC senden" alone could put a library
/// beside a program and get what "Programme starten" refuses. The person's choice stands in a file of the host
/// (<see cref="FileName"/>), never in the profile, an export, a backup or an import: a foreign profile could name the startup
/// folder. Only the PC's own folder dialog changes it; no command takes a path. Works on the drive: never on the interface's
/// thread.
/// </summary>
/// <param name="file">Where the choice is kept.</param>
/// <param name="standard">The folder without a choice (made when the first file comes).</param>
/// <param name="rules">The folders that are refused, read anew each time; null: cannot be read, so nothing is received.</param>
internal sealed class RemoteUploadFolder(string file, Func<string> standard, Func<RemoteFolderRules?> rules)
{
    public const string FileName = "remote-files.json";

    /// <summary>Endings of files that start something or are loaded by something that starts.</summary>
    internal static readonly FrozenSet<string> Programs =
        new[] { "exe", "com", "scr", "dll", "ocx", "cpl", "msi", "bat", "cmd", "ps1", "psm1", "vbs", "js", "wsf", "hta", "py", "ahk" }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>Files interpreters run or load beyond <see cref="Programs"/>. Not here: ".ts", television recordings are called like that,
    /// too (a script of that name counts only where a program is told to run it, RemoteFolderSources).</summary>
    internal static readonly FrozenSet<string> Scripts =
        new[] { "jar", "pyw", "pyz", "mjs", "cjs", "jse", "vbe", "rb", "pl", "php", "lua", "sh", "r", "tcl" }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>What Windows says about a folder (tests: a drive that keeps no marks).</summary>
    public Func<string, RemoteFolderFacts?> Look { get; init; } = RemoteUploadDisk.Look;

    /// <summary>The folder in use: the person's choice, or the standard one (also when the file is damaged).</summary>
    public string Current => Chosen() ?? standard();
    /// <summary>The person chose none.</summary>
    public bool IsStandard => Chosen() == null;

    private string? Chosen()
    {
        if (AtomicFile.TryReadJson(file, "remote-files") is not { } json) return null;
        try { return json["folder"] is JsonValue value && value.TryGetValue<string>(out var folder) && OnDrive(folder) ? folder : null; }
        // Named twice, or half a character: JSON finds out only now.
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return null; }
    }

    /// <summary>Takes a folder the person picked on the PC; null goes back to the standard one. Anything but
    /// <see cref="RemoteFolderState.Fine"/> changes nothing.</summary>
    /// <exception cref="IOException">The choice cannot be written.</exception>
    public RemoteFolderState Choose(string? folder)
    {
        if (folder == null)
        {
            if (File.Exists(file)) File.Delete(file);
            return RemoteFolderState.Fine;
        }
        var state = Check(folder, out var facts);
        if (state != RemoteFolderState.Fine) return state;
        try
        {
            if (Directory.EnumerateFiles(facts!.Path).Any(IsProgram)) return RemoteFolderState.Programs;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return RemoteFolderState.Missing; }
        // Where it really lies: a letter for a folder is gone tomorrow.
        AtomicFile.WriteAllText(file, new JsonObject { ["folder"] = facts.Path }.ToJsonString(JsonOptions.Pretty));
        return RemoteFolderState.Fine;
    }

    /// <summary>A program or a script, by the ending of its name.</summary>
    internal static bool IsProgram(string file) => Path.GetExtension(file).TrimStart('.') is var ending && (Programs.Contains(ending) || Scripts.Contains(ending));

    /// <summary>The folder for a new file, or null when it takes none right now; <paramref name="state"/> says why. The standard
    /// folder is made; a chosen one that is gone is not, and nothing goes elsewhere instead.</summary>
    public RemoteFolderFacts? Open(out RemoteFolderState state) => Open(make: true, out state);

    /// <summary>Whether a file could come now, for the card and the settings on the PC. Makes no folder.</summary>
    public RemoteFolderState Now()
    {
        Open(make: false, out var state);
        return state;
    }

    private RemoteFolderFacts? Open(bool make, out RemoteFolderState state)
    {
        try
        {
            state = Chosen() is { } chosen ? Check(chosen, out var facts) : Standard(make, out facts);
            return facts;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            Log.Warn("remote-file", ex);
            state = ex is IOException or UnauthorizedAccessException ? RemoteFolderState.Unknown : RemoteFolderState.Missing;
            return null;
        }
    }

    private RemoteFolderState Standard(bool make, out RemoteFolderFacts? facts)
    {
        facts = null;
        var folder = standard();
        if (!OnDrive(folder)) return RemoteFolderState.Missing;
        var there = Directory.Exists(folder);
        if (!there)
        {
            // Looked at before it is made: no empty folder stays where none is allowed.
            if (Path.GetDirectoryName(folder) is not { } parent || RemoteUploadDisk.Real(parent) is not { } real) return RemoteFolderState.Missing;
            if (Allowed(Path.Combine(real, Path.GetFileName(folder))) is var allowed and not RemoteFolderState.Fine) return allowed;
            if (!make) return RemoteFolderState.Fine;
            Directory.CreateDirectory(folder);
        }
        var state = Check(folder, out facts);
        if (facts == null || !there || !HoldsForeignPrograms(facts.Path)) return state;
        facts = null;
        return RemoteFolderState.Programs;
    }

    /// <summary>The standard folder is never chosen by hand, so what lies there was never looked at: a setup somebody saved into
    /// it would find a device's library beside itself. Once a file was received there (it carries EmberDeck's
    /// mark), programs change nothing any more, as in a chosen folder.</summary>
    private static bool HoldsForeignPrograms(string folder) =>
        Directory.EnumerateFiles(folder).Any(IsProgram) && !Directory.EnumerateFiles(folder).Any(RemoteUploadDisk.Marked);

    /// <summary>The folder an upload began in, checked again before its file gets its name; null when it is no longer the same
    /// folder or no longer allowed (<paramref name="state"/>). Another choice made meanwhile does not matter.</summary>
    public RemoteFolderFacts? Again(RemoteFolderFacts before, out RemoteFolderState state)
    {
        ArgumentNullException.ThrowIfNull(before);
        state = Check(before.Path, out var facts);
        if (facts == null || (Same(facts.Path, before.Path) && facts.Volume == before.Volume)) return facts;
        state = RemoteFolderState.Missing;
        return null;
    }

    private RemoteFolderState Check(string folder, out RemoteFolderFacts? facts)
    {
        facts = null;
        // Before anything is opened: a network path would log in to that host.
        if (LauncherService.IsNetworkPath(folder)) return RemoteFolderState.Network;
        if (!OnDrive(folder)) return RemoteFolderState.Missing;
        try
        {
            if (new DriveInfo(folder[..1]).DriveType == DriveType.Network) return RemoteFolderState.Network;
            if (Look(folder) is not { } found) return RemoteFolderState.Missing;
            if (found.Link) return RemoteFolderState.Link;
            if (Allowed(found.Path) is var allowed and not RemoteFolderState.Fine) return allowed;
            if (!found.KeepsMarks) return RemoteFolderState.NoMark;
            facts = found;
            return RemoteFolderState.Fine;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { return RemoteFolderState.Missing; }
    }

    /// <summary>What the rules say about a folder; <paramref name="real"/> is where it really lies.</summary>
    private RemoteFolderState Allowed(string real)
    {
        if (rules() is not { } refused) return RemoteFolderState.Unknown;
        // ".claude", ".ssh", ".git" …: programs read them by name.
        if (real.Split('\\').Any(part => part.StartsWith('.'))) return RemoteFolderState.Refused;
        return !refused.Exactly.Any(rule => Same(real, Resolved(rule))) && !refused.Below.Any(rule => Inside(real, Resolved(rule)))
            && !refused.Above.Any(rule => Inside(Resolved(rule), real)) ? RemoteFolderState.Fine : RemoteFolderState.Refused;
    }

    /// <summary>Where a folder of the rules really lies; one that does not exist (yet) as it is written.</summary>
    private static string Resolved(string rule)
    {
        if (!OnDrive(rule)) return rule;
        // A letter for a network folder never leads here, and asking for it could wait for a server that is off.
        try { return new DriveInfo(rule[..1]).DriveType == DriveType.Network ? rule : RemoteUploadDisk.Real(rule) ?? Path.GetFullPath(rule); }
        catch (Exception ex) when (ex is IOException or ArgumentException or NotSupportedException) { return rule; }
    }

    private static bool Same(string a, string b) => string.Equals(a.TrimEnd('\\'), b.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
    private static bool Inside(string folder, string rule) => Same(folder, rule) || folder.StartsWith(rule.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);

    /// <summary>A full path on a drive letter ("C:\…"), nothing relative, no device path.</summary>
    internal static bool OnDrive(string? path) => path is { Length: >= 3 } && char.IsAsciiLetter(path[0]) && path[1] == ':' && path[2] is '\\' or '/';
}

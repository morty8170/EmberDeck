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
    /// <summary>Something starts from there, or the rules cannot be read right now.</summary>
    Refused,
    Fine,
    /// <summary>No folder, not a full path, or not reachable.</summary>
    Missing,
    Network,
    /// <summary>The folder itself is a link or another reparse point.</summary>
    Link,
    /// <summary>It holds a program or script (choice only).</summary>
    Programs,
    /// <summary>The drive cannot keep the mark of the web (FAT32, exFAT).</summary>
    NoMark,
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

    /// <summary>What Windows says about a folder (tests: a drive that keeps no marks).</summary>
    public Func<string, RemoteFolderFacts?> Look { get; init; } = RemoteUploadDisk.Look;

    /// <summary>The folder in use: the person's choice, or the standard one (also when the file is damaged).</summary>
    public string Current => Chosen() ?? standard();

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
            if (Directory.EnumerateFiles(facts!.Path).Any(f => Programs.Contains(Path.GetExtension(f).TrimStart('.')))) return RemoteFolderState.Programs;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return RemoteFolderState.Missing; }
        // Where it really lies: a letter for a folder is gone tomorrow.
        AtomicFile.WriteAllText(file, new JsonObject { ["folder"] = facts.Path }.ToJsonString(JsonOptions.Pretty));
        return RemoteFolderState.Fine;
    }

    /// <summary>The folder for a new file, or null when it takes none right now. The standard folder is made; a chosen one
    /// that is gone is not, and nothing goes elsewhere instead.</summary>
    public RemoteFolderFacts? Open()
    {
        try
        {
            if (Chosen() is { } chosen) return Check(chosen, out var there) == RemoteFolderState.Fine ? there : null;
            var folder = standard();
            if (!OnDrive(folder)) return null;
            if (!Directory.Exists(folder))
            {
                // Looked at before it is made: no empty folder stays where none is allowed.
                if (Path.GetDirectoryName(folder) is not { } parent || RemoteUploadDisk.Real(parent) is not { } real
                    || !Allowed(Path.Combine(real, Path.GetFileName(folder)))) return null;
                Directory.CreateDirectory(folder);
            }
            return Check(folder, out var facts) == RemoteFolderState.Fine ? facts : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            Log.Warn("remote-file", ex);
            return null;
        }
    }

    /// <summary>The folder an upload began in, checked again before its file gets its name; null when it is no longer the same
    /// folder or no longer allowed. Another choice made meanwhile does not matter.</summary>
    public RemoteFolderFacts? Again(RemoteFolderFacts before)
    {
        ArgumentNullException.ThrowIfNull(before);
        return Check(before.Path, out var facts) == RemoteFolderState.Fine && Same(facts!.Path, before.Path) && facts.Volume == before.Volume ? facts : null;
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
            if (!Allowed(found.Path)) return RemoteFolderState.Refused;
            if (!found.KeepsMarks) return RemoteFolderState.NoMark;
            facts = found;
            return RemoteFolderState.Fine;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { return RemoteFolderState.Missing; }
    }

    /// <summary>Whether the rules leave a folder alone; <paramref name="real"/> is where it really lies.</summary>
    private bool Allowed(string real)
    {
        if (rules() is not { } refused) return false;
        // ".claude", ".ssh", ".git" …: programs read them by name.
        if (real.Split('\\').Any(part => part.StartsWith('.'))) return false;
        return !refused.Exactly.Any(rule => Same(real, Resolved(rule))) && !refused.Below.Any(rule => Inside(real, Resolved(rule)))
            && !refused.Above.Any(rule => Inside(Resolved(rule), real));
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

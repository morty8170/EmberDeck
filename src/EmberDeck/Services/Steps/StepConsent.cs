using System.Security.Cryptography;

namespace EmberDeck.Services.Steps;

/// <summary>What a question showed: the entry by what it does, and each script file it starts as it was at that moment. The yes
/// holds for exactly this.</summary>
public sealed record StepConsent
{
    /// <summary>A script larger than this is told apart by its length and time only.</summary>
    private const long MaxScript = 16_000_000;
    private readonly ScriptState?[] _scripts;

    public string Entry { get; }
    private StepConsent(StepEntry entry)
    {
        Entry = entry.Content;
        _scripts = [.. entry.Steps.Select(s => s.Kind == "script" ? ScriptState.Read(s.Target) : null)];
    }
    public static StepConsent For(StepEntry entry) => new(entry);

    /// <summary>Whether the step at this place still starts what was shown; false also for a script that was not there.</summary>
    internal bool Holds(int index, Step step) => step.Kind != "script" || (_scripts[index] != null && Same(index, step));

    /// <summary>Whether nothing changed since the question. A script that is missing now as before is for the runner to name.</summary>
    internal bool Unchanged(StepEntry entry) => entry.Content == Entry && entry.Steps.Select((step, i) => step.Kind != "script" || Same(i, step)).All(same => same);
    private bool Same(int index, Step step) => ScriptState.Read(step.Target) == _scripts[index];

    /// <summary>What a script file is right now: its content's hash, or, when it cannot be read or is too large, its length and
    /// time.</summary>
    private sealed record ScriptState(string? Hash, long Length, DateTime Written)
    {
        /// <summary>Null when not even that can be read: then it does not start. A device's question is built before the runner has
        /// checked the path, so a network or device path is not touched here either: opening it would sign in at a stranger's
        /// server.</summary>
        public static ScriptState? Read(string path)
        {
            try { LauncherService.RequireDrivePath(path, "Programm"); }
            catch (InvalidDataException) { return null; }
            try
            {
                using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                return file.Length > MaxScript ? new(null, file.Length, File.GetLastWriteTimeUtc(file.SafeFileHandle)) : new(Convert.ToHexString(SHA256.HashData(file)), 0, default);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { /* not readable: its length and time below */ }
            try { return new FileInfo(path) is { Exists: true } info ? new(null, info.Length, info.LastWriteTimeUtc) : null; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return null; }
        }
    }
}
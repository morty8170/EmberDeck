using System.Collections.Concurrent;
using System.ComponentModel;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>Windows refused to start a program or load a file because of application control: Smart App Control, App
/// Control for Business or AppLocker. Windows' own text for it names neither the cause nor what to do. The texts stay
/// German; the interface translates them (src/ui/src/locales/en-host.ts). Every confirmed block is remembered for the
/// "Sicherheit & Kompatibilität" overview (feature and file name only, for this run of EmberDeck).</summary>
public static partial class AppControl
{
    /// <summary>ERROR_SYSTEM_INTEGRITY_POLICY_VIOLATION: Smart App Control or App Control for Business.</summary>
    public const int PolicyViolation = WindowsProtection.PolicyViolation;
    /// <summary>ERROR_ACCESS_DISABLED_BY_POLICY: AppLocker or a software restriction policy.</summary>
    public const int DisabledByPolicy = WindowsProtection.DisabledByPolicy;
    public const string Message = "Windows hat den Programmstart blockiert (Smart App Control oder eine andere Windows-Richtlinie). Unbekannte oder nicht signierte Programme startet Windows dann nicht.";
    public const string UpdateMessage = "Update nicht installiert: Windows hat den Installer blockiert (Smart App Control oder eine andere Windows-Richtlinie). Nichts wurde verändert.";

    /// <summary>The same codes as HRESULT, as a blocked DLL or .NET assembly reports them (FileLoadException).</summary>
    private const int PolicyViolationResult = unchecked((int)0x800711C7), DisabledByPolicyResult = unchecked((int)0x800704EC);

    public static bool Blocked(Exception? error)
    {
        for (var current = error; current != null; current = current.InnerException)
        {
            if (current is Win32Exception { NativeErrorCode: PolicyViolation or DisabledByPolicy }) return true;
            if (current.HResult is PolicyViolationResult or DisabledByPolicyResult) return true;
        }
        return false;
    }

    /// <summary>The text for the dashboard: the explanation above for a blocked start, otherwise the error's own message.</summary>
    public static string Describe(Exception error) => Blocked(error) ? Message : error.Message;

    /* ---------------- confirmed blocks of this run ---------------- */

    /// <summary>A feature Windows actually blocked while EmberDeck ran: "programs" (shortcut, game or music app),
    /// "update" (the installer), "modules" (a library EmberDeck loads).</summary>
    public sealed record Block(string Feature, string? File, DateTimeOffset Time);
    private static readonly ConcurrentDictionary<string, Block> Blocks = new();
    public static event Action? Recorded;

    /// <summary>Remembers a confirmed block (the newest per feature) when <paramref name="error"/> is one. A repeat
    /// within five minutes (a poll failing every 2 seconds) only refreshes the time and starts no new check.</summary>
    public static bool Record(string feature, Exception error)
    {
        if (!Blocked(error)) return false;
        var now = DateTimeOffset.UtcNow;
        var repeat = Blocks.TryGetValue(feature, out var previous) && now - previous.Time < TimeSpan.FromMinutes(5);
        Blocks[feature] = new Block(feature, FileName(error), now);
        if (!repeat) Recorded?.Invoke();
        return true;
    }
    /// <summary>Where a refused start belongs in "Sicherheit & Kompatibilität", by the command that failed, on the PC or from
    /// a phone or tablet: "programs" for shortcut, game and music tiles and built widgets' blocks; anything else that fails
    /// this way is a library EmberDeck itself loads.</summary>
    public static string FeatureOf(string? command) =>
        command is "shortcut.run" or "shortcut.start" or "shortcut.try" or "custom.run" or "games.launch" or "media.launch" or "media.resume" or "steam.open" ? "programs" : "modules";
    public static Block[] Recent() => Blocks.Values.OrderByDescending(b => b.Time).ToArray();
    /// <summary>A new check found the feature working again: the old block no longer applies.</summary>
    public static void Forget(string feature) => Blocks.TryRemove(feature, out _);

    /// <summary>Only the file name of the program Windows refused (from Process.Start's message), never its folder.</summary>
    internal static string? FileName(Exception error)
    {
        for (var current = error; current != null; current = current.InnerException!)
            if (QuotedPath().Match(current.Message) is { Success: true } match) return Path.GetFileName(match.Groups[1].Value);
        return null;
    }
    [GeneratedRegex(@"'([^']+\.(?:exe|com|bat|cmd|lnk|msi|dll))'", RegexOptions.IgnoreCase)] private static partial Regex QuotedPath();
}

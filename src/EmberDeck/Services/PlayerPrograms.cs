using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// Which program in the mixer a player of the Windows media control sounds through, so that the media page sets the volume of
/// Spotify and not that of the headset. Windows does not say it: a player has an app id, an audio session has a process. Pure. Only
/// programs that have a session right now count, and what fits none of them is left open rather than guessed.
/// </summary>
internal static partial class PlayerPrograms
{
    /// <summary>A program with an audio session.</summary>
    /// <param name="Key">The key of its column in the mixer (mixer.ts Program.key).</param>
    /// <param name="Process">Its process name, or that of the program it is a part of: both are asked.</param>
    /// <param name="Path">Its file, when Windows says it.</param>
    /// <param name="AppId">The app id Windows gives its process; only a Store app has one.</param>
    internal readonly record struct Sounding(string Key, string Process, string? Path, string? AppId);

    /// <summary>A browser's player is called by the browser, a web app of it by the browser and the app; its sound is the whole browser's.</summary>
    private static readonly (string Source, string Process)[] Browsers = [("MSEdge", "msedge"), ("Chrome", "chrome"), ("Brave", "brave"), ("Opera", "opera"), ("Vivaldi", "vivaldi")];
    /// <summary>Firefox and its relatives call themselves by 16 hexadecimal digits made from the folder they are in.</summary>
    private static readonly string[] Foxes = ["firefox", "librewolf", "waterfox", "floorp", "zen"];

    /// <param name="source">The player's app id ("Spotify.exe", "{known folder}\…\vlc.exe", "Family_hash!App", "Chrome").</param>
    public static string? KeyOf(string? source, IReadOnlyCollection<Sounding> programs)
    {
        if (string.IsNullOrWhiteSpace(source) || programs.Count == 0) return null;
        string? By(Func<Sounding, bool> fits) => programs.FirstOrDefault(fits).Key;
        bool Same(string? a, string? b) => a is { Length: > 0 } && string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
        // What Windows itself says about a Store app; else the package its file lies in.
        if (By(p => Same(p.AppId, source)) is { } app) return app;
        if (source.Split('!') is [{ Length: > 0 } family, { Length: > 0 }] && By(p => Same(FamilyOf(p), family)) is { } packaged) return packaged;
        // Every other program without an id of its own is called by its file.
        var file = source[(source.LastIndexOf('\\') + 1)..];
        if (file.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) file = file[..^4];
        if (By(p => Same(p.Process, file)) is { } named) return named;
        // The music apps EmberDeck knows, whatever they call themselves.
        foreach (var process in MusicService.ProcessesOf(source))
            if (By(p => Same(p.Process, process)) is { } known) return known;
        // (Whole words: "Operator" is no Opera.)
        if (Browsers.FirstOrDefault(b => source.StartsWith(b.Source, StringComparison.OrdinalIgnoreCase) && (source.Length == b.Source.Length || !char.IsLower(source[b.Source.Length]))).Process is { } browser) return By(p => Same(p.Process, browser));
        if (!Fox().IsMatch(source)) return null;
        // Two of them at once: nobody can say which one it is.
        var foxes = programs.Where(p => Foxes.Contains(p.Process, StringComparer.OrdinalIgnoreCase)).Select(p => p.Key).Distinct().ToList();
        return foxes.Count == 1 ? foxes[0] : null;
    }

    /// <summary>The family of the package a program belongs to ("Name_hash").</summary>
    private static string? FamilyOf(Sounding program)
    {
        if (program.AppId?.Split('!') is [{ Length: > 0 } family, _]) return family;
        return program.Path is { } path && PackagedApps.PackageOf(path)?.Split('_') is { Length: > 2 } parts ? $"{parts[0]}_{parts[^1]}" : null;
    }

    [GeneratedRegex("^[0-9A-F]{16}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)] private static partial Regex Fox();
}

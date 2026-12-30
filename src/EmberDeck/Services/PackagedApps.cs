using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using Windows.ApplicationModel.Core;
using Windows.Management.Deployment;

namespace EmberDeck.Services;

/// <summary>
/// Name and picture of a Store app by the file of its program. Some of these files have no name of their own ("WhatsApp.Root")
/// and no icon; Windows' start menu has both. Read once per file by those who ask (AudioPrograms, IconStore), never for a
/// program that is no Store app.
/// </summary>
internal static partial class PackagedApps
{
    /// <summary>The full name of the package a program's file lies in ("…\WindowsApps\&lt;full name&gt;\…"), or null.</summary>
    internal static string? PackageOf(string path)
    {
        var parts = path.Split('\\');
        for (var i = 0; i + 2 < parts.Length; i++)
            if (parts[i].Equals("WindowsApps", StringComparison.OrdinalIgnoreCase) && FullName().IsMatch(parts[i + 1])) return parts[i + 1];
        return null;
    }

    /// <summary>What the start menu calls the app; null when it is none, or when it has several and none of them fits. Asked once
    /// per file: the window switcher asks every few seconds.</summary>
    public static string? Name(string path) => PackageOf(path) == null ? null : Names.GetOrAdd(path, _ => Read(path, (entries, process) =>
        Fitting(entries.Select(e => e.DisplayInfo.DisplayName).ToList(), process) is >= 0 and var i ? entries[i].DisplayInfo.DisplayName : null));
    private static readonly ConcurrentDictionary<string, string?> Names = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>A name for programmers, not for people: "WhatsApp.Root".</summary>
    internal static bool Technical(string name) => name.Contains('.') && !name.Contains(' ');

    /// <summary>The app's picture (PNG), or null.</summary>
    public static byte[]? Logo(string path) => Read(path, (entries, process) =>
    {
        if (entries.Count == 0) return null;
        var entry = entries[Math.Max(0, Fitting(entries.Select(e => e.DisplayInfo.DisplayName).ToList(), process))];
        using var stream = entry.DisplayInfo.GetLogo(new Windows.Foundation.Size(48, 48)).OpenReadAsync().AsTask().GetAwaiter().GetResult().AsStreamForRead();
        using var copy = new MemoryStream();
        stream.CopyTo(copy);
        return copy.ToArray();
    });

    /// <summary>Which of a package's start menu names belongs to this process: the only one, else the one it begins with; -1: none.</summary>
    internal static int Fitting(IReadOnlyList<string> names, string process) =>
        names.Count == 1 ? 0 : names.ToList().FindIndex(name => name.Split(' ')[0] is { Length: > 1 } word && process.StartsWith(word, StringComparison.OrdinalIgnoreCase));

    private static T? Read<T>(string path, Func<IReadOnlyList<AppListEntry>, string, T?> read) where T : class
    {
        if (PackageOf(path) is not { } package) return null;
        // Off the caller's thread: the window's thread must not wait for an answer that comes back on it.
        try { return Task.Run(async () => new PackageManager().FindPackageForUser("", package) is { } found ? read(await found.GetAppListEntriesAsync(), Path.GetFileNameWithoutExtension(path)) : null).GetAwaiter().GetResult(); }
        catch (Exception ex) when (Steps.ProgramList.Expected(ex)) { Log.Swallow("packaged-app", ex); return null; }
    }

    [GeneratedRegex(@"^[A-Za-z0-9.-]{3,50}_\d+(\.\d+){3}_[a-z0-9]+_[^_]*_[a-z0-9]{13}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex FullName();
}

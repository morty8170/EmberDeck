using System.Text.RegularExpressions;

namespace EmberDeck.Services;

public static partial class Log
{
    /// <summary>
    /// Removes personal data from free text before it reaches the log: drive and network paths, URL query and
    /// fragment, e-mail addresses, long hex or Base64 runs (token patterns) and the Windows user name. The patterns
    /// are a safety net, not a licence: callers still pass only short technical details.
    /// </summary>
    public static string Scrub(string text) => Scrub(text, Environment.UserName);

    internal static string Scrub(string text, string? userName)
    {
        if (string.IsNullOrEmpty(text)) return text;
        text = UrlTail().Replace(text, "$1");
        text = Email().Replace(text, "<email>");
        text = UncPath().Replace(text, "<path>");
        text = DrivePath().Replace(text, "<path>");
        text = HexRun().Replace(text, "<token>");
        text = TokenRun().Replace(text, "<token>");
        // Short names ("a", "pc") would also hit ordinary words.
        if (userName is { Length: >= 3 }) text = Regex.Replace(text, Regex.Escape(userName), "<user>", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        return text;
    }

    [GeneratedRegex(@"(\b[a-z][a-z0-9+.-]*://[^\s?#""']*)[?#][^\s""']*", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex UrlTail();
    [GeneratedRegex(@"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", RegexOptions.CultureInvariant)]
    private static partial Regex Email();
    [GeneratedRegex(@"\\\\[^\s\\/""'<>|]+\\[^\s""'<>|]*", RegexOptions.CultureInvariant)]
    private static partial Regex UncPath();
    [GeneratedRegex(@"\b[A-Za-z]:[\\/][^\s""'<>|]*", RegexOptions.CultureInvariant)]
    private static partial Regex DrivePath();
    [GeneratedRegex(@"\b[0-9A-Fa-f]{32,}\b", RegexOptions.CultureInvariant)]
    private static partial Regex HexRun();
    [GeneratedRegex(@"(?=[A-Za-z0-9+_-]*[0-9])(?=[A-Za-z0-9+_-]*[A-Za-z])[A-Za-z0-9+_-]{32,}={0,2}", RegexOptions.CultureInvariant)]
    private static partial Regex TokenRun();
}

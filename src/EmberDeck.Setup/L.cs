using System;
using System.Globalization;
using System.Linq;

namespace EmberDeck.Setup;

/// <summary>
/// Setup language, German or English: "--language=de|en" (the in-app updater passes the interface language), else
/// the Windows display language. Switchable on the first page; the choice goes on to the engine (/LANG) and to
/// EmberDeck's first start (--language), so the in-app setup opens in the same language.
/// </summary>
internal static class L
{
    public static bool English { get; set; } = Initial();
    /// <summary>"Wi-Fi" is one word: no line ends at its hyphen.</summary>
    public static string T(string german, string english) => English ? english.Replace("Wi-Fi", "Wi\u2011Fi") : german;
    public static string Code => English ? "en" : "de";
    /// <summary>Language names in installer/EmberDeck.iss ([Languages]).</summary>
    public static string InnoName => English ? "english" : "german";

    private static bool Initial()
    {
        var chosen = Environment.GetCommandLineArgs().FirstOrDefault(a => a.StartsWith("--language=", StringComparison.Ordinal))?.Substring("--language=".Length);
        if (chosen is "de" or "en") return chosen == "en";
        return !string.Equals(CultureInfo.CurrentUICulture.TwoLetterISOLanguageName, "de", StringComparison.OrdinalIgnoreCase);
    }
}

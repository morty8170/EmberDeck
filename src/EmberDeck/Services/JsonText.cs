using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>JSON text before it is parsed.</summary>
public static partial class JsonText
{
    /// <summary>The same text with half characters replaced by U+FFFD ("\ud83d" without its second half: an emoji cut in the middle,
    /// for example by a length limit). JSON can hold them, .NET can neither read nor write them: one in a name or note kept the whole
    /// profile from being saved. Everything else stays letter by letter, also a path like "C:\\ud83d".</summary>
    public static string Whole(string json) => !json.Contains("\\ud", StringComparison.OrdinalIgnoreCase) ? json
        : Escape().Replace(json, m => m.Groups["half"].Success ? "\\uFFFD" : m.Value);

    /// <summary>One escape after the other, so that an escaped backslash never starts one; both halves count as one.</summary>
    [GeneratedRegex(@"\\(?:u[dD][89abAB][0-9a-fA-F]{2}\\u[dD][c-fC-F][0-9a-fA-F]{2}|(?<half>u[dD][89a-fA-F][0-9a-fA-F]{2})|.)", RegexOptions.CultureInvariant | RegexOptions.Singleline)]
    private static partial Regex Escape();
}

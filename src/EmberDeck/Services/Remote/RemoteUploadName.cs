using System.Collections.Frozen;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Remote;

/// <summary>
/// What a file from a phone or tablet is called on the PC. The name comes from a device, so it may not choose a place (only
/// the last part of a path counts), not mean something else to Windows than to the person (device names, another stream of a
/// file, direction characters), not act on its own when somebody only looks at the folder (<see cref="Defused"/>), not tell an AI
/// agent what to do that is sent there later (<see cref="ForAgents"/>), and not be changed by Windows afterwards (spaces and dots
/// at the end): the proof the device gets covers exactly this name. The order
/// of the steps matters; the checks for whole names come last, because cutting can make one.
/// </summary>
internal static class RemoteUploadName
{
    /// <summary>The name of a file that came without a usable one.</summary>
    public const string Fallback = "Datei";
    /// <summary>UTF-16 units of a name, before "_" or ".download" is added.</summary>
    public const int MaxLength = 120;
    /// <summary>How a file that is not finished yet begins; no received file may.</summary>
    public const string UnfinishedPrefix = ".emberdeck-";
    /// <summary>UTF-16 units of what a device sends that are looked at, from its end; the contract allows no longer name. Thousands
    /// of accents in the wrong order cost Windows time with the square of their number (<see cref="OneSpelling"/>).</summary>
    private const int MaxSent = 1024;
    private const int MaxEnding = 16, Numbers = 999, Draws = 5;

    /// <summary>The ending for a name that has none, by the type the device gives.</summary>
    private static readonly FrozenDictionary<string, string> Endings = new Dictionary<string, string>
    {
        ["image/jpeg"] = "jpg", ["image/png"] = "png", ["image/heic"] = "heic", ["image/webp"] = "webp", ["image/gif"] = "gif", ["video/mp4"] = "mp4",
        ["video/quicktime"] = "mov", ["application/pdf"] = "pdf", ["text/plain"] = "txt", ["audio/mpeg"] = "mp3",
    }.ToFrozenDictionary(StringComparer.OrdinalIgnoreCase);

    /// <summary>Types that make Explorer contact another address or load a picture from it when the folder is only looked
    /// at, and those whose ending Explorer never shows ("photo.jpg.pif" reads "photo.jpg"): they get ".download" behind
    /// them. The content stays; whoever wants the file takes the ending away again.</summary>
    private static readonly FrozenSet<string> Defused = new[]
    {
        "lnk", "pif", "url", "website", "scf", "library-ms", "search-ms", "searchconnector-ms", "appref-ms", "settingcontent-ms", "msc", "wsh", "desklink", "mapimail", "mydocs",
        "zfsendtotarget", "accountpicture-ms", "theme", "themepack", "deskthemepack", "msstyles",
    }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>Whole names an AI agent takes for its instructions or settings when it starts in the folder: a shortcut may send one
    /// there long after the file came. Like the types above they get ".download" behind them. Looked up in the two programs the
    /// steps "claude" and "codex" start: Codex reads AGENTS.md and the override beside it (and names somebody adds in its own
    /// settings), Claude Code CLAUDE.md, the local one, AGENTS.md and .mcp.json. Both run git, which follows a file called ".git" to
    /// another folder, over the network as well. Claude Code is built with Bun, which by itself reads the last ones where it
    /// starts, unless it was built not to; that was not tried. Their folders (".claude", ".codex") no device can make.</summary>
    internal static readonly FrozenSet<string> ForAgents = new[]
    {
        "AGENTS.md", "AGENTS.override.md", "CLAUDE.md", "CLAUDE.local.md", ".mcp.json", ".git",
        ".env", ".env.local", ".env.development", ".env.production", ".env.test", "bunfig.toml",
    }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>Names Windows keeps for devices, whatever ending follows.</summary>
    private static readonly FrozenSet<string> Reserved = new[] { "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$" }
        .Concat("0123456789¹²³".SelectMany(digit => new[] { "COM" + digit, "LPT" + digit })).ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>The name for the drive, from what the device sent (null: nothing readable). Never throws.</summary>
    /// <param name="type">The MIME type as the device gives it; only used when the name has no ending.</param>
    public static string Clean(string? name, string? type)
    {
        var text = Trimmed(Legible(name is { Length: > MaxSent } ? name[^MaxSent..] : name ?? ""));
        if (text.Length == 0) text = Fallback;
        var (stem, ending) = Split(text);
        if (ending.Length == 0 && type != null && Endings.TryGetValue(type.Split(';')[0].Trim(), out var known)) ending = "." + known;
        if (stem.Length + ending.Length > MaxLength)
        {
            var room = MaxLength - ending.Length;
            if (char.IsHighSurrogate(stem[room - 1])) room--;
            stem = stem[..room];
        }
        text = Trimmed(stem + ending);
        if (text.Length == 0) text = Fallback;

        var dot = text.IndexOf('.');
        if (Reserved.Contains((dot < 0 ? text : text[..dot]).TrimEnd(' ')) || text.Equals("desktop.ini", StringComparison.OrdinalIgnoreCase)
            || text.Equals("autorun.inf", StringComparison.OrdinalIgnoreCase) || text.StartsWith(UnfinishedPrefix, StringComparison.OrdinalIgnoreCase)) text = "_" + text;
        var last = text.LastIndexOf('.');
        return (last >= 0 && Acts(text[(last + 1)..])) || ForAgents.Contains(text) ? text + ".download" : text;
    }

    /// <summary>The names to try, in this order, until one is free: the name itself, "name (2).ext" to "(999)", then a few
    /// with eight random digits.</summary>
    public static IEnumerable<string> Candidates(string clean)
    {
        yield return clean;
        var (stem, ending) = Split(clean);
        for (var number = 2; number <= Numbers; number++) yield return stem + " (" + number.ToString(CultureInfo.InvariantCulture) + ")" + ending;
        for (var draw = 0; draw < Draws; draw++) yield return stem + " (" + RandomNumberGenerator.GetInt32(100_000_000).ToString("D8", CultureInfo.InvariantCulture) + ")" + ending;
    }

    /// <summary>The last part of a path, in one spelling, without characters nobody sees and those Windows does not take.</summary>
    private static string Legible(string name)
    {
        name = name[(name.LastIndexOfAny(['/', '\\']) + 1)..];
        var text = new StringBuilder(name.Length);
        // Half characters first: Normalize throws on them.
        for (var i = 0; i < name.Length; i++)
        {
            if (!char.IsSurrogate(name[i])) text.Append(name[i]);
            else if (char.IsHighSurrogate(name[i]) && i + 1 < name.Length && char.IsLowSurrogate(name[i + 1])) text.Append(name[i]).Append(name[++i]);
        }
        var whole = OneSpelling(text.ToString());
        text.Clear();
        foreach (var rune in whole.EnumerateRunes())
        {
            if (Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator) continue;
            if (rune.Value is ':' or '*' or '?' or '"' or '<' or '>' or '|') text.Append('_');
            else text.Append(rune.ToString());
        }
        // Once more: a character nobody sees may have stood between a letter and its accent.
        return OneSpelling(text.ToString());
    }

    private static string OneSpelling(string text)
    {
        try { return text.Normalize(NormalizationForm.FormC); }
        // A character Windows does not know: the name stays as it is written.
        catch (ArgumentException) { return text; }
    }

    /// <summary>One of <see cref="Defused"/>, or a class id ("photo.jpg.{…}"), which Explorer takes for a type and does not show.</summary>
    private static bool Acts(string ending) => Defused.Contains(ending) || ending is ['{', .., '}'];

    private static string Trimmed(string text) => text.TrimEnd(' ', '.').TrimStart(' ');

    /// <summary>The name without its ending, and the ending with its dot ("" when it has none): what follows the last dot,
    /// unless that dot comes first, or more than 16 characters or a space follow it.</summary>
    private static (string Stem, string Ending) Split(string text)
    {
        var dot = text.LastIndexOf('.');
        return dot > 0 && text.Length - dot - 1 is >= 1 and <= MaxEnding && !text.AsSpan(dot).Contains(' ') ? (text[..dot], text[dot..]) : (text, "");
    }
}

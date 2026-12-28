using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>Texts of a phone's notifications before anybody sees them: whoever wrote them is unknown, so nothing in them may
/// turn the writing direction around, hide itself or grow without end.</summary>
public static class PhoneText
{
    private const int Joiner = 0x200D, EmojiLook = 0xFE0F;

    /// <summary><paramref name="text"/> on one line: line breaks, tabs and control characters become one space, direction,
    /// invisible and private characters go (the joiner inside an emoji stays), at most <paramref name="limit"/> UTF-16 units
    /// with "…" at the end when it was longer, never through a character. Null when nothing is left to see.</summary>
    public static string? Clean(string? text, int limit)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(limit, 1);
        if (string.IsNullOrEmpty(text)) return null;
        var kept = new StringBuilder(Math.Min(text.Length, 1024));
        var afterEmoji = false;
        // A half character comes out of here as U+FFFD, which is dropped like one a phone sent.
        foreach (var rune in text.EnumerateRunes())
        {
            var category = Rune.GetUnicodeCategory(rune);
            if (rune.Value == Joiner && afterEmoji) { kept.Append(rune.ToString()); afterEmoji = false; continue; }
            if (Rune.IsWhiteSpace(rune) || category is UnicodeCategory.Control)
            {
                if (kept.Length > 0 && kept[^1] != ' ') kept.Append(' ');
                afterEmoji = false;
                continue;
            }
            if (category is UnicodeCategory.Format or UnicodeCategory.PrivateUse or UnicodeCategory.OtherNotAssigned or UnicodeCategory.Surrogate
                || rune.Value is 0x115F or 0x1160 or 0x3164 or 0xFFA0 or 0x2800 or 0xFFFD) continue;
            kept.Append(rune.ToString());
            afterEmoji = category is UnicodeCategory.OtherSymbol or UnicodeCategory.ModifierSymbol || rune.Value == EmojiLook;
        }
        var clean = kept.ToString().Trim(' ', (char)Joiner);
        if (clean.Length == 0) return null;
        return clean.Length <= limit ? clean : Cut(clean, limit - 1) + "…";
    }

    /// <summary>The front of <paramref name="text"/> in at most <paramref name="room"/> units: whole characters as a person
    /// sees them, or, when even the first is larger, whole code points.</summary>
    private static string Cut(string text, int room)
    {
        var end = 0;
        while (end < text.Length && StringInfo.GetNextTextElementLength(text, end) is var size && end + size <= room) end += size;
        if (end == 0)
        {
            end = Math.Min(room, text.Length);
            if (end > 0 && char.IsHighSurrogate(text[end - 1])) end--;
        }
        return text[..end].TrimEnd();
    }
}

/// <summary>
/// The guess what is a one-time code or a password, for a phone that cannot hold them back itself (iPhone; the Android app
/// decides on the phone, by the same rule: contract-notify, section 11): a group of 4 to 8 digits, also written in small
/// groups, together with a telling word anywhere in the notification. In doubt it is one. It is a guess from words and can
/// miss one.
/// </summary>
public static partial class OneTimeCode
{
    /// <summary>Whether the parts of one notification (title, subtitle, text) together look like a code. Pass them uncut: the
    /// word may stand far behind the digits.</summary>
    public static bool In(params string?[] texts)
    {
        ArgumentNullException.ThrowIfNull(texts);
        // Invisible characters inside the digits must not hide them; wide digits and letters count as plain ones.
        var parts = texts.Select(t => PhoneText.Clean(t, int.MaxValue)?.Normalize(NormalizationForm.FormKC)).OfType<string>().ToArray();
        return parts.Any(p => Words().IsMatch(p)) && parts.Any(p => Digits().IsMatch(p));
    }

    /// <summary>An authenticator or password app, by its identifier or name: nothing of it is shown at all.</summary>
    public static bool App(string id, string? name) => SecretApps().IsMatch(id ?? "") || SecretApps().IsMatch(PhoneText.Clean(name, 200) ?? "");

    // Every repetition is bounded, so a long text costs no more than its length.
    [GeneratedRegex(@"(?<!\d)(?:\d{4,8}|\d{3,4}[ -]\d{3,4}|\d{2}(?:[ -]\d{2}){1,3}|\d(?:[ -]\d){3,7})(?!\d)", RegexOptions.CultureInvariant)]
    private static partial Regex Digits();

    [GeneratedRegex(@"code|c[oó]digo|codice|kennwort|passwor[dt]|einmal|bestätig|verif|authenti|log-?in|anmeld|sign-?in|\b(?:pin|(?:m|sms|push|chip)?-?tan|otp|2fa)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Words();

    [GeneratedRegex(@"authenticat|passwor[dt]|kennwort|\botp\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex SecretApps();
}

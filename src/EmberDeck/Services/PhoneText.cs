using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>Texts of a phone's notifications before anybody sees them: whoever wrote them is unknown, so nothing in them may
/// turn the writing direction around, hide itself or grow without end.</summary>
public static class PhoneText
{
    private const int Joiner = 0x200D, EmojiLook = 0xFE0F, Keycap = 0x20E3;

    /// <summary><paramref name="text"/> on one line: line breaks, tabs and control characters become one space, direction,
    /// invisible and private characters go (what holds an emoji together stays), at most <paramref name="limit"/> UTF-16 units
    /// with "…" at the end when it was longer, never through a character. Null when nothing is left to see, also when only
    /// marks without a letter are.</summary>
    public static string? Clean(string? text, int limit)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(limit, 1);
        if (string.IsNullOrEmpty(text)) return null;
        var kept = new StringBuilder(Math.Min(text.Length, 1024));
        bool afterSymbol = false, afterEmoji = false, perhapsKeycap = false, seen = false;
        // A half character comes out of here as U+FFFD, which is dropped like one a phone sent.
        foreach (var rune in text.EnumerateRunes())
        {
            var category = Rune.GetUnicodeCategory(rune);
            if (rune.Value == Joiner && afterEmoji) { kept.Append(rune.ToString()); afterSymbol = afterEmoji = false; continue; }
            if (rune.Value == EmojiLook)
            {
                // Once behind a symbol; behind a digit only when the frame of a keycap follows.
                if (afterSymbol) kept.Append(rune.ToString());
                else perhapsKeycap = kept.Length > 0 && kept[^1] is (>= '0' and <= '9') or '#' or '*';
                afterSymbol = false;
                continue;
            }
            if (perhapsKeycap && rune.Value == Keycap) kept.Append((char)EmojiLook);
            perhapsKeycap = false;
            if (Rune.IsWhiteSpace(rune) || category is UnicodeCategory.Control)
            {
                if (kept.Length > 0 && kept[^1] != ' ') kept.Append(' ');
                afterSymbol = afterEmoji = false;
                continue;
            }
            if (category is UnicodeCategory.Format or UnicodeCategory.PrivateUse or UnicodeCategory.OtherNotAssigned or UnicodeCategory.Surrogate || ShowsNothing(rune.Value)) continue;
            kept.Append(rune.ToString());
            seen |= category is not (UnicodeCategory.NonSpacingMark or UnicodeCategory.EnclosingMark);
            afterSymbol = afterEmoji = category is UnicodeCategory.OtherSymbol or UnicodeCategory.ModifierSymbol;
        }
        if (!seen) return null;
        var clean = kept.ToString().Trim(' ', (char)Joiner);
        return clean.Length <= limit ? clean : Cut(clean, limit - 1) + "…";
    }

    /// <summary>Letters, marks and symbols by their category, but nothing to see: blank letters, the joiner and variation
    /// marks, the empty note head, U+FFFD for what could not be read.</summary>
    private static bool ShowsNothing(int c) => c is 0x115F or 0x1160 or 0x3164 or 0xFFA0 or 0x2800 or 0xFFFD or 0x034F or 0x17B4 or 0x17B5
        or (>= 0x180B and <= 0x180F) or (>= 0xFE00 and <= 0xFE0F) or 0x1D159 or (>= 0xE0100 and <= 0xE01EF);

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
/// decides on the phone, by the same rule: contract-notify, section 11, and the shared list one-time-codes.json): 4 to 8
/// digits, also written in small groups, or letters mixed with digits, together with a telling word anywhere in the
/// notification; or a text that is digits and nothing else. What looks as much like a price, a time or a parcel's number (9 or 10
/// digits; groups split by brackets, commas or colons) is one only right beside such a word. In doubt it is one. It is a guess
/// from words: it can miss one, and it can hold back a harmless message.
/// </summary>
public static partial class OneTimeCode
{
    /// <summary>What makes digits a code, anywhere in a word; as <see cref="Plain"/> spells it, in small letters.</summary>
    private static readonly string[] Parts = Spelled(
        "code", "kennwort", "passwor", "einmal", "bestätig", "bestaetig", "verif", "authenti", "login", "log-in", "log in", "anmeld", "einlogg", "sign-in", "sign in",
        "zugang", "freigabe", "freischalt", "aktivier", "activat", "transaktionsnummer", "geheimzahl", "geheimnummer", "sicherheit", "security", "confirm", "one-time", "one time", "onetime", "passkey", "token",
        "códig", "codice", "mot de passe", "contraseñ", "parol", "wachtwoord", "inlog", "hasło", "şifre", "doğrulama", "lösenord", "passord", "adgangskod", "koodi", "κωδικ",
        "код", "парол", "验证码", "驗證碼", "校验码", "动态码", "密码", "密碼", "認証", "コード", "パスワード", "暗証", "인증", "비밀번호", "رمز", "קוד");
    /// <summary>The same as whole words only ("Tristan", "Spinat" and "Enclave" are none).</summary>
    private static readonly HashSet<string> Whole = [.. Spelled(
        "pin", "puk", "tan", "mtan", "smstan", "pushtan", "phototan", "fototan", "chiptan", "apptan", "qrtan", "etan", "itan", "mobiletan", "mobiltan", "otp", "totp", "2fa", "mfa", "kod", "kodu", "kode", "koden", "clave", "senha", "heslo", "jelszó")];
    /// <summary>Apps for codes and passwords, by the words such apps carry in their own name.</summary>
    private static readonly string[] SecretParts = Spelled("authenticat", "authentif", "passwor", "passwd", "kennwort", "passkey", "keychain");
    private static readonly HashSet<string> SecretWhole = [.. Spelled("otp", "totp", "hotp", "2fa", "mfa")];
    /// <summary>What stands before "pass" in the name of a ticket, a document or an ordinary word. Such an app keeps no passwords,
    /// and "pass" alone is no such name either.</summary>
    private static readonly HashSet<string> OtherPass = [.. Spelled(
        "boarding", "game", "ski", "season", "saison", "battle", "day", "tages", "monats", "jahres", "city", "travel", "tour", "event", "guest", "gäste", "visitor", "museum", "museums", "kultur",
        "ferien", "freizeit", "sport", "fitness", "class", "bus", "bahn", "rail", "reise", "impf", "mutter", "notfall", "by", "eng", "over", "under", "tres", "com", "kom", "encom")];

    /// <summary>Whether the parts of one notification (title, subtitle, text; the text last) together look like a code. Pass
    /// them uncut, the word may stand far behind the digits; if the end is missing already, ask <see cref="Perhaps"/>.</summary>
    public static bool In(params string?[] texts)
    {
        ArgumentNullException.ThrowIfNull(texts);
        var plain = texts.Select(Plain).ToArray();
        var telling = plain.Any(Telling);
        // Who wrote may be a phone number; a text that is digits alone is a code.
        if (plain.Any(LooksLikeCode) && (telling || (LooksLikeCode(plain[^1]) && !plain[^1].Any(char.IsLetter)))) return true;
        return telling && BesideAWord(plain);
    }

    /// <summary>The same for texts whose end is missing: the telling word may stand there, so digits that could be a code are
    /// enough.</summary>
    public static bool Perhaps(params string?[] texts)
    {
        ArgumentNullException.ThrowIfNull(texts);
        return texts.Select(Plain).Any(LooksLikeCode) || In(texts);
    }

    /// <summary>An authenticator or password app, by words in its identifier or name: nothing of it is shown at all, and it cannot
    /// be chosen. One that has only a brand for a name is not recognised.</summary>
    public static bool App(string id, string? name) => new[] { id, name }.Select(n => Plain(n).ToLowerInvariant()).Any(n =>
        SecretParts.Any(p => n.Contains(p, StringComparison.Ordinal))
        || InWords(n).Any(w => SecretWhole.Contains(w) || (w.Length > 4 && w.EndsWith("pass", StringComparison.Ordinal) && !OtherPass.Contains(w[..^4]))));

    /// <summary>One spelling, so that nothing hides behind another: no invisible characters, wide, framed and other digits as
    /// plain ones, letters without their marks.</summary>
    private static string Plain(string? text)
    {
        if (PhoneText.Clean(text, int.MaxValue) is not { } clean) return "";
        var kept = new StringBuilder(clean.Length);
        foreach (var rune in clean.Normalize(NormalizationForm.FormKD).EnumerateRunes())
            if (Rune.GetUnicodeCategory(rune) is var category && category is UnicodeCategory.DecimalDigitNumber) kept.Append((char)('0' + (int)Rune.GetNumericValue(rune)));
            else if (category is not (UnicodeCategory.NonSpacingMark or UnicodeCategory.EnclosingMark)) kept.Append(rune.ToString());
        return kept.ToString().Normalize(NormalizationForm.FormC);
    }

    private static string[] Spelled(params string[] words) => [.. words.Select(w => Plain(w).ToLowerInvariant())];

    private static bool LooksLikeCode(string plain) => Digits().IsMatch(plain) || Mixed().IsMatch(plain) || Changing().Matches(plain).Any(m => !Measure().IsMatch(m.Value));

    private static bool Telling(string plain)
    {
        // "photoTAN", "appTAN" and whatever a bank thinks of next, told from "Tristan" by the capitals.
        if (NewTan().IsMatch(plain)) return true;
        var small = plain.ToLowerInvariant();
        return Parts.Any(p => small.Contains(p, StringComparison.Ordinal)) || InWords(small).Any(Whole.Contains);
    }

    /// <summary>Digits that may as well be something else count only beside a telling word: among the three words before or behind
    /// them, title and text read one after the other, or anywhere when their own text has no letter.</summary>
    private static bool BesideAWord(string[] plain)
    {
        var all = string.Join(' ', plain);
        var start = 0;
        foreach (var text in plain)
        {
            foreach (Match digits in Loose().Matches(text))
            {
                if (!MayBeCode(text, digits)) continue;
                var (from, to) = (start + digits.Index, start + digits.Index + digits.Length);
                var before = all[Math.Max(0, from - Near)..from];
                var behind = all[to..Math.Min(all.Length, to + Near)];
                if (!text.Any(char.IsLetter) || Telling(LastWords(before)) || Telling(FirstWords(behind))) return true;
            }
            start += text.Length + 1;
        }
        return false;
    }

    private const int Near = 80;
    private static string LastWords(string text) => Word().Matches(text) is { Count: > 3 } words ? text[words[^3].Index..] : text;
    private static string FirstWords(string text) => Word().Matches(text) is { Count: > 3 } words ? text[..(words[2].Index + words[2].Length)] : text;

    /// <summary>9 or 10 digits; or 2 to 4 groups of 2 to 4 digits or 4 to 8 single ones, all split the same way, that are no price
    /// and no time.</summary>
    private static bool MayBeCode(string text, Match found)
    {
        var groups = found.Value.Split(Splitters, StringSplitOptions.RemoveEmptyEntries);
        if (groups.Length == 1) return true;
        if (!(groups.Length <= 4 && groups.All(g => g.Length is >= 2 and <= 4)) && !(groups.Length is >= 4 and <= 8 && groups.All(g => g.Length == 1))) return false;
        if (found.Value.Contains(',')) return !(groups.Length == 2 && groups[1].Length == 2) && !Money(text, found.Index, found.Index + found.Length);
        if (!found.Value.Contains(':')) return true;
        var sixty = groups[0].Length <= 2 && groups.Skip(1).All(g => g.Length == 2 && g[0] < '6');
        return !(sixty && (groups.Length == 2 || (groups.Length == 3 && int.Parse(groups[0], CultureInfo.InvariantCulture) <= 24)));
    }

    private static readonly char[] Splitters = [',', ':', ' ', '(', ')', '[', ']', '{', '}'];

    /// <summary>A currency directly before or behind, with or without a space.</summary>
    private static bool Money(string text, int from, int to)
    {
        if (from > 0 && text[from - 1] == ' ') from--;
        if (to < text.Length && text[to] == ' ') to++;
        if ((from > 0 && char.GetUnicodeCategory(text[from - 1]) == UnicodeCategory.CurrencySymbol) || (to < text.Length && char.GetUnicodeCategory(text[to]) == UnicodeCategory.CurrencySymbol)) return true;
        var (left, right) = (from, to);
        while (left > 0 && from - left <= 10 && char.IsLetter(text[left - 1])) left--;
        while (right < text.Length && right - to <= 10 && char.IsLetter(text[right])) right++;
        return Currencies.Contains(text[left..from].ToLowerInvariant()) || Currencies.Contains(text[to..right].ToLowerInvariant());
    }

    private static readonly HashSet<string> Currencies = [.. Spelled(
        "eur", "euro", "euros", "usd", "dollar", "dollars", "chf", "franken", "gbp", "pfund", "pounds", "sek", "nok", "dkk", "kr", "pln", "zł", "czk", "kč", "huf", "ft", "try", "tl",
        "rub", "руб", "jpy", "yen", "inr", "rs", "brl", "cny")];

    /// <summary>The words of a text in both readings: "2fa" with its digit, and the letters alone ("OTP123456", "PIN4711").</summary>
    private static IEnumerable<string> InWords(string plain) => Word().Matches(plain).Concat(Letters().Matches(plain)).Select(m => m.Value);

    // Every repetition is bounded, so a long text costs no more than its length.
    // Between groups: a space, a point, or a slash or any dash (the minus sign is none by its category), these with or without a
    // space on each side.
    private const string Between = @"(?:[ .]| ?[/\p{Pd}\u2212] ?)";
    [GeneratedRegex(@"(?<!\d)(?:\d{4,8}|\d{2,4}(?:" + Between + @"\d{2,4}){1,3}|\d(?:" + Between + @"\d){3,7})(?!\d)", RegexOptions.CultureInvariant)]
    private static partial Regex Digits();

    /// <summary>9 or 10 digits, or digits split by commas, by colons or by brackets (one or two, with or without spaces).</summary>
    [GeneratedRegex(@"(?<!\d)(?:\d{9,10}|\d+(?:,\d+)+|\d+(?::\d+)+|\d+(?: ?[()\[\]{}] ?(?:[()\[\]{}] ?)?\d+)+)(?!\d)", RegexOptions.CultureInvariant)]
    private static partial Regex Loose();

    /// <summary>A group such as 4F7K2Q: 4 to 10 capitals and digits, both of them.</summary>
    [GeneratedRegex(@"(?<![\p{L}\d])(?=\p{Lu}{0,9}\d)(?=\d{0,9}\p{Lu})[\p{Lu}\d]{4,10}(?![\p{L}\d])", RegexOptions.CultureInvariant)]
    private static partial Regex Mixed();

    /// <summary>A group such as a1b2c3 or ab12cd: 4 to 10 Latin letters and digits that change from one to the other twice at least.
    /// Once is a model or an amount ("Telefon15", "100euro").</summary>
    [GeneratedRegex(@"(?<![\p{L}\d])(?=[A-Za-z0-9]{4,10}(?![\p{L}\d]))(?:[A-Za-z]+[0-9]+[A-Za-z]|[0-9]+[A-Za-z]+[0-9])[A-Za-z0-9]*", RegexOptions.CultureInvariant)]
    private static partial Regex Changing();

    /// <summary>A time or a size: 19h30, 10x15.</summary>
    [GeneratedRegex(@"^[0-9]+[hHxX][0-9]+$", RegexOptions.CultureInvariant)]
    private static partial Regex Measure();

    [GeneratedRegex(@"\p{Ll}TAN(?!\p{L})", RegexOptions.CultureInvariant)]
    private static partial Regex NewTan();

    [GeneratedRegex(@"[\p{L}\d]+", RegexOptions.CultureInvariant)]
    private static partial Regex Word();

    [GeneratedRegex(@"\p{L}+", RegexOptions.CultureInvariant)]
    private static partial Regex Letters();
}

using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Texts of a phone on their way into the inbox: cleaned and cut, and the guess what is a one-time code.</summary>
public sealed class PhoneTextTests
{
    [Theory]
    [InlineData("Essen um sieben?", "Essen um sieben?")]
    [InlineData("  a\r\n\tb\u2028c\u00A0 d  ", "a b c d")]
    [InlineData("\u202Eexe.gnp\u202C \u2066x\u2069", "exe.gnp x")]
    [InlineData("a\u200Bb\u00ADc\uFEFFd", "abcd")]
    [InlineData("a\u0000b\u0007c", "a b c")]
    [InlineData("halb \uFFFD", "halb")]
    [InlineData("\u3164\u115F\u2800", null)]
    // Marks that show nothing by themselves, and nothing but marks.
    [InlineData("a\u034Fb\u17B4c\u17B5d\u180Be\u180Ff", "abcdef")]
    [InlineData("a\uFE0Fb\uFE00c\uFE0Ed\U000E0100e\U0001D159f", "abcdef")]
    [InlineData("\u034F", null)]
    [InlineData("\uFE0F\uFE0F", null)]
    [InlineData("\U000E0100 \U0001D159", null)]
    [InlineData("\u0301 \u20E3", null)]
    [InlineData("e\u0301", "e\u0301")]
    [InlineData("   ", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Direction_invisible_and_control_characters_go(string? sent, string? shown) => Assert.Equal(shown, PhoneText.Clean(sent, 80));

    [Fact]
    public void Emoji_made_of_several_parts_stay_whole()
    {
        const string family = "\U0001F468\u200D\U0001F469\u200D\U0001F467", heart = "\u2764\uFE0F\u200D\U0001F525";
        Assert.Equal(family + " " + heart, PhoneText.Clean(family + " " + heart, 80));
        const string keycap = "1\uFE0F\u20E3";
        Assert.Equal(keycap + keycap, PhoneText.Clean(keycap + keycap, 80));
        // The sign for "as a picture" counts once and only where there is one.
        Assert.Equal("\u2764\uFE0F", PhoneText.Clean("\u2764\uFE0F\uFE0F\uFE0F", 80));
        Assert.Equal("1", PhoneText.Clean("1\uFE0F", 80));
        // The joiner counts only behind an emoji; alone it could make two names look the same.
        Assert.Equal("ab", PhoneText.Clean("a\u200Db", 80));
    }

    [Fact]
    public void A_text_that_is_too_long_ends_with_dots_and_never_in_the_middle_of_a_character()
    {
        Assert.Equal(new string('a', 80), PhoneText.Clean(new string('a', 80), 80));
        Assert.Equal(new string('a', 79) + "…", PhoneText.Clean(new string('a', 81), 80));
        // The emoji would end beyond the limit: it goes as a whole.
        Assert.Equal(new string('a', 78) + "…", PhoneText.Clean(new string('a', 78) + "\U0001F44B" + "bcd", 80));
        // One "character" of endless parts still fits the limit.
        var endless = PhoneText.Clean("a" + new string('\u0301', 500), 40)!;
        Assert.True(endless.Length <= 40);
        Assert.Equal('a', endless[0]);
        // Half a character, as only a faulty sender makes it.
        Assert.Equal("a b", PhoneText.Clean("a" + (char)0xD83D + " b", 80));
    }

    [Theory]
    [InlineData("Dein Code: 123456", true)]
    [InlineData("123 456 ist dein Bestätigungscode", true)]
    [InlineData("123-456 is your verification code", true)]
    [InlineData("G-123456 is your login code", true)]
    [InlineData("Your OTP is 4711", true)]
    [InlineData("TAN 87654321 für 12,00 EUR", true)]
    [InlineData("PIN: 0815", true)]
    [InlineData("Einmalpasswort 998877", true)]
    [InlineData("Code\u200B: 12\u200B34\u200B56", true)]
    [InlineData("Votre code est 445566", true)]
    [InlineData("Tu código es 445566", true)]
    [InlineData("Essen um 19:30?", false)]
    [InlineData("Dein Paket 123456 kommt heute", false)]
    [InlineData("Der Code liegt auf dem Tisch", false)]
    [InlineData("Shopping am 24122026", false)]
    [InlineData("Code 12 34 56", true)]
    [InlineData("Code 1 2 3 4 5 6", true)]
    [InlineData("Code 12345678 10 Minuten", true)]
    [InlineData("Dein Code liegt bei Paket 123456789012", false)]
    // The banks' own spellings of TAN.
    [InlineData("photoTAN 123456", true)]
    [InlineData("Deine photoTAN: 123456", true)]
    [InlineData("appTAN 123456", true)]
    [InlineData("pushTAN 123456", true)]
    [InlineData("phototan 123456", true)]
    [InlineData("QR-TAN 123456", true)]
    [InlineData("neueTAN 123456", true)]
    [InlineData("Tristan kommt 2026 wieder", false)]
    [InlineData("Tanja bringt 1299 Spinat", false)]
    // Every kind of hyphen, a point, marks and wide or framed digits between or as digits.
    [InlineData("Code 123\u2011456", true)]
    [InlineData("Code 12\u201012\u201012", true)]
    [InlineData("Code 123\u2013456", true)]
    [InlineData("Code 123\u2014456", true)]
    [InlineData("Code 123\u2212456", true)]
    [InlineData("Code 123.456", true)]
    [InlineData("Code 12\u034F34\u034F56", true)]
    [InlineData("Code 1\uFE0F\u20E32\uFE0F\u20E33\uFE0F\u20E34\uFE0F\u20E3", true)]
    [InlineData("Code \uFF11\uFF12\uFF13\uFF14", true)]
    [InlineData("Code \u0661\u0662\u0663\u0664", true)]
    // Capitals and digits mixed.
    [InlineData("Your code is A1B2C3", true)]
    [InlineData("Shop Code: 4F7K2Q", true)]
    [InlineData("Der Code liegt im Haus B2", false)]
    // The words of other languages.
    [InlineData("Votre mot de passe : 445566", true)]
    [InlineData("V\u00E9rifiez avec 445566", true)]
    [InlineData("Tu clave es 445566", true)]
    [InlineData("Tu contrase\u00F1a es 445566", true)]
    [InlineData("Sua senha: 445566", true)]
    [InlineData("Je wachtwoord: 445566", true)]
    [InlineData("Freigabe 445566", true)]
    [InlineData("Dein Zugang: 445566", true)]
    [InlineData("Ihre Transaktionsnummer 445566", true)]
    [InlineData("Kod: 445566", true)]
    [InlineData("Twoje has\u0142o 445566", true)]
    [InlineData("Do\u011Frulama \u015Fifresi 445566", true)]
    [InlineData("\u0412\u0430\u0448 \u043A\u043E\u0434 445566", true)]
    [InlineData("\u9A8C\u8BC1\u7801 445566", true)]
    [InlineData("\u8A8D\u8A3C\u30B3\u30FC\u30C9 445566", true)]
    [InlineData("\uC778\uC99D\uBC88\uD638 445566", true)]
    // A text that is a code and nothing else needs no word.
    [InlineData("445566", true)]
    [InlineData("445 566.", true)]
    [InlineData("Wir sind 2026 da", false)]
    [InlineData(null, false)]
    public void A_group_of_digits_with_a_telling_word_is_a_code(string? text, bool code) => Assert.Equal(code, OneTimeCode.In(null, text));

    [Fact]
    public void The_word_and_the_digits_may_stand_in_different_parts_and_far_apart()
    {
        Assert.True(OneTimeCode.In("Bestätigungscode", null, "123456"));
        Assert.True(OneTimeCode.In("123456 " + new string('x', 700) + " Kennwort"));
        // Digits alone tell only as the text, not as who wrote (a phone number).
        Assert.False(OneTimeCode.In("0170 1234", null, "Bin gleich da"));
        // Two parts never make one number.
        Assert.False(OneTimeCode.In("Code 12", "34"));
    }

    [Theory]
    [InlineData("123456 bla", true)]
    [InlineData("A1B2C3 bla", true)]
    [InlineData("bla 123-456", true)]
    [InlineData("Viel Text ohne Zahl", false)]
    [InlineData("Um 7 oder um 8", false)]
    [InlineData(null, false)]
    public void Of_a_text_whose_end_is_missing_the_digits_are_enough(string? text, bool code) => Assert.Equal(code, OneTimeCode.Perhaps("Chat", text));

    [Theory]
    [InlineData("com.example.authenticator", "Schlüssel", true)]
    [InlineData("com.example.app", "Example Authenticator", true)]
    [InlineData("com.example.passwords", null, true)]
    [InlineData("com.example.app", "Passwort-Tresor", true)]
    [InlineData("com.example.app", "Mein Passkey", true)]
    [InlineData("org.example.totp", "X", true)]
    [InlineData("com.example.x", "2FA Schl\u00FCssel", true)]
    [InlineData("com.example.mypass", "X", true)]
    [InlineData("com.example.compass", "Kompass", false)]
    [InlineData("com.example.passage", "Passage", false)]
    [InlineData("com.example.chat", "Chat", false)]
    public void Authenticator_and_password_apps_are_known_by_name(string id, string? name, bool secret) => Assert.Equal(secret, OneTimeCode.App(id, name));

    [Fact]
    public void A_very_long_text_is_judged_quickly()
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        Assert.False(OneTimeCode.In("Code " + string.Concat(Enumerable.Repeat("1 2- ", 20_000))));
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5));
    }
}

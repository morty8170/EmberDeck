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
    [InlineData("   ", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Direction_invisible_and_control_characters_go(string? sent, string? shown) => Assert.Equal(shown, PhoneText.Clean(sent, 80));

    [Fact]
    public void Emoji_made_of_several_parts_stay_whole()
    {
        const string family = "\U0001F468\u200D\U0001F469\u200D\U0001F467", heart = "\u2764\uFE0F\u200D\U0001F525";
        Assert.Equal(family + " " + heart, PhoneText.Clean(family + " " + heart, 80));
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
    [InlineData(null, false)]
    public void A_group_of_digits_with_a_telling_word_is_a_code(string? text, bool code) => Assert.Equal(code, OneTimeCode.In(null, text));

    [Fact]
    public void The_word_and_the_digits_may_stand_in_different_parts_and_far_apart()
    {
        Assert.True(OneTimeCode.In("Bestätigungscode", null, "123456"));
        Assert.True(OneTimeCode.In("123456 " + new string('x', 700) + " Kennwort"));
        // Two parts never make one number.
        Assert.False(OneTimeCode.In("Code 12", "34"));
    }

    [Theory]
    [InlineData("com.example.authenticator", "Schlüssel", true)]
    [InlineData("com.example.app", "Example Authenticator", true)]
    [InlineData("com.example.passwords", null, true)]
    [InlineData("com.example.app", "Passwort-Tresor", true)]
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

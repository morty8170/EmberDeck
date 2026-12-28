using System.Text.Json.Nodes;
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

    /// <summary>One list for both sides: the Android app decides on the phone, this for the iPhone. Whoever adds a spelling adds it
    /// there, so the two cannot drift apart (contract-notify.md, section 11; NotificationFilterTest reads the same file).</summary>
    private static JsonNode Shared => JsonNode.Parse(Repository.Read("tests/EmberDeck.Tests/Fixtures/one-time-codes.json"))!;

    [Fact]
    public void A_group_of_digits_with_a_telling_word_is_a_code()
    {
        var texts = Shared["texts"]!.AsArray();
        Assert.True(texts.Count > 100);
        Assert.Empty(texts.Where(c => OneTimeCode.In((string?)c!["title"], (string?)c["text"]) != (bool)c["code"]!).Select(c => c!.ToJsonString()));
    }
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

    /// <summary>Of such an app nothing is shown, and it cannot even be chosen. So a ticket or a document that is called "…pass" must
    /// not count as one.</summary>
    [Fact]
    public void Authenticator_and_password_apps_are_known_by_name() =>
        Assert.Empty(Shared["apps"]!.AsArray().Where(a => OneTimeCode.App((string)a!["id"]!, (string?)a["name"]) != (bool)a["secret"]!).Select(a => a!.ToJsonString()));
    [Fact]
    public void A_very_long_text_is_judged_quickly()
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        Assert.False(OneTimeCode.In("Code " + string.Concat(Enumerable.Repeat("1 2-- ", 20_000))));
        Assert.False(OneTimeCode.In("Code " + string.Concat(Enumerable.Repeat("a1b2c3d4", 20_000))));
        Assert.False(OneTimeCode.In("Code " + string.Concat(Enumerable.Repeat("12 / - ", 20_000))));
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5));
    }
}

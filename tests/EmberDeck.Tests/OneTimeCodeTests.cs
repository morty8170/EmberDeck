using System.Diagnostics;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Digits that count only beside a telling word (contract-notify.md, section 11). The examples stand in
/// one-time-codes.json, which PhoneTextTests reads.</summary>
public sealed class OneTimeCodeTests
{
    [Fact]
    public void Beside_means_three_words_on_either_side_or_a_text_without_letters()
    {
        Assert.True(OneTimeCode.In("Code eins zwei 123:456"));
        Assert.False(OneTimeCode.In("Code eins zwei drei 123:456"));
        Assert.True(OneTimeCode.In("123:456 eins zwei Code"));
        Assert.False(OneTimeCode.In("123:456 eins zwei drei Code"));
        // Title and text are read one after the other; a text without a letter has only the others to tell.
        Assert.True(OneTimeCode.In("Dein Code", "123:456 gilt kurz"));
        Assert.True(OneTimeCode.In("Code eins zwei drei vier", "123:456"));
    }

    [Fact]
    public void A_text_whose_end_is_missing_is_read_the_same_way() => Assert.True(OneTimeCode.Perhaps("Bank", "Dein Code lautet 123,456 und"));

    [Fact]
    public void Long_texts_cost_no_more_than_their_length()
    {
        var watch = Stopwatch.StartNew();
        const string far = "Code eins zwei drei vier ";
        Assert.False(OneTimeCode.In(far + string.Concat(Enumerable.Repeat("1,2,3,4 x x x x ", 20_000))));
        Assert.False(OneTimeCode.In(far + string.Concat(Enumerable.Repeat("12(", 60_000))));
        Assert.False(OneTimeCode.In(far + new string('1', 300_000)));
        // GitHub's machine measures the coverage as well and needs a good 5 seconds for what takes a fraction of one here.
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(30), $"{watch.Elapsed}");
    }
}
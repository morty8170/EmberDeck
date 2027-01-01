using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>The question about clips that a phone or tablet may bring up at the PC (ClipQuestion): one at a time, with an end, and not again and
/// again. An invented clock.</summary>
public sealed class ClipQuestionTests
{
    private readonly FakeClock _clock = new();
    private readonly ClipQuestion _question;
    public ClipQuestionTests() => _question = new(_clock);
    private void Later(double minutes) => _clock.Forward(TimeSpan.FromMinutes(minutes));

    [Fact]
    public void There_is_one_question_at_a_time_and_it_ends_by_itself()
    {
        Assert.Null(_question.Ask("a"));
        // Its own stands there already: nothing comes up a second time. Another device waits for its turn.
        Assert.Equal(ClipQuestion.Asked, _question.Ask("a"));
        Assert.Equal("busy", _question.Ask("b"));
        Later(1.9);
        Assert.Equal("busy", _question.Ask("b"));
        Later(.1);
        Assert.Null(_question.Ask("b"));
    }

    [Fact]
    public void After_not_now_that_device_asks_no_more_for_ten_minutes()
    {
        Assert.Null(_question.Ask("a"));
        Later(1);
        Assert.Equal("a", _question.NotNow()); // whose question it was
        Assert.Null(_question.NotNow());
        Assert.Equal("declined", _question.Ask("a"));
        // Another device has not been told no.
        Assert.Null(_question.Ask("b"));
        _question.NotNow();
        Later(9.9);
        Assert.Equal(("declined", "declined"), (_question.Ask("a"), _question.Ask("b")));
        Later(.1);
        Assert.Null(_question.Ask("a"));
    }

    [Fact]
    public void A_question_nobody_answered_counts_from_its_end_and_a_late_no_changes_nothing()
    {
        Assert.Null(_question.Ask("a"));
        Later(5);
        Assert.Equal("declined", _question.Ask("a"));
        _question.NotNow();
        Later(6.9);
        Assert.Equal("declined", _question.Ask("a"));
        Later(.1);
        Assert.Null(_question.Ask("a"));
        // A tap on the PC's own key has the same button and no question of a device behind it.
        _question.NotNow(); _question.NotNow();
        Assert.Equal("declined", _question.Ask("a"));
    }
}

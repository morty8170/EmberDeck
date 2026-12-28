using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>How often the state of the captures goes out (capture-design 16: at most four times a second, none while nothing
/// changes), and that a tap still gets its picture at once.</summary>
public sealed class CapturePaceTests
{
    private readonly FakeClock _clock = new();
    private readonly List<int> _sent = []; // when, in ms
    private readonly DateTimeOffset _start;
    private readonly CapturePace _pace;

    public CapturePaceTests()
    {
        _start = _clock.GetUtcNow();
        _pace = new CapturePace(() => _sent.Add((int)(_clock.GetUtcNow() - _start).TotalMilliseconds), _clock);
    }
    private void After(int ms) => _clock.Forward(TimeSpan.FromMilliseconds(ms));

    [Fact]
    public void The_three_steps_of_a_screenshot_go_out_as_they_happen()
    {
        _pace.Signal(); After(80); _pace.Signal(); After(120); _pace.Signal();
        Assert.Equal([0, 80, 200], _sent);
        After(5000);
        Assert.Equal(3, _sent.Count); // nothing on its own
    }

    [Fact]
    public void A_finger_that_drums_gives_four_a_second_and_the_last_state_in_the_end()
    {
        for (var i = 0; i < 200; i++) { _pace.Signal(); After(10); } // two seconds
        After(3000);
        Assert.Equal([0, 10, 20, 30, 1000, 1010, 1020, 1030, 2000], _sent);
    }

    [Fact]
    public void What_comes_in_between_goes_out_together()
    {
        for (var i = 0; i < 4; i++) _pace.Signal();
        After(400);
        _pace.Signal(); _pace.Signal(); _pace.Signal();
        Assert.Equal(4, _sent.Count);
        After(599); Assert.Equal(4, _sent.Count);
        After(1); Assert.Equal(5, _sent.Count);
        After(5000); Assert.Equal(5, _sent.Count);
    }

    [Fact]
    public void After_the_end_nothing_goes_out_any_more()
    {
        for (var i = 0; i < 5; i++) _pace.Signal();
        _pace.Dispose();
        After(5000);
        _pace.Signal();
        Assert.Equal(4, _sent.Count);
    }
}

using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Closing waits for the interface to save what it still holds back: the first close is cancelled and asks
/// ("flush"), the window closes on the answer ("profile.flushed") or after 1.5 s, and never waits twice.</summary>
public sealed class CloseFlushTests
{
    [Fact]
    public async Task FirstCloseAsksAndTheAnswerLetsTheWindowClose()
    {
        var flush = new CloseFlush();
        Assert.True(flush.Begin(canAsk: true, out var wait));
        Assert.NotNull(wait);
        // Closing again while waiting (a second tap, the tray) is cancelled too, without asking twice.
        Assert.True(flush.Begin(canAsk: true, out var again));
        Assert.Null(again);
        flush.Answered();
        await wait!.WaitAsync(TimeSpan.FromSeconds(1));
        Assert.False(flush.Begin(canAsk: true, out _));
    }

    [Fact]
    public async Task WithoutAnAnswerTheWindowClosesAfterTheLimit()
    {
        var flush = new CloseFlush();
        var started = DateTime.UtcNow;
        Assert.True(flush.Begin(canAsk: true, out var wait));
        await wait!.WaitAsync(TimeSpan.FromSeconds(5));
        var waited = DateTime.UtcNow - started;
        Assert.InRange(waited, CloseFlush.Wait - TimeSpan.FromMilliseconds(100), CloseFlush.Wait + TimeSpan.FromSeconds(2));
        Assert.False(flush.Begin(canAsk: true, out _));
    }

    [Fact]
    public void WithoutAnInterfaceTheWindowClosesAtOnce()
    {
        var flush = new CloseFlush();
        Assert.False(flush.Begin(canAsk: false, out var wait));
        Assert.Null(wait);
        // An answer that comes without a request changes nothing.
        flush.Answered();
        Assert.True(flush.Begin(canAsk: true, out _));
    }

    [Fact]
    public void TheHostAsksBeforeClosingAndHandlesTheAnswer()
    {
        // MainWindow wiring: OnClosing uses CloseFlush and sends "flush"; "profile.flushed" is a command; Windows ending
        // the session asks the interface to save early (there is no time to wait after WM_ENDSESSION).
        var source = Repository.ReadMainWindow();
        Assert.Contains("protected override void OnClosing(", source);
        Assert.Contains("_closeFlush.Begin(", source);
        Assert.Contains("Emit(\"flush\", null);", source);
        Assert.Contains("{ \"profile.flushed\", _ => Flushed() },", source);
        // (The run marker goes first, see ReportContextTests.The_session_end_clears_the_marker_before_anything_slow.)
        Assert.Contains("if (message == QueryEndSession) { RunMarker.SessionEnding(); handled = true; Dispatcher.BeginInvoke(() => Emit(\"flush\", null));", source);
    }
}

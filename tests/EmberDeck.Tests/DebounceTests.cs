using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>One call per burst of changes, none lost, never later than the limit – also when the timer's callback waits for
/// a thread while the next change arrives (a busy PC). Without real time: the test decides when a callback runs.</summary>
public sealed class DebounceTests
{
    private static readonly TimeSpan Quiet = TimeSpan.FromMilliseconds(100), Longest = TimeSpan.FromMilliseconds(500);
    private static TimeSpan Ms(int ms) => TimeSpan.FromMilliseconds(ms);

    private readonly HeldTime _time = new();
    private readonly List<int> _calls = [];
    private Debounce Make(Action? during = null) => new(Quiet, Longest, () => { _calls.Add((int)_time.Passed.TotalMilliseconds); during?.Invoke(); }, _time);

    [Fact]
    public void ABurstIsOneCallOnceItIsQuiet()
    {
        using var debounce = Make();
        debounce.Poke(); _time.Pass(Ms(60));
        debounce.Poke(); _time.Pass(Ms(60));
        debounce.Poke(); _time.Pass(Ms(5000));
        Assert.Equal([220], _calls);
        debounce.Poke(); _time.Pass(Ms(5000));     // the next burst is a call of its own
        Assert.Equal([220, 5220], _calls);
    }

    [Fact]
    public void SteadyChangesAreCalledAtTheLimit()
    {
        using var debounce = Make();
        for (var i = 0; i < 20; i++) { debounce.Poke(); _time.Pass(Ms(50)); }
        // From 0 on: due at 500. The change at 500 begins the next burst: due at 1000, its last change is at 950.
        Assert.Equal([500, 1000], _calls);
        _time.Pass(Ms(5000));
        Assert.Equal([500, 1000], _calls);
    }

    [Fact]
    public void AChangeAtTheLimitWhileTheCallbackWaitsIsNotASecondCall()
    {
        using var debounce = Make();
        for (var i = 0; i < 10; i++) { debounce.Poke(); _time.Advance(Ms(50)); }
        Assert.NotEqual(0, _time.Waiting);         // the limit is reached, the callback waits for a thread
        debounce.Poke();                           // a change belongs to the burst nobody has called yet
        _time.Pass(Ms(5000));
        Assert.Equal([500], _calls);
    }

    [Fact]
    public void AChangeAfterTheQuietTimeWhileTheCallbackWaitsIsNotASecondCall()
    {
        using var debounce = Make();
        debounce.Poke();
        _time.Advance(Quiet);
        Assert.Equal(1, _time.Waiting);
        debounce.Poke();                           // not quiet after all: one call when it is
        _time.Pass(Ms(5000));
        Assert.Equal([200], _calls);
    }

    [Fact]
    public void ATimerThatFiresEarlyLosesNothing()
    {
        using var debounce = Make();
        _time.FireEarly(Ms(15));
        debounce.Poke();                           // the timer comes at 85; the call waits for the rest
        _time.Pass(Ms(5000));
        Assert.Equal([100], _calls);
    }

    [Fact]
    public void WhatWasClearedIsNotCalled()
    {
        using var debounce = Make();
        debounce.Poke(); _time.Pass(Ms(50));
        debounce.Clear(); _time.Pass(Ms(5000));
        Assert.Empty(_calls);
        debounce.Poke(); _time.Pass(Ms(5000));     // the next change counts as ever
        Assert.Equal([5150], _calls);
    }

    [Fact]
    public void AChangeDuringACallBringsAnotherOne()
    {
        Debounce? debounce = null;
        var more = true;
        debounce = Make(() => { if (more) { more = false; debounce!.Poke(); } });
        using var _ = debounce;
        debounce.Poke();
        _time.Pass(Ms(5000));
        Assert.Equal([100, 200], _calls);
    }

    [Theory]
    [InlineData(-3600)]
    [InlineData(3600)]
    public void AJumpOfTheClockNeitherDelaysNorSplitsTheCall(int seconds)
    {
        using var debounce = Make();
        debounce.Poke(); _time.Pass(Ms(50));
        _time.SetClock(_time.GetUtcNow().AddSeconds(seconds));
        for (var i = 0; i < 9; i++) { debounce.Poke(); _time.Pass(Ms(50)); }
        _time.Pass(Ms(5000));
        Assert.Equal([500], _calls);
    }

    [Fact]
    public void AfterDisposeAWaitingCallbackCallsNothing()
    {
        var debounce = Make();
        debounce.Poke();
        _time.Advance(Quiet);
        debounce.Dispose();
        debounce.Poke();
        _time.Pass(Ms(5000));
        Assert.Empty(_calls);
    }

    [Fact]
    public void AFailedCallDoesNotEndTheNextOnes()
    {
        var fail = true;
        using var debounce = Make(() => { if (fail) throw new InvalidOperationException("test"); });
        debounce.Poke(); _time.Pass(Ms(1000));
        fail = false;
        debounce.Poke(); _time.Pass(Ms(1000));
        Assert.Equal([100, 1100], _calls);
    }

    [Fact]
    public async Task ItRunsOnThePcsOwnTimers()
    {
        var called = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        using var debounce = new Debounce(Ms(20), Ms(100), () => called.TrySetResult());
        debounce.Poke();
        await called.Task.WaitAsync(TimeSpan.FromSeconds(60)); // only ends a test that hangs; no time is judged
    }
}
namespace EmberDeck.Services.Capture;

/// <summary>Everything that decides whether the last seconds are kept, read at one moment.</summary>
/// <param name="Crashed">EmberDeck went down while clips were starting.</param>
/// <param name="Seconds">The longest clip anything can ask for (<see cref="CaptureNeeds.Seconds"/>); 0: nothing needs clips.</param>
/// <param name="Locked">Locked, another user, asleep, or Windows does not say.</param>
/// <param name="MonitorId">The screen for clips (<see cref="CaptureScreens.ForClips"/>); null: missing.</param>
/// <param name="Quality">After the memory limit (<see cref="CaptureSizes.Used"/>).</param>
internal sealed record ReplayWish(CaptureMode Mode, bool Crashed, CaptureAbility Clips, int Seconds, bool Locked, bool GameRunning, bool OnBattery, bool ScreensOn,
    string? MonitorId, CaptureQuality Quality, bool Sound, bool Microphone);

/// <summary>What the engine has to do now.</summary>
internal enum ReplayOrder
{
    Keep,
    /// <summary>Stop and throw the seconds away.</summary>
    Drop,
    /// <summary>Start with <see cref="ReplayStep.Plan"/>. Whatever is still there is dropped first: old and new seconds are never mixed.</summary>
    Start,
    /// <summary>Stop recording, keep the seconds.</summary>
    Freeze,
    /// <summary>Go on, but keep only the seconds of <see cref="ReplayStep.Plan"/>.</summary>
    Trim,
}

/// <param name="Plan">For Start and Trim.</param>
/// <param name="Run">Counts the starts. News of the engine are handed back with the number of their start.</param>
/// <param name="Due">When to ask again although nothing has changed; null: no need.</param>
internal sealed record ReplayStep(ReplayOrder Order, ReplayState State, ReplayReason? Reason = null, ReplayPlan? Plan = null, int Run = 0, TimeSpan? Due = null);

/// <summary>When the last seconds are recorded, held and thrown away: one table, the first row that fits wins. No Windows, no
/// clock and no thread of its own: whoever uses it asks <see cref="Next"/> after every change and every piece of news, carries
/// out the order, and asks again when it is <see cref="ReplayStep.Due"/>. An order is given once. Times are from a clock that
/// never jumps, not the time of day: setting the clock back must not keep seconds alive. Not safe for several threads.</summary>
internal sealed class ReplayMachine
{
    /// <summary>How long the end of a game can still be saved.</summary>
    public static readonly TimeSpan Hold = TimeSpan.FromSeconds(60);
    private static readonly TimeSpan[] Waits = [.. new[] { 1, 3, 10, 30, 60 }.Select(s => TimeSpan.FromSeconds(s))];
    private static readonly TimeSpan BudgetWindow = TimeSpan.FromMinutes(10);

    /// <summary>What the engine has after the last order.</summary>
    private enum Has { Nothing, Starting, Running, Frozen }
    private Has _has;
    private ReplayPlan? _plan;
    private int _run;
    private TimeSpan _frozenAt;
    /// <summary>The engine said that its screen is gone; Windows' list of screens may say so later or never.</summary>
    private bool _gone;
    private TimeSpan _goneAt;
    private bool _noPicture;

    /// <summary>Set after a failure: the reason, and when the next try is due (null: only by a tap).</summary>
    private (ReplayReason Reason, TimeSpan? Again)? _failed;
    private int _failures;
    private TimeSpan _failedAt;
    private RestartBudget _budget = NewBudget();
    private static RestartBudget NewBudget() => new(Waits.Length, BudgetWindow);

    public ReplayStep Next(ReplayWish wish, TimeSpan now)
    {
        // 1: off, crashed, nothing needs clips, not possible here. Switching it off and on is another try.
        if (wish.Mode == CaptureMode.Off || wish.Crashed || wish.Seconds <= 0 || wish.Clips is not (CaptureAbility.Ok or CaptureAbility.Unchecked))
        {
            Forgive();
            return Drop(ReplayState.Off, wish.Crashed ? ReplayReason.Crashed : null);
        }
        // 2: locked, another user, asleep: gone at once, without the 60 seconds.
        if (wish.Locked) return Drop(ReplayState.Paused, ReplayReason.Locked);

        // The engine's own "the screen is gone" ends when Windows' list has said the same, when another screen is wanted, or
        // after the held seconds are over: then it only seemed gone.
        if (_gone && (wish.MonitorId == null || wish.MonitorId != _plan?.MonitorId || now - _goneAt >= Hold)) _gone = false;

        // 3 and 4: nothing to record right now. What is there can be saved for another 60 seconds.
        (ReplayState State, ReplayReason? Reason)? pause =
            wish is { Mode: CaptureMode.Games, GameRunning: false } ? (ReplayState.Waiting, null)
            : wish.OnBattery ? (ReplayState.Paused, ReplayReason.Battery)
            : !wish.ScreensOn ? (ReplayState.Paused, ReplayReason.ScreensOff)
            : wish.MonitorId == null || _gone ? (ReplayState.Paused, ReplayReason.NoScreen) : null;
        if (pause is { } why)
        {
            var order = ReplayOrder.Keep;
            if (_has == Has.Running) { _has = Has.Frozen; _frozenAt = now; order = ReplayOrder.Freeze; }
            if (_has == Has.Frozen && now - _frozenAt < Hold) return new(order, ReplayState.Held, why.Reason, null, _run, _frozenAt + Hold);
            var paused = Drop(why.State, why.Reason);
            return _gone ? paused with { Due = _goneAt + Hold } : paused;
        }

        // 5: something else is wanted than what runs, or than what has failed. That starts at once and waits for no try of the old
        // plan, but it is one more try and not five: a change can come by itself, for example when a driver that resets takes the
        // screen away and gives it back, and then it would never end.
        var plan = new ReplayPlan(wish.MonitorId!, wish.Seconds, wish.Quality, wish.Sound, wish.Microphone);
        var other = _plan == null || _plan with { Seconds = plan.Seconds } != plan || plan.Seconds > _plan.Seconds;

        // 7: the engine has failed.
        if (_failed is { } failed && !other)
        {
            if (failed.Again is not { } again) return Drop(ReplayState.Failed, failed.Reason);
            if (now < again) return Drop(ReplayState.Failed, failed.Reason) with { Due = again };
        }

        // 5 and 8: start, also when only held seconds are there.
        if (other || _has is Has.Nothing or Has.Frozen)
        {
            _has = Has.Starting; _plan = plan; _run++;
            _failed = null; _noPicture = false;
            return new(ReplayOrder.Start, ReplayState.Starting, null, plan, _run);
        }
        // 6: fewer seconds are enough.
        var trim = plan.Seconds < _plan!.Seconds;
        _plan = plan;
        var (state, reason) = _noPicture ? (ReplayState.Failed, ReplayReason.NoPicture) : (_has == Has.Running ? ReplayState.Running : ReplayState.Starting, (ReplayReason?)null);
        return new(trim ? ReplayOrder.Trim : ReplayOrder.Keep, state, reason, trim ? plan : null, _run);
    }

    /// <summary>Something the engine said. Ask <see cref="Next"/> afterwards. News of an earlier start count no more, and held
    /// seconds need no engine.</summary>
    public void News(int run, ReplayNews news, TimeSpan now)
    {
        if (run != _run || _has is Has.Nothing or Has.Frozen || _failed != null) return;
        switch (news)
        {
            case ReplayNews.FirstPicture: _has = Has.Running; _noPicture = false; break;
            case ReplayNews.PictureBack: _noPicture = false; break;
            case ReplayNews.NoPicture: _noPicture = true; break;
            case ReplayNews.ScreenGone: _gone = true; _goneAt = now; break;
            case ReplayNews.Busy or ReplayNews.DriverReset or ReplayNews.Failed: Fail(news == ReplayNews.Busy, now); break;
            case ReplayNews.SoundLost: break; // the clip works without; only the log says it
        }
    }

    /// <summary>The person has tapped: another try now, with all five behind it.</summary>
    public void Retry(TimeSpan now)
    {
        if (_failed != null) { Forgive(); _failed = (ReplayReason.Driver, now); }
    }

    private void Fail(bool busy, TimeSpan now)
    {
        if (now - _failedAt >= BudgetWindow) _failures = 0;
        _failedAt = now;
        var wait = Waits[Math.Min(_failures++, Waits.Length - 1)];
        // Another program uses the video chip: that is no fault, so it is tried for as long as it takes.
        var more = busy || _budget.TryUse(new DateTime(now.Ticks, DateTimeKind.Utc));
        _failed = (busy ? ReplayReason.Busy : more ? ReplayReason.Driver : ReplayReason.Failed, more ? now + wait : null);
    }
    private void Forgive() { _failed = null; _failures = 0; _budget = NewBudget(); }

    private ReplayStep Drop(ReplayState state, ReplayReason? reason)
    {
        var order = _has == Has.Nothing ? ReplayOrder.Keep : ReplayOrder.Drop;
        _has = Has.Nothing;
        return new(order, state, reason, null, _run);
    }
}

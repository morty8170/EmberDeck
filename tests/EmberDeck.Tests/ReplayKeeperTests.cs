using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>When the last seconds are really recorded, kept and thrown away (capture-design 11.4), with an engine that captures nothing.
/// The table itself is tested in ReplayMachineTests; here what happens around it: late news, slow starts, two things at once.</summary>
public sealed class ReplayKeeperTests : IAsyncLifetime
{
    private static readonly MonitorInfo Left = new(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440), Right = new(@"\\?\DISPLAY#BBB2222#2#{x}", @"\\.\DISPLAY2", false, 2560, 0, 1920, 1080);
    private readonly CaptureFolders _folders = new();
    private readonly FakeClock _clock = new();
    private readonly FakeEngine _engine = new();
    private readonly CaptureConfig _config;
    private readonly CaptureWorld _world;
    private readonly ReplayKeeper _keeper;
    private SessionPresence _presence = SessionPresence.Unlocked;
    private int _leases;

    private sealed class Lease(Action ended) : IDisposable { public void Dispose() => ended(); }

    public ReplayKeeperTests()
    {
        _config = new CaptureConfig(Path.Combine(_folders.Data, "capture.json"));
        _config.Update(c => c.With(CaptureMode.Always));
        _world = new CaptureWorld(() => _presence, false, () => null, () => false, 32L << 30, () => { _leases++; return new Lease(() => _leases--); });
        _world.Screens([Left, Right]);
        _keeper = new ReplayKeeper(_engine, _config, _world, _clock);
        _world.Changed += _keeper.Look;
    }
    public Task InitializeAsync() => Task.CompletedTask;
    public async Task DisposeAsync() { await _keeper.DisposeAsync(); _folders.Dispose(); }

    private static async Task Until(Func<bool> done, string what = "")
    {
        for (var i = 0; i < 6000 && !done(); i++) await Task.Delay(10); // up to a minute on a busy PC
        Assert.True(done(), what);
    }
    /// <summary>The clock goes on step by step until it has happened: a pause may begin a moment later than the test thinks.</summary>
    private Task Later(Func<bool> done, int seconds, string what = "") => Until(() => { if (done()) return true; _clock.Forward(TimeSpan.FromSeconds(seconds)); return false; }, what);
    private Task Until(ReplayState state) => Until(() => _keeper.Status.State == state, $"{state}, but it is {_keeper.Status}");
    private async Task Running(int seconds = 30) { _keeper.Needs(seconds); await Until(ReplayState.Running); }

    [Fact]
    public async Task Nothing_runs_before_the_person_has_said_yes_and_something_needs_it()
    {
        Assert.Equal((ReplayState.Off, 0), (_keeper.Status.State, _engine.Replays.Count));
        _keeper.Needs(0);
        Assert.Equal(ReplayState.Off, _keeper.Status.State);
        _config.Update(c => c with { Mode = CaptureMode.Off });
        _keeper.Needs(60);
        Assert.Equal((ReplayState.Off, 0), (_keeper.Status.State, _engine.Replays.Count));
        _config.Update(c => c.With(CaptureMode.Always));
        _keeper.Look();
        await Until(ReplayState.Running);
        Assert.Equal((Left.Id, 60, CaptureQuality.Normal, true), (_engine.Last.Plan.MonitorId, _engine.Last.Plan.Seconds, _engine.Last.Plan.Quality, _engine.Last.Plan.Sound));
        Assert.Equal((_clock.GetUtcNow().ToUnixTimeMilliseconds(), CaptureAbility.Ok, Left.Id), (_keeper.Status.Since, _keeper.Status.Clips, _keeper.Status.MonitorId));
    }

    [Fact]
    public async Task Locking_drops_the_seconds_at_once_even_when_the_news_of_it_comes_late()
    {
        await Running();
        var before = _engine.Last;
        // Locked and back again before anybody heard of it: one event for both.
        _world.Session();
        await Until(() => before.Dropped);
        await Until(() => _engine.Replays.Count == 2 && _keeper.Status.State == ReplayState.Running);
        // Locked for real.
        var second = _engine.Last;
        _presence = SessionPresence.LockedHere;
        _world.Session();
        await Until(() => second.Dropped);
        Assert.Equal((ReplayState.Paused, (ReplayReason?)ReplayReason.Locked, (long?)null), (_keeper.Status.State, _keeper.Status.Reason, _keeper.Status.Since));
        await Assert.ThrowsAsync<CaptureException>(() => _keeper.CutAsync(0, 30, default));
        _presence = SessionPresence.Unlocked;
        _world.Session();
        await Until(ReplayState.Running);
        Assert.Equal(3, _engine.Replays.Count);
        _world.Sleep();
        await Until(() => _engine.Last.Dropped);
    }

    /// <summary>Windows' news of a lock never arrives: a second later the seconds are gone all the same, also those a game has left.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_lock_nobody_told_of_ends_it_within_a_second(bool held)
    {
        if (held)
        {
            _config.Update(c => c.With(CaptureMode.Games));
            _world.Playing(("Skyline Drift", Left.Id, true));
        }
        await Running();
        var replay = _engine.Last;
        if (held) { _world.Playing(null); await Until(() => replay.Frozen && _keeper.Status.State == ReplayState.Held); }
        for (var i = 0; i < 3; i++) _clock.Forward(TimeSpan.FromSeconds(1));
        Assert.False(replay.Dropped); // while nothing happens it only looks
        Assert.Single(_engine.Replays);
        _presence = SessionPresence.LockedHere;
        _clock.Forward(TimeSpan.FromSeconds(1));
        await Until(() => replay.Dropped);
        Assert.Equal((ReplayState.Paused, (ReplayReason?)ReplayReason.Locked), (_keeper.Status.State, _keeper.Status.Reason));
    }

    [Fact]
    public async Task A_tap_before_the_news_of_a_lock_gets_nothing_from_before_it()
    {
        await Running();
        var replay = _engine.Last;
        _world.Changed -= _keeper.Look;
        _world.Session(); // nobody has told the keeper yet
        Assert.Equal(CaptureError.NotReady, (await Assert.ThrowsAsync<CaptureException>(() => _keeper.CutAsync(0, 30, default))).Error);
        _keeper.Look();
        await Until(() => _engine.Replays.Count == 2 && _keeper.Status.State == ReplayState.Running);
        // Locked while the seconds were being cut out.
        _engine.Last.BeforeCut = () => { _world.Session(); return Task.CompletedTask; };
        Assert.Equal(CaptureError.Locked, (await Assert.ThrowsAsync<CaptureException>(() => _keeper.CutAsync(0, 30, default))).Error);
        Assert.True(Assert.Single(_engine.Last.Cuts).Gone);
        Assert.True(replay.Dropped);
    }

    [Fact]
    public async Task The_end_of_a_game_can_be_saved_for_a_minute()
    {
        _config.Update(c => c.With(CaptureMode.Games));
        _keeper.Needs(30);
        Assert.Equal((ReplayState.Waiting, 1), (_keeper.Status.State, _leases));
        _world.Playing(("Skyline Drift", Right.Id, true));
        await Until(ReplayState.Running);
        Assert.Equal((Right.Id, true), (_engine.Last.Plan.MonitorId, _engine.Last.Game));
        _clock.Forward(TimeSpan.FromSeconds(12));
        _world.Playing(null);
        await Until(() => _engine.Last.Frozen);
        Assert.Equal((ReplayState.Held, 12d), (_keeper.Status.State, _keeper.Status.Held));
        var (cut, game) = await _keeper.CutAsync(0, 30, default);
        Assert.Equal("Skyline Drift", game); // the end of it still carries its name
        cut.Dispose();
        Assert.False(_engine.Last.Dropped);
        _clock.Forward(TimeSpan.FromSeconds(61));
        await Until(() => _engine.Last.Dropped);
        Assert.Equal((ReplayState.Waiting, (double?)null), (_keeper.Status.State, _keeper.Status.Held));
        // "Always" needs no search for games, also when nothing else changes by it.
        _world.Playing(("Skyline Drift", Right.Id, true));
        await Until(ReplayState.Running);
        _config.Update(c => c.With(CaptureMode.Always));
        _keeper.Look();
        Assert.Equal((ReplayState.Running, 0), (_keeper.Status.State, _leases));
        _config.Update(c => c.With(CaptureMode.Games));
        _keeper.Look();
        Assert.Equal(1, _leases);
        // Off gives the search for games back.
        _config.Update(c => c with { Mode = CaptureMode.Off });
        _keeper.Look();
        Assert.Equal(0, _leases);
    }

    [Fact]
    public async Task Clips_follow_the_game_to_its_screen_and_never_mix_two()
    {
        await Running();
        var first = _engine.Last;
        _world.Playing(("Skyline Drift", Right.Id, true));
        await Until(() => first.Dropped && _engine.Replays.Count == 2 && _keeper.Status.State == ReplayState.Running);
        Assert.Equal(Right.Id, _engine.Last.Plan.MonitorId);
        // The other choices that make other seconds.
        _config.Update(c => c with { Sound = false });
        _keeper.Look();
        await Until(() => _engine.Replays.Count == 3 && !_engine.Last.Plan.Sound);
        // Fewer seconds need no new start, more do.
        await Until(ReplayState.Running);
        _keeper.Needs(15);
        Assert.Equal((3, 15), (_engine.Replays.Count, _engine.Last.Seconds));
        _keeper.Needs(300);
        await Until(() => _engine.Replays.Count == 4 && _engine.Last.Plan.Seconds == 300);
    }

    /// <summary>Hiding the deck, showing it or moving it to another screen is no reason to lose the seconds or to look somewhere else.</summary>
    [Fact]
    public async Task While_seconds_are_kept_the_screen_stays_the_same_whatever_the_deck_does()
    {
        _world.Deck(Left.Id); // the deck in full screen on the main one: clips come from the other
        await Running();
        var first = _engine.Last;
        Assert.Equal(Right.Id, first.Plan.MonitorId);
        _clock.Forward(TimeSpan.FromSeconds(20));
        foreach (var deck in new[] { null, Right.Id, null, Left.Id, null })
        {
            _world.Deck(deck);
            Assert.Equal((ReplayState.Running, Right.Id, 1, false), (_keeper.Status.State, _keeper.Status.MonitorId, _engine.Replays.Count, first.Dropped));
        }
        // Also while the end of something is held, and a tap still gets it.
        _world.Battery(true);
        await Until(() => first.Frozen);
        _world.Deck(Left.Id); _world.Deck(null);
        Assert.Equal((ReplayState.Held, Right.Id), (_keeper.Status.State, _keeper.Status.MonitorId));
        // What begins anew takes what is true then.
        _world.Battery(false);
        await Until(() => _engine.Replays.Count == 2 && _keeper.Status.State == ReplayState.Running);
        Assert.Equal(Left.Id, _engine.Last.Plan.MonitorId);
        // A game still takes them along to its screen.
        _world.Playing(("Skyline Drift", Right.Id, true));
        await Until(() => _engine.Replays.Count == 3 && _engine.Last.Plan.MonitorId == Right.Id);
    }

    [Fact]
    public async Task Fewer_seconds_chosen_during_a_start_count_from_its_first_moment()
    {
        var slow = new TaskCompletionSource();
        _engine.Starting = _ => slow.Task;
        _keeper.Needs(300);
        await Until(ReplayState.Starting);
        _keeper.Needs(15);
        slow.SetResult();
        await Until(ReplayState.Running);
        Assert.Equal((1, 300, 15), (_engine.Replays.Count, _engine.Last.Plan.Seconds, _engine.Last.Seconds));
    }

    [Fact]
    public async Task A_screen_that_is_unplugged_holds_and_its_return_starts_anew()
    {
        await Running();
        var first = _engine.Last;
        // The engine notices it before Windows' list does.
        first.Say(ReplayNews.ScreenGone);
        await Until(() => first.Frozen);
        Assert.Equal((ReplayState.Held, (ReplayReason?)ReplayReason.NoScreen), (_keeper.Status.State, _keeper.Status.Reason));
        _world.Screens([Right]);
        await Until(() => first.Dropped && _engine.Replays.Count == 2);
        Assert.Equal(Right.Id, _engine.Last.Plan.MonitorId);
    }

    [Fact]
    public async Task A_slow_start_is_given_up_when_nobody_wants_it_any_more()
    {
        var slow = new TaskCompletionSource();
        _engine.Starting = _ => slow.Task;
        _keeper.Needs(30);
        await Until(ReplayState.Starting);
        _config.Update(c => c with { Mode = CaptureMode.Off });
        _keeper.Look();
        Assert.Equal(ReplayState.Off, _keeper.Status.State);
        slow.SetResult();
        await Task.Delay(50);
        Assert.DoesNotContain(_engine.Replays, r => !r.Dropped);
        // And the next one waits for nothing.
        _engine.Starting = null;
        _config.Update(c => c.With(CaptureMode.Always));
        _keeper.Look();
        await Until(ReplayState.Running);
    }

    [Fact]
    public async Task A_recorder_that_comes_too_late_is_thrown_away()
    {
        // The engine does not look at the cancellation: a driver that hangs for a while.
        var held = new TaskCompletionSource();
        _engine.Probe = async _ => { await held.Task; return CaptureAbility.Ok; };
        _keeper.Needs(30);
        await Until(ReplayState.Starting);
        _presence = SessionPresence.LockedHere;
        _world.Session();
        Assert.Equal(ReplayState.Paused, _keeper.Status.State);
        held.SetResult();
        await Task.Delay(100);
        Assert.All(_engine.Replays, replay => Assert.True(replay.Dropped));
        Assert.Equal(ReplayState.Paused, _keeper.Status.State);
    }

    [Theory]
    [InlineData(CaptureAbility.NoEncoder)] [InlineData(CaptureAbility.MediaPack)]
    internal async Task What_this_pc_cannot_do_is_said_and_tried_again_only_for_something_else(CaptureAbility never)
    {
        var tries = 0;
        _engine.Probe = _ => { tries++; return Task.FromResult(never); };
        _keeper.Needs(30);
        await Until(() => _keeper.Status.Clips == never);
        Assert.Equal((ReplayState.Off, 1), (_keeper.Status.State, tries));
        _keeper.Look();
        _world.Battery(true); _world.Battery(false);
        await Task.Delay(50);
        Assert.Equal(1, tries);
        // Another quality is another question, and so is a tap.
        _config.Update(c => c with { Quality = CaptureQuality.Small });
        _keeper.Look();
        await Until(() => tries == 2);
        await Until(() => _keeper.Status.Clips == never);
        _engine.Probe = _ => Task.FromResult(CaptureAbility.Ok);
        _keeper.Retry();
        await Until(ReplayState.Running);
    }

    [Fact]
    public async Task Windows_10_is_known_without_a_try()
    {
        _engine.Clips = CaptureAbility.Windows11;
        _keeper.Needs(30);
        await Task.Delay(30);
        Assert.Equal((ReplayState.Off, CaptureAbility.Windows11, 0), (_keeper.Status.State, _keeper.Status.Clips, _engine.Replays.Count));
    }

    [Fact]
    public async Task A_busy_video_chip_is_tried_for_as_long_as_it_takes_and_a_broken_one_five_times()
    {
        _engine.Probe = _ => Task.FromResult(CaptureAbility.Unchecked);
        _keeper.Needs(30);
        await Until(() => _keeper.Status.Reason == ReplayReason.Busy);
        var tries = 0;
        _engine.Probe = _ => { tries++; return Task.FromResult(CaptureAbility.Unchecked); };
        await Later(() => tries >= 12, 61);
        await Until(() => _keeper.Status.Reason == ReplayReason.Busy);
        _engine.Probe = _ => Task.FromResult(CaptureAbility.Ok);
        await Later(() => _keeper.Status.State == ReplayState.Running, 61);

        var starts = 0;
        _engine.Starting = _ => { starts++; throw new ReplayStartException(ReplayNews.Failed); };
        _engine.Last.Say(ReplayNews.DriverReset);
        await Until(() => _keeper.Status is { State: ReplayState.Failed, Reason: ReplayReason.Driver });
        while (_keeper.Status.Reason != ReplayReason.Failed)
        {
            // One pause after the other: the next one begins when this start has failed as well.
            var before = starts;
            await Later(() => starts > before || _keeper.Status.Reason == ReplayReason.Failed, 20);
            await Until(() => _keeper.Status.State == ReplayState.Failed);
        }
        Assert.InRange(starts, 4, 6);
        _clock.Forward(TimeSpan.FromMinutes(5));
        await Task.Delay(30);
        Assert.Equal(ReplayState.Failed, _keeper.Status.State);
        // A tap tries again.
        _engine.Starting = null;
        _keeper.Retry();
        await Until(ReplayState.Running);
    }

    [Fact]
    public async Task A_game_that_draws_but_shares_no_picture_is_named()
    {
        await Running();
        _world.Playing(("Skyline Drift", Left.Id, true));
        var replay = _engine.Last;
        // A still desktop sends none either: that is no fault.
        replay.Still = TimeSpan.FromSeconds(30);
        _clock.Forward(TimeSpan.FromSeconds(1));
        Assert.Equal(ReplayState.Running, _keeper.Status.State);
        _world.Frames(90);
        Tick();
        Assert.Equal((ReplayState.Failed, (ReplayReason?)ReplayReason.NoPicture), (_keeper.Status.State, _keeper.Status.Reason));
        Assert.False(replay.Dropped);
        replay.Still = TimeSpan.Zero;
        Tick();
        Assert.Equal(ReplayState.Running, _keeper.Status.State);
    }
    /// <summary>The look once a second.</summary>
    private void Tick() => _clock.Forward(TimeSpan.FromSeconds(1));

    [Fact]
    public async Task News_of_an_earlier_start_change_nothing_and_the_output_is_told_on()
    {
        await Running();
        var first = _engine.Last;
        _config.Update(c => c with { Quality = CaptureQuality.Small });
        _keeper.Look();
        await Until(() => _engine.Replays.Count == 2 && _keeper.Status.State == ReplayState.Running);
        first.Say(ReplayNews.Failed);
        Assert.Equal(ReplayState.Running, _keeper.Status.State);
        _keeper.OutputChanged();
        Assert.Equal((0, 1), (first.Outputs, _engine.Last.Outputs));
    }

    [Fact]
    public async Task Closing_drops_everything_and_nothing_begins_afterwards()
    {
        await Running();
        await _keeper.DisposeAsync();
        Assert.True(_engine.Last.Dropped);
        _keeper.Needs(60);
        await Task.Delay(30);
        Assert.Single(_engine.Replays);
    }

    /// <summary>EmberDeck is closed in the middle of a start: it waits until the driver is through with it.</summary>
    [Fact]
    public async Task Closing_waits_for_a_start_that_is_on_its_way()
    {
        var (asked, held) = (new TaskCompletionSource(), new TaskCompletionSource());
        _engine.Probe = async _ => { asked.SetResult(); await held.Task; return CaptureAbility.Ok; };
        _keeper.Needs(30);
        await asked.Task.WaitAsync(Hang.Limit); // really in the driver, not only on its way there
        var closing = _keeper.DisposeAsync().AsTask();
        await Task.Delay(50);
        var again = _keeper.DisposeAsync().AsTask();
        await Task.Delay(20);
        Assert.Equal((false, false), (closing.IsCompleted, again.IsCompleted));
        held.SetResult();
        await again.WaitAsync(Hang.Limit);
        await closing.WaitAsync(Hang.Limit);
        Assert.All(_engine.Replays, replay => Assert.True(replay.Dropped));
    }

    [Fact]
    public async Task The_status_is_told_only_when_it_is_another_one()
    {
        var told = 0;
        _keeper.Changed += () => Interlocked.Increment(ref told);
        await Running();
        await Task.Delay(50);
        var before = told;
        for (var i = 0; i < 5; i++) _keeper.Look();
        _world.Playing(("Skyline Drift", Left.Id, true)); // the same screen
        Assert.Equal(before, told);
    }
}

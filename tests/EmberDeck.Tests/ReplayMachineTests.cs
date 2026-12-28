using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>When the last seconds are recorded, kept and thrown away: every row of the table and the changes between them.</summary>
public sealed class ReplayMachineTests
{
    private static readonly ReplayWish Always = new(CaptureMode.Always, false, CaptureAbility.Ok, 30, false, false, false, true, "one", CaptureQuality.Normal, true, false);
    private static readonly ReplayWish Game = Always with { Mode = CaptureMode.Games, GameRunning = true };
    private static readonly ReplayPlan Plan = new("one", 30, CaptureQuality.Normal, true, false);

    private readonly ReplayMachine _machine = new();
    private TimeSpan _now = TimeSpan.FromHours(5);
    private ReplayStep _last = new(ReplayOrder.Keep, ReplayState.Off);

    private ReplayStep Next(ReplayWish wish, double after = 0)
    {
        _now += TimeSpan.FromSeconds(after);
        var step = _machine.Next(wish, _now);
        // Asking again changes nothing and gives no order twice.
        Assert.Equal(step with { Order = ReplayOrder.Keep, Plan = null }, _machine.Next(wish, _now) with { Plan = null });
        return _last = step;
    }
    private void News(ReplayNews news, int? run = null) => _machine.News(run ?? _last.Run, news, _now);
    private ReplayStep Run(ReplayWish wish) { Next(wish); News(ReplayNews.FirstPicture); return Next(wish); }
    private static (ReplayOrder, ReplayState, ReplayReason?) Of(ReplayStep s) => (s.Order, s.State, s.Reason);

    // ---- row 1: off, crashed, nothing needs clips, not possible here ----

    public static TheoryData<string> Row1 => ["off", "crashed", "nothing", "windows11", "noEncoder", "mediaPack", "remoteSession", "testCopy"];
    private static ReplayWish Never(string why) => why switch
    {
        "off" => Always with { Mode = CaptureMode.Off }, "crashed" => Always with { Crashed = true }, "nothing" => Always with { Seconds = 0 },
        _ => Always with { Clips = CaptureWords.Read<CaptureAbility>(why)!.Value },
    };

    [Theory, MemberData(nameof(Row1))]
    public void Row_1_never_starts(string why)
    {
        Assert.Equal((ReplayOrder.Keep, ReplayState.Off, why == "crashed" ? ReplayReason.Crashed : null), Of(Next(Never(why))));
        Assert.Null(_last.Due);
    }

    [Theory, MemberData(nameof(Row1))]
    public void Row_1_drops_at_once(string why)
    {
        Run(Always);
        Assert.Equal((ReplayOrder.Drop, ReplayState.Off), (Next(Never(why)).Order, _last.State));
    }

    [Fact]
    public void Row_1_wins_over_a_lock() => Assert.Equal(ReplayState.Off, Next(Never("off") with { Locked = true }).State);

    [Fact]
    public void An_unchecked_encoder_is_tried() => Assert.Equal(ReplayOrder.Start, Next(Always with { Clips = CaptureAbility.Unchecked }).Order);

    // ---- row 2: locked, other user, sleep ----

    [Fact]
    public void Row_2_a_lock_drops_at_once_from_every_state()
    {
        Assert.Equal((ReplayOrder.Keep, ReplayState.Paused, ReplayReason.Locked), Of(Next(Always with { Locked = true })));
        Run(Always);
        Assert.Equal((ReplayOrder.Drop, ReplayState.Paused, ReplayReason.Locked), Of(Next(Always with { Locked = true })));
        Assert.Equal(ReplayOrder.Start, Next(Always).Order); // starting
        Assert.Equal(ReplayOrder.Drop, Next(Always with { Locked = true }).Order);
        Run(Game); Next(Game with { GameRunning = false }); // held
        Assert.Equal((ReplayOrder.Drop, ReplayState.Paused, ReplayReason.Locked), Of(Next(Game with { GameRunning = false, Locked = true })));
        // Afterwards nothing is held any more.
        Assert.Equal((ReplayOrder.Keep, ReplayState.Waiting, null), Of(Next(Game with { GameRunning = false })));
    }

    // ---- row 3: only in games ----

    [Fact]
    public void Row_3_waits_for_a_game_and_starts_with_it()
    {
        Assert.Equal((ReplayOrder.Keep, ReplayState.Waiting, null), Of(Next(Game with { GameRunning = false })));
        var start = Next(Game, 100);
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(start));
        Assert.Equal(Plan, start.Plan);
    }

    [Fact]
    public void Row_3_the_end_of_a_game_can_be_saved_for_60_seconds()
    {
        Run(Game);
        var after = Game with { GameRunning = false };
        Assert.Equal((ReplayOrder.Freeze, ReplayState.Held), (Next(after).Order, _last.State));
        Assert.Equal(_now + TimeSpan.FromSeconds(60), _last.Due);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Held), (Next(after, 59.9).Order, _last.State));
        Assert.Equal((ReplayOrder.Drop, ReplayState.Waiting, null), Of(Next(after, 0.1)));
        Assert.Null(_last.Due);
    }

    [Fact]
    public void Row_3_old_and_new_seconds_are_never_mixed()
    {
        var before = Run(Game);
        Next(Game with { GameRunning = false });
        var again = Next(Game, 20);
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(again));
        Assert.NotEqual(before.Run, again.Run);
    }

    [Fact]
    public void A_game_that_ends_before_the_first_picture_leaves_nothing_to_hold()
    {
        Next(Game);
        Assert.Equal((ReplayOrder.Drop, ReplayState.Waiting, null), Of(Next(Game with { GameRunning = false })));
    }

    // ---- row 4: battery, screens off, screen missing ----

    public static TheoryData<string> Row4 => ["battery", "screensOff", "noScreen"];
    private static ReplayWish Paused(string why, ReplayWish? wish = null) => why switch
    {
        "battery" => (wish ?? Always) with { OnBattery = true }, "screensOff" => (wish ?? Always) with { ScreensOn = false }, _ => (wish ?? Always) with { MonitorId = null },
    };

    [Theory, MemberData(nameof(Row4))]
    public void Row_4_holds_for_60_seconds_then_pauses_with_the_reason(string why)
    {
        var reason = CaptureWords.Read<ReplayReason>(why);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Paused, reason), Of(Next(Paused(why))));
        Run(Always);
        Assert.Equal((ReplayOrder.Freeze, ReplayState.Held, reason), Of(Next(Paused(why))));
        Assert.Equal((ReplayOrder.Drop, ReplayState.Paused, reason), Of(Next(Paused(why), 60)));
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(Next(Always, 5)));
    }

    [Fact]
    public void The_60_seconds_count_from_the_first_reason_to_stop()
    {
        Run(Game);
        Next(Game with { GameRunning = false });
        Assert.Equal(ReplayState.Held, Next(Game with { GameRunning = false, OnBattery = true }, 40).State);
        Assert.Equal(ReplayOrder.Drop, Next(Game with { OnBattery = true }, 20).Order);
    }

    [Fact]
    public void Row_3_is_said_before_row_4() => Assert.Equal(ReplayState.Waiting, Next(Game with { GameRunning = false, OnBattery = true }).State);

    // ---- rows 5 and 6: something else is wanted ----

    public static TheoryData<string> Row5 => ["screen", "smaller", "larger", "sound", "microphone", "more"];
    private static ReplayWish Other(string what) => what switch
    {
        "screen" => Always with { MonitorId = "two" }, "smaller" => Always with { Quality = CaptureQuality.Small }, "larger" => Always with { Quality = CaptureQuality.Full },
        "sound" => Always with { Sound = false }, "microphone" => Always with { Microphone = true }, _ => Always with { Seconds = 60 },
    };
    private void StartsWith(ReplayWish wish, int before)
    {
        var step = Next(wish);
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(step));
        Assert.Equal(new ReplayPlan(wish.MonitorId!, wish.Seconds, wish.Quality, wish.Sound, wish.Microphone), step.Plan);
        Assert.NotEqual(before, step.Run);
    }

    [Theory, MemberData(nameof(Row5))]
    public void Row_5_starts_again_with_the_new_plan(string what) => StartsWith(Other(what), Run(Always).Run);

    [Theory, MemberData(nameof(Row5))]
    public void Row_5_wins_over_row_7_after_the_last_try(string what)
    {
        GiveUp();
        StartsWith(Other(what), _last.Run);
    }

    [Theory, MemberData(nameof(Row5))]
    public void Row_5_does_not_wait_for_the_next_try_of_the_old_plan(string what)
    {
        foreach (var news in new[] { ReplayNews.Failed, ReplayNews.DriverReset, ReplayNews.Busy })
        {
            Next(Always); News(news);
            Assert.NotNull(Next(Always).Due);
            StartsWith(Other(what), _last.Run);
            Next(Always with { Mode = CaptureMode.Off }); // forgets the failures
            // Also when the change and the failure come together.
            Next(Always); News(news);
            StartsWith(Other(what), _last.Run);
            Next(Always with { Mode = CaptureMode.Off });
        }
    }

    [Fact]
    public void A_change_is_one_more_try_and_not_five()
    {
        // A change can come by itself (a driver that resets takes the game's screen away), so it must not start an endless row.
        GiveUp();
        var wish = Other("smaller");
        Next(wish); News(ReplayNews.Failed);
        Assert.Equal((ReplayOrder.Drop, ReplayState.Failed, ReplayReason.Failed), Of(Next(wish)));
        Assert.Null(_last.Due);
        _machine.Retry(_now);
        Assert.Equal(ReplayOrder.Start, Next(wish).Order);
        News(ReplayNews.Failed);
        Assert.Equal(_now + TimeSpan.FromSeconds(1), Next(wish).Due);
    }

    [Fact]
    public void Fewer_seconds_are_no_reason_to_try_earlier()
    {
        Next(Always); News(ReplayNews.Failed); Next(Always);
        var due = _last.Due;
        var fewer = Always with { Seconds = 15 };
        Assert.Equal((ReplayOrder.Keep, ReplayState.Failed, ReplayReason.Driver), Of(Next(fewer)));
        Assert.Equal(due, _last.Due);
        Assert.Equal(ReplayOrder.Keep, Next(Always).Order); // and back
        Assert.Equal(15, Next(fewer, 1).Plan!.Seconds);
    }

    private void GiveUp()
    {
        Next(Always);
        for (var i = 0; i < 6; i++) { News(ReplayNews.Failed); Next(Always); Next(Always, 60); }
        Assert.Equal((ReplayState.Failed, ReplayReason.Failed, null), (_last.State, _last.Reason, _last.Due));
    }

    [Fact]
    public void Row_6_fewer_seconds_keep_running()
    {
        var before = Run(Always);
        var step = Next(Always with { Seconds = 15 });
        Assert.Equal((ReplayOrder.Trim, ReplayState.Running, null), Of(step));
        Assert.Equal((15, before.Run), (step.Plan!.Seconds, step.Run));
        // What was thrown away is not there any more: longer again means a new start.
        Assert.Equal(ReplayOrder.Start, Next(Always).Order);
    }

    // ---- row 7: the engine fails ----

    [Theory, InlineData("Failed"), InlineData("DriverReset")]
    public void Row_7_tries_again_after_1_3_10_30_60_seconds_then_waits_for_a_tap(string what)
    {
        var news = Enum.Parse<ReplayNews>(what);
        Next(Always);
        foreach (var wait in new[] { 1, 3, 10, 30, 60 })
        {
            News(news);
            Assert.Equal((ReplayOrder.Drop, ReplayState.Failed, ReplayReason.Driver), Of(Next(Always)));
            Assert.Equal(_now + TimeSpan.FromSeconds(wait), _last.Due);
            Assert.Equal(ReplayOrder.Keep, Next(Always, wait - 0.1).Order);
            Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(Next(Always, 0.1)));
        }
        News(news);
        Assert.Equal((ReplayOrder.Drop, ReplayState.Failed, ReplayReason.Failed), Of(Next(Always)));
        Assert.Null(_last.Due);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Failed, ReplayReason.Failed), Of(Next(Always, 3600)));
        _machine.Retry(_now);
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(Next(Always)));
        // The tap gives all five tries back.
        News(news);
        Assert.Equal(_now + TimeSpan.FromSeconds(1), Next(Always).Due);
    }

    [Fact]
    public void Failures_far_apart_start_counting_anew()
    {
        for (var i = 0; i < 12; i++)
        {
            Run(Always);
            News(ReplayNews.DriverReset);
            Assert.Equal(_now + TimeSpan.FromSeconds(1), Next(Always).Due);
            Next(Always, 660);
        }
    }

    [Fact]
    public void A_busy_video_chip_is_tried_for_as_long_as_it_takes()
    {
        Next(Always);
        foreach (var wait in new[] { 1, 3, 10, 30, 60, 60, 60, 60, 60, 60, 60, 60 })
        {
            News(ReplayNews.Busy);
            Assert.Equal((ReplayOrder.Drop, ReplayState.Failed, ReplayReason.Busy), Of(Next(Always)));
            Assert.Equal(_now + TimeSpan.FromSeconds(wait), _last.Due);
            Assert.Equal(ReplayOrder.Start, Next(Always, wait).Order);
        }
    }

    [Fact]
    public void Switching_off_and_on_forgets_the_failures()
    {
        GiveUp();
        Next(Always with { Mode = CaptureMode.Off });
        Assert.Equal(ReplayOrder.Start, Next(Always).Order);
    }

    [Fact]
    public void A_lock_does_not_forget_them()
    {
        GiveUp();
        Next(Always with { Locked = true });
        Assert.Equal((ReplayOrder.Keep, ReplayState.Failed, ReplayReason.Failed), Of(Next(Always)));
    }

    [Fact]
    public void While_paused_nothing_is_tried()
    {
        Next(Always); News(ReplayNews.Failed); Next(Always);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Paused, ReplayReason.Battery), Of(Next(Always with { OnBattery = true }, 5)));
        Assert.Equal(ReplayOrder.Start, Next(Always).Order);
    }

    // ---- row 8 and the news of the engine ----

    [Fact]
    public void Row_8_runs_with_the_first_picture()
    {
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(Next(Always)));
        Assert.Equal((ReplayOrder.Keep, ReplayState.Starting, null), Of(Next(Always, 1)));
        News(ReplayNews.FirstPicture);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Running, null), Of(Next(Always)));
        Assert.Null(_last.Due);
    }

    [Fact]
    public void A_game_without_a_picture_is_said_while_it_keeps_trying()
    {
        Run(Game);
        News(ReplayNews.NoPicture);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Failed, ReplayReason.NoPicture), Of(Next(Game)));
        News(ReplayNews.PictureBack);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Running, null), Of(Next(Game)));
        // Also before the very first picture.
        Next(Game with { MonitorId = "two" }); News(ReplayNews.NoPicture);
        Assert.Equal(ReplayReason.NoPicture, Next(Game with { MonitorId = "two" }).Reason);
        News(ReplayNews.FirstPicture);
        Assert.Equal(ReplayState.Running, Next(Game with { MonitorId = "two" }).State);
    }

    [Fact]
    public void Lost_sound_changes_nothing()
    {
        Run(Always); News(ReplayNews.SoundLost);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Running, null), Of(Next(Always)));
    }

    [Fact]
    public void News_of_an_earlier_run_are_ignored()
    {
        var old = Run(Always).Run;
        Next(Always with { Quality = CaptureQuality.Full });
        foreach (var news in Enum.GetValues<ReplayNews>()) News(news, old);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Starting, null), Of(Next(Always with { Quality = CaptureQuality.Full })));
    }

    [Fact]
    public void Held_seconds_survive_a_failing_driver()
    {
        Run(Game); Next(Game with { GameRunning = false });
        News(ReplayNews.DriverReset);
        Assert.Equal((ReplayOrder.Keep, ReplayState.Held), (Next(Game with { GameRunning = false }, 1).Order, _last.State));
    }

    [Fact]
    public void A_screen_that_is_gone_is_held_like_a_missing_one_and_starts_when_it_is_back()
    {
        Run(Always);
        News(ReplayNews.ScreenGone); // Windows' list of screens still has it
        Assert.Equal((ReplayOrder.Freeze, ReplayState.Held, ReplayReason.NoScreen), Of(Next(Always)));
        Assert.Equal(ReplayState.Held, Next(Always with { MonitorId = null }, 1).State);
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(Next(Always, 5)));
    }

    [Fact]
    public void A_screen_that_only_seemed_gone_starts_again_after_the_60_seconds()
    {
        Run(Always); News(ReplayNews.ScreenGone); Next(Always);
        Assert.Equal(ReplayState.Held, Next(Always, 59).State);
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(Next(Always, 1)));
    }

    [Fact]
    public void A_screen_that_is_gone_before_the_first_picture_is_asked_for_again_after_the_60_seconds()
    {
        Next(Always); News(ReplayNews.ScreenGone);
        Assert.Equal((ReplayOrder.Drop, ReplayState.Paused, ReplayReason.NoScreen), Of(Next(Always)));
        Assert.Equal(_now + TimeSpan.FromSeconds(60), _last.Due); // nothing else would ask again
        Assert.Equal((ReplayOrder.Keep, ReplayState.Paused, ReplayReason.NoScreen), Of(Next(Always, 59)));
        Assert.Equal((ReplayOrder.Start, ReplayState.Starting, null), Of(Next(Always, 1)));
    }

    [Fact]
    public void Another_screen_does_not_wait_for_the_one_that_is_gone()
    {
        Run(Always); News(ReplayNews.ScreenGone); Next(Always);
        Assert.Equal("two", Next(Always with { MonitorId = "two" }).Plan!.MonitorId);
    }

    // ---- every change between two rows ----

    [Fact]
    public void Every_change_between_two_rows_ends_where_the_second_row_says()
    {
        var rows = new Dictionary<string, (ReplayWish Wish, ReplayState State, bool Records)>
        {
            ["off"] = (Never("off"), ReplayState.Off, false), ["crashed"] = (Never("crashed"), ReplayState.Off, false), ["locked"] = (Always with { Locked = true }, ReplayState.Paused, false),
            ["no game"] = (Game with { GameRunning = false }, ReplayState.Waiting, false), ["battery"] = (Paused("battery"), ReplayState.Paused, false),
            ["screens off"] = (Paused("screensOff"), ReplayState.Paused, false), ["no screen"] = (Paused("noScreen"), ReplayState.Paused, false),
            ["always"] = (Always, ReplayState.Running, true), ["game"] = (Game with { Quality = CaptureQuality.Full }, ReplayState.Running, true),
        };
        foreach (var (fromName, from) in rows)
            foreach (var (toName, to) in rows)
            {
                var machine = new ReplayMachine();
                var now = TimeSpan.Zero;
                bool recording = false, holding = false;
                ReplayStep Go(ReplayWish wish)
                {
                    var step = machine.Next(wish, now);
                    (recording, holding) = step.Order switch
                    {
                        ReplayOrder.Start => (true, false), ReplayOrder.Drop => (false, false), ReplayOrder.Freeze => (false, true), _ => (recording, holding),
                    };
                    if (step.Order == ReplayOrder.Start) { machine.News(step.Run, ReplayNews.FirstPicture, now); step = machine.Next(wish, now); }
                    return step;
                }
                Go(from.Wish);
                Assert.True(from.Records == recording && !holding, fromName);
                var there = Go(to.Wish);
                var mayHold = from.Records && toName is "no game" or "battery" or "screens off" or "no screen" && from.Records;
                Assert.True(recording == to.Records && holding == mayHold, $"{fromName} to {toName}: recording {recording}, holding {holding}");
                Assert.Equal(mayHold ? ReplayState.Held : to.State, there.State);
                now += TimeSpan.FromSeconds(60);
                Assert.Equal(to.State, Go(to.Wish).State);
                Assert.True(recording == to.Records && !holding, $"{fromName} to {toName}, a minute later");
            }
    }
}

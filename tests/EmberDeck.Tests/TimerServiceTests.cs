using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The kitchen timer in the host (lane L8a of the Android app plan): one state per timer widget for the panel and
/// every device, ringing on the PC as before, "Nicht stören" switched on and off by the panel's profile.</summary>
public sealed class TimerServiceTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 15, 9, 0, 0, TimeSpan.Zero);

    private sealed class Clock { public DateTimeOffset Now = Start; public void Advance(double seconds) => Now = Now.AddSeconds(seconds); }

    private static (TimerService Service, Clock Clock, List<TimerService.Finish> Finished, List<bool> Dnd, List<int> Changes) Make()
    {
        var clock = new Clock();
        var service = new TimerService(() => clock.Now, schedule: false);
        var finished = new List<TimerService.Finish>();
        var dnd = new List<bool>();
        var changes = new List<int>();
        service.Finished += finished.Add;
        service.DndWanted += dnd.Add;
        service.Changed += () => changes.Add(changes.Count);
        return (service, clock, finished, dnd, changes);
    }

    private static JsonObject Timer(JsonObject read, string id) => read["timers"]![id]!.AsObject();
    private static long Ms(DateTimeOffset time) => time.ToUnixTimeMilliseconds();

    [Fact]
    public void A_fresh_timer_is_25_minutes_and_stopped()
    {
        var (service, _, _, _, _) = Make();
        var read = service.Read(["t1"]);
        Assert.Equal(Ms(Start), read["now"]!.GetValue<long>());
        var timer = Timer(read, "t1");
        Assert.Equal(1500, timer["duration"]!.GetValue<int>());
        Assert.Null(timer["end"]);
        Assert.Equal(1500, timer["remaining"]!.GetValue<int>());
        Assert.False(timer["dndSet"]!.GetValue<bool>());
        Assert.Null(timer["rang"]);
        // Read for nothing in particular: only the timers that were used.
        Assert.Empty(service.Read()["timers"]!.AsObject());
    }

    [Fact]
    public void TimerRunsInHostAndSurvivesUiReload()
    {
        var (service, clock, _, _, _) = Make();
        service.Start("t1", wantsDnd: false, dndOn: false);
        clock.Advance(100);
        // A reload of the interface (or another page) reads the same timer from the host: still running, same end.
        var timer = Timer(service.Read(), "t1");
        Assert.Equal(Ms(Start.AddSeconds(1500)), timer["end"]!.GetValue<long>());
        service.Pause("t1");
        var paused = Timer(service.Read(["t1"]), "t1");
        Assert.Null(paused["end"]);
        Assert.Equal(1400, paused["remaining"]!.GetValue<int>());
        // Going on starts from what was left.
        clock.Advance(30);
        service.Start("t1", wantsDnd: false, dndOn: false);
        Assert.Equal(Ms(clock.Now.AddSeconds(1400)), Timer(service.Read(), "t1")["end"]!.GetValue<long>());
    }

    /// <summary>The seconds are rounded up, so a timer paused in its first second had its whole length left and looked as if it had never
    /// begun, with "Nicht stören" still on.</summary>
    [Theory] [InlineData(0)] [InlineData(.4)] [InlineData(1)] [InlineData(1.2)]
    public void Paused_right_after_the_start_it_is_a_paused_one(double after)
    {
        var (service, clock, _, dnd, _) = Make();
        service.Start("t1", wantsDnd: true, dndOn: false);
        clock.Advance(after);
        var paused = Timer(service.Pause("t1"), "t1");
        Assert.Null(paused["end"]);
        Assert.Equal((1500, 1499, true), (paused["duration"]!.GetValue<int>(), paused["remaining"]!.GetValue<int>(), paused["dndSet"]!.GetValue<bool>()));
        service.Reset("t1");
        Assert.Equal([true, false], dnd);
        // A timer of one second has no shorter one.
        service.SetSeconds("t2", 1);
        service.Start("t2", false, false);
        Assert.Equal(1, Timer(service.Pause("t2"), "t2")["remaining"]!.GetValue<int>());
    }

    /// <summary>A new length ends the running timer and its "Nicht stören", and the start right after it still brings what was true before:
    /// the interface has not heard of it yet, the saved profile even less. The new run was left without "Nicht stören".</summary>
    [Fact]
    public void A_start_right_after_the_timer_gave_do_not_disturb_back_switches_it_on_again()
    {
        var (service, clock, _, dnd, _) = Make();
        service.Start("t1", wantsDnd: true, dndOn: false);
        clock.Advance(60);
        service.Set("t1", 50);
        clock.Advance(.1);
        var again = Timer(service.Start("t1", wantsDnd: true, dndOn: true), "t1");
        Assert.True(again["dndSet"]!.GetValue<bool>());
        Assert.Equal([true, false, true], dnd);
        // Later it is the person's own again, and no timer takes it away.
        service.Reset("t1");
        clock.Advance(10);
        service.Start("t2", wantsDnd: true, dndOn: true);
        service.Reset("t2");
        Assert.Equal([true, false, true, false], dnd);
    }

    [Fact]
    public void Rings_once_on_time_and_resets_to_its_duration()
    {
        var (service, clock, finished, dnd, _) = Make();
        service.Set("t1", 5);
        service.Start("t1", wantsDnd: false, dndOn: false);
        clock.Advance(299);
        service.Check();
        Assert.Empty(finished);
        clock.Advance(1.5);
        service.Check();
        var done = Assert.Single(finished);
        Assert.Equal(new TimerService.Finish("t1", 300, false), done);
        var timer = Timer(service.Read(), "t1");
        Assert.Null(timer["end"]);
        Assert.Equal(300, timer["remaining"]!.GetValue<int>());
        // The moment it rang, for a device that shows it later.
        Assert.Equal(Ms(clock.Now), timer["rang"]!.GetValue<long>());
        service.Check();
        clock.Advance(600);
        service.Check();
        Assert.Single(finished);
        Assert.Empty(dnd);
    }

    [Fact]
    public void Switches_do_not_disturb_on_only_when_it_was_off_and_off_again_at_the_end()
    {
        var (service, clock, finished, dnd, _) = Make();
        service.Start("t1", wantsDnd: true, dndOn: false);
        Assert.Equal([true], dnd);
        Assert.True(Timer(service.Read(), "t1")["dndSet"]!.GetValue<bool>());
        clock.Advance(1500);
        service.Check();
        Assert.True(Assert.Single(finished).DndSet);
        Assert.Equal([true, false], dnd);
        // "Nicht stören" that was on already stays the person's: the timer neither sets nor clears it.
        service.Start("t2", wantsDnd: true, dndOn: true);
        service.Reset("t2");
        Assert.Equal([true, false], dnd);
        // Reset and a new duration give back what the timer switched on.
        service.Start("t3", wantsDnd: true, dndOn: false);
        service.Reset("t3");
        service.Start("t4", wantsDnd: true, dndOn: false);
        service.Set("t4", 15);
        Assert.Equal([true, false, true, false, true, false], dnd);
    }

    [Fact]
    public void Adds_minutes_running_or_stopped()
    {
        var (service, clock, _, _, _) = Make();
        service.Extend("t1", 1);
        var stopped = Timer(service.Read(), "t1");
        Assert.Equal(1560, stopped["duration"]!.GetValue<int>());
        Assert.Equal(1560, stopped["remaining"]!.GetValue<int>());
        service.Start("t1", false, false);
        clock.Advance(10);
        service.Extend("t1", 1);
        var running = Timer(service.Read(), "t1");
        Assert.Equal(1620, running["duration"]!.GetValue<int>());
        Assert.Equal(Ms(Start.AddSeconds(1560 + 60)), running["end"]!.GetValue<long>());
    }

    [Fact]
    public void Refuses_what_no_timer_widget_sends()
    {
        var (service, _, _, _, _) = Make();
        foreach (var id in new[] { "", "a b", new string('x', 200), "C:\\x" })
            Assert.Throws<InvalidDataException>(() => service.Start(id, false, false));
        foreach (var minutes in new[] { 0, -5, double.NaN, double.PositiveInfinity, 1441 })
            Assert.Throws<InvalidDataException>(() => service.Set("t1", minutes));
        foreach (var minutes in new[] { 0, -1, double.NaN, 121 })
            Assert.Throws<InvalidDataException>(() => service.Extend("t1", minutes));
        // Never longer than a day.
        service.Set("t1", 1440);
        service.Extend("t1", 60);
        Assert.Equal(TimerService.MaxSeconds, Timer(service.Read(), "t1")["duration"]!.GetValue<int>());
    }

    [Fact]
    public void Takes_over_a_timer_the_panel_kept_before_this_start_once()
    {
        var (service, clock, finished, _, _) = Make();
        // EmberDeck was closed while it ran: the end lies in the past, so it rings right away (as the panel did).
        Assert.True(service.Adopt("t1", 600, Ms(Start.AddSeconds(-5)), 600, false));
        Assert.Equal("t1", Assert.Single(finished).Id);
        // Still running: it goes on.
        Assert.True(service.Adopt("t2", 900, Ms(Start.AddSeconds(60)), 900, false));
        Assert.Equal(Ms(Start.AddSeconds(60)), Timer(service.Read(), "t2")["end"]!.GetValue<long>());
        // The host's own state wins: nothing is taken over twice, and nothing over a timer it has.
        Assert.False(service.Adopt("t2", 60, null, 60, false));
        Assert.Equal(900, Timer(service.Read(), "t2")["duration"]!.GetValue<int>());
        // Nonsense is refused.
        Assert.Throws<InvalidDataException>(() => service.Adopt("t3", 0, null, 0, false));
        Assert.Throws<InvalidDataException>(() => service.Adopt("t3", 600, null, 601, false));
        clock.Advance(61);
        service.Check();
        Assert.Equal(2, finished.Count);
    }

    [Fact]
    public void Tells_every_change()
    {
        var (service, _, _, _, changes) = Make();
        service.Start("t1", false, false);
        service.Pause("t1");
        service.Extend("t1", 1);
        service.Reset("t1");
        service.Set("t1", 5);
        Assert.Equal(5, changes.Count);
        service.Forget("t1");
        Assert.Equal(6, changes.Count);
        Assert.Empty(service.Read()["timers"]!.AsObject());
    }

    [Fact]
    public void Finds_the_kitchen_timers_of_every_view_and_device_layout_but_no_sleep_timer()
    {
        var profile = JsonNode.Parse("""
            {"layouts":{"standard":[{"id":"p","widgets":[{"id":"k1","kind":"timer","config":{}},{"id":"s1","kind":"timer","config":{"timerMode":"sleep"}},{"id":"c","kind":"clock","config":{}}]}],
              "gaming":[{"id":"g","widgets":[{"id":"k2","kind":"timer","config":{"timerMode":"countdown"}}]}]},
             "deviceLayouts":[{"id":"d","mode":"custom","pages":[{"id":"x","widgets":[{"id":"k3","kind":"timer","config":{}}]}]}]}
            """);
        Assert.Equal(["k1", "k2", "k3"], TimerService.KitchenIds(profile).Order(StringComparer.Ordinal));
        Assert.Empty(TimerService.KitchenIds(null));
        // The Development page's focus timer stands on no saved page and is kept all the same; one whose widget is gone is not.
        Assert.True(TimerService.IsKept(profile, "k3"));
        Assert.True(TimerService.IsKept(null, TimerService.FocusId));
        Assert.False(TimerService.IsKept(profile, "s1"));
        Assert.False(TimerService.IsKept(profile, "gone"));
    }

    [Fact]
    public void Says_on_the_pc_that_the_time_is_up_in_its_language()
    {
        var notice = TimerService.Notice(new TimerService.Finish("t1", 300, false), Start, english: false);
        Assert.Equal(("Timer", "Timer abgelaufen", "5 Minuten sind um."), (notice.Source, notice.Title, notice.Message));
        Assert.StartsWith("timer-t1-", notice.Id);
        Assert.Equal("5 minutes are up.", TimerService.Notice(new TimerService.Finish("t1", 300, false), Start, english: true).Message);
        // An own length with seconds as a clock.
        Assert.Equal("1:30 Minuten sind um.", TimerService.Notice(new TimerService.Finish("t1", 90, false), Start, english: false).Message);
        Assert.Equal("1:02:03 minutes are up.", TimerService.Notice(new TimerService.Finish("t1", 3723, false), Start, english: true).Message);
    }

    [Fact]
    public void Takes_an_own_length_down_to_the_second_and_runs_it_to_the_second()
    {
        var (service, clock, finished, _, _) = Make();
        var timer = Timer(service.SetSeconds("t1", 90), "t1");
        Assert.Equal(90, timer["duration"]!.GetValue<int>());
        Assert.Equal(90, timer["remaining"]!.GetValue<int>());
        Assert.Null(timer["end"]);
        service.Start("t1", false, false);
        clock.Advance(89);
        service.Check();
        Assert.Empty(finished);
        clock.Advance(1.2);
        service.Check();
        Assert.Equal(new TimerService.Finish("t1", 90, false), Assert.Single(finished));
        // The longest is a day, the shortest a second; anything else is refused and changes nothing.
        service.SetSeconds("t1", 1);
        service.SetSeconds("t1", TimerService.MaxSeconds);
        foreach (var bad in new[] { 0, -1, TimerService.MaxSeconds + 1 })
            Assert.Throws<InvalidDataException>(() => service.SetSeconds("t1", bad));
        Assert.Equal(TimerService.MaxSeconds, Timer(service.Read(), "t1")["duration"]!.GetValue<int>());
    }

    [Fact]
    public void Keeps_the_last_five_own_lengths_newest_first_each_once()
    {
        var (service, _, _, _, _) = Make();
        foreach (var seconds in new[] { 90, 130, 45, 90, 600, 7, 8 }) service.SetSeconds("t1", seconds);
        var recent = () => Timer(service.Read(), "t1")["recent"]!.AsArray().Select(s => s!.GetValue<int>()).ToArray();
        Assert.Equal([8, 7, 600, 90, 45], recent());
        // The presets are no own lengths; they stay out of it.
        service.Set("t1", 15);
        Assert.Equal([8, 7, 600, 90, 45], recent());
        // The panel hands its copy over with the timer (invalid and repeated lengths dropped).
        Assert.True(service.Adopt("t2", 90, null, 90, false, [90, 0, 130, 90, -4, TimerService.MaxSeconds + 1, 45]));
        Assert.Equal([90, 130, 45], Timer(service.Read(), "t2")["recent"]!.AsArray().Select(s => s!.GetValue<int>()));
        Assert.Empty(Timer(service.Read(["never-used"]), "never-used")["recent"]!.AsArray());
    }

    [Fact]
    public void A_repeating_alarm_goes_on_until_it_is_ended_or_half_an_hour_has_passed()
    {
        var (service, clock, _, _, changes) = Make();
        service.Start("t1", false, false);
        clock.Advance(1501);
        service.Check();
        Assert.False(service.IsRinging);
        var before = changes.Count;
        Assert.True(service.Ring("t1"));
        Assert.True(service.IsRinging);
        Assert.Equal(before + 1, changes.Count);
        Assert.Equal(Ms(clock.Now), Timer(service.Read(), "t1")["ringing"]!.GetValue<long>());
        // Once only: a second ring does not move its start.
        Assert.False(service.Ring("t1"));
        clock.Advance(29 * 60);
        service.Check();
        Assert.True(service.IsRinging);
        // The safety cutoff: it ends by itself, and every reader hears of it.
        var changed = changes.Count;
        clock.Advance(61);
        service.Check();
        Assert.False(service.IsRinging);
        Assert.Null(Timer(service.Read(), "t1")["ringing"]);
        Assert.Equal(changed + 1, changes.Count);
        // Ended by a tap (the panel's or a device's).
        Assert.True(service.Ring("t1"));
        Assert.True(service.Dismiss("t1"));
        Assert.False(service.IsRinging);
        Assert.False(service.Dismiss("t1"));
        Assert.False(service.Ring("nobody"));
        Assert.False(service.Dismiss("nobody"));
    }

    [Fact]
    public void Any_new_action_on_the_timer_ends_its_alarm_and_a_running_timer_never_rings()
    {
        var (service, clock, _, _, _) = Make();
        foreach (var act in new Action<TimerService>[] { s => s.Start("t1", false, false), s => s.Reset("t1"), s => s.Set("t1", 5), s => s.SetSeconds("t1", 30), s => s.Extend("t1", 1) })
        {
            service.Reset("t1");
            Assert.True(service.Ring("t1"));
            act(service);
            Assert.False(service.IsRinging);
        }
        // It runs now (the last action was "Extend" on a stopped timer; start it): ringing is no state of a running timer.
        service.Start("t1", false, false);
        Assert.False(service.Ring("t1"));
        clock.Advance(1);
    }

    [Fact]
    public void Finds_the_kitchen_timers_that_repeat_their_alarm()
    {
        var profile = JsonNode.Parse("""
            {"layouts":{"standard":[{"id":"p","widgets":[{"id":"k1","kind":"timer","config":{"timerRepeat":true}},{"id":"k2","kind":"timer","config":{"timerRepeat":false}},
              {"id":"s1","kind":"timer","config":{"timerMode":"sleep","timerRepeat":true}},{"id":"k3","kind":"timer","config":{}}]}]},
             "deviceLayouts":[{"id":"d","mode":"custom","pages":[{"id":"x","widgets":[{"id":"k4","kind":"timer","config":{"timerRepeat":true}}]}]}]}
            """);
        Assert.Equal(["k1", "k4"], TimerService.RepeatingIds(profile).Order(StringComparer.Ordinal));
        Assert.Empty(TimerService.RepeatingIds(null));
    }

    /// <summary>One timer that remembers when it is to fire next; one arming can be held on its way (a thread that is
    /// interrupted right there).</summary>
    private sealed class SlowTimer : TimeProvider, ITimer
    {
        public TimeSpan Due = Timeout.InfiniteTimeSpan;
        public int Hold;
        public readonly ManualResetEventSlim Held = new(), GoOn = new();
        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period) => this;
        public bool Change(TimeSpan dueTime, TimeSpan period)
        {
            if (Interlocked.Exchange(ref Hold, 0) == 1) { Held.Set(); GoOn.Wait(); }
            Due = dueTime;
            return true;
        }
        public void Dispose() { }
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    [Fact]
    public void A_timer_started_while_another_one_ends_is_not_forgotten()
    {
        // Pausing the only timer plans "no check any more"; a timer started at that very moment plans its own. Whichever
        // thread arms the timer last, the check for the one that runs must stay planned, or it would never ring.
        var hang = TimeSpan.FromSeconds(60); // only ends a test that hangs
        var time = new SlowTimer();
        using var service = new TimerService(() => Start, time: time);
        service.Start("t1", wantsDnd: false, dndOn: false);
        time.Hold = 1;
        var pause = new Thread(() => service.Pause("t1")) { IsBackground = true };
        pause.Start();
        Assert.True(time.Held.Wait(hang));
        var start = new Thread(() => service.Start("t2", wantsDnd: false, dndOn: false)) { IsBackground = true };
        start.Start();
        // It either comes through or waits for the other thread.
        Assert.True(SpinWait.SpinUntil(() => (start.ThreadState & (ThreadState.Stopped | ThreadState.WaitSleepJoin)) != 0, hang));
        time.GoOn.Set();
        Assert.True(pause.Join(hang) && start.Join(hang));
        Assert.Equal(TimeSpan.FromMinutes(1), time.Due);
    }
}

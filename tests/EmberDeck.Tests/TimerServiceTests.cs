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
    }

    [Fact]
    public void Says_on_the_pc_that_the_time_is_up_in_its_language()
    {
        var notice = TimerService.Notice(new TimerService.Finish("t1", 300, false), Start, english: false);
        Assert.Equal(("Timer", "Timer abgelaufen", "5 Minuten sind um."), (notice.Source, notice.Title, notice.Message));
        Assert.StartsWith("timer-t1-", notice.Id);
        Assert.Equal("5 minutes are up.", TimerService.Notice(new TimerService.Finish("t1", 300, false), Start, english: true).Message);
    }
}

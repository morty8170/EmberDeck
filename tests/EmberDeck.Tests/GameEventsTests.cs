using System.Collections.Concurrent;
using EmberDeck.Services;
using static EmberDeck.Services.GameService;

namespace EmberDeck.Tests;

/// <summary>Start, end and monitor of a game as events, and the lease that keeps the scan at 2 s. Real decisions
/// (<see cref="GameService.Pick"/>), invented processes, monitors and time; nothing here asks Windows.</summary>
// Shares the detection index cache of GameService.Pick with the other detection tests.
[Collection("game-detection")]
public sealed class GameEventsTests
{
    private static readonly GameEntry Lantern = new("steam:1", "Lantern Woods", "Steam", @"D:\Library\steamapps\common\Lantern", "[]", "");
    private static readonly GameEntry Harbor = new("steam:2", "Harbor Lights", "Steam", @"D:\Library\steamapps\common\Harbor", "[]", "");
    private const string Left = @"\\?\DISPLAY#AAA1111#1&1&0&UID1#{monitor}", Right = @"\\?\DISPLAY#BBB2222#1&1&0&UID2#{monitor}";
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(20);

    private static ProcessView Playing(GameEntry game, int pid = 10, int screen = 1, long area = 2_000_000) =>
        new(pid, game.Title.Split(' ')[0], game.InstallPath + @"\game.exe", 1, true, true, true, 60, screen, area);
    private static ProcessView Minimised(ProcessView game) => game with { Window = false, Foreground = false, Fullscreen = false, Fps = 0, Monitor = 0, Area = 0 };
    private static readonly ProcessView Desktop = new(4000, "explorer", @"C:\Windows\explorer.exe", 1, true, false, false, 0, 1, 500_000);

    /// <summary>A PC as the scan sees it. <see cref="Look"/> may throw or wait, like Windows does.</summary>
    private sealed class Pc : IDisposable
    {
        private int _inside;
        public readonly ManualClock Clock = new();
        public readonly GameService Games;
        public readonly ConcurrentQueue<RunningGame?> Events = new();
        public volatile Func<List<ProcessView>?> Look = () => [Desktop];
        public volatile int Scans, MostAtOnce;

        public Pc()
        {
            Games = new GameService(new Sight(() =>
            {
                var inside = Interlocked.Increment(ref _inside);
                if (inside > MostAtOnce) MostAtOnce = inside;
                Interlocked.Increment(ref Scans);
                try { return Look(); }
                finally { Interlocked.Decrement(ref _inside); }
            }, () => [Lantern, Harbor], () => null, _ => null, screen => (int)screen switch { 1 => Left, 2 => Right, _ => null }), Clock);
            Games.Changed += Events.Enqueue;
        }
        public void Shows(params ProcessView[] processes) => Look = () => [Desktop, .. processes];
        /// <summary>The regular update after its three seconds.</summary>
        public RunningGame? Update() { Clock.Advance(TimeSpan.FromSeconds(3)); return Games.Running(); }
        public void WaitForScans(int count) => Assert.True(SpinWait.SpinUntil(() => Scans >= count && Volatile.Read(ref _inside) == 0, Patience), $"{Scans} scans instead of {count}");
        public void Dispose() => Games.Dispose();
    }

    // ---------- What is an event ----------

    [Fact]
    public void AGameThatStartsAndEndsIsReportedOnceEach()
    {
        using var pc = new Pc();
        pc.Update();
        Assert.Empty(pc.Events);                    // the first look at a PC without a game is no end of a game
        pc.Shows(Playing(Lantern));
        pc.Update(); pc.Update(); pc.Update();
        var started = Assert.Single(pc.Events)!;
        Assert.Equal((Lantern.Id, Lantern.Title, Left), (started.Id, started.Title, started.MonitorId));
        Assert.Equal([10], started.Pids);
        Assert.Same(pc.Update(), pc.Games.Current);
        pc.Shows();
        pc.Update(); pc.Update();
        Assert.Equal(2, pc.Events.Count);
        Assert.Null(pc.Events.Last());
        Assert.Null(pc.Games.Current);
    }

    [Fact]
    public void AnotherProcessOfTheSameGameIsNoEventButIsKnown()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern));
        pc.Update();
        pc.Shows(Playing(Lantern), Playing(Lantern, pid: 11, area: 1000) with { Foreground = false });
        pc.Update();
        Assert.Single(pc.Events);
        Assert.Equal([10, 11], pc.Games.Current!.Pids);
    }

    [Fact]
    public void OneGameAfterTheOtherIsOneEventWithTheNewGame()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern));
        pc.Update();
        pc.Shows(Playing(Harbor, pid: 20));
        pc.Update();
        Assert.Equal([Lantern.Id, Harbor.Id], pc.Events.Select(e => e?.Id));
    }

    [Fact]
    public void AGameThatMovesToAnotherMonitorIsReported()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern, screen: 1));
        pc.Update();
        pc.Shows(Playing(Lantern, screen: 2));
        pc.Update(); pc.Update();
        Assert.Equal([Left, Right], pc.Events.Select(e => e?.MonitorId));
    }

    [Fact]
    public void TheMonitorIsUnknownFirstAndReportedOnceWindowsNamesIt()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern, screen: 9));      // a handle Windows no longer knows
        pc.Update();
        pc.Shows(Playing(Lantern, screen: 2));
        pc.Update();
        Assert.Equal([null, Right], pc.Events.Select(e => e!.MonitorId));
    }

    [Fact]
    public void AMinimisedGameKeepsItsMonitorAndIsNoEvent()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern, screen: 2));
        pc.Update();
        pc.Shows(Minimised(Playing(Lantern)));
        Assert.Equal(Right, pc.Update()!.MonitorId);
        Assert.Single(pc.Events);
    }

    [Fact]
    public void AMonitorUnpluggedDuringTheGameIsNoEventUntilTheGameIsOnAnotherOne()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern, screen: 2));
        pc.Update();
        pc.Shows(Playing(Lantern, screen: 9));      // the window is still there, its monitor is not
        Assert.Equal(Right, pc.Update()!.MonitorId);
        Assert.Single(pc.Events);
        pc.Shows(Playing(Lantern, screen: 1));
        pc.Update();
        Assert.Equal([Right, Left], pc.Events.Select(e => e?.MonitorId));
    }

    [Fact]
    public void TheNextGameDoesNotInheritTheMonitorOfTheOneBefore()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern, screen: 2));
        pc.Update();
        pc.Shows(Playing(Harbor, pid: 20, screen: 9));
        Assert.Null(pc.Update()!.MonitorId);
    }

    // ---------- What is not the end of a game ----------

    [Fact]
    public void AnErrorIsNotTheEndOfAGame()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern));
        pc.Update();
        pc.Look = () => throw new InvalidOperationException("Windows did not answer");
        Assert.Throws<InvalidOperationException>(() => pc.Update());
        Assert.Equal(Lantern.Id, pc.Games.Current!.Id);
        pc.Shows(Playing(Lantern));
        pc.Update();
        Assert.Single(pc.Events);
    }

    [Fact]
    public void AnUnfinishedWindowListIsNotTheEndOfAGame()
    {
        // Found only by its full-screen picture: such a game ends with its window, so "no list" must not mean "no window".
        var unknown = new ProcessView(30, "indie", @"G:\Games\Indie\indie.exe", 1, true, true, true, 75, 1, 2_000_000);
        using var pc = new Pc();
        pc.Shows(unknown);
        pc.Update();
        pc.Look = () => null;
        Assert.StartsWith("app:", pc.Update()!.Id);
        pc.Shows(unknown);
        pc.Update();
        Assert.Single(pc.Events);
        pc.Shows();
        pc.Update();
        Assert.Null(pc.Events.Last());              // a finished list without it is the end
    }

    [Fact]
    public async Task AScanThatHangsSaysNothingUntilItIsDone()
    {
        using var pc = new Pc();
        using var answer = new ManualResetEventSlim();
        pc.Shows(Playing(Lantern));
        pc.Update();
        pc.Look = () => { answer.Wait(Patience); return [Desktop]; };
        var scans = pc.Scans;
        var update = Task.Run(pc.Update);
        Assert.True(SpinWait.SpinUntil(() => pc.Scans > scans, Patience));
        // The regular update gives up after its time limit and shows no game; nobody is told that it ended.
        Assert.Equal("gave up", await new PollGuard(TimeSpan.FromMilliseconds(30)).BoundedAsync("game-events-test", update.ContinueWith(_ => "done"), "gave up"));
        Assert.Single(pc.Events);
        Assert.Equal(Lantern.Id, pc.Games.Current!.Id);
        answer.Set();
        await update.WaitAsync(Patience);
        Assert.Null(pc.Events.Last());
    }

    [Fact]
    public void AListenerThatFailsStopsNeitherTheScanNorTheOthers()
    {
        using var pc = new Pc();
        var after = 0;
        pc.Games.Changed += _ => throw new InvalidOperationException("listener");
        pc.Games.Changed += _ => after++;
        pc.Shows(Playing(Lantern));
        Assert.Equal(Lantern.Id, pc.Update()!.Id);
        Assert.Equal(1, after);
    }

    // ---------- The lease ----------

    [Fact]
    public void WithoutALeaseOnlyTheUpdateScansAndAtMostEveryThreeSeconds()
    {
        using var pc = new Pc();
        pc.Games.Running();
        pc.Clock.Advance(TimeSpan.FromSeconds(2.9));
        pc.Games.Running();
        Assert.Equal(1, pc.Scans);
        pc.Clock.Advance(TimeSpan.FromSeconds(0.1));
        pc.Games.Running();
        Assert.Equal(2, pc.Scans);
        pc.Clock.Advance(TimeSpan.FromMinutes(5));
        Assert.Equal(0, pc.Clock.Timers);
        Assert.Equal(2, pc.Scans);
    }

    [Fact]
    public void ALeaseScansAtOnceAndEveryTwoSecondsWithoutAnyUpdate()
    {
        using var pc = new Pc();
        using var lease = pc.Games.Watch();
        pc.WaitForScans(1);
        for (var scan = 2; scan <= 5; scan++)
        {
            pc.Clock.Advance(TimeSpan.FromSeconds(1.9));
            Assert.Equal(scan - 1, pc.Scans);
            if (scan == 4) pc.Shows(Playing(Lantern));
            pc.Clock.Advance(TimeSpan.FromSeconds(0.1));
            pc.WaitForScans(scan);
        }
        Assert.Equal(Lantern.Id, Assert.Single(pc.Events)!.Id);
    }

    [Fact]
    public void TheUpdateTakesTheScanOfTheLeaseInsteadOfItsOwn()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern));
        using var lease = pc.Games.Watch();
        pc.WaitForScans(1);
        for (var scan = 2; scan <= 4; scan++)
        {
            pc.Clock.Advance(TimeSpan.FromSeconds(2));
            pc.WaitForScans(scan);
            Assert.Equal(Lantern.Id, pc.Games.Running()!.Id);
        }
        Assert.Equal(4, pc.Scans);
    }

    [Fact]
    public void SeveralLeasesShareOneScanAndTheLastOneEndsIt()
    {
        using var pc = new Pc();
        var first = pc.Games.Watch();
        var second = pc.Games.Watch();
        pc.WaitForScans(1);
        Assert.Equal(1, pc.Clock.Timers);
        first.Dispose(); first.Dispose();           // a second time gives back nothing that belongs to another
        pc.Clock.Advance(TimeSpan.FromSeconds(2));
        pc.WaitForScans(2);
        second.Dispose();
        Assert.True(SpinWait.SpinUntil(() => pc.Clock.Timers == 0, Patience));
        pc.Clock.Advance(TimeSpan.FromMinutes(1));
        Assert.Equal(2, pc.Scans);
        using var again = pc.Games.Watch();
        pc.WaitForScans(3);
        Assert.Equal(1, pc.Clock.Timers);
    }

    [Fact]
    public async Task TwoScansNeverRunAtOnce()
    {
        using var pc = new Pc();
        using var answer = new ManualResetEventSlim();
        pc.Look = () => { answer.Wait(Patience); return [Desktop, Playing(Lantern)]; };
        using var lease = pc.Games.Watch();
        Assert.True(SpinWait.SpinUntil(() => pc.Scans == 1, Patience));
        // The update comes while the lease's scan waits for Windows, and a lease ends and starts again meanwhile.
        var update = Task.Run(pc.Games.Running);
        lease.Dispose();
        using var next = pc.Games.Watch();
        await Task.Delay(100);
        Assert.False(update.IsCompleted);
        Assert.Equal(1, pc.Scans);
        answer.Set();
        Assert.Equal(Lantern.Id, (await update.WaitAsync(Patience))!.Id);
        pc.WaitForScans(2);
        Assert.Equal(1, pc.MostAtOnce);
        Assert.Single(pc.Events);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ALeaseThatEndsWhileItWaitsForAnotherScanDoesNotScanAnymore(bool closing)
    {
        using var pc = new Pc();
        using var answer = new ManualResetEventSlim();
        pc.Look = () => { answer.Wait(Patience); return [Desktop]; };
        var update = Task.Run(pc.Games.Running);
        Assert.True(SpinWait.SpinUntil(() => pc.Scans == 1, Patience));
        using var lease = pc.Games.Watch();
        // Its timer exists just before it waits for the update's scan, and goes when it is over.
        Assert.True(SpinWait.SpinUntil(() => pc.Clock.Timers == 1, Patience));
        if (closing) pc.Games.Dispose(); else lease.Dispose();
        answer.Set();
        await update.WaitAsync(Patience);
        Assert.True(SpinWait.SpinUntil(() => pc.Clock.Timers == 0, Patience));
        Assert.Equal(1, pc.Scans);
    }

    [Fact]
    public void TheLeaseGoesOnAfterAnError()
    {
        using var pc = new Pc();
        pc.Look = () => throw new InvalidOperationException("Windows did not answer");
        using var lease = pc.Games.Watch();
        pc.WaitForScans(1);
        pc.Shows(Playing(Lantern));
        Assert.True(SpinWait.SpinUntil(() => { pc.Clock.Advance(TimeSpan.FromSeconds(2)); return !pc.Events.IsEmpty; }, Patience));
        Assert.Equal(Lantern.Id, Assert.Single(pc.Events)!.Id);
    }

    [Fact]
    public void ALeaseAlsoSaysWhichFramesAreNeeded()
    {
        // An unknown game in full screen is recognised by its frames, and those are counted only on request. With the
        // deck hidden the regular update would ask for them only every 10 s.
        using var pc = new Pc();
        var wanted = new ConcurrentQueue<FrameLevel>();
        pc.Games.FramesWanted = wanted.Enqueue;
        pc.Shows(new ProcessView(30, "indie", @"G:\Games\Indie\indie.exe", 1, true, true, true, 0, 1, 2_000_000));
        using var lease = pc.Games.Watch();
        Assert.True(SpinWait.SpinUntil(() => !wanted.IsEmpty, Patience));
        Assert.Equal(FrameLevel.Candidate, wanted.First());
        pc.Games.Presenting = () => new Dictionary<int, int> { [30] = 75 };
        Assert.True(SpinWait.SpinUntil(() => { pc.Clock.Advance(TimeSpan.FromSeconds(2)); return !pc.Events.IsEmpty; }, Patience));
        Assert.True(SpinWait.SpinUntil(() => wanted.Last() == FrameLevel.Full, Patience));
    }

    [Fact]
    public async Task AfterTheServiceIsClosedNothingScansOrReports()
    {
        var pc = new Pc();
        using var answer = new ManualResetEventSlim();
        pc.Look = () => { answer.Wait(Patience); return [Desktop, Playing(Lantern)]; };
        using var lease = pc.Games.Watch();
        Assert.True(SpinWait.SpinUntil(() => pc.Scans == 1, Patience));
        pc.Dispose();                               // closing does not wait for a scan that hangs
        answer.Set();
        pc.WaitForScans(1);
        Assert.True(SpinWait.SpinUntil(() => pc.Clock.Timers == 0, Patience));
        await Task.Delay(50);
        Assert.Empty(pc.Events);
        using var late = pc.Games.Watch();
        await Task.Delay(50);
        Assert.Equal(1, pc.Scans);
    }

    // ---------- The monitor of a game ----------

    [Fact]
    public void TheLargestWindowOfTheWholeGameDecides()
    {
        // A small starter window in front on the left, the game itself on the right, a bigger window of somebody else.
        var starter = Playing(Lantern, pid: 10, screen: 1, area: 100_000);
        var game = Playing(Lantern, pid: 11, screen: 2, area: 2_000_000) with { Foreground = false };
        var other = Playing(Harbor, pid: 20, screen: 3, area: 8_000_000) with { Foreground = false };
        Assert.Equal(2, MonitorOf([starter, game, other], [10, 11], 10));
        // Equal size: the detected process, whatever order Windows lists them in.
        var twin = starter with { Area = 2_000_000 };
        Assert.Equal(1, MonitorOf([game, twin], [10, 11], 10));
        Assert.Equal(1, MonitorOf([twin, game], [10, 11], 10));
        Assert.Equal(0, MonitorOf([Minimised(game)], [10, 11], 10));
    }

    [Fact]
    public void TheLargestWindowOfAProcessCountsWhateverTheOrder()
    {
        WindowView small = new(true, 1, 100), large = new(false, 2, 900), equal = new(false, 3, 900);
        Assert.Equal(new WindowView(true, 2, 900), small.With(large));   // "covers its screen" stays, as before
        Assert.Equal(new WindowView(true, 2, 900), large.With(small));
        Assert.Equal(large.With(equal), equal.With(large));              // the front window changes with every click
    }

    [Fact]
    public void ProcessesAndMonitorStayOutOfWhatTheDashboardGets()
    {
        using var pc = new Pc();
        pc.Shows(Playing(Lantern));
        var info = JsonOptions.Node(pc.Update()!.Info).AsObject();
        Assert.Equal(["artwork", "id", "process", "source", "title"], info.Select(p => p.Key).Order());
    }

    [Fact]
    public void TheWindowConnectsTheFrameCounterAndMonitorsHaveOneId()
    {
        // Structural: the window needs WebView2 and real Windows readers. Without the first line no unknown game in full
        // screen would be found; without the second the game's monitor could differ from the one the settings know.
        var main = Repository.ReadMainWindow();
        Assert.Contains("_games.Presenting = () => _fps.Presenting; _games.FramesWanted = _fps.Want;", main);
        Assert.Contains("_games.Running()", main);
        Assert.Contains("var id = IdOf(screen.DeviceName);", Repository.Read("src/EmberDeck/Services/MonitorService.cs"));
        Assert.Contains("MonitorService.IdOf(info.Device)", Repository.Read("src/EmberDeck/Services/GameDetection.cs"));
    }

    /// <summary>A clock that moves only when a test says so.</summary>
    private sealed class ManualClock : TimeProvider
    {
        private readonly object _gate = new();
        private readonly List<ManualTimer> _timers = [];
        private DateTimeOffset _now = new(2026, 12, 28, 12, 0, 0, TimeSpan.Zero);

        public int Timers { get { lock (_gate) return _timers.Count; } }
        public override DateTimeOffset GetUtcNow() { lock (_gate) return _now; }
        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            var timer = new ManualTimer(this, callback, state);
            timer.Change(dueTime, period);
            lock (_gate) _timers.Add(timer);
            return timer;
        }
        public void Advance(TimeSpan by)
        {
            ManualTimer[] due;
            lock (_gate) { _now += by; due = [.. _timers.Where(t => t.Next <= _now)]; foreach (var timer in due) timer.Next = _now + timer.Period; }
            foreach (var timer in due) timer.Fire();
        }

        private sealed class ManualTimer(ManualClock clock, TimerCallback callback, object? state) : ITimer
        {
            public DateTimeOffset Next = DateTimeOffset.MaxValue;
            public TimeSpan Period;
            public bool Change(TimeSpan dueTime, TimeSpan period)
            {
                lock (clock._gate) { Next = dueTime == Timeout.InfiniteTimeSpan ? DateTimeOffset.MaxValue : clock._now + dueTime; Period = period; }
                return true;
            }
            public void Fire() => callback(state);
            public void Dispose() { lock (clock._gate) clock._timers.Remove(this); }
            public ValueTask DisposeAsync() { Dispose(); return ValueTask.CompletedTask; }
        }
    }
}

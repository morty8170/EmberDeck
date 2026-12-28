using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Switching HDR: one change at a time, believed only after reading again, every refusal with its own sentence,
/// nothing jumping while the screens go dark, nothing late after sleep or quitting. The screens are fakes in memory; no
/// real one is asked or switched.</summary>
public sealed class HdrServiceTests
{
    private const string One = "screen-1", Two = "screen-2";
    private static readonly TimeSpan Soon = TimeSpan.FromSeconds(20);

    private sealed class FakeScreens : IDisplayColor
    {
        private readonly object _gate = new();
        private DisplayColor[] _now;
        private readonly Queue<DisplayColors> _next = new();
        public FakeScreens(params DisplayColor[] screens) => _now = screens;
        public List<(string Id, bool On)> Sent { get; } = [];
        public int Reads, Running, MostAtOnce;
        /// <summary>What Set answers, and whether the screen follows.</summary>
        public int Error;
        public bool Follows = true;
        /// <summary>What a screen does with the wish instead of simply following.</summary>
        public Func<DisplayColor, bool, DisplayColor>? Becomes;
        /// <summary>Reads right after a switch that still show something else (the screens are dark).</summary>
        public DisplayColors[] Dark = [];
        /// <summary>Holds a switch or a read until the test lets go.</summary>
        public ManualResetEventSlim? HoldSet, HoldRead;
        public readonly ManualResetEventSlim SetStarted = new(), ReadStarted = new();

        public void Now(params DisplayColor[] screens) { lock (_gate) _now = screens; }
        public DisplayColors Read()
        {
            Interlocked.Increment(ref Reads);
            DisplayColors seen;
            lock (_gate) seen = _next.Count > 0 ? _next.Dequeue() : new DisplayColors(_now);
            ReadStarted.Set();
            if (HoldRead is { } hold) Assert.True(hold.Wait(Soon));
            return seen;
        }
        public int Set(string id, bool on)
        {
            var running = Interlocked.Increment(ref Running);
            lock (_gate) { MostAtOnce = Math.Max(MostAtOnce, running); Sent.Add((id, on)); }
            SetStarted.Set();
            if (HoldSet is { } hold) Assert.True(hold.Wait(Soon));
            lock (_gate)
            {
                foreach (var dark in Dark) _next.Enqueue(dark);
                if (Follows) _now = [.. _now.Select(s => s.Id != id ? s : Becomes != null ? Becomes(s, on) : s with { State = on ? HdrState.On : HdrState.Off, Reason = HdrReason.None })];
            }
            Interlocked.Decrement(ref Running);
            return Error;
        }
    }

    private static DisplayColor Off(string id) => new(id, HdrState.Off, Hertz: 60);
    private static DisplayColor On(string id) => new(id, HdrState.On, Hertz: 60);
    private static HdrService Service(FakeScreens screens, TimeSpan? limit = null) => new(screens, _ => Task.CompletedTask, limit ?? Soon);
    private static async Task<HdrProblem> Refused(Task<HdrScreen> change) => (await Assert.ThrowsAsync<HdrException>(() => change.WaitAsync(Soon))).Problem;

    /* ---------------- switching ---------------- */

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ATapSwitchesTheScreenAndTheAnswerIsWhatWasReadAfterwards(bool on)
    {
        var screens = new FakeScreens(on ? Off(One) : On(One), Off(Two));
        var service = Service(screens);
        Assert.Equal(new HdrScreen(One, on ? HdrState.On : HdrState.Off), await service.SetAsync(One, on).WaitAsync(Soon));
        Assert.Equal([(One, on)], screens.Sent);
        Assert.Equal(HdrState.Off, service.Of(Two).State);
    }

    [Fact]
    public async Task WhatIsAlreadySoIsNotSwitchedAgain()
    {
        var screens = new FakeScreens(On(One));
        Assert.Equal(HdrState.On, (await Service(screens).SetAsync(One, true).WaitAsync(Soon)).State);
        Assert.Empty(screens.Sent);
    }

    [Fact]
    public async Task ItIsBelievedOnlyAfterReadingAgain()
    {
        // Windows says "done" and shows it a moment later.
        var screens = new FakeScreens(Off(One)) { Dark = [new([Off(One)]), new([]), new([], Win32Code.AccessDenied), new([new(One, HdrState.Unknown)])] };
        Assert.Equal(HdrState.On, (await Service(screens).SetAsync(One, true).WaitAsync(Soon)).State);
        Assert.Single(screens.Sent);
    }

    [Fact]
    public async Task WindowsSaysDoneButNothingHappens()
    {
        var screens = new FakeScreens(Off(One)) { Follows = false };
        var service = Service(screens);
        Assert.Equal(HdrProblem.NotSwitched, await Refused(service.SetAsync(One, true)));
        Assert.Single(screens.Sent); // never tried again by itself
        Assert.Equal(new HdrScreen(One, HdrState.Off), service.Of(One));
    }

    [Fact]
    public async Task AnErrorCodeAlthoughItWorkedCountsAsDone()
    {
        var screens = new FakeScreens(Off(One)) { Error = Win32Code.GeneralFailure };
        Assert.Equal(HdrState.On, (await Service(screens).SetAsync(One, true).WaitAsync(Soon)).State);
    }

    [Theory]
    [InlineData(Win32Code.AccessDenied, HdrProblem.NotNow)]
    [InlineData(Win32Code.NotSupported, HdrProblem.Unsupported)]
    [InlineData(Win32Code.NotFound, HdrProblem.NotThere)]
    [InlineData(Win32Code.GeneralFailure, HdrProblem.Refused)]
    [InlineData(Win32Code.InvalidParameter, HdrProblem.Refused)]
    [InlineData(1234, HdrProblem.Refused)]
    [InlineData(Win32Code.TestBuild, HdrProblem.TestBuild)]
    public async Task EveryErrorCodeHasItsReason(int error, HdrProblem problem)
    {
        var screens = new FakeScreens(Off(One)) { Error = error, Follows = false };
        var service = Service(screens);
        Assert.Equal(problem, await Refused(service.SetAsync(One, true)));
        Assert.Equal(new HdrScreen(One, HdrState.Off), service.Of(One));
    }

    [Theory]
    [InlineData(HdrState.Unsupported, HdrReason.None, 0, HdrProblem.Unsupported)]
    [InlineData(HdrState.Mirrored, HdrReason.None, 0, HdrProblem.Mirrored)]
    [InlineData(HdrState.Blocked, HdrReason.Policy, 0, HdrProblem.Policy)]
    [InlineData(HdrState.Blocked, HdrReason.Windows, 0, HdrProblem.Windows)]
    [InlineData(HdrState.Unknown, HdrReason.None, Win32Code.AccessDenied, HdrProblem.NotNow)]
    [InlineData(HdrState.Unknown, HdrReason.None, Win32Code.GeneralFailure, HdrProblem.Unreadable)]
    public async Task AScreenThatCannotIsRefusedBeforeWindowsIsAsked(HdrState state, HdrReason reason, int error, HdrProblem problem)
    {
        var screens = new FakeScreens(new DisplayColor(One, state, reason, Error: error));
        Assert.Equal(problem, await Refused(Service(screens).SetAsync(One, true)));
        Assert.Empty(screens.Sent);
    }

    [Fact]
    public async Task AScreenThatIsNotThereIsNeverReplacedByAnother()
    {
        var screens = new FakeScreens(Off(Two));
        Assert.Equal(HdrProblem.NotThere, await Refused(Service(screens).SetAsync(One, true)));
        Assert.Empty(screens.Sent);
    }

    [Fact]
    public async Task WhatWindowsHoldsBackCanStillBeSwitchedOff()
    {
        // On battery: HDR is wished for but not shown. Off takes the wish back, so it does not return with the charger.
        var screens = new FakeScreens(new DisplayColor(One, HdrState.Blocked, HdrReason.Windows));
        Assert.Equal(HdrState.Off, (await Service(screens).SetAsync(One, false).WaitAsync(Soon)).State);
        Assert.Equal([(One, false)], screens.Sent);
    }

    [Fact]
    public async Task SwitchedOnButHeldBackByWindowsSaysSo()
    {
        var screens = new FakeScreens(Off(One)) { Becomes = (s, _) => s with { State = HdrState.Blocked, Reason = HdrReason.Windows } };
        var service = Service(screens);
        Assert.Equal(HdrProblem.Windows, await Refused(service.SetAsync(One, true)));
        Assert.Equal((HdrState.Blocked, HdrReason.Windows), (service.Of(One).State, service.Of(One).Reason));
    }

    [Fact]
    public async Task EveryReasonHasASentenceOfItsOwn()
    {
        var sentences = new List<string>();
        async Task Collect(FakeScreens screens) => sentences.Add((await Assert.ThrowsAsync<HdrException>(() => Service(screens).SetAsync(One, true))).Message);
        await Collect(new());
        await Collect(new(new DisplayColor(One, HdrState.Unsupported)));
        await Collect(new(new DisplayColor(One, HdrState.Mirrored)));
        await Collect(new(new DisplayColor(One, HdrState.Blocked, HdrReason.Policy)));
        await Collect(new(new DisplayColor(One, HdrState.Blocked, HdrReason.Windows)));
        await Collect(new(new DisplayColor(One, HdrState.Unknown)));
        await Collect(new(Off(One)) { Follows = false });
        foreach (var error in new[] { Win32Code.AccessDenied, Win32Code.GeneralFailure, Win32Code.TestBuild }) await Collect(new(Off(One)) { Follows = false, Error = error });
        Assert.Equal(sentences.Count, sentences.Distinct().Count());
        Assert.All(sentences, sentence => { Assert.EndsWith(".", sentence); Assert.DoesNotContain(One, sentence); });
        Assert.Contains(sentences, sentence => sentence.Contains("(Fehler 31)"));
    }

    [Fact]
    public async Task TheInterfaceGetsTheSentenceUnchanged()
    {
        var error = await Assert.ThrowsAsync<HdrException>(() => Service(new()).SetAsync(One, true));
        Assert.Equal(error.Message, CommandErrors.Describe(error, "display.hdr"));
    }

    /* ---------------- one at a time ---------------- */

    [Fact]
    public async Task TwoScreensAreSwitchedOneAfterTheOther()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One), Off(Two)) { HoldSet = hold };
        var service = Service(screens);
        var first = service.SetAsync(One, true);
        Assert.True(screens.SetStarted.Wait(Soon));
        var second = service.SetAsync(Two, true);
        Assert.Single(screens.Sent);
        hold.Set();
        await Task.WhenAll(first, second).WaitAsync(Soon);
        Assert.Equal([(One, true), (Two, true)], screens.Sent);
        Assert.Equal(1, screens.MostAtOnce);
    }

    [Fact]
    public async Task ManyTapsWhileItSwitchesEndInOneMoreChangeAtMost()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One)) { HoldSet = hold };
        var service = Service(screens);
        var taps = new List<Task<HdrScreen>> { service.SetAsync(One, true) };
        Assert.True(screens.SetStarted.Wait(Soon));
        foreach (var on in new[] { false, true, false, true, false }) taps.Add(service.SetAsync(One, on));
        hold.Set();
        var answers = await Task.WhenAll(taps).WaitAsync(Soon);
        Assert.Equal([(One, true), (One, false)], screens.Sent); // the last tap wins
        Assert.All(answers.Skip(1), answer => Assert.Equal(HdrState.Off, answer.State));
    }

    [Fact]
    public async Task SlowScreensInARowAllGetTheirTurn()
    {
        // Windows answers and takes every wish, but no screen follows: each switch looks for a while, and the third tap has
        // waited longer than one switch may take. It is still asked, and says what the others say.
        const string three = "screen-3";
        var screens = new FakeScreens(Off(One), Off(Two), Off(three)) { Follows = false };
        var service = new HdrService(screens, look => look <= TimeSpan.FromMilliseconds(100) ? Task.Delay(900) : Task.CompletedTask, TimeSpan.FromMilliseconds(1500));
        Task<HdrScreen>[] taps = [service.SetAsync(One, true), service.SetAsync(Two, true), service.SetAsync(three, true)];
        foreach (var tap in taps) Assert.Equal(HdrProblem.NotSwitched, await Refused(tap));
        Assert.Equal([One, Two, three], screens.Sent.Select(sent => sent.Id).Order());
    }

    [Fact]
    public async Task AnswersAreNotWaitedForForever()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One), Off(Two)) { HoldSet = hold };
        var service = Service(screens, TimeSpan.FromMilliseconds(100));
        var stuck = service.SetAsync(One, true);
        Assert.True(screens.SetStarted.Wait(Soon));
        Assert.Equal(HdrProblem.NoAnswer, await Refused(service.SetAsync(Two, true)));
        Assert.Equal(HdrProblem.NoAnswer, await Refused(stuck));
        // Nobody knows what the screen does now, and it no longer claims to be switching.
        Assert.Equal(new HdrScreen(One, HdrState.Unknown), service.Of(One));
        // Another tap is told so at once instead of waiting again.
        Assert.True(service.SetAsync(Two, true).IsFaulted);
        hold.Set();
        await Eventually(() => service.Of(One) == new HdrScreen(One, HdrState.On));
        Assert.Equal([(One, true)], screens.Sent); // the wish that gave up never comes later
        // Windows answers again: a new tap on the screen that gave up is a new wish, not the old failure.
        Assert.Equal(HdrState.On, (await service.SetAsync(Two, true).WaitAsync(Soon)).State);
        Assert.Equal([(One, true), (Two, true)], screens.Sent);
    }

    /// <summary>A service whose switch of screen one hangs in Windows and has been given up.</summary>
    private static async Task<HdrService> Stuck(FakeScreens screens)
    {
        var service = Service(screens, TimeSpan.FromMilliseconds(100));
        await service.ReadAsync();
        Assert.Equal(HdrProblem.NoAnswer, await Refused(service.SetAsync(One, true)));
        return service;
    }

    [Fact]
    public async Task WhileOneScreenHangsTheOthersAreStillRead()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One), Off(Two)) { HoldSet = hold };
        var service = await Stuck(screens);
        screens.Now(Off(One), On(Two)); // switched in the Windows settings meanwhile
        await service.ReadAsync().WaitAsync(Soon);
        Assert.Equal(new HdrScreen(Two, HdrState.On), service.Of(Two));
        Assert.Equal(new HdrScreen(One, HdrState.Unknown), service.Of(One));
        hold.Set();
        await Eventually(() => service.Of(One).State == HdrState.On);
    }

    [Fact]
    public async Task WhenReadingHangsAsWellNobodyIsToldAnOldStateAsNew()
    {
        // The read does not end, so the regular update counts it as missed and shows every screen as unknown.
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One), Off(Two)) { HoldSet = hold };
        var service = await Stuck(screens);
        screens.HoldRead = hold;
        var read = service.ReadAsync();
        Assert.False(read.IsCompleted);
        Assert.Same(read, service.ReadAsync()); // and no second one piles up behind it
        hold.Set();
        await read.WaitAsync(Soon);
    }

    [Fact]
    public async Task AReadFromWhileItHungNeverComesBackLater()
    {
        using var hold = new ManualResetEventSlim();
        using var old = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One)) { HoldSet = hold };
        var service = await Stuck(screens);
        screens.ReadStarted.Reset();
        screens.HoldRead = old;
        var read = service.ReadAsync(); // has seen "off"
        Assert.True(screens.ReadStarted.Wait(Soon));
        screens.HoldRead = null;
        hold.Set();
        await Eventually(() => service.Of(One) == new HdrScreen(One, HdrState.On));
        old.Set();
        await read.WaitAsync(Soon);
        Assert.Equal(HdrState.On, service.Of(One).State);
    }

    [Fact]
    public async Task AWishGivenUpWhileLookingIsNeverSentLater()
    {
        // Windows hangs before it was asked to switch: the person has long read "no answer" when it comes back.
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One)) { HoldRead = hold };
        var service = Service(screens, TimeSpan.FromMilliseconds(100));
        Assert.Equal(HdrProblem.NoAnswer, await Refused(service.SetAsync(One, true)));
        hold.Set();
        await Eventually(() => service.Of(One) == new HdrScreen(One, HdrState.Off));
        Assert.Empty(screens.Sent);
    }

    [Fact]
    public async Task TheCallersThreadIsNeverHeldUp()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One)) { HoldRead = hold };
        var service = Service(screens);
        var read = service.ReadAsync();
        var change = service.SetAsync(One, true); // would hang here if Windows were asked on this thread
        Assert.False(read.IsCompleted || change.IsCompleted);
        hold.Set();
        await Task.WhenAll(read, change).WaitAsync(Soon);
    }

    /* ---------------- what is shown ---------------- */

    [Fact]
    public async Task NothingJumpsWhileTheScreensAreDark()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One), On(Two)) { HoldSet = hold, Dark = [new([]), new([On(One)])] };
        var service = Service(screens);
        await service.ReadAsync();
        var shown = new List<(HdrScreen, HdrScreen)>();
        service.Changed += () => { lock (shown) shown.Add((service.Of(One), service.Of(Two))); };
        var change = service.SetAsync(One, true);
        Assert.True(screens.SetStarted.Wait(Soon));
        screens.Now(); // Windows names no screen for a moment
        var reads = screens.Reads;
        await service.ReadAsync().WaitAsync(Soon);
        Assert.Equal(reads, screens.Reads); // Windows is left alone while it switches
        Assert.Equal(new HdrScreen(One, HdrState.Off, Busy: true), service.Of(One));
        Assert.Equal(On(Two).State, service.Of(Two).State);
        screens.Now(Off(One), On(Two));
        hold.Set();
        await change.WaitAsync(Soon);
        // Exactly two changes: "switching", then the new state together with the other screen that is back as well.
        Assert.Equal([(new(One, HdrState.Off, Busy: true), new(Two, HdrState.On)), (new(One, HdrState.On), new(Two, HdrState.On))], shown);
    }

    [Fact]
    public async Task AScreenThatStaysAwayAfterASwitchIsToldAsUnknown()
    {
        var screens = new FakeScreens(Off(One), On(Two)) { Becomes = (s, _) => s with { State = HdrState.On } };
        var service = Service(screens);
        await service.ReadAsync();
        screens.Dark = [.. Enumerable.Repeat(new DisplayColors([On(One)]), 100)];
        Assert.Equal(HdrState.On, (await service.SetAsync(One, true).WaitAsync(Soon)).State);
        Assert.Equal(HdrState.Unknown, service.Of(Two).State);
    }

    [Fact]
    public async Task AReadFromBeforeTheSwitchNeverComesBackLater()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One)) { HoldRead = hold };
        var service = Service(screens);
        var old = service.ReadAsync();
        Assert.True(screens.ReadStarted.Wait(Soon));
        screens.HoldRead = null;
        await service.SetAsync(One, true).WaitAsync(Soon);
        hold.Set();
        await old.WaitAsync(Soon);
        Assert.Equal(HdrState.On, service.Of(One).State);
    }

    [Fact]
    public async Task ReadsAtTheSameTimeAreOneRead()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One)) { HoldRead = hold };
        var service = Service(screens);
        var reads = Enumerable.Range(0, 5).Select(_ => service.ReadAsync()).ToArray();
        hold.Set();
        await Task.WhenAll(reads).WaitAsync(Soon);
        Assert.Equal(1, screens.Reads);
        await service.ReadAsync();
        Assert.Equal(2, screens.Reads);
    }

    [Fact]
    public async Task ChangesInTheWindowsSettingsAreToldOnce()
    {
        var screens = new FakeScreens(Off(One));
        var service = Service(screens);
        var told = 0;
        service.Changed += () => told++;
        await service.ReadAsync();
        await service.ReadAsync();
        Assert.Equal(1, told);
        screens.Now(On(One));
        await service.ReadAsync();
        Assert.Equal(2, told);
    }

    [Fact]
    public async Task TheStateNamesEveryScreenOfTheListInItsOrder()
    {
        var screens = new FakeScreens(new DisplayColor(Two, HdrState.Blocked, HdrReason.Windows), On(One), new DisplayColor("4", HdrState.Mirrored), new DisplayColor("5", HdrState.Unsupported), new DisplayColor("6", HdrState.Blocked, HdrReason.Policy));
        var service = Service(screens);
        Assert.Null(service.State([One])); // not read yet: loading, not "unknown"
        await service.ReadAsync();
        Assert.Equal("""[{"id":"screen-1","state":"on"},{"id":"screen-2","state":"blocked","reason":"windows"},{"id":"3","state":"unknown"},{"id":"4","state":"mirrored"},{"id":"5","state":"unsupported"},{"id":"6","state":"blocked","reason":"policy"}]""",
            service.State([One, Two, "3", "4", "5", "6"])!.ToJsonString());
        Assert.Equal("[]", service.State([])!.ToJsonString());
        Assert.Equal("""{"id":"screen-1","state":"off","busy":true}""", new HdrScreen(One, HdrState.Off, Busy: true).ToJson().ToJsonString());
    }

    /// <summary>One line for the log when Windows changed the refresh rate with HDR; nothing for a rounding difference or a
    /// rate Windows does not tell.</summary>
    [Theory]
    [InlineData(143.97, 59.94, true, "refresh rate 144 Hz before, 59.9 Hz after switching on")]
    [InlineData(60, 60.5, false, "refresh rate 60 Hz before, 60.5 Hz after switching off")]
    [InlineData(60, 59.94, true, null)]
    [InlineData(0, 60, true, null)]
    [InlineData(60, 0, true, null)]
    public void AChangedRefreshRateIsWrittenDown(double before, double after, bool on, string? line) =>
        Assert.Equal(line, HdrService.RateChange(before, after, on));

    [Theory]
    [InlineData(Win32Code.NotSupported, HdrState.Unsupported)] // no driver that knows it
    [InlineData(Win32Code.AccessDenied, HdrState.Unknown)] // a remote session
    [InlineData(0, HdrState.Unknown)] // no active screen: asked again, never "off"
    public async Task WithoutAnyScreenTheErrorDecides(int error, HdrState state)
    {
        var screens = new FakeScreens { Dark = [] };
        var service = new HdrService(new NoScreens(error), _ => Task.CompletedTask, Soon);
        await service.ReadAsync();
        Assert.Equal(state, service.Of(One).State);
        var expected = error switch { Win32Code.NotSupported => HdrProblem.Unsupported, Win32Code.AccessDenied => HdrProblem.NotNow, _ => HdrProblem.NotThere };
        Assert.Equal(expected, await Refused(service.SetAsync(One, true)));
        Assert.Empty(screens.Sent);
    }

    private sealed class NoScreens(int error) : IDisplayColor
    {
        public DisplayColors Read() => new([], error);
        public int Set(string id, bool on) => throw new InvalidOperationException("nothing to switch");
    }

    /* ---------------- what stays known ---------------- */

    [Fact]
    public async Task AScreenWithoutHdrStaysOneWhileWindowsDoesNotSay()
    {
        var screens = new FakeScreens(On(One), new DisplayColor(Two, HdrState.Unsupported));
        var service = Service(screens);
        await service.ReadAsync();
        foreach (var silent in new DisplayColor[][] { [], [new(One, HdrState.Unknown), new(Two, HdrState.Unknown)] })
        {
            screens.Now(silent);
            await service.ReadAsync();
            Assert.Equal((HdrState.Unknown, HdrState.Unsupported), (service.Of(One).State, service.Of(Two).State));
        }
        // Also for the list nobody has an answer for; and only as long as Windows says nothing else.
        Assert.Equal("""[{"id":"screen-1","state":"unknown"},{"id":"screen-2","state":"unsupported"}]""", service.Unreadable([One, Two]).ToJsonString());
        screens.Now(On(One), Off(Two)); // HDR switched on in the screen's own menu
        await service.ReadAsync();
        screens.Now();
        await service.ReadAsync();
        Assert.Equal(HdrState.Unknown, service.Of(Two).State);
    }

    [Fact]
    public async Task ATapIsAskedOnceMoreRightBeforeItIsSent()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One), Off(Two)) { HoldSet = hold };
        var service = Service(screens);
        var running = service.SetAsync(One, true);
        Assert.True(screens.SetStarted.Wait(Soon));
        var allowed = true;
        var waiting = service.SetAsync(Two, true, () => { if (!allowed) throw new UnauthorizedAccessException("not any more"); });
        allowed = false;
        hold.Set();
        await running.WaitAsync(Soon);
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => waiting.WaitAsync(Soon));
        Assert.Equal([(One, true)], screens.Sent);
        Assert.Equal(new HdrScreen(Two, HdrState.Off), service.Of(Two));
        allowed = true;
        Assert.Equal(HdrState.On, (await service.SetAsync(Two, true, () => Assert.True(allowed)).WaitAsync(Soon)).State);
    }

    /* ---------------- sleep, quitting ---------------- */

    [Fact]
    public async Task ATapThatWaitsDoesNotSwitchAfterTheSleep()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One), Off(Two)) { HoldSet = hold };
        var service = Service(screens);
        var running = service.SetAsync(One, true);
        Assert.True(screens.SetStarted.Wait(Soon));
        var waiting = service.SetAsync(Two, true);
        service.DropWaiting(); // the PC goes to sleep
        var after = service.SetAsync(Two, false); // a new tap after waking up counts
        hold.Set();
        Assert.Equal(HdrProblem.NotSwitched, await Refused(waiting));
        Assert.Equal(HdrState.On, (await running.WaitAsync(Soon)).State);
        Assert.Equal(HdrState.Off, (await after.WaitAsync(Soon)).State);
        Assert.Equal([(One, true)], screens.Sent);
    }

    [Fact]
    public async Task AfterQuittingNothingIsSwitchedAndNothingIsToldAnyMore()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One), Off(Two)) { HoldSet = hold };
        var service = Service(screens);
        var running = service.SetAsync(One, true);
        Assert.True(screens.SetStarted.Wait(Soon));
        var waiting = service.SetAsync(Two, true);
        var told = 0;
        service.End();
        service.Changed += () => told++;
        hold.Set();
        Assert.Equal(HdrProblem.NotSwitched, await Refused(waiting));
        Assert.Equal(HdrProblem.NotSwitched, await Refused(service.SetAsync(Two, true)));
        await running.WaitAsync(Soon);
        Assert.Equal([(One, true)], screens.Sent); // what the person chose stays: nothing is given back
        Assert.Equal(0, told);
    }

    [Fact]
    public async Task ASwitchThatHasNotReachedWindowsYetEndsWithTheApp()
    {
        using var hold = new ManualResetEventSlim();
        var screens = new FakeScreens(Off(One)) { HoldRead = hold };
        var service = Service(screens);
        var change = service.SetAsync(One, true);
        Assert.True(screens.ReadStarted.Wait(Soon)); // it looks at the screen before it switches
        service.End();
        hold.Set();
        Assert.Equal(HdrProblem.NotSwitched, await Refused(change));
        Assert.Empty(screens.Sent);
    }

    private static async Task Eventually(Func<bool> done)
    {
        for (var i = 0; i < 400 && !done(); i++) await Task.Delay(25);
        Assert.True(done());
    }
}

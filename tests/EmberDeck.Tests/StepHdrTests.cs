using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>The shortcut step "HDR": one screen or all, on, off or the other way, and what it says when it cannot. The screens are
/// fakes in memory; no real one is asked or switched.</summary>
public sealed class StepHdrTests
{
    private static readonly TimeSpan Soon = TimeSpan.FromSeconds(20);
    // Two screens of one model, as Windows names them, and one of another; invented.
    private const string Left = @"\\?\DISPLAY#ABC1234#5&1111&0&UID1#{x}", Twin = @"\\?\DISPLAY#ABC1234#5&2222&0&UID2#{x}", Deck = @"\\?\DISPLAY#DEF5678#5&3333&0&UID3#{x}";

    private sealed class FakeScreens(params DisplayColor[] screens) : IDisplayColor
    {
        private DisplayColor[] _now = screens;
        public readonly List<(string Id, bool On)> Sent = [];
        /// <summary>Windows' error code instead of any screen.</summary>
        public int Silent;
        /// <summary>The screen that does not follow.</summary>
        public string? Stubborn;
        /// <summary>Holds a switch or a read until the test lets go.</summary>
        public ManualResetEventSlim? HoldSet, HoldRead;
        public readonly ManualResetEventSlim SetStarted = new();
        public DisplayColors Read()
        {
            if (HoldRead is { } hold) Assert.True(hold.Wait(Soon));
            return Silent != 0 ? new DisplayColors([], Silent) : new DisplayColors(_now);
        }
        public int Set(string id, bool on)
        {
            lock (Sent) Sent.Add((id, on));
            SetStarted.Set();
            if (HoldSet is { } hold) Assert.True(hold.Wait(Soon));
            if (id != Stubborn) _now = [.. _now.Select(s => s.Id == id ? s with { State = on ? HdrState.On : HdrState.Off, Reason = HdrReason.None } : s)];
            return Win32Code.Success;
        }
    }

    private static DisplayColor Screen(string id, string state) => state switch
    {
        "on" => new(id, HdrState.On), "off" => new(id, HdrState.Off), "without" => new(id, HdrState.Unsupported), "mirrored" => new(id, HdrState.Mirrored),
        "held" => new(id, HdrState.Blocked, HdrReason.Windows), "policy" => new(id, HdrState.Blocked, HdrReason.Policy), "unknown" => new(id, HdrState.Unknown),
        _ => throw new ArgumentException(state),
    };
    private static FakeScreens Desk(string states) => new([.. states.Split(' ', StringSplitOptions.RemoveEmptyEntries).Zip([Left, Twin, Deck], (state, id) => Screen(id, state))]);
    private static HdrService Service(FakeScreens screens) => new(screens, _ => Task.CompletedTask, Soon);
    private static StepHdr Step(FakeScreens screens) => new(Service(screens), Soon);
    private static Task Set(StepHdr step, string monitor, string value, Action? still = null, CancellationToken cancel = default) => step.SetAsync(monitor, value, still ?? (() => { }), cancel).WaitAsync(Soon, CancellationToken.None);
    /// <summary>What was switched: "left+" on, "twin-" off.</summary>
    private static string Did(FakeScreens screens) => string.Join(' ', screens.Sent.Select(s => (s.Id == Left ? "left" : s.Id == Twin ? "twin" : "deck") + (s.On ? "+" : "-")).Order(StringComparer.Ordinal));

    /* ---------------- all screens ---------------- */

    [Theory]
    // The other way: only when every screen that can is on, all go off; otherwise all go on.
    [InlineData("toggle", "on on on", "deck- left- twin-")]
    [InlineData("toggle", "on off on", "twin+")]
    [InlineData("toggle", "off off on", "left+ twin+")]
    [InlineData("toggle", "off off off", "deck+ left+ twin+")]
    // What cannot is passed over and does not count for the direction.
    [InlineData("toggle", "on on without", "left- twin-")]
    [InlineData("toggle", "on without unknown", "left-")]
    [InlineData("toggle", "off mirrored policy", "left+")]
    // Held back by Windows (on battery): its switch stands on "on", so it goes off with the others but never on.
    [InlineData("toggle", "on held without", "left- twin-")]
    [InlineData("toggle", "off held without", "left+")]
    [InlineData("toggle", "held", "left-")]
    [InlineData("on", "off on without", "left+")]
    [InlineData("on", "off held unknown", "left+")]
    [InlineData("on", "on on without", "")]
    [InlineData("off", "off on without", "twin-")]
    [InlineData("off", "held on policy", "left- twin-")]
    [InlineData("off", "off without without", "")]
    public async Task All_screens_that_can_are_switched(string value, string states, string switched)
    {
        var screens = Desk(states);
        await Step(screens).CheckAsync("all", value).WaitAsync(Soon);
        Assert.Empty(screens.Sent);
        await Set(Step(screens), "all", value);
        Assert.Equal(switched, Did(screens));
    }

    [Theory]
    [InlineData("on", "without without without", "Kein Bildschirm kann HDR.")]
    [InlineData("toggle", "without", "Kein Bildschirm kann HDR.")]
    [InlineData("off", "", "Kein Bildschirm kann HDR.")]
    // Another reason than "cannot" helps more.
    [InlineData("toggle", "without policy", "HDR ist auf diesem PC gesperrt.")]
    [InlineData("off", "mirrored mirrored", "HDR geht nicht, solange zwei Bildschirme dasselbe Bild zeigen.")]
    [InlineData("on", "without unknown", "Windows sagt gerade nicht, ob HDR an ist. Versuch es gleich noch einmal.")]
    [InlineData("on", "held without", "Windows lässt HDR gerade nicht zu, zum Beispiel im Akkubetrieb.")]
    public async Task When_none_can_the_step_says_why_before_anything_runs(string value, string states, string reason)
    {
        var screens = Desk(states);
        Assert.Equal(reason, (await Assert.ThrowsAnyAsync<InvalidOperationException>(() => Step(screens).CheckAsync("all", value).WaitAsync(Soon))).Message);
        Assert.Equal(reason, (await Assert.ThrowsAnyAsync<InvalidOperationException>(() => Set(Step(screens), "all", value))).Message);
        Assert.Empty(screens.Sent);
        Assert.Contains("\"" + reason + "\":", Repository.Read("src/ui/src/locales/en-host.ts"));
    }

    [Fact]
    public async Task One_that_does_not_follow_keeps_no_other_from_it_and_is_told()
    {
        var screens = Desk("off off off");
        screens.Stubborn = Left;
        Assert.Equal(HdrProblem.NotSwitched, (await Assert.ThrowsAsync<HdrException>(() => Set(Step(screens), "all", "on"))).Problem);
        Assert.Equal("deck+ left+ twin+", Did(screens));
    }

    /* ---------------- one screen ---------------- */

    [Theory]
    [InlineData("on", "off on", "left+")]
    [InlineData("off", "on on", "left-")]
    [InlineData("on", "on off", "")]
    [InlineData("toggle", "off on", "left+")]
    [InlineData("toggle", "on on", "left-")]
    [InlineData("toggle", "held on", "left-")]
    public async Task One_screen_is_switched_and_no_other(string value, string states, string switched)
    {
        var screens = Desk(states);
        await Step(screens).CheckAsync(Left, value).WaitAsync(Soon);
        await Set(Step(screens), Left, value);
        Assert.Equal(switched, Did(screens));
    }

    [Theory]
    [InlineData("on", "without off", HdrProblem.Unsupported)]
    [InlineData("toggle", "policy off", HdrProblem.Policy)]
    [InlineData("toggle", "mirrored off", HdrProblem.Mirrored)]
    [InlineData("on", "held off", HdrProblem.Windows)]
    [InlineData("toggle", "unknown off", HdrProblem.Unreadable)]
    public async Task One_screen_that_cannot_says_why(string value, string states, HdrProblem problem)
    {
        var screens = Desk(states);
        Assert.Equal(problem, (await Assert.ThrowsAsync<HdrException>(() => Step(screens).CheckAsync(Left, value).WaitAsync(Soon))).Problem);
        Assert.Equal(problem, (await Assert.ThrowsAsync<HdrException>(() => Set(Step(screens), Left, value))).Problem);
        Assert.Empty(screens.Sent);
    }

    [Theory]
    [InlineData("on")]
    [InlineData("off")]
    [InlineData("toggle")]
    public async Task A_saved_screen_that_is_not_there_fails_and_no_other_is_switched_not_even_its_twin(string value)
    {
        // The left one is off; the only screen of its model that Windows names is the other one.
        var screens = new FakeScreens(Screen(Twin, "off"), Screen(Deck, "on"));
        Assert.Equal(StepHdr.NotThere, (await Assert.ThrowsAsync<InvalidOperationException>(() => Step(screens).CheckAsync(Left, value).WaitAsync(Soon))).Message);
        Assert.Equal(StepHdr.NotThere, (await Assert.ThrowsAsync<InvalidOperationException>(() => Set(Step(screens), Left, value))).Message);
        Assert.Empty(screens.Sent);
        Assert.Contains("\"" + StepHdr.NotThere + "\":", Repository.Read("src/ui/src/locales/en-host.ts"));
    }

    /* ---------------- waiting ---------------- */

    [Fact]
    public async Task Windows_that_names_no_screen_or_does_not_answer_is_said()
    {
        var screens = Desk("off off");
        screens.Silent = Win32Code.AccessDenied;
        foreach (var monitor in new[] { "all", Left })
            Assert.Equal(HdrProblem.NotNow, (await Assert.ThrowsAsync<HdrException>(() => Step(screens).CheckAsync(monitor, "on").WaitAsync(Soon))).Problem);
        using var hold = new ManualResetEventSlim();
        screens.HoldRead = hold;
        var step = new StepHdr(Service(screens), TimeSpan.FromMilliseconds(30));
        Assert.Equal(HdrProblem.NoAnswer, (await Assert.ThrowsAsync<HdrException>(() => step.CheckAsync("all", "on").WaitAsync(Soon))).Problem);
        Assert.Equal(HdrProblem.NoAnswer, (await Assert.ThrowsAsync<HdrException>(() => Set(step, "all", "on"))).Problem);
        hold.Set();
        Assert.Empty(screens.Sent);
    }

    [Fact]
    public async Task Cancelled_ends_the_wait_and_what_still_waits_is_never_switched()
    {
        var screens = Desk("off off off");
        using var hold = new ManualResetEventSlim();
        screens.HoldSet = hold;
        using var cancel = new CancellationTokenSource();
        var service = Service(screens);
        var run = Set(new StepHdr(service, Soon), "all", "on", cancel: cancel.Token);
        Assert.True(screens.SetStarted.Wait(Soon));
        cancel.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => run);
        hold.Set();
        // The switches have their turn one after the other: once this one is done, the others were asked.
        await service.SetAsync(Deck, false).WaitAsync(Soon);
        await service.SetAsync(Left, false).WaitAsync(Soon);
        Assert.Single(screens.Sent, s => s.On);
    }

    [Fact]
    public async Task After_the_pc_slept_no_other_screen_is_switched()
    {
        var screens = Desk("off off off");
        using var hold = new ManualResetEventSlim();
        screens.HoldSet = hold;
        var service = Service(screens);
        var run = Set(new StepHdr(service, Soon), "all", "on");
        Assert.True(screens.SetStarted.Wait(Soon));
        service.DropWaiting(); // as MainWindow does on suspend
        hold.Set();
        Assert.Equal(HdrProblem.NotSwitched, (await Assert.ThrowsAsync<HdrException>(() => run)).Problem);
        Assert.Single(screens.Sent);
    }

    [Theory]
    [InlineData(true, "Der PC ist gesperrt.")]
    [InlineData(false, "Für dieses Gerät nicht freigegeben.")]
    public async Task A_devices_run_is_asked_again_before_every_single_screen(bool locks, string reason)
    {
        // The first screen takes its time; meanwhile Windows is locked, or the device loses its right.
        var screens = Desk("off off off");
        using var hold = new ManualResetEventSlim();
        screens.HoldSet = hold;
        bool locked = false, allowed = true;
        var store = Path.Combine(Path.GetTempPath(), "emberdeck-foreign-" + Guid.NewGuid().ToString("N") + ".json");
        var runner = new StepRunner(new StepActions(TestSteps.Services(hdr: Step(screens))), new ForeignSteps(store), (_, _, _) => throw new InvalidOperationException("asked on the PC"), () => locked);
        var run = runner.RunAsync(JsonNode.Parse("""{"id":"h","type":"hdr","target":"all","value":"toggle"}""")!, StepOrigin.Device, () => allowed);
        Assert.True(screens.SetStarted.Wait(Soon));
        if (locks) locked = true; else allowed = false;
        hold.Set();
        Assert.Equal(reason, Assert.Throws<RemoteRefused>((await run.WaitAsync(Soon)).ThrowIfFailed).Message);
        Assert.Single(screens.Sent);
    }

    [Fact]
    public void The_window_gives_the_step_the_switch_of_the_card()
    {
        // The same service, so a shortcut and a tap on the card never switch two screens at once, and a test build switches none.
        Assert.Contains("Hdr = new StepHdr(_hdr),", Repository.Read("src/EmberDeck/MainWindow.Steps.cs"));
        Assert.Contains("private readonly HdrService _hdr = new(WindowsDisplayColor.ForScreens(MaySwitchHdr()));", Repository.Read("src/EmberDeck/MainWindow.Hdr.cs"));
    }
}

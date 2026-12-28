using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The screens of the HDR card (HdrScreens): each with its place, its number and which one is the main one, in the
/// order they stand; never a last known state for a phone or tablet when Windows does not answer. Invented screens, no real one
/// is asked.</summary>
public sealed class HdrScreensTests
{
    private static MonitorInfo Screen(int number, int x, bool primary = false, int width = 2560, int height = 1440) =>
        new($"id-{number}", $@"\\.\DISPLAY{number}", primary, x, 0, width, height);
    private static readonly MonitorInfo Right = Screen(1, 0, primary: true), Left = Screen(2, -2560), Deck = Screen(3, 2560, width: 1280, height: 720);

    private sealed class Color(Func<DisplayColors> read) : IDisplayColor
    {
        public DisplayColors Read() => read();
        public int Set(string id, bool on) => throw new InvalidOperationException("No screen is switched here.");
    }
    private static HdrService Service(params DisplayColor[] screens) => new(new Color(() => new DisplayColors(screens)));
    private static HdrService Usual() => Service(new("id-1", HdrState.On), new("id-2", HdrState.Blocked, HdrReason.Policy), new("id-3", HdrState.Unsupported));
    private static string Lines(JsonArray? screens) => string.Join("\n", screens!.Select(s => s!.ToJsonString()));

    [Fact]
    public async Task EveryScreenSaysWhereItStandsAndWhichOneIsTheMainOne()
    {
        var hdr = Usual();
        await hdr.ReadAsync();
        // Left to right, EmberDeck's own last, whatever order Windows lists them in.
        Assert.Equal("""
            {"id":"id-2","state":"blocked","reason":"policy","place":"left","number":2}
            {"id":"id-1","state":"on","place":"right","number":1,"main":true}
            {"id":"id-3","state":"unsupported","place":"deck","number":3}
            """.ReplaceLineEndings("\n"), Lines(HdrScreens.View([Right, Left, Deck], Deck.Id, hdr.State)));
    }

    [Fact]
    public async Task TheOnlyScreenBesidesEmberDecksIsTheMainOneAndWithoutAVisibleDeckNoneIsEmberDecks()
    {
        var hdr = Usual();
        await hdr.ReadAsync();
        string[] Places(string? deck, params MonitorInfo[] monitors) => [.. HdrScreens.View(monitors, deck, hdr.State)!.Select(s => $"{s!["id"]} {s["place"]}")];
        Assert.Equal(["id-1 only", "id-3 deck"], Places(Deck.Id, Right, Deck));
        Assert.Equal(["id-1 left", "id-3 right"], Places(null, Right, Deck));
        Assert.Equal(["id-1 only"], Places(Right.Id, Right));
    }

    [Fact]
    public void NothingIsSaidBeforeTheFirstRead() => Assert.Null(HdrScreens.View([Right], null, Usual().State));

    [Fact]
    public void WithoutAnAnswerEveryScreenIsUnknownButStillNamed() =>
        Assert.Equal("""{"id":"id-1","state":"unknown","place":"only","number":1,"main":true}""", Lines(HdrScreens.View([Right], null, Usual().Unreadable)));

    [Fact]
    public async Task ADeviceGetsWhatWindowsSaysNow()
    {
        var state = HdrState.Off;
        var hdr = new HdrService(new Color(() => new DisplayColors([new("id-1", state)])));
        async Task<string> Asked() => (await HdrScreens.ReadAsync(hdr, [Right], null, TimeSpan.FromSeconds(20)))[0]!["state"]!.GetValue<string>();
        Assert.Equal("off", await Asked());
        state = HdrState.On;
        Assert.Equal("on", await Asked());
    }

    [Fact]
    public async Task ADeviceNeverGetsAnOldStateWhenWindowsDoesNotAnswer()
    {
        using var hold = new ManualResetEventSlim();
        var hanging = false;
        var hdr = new HdrService(new Color(() => { if (hanging) hold.Wait(TimeSpan.FromSeconds(20)); return new DisplayColors([new("id-1", HdrState.On)]); }));
        await hdr.ReadAsync();
        hanging = true;
        Assert.Equal("unknown", (await HdrScreens.ReadAsync(hdr, [Right], null, TimeSpan.FromMilliseconds(50)))[0]!["state"]!.GetValue<string>());
        hold.Set();
    }

    [Fact]
    public async Task AReadThatFailsIsNoState()
    {
        var hdr = new HdrService(new Color(() => throw new InvalidOperationException("broken")));
        Assert.Equal("unknown", (await HdrScreens.ReadAsync(hdr, [Right], null, TimeSpan.FromSeconds(20)))[0]!["state"]!.GetValue<string>());
    }

    /// <summary>Screens that stay in the switch until the test lets go.</summary>
    private sealed class Slow(params DisplayColor[] screens) : IDisplayColor
    {
        private DisplayColor[] _now = screens;
        public readonly ManualResetEventSlim Started = new(), Go = new();
        public DisplayColors Read() => new(_now);
        public int Set(string id, bool on)
        {
            Started.Set();
            Go.Wait(TimeSpan.FromSeconds(20));
            _now = [.. _now.Select(s => s.Id == id ? s with { State = on ? HdrState.On : HdrState.Off } : s)];
            return 0;
        }
    }
    private static (Slow, HdrService, HdrDesk) Dark(TimeSpan? limit = null)
    {
        var slow = new Slow(new("id-1", HdrState.Off), new("id-2", HdrState.On), new("id-3", HdrState.Unsupported));
        var hdr = new HdrService(slow, _ => Task.CompletedTask, limit);
        return (slow, hdr, new HdrDesk());
    }
    /// <summary>What the card is told: id, place and state of each screen in its order.</summary>
    private static string Card(HdrService hdr, HdrDesk desk) =>
        string.Join(", ", HdrScreens.View(desk.Monitors, desk.DeckId, hdr.State)!.Select(s => $"{s!["id"]} {s["place"]} {s["state"]}{(s["busy"] != null ? " busy" : "")}"));
    /// <summary>A look at the screens as the window takes one every 2 s, disturbed by nothing.</summary>
    private static string Look(HdrService hdr, HdrDesk desk, string? deck, params MonitorInfo[] monitors)
    {
        desk.Seen(monitors, deck, hdr.Calm, hdr.Calm);
        return Card(hdr, desk);
    }

    [Fact]
    public async Task WhileAScreenIsDarkEveryScreenKeepsItsPlace()
    {
        var (slow, hdr, desk) = Dark();
        await hdr.ReadAsync();
        Assert.Equal("id-2 left on, id-1 right off, id-3 deck unsupported", Look(hdr, desk, Deck.Id, Right, Left, Deck));
        var change = hdr.SetAsync("id-1", true);
        Assert.True(slow.Started.Wait(TimeSpan.FromSeconds(20)));
        const string dark = "id-2 left on, id-1 right off busy, id-3 deck unsupported";
        // Windows leaves the dark screen out, then all but EmberDeck's, then that one as well (nobody knows where it is).
        foreach (var (left, deck) in new[] { (new[] { Left, Deck }, (string?)Deck.Id), ([Deck], Deck.Id), ([Left], null), ([], null) })
            Assert.Equal(dark, Look(hdr, desk, deck, left));
        var before = hdr.Calm; // a list whose reading began while it was dark …
        slow.Go.Set();
        await change.WaitAsync(TimeSpan.FromSeconds(20));
        const string done = "id-2 left on, id-1 right on, id-3 deck unsupported";
        for (var i = 0; i < 20; i++) desk.Seen([Left], null, before, hdr.Calm); // … and ended afterwards says nothing either
        Assert.Equal(done, Card(hdr, desk));
        // One with every screen counts at once, also with one more.
        Assert.Equal("id-2 left on, id-4 middle unknown, id-1 right on, id-3 deck unsupported", Look(hdr, desk, Deck.Id, Right, Left, Deck, Screen(4, -1280)));
    }

    [Fact]
    public async Task AScreenThatGoesDarkOnlyAfterTheSwitchKeepsItsPlaceAsWell()
    {
        var (slow, hdr, desk) = Dark();
        await hdr.ReadAsync();
        // Nothing was switched yet: what is missing is gone, at once.
        Assert.Equal("id-1 only off, id-3 deck unsupported", Look(hdr, desk, Deck.Id, Right, Deck));
        Look(hdr, desk, Deck.Id, Right, Left, Deck);
        slow.Go.Set();
        await hdr.SetAsync("id-1", true).WaitAsync(TimeSpan.FromSeconds(20));
        const string all = "id-2 left on, id-1 right on, id-3 deck unsupported";
        Assert.Equal(all, Look(hdr, desk, Deck.Id, Right, Left, Deck)); // Windows still names every screen …
        Assert.Equal(all, Look(hdr, desk, Deck.Id, Left, Deck)); // … then the switched one is dark …
        Assert.Equal(all, Look(hdr, desk, Left.Id, Right, Left)); // … or EmberDeck's own, and Windows moved the deck …
        Assert.Equal(all, Look(hdr, desk, Left.Id, Right, Left, Deck)); // … where it stays for a moment.
        // Still missing after that: unplugged.
        Assert.Equal("id-2 only on, id-3 deck unsupported", Look(hdr, desk, Deck.Id, Left, Deck));
        Assert.Equal("id-2 left on, id-1 right on", Look(hdr, desk, null, Right, Left));
    }

    [Fact]
    public async Task ASwitchThatWasGivenUpNoLongerHoldsTheList()
    {
        var (slow, hdr, desk) = Dark(TimeSpan.FromMilliseconds(50));
        await hdr.ReadAsync();
        Look(hdr, desk, Deck.Id, Right, Left, Deck);
        await Assert.ThrowsAsync<HdrException>(() => hdr.SetAsync("id-1", true));
        for (var i = 0; i < HdrDesk.Settling; i++) Look(hdr, desk, Deck.Id, Left, Deck);
        Assert.Equal("id-2 only on, id-3 deck unsupported", Look(hdr, desk, Deck.Id, Left, Deck));
        slow.Go.Set();
    }

    [Fact]
    public async Task WithoutAnAnswerAScreenThatCannotStaysOne()
    {
        using var hold = new ManualResetEventSlim();
        var hanging = false;
        var hdr = new HdrService(new Color(() => { if (hanging) hold.Wait(TimeSpan.FromSeconds(20)); return new DisplayColors([new("id-1", HdrState.On), new("id-3", HdrState.Unsupported)]); }));
        await hdr.ReadAsync();
        hanging = true;
        Assert.Equal(["unknown", "unsupported"], (await HdrScreens.ReadAsync(hdr, [Right, Deck], Deck.Id, TimeSpan.FromMilliseconds(50))).Select(s => s!["state"]!.GetValue<string>()));
        hold.Set();
    }

    [Fact]
    public void ATestBuildNeverSwitchesARealScreen()
    {
        // The whole choice: a Debug build only with the word, a Release build always. The service is built with it.
        var window = Repository.Read("src/EmberDeck/MainWindow.Hdr.cs").ReplaceLineEndings("\n");
        Assert.Contains("""
            #if DEBUG
                private static bool MaySwitchHdr() => Environment.GetCommandLineArgs().Contains("--hdr-switch");
            #else
                private static bool MaySwitchHdr() => true;
            #endif
            """.ReplaceLineEndings("\n"), window);
        Assert.Contains("_hdr = new(WindowsDisplayColor.ForScreens(MaySwitchHdr()));", window);
        // Nothing that starts a host by itself passes the word. (The artifact check names it to keep it out of a release.)
        string[] folders = ["scripts", "src/ui/e2e", "src/ui/showcase", "tests"], own = ["Test-ReleaseArtifacts.ps1", "HdrScreensTests.cs"];
        var named = folders.SelectMany(folder => Directory.EnumerateFiles(Path.Combine(Repository.Root, folder), "*", SearchOption.AllDirectories))
            .Where(file => Path.GetExtension(file) is ".ps1" or ".psm1" or ".mjs" or ".js" or ".ts" or ".tsx" or ".cs" or ".json" && !file.Split('\\', '/').Any(part => part is "bin" or "obj" or "node_modules"))
            .Where(file => !own.Contains(Path.GetFileName(file)) && File.ReadAllText(file).Contains("hdr-switch", StringComparison.OrdinalIgnoreCase));
        Assert.Empty(named);
    }

    [Fact]
    public void TheWindowReadsItOnlyWhileACardShowsIt()
    {
        var window = Repository.Read("src/EmberDeck/MainWindow.Hdr.cs");
        Assert.Contains("if (!_closed && _demand.Active(\"hdr\") && ", window); // pushed
        Assert.Contains("if (!_demand.Active(\"hdr\")) return;", window); // read with the regular update
        // A device's picture on the PC asks by command, the PC controls get their own list.
        Assert.Contains("Arg.Flag(args, \"hdr\")\n        ? RemoteCommandTable.HdrDisplays(await HdrForDeviceAsync(),", Repository.Read("src/EmberDeck/MainWindow.PcControl.cs").ReplaceLineEndings("\n"));
        // Every list of the card goes through the desk that stands still while a screen is dark, with the count from before the read.
        Assert.Contains("HdrScreens.View(_hdrDesk.Monitors, _hdrDesk.DeckId, ", window);
        Assert.Contains("HdrScreens.ReadAsync(_hdr, _hdrDesk.Monitors, _hdrDesk.DeckId, ", window);
        Assert.Contains("var calm = _hdr.Calm;\n        var monitors = Try(\"monitors\", () => MonitorService.Read(), null);", Repository.Read("src/EmberDeck/MainWindow.Window.cs").ReplaceLineEndings("\n"));
        Assert.Contains("_hdrDesk.Seen(monitors, DeckScreenId(), calm, _hdr.Calm);", Repository.Read("src/EmberDeck/MainWindow.Window.cs"));
    }

    [Fact]
    public void TheWindowReadsItForTheCardAndForDevices()
    {
        // The parts behind these lines are tested above; without the lines the next regular update takes the pushed key away.
        Assert.Contains("await CollectHdrAsync(state);", Repository.Read("src/EmberDeck/MainWindow.Poll.cs"));
        Assert.Contains("{ \"display.hdr\", async args => await SetHdrAsync(args) }", Repository.Read("src/EmberDeck/MainWindow.Bridge.cs"));
        Assert.Contains("Hdr = HdrForDeviceAsync", Repository.Read("src/EmberDeck/MainWindow.Remote.cs"));
        Assert.Contains("SwitchHdr = SwitchHdrForDeviceAsync", Repository.Read("src/EmberDeck/MainWindow.Remote.cs"));
        // With the check that is asked once more right before Windows gets the tap (tested in HdrServiceTests).
        Assert.Contains("SwitchHdrForDeviceAsync(string id, bool on, Action still) => (await _hdr.SetAsync(id, on, still)).ToJson();", Repository.Read("src/EmberDeck/MainWindow.Hdr.cs"));
        Assert.Contains("hdr", DemandService.Topics);
    }
}

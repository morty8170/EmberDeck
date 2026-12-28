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
        Assert.Equal("""{"id":"id-1","state":"unknown","place":"only","number":1,"main":true}""", Lines(HdrScreens.View([Right], null, HdrScreens.Unreadable)));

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

    [Fact]
    public void TheWindowReadsItForTheCardAndForDevices()
    {
        // The parts behind these lines are tested above; without the lines the next regular update takes the pushed key away.
        Assert.Contains("await CollectHdrAsync(state);", Repository.Read("src/EmberDeck/MainWindow.Poll.cs"));
        Assert.Contains("{ \"display.hdr\", async args => await SetHdrAsync(args) }", Repository.Read("src/EmberDeck/MainWindow.Bridge.cs"));
        Assert.Contains("Hdr = HdrForDeviceAsync", Repository.Read("src/EmberDeck/MainWindow.Remote.cs"));
        Assert.Contains("hdr", DemandService.Topics);
    }
}

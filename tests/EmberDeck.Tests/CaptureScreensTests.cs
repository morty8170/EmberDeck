using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>Which screen is which: names by place, the main screen, keys that find their screen again.</summary>
public sealed class CaptureScreensTests
{
    private static readonly Dictionary<string, SavedScreen> None = [];
    private static MonitorInfo Screen(int number, int x, int y, int width = 1920, int height = 1080, bool primary = false, string? model = null) =>
        new($@"\\?\DISPLAY#{model ?? $"M{number:00}"}#5&{number}#{{x}}", $@"\\.\DISPLAY{number}", primary, x, y, width, height);
    private static string Said(IReadOnlyList<MonitorInfo> monitors, MonitorInfo? deck = null) =>
        string.Join(" ", CaptureScreens.Places(monitors, deck?.Id).Select(p => $"{p.Number}:{CaptureWords.Word(p.Place)}"));

    [Fact]
    public void One_screen_is_the_only_one_also_when_the_deck_is_on_it()
    {
        var one = Screen(1, 0, 0, primary: true);
        Assert.Equal("1:only", Said([one]));
        Assert.Equal("1:only", Said([one], one));
        Assert.Equal("", Said([]));
    }

    [Fact]
    public void The_decks_screen_has_a_name_of_its_own_and_stands_last()
    {
        MonitorInfo deck = Screen(1, -1540, 0, 1540, 720), main = Screen(2, 0, 0, 3440, 1440, true), side = Screen(3, 3440, 0);
        Assert.Equal("2:only 1:deck", Said([deck, main], deck));
        Assert.Equal("2:left 3:right 1:deck", Said([deck, side, main], deck));
        Assert.Equal("1:left 2:middle 3:right", Said([deck, side, main]));
    }

    [Fact]
    public void Two_screens_side_by_side_or_above_each_other()
    {
        Assert.Equal("2:left 1:right", Said([Screen(1, 0, 0), Screen(2, -1920, 0)]));
        Assert.Equal("2:top 1:bottom", Said([Screen(1, 0, 0), Screen(2, 0, -1080)]));
        // Measured in widths and heights: 1000 px to the right are less than half an ultrawide, 1000 px down nearly a whole one.
        Assert.Equal("1:top 2:bottom", Said([Screen(1, 0, 0, 3440, 1440), Screen(2, 760, 1440, 1920, 1080)]));
        // Exactly diagonal: side by side wins.
        Assert.Equal("1:left 2:right", Said([Screen(1, 0, 0), Screen(2, 1920, 1080)]));
    }

    [Fact]
    public void Three_screens_in_a_row_or_a_column()
    {
        Assert.Equal("3:left 1:middle 2:right", Said([Screen(1, 0, 0), Screen(2, 1920, 200), Screen(3, -1080, -300, 1080, 1920)]));
        Assert.Equal("1:top 2:middle 3:bottom", Said([Screen(1, 0, 0), Screen(2, 0, 1080), Screen(3, 0, 2160)]));
    }

    [Fact]
    public void Three_screens_in_an_L_are_numbered()
    {
        Assert.Equal("1:number 2:number 3:number", Said([Screen(3, 0, 1080), Screen(2, 1920, 0), Screen(1, 0, 0)]));
    }

    [Fact]
    public void Four_and_five_screens_are_numbered_as_Windows_does_with_the_deck_last()
    {
        var row = Enumerable.Range(1, 5).Select(i => Screen(i, i * 1920, 0)).ToArray();
        Assert.Equal("1:number 2:number 3:number 4:number 5:number", Said([row[4], row[2], row[0], row[1], row[3]]));
        Assert.Equal("1:number 3:number 4:number 5:number 2:deck", Said(row, row[1]));
        Assert.Equal("10:number", Said([Screen(10, 0, 0), .. row[..3]]).Split(' ')[^1]);
    }

    [Fact]
    public void Main_is_the_main_screen_unless_the_deck_is_there()
    {
        MonitorInfo main = Screen(1, 0, 0, primary: true), wide = Screen(2, 1920, 0, 3440, 1440), small = Screen(3, 5360, 0, 1280, 720);
        Assert.Equal(main, CaptureScreens.MainScreen([small, wide, main], null));
        Assert.Equal(main, CaptureScreens.MainScreen([small, wide, main], small.Id));
        Assert.Equal(wide, CaptureScreens.MainScreen([small, wide, main], main.Id));
        Assert.Equal(main, CaptureScreens.MainScreen([main], main.Id));
        Assert.Null(CaptureScreens.MainScreen([], null));
        // No screen is marked as main while Windows rearranges them.
        Assert.Equal(wide, CaptureScreens.MainScreen([small, wide], null));
        // Equally large: always the same one.
        MonitorInfo a = Screen(4, 0, 2000), b = Screen(5, 1920, 2000);
        Assert.Equal(a, CaptureScreens.MainScreen([b, main, a], main.Id));
    }

    [Fact]
    public void A_key_finds_its_screen_and_never_another_one()
    {
        MonitorInfo main = Screen(1, 0, 0, primary: true), side = Screen(2, 1920, 0);
        var saved = new Dictionary<string, SavedScreen> { ["00000000000000aa"] = new(side.Id, default), ["00000000000000bb"] = new(@"\\?\DISPLAY#GONE#1#{x}", default) };
        Assert.Equal(main, CaptureScreens.Of("screen:main", [main, side], null, saved));
        Assert.Equal(side, CaptureScreens.Of("screen:00000000000000aa", [main, side], null, saved));
        // Missing, unknown, not a screen: nothing, never the main screen instead.
        foreach (var key in new[] { "screen:00000000000000bb", "screen:00000000000000cc", "area", "clip:30", "screen:", "", null })
            Assert.Null(CaptureScreens.Of(key, [main, side], null, saved));
        Assert.Equal(["00000000000000bb"], CaptureScreens.Missing([main, side], saved));
        Assert.Equal(["00000000000000aa", "00000000000000bb"], CaptureScreens.Missing([main], saved));
    }

    [Fact]
    public void A_screen_on_another_port_is_found_again()
    {
        MonitorInfo now = Screen(7, 0, 0, model: "SAME01");
        var saved = new Dictionary<string, SavedScreen> { ["00000000000000aa"] = new(@"\\?\DISPLAY#SAME01#old#{x}", default) };
        Assert.Equal(now, CaptureScreens.Connected(saved, [now])["00000000000000aa"]);
    }

    [Fact]
    public void Two_equal_screens_are_never_mixed_up()
    {
        MonitorInfo a = Screen(1, 0, 0, model: "SAME01"), b = Screen(2, 1920, 0, model: "SAME01");
        var saved = new Dictionary<string, SavedScreen> { ["00000000000000aa"] = new(a.Id, default), ["00000000000000bb"] = new(b.Id, default) };
        Assert.Equal([a, b], CaptureScreens.Connected(saved, [a, b]).OrderBy(p => p.Key).Select(p => p.Value));
        // b is unplugged: its key must not take a, which has a key of its own.
        Assert.Equal(["00000000000000aa"], CaptureScreens.Connected(saved, [a]).Keys);
        // Both on new ports, only one there: nobody knows which.
        Assert.Empty(CaptureScreens.Connected(saved, [Screen(3, 0, 0, model: "SAME01")]));
    }

    [Fact]
    public void The_view_names_every_connected_screen_once()
    {
        MonitorInfo deck = Screen(1, 0, 0, 1540, 720, primary: true), left = Screen(2, 1540, 0), right = Screen(3, 3460, 0, 3440, 1440);
        var saved = new Dictionary<string, SavedScreen> { ["00000000000000aa"] = new(right.Id, default), ["00000000000000bb"] = new("gone", default) };
        Assert.Equal(
        [
            new CaptureScreen(left.Id, CapturePlace.Left, 2, null, false),
            new CaptureScreen(right.Id, CapturePlace.Right, 3, "00000000000000aa", true),
            new CaptureScreen(deck.Id, CapturePlace.Deck, 1, null, false),
        ], CaptureScreens.View([deck, right, left], deck.Id, saved));
    }

    [Fact]
    public void Clips_take_the_chosen_screen_else_the_games_else_the_main_one()
    {
        MonitorInfo deck = Screen(1, 0, 0, 1540, 720), main = Screen(2, 1540, 0, primary: true), side = Screen(3, 3460, 0);
        MonitorInfo[] all = [deck, main, side];
        var saved = new Dictionary<string, SavedScreen> { ["00000000000000aa"] = new(side.Id, default), ["00000000000000bb"] = new("gone", default), ["00000000000000cc"] = new(deck.Id, default) };
        MonitorInfo? Take(string chosen, string? game, string? deckId = null) => CaptureScreens.ForClips(chosen, game, all, deckId ?? deck.Id, saved);
        Assert.Equal(main, Take("auto", null));
        Assert.Equal(side, Take("auto", side.Id));
        Assert.Equal(main, Take("auto", "unknown"));
        Assert.Equal(side, Take("00000000000000aa", main.Id));
        // Never replaced: a chosen screen that is missing stays missing.
        Assert.Null(Take("00000000000000bb", main.Id));
        // Never EmberDeck's own, neither by a game nor by an old choice …
        Assert.Equal(main, Take("auto", deck.Id));
        Assert.Null(Take("00000000000000cc", null));
        // … unless it is the only one.
        Assert.Equal(deck, CaptureScreens.ForClips("auto", null, [deck], deck.Id, None));
        Assert.Equal(deck, CaptureScreens.ForClips("00000000000000cc", null, [deck], deck.Id, saved));
        Assert.Null(CaptureScreens.ForClips("auto", null, [], null, None));
    }
}

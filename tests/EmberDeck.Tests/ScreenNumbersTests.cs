using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>The number of a screen as Windows' own settings show it (ScreenNumbers): the place of its path in the display configuration, never a
/// mixture with the numbers of the device names. Invented screens; the real ones are only read.</summary>
public sealed class ScreenNumbersTests
{
    private static DisplayEnd End(uint id, uint adapter = 1) => new(adapter, 0, id);
    private static MonitorInfo Screen(string device) => new("id-" + device, device, false, 0, 0, 1920, 1080);

    private sealed class Windows(params (DisplayEnd Source, DisplayEnd Target, string Name)[] paths) : IDisplayConfig
    {
        public int Error, Changing;
        public int Paths(out DisplayPath[] read)
        {
            read = [];
            if (Changing-- > 0) return Win32Code.InsufficientBuffer;
            if (Error == 0) read = [.. paths.Select(p => new DisplayPath(p.Source, p.Target, 60))];
            return Error;
        }
        public int SourceName(DisplayEnd source, out string name) { name = paths.FirstOrDefault(p => p.Source == source).Name ?? ""; return name.Length > 0 ? 0 : Win32Code.GeneralFailure; }
        public int TargetName(DisplayEnd target, out string path) => throw new InvalidOperationException();
        public int NewColor(DisplayEnd target, out uint bits, out uint mode) => throw new InvalidOperationException();
        public int OldColor(DisplayEnd target, out uint bits) => throw new InvalidOperationException();
        public int SetHdr(DisplayEnd target, bool on) => throw new InvalidOperationException("No screen is switched here.");
        public int SetAdvancedColor(DisplayEnd target, bool on) => throw new InvalidOperationException("No screen is switched here.");
    }
    private static int[] Numbers(IDisplayConfig windows, params string[] devices) => [.. ScreenNumbers.With([.. devices.Select(Screen)], windows).Select(m => m.Number)];

    [Fact]
    public void The_first_path_is_monitor_1_whatever_the_device_is_called()
    {
        // As with a graphics card whose outputs are 4 and 2: Windows shows 1 and 2.
        var windows = new Windows((End(3), End(30), @"\\.\DISPLAY4"), (End(1), End(10), @"\\.\DISPLAY2"));
        Assert.Equal([2, 1], Numbers(windows, @"\\.\DISPLAY2", @"\\.\DISPLAY4"));
        // The large one is switched off: Windows counts the one that is left anew.
        Assert.Equal([1], Numbers(new Windows((End(1), End(10), @"\\.\DISPLAY2")), @"\\.\DISPLAY2"));
        // Two graphics cards number their pictures each from 0.
        Assert.Equal([1, 2], Numbers(new Windows((End(0, 1), End(10, 1), @"\\.\DISPLAY1"), (End(0, 2), End(10, 2), @"\\.\DISPLAY5")), @"\\.\DISPLAY1", @"\\.\DISPLAY5"));
    }

    [Fact]
    public void Two_screens_with_the_same_picture_count_both_and_the_picture_has_the_first_number()
    {
        // Windows' settings show such a pair as "1|2", the next one is 3.
        var windows = new Windows((End(0), End(10), @"\\.\DISPLAY1"), (End(0), End(11), @"\\.\DISPLAY1"), (End(1), End(12), @"\\.\DISPLAY2"));
        Assert.Equal([1, 3], Numbers(windows, @"\\.\DISPLAY1", @"\\.\DISPLAY2"));
    }

    [Fact]
    public void Without_an_answer_it_is_the_number_of_the_name_for_all_of_them()
    {
        var windows = new Windows((End(0), End(10), @"\\.\DISPLAY3"));
        Assert.Equal([4, 2], Numbers(new Windows { Error = Win32Code.NotSupported }, @"\\.\DISPLAY4", @"\\.\DISPLAY2"));
        // One of them is not among the paths (it has just come): both kinds of numbers together could say the same one twice.
        Assert.Equal([1, 3], Numbers(windows, @"\\.\DISPLAY1", @"\\.\DISPLAY3"));
        Assert.Equal([1], Numbers(new Windows((End(0), End(10), @"\\.\DISPLAY3")) { Changing = 3 }, @"\\.\DISPLAY3")); // asked again while the screens change
        Assert.Equal([0], Numbers(new Windows(), "Testmonitor"));
        Assert.Equal((12, 0, 0), (ScreenNumbers.Of(@"\\.\DISPLAY12"), ScreenNumbers.Of(""), ScreenNumbers.Of(@"\\.\DISPLAY")));
    }

    /// <summary>Windows' list of screens has both, its paths only one for a look (a screen is dark after a switch of HDR, or just going off or on). With
    /// the numbers of the device names "Monitor 1" was another screen for two seconds, and a tap would have switched that one.</summary>
    [Fact]
    public void While_a_path_is_missing_every_known_screen_keeps_its_number_and_its_place()
    {
        MonitorInfo big = Screen(@"\\.\DISPLAY1") with { Primary = true }, panel = Screen(@"\\.\DISPLAY2") with { X = 1920 };
        MonitorInfo[] screens = [big, panel];
        Dictionary<string, int> last = [];
        string Look(IDisplayConfig windows, params MonitorInfo[] now) => string.Join(" ", CaptureScreens.Places(ScreenNumbers.With(now, windows, last)).Select(p => $"{p.Number}={(p.Monitor.Id == big.Id ? "big" : p.Monitor.Id == panel.Id ? "panel" : "new")}"));
        Windows both = new((End(1), End(10), @"\\.\DISPLAY2"), (End(0), End(11), @"\\.\DISPLAY1")), one = new((End(1), End(10), @"\\.\DISPLAY2"));
        // Nothing known yet: the numbers of the names, for all of them.
        Assert.Equal("1=big 2=panel", Look(one, screens));
        Assert.Equal("1=panel 2=big", Look(both, screens));
        foreach (var bad in new[] { one, new Windows((End(0), End(11), @"\\.\DISPLAY1")), new Windows(), new Windows { Error = Win32Code.NotSupported } }) Assert.Equal("1=panel 2=big", Look(bad, screens));
        // One that nobody has a number for yet takes none of theirs.
        Assert.Equal("1=panel 2=big 3=new", Look(one, [.. screens, Screen(@"\\.\DISPLAY3")]));
        // A whole answer counts at once: the big one is gone, and Windows counts anew.
        Assert.Equal("1=panel", Look(one, panel));
        Assert.Equal("1=big", Look(new Windows((End(0), End(11), @"\\.\DISPLAY1")), big));
    }

    /// <summary>The deck fills the main screen and two others are equally large: which one stands in for it does not change for a look either.</summary>
    [Fact]
    public void The_stand_in_for_the_main_screen_stays_the_same_as_well()
    {
        MonitorInfo[] screens = [Screen(@"\\.\DISPLAY3") with { Id = "deck", Primary = true }, Screen(@"\\.\DISPLAY1") with { Id = "one" }, Screen(@"\\.\DISPLAY2") with { Id = "two", X = 1920 }];
        Dictionary<string, int> last = [];
        string Main(params string[] devices) => CaptureScreens.MainScreen(ScreenNumbers.With(screens, new Windows([.. devices.Select((name, i) => (End((uint)i), End((uint)i + 10), name))]), last), "deck")!.Id;
        Assert.Equal("two", Main(@"\\.\DISPLAY3", @"\\.\DISPLAY2", @"\\.\DISPLAY1"));
        Assert.Equal("two", Main(@"\\.\DISPLAY3", @"\\.\DISPLAY2"));
    }

    /// <summary>Read only: every connected screen has a number of its own. (A build machine without a screen may have one without any.)</summary>
    [Fact]
    public void The_screens_of_this_pc_have_different_numbers()
    {
        var numbers = MonitorService.Read().Select(m => m.Number).Where(number => number != 0).ToArray();
        Assert.Equal(numbers.Length, numbers.Distinct().Count());
        Assert.All(numbers, number => Assert.InRange(number, 1, 64));
    }
}

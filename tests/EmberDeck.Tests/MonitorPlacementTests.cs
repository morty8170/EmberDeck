using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Full screen means: the window covers exactly the panel. A window that WPF resized after a scaling change
/// (WM_DPICHANGED) no longer does and is put back.</summary>
public sealed class MonitorPlacementTests
{
    private static readonly MonitorInfo Portrait = new("panel", @"\\.\DISPLAY2", false, 2560, 0, 1080, 1920, 1.25, true);

    [Fact]
    public void ExactBoundsCount_OnePixelTolerated() =>
        Assert.True(MonitorService.Covers(2560, 0, 3640, 1920, Portrait) && MonitorService.Covers(2561, 0, 3640, 1921, Portrait));

    [Fact]
    public void GivingUpLastsOnlyUntilTheMonitorsChange()
    {
        var main = new MonitorInfo("main", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440);
        var before = MonitorService.Layout([main, Portrait]);
        Assert.Equal(before, MonitorService.Layout([main, Portrait]));                                   // same layout: no new attempt
        Assert.NotEqual(before, MonitorService.Layout([main, Portrait with { Scale = 1 }]));              // scaling changed
        Assert.NotEqual(before, MonitorService.Layout([main, Portrait with { Width = 1920, Height = 1080 }])); // rotated
        Assert.NotEqual(before, MonitorService.Layout([main]));                                           // unplugged
        // OLED protection stays through a display change that moved nothing (HDR on another screen, colours, refresh rate).
        Assert.True(OledService.Outlasts(before, [main, Portrait]));
        Assert.False(OledService.Outlasts(before, [main]));
        Assert.False(OledService.Outlasts(before, [main, Portrait with { Scale = 1 }]));
        Assert.False(OledService.Outlasts(null, [main, Portrait]));
    }

    [Theory]
    [InlineData(2560, 0, 3910, 2400)] // resized by 125 % after the move: sticks out on the right and at the bottom
    [InlineData(2560, 0, 3424, 1536)] // shrunk by 80 %: a dark strip on two sides
    [InlineData(0, 0, 1080, 1920)]    // still on the main monitor
    public void AnyOtherRectangleIsPutBack(int left, int top, int right, int bottom) =>
        Assert.False(MonitorService.Covers(left, top, right, bottom, Portrait));
}

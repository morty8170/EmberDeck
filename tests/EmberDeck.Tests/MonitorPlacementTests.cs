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

    [Theory]
    [InlineData(2560, 0, 3910, 2400)] // resized by 125 % after the move: sticks out on the right and at the bottom
    [InlineData(2560, 0, 3424, 1536)] // shrunk by 80 %: a dark strip on two sides
    [InlineData(0, 0, 1080, 1920)]    // still on the main monitor
    public void AnyOtherRectangleIsPutBack(int left, int top, int right, int bottom) =>
        Assert.False(MonitorService.Covers(left, top, right, bottom, Portrait));
}

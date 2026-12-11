using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class TouchCursorTests
{
    [Theory]
    [InlineData(0xFF515780UL, true)]  // touch (MI_WP_SIGNATURE with the touch bit)
    [InlineData(0xFF515700UL, true)]  // pen
    [InlineData(0UL, false)]          // real mouse
    [InlineData(0x12345678UL, false)] // other software marker
    public void RecognisesTouchPromotedMouseInput(ulong extraInfo, bool expected) =>
        Assert.Equal(expected, TouchCursorGuard.IsPenOrTouch((nuint)extraInfo));

    [Theory]
    [InlineData(true, true, 10, 10, true)]    // touch on the dashboard: dropped, the cursor stays put
    [InlineData(true, true, 10, 20, false)]   // touch on another window: Windows handles it (restore afterwards)
    [InlineData(true, false, 10, 10, false)]  // real mouse is never dropped
    [InlineData(false, true, 10, 10, false)]  // setting off
    [InlineData(true, true, 0, 0, false)]     // dashboard window not known yet
    public void DropsOnlyTouchOnTheDashboard(bool enabled, bool touch, long dashboard, long root, bool expected) =>
        Assert.Equal(expected, TouchCursorGuard.Swallows(enabled, touch, new IntPtr(dashboard), new IntPtr(root)));

    [Theory]
    [InlineData("""{"settings":{}}""", true)]
    [InlineData("""{"settings":{"keepCursor":false}}""", false)]
    [InlineData("""{"settings":{"keepCursor":true}}""", true)]
    [InlineData("""{"settings":{"keepCursor":"nein"}}""", true)]
    public void KeepsTheCursorUnlessSwitchedOff(string json, bool expected) =>
        Assert.Equal(expected, ProfileStore.KeepCursor(JsonNode.Parse(json)));
}

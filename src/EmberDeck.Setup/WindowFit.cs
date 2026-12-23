using System;
using System.Windows;

namespace EmberDeck.Setup;

/// <summary>
/// Size and place of the setup window on its screen: 780 × 540 units, or as much of it as the area beside the taskbar has
/// (an 800 × 480 panel, 1920 × 1080 at 200 %). Pure, in screen pixels.
/// </summary>
public static class WindowFit
{
    public const double Width = 780, Height = 540;

    /// <param name="area">The working area of the window's screen.</param>
    /// <param name="scale">The screen's scale (1.5 for 150 %).</param>
    /// <param name="current">The window now: its centre is kept as far as the area allows.</param>
    public static Int32Rect Place(Int32Rect area, double scale, Int32Rect current)
    {
        var width = Math.Min((int)Math.Round(Width * scale), area.Width);
        var height = Math.Min((int)Math.Round(Height * scale), area.Height);
        var x = current.X + (current.Width - width) / 2;
        var y = current.Y + (current.Height - height) / 2;
        return new Int32Rect(
            Math.Max(area.X, Math.Min(x, area.X + area.Width - width)),
            Math.Max(area.Y, Math.Min(y, area.Y + area.Height - height)), width, height);
    }
}

// The pictures on the tiles of "Wie möchtest du EmberDeck nutzen?": where the dashboard is. The same drawing with the same
// numbers as on the cards of the app's first-run step (src/ui/src/onboarding/SetupArt.tsx, UsageArt); its shades are the
// Art… styles in App.xaml. Decoration only: the words beside a picture say the same, and screen readers do not meet it.
using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace EmberDeck.Setup;

internal sealed class SetupArt
{
    /// <summary>A dashboard as cards (column, row, columns, rows): turned in 12 × 6 cells, upright in 6 × 12.</summary>
    private static readonly int[][] Turned = { new[] { 0, 0, 5, 3 }, new[] { 5, 0, 3, 3 }, new[] { 8, 0, 4, 6 }, new[] { 0, 3, 8, 3 } };
    private static readonly int[][] Upright = { new[] { 0, 0, 6, 3 }, new[] { 0, 3, 3, 3 }, new[] { 3, 3, 3, 3 }, new[] { 0, 6, 6, 4 }, new[] { 0, 10, 3, 2 }, new[] { 3, 10, 3, 2 } };
    /// <summary>The ground everything stands on, and where the picture begins (above it the app's box is empty).</summary>
    private const double Ground = 112, Top = 22;

    private readonly GeometryGroup _outline = new(), _calm = new(), _lit = new(), _first = new(), _mark = new();

    /// <summary>The picture of a choice ("panel", "devices" or "both"), 240 × 92.</summary>
    public static Canvas Draw(string usage, FrameworkElement owner)
    {
        var art = new SetupArt();
        switch (usage)
        {
            case "panel": art.Pc(14, 118); art.Panel(146, 80); break;
            case "devices": art.Tablet(42, 30, 82); art.Phone(168, 24, 88); break;
            default: art.Pc(5, 98); art.Panel(113, 72); art.Phone(197, 34, 78); break;
        }
        var canvas = new Canvas { Width = 240, Height = Ground + 2 - Top };
        foreach (var (shape, style) in new[] { (art._outline, "ArtOutline"), (art._calm, "ArtCalm"), (art._lit, "ArtLit"), (art._first, "ArtFirst"), (art._mark, "ArtMark") })
        {
            var path = new System.Windows.Shapes.Path { Data = shape, Style = (Style)owner.FindResource(style) };
            Canvas.SetTop(path, -Top);
            canvas.Children.Add(path);
        }
        return canvas;
    }

    /// <summary>The PC's own monitor: always calm, it is not what the choice is about.</summary>
    private void Pc(double x, double w)
    {
        double h = w * .6, y = Ground - 13 - h;
        Stand(x + w / 2, y + h, w * .17);
        Box(_outline, x, y, w, h, 6);
        Box(_calm, x + 7, y + 7, w * .52, h - 14, 3);
        Box(_calm, x + 10 + w * .52, y + 7, w * .48 - 17, h * .3, 3);
    }
    /// <summary>A small screen beside the PC.</summary>
    private void Panel(double x, double w)
    {
        double h = w * .6, y = Ground - 7 - h;
        Stand(x + w / 2, y + h, w * .2);
        Box(_outline, x, y, w, h, 5.5);
        Cards(x + 4.5, y + 4.5, w - 9, h - 9);
    }
    private void Phone(double x, double y, double h)
    {
        double w = h * .49, rim = h * .055, top = h * .105;
        Box(_outline, x, y, w, h, h * .115);
        Box(_mark, x + w * .36, y + h * .043, w * .28, h * .033, h * .0165);
        Cards(x + rim, y + top, w - 2 * rim, h - top - rim);
    }
    private void Tablet(double x, double y, double h)
    {
        double w = h * 1.36, rim = h * .068;
        Box(_outline, x, y, w, h, h * .085);
        Cards(x + rim, y + rim, w - 2 * rim, h - 2 * rim);
    }

    private void Cards(double x, double y, double w, double h)
    {
        var turned = w > h;
        double cell = turned ? w / 12 : w / 6, line = turned ? h / 6 : h / 12, gap = Math.Min(w, h) * .055;
        var cards = turned ? Turned : Upright;
        for (var i = 0; i < cards.Length; i++)
            Box(i == 0 ? _first : _lit, x + cards[i][0] * cell + gap / 2, y + cards[i][1] * line + gap / 2, cards[i][2] * cell - gap, cards[i][3] * line - gap, gap);
    }
    private void Stand(double middle, double top, double half)
    {
        _outline.Children.Add(new LineGeometry(new Point(middle, top), new Point(middle, Ground - 1)));
        _outline.Children.Add(new LineGeometry(new Point(middle - half, Ground - 1), new Point(middle + half, Ground - 1)));
    }
    private static void Box(GeometryGroup shape, double x, double y, double w, double h, double corner) => shape.Children.Add(new RectangleGeometry(new Rect(x, y, w, h), corner, corner));
}

namespace EmberDeck.Services.Capture;

/// <summary>A rectangle in physical pixels of the whole desktop, as in <see cref="MonitorInfo"/>.</summary>
internal readonly record struct PixelRect(int X, int Y, int Width, int Height)
{
    public int Right => X + Width;
    public int Bottom => Y + Height;
    public bool Contains(int x, int y) => x >= X && x < Right && y >= Y && y < Bottom;
    /// <summary>What both have in common; empty (0 x 0) when nothing.</summary>
    public PixelRect Within(PixelRect other)
    {
        int left = Math.Max(X, other.X), top = Math.Max(Y, other.Y), right = Math.Min(Right, other.Right), bottom = Math.Min(Bottom, other.Bottom);
        return right > left && bottom > top ? new(left, top, right - left, bottom - top) : default;
    }
    public static PixelRect Of(MonitorInfo screen) => new(screen.X, screen.Y, screen.Width, screen.Height);
}

/// <summary>What the mouse has chosen: a drag is an area, a click the window below it, and where there is none the whole screen. An area
/// never reaches onto another screen. Pure; for one thread.</summary>
/// <param name="windows">From front to back.</param>
internal sealed class AreaSelection(IReadOnlyList<PixelRect> screens, IReadOnlyList<PixelRect> windows)
{
    /// <summary>A hand is never quite still: up to so many pixels it is a click, and an area smaller than this is one, too.</summary>
    private const int Still = 4, Smallest = 8;
    private (int X, int Y)? _from;
    private bool _dragging;

    /// <summary>The mouse draws an area right now.</summary>
    public bool Dragging => _dragging;

    /// <summary>The window below this point, as far as it lies on that screen, or the whole screen. Null: beside every screen.</summary>
    public PixelRect? Under(int x, int y)
    {
        if (ScreenAt(x, y) is not { } screen) return null;
        foreach (var window in windows) if (window.Contains(x, y)) return window.Within(screen);
        return screen;
    }

    public void Press(int x, int y) => (_from, _dragging) = (ScreenAt(x, y) == null ? null : (x, y), false);

    /// <summary>What would be taken if the button were let go here.</summary>
    public PixelRect? Move(int x, int y)
    {
        if (_from is not { } from) return Under(x, y);
        _dragging |= Math.Abs(x - from.X) > Still || Math.Abs(y - from.Y) > Still;
        return _dragging ? Area(from, x, y) : Under(from.X, from.Y);
    }

    /// <summary>The button is let go: what was chosen. Null: nothing was pressed here before.</summary>
    public PixelRect? Release(int x, int y)
    {
        if (_from is not { } from) return null;
        Move(x, y);
        var area = Area(from, x, y);
        var chosen = _dragging && area.Width >= Smallest && area.Height >= Smallest ? area : Under(from.X, from.Y);
        (_from, _dragging) = (null, false);
        return chosen;
    }

    private PixelRect? ScreenAt(int x, int y) { foreach (var screen in screens) if (screen.Contains(x, y)) return screen; return null; }

    /// <summary>Both corners belong to it.</summary>
    private PixelRect Area((int X, int Y) from, int x, int y)
    {
        int left = Math.Min(from.X, x), top = Math.Min(from.Y, y);
        return new PixelRect(left, top, Math.Abs(x - from.X) + 1, Math.Abs(y - from.Y) + 1).Within(ScreenAt(from.X, from.Y)!.Value);
    }
}

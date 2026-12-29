using System.Globalization;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using EmberDeck.Services.Capture.Interop;
using Brush = System.Windows.Media.Brush;
using Brushes = System.Windows.Media.Brushes;
using Color = System.Windows.Media.Color;
using Cursors = System.Windows.Input.Cursors;
using FlowDirection = System.Windows.FlowDirection;
using Pen = System.Windows.Media.Pen;
using Point = System.Windows.Point;
using Size = System.Windows.Size;

namespace EmberDeck.Services.Capture;

/// <summary>A screen as it was when the person began to choose.</summary>
internal sealed record AreaStill(MonitorInfo Screen, CapturedPicture Picture);

/// <summary>What was chosen, in pixels of the desktop.</summary>
internal sealed record AreaPick(AreaStill From, PixelRect Rect)
{
    /// <summary>That part of the picture. The picture has the size of its screen; if Windows ever hands out another one, it is scaled.</summary>
    public CapturedPicture Cut()
    {
        var (picture, screen) = (From.Picture, From.Screen);
        double x = picture.Width / (double)screen.Width, y = picture.Height / (double)screen.Height;
        int left = (int)((Rect.X - screen.X) * x), top = (int)((Rect.Y - screen.Y) * y);
        int width = Math.Clamp((int)Math.Round(Rect.Width * x), 1, picture.Width - left), height = Math.Clamp((int)Math.Round(Rect.Height * y), 1, picture.Height - top);
        var pixels = new byte[width * height * 4];
        for (var row = 0; row < height; row++) picture.Pixels.AsSpan(((top + row) * picture.Width + left) * 4, width * 4).CopyTo(pixels.AsSpan(row * width * 4));
        return new CapturedPicture(width, height, pixels);
    }
}

/// <summary>Lets the person choose a part of a screen at the PC.</summary>
internal interface IAreaPicker
{
    /// <summary>The windows that can be seen, from front to back, without EmberDeck's own.</summary>
    IReadOnlyList<PixelRect> Windows();
    /// <summary>Ends with the choice, or with null: Esc, the right mouse button, or cancelled. Never fails.</summary>
    /// <param name="hint">Also say how it works.</param>
    Task<AreaPick?> PickAsync(IReadOnlyList<AreaStill> stills, IReadOnlyList<PixelRect> windows, bool hint, CancellationToken cancel);
}

/// <summary>Every screen but the deck's shows its own picture, darkened; what the mouse would take is bright. The windows never take the
/// keyboard, are left out of captures and lie on a thread of their own, so neither the dashboard nor a game notices them. Positions are
/// physical pixels everywhere: screens may be scaled differently.</summary>
internal sealed class AreaOverlay : IAreaPicker
{
    public IReadOnlyList<PixelRect> Windows() => WinUser.WindowFrames(Environment.ProcessId);

    public Task<AreaPick?> PickAsync(IReadOnlyList<AreaStill> stills, IReadOnlyList<PixelRect> windows, bool hint, CancellationToken cancel)
    {
        var done = new TaskCompletionSource<AreaPick?>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            try { Run(stills, windows, hint, done, cancel); }
            catch (Exception ex) { Log.Error("capture-area", ex); }
            finally { done.TrySetResult(null); }
        }) { IsBackground = true, Name = "EmberDeck area" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return done.Task;
    }

    private static void Run(IReadOnlyList<AreaStill> stills, IReadOnlyList<PixelRect> windows, bool hint, TaskCompletionSource<AreaPick?> done, CancellationToken cancel)
    {
        var dispatcher = Dispatcher.CurrentDispatcher;
        var all = new List<AreaWindow>();
        void End(PixelRect? chosen)
        {
            if (chosen is { } rect && stills.FirstOrDefault(s => PixelRect.Of(s.Screen).Contains(rect.X, rect.Y)) is { } from) done.TrySetResult(new AreaPick(from, rect));
            else done.TrySetResult(null);
            foreach (var window in all) window.Close();
            dispatcher.BeginInvokeShutdown(DispatcherPriority.Background);
        }
        dispatcher.UnhandledException += (_, e) => { Log.Error("capture-area", e.Exception); e.Handled = true; End(null); };
        var selection = new AreaSelection([.. stills.Select(s => PixelRect.Of(s.Screen))], windows);
        foreach (var still in stills) all.Add(new AreaWindow(still, selection, hint, WinUser.Pointer, () => { foreach (var other in all) other.Follow(); }, End));
        using var stop = cancel.Register(() => dispatcher.BeginInvoke(() => End(null)));
        foreach (var window in all) window.Show();
        // Esc comes as a shortcut of the system, because these windows never have the keyboard. Another program may hold it: then the right
        // mouse button and the key on the deck are left.
        using var escape = WinUser.HoldKey(new WindowInteropHelper(all[0]).Handle, 0x1B /* VK_ESCAPE */);
        HwndSource.FromHwnd(new WindowInteropHelper(all[0]).Handle)?.AddHook((nint _, int message, nint _, nint _, ref bool handled) => { if (message == 0x0312 /* WM_HOTKEY */) { handled = true; End(null); } return 0; });
        Dispatcher.Run();
    }
}

/// <summary>One screen while somebody chooses. Created, used and closed on the thread of <see cref="AreaOverlay"/>.</summary>
/// <param name="pointer">Where the mouse is, in pixels of the desktop.</param>
/// <param name="moved">The mouse has moved: every screen looks again, because it may have come from another one.</param>
internal sealed class AreaWindow : Window
{
    private readonly AreaStill _still;
    private readonly AreaSelection _selection;
    private readonly Func<(int X, int Y)> _pointer;
    private readonly AreaView _view;

    public AreaWindow(AreaStill still, AreaSelection selection, bool hint, Func<(int X, int Y)> pointer, Action moved, Action<PixelRect?> end)
    {
        (_still, _selection, _pointer) = (still, selection, pointer);
        WindowStyle = WindowStyle.None; ResizeMode = ResizeMode.NoResize; ShowInTaskbar = false; ShowActivated = false; Topmost = true; Focusable = false;
        Background = Brushes.Black; Cursor = Cursors.Cross; WindowStartupLocation = WindowStartupLocation.Manual; Title = "EmberDeck";
        Content = _view = new AreaView(still, hint ? Loc.T("Ziehen: Bereich · Klicken: Fenster · Esc: Abbrechen", "Drag: area · Click: window · Esc: cancel") : null);
        SourceInitialized += (_, _) => { WinUser.KeepBeside(new WindowInteropHelper(this).Handle); Cover(); };
        // The scaling of the screen it lands on makes WPF change the size once more.
        Loaded += (_, _) => { Cover(); Follow(); };
        DpiChanged += (_, _) => Dispatcher.BeginInvoke(Cover);
        MouseMove += (_, _) => moved();
        MouseLeave += (_, _) => moved();
        MouseLeftButtonDown += (_, _) => { var (x, y) = pointer(); selection.Press(x, y); CaptureMouse(); moved(); };
        MouseLeftButtonUp += (_, _) => { var (x, y) = pointer(); ReleaseMouseCapture(); if (selection.Release(x, y) is { } chosen) end(chosen); };
        MouseRightButtonUp += (_, _) => end(null);
    }

    /// <summary>Exactly over its screen, above everything, without taking the keyboard.</summary>
    private void Cover() => WinUser.Cover(new WindowInteropHelper(this).Handle, PixelRect.Of(_still.Screen));

    /// <summary>Shows what the mouse would take now, as far as it lies on this screen.</summary>
    public void Follow()
    {
        var (x, y) = _pointer();
        var rect = _selection.Move(x, y)?.Within(PixelRect.Of(_still.Screen));
        _view.Show(rect is { Width: > 0 } ? rect : null, _selection.Dragging, hintHere: PixelRect.Of(_still.Screen).Contains(x, y));
    }
}

/// <summary>What such a window shows: the still, dark but for the choice, its frame and its size.</summary>
internal sealed class AreaView : FrameworkElement
{
    private static readonly Brush Dark = Frozen(Color.FromArgb(140, 0, 0, 0)), Plate = Frozen(Color.FromArgb(230, 20, 18, 26)), Ink = Frozen(Color.FromRgb(255, 248, 241));
    private static readonly Pen Outer = Line(Color.FromRgb(20, 18, 26), 4), Inner = Line(Color.FromRgb(255, 248, 241), 2);
    private readonly PixelRect _screen;
    private readonly BitmapSource _picture;
    private readonly string? _hint;
    private PixelRect? _chosen;
    private bool _sized, _hintHere;

    public AreaView(AreaStill still, string? hint)
    {
        _screen = PixelRect.Of(still.Screen);
        _picture = BitmapSource.Create(still.Picture.Width, still.Picture.Height, 96, 96, PixelFormats.Bgra32, null, still.Picture.Pixels, still.Picture.Width * 4);
        _picture.Freeze();
        _hint = hint;
        RenderOptions.SetBitmapScalingMode(this, BitmapScalingMode.NearestNeighbor); // its own pixels, one to one
    }

    public void Show(PixelRect? chosen, bool sized, bool hintHere)
    {
        if ((chosen, sized, hintHere) == (_chosen, _sized, _hintHere)) return;
        (_chosen, _sized, _hintHere) = (chosen, sized, hintHere);
        InvalidateVisual();
    }

    protected override void OnRender(DrawingContext to)
    {
        // From pixels of the desktop to WPF's units on this screen.
        double x = ActualWidth / _screen.Width, y = ActualHeight / _screen.Height;
        if (x <= 0 || y <= 0) return;
        var all = new Rect(0, 0, ActualWidth, ActualHeight);
        to.DrawImage(_picture, all);
        if (_chosen is not { } chosen) to.DrawRectangle(Dark, null, all);
        else
        {
            var bright = new Rect((chosen.X - _screen.X) * x, (chosen.Y - _screen.Y) * y, chosen.Width * x, chosen.Height * y);
            to.DrawGeometry(Dark, null, new CombinedGeometry(GeometryCombineMode.Exclude, new RectangleGeometry(all), new RectangleGeometry(bright)));
            // The frame lies inside, so the edge of a screen does not swallow it.
            var inside = bright; inside.Inflate(-Math.Min(2, bright.Width / 2), -Math.Min(2, bright.Height / 2));
            to.DrawRectangle(null, Outer, inside); to.DrawRectangle(null, Inner, inside);
            if (_sized) Say(to, string.Create(CultureInfo.InvariantCulture, $"{chosen.Width} × {chosen.Height}"), bright.Right, bright.Bottom, all, below: true);
        }
        if (_hint != null && _hintHere) Say(to, _hint, all.Width / 2, all.Height - 28, all, below: false);
    }

    /// <param name="below">Right-aligned below this point, above it where there is no room; else in the middle above it.</param>
    private void Say(DrawingContext to, string text, double x, double y, Rect all, bool below)
    {
        var words = new FormattedText(text, CultureInfo.InvariantCulture, FlowDirection.LeftToRight, new Typeface("Segoe UI Variable Text, Segoe UI"), 15, Ink, VisualTreeHelper.GetDpi(this).PixelsPerDip);
        double width = words.Width + 24, height = words.Height + 12;
        var left = Math.Clamp(below ? x - width : x - width / 2, 4, Math.Max(4, all.Width - width - 4));
        var top = below ? y + 8 + height <= all.Height ? y + 8 : Math.Max(4, y - height - 10) : Math.Max(4, y - height);
        to.DrawRoundedRectangle(Plate, null, new Rect(left, top, width, height), 9, 9);
        to.DrawText(words, new Point(left + 12, top + 6));
    }

    private static SolidColorBrush Frozen(Color colour) { var brush = new SolidColorBrush(colour); brush.Freeze(); return brush; }
    private static Pen Line(Color colour, double width) { var pen = new Pen(Frozen(colour), width); pen.Freeze(); return pen; }
}

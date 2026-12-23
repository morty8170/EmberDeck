using System.Runtime.InteropServices;
using System.Windows;

namespace EmberDeck.Services;

/// <summary>
/// Applies the frame WindowFrame decides to a WPF window: the Windows title bar (SingleBorderWindow, resizable at the
/// edges, with minimise and maximise) or none (borderless and not resizable: full screen on the panel). The title bar is
/// dark like the dashboard through DWM (DWMWA_USE_IMMERSIVE_DARK_MODE; where available DWMWA_CAPTION_COLOR in the
/// background colour #100e11). Windows versions without these attributes keep the light title bar, silently.
/// </summary>
public static class NativeFrame
{
    private const int DarkMode = 20, EdgeColorAttribute = 34, CaptionColorAttribute = 35, TitleColorAttribute = 36;

    /// <summary>The dashboard's background #100e11 (MainWindow.xaml) as COLORREF.</summary>
    public static readonly int CaptionColor = WindowFrame.ColorRef(0x10, 0x0e, 0x11);

    /// <summary>Sets the frame. Changing it never shows a hidden window (a hidden start stays hidden).</summary>
    public static void Apply(Window window, bool titleBar)
    {
        window.WindowStyle = titleBar ? WindowStyle.SingleBorderWindow : WindowStyle.None;
        window.ResizeMode = titleBar ? ResizeMode.CanResize : ResizeMode.NoResize;
    }

    /// <summary>What the title bar and the borders add to the client area, in device-independent pixels, as Windows
    /// computes it for a resizable window with a title bar at this DPI (the resize border with its padding on every side,
    /// the caption on top). WPF's WindowResizeBorderThickness leaves the padding out, which made the client area 8 px
    /// too small. <paramref name="dpi"/>: the window's DPI, or the system's before the window exists.</summary>
    public static (double Width, double Height) Thickness(uint dpi)
    {
        if (dpi == 0) dpi = 96;
        try
        {
            var rect = new Rect32();
            if (AdjustWindowRectExForDpi(ref rect, TitleBarStyle, false, 0, dpi))
            {
                var scale = dpi / 96.0;
                return ((rect.Right - rect.Left) / scale, (rect.Bottom - rect.Top) / scale);
            }
        }
        catch (EntryPointNotFoundException) { /* Windows before 10 1607: WPF's system metrics below */ }
        var border = SystemParameters.WindowResizeBorderThickness;
        return (border.Left + border.Right, border.Top + border.Bottom + SystemParameters.WindowCaptionHeight);
    }

    /// <summary>Moves and sizes the window in one step, in physical pixels (<paramref name="box"/> in device-independent
    /// pixels times <paramref name="scale"/>), without activating or showing it.</summary>
    public static void Place(IntPtr window, FrameBox box, double scale)
    {
        if (window == IntPtr.Zero) return;
        _ = SetWindowPos(window, IntPtr.Zero, (int)Math.Round(box.Left * scale), (int)Math.Round(box.Top * scale),
            (int)Math.Round(box.Width * scale), (int)Math.Round(box.Height * scale), NoZOrder | NoActivate);
    }
    /// <summary>Moves the window's top left corner to (<paramref name="x"/>, <paramref name="y"/>) in physical pixels,
    /// keeping its size (Windows then counts it to the screen there, with that screen's scaling).</summary>
    public static void MoveTo(IntPtr window, int x, int y)
    {
        if (window == IntPtr.Zero) return;
        _ = SetWindowPos(window, IntPtr.Zero, x, y, 0, 0, NoZOrder | NoActivate | NoSize);
    }

    /// <summary>Centres a window over <paramref name="over"/> (none: in the middle of the area), wholly inside
    /// <paramref name="area"/> (physical pixels), without showing it.</summary>
    public static void Center(IntPtr window, IntPtr over, System.Drawing.Rectangle area)
    {
        if (window == IntPtr.Zero || !GetWindowRect(window, out var rect)) return;
        var below = over != IntPtr.Zero && GetWindowRect(over, out var o) ? System.Drawing.Rectangle.FromLTRB(o.Left, o.Top, o.Right, o.Bottom) : area;
        int width = rect.Right - rect.Left, height = rect.Bottom - rect.Top;
        var (x, y) = Inside(area, new System.Drawing.Rectangle(below.X + (below.Width - width) / 2, below.Y + (below.Height - height) / 2, width, height));
        MoveTo(window, x, y);
    }

    /// <summary>Moves a window that reaches out of <paramref name="area"/> (physical pixels) back inside it.</summary>
    public static void KeepOn(IntPtr window, System.Drawing.Rectangle area)
    {
        if (window == IntPtr.Zero || !GetWindowRect(window, out var rect)) return;
        var (x, y) = Inside(area, System.Drawing.Rectangle.FromLTRB(rect.Left, rect.Top, rect.Right, rect.Bottom));
        if (x != rect.Left || y != rect.Top) MoveTo(window, x, y);
    }

    /// <summary>The place for a window of this size: where it is, or the nearest one wholly inside the area. A window larger
    /// than the area starts at its top left, so its title bar can be reached.</summary>
    internal static (int X, int Y) Inside(System.Drawing.Rectangle area, System.Drawing.Rectangle window) =>
        (Math.Max(area.Left, Math.Min(window.Left, area.Right - window.Width)), Math.Max(area.Top, Math.Min(window.Top, area.Bottom - window.Height)));

    private const uint NoSize = 0x0001, NoZOrder = 0x0004, NoActivate = 0x0010;
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    /// <summary>The window's DPI, or the system's while it has no handle yet.</summary>
    public static uint Dpi(IntPtr window)
    {
        try { return window != IntPtr.Zero ? GetDpiForWindow(window) : GetDpiForSystem(); }
        catch (EntryPointNotFoundException) { return 96; }
    }

    /// <summary>WS_OVERLAPPEDWINDOW: caption, system menu, resize border, minimise and maximise (what WPF gives a
    /// SingleBorderWindow with CanResize).</summary>
    private const int TitleBarStyle = 0x00CF0000;
    [StructLayout(LayoutKind.Sequential)] private struct Rect32 { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool AdjustWindowRectExForDpi(ref Rect32 rect, int style, [MarshalAs(UnmanagedType.Bool)] bool menu, int exStyle, uint dpi);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetWindowRect(IntPtr window, out Rect32 rect);
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern uint GetDpiForSystem();

    /// <summary>Dark title bar for the window (no effect while it is borderless; it stays set for a later title bar).</summary>
    public static void Dark(IntPtr window)
    {
        if (window == IntPtr.Zero) return;
        try
        {
            var on = 1;
            _ = DwmSetWindowAttribute(window, DarkMode, ref on, sizeof(int));
            var color = CaptionColor;
            _ = DwmSetWindowAttribute(window, CaptionColorAttribute, ref color, sizeof(int));
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { /* no DWM attributes on this Windows: the light title bar stays */ }
    }

    /// <summary>The title bar and the window's edge in the colours of a dialog (NativeDialog): dark or light buttons, and on
    /// Windows 11 the ground, the title and the edge themselves. Windows 10 knows only dark and light.</summary>
    public static void Caption(IntPtr window, bool dark, int ground, int title, int edge)
    {
        if (window == IntPtr.Zero) return;
        try
        {
            var mode = dark ? 1 : 0;
            _ = DwmSetWindowAttribute(window, DarkMode, ref mode, sizeof(int));
            _ = DwmSetWindowAttribute(window, CaptionColorAttribute, ref ground, sizeof(int));
            _ = DwmSetWindowAttribute(window, TitleColorAttribute, ref title, sizeof(int));
            _ = DwmSetWindowAttribute(window, EdgeColorAttribute, ref edge, sizeof(int));
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { /* no DWM attributes on this Windows: its own title bar stays */ }
    }

    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}

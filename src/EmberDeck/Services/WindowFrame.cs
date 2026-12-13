using EmberDeck.Services.Remote;

namespace EmberDeck.Services;

/// <summary>What the close button of the title bar does (also Alt+F4, the system menu and the taskbar's "Close window").</summary>
public enum CloseButton { Close, Hide }

/// <summary>A rectangle in device-independent pixels (WPF units).</summary>
public readonly record struct FrameBox(double Left, double Top, double Width, double Height);

/// <summary>Where and how large a normal window is, and its minimum size; all including the title bar and the borders,
/// as WPF counts a window's size.</summary>
public readonly record struct NormalBounds(FrameBox Box, double MinWidth, double MinHeight);

/// <summary>
/// The window's frame (R32), pure and tested; MainWindow applies it (NativeFrame). Full screen on the chosen panel stays
/// borderless (no title bar on the panel). Every other case is a normal window with the Windows title bar – title,
/// program icon, minimise, maximise, close, moving, double click to maximise, snapping and snap layouts, the system menu
/// (Alt+Space), Win+arrow keys and resizing at the edges: the setup before a screen is chosen, "devices" (the device
/// centre), full screen switched off, and a panel that is missing while the window is shown. The embedded browser is a
/// child window of its own (HwndHost), so a title bar drawn in HTML would get neither snapping nor the system menu.
/// </summary>
public static class WindowFrame
{
    /// <summary>The client area of a normal window (inside the title bar and the borders): 1280 × 760, at least 800 × 480.</summary>
    public const double ClientWidth = 1280, ClientHeight = 760, MinClientWidth = 800, MinClientHeight = 480;

    public const int WmSysCommand = 0x0112, ScClose = 0xF060, ScMinimize = 0xF020;

    /// <summary>The window has the Windows title bar: everything but full screen on a panel that is there.</summary>
    public static bool TitleBar(bool panelFullscreen, bool panelMissing) => !panelFullscreen || panelMissing;

    /// <summary>The close button: with phones and tablets ("devices", "both") the local server keeps running and EmberDeck
    /// lives in the notification area, so a normal window only hides. "panel", and Alt+F4 on the borderless panel, close
    /// as before (saving first).</summary>
    public static CloseButton OnClose(RemoteUsage usage, bool titleBar) =>
        titleBar && usage != RemoteUsage.Panel ? CloseButton.Hide : CloseButton.Close;

    /// <summary>The command of WM_SYSCOMMAND (Windows uses the low four bits itself).</summary>
    public static int SysCommand(IntPtr wParam) => (int)(wParam.ToInt64() & 0xFFF0);

    /// <summary>A normal window: client 1280 × 760 plus the frame, never larger than the work area of its screen and
    /// centred on it; the minimum (client 800 × 480 plus the frame) never larger than the work area either (the screen of
    /// a small panel), since Windows would otherwise keep the window sticking out.</summary>
    public static NormalBounds Normal(FrameBox workArea, double frameWidth, double frameHeight)
    {
        var width = Math.Min(ClientWidth + frameWidth, workArea.Width);
        var height = Math.Min(ClientHeight + frameHeight, workArea.Height);
        var box = new FrameBox(workArea.Left + (workArea.Width - width) / 2, workArea.Top + (workArea.Height - height) / 2, width, height);
        return new NormalBounds(box, Math.Min(MinClientWidth + frameWidth, workArea.Width), Math.Min(MinClientHeight + frameHeight, workArea.Height));
    }

    /// <summary>A colour as Windows' COLORREF (0x00BBGGRR).</summary>
    public static int ColorRef(byte red, byte green, byte blue) => red | green << 8 | blue << 16;
}

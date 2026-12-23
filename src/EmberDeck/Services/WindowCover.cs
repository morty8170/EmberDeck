using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>Whether another program's window hides the deck, for the click on the notification-area icon: a covered deck
/// comes to the front, a visible one is hidden.</summary>
internal static class WindowCover
{
    /// <summary>Covered: at more than half of nine points spread over the window something else is on top. A small overlay,
    /// the notification area's own flyout or a window over one corner do not count. Points outside every screen say
    /// nothing; a window without any point on a screen is not covered.</summary>
    /// <param name="deckAt">The deck, or a window that belongs to it, is what one sees at this point.</param>
    internal static bool Covered(System.Drawing.Rectangle window, IReadOnlyList<System.Drawing.Rectangle> screens, Func<int, int, bool> deckAt)
    {
        int seen = 0, hidden = 0;
        foreach (var x in new[] { 1, 3, 5 })
            foreach (var y in new[] { 1, 3, 5 })
            {
                var point = new System.Drawing.Point(window.Left + (int)((long)window.Width * x / 6), window.Top + (int)((long)window.Height * y / 6));
                if (!screens.Any(s => s.Contains(point))) continue;
                if (deckAt(point.X, point.Y)) seen++; else hidden++;
            }
        return hidden > seen;
    }

    internal static bool Covered(IntPtr deck)
    {
        if (!GetWindowRect(deck, out var r)) return false;
        System.Drawing.Rectangle[] screens = [.. System.Windows.Forms.Screen.AllScreens.Select(s => s.Bounds)];
        // An own dialog is open: Windows' hit test skips the deck, which is switched off for input meanwhile, and would name
        // the window behind it. Then the order of the windows decides.
        if (!IsWindowEnabled(deck))
        {
            var windows = TopLevel(deck);
            return Covered(r.Area, screens, (x, y) => OnTop(windows, x, y));
        }
        return Covered(r.Area, screens, (x, y) => Belongs(deck, WindowFromPoint(new NativePoint { X = x, Y = y })));
    }

    /// <summary>The first window at this point, from the front to the back, is the deck's.</summary>
    internal static bool OnTop(IEnumerable<(System.Drawing.Rectangle Area, bool Deck)> frontToBack, int x, int y)
    {
        foreach (var (area, own) in frontToBack) if (area.Contains(x, y)) return own;
        return false;
    }

    /// <summary>The visible windows down to the deck, from the front to the back. Left out: minimised ones, ones Windows
    /// hides (another virtual desktop, suspended apps) and overlays that let every click through.</summary>
    private static List<(System.Drawing.Rectangle Area, bool Deck)> TopLevel(IntPtr deck)
    {
        const int next = 2, extendedStyle = -20, cloaked = 14, transparent = 0x20;
        var list = new List<(System.Drawing.Rectangle, bool)>();
        var window = GetTopWindow(IntPtr.Zero);
        for (var i = 0; window != IntPtr.Zero && i < 2000; i++, window = GetWindow(window, next))
        {
            if (!IsWindowVisible(window) || IsIconic(window) || (GetWindowLongPtr(window, extendedStyle) & transparent) != 0) continue;
            if (DwmGetWindowAttribute(window, cloaked, out var hidden, sizeof(int)) == 0 && hidden != 0) continue;
            if (GetWindowRect(window, out var r)) list.Add((r.Area, Belongs(deck, window)));
            if (window == deck) break;
        }
        return list;
    }

    /// <summary>The own dialog that waits for an answer gets the keyboard; the deck comes to the front together with it.</summary>
    internal static void ActivateDialog(IntPtr deck)
    {
        if (!IsWindowEnabled(deck) && GetLastActivePopup(deck) is var dialog && dialog != IntPtr.Zero && dialog != deck) SetForegroundWindow(dialog);
    }

    /// <summary>The deck itself, one of its child windows (the embedded browser) or a dialog it owns.</summary>
    private static bool Belongs(IntPtr deck, IntPtr window)
    {
        const int root = 2, rootOwner = 3;
        return window != IntPtr.Zero && (GetAncestor(window, root) == deck || GetAncestor(window, rootOwner) == deck);
    }

    [StructLayout(LayoutKind.Sequential)] private struct NativePoint { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect
    {
        public int Left, Top, Right, Bottom;
        public readonly System.Drawing.Rectangle Area => System.Drawing.Rectangle.FromLTRB(Left, Top, Right, Bottom);
    }
    [DllImport("user32.dll")] private static extern IntPtr GetTopWindow(IntPtr parent);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern IntPtr GetLastActivePopup(IntPtr window);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern nint GetWindowLongPtr(IntPtr window, int index);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(NativePoint point);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, int flags);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetWindowRect(IntPtr window, out NativeRect rect);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsWindowEnabled(IntPtr window);
}

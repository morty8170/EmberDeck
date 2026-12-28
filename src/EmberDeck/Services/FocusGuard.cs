using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>
/// Keeps the panel from taking the focus. Tapping or clicking the full-screen deck used to activate EmberDeck: a game
/// lost its focus (exclusive full screen even minimises), and keyboard shortcut tiles typed into EmberDeck instead of
/// the program in front. While protected, the deck's window and its child windows (the embedded browser's windows
/// too) carry WS_EX_NOACTIVATE and answer WM_MOUSEACTIVATE / WM_POINTERACTIVATE with "do not activate": touch and
/// clicks still reach the interface, but the program in front keeps the keyboard. The protection is lifted while the
/// interface reports a focused text field or a dialog (it needs the keyboard then) and comes back afterwards, giving
/// the foreground back to the program that had it. The last foreground window of another program is followed with
/// a WinEvent hook (EVENT_SYSTEM_FOREGROUND, no DLL injection, called on this thread's message loop).
/// </summary>
public sealed class FocusGuard : IDisposable
{
    public const int WsExNoActivate = 0x08000000;
    private const int GwlExStyle = -20, WmMouseActivate = 0x0021, WmPointerActivate = 0x024B, WmStyleChanging = 0x007C;
    private const int MaNoActivate = 3, PaNoActivate = 3;
    private readonly IntPtr _window;
    private readonly WinEventProc _proc;
    private readonly IntPtr _hook;
    private readonly uint _ownProcess = (uint)Environment.ProcessId;
    private bool _panel, _keyboard;

    /// <param name="window">EmberDeck's top-level window; the guard must be created on its UI thread.</param>
    public FocusGuard(IntPtr window)
    {
        _window = window;
        _proc = OnForeground;
        // EVENT_SYSTEM_FOREGROUND, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS
        _hook = SetWinEventHook(0x0003, 0x0003, IntPtr.Zero, _proc, 0, 0, 0x0000 | 0x0002);
        var current = GetForegroundWindow();
        if (IsForeign(current)) LastForeign = current;
    }

    /// <summary>Whether the deck must not take the focus: only in full-screen panel mode, and not while the interface
    /// needs the keyboard (a focused text field or dialog). A normal window on the desktop behaves as usual.</summary>
    internal static bool ShouldProtect(bool panel, bool interfaceNeedsKeyboard) => panel && !interfaceNeedsKeyboard;
    public bool Protected => ShouldProtect(_panel, _keyboard);

    /// <summary>The last window of another program that was in the foreground (0 if none yet).</summary>
    public IntPtr LastForeign { get; private set; }
    /// <summary>Another program's window came to the front.</summary>
    public event Action<IntPtr>? Foreign;

    /// <summary>Full-screen panel mode on or off (window mode keeps the normal Windows behaviour).</summary>
    public void SetPanel(bool fullscreen)
    {
        if (_panel == fullscreen) { Apply(); return; }
        _panel = fullscreen; Apply();
    }

    /// <summary>The interface reports whether it needs the keyboard (text field or dialog focused). On: the deck becomes
    /// a normal window and is brought to the front so typing reaches the field. Off again: the protection returns
    /// and a foreground the deck got meanwhile goes back to the program that had it.</summary>
    public bool SetKeyboard(bool needed)
    {
        var changed = _keyboard != needed;
        _keyboard = needed; Apply();
        if (!changed || !_panel) return Protected;
        if (needed) SetForegroundWindow(_window);
        else GiveBackForeground();
        return Protected;
    }

    /// <summary>Sets or clears WS_EX_NOACTIVATE on the window and all its child windows. Called again regularly: the
    /// embedded browser creates its windows later and anew after a restart.</summary>
    public void Apply()
    {
        if (_window == IntPtr.Zero) return;
        var on = Protected;
        SetStyle(_window, on);
        EnumChildWindows(_window, (child, _) => { SetStyle(child, on); return true; }, IntPtr.Zero);
    }

    private static void SetStyle(IntPtr window, bool on)
    {
        var style = GetWindowLongPtr(window, GwlExStyle).ToInt64();
        var wanted = on ? style | WsExNoActivate : style & ~(long)WsExNoActivate;
        if (wanted != style) SetWindowLongPtr(window, GwlExStyle, new IntPtr(wanted));
    }

    /// <summary>Window procedure hook for the deck's window. While protected, a click or touch does not activate it,
    /// and a style change by WPF (taskbar button, resize mode) keeps WS_EX_NOACTIVATE.</summary>
    public IntPtr Hook(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (!Protected) return IntPtr.Zero;
        switch (message)
        {
            case WmMouseActivate: handled = true; return new IntPtr(MaNoActivate);
            case WmPointerActivate: handled = true; return new IntPtr(PaNoActivate);
            case WmStyleChanging when wParam.ToInt64() == GwlExStyle:
                var change = Marshal.PtrToStructure<StyleStruct>(lParam);
                change.New |= WsExNoActivate;
                Marshal.StructureToPtr(change, lParam, false);
                break;
        }
        return IntPtr.Zero;
    }

    /// <summary>If the deck is the foreground window, the program that was in front before gets the foreground back
    /// (before a keyboard shortcut tile sends its keys, and when the interface no longer needs the keyboard).</summary>
    public bool GiveBackForeground()
    {
        if (GetForegroundWindow() != _window) return false;
        var target = LastForeign;
        // Not a minimised window (it would pop up) and none on the deck's own monitor (it would cover the deck).
        return target != IntPtr.Zero && DeckScope.GiveBackTo(IsWindow(target), IsWindowVisible(target), IsIconic(target),
            MonitorFromWindow(target, 2) == MonitorFromWindow(_window, 2)) && SetForegroundWindow(target);
    }

    private uint _namedPid;
    private string? _namedProcess;
    /// <summary>A window of another program: not this EmberDeck and not another EmberDeck copy (DeckScope.Foreign), so
    /// two decks never hand the foreground back and forth. The last process name is kept (foreground changes come often).</summary>
    private bool IsForeign(IntPtr window)
    {
        if (window == IntPtr.Zero) return false;
        GetWindowThreadProcessId(window, out var pid);
        if (pid == 0 || pid == _ownProcess) return false;
        if (pid != _namedPid) { _namedProcess = DeckScope.NameOf(pid); _namedPid = pid; }
        return DeckScope.Foreign(pid, _ownProcess, _namedProcess);
    }

    private void OnForeground(IntPtr hook, uint eventType, IntPtr window, int objectId, int childId, uint thread, uint time)
    {
        if (objectId == 0 && IsForeign(window)) CameToFront(window);
    }

    /// <summary>Windows calls this: an error of whoever listens would end EmberDeck, because nobody above could catch it.</summary>
    internal void CameToFront(IntPtr window)
    {
        LastForeign = window;
        try { Foreign?.Invoke(window); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("focus-guard", ex); }
    }

    public void Dispose() { if (_hook != IntPtr.Zero) UnhookWinEvent(_hook); }

    [StructLayout(LayoutKind.Sequential)] private struct StyleStruct { public int Old, New; }
    private delegate void WinEventProc(IntPtr hook, uint eventType, IntPtr window, int objectId, int childId, uint thread, uint time);
    private delegate bool EnumProc(IntPtr window, IntPtr param);
    [DllImport("user32.dll")] private static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, WinEventProc proc, uint process, uint thread, uint flags);
    [DllImport("user32.dll")] private static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, EnumProc proc, IntPtr param);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr(IntPtr window, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetWindowLongPtr(IntPtr window, int index, IntPtr value);
}

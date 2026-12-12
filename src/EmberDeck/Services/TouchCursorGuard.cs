using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>
/// Keeps the mouse cursor where the real mouse left it while the touch panel is used. Windows turns every touch into
/// mouse movement as well (touch- and pen-promoted mouse events carry the MI_WP_SIGNATURE in dwExtraInfo). A low-level
/// mouse hook drops those promoted events while they land on the dashboard window: the cursor never jumps to the panel
/// and stays visible on the main monitor. The dashboard does not need them, because the WebView receives touch as
/// pointer input on its own. Touches outside the dashboard (another window on the panel) keep working as usual; there
/// the cursor is moved back shortly after the touch, and a synthetic mouse move makes it visible again (after
/// SetCursorPos alone Windows keeps it hidden, because the last input was touch). The hook runs on its own thread with
/// its own message loop so that mouse input on the whole system never waits for the dashboard's UI thread.
/// </summary>
public sealed class TouchCursorGuard : IDisposable
{
    private const int WhMouseLowLevel = 14, WmQuit = 0x0012, GaRoot = 2;
    private const ulong SignatureMask = 0xFFFFFF00, PenOrTouchSignature = 0xFF515700;
    private readonly Thread _thread;
    private readonly System.Threading.Timer _restore;
    private readonly HookProc _proc;
    private uint _threadId;
    private Point _real;
    private volatile bool _haveReal;
    private long _dashboard;
    /// <summary>Off: Windows behaves as usual (cursor follows touches).</summary>
    public volatile bool Enabled = true;

    private const int WmReinstall = 0x8001; // WM_APP + 1, a thread message of the hook thread
    private readonly Func<HookProc, IntPtr> _install;
    private readonly Func<IntPtr, bool> _uninstall;
    private readonly ManualResetEventSlim _ready = new();
    private int _installs;

    public TouchCursorGuard() : this(proc => SetWindowsHookEx(WhMouseLowLevel, proc, GetModuleHandle(null), 0), UnhookWindowsHookEx) { }

    /// <param name="install">Sets the low-level mouse hook (tests pass a fake: no hook on the real desktop).</param>
    internal TouchCursorGuard(Func<HookProc, IntPtr> install, Func<IntPtr, bool> uninstall)
    {
        _install = install; _uninstall = uninstall;
        _proc = Hook;
        _restore = new System.Threading.Timer(_ => Restore());
        if (GetCursorPos(out var start)) { _real = start; _haveReal = true; }
        _thread = new Thread(Run) { IsBackground = true, Name = "EmberDeck touch cursor guard" };
        _thread.Start();
    }

    /// <summary>How often the hook has been set (for tests and the log).</summary>
    internal int Installs => Volatile.Read(ref _installs);

    /// <summary>Sets the hook again. Windows removes a low-level hook without notice when its callback once takes too
    /// long (standby, a long pause of the process); after resuming from standby and after a display change EmberDeck
    /// therefore installs it anew.</summary>
    public void Reinstall()
    {
        if (_ready.Wait(TimeSpan.FromSeconds(2)) && _threadId != 0) PostThreadMessage(_threadId, WmReinstall, IntPtr.Zero, IntPtr.Zero);
    }

    /// <summary>The dashboard's top-level window: touches on it no longer move the mouse cursor.</summary>
    public IntPtr Dashboard { get => new(Interlocked.Read(ref _dashboard)); set => Interlocked.Exchange(ref _dashboard, value.ToInt64()); }

    /// <summary>A touch on the dashboard ended (also reported by the UI, in case promoted events slipped through).</summary>
    public void TouchEnded() { if (Enabled) _restore.Change(120, Timeout.Infinite); }

    /// <summary>True for mouse events Windows synthesised from touch or pen input.</summary>
    public static bool IsPenOrTouch(nuint extraInfo) => ((ulong)extraInfo & SignatureMask) == PenOrTouchSignature;

    /// <summary>Whether a promoted mouse event is dropped: only while the guard is on and the touch lands on the
    /// dashboard itself (the root window under the point).</summary>
    public static bool Swallows(bool enabled, bool penOrTouch, IntPtr dashboard, IntPtr rootAtPoint) =>
        enabled && penOrTouch && dashboard != IntPtr.Zero && rootAtPoint == dashboard;

    private void Run()
    {
        _threadId = GetCurrentThreadId();
        // A message queue exists only after the first message call: create it before PostThreadMessage may be used.
        PeekMessage(out _, IntPtr.Zero, 0, 0, 0);
        _ready.Set();
        var hook = Install();
        try
        {
            while (GetMessage(out var message, IntPtr.Zero, 0, 0) > 0)
            {
                if (message.Window == IntPtr.Zero && message.Id == WmReinstall)
                {
                    if (hook != IntPtr.Zero) _uninstall(hook);
                    hook = Install();
                    continue;
                }
                TranslateMessage(ref message); DispatchMessage(ref message);
            }
        }
        finally { if (hook != IntPtr.Zero) _uninstall(hook); }
    }

    private IntPtr Install()
    {
        var hook = _install(_proc);
        if (hook == IntPtr.Zero) Log.Error("touch-cursor", new InvalidOperationException("Maus-Hook nicht verfügbar: " + Marshal.GetLastWin32Error()));
        else Interlocked.Increment(ref _installs);
        return hook;
    }

    private IntPtr Hook(int code, IntPtr wParam, IntPtr lParam)
    {
        if (code >= 0)
        {
            var info = Marshal.PtrToStructure<LowLevelMouse>(lParam);
            if (!IsPenOrTouch(info.ExtraInfo)) { _real = info.Point; _haveReal = true; }
            else if (Enabled)
            {
                var dashboard = Dashboard;
                // Quick checks only: a low-level hook that takes too long is removed by Windows.
                if (dashboard != IntPtr.Zero && Swallows(true, true, dashboard, GetAncestor(WindowFromPoint(info.Point), GaRoot))) return 1;
                _restore.Change(120, Timeout.Infinite); // restarts while the finger keeps moving
            }
        }
        return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
    }

    private void Restore()
    {
        if (!Enabled || !_haveReal) return;
        if (GetCursorPos(out var now) && now.X == _real.X && now.Y == _real.Y) return;
        var target = _real;
        ShowAt(target);
        SetCursorPos(target.X, target.Y); // exact pixel (the absolute move above is rounded)
    }

    /// <summary>Moves the cursor with a synthetic absolute mouse move: unlike SetCursorPos this counts as mouse input, so
    /// Windows shows the cursor again after a touch.</summary>
    private static void ShowAt(Point point)
    {
        int left = GetSystemMetrics(76), top = GetSystemMetrics(77), width = GetSystemMetrics(78), height = GetSystemMetrics(79);
        if (width < 2 || height < 2) return;
        var input = new Input
        {
            Type = 0, // INPUT_MOUSE
            Mouse = new MouseInput
            {
                X = (int)Math.Round((point.X - left) * 65535d / (width - 1)),
                Y = (int)Math.Round((point.Y - top) * 65535d / (height - 1)),
                Flags = 0x0001 | 0x8000 | 0x4000, // MOVE | ABSOLUTE | VIRTUALDESK
            },
        };
        SendInput(1, [input], Marshal.SizeOf<Input>());
    }

    public void Dispose()
    {
        _restore.Dispose();
        if (_threadId != 0) PostThreadMessage(_threadId, WmQuit, IntPtr.Zero, IntPtr.Zero);
    }

    [StructLayout(LayoutKind.Sequential)] private struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] private struct LowLevelMouse { public Point Point; public uint MouseData, Flags, Time; public nuint ExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] private struct Message { public IntPtr Window; public uint Id; public IntPtr WParam, LParam; public uint Time; public Point Point; }
    [StructLayout(LayoutKind.Sequential)] private struct MouseInput { public int X, Y; public uint MouseData, Flags, Time; public nuint ExtraInfo; }
    // INPUT is a union; the keyboard/hardware members are smaller than MOUSEINPUT, so the mouse layout alone has the right size.
    [StructLayout(LayoutKind.Sequential)] private struct Input { public uint Type; public MouseInput Mouse; }
    internal delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool PeekMessage(out Message message, IntPtr window, uint min, uint max, uint remove);
    [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr SetWindowsHookEx(int id, HookProc proc, IntPtr module, uint threadId);
    [DllImport("user32.dll")] private static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] private static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern int GetMessage(out Message message, IntPtr window, uint min, uint max);
    [DllImport("user32.dll")] private static extern bool TranslateMessage(ref Message message);
    [DllImport("user32.dll")] private static extern IntPtr DispatchMessage(ref Message message);
    [DllImport("user32.dll")] private static extern bool PostThreadMessage(uint thread, int message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, int flags);
    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr GetModuleHandle(string? name);
}

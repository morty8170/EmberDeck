using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using Screen = System.Windows.Forms.Screen;

namespace EmberDeck.Services;

/// <param name="Scale">Windows display scaling of that monitor (1 = 100 %).</param>
/// <param name="Touch">Windows maps a touch digitizer to this monitor (Tablet PC settings → Setup).</param>
/// <param name="Number">As Windows' settings count (<see cref="ScreenNumbers"/>); left out: the one of the device name.</param>
public record MonitorInfo(string Id, string DeviceName, bool Primary, int X, int Y, int Width, int Height, double Scale = 1, bool Portrait = false, bool Touch = false, int Number = 0)
{
    public int Number { get; init; } = Number > 0 ? Number : ScreenNumbers.Of(DeviceName);
}
public static class MonitorService
{
    public static MonitorInfo[] Read()
    {
        var touch = TouchMonitors();
        return ScreenNumbers.With([.. Screen.AllScreens.Select(screen =>
        {
            var id = IdOf(screen.DeviceName);
            var b = screen.Bounds;
            var monitor = MonitorFromPoint(new PointNative { X = b.X + b.Width / 2, Y = b.Y + b.Height / 2 }, 2);
            return new MonitorInfo(id, screen.DeviceName, screen.Primary, b.X, b.Y, b.Width, b.Height, ScaleOf(b.X + b.Width / 2, b.Y + b.Height / 2), b.Height > b.Width, touch.Contains(monitor));
        })]);
    }

    /// <summary>The <see cref="MonitorInfo.Id"/> of the screen with this name (<c>\\.\DISPLAY1</c>): the device path of its
    /// first monitor, or the name itself when Windows names none.</summary>
    internal static string IdOf(string deviceName)
    {
        var device = new DisplayDevice { Size = Marshal.SizeOf<DisplayDevice>() };
        return EnumDisplayDevices(deviceName, 0, ref device, 1) && !string.IsNullOrEmpty(device.DeviceId) ? device.DeviceId : deviceName;
    }

    /// <summary>Monitors that a touch digitizer is mapped to, as Windows reports it (read-only, no rights needed). The
    /// setup warns when the panel's touch lands on another screen, the most common panel pitfall.</summary>
    private static HashSet<IntPtr> TouchMonitors()
    {
        var result = new HashSet<IntPtr>();
        try
        {
            uint count = 0;
            if (!GetPointerDevices(ref count, null) || count is 0 or > 32) return result;
            var devices = new PointerDeviceInfo[count];
            if (!GetPointerDevices(ref count, devices)) return result;
            foreach (var device in devices.Take((int)count))
                if (device.Type == 3 && device.Monitor != IntPtr.Zero) result.Add(device.Monitor); // POINTER_DEVICE_TYPE_TOUCH
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { /* no pointer API on this Windows: no touch mapping known, no warning */ }
        return result;
    }
    /// <summary>Windows' scaling of the screen at this place (1 = 100 %).</summary>
    internal static double ScaleOf(int x, int y)
    {
        try { return GetDpiForMonitor(MonitorFromPoint(new PointNative { X = x, Y = y }, 2), 0, out var dpi, out _) == 0 && dpi > 0 ? Math.Round(dpi / 96d, 2) : 1; }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { return 1; }
    }
    public static MonitorInfo Find(string id) => Find(id, Read());
    internal static MonitorInfo Find(string id, IReadOnlyList<MonitorInfo> monitors) => Resolve(id, monitors) ?? throw new InvalidOperationException("Monitor ist nicht angeschlossen. Bitte erneut zuordnen.");

    /// <summary>The saved monitor among the connected ones. The id is Windows' device path
    /// (<c>\\?\DISPLAY#&lt;EDID code&gt;#&lt;instance&gt;#{class}</c>); the instance part changes when the panel moves to
    /// another port or graphics card. So the exact id is tried first, then the EDID code (manufacturer and model) of
    /// the panel, but only when exactly one connected monitor has it: two identical panels are never guessed.</summary>
    public static MonitorInfo? Resolve(string? id, IReadOnlyList<MonitorInfo> monitors)
    {
        if (string.IsNullOrEmpty(id)) return null;
        if (monitors.FirstOrDefault(m => m.Id == id) is { } exact) return exact;
        if (EdidCode(id) is not { } code) return null;
        var same = monitors.Where(m => string.Equals(EdidCode(m.Id), code, StringComparison.OrdinalIgnoreCase)).Take(2).ToArray();
        return same.Length == 1 ? same[0] : null;
    }

    /// <summary>Manufacturer and model code from a monitor device path, or null for other ids (e.g. <c>\\.\DISPLAY1</c>).</summary>
    internal static string? EdidCode(string id)
    {
        var parts = id.Split('#');
        return parts.Length >= 4 && parts[0].EndsWith("DISPLAY", StringComparison.OrdinalIgnoreCase) && parts[1].Length > 0 ? parts[1] : null;
    }
    /// <summary>Puts the window exactly onto the monitor (physical pixels). Moving onto a monitor with another Windows
    /// scaling makes Windows send WM_DPICHANGED during the move, and WPF then resizes the window by the scaling ratio:
    /// on a portrait 1080 × 1920 panel at 125 % next to a 100 % main monitor the deck ended up wider than the screen.
    /// So the bounds are checked afterwards and set again; the second time the window is already on the target monitor
    /// and no scaling change happens.</summary>
    public static void Place(Window window, MonitorInfo screen)
    {
        window.WindowState = WindowState.Normal;
        // The window-mode minimum (800 × 480) would keep the window larger than a small panel: portrait 600 × 1024, bar
        // panels, small panels at 150-300 % scaling. Windows enforces it even for SetWindowPos. Window mode sets it again.
        window.MinWidth = 0; window.MinHeight = 0;
        var handle = new WindowInteropHelper(window).EnsureHandle();
        for (var attempt = 0; attempt < 3 && !Fits(handle, screen); attempt++)
            SetWindowPos(handle, IntPtr.Zero, screen.X, screen.Y, screen.Width, screen.Height, 0x0010 | 0x0004);
    }

    /// <summary>Whether the window covers exactly this monitor (one pixel of tolerance).</summary>
    public static bool Fits(IntPtr handle, MonitorInfo screen) =>
        GetWindowRect(handle, out var r) && Covers(r.Left, r.Top, r.Right, r.Bottom, screen);

    /// <summary>Puts a window that no longer covers its monitor back onto it; whether it covers it now.</summary>
    internal static bool KeepOn(Window window, MonitorInfo screen)
    {
        var handle = new WindowInteropHelper(window).Handle;
        if (Fits(handle, screen)) return true;
        Place(window, screen);
        return Fits(handle, screen);
    }

    /// <summary>A fingerprint of the monitor arrangement (positions, sizes, scaling): changes when anything about the
    /// screens changes, so a placement that failed is tried again then.</summary>
    public static string Layout(IEnumerable<MonitorInfo> monitors) =>
        string.Join("|", monitors.Select(m => $"{m.Id},{m.X},{m.Y},{m.Width},{m.Height},{m.Scale.ToString(System.Globalization.CultureInfo.InvariantCulture)}"));

    internal static bool Covers(int left, int top, int right, int bottom, MonitorInfo screen) =>
        Math.Abs(left - screen.X) <= 1 && Math.Abs(top - screen.Y) <= 1
        && Math.Abs(right - (screen.X + screen.Width)) <= 1 && Math.Abs(bottom - (screen.Y + screen.Height)) <= 1;
    /// <summary>Brightness range per monitor, read once: setting a value then needs no slow DDC/CI read first.</summary>
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, (uint Min, uint Max)> BrightnessRange = new();
    /// <summary>Changes from the slider go through this queue: one DDC/CI command per monitor at a time, the newest value wins.</summary>
    public static readonly BrightnessQueue BrightnessChanges = new((id, value) => Brightness(id, value));
    public static uint? Brightness(string id, uint? value = null)
    {
        var screen = Find(id); var hMonitor = MonitorFromPoint(new PointNative { X = screen.X + screen.Width / 2, Y = screen.Y + screen.Height / 2 }, 2);
        if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hMonitor, out var count) || count is 0 or > 16) return null;
        var monitors = new PhysicalMonitor[count];
        if (!GetPhysicalMonitorsFromHMONITOR(hMonitor, count, monitors)) return null;
        try
        {
            if (value.HasValue && BrightnessRange.TryGetValue(id, out var known))
            {
                if (!SetMonitorBrightness(monitors[0].Handle, known.Min + (uint)((known.Max - known.Min) * Math.Clamp(value.Value, 0, 100) / 100d))) throw new InvalidOperationException("Monitor lehnt DDC/CI-Helligkeitsänderung ab.");
                return value;
            }
            if (!GetMonitorBrightness(monitors[0].Handle, out var min, out var current, out var max) || max <= min) return null;
            BrightnessRange[id] = (min, max);
            if (value.HasValue && !SetMonitorBrightness(monitors[0].Handle, min + (uint)((max - min) * Math.Clamp(value.Value, 0, 100) / 100d))) throw new InvalidOperationException("Monitor lehnt DDC/CI-Helligkeitsänderung ab.");
            return value ?? (uint)((current - min) * 100d / (max - min));
        }
        finally { DestroyPhysicalMonitors(count, monitors); }
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct DisplayDevice { public int Size; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Description; public int Flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceId; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Key; }
    [StructLayout(LayoutKind.Sequential)] private struct PointNative { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] private struct RectNative { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct PointerDeviceInfo { public uint Orientation; public IntPtr Device; public uint Type; public IntPtr Monitor; public uint StartingCursorId; public ushort MaxContacts; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 520)] public string Product; }
    [DllImport("user32.dll")] private static extern bool GetPointerDevices(ref uint count, [Out] PointerDeviceInfo[]? devices);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr handle, out RectNative rect);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct PhysicalMonitor { public IntPtr Handle; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Description; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool EnumDisplayDevices(string name, uint index, ref DisplayDevice device, uint flags);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromPoint(PointNative point, uint flags);
    [DllImport("shcore.dll")] private static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint dpiX, out uint dpiY);
    [DllImport("dxva2.dll")] private static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr monitor, out uint count);
    [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] private static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr monitor, uint count, [Out] PhysicalMonitor[] physical);
    [DllImport("dxva2.dll")] private static extern bool GetMonitorBrightness(IntPtr monitor, out uint min, out uint current, out uint max);
    [DllImport("dxva2.dll")] private static extern bool SetMonitorBrightness(IntPtr monitor, uint value);
    [DllImport("dxva2.dll")] private static extern bool DestroyPhysicalMonitors(uint count, PhysicalMonitor[] monitors);
}

/// <summary>Brightness changes per monitor, one after the other. DDC/CI monitors answer slowly (up to a few hundred
/// milliseconds per command); a slider sends many values while it moves. Running them side by side let an older value
/// arrive last. Here only one command per monitor runs at a time; values that arrive meanwhile replace each other, and
/// only the newest is sent afterwards. Every caller gets the result of the command that carried its value or a newer one.</summary>
public sealed class BrightnessQueue(Func<string, uint, uint?> set)
{
    private sealed class Line { public bool Running; public uint? Pending; public TaskCompletionSource<uint?>? Waiting; }
    private readonly Dictionary<string, Line> _lines = [];

    public Task<uint?> SetAsync(string id, uint value)
    {
        lock (_lines)
        {
            if (!_lines.TryGetValue(id, out var line)) _lines[id] = line = new Line();
            if (line.Running)
            {
                line.Pending = value;
                return (line.Waiting ??= new TaskCompletionSource<uint?>(TaskCreationOptions.RunContinuationsAsynchronously)).Task;
            }
            line.Running = true;
            var first = new TaskCompletionSource<uint?>(TaskCreationOptions.RunContinuationsAsynchronously);
            _ = Task.Run(() => Drain(id, line, value, first));
            return first.Task;
        }
    }

    private void Drain(string id, Line line, uint value, TaskCompletionSource<uint?> done)
    {
        while (true)
        {
            try { done.TrySetResult(set(id, value)); }
            catch (Exception ex) { done.TrySetException(ex); }
            lock (_lines)
            {
                if (line.Pending is not { } next) { line.Running = false; return; }
                value = next; done = line.Waiting!; line.Pending = null; line.Waiting = null;
            }
        }
    }
}

/// <summary>Blacks out another monitor. The black window runs on its own UI thread inside EmberDeck instead of in a
/// second EmberDeck process: Windows application control (Smart App Control) can refuse to start the unsigned
/// EmberDeck.exe again while the dashboard is running, and its own thread keeps the window responsive (emergency key,
/// click) while the dashboard thread is busy.</summary>
public sealed class OledService : IDisposable
{
    private IOledSession? _session;
    private readonly Func<MonitorInfo[]> _monitors;
    private readonly Func<string, uint, bool, Task<IOledSession>> _open;
    private readonly DispatcherTimer _timer = new() { Interval = TimeSpan.FromSeconds(1) };
    public bool Active => _session is { IsOpen: true };
    public OledService() : this(MonitorService.Read, async (id, key, exitOnInput) => await OledSession.OpenAsync(id, key, exitOnInput)) { }
    /// <param name="monitors">Reads the monitors; tests: made-up ones.</param>
    /// <param name="open">Shows the black window; tests: none at all.</param>
    internal OledService(Func<MonitorInfo[]> monitors, Func<string, uint, bool, Task<IOledSession>> open) { _monitors = monitors; _open = open; _timer.Tick += (_, _) => { if (_session is { IsOpen: true } session) session.Heartbeat.Beat(); else Stop(); }; }
    private int _generation;
    /// <summary>Starts the black window without holding up the caller's (dashboard) thread. A Stop or another Start while
    /// it is still starting wins: the window that finishes late is closed again.</summary>
    public async Task StartAsync(string targetId, IntPtr dashboardHandle, uint key = 0x4F, bool exitOnInput = false)
    {
        Stop(); var generation = _generation; var monitors = _monitors(); var target = MonitorService.Find(targetId, monitors); _layout = MonitorService.Layout(monitors);
        var dashboard = Screen.FromHandle(dashboardHandle);
        if (target.DeviceName == dashboard.DeviceName) throw new InvalidOperationException("OLED-Schutz benötigt einen anderen Monitor als das Dashboard.");
        var session = await _open(target.Id, key, exitOnInput);
        if (generation != _generation) { session.Close(); return; }
        _session = session; _timer.Start();
        Report.Breadcrumbs.Add("oled", "on");
    }
    /// <summary>The monitors when the black window started.</summary>
    private string? _layout;
    /// <summary>The black window is on and stays through this display change.</summary>
    public bool Outlasts(IReadOnlyList<MonitorInfo> monitors) => Active && Outlasts(_layout, monitors);
    /// <summary>Only when every monitor is where and as large as it was at the start: a change of colours, HDR or refresh
    /// rate on one screen must not light up another one.</summary>
    internal static bool Outlasts(string? layoutAtStart, IReadOnlyList<MonitorInfo> monitors) => layoutAtStart != null && layoutAtStart == MonitorService.Layout(monitors);
    public void Stop()
    {
        _generation++;
        _timer.Stop();
        if (_session != null) Report.Breadcrumbs.Add("oled", "off");
        _session?.Close(); _session = null;
    }
    public void Dispose() => Stop();
}

/// <summary>Last sign of life from the dashboard's UI thread. The black window closes once it is older than
/// <see cref="Limit"/>, so a hanging dashboard never leaves a monitor dark.</summary>
public sealed class OledHeartbeat
{
    public static readonly TimeSpan Limit = TimeSpan.FromSeconds(5);
    private readonly Func<long> _clock;
    private long _last;
    /// <param name="clock">Milliseconds of a monotonic clock; <see cref="Environment.TickCount64"/> by default.</param>
    public OledHeartbeat(Func<long>? clock = null) { _clock = clock ?? (() => Environment.TickCount64); _last = _clock(); }
    public void Beat() => Interlocked.Exchange(ref _last, _clock());
    public bool Lost => _clock() - Interlocked.Read(ref _last) > Limit.TotalMilliseconds;
}

/// <summary>A black-out as <see cref="OledService"/> sees it.</summary>
internal interface IOledSession
{
    OledHeartbeat Heartbeat { get; }
    bool IsOpen { get; }
    void Close();
}

/// <summary>One black-out: an STA thread with its own dispatcher and the black window. Everything public is safe to call
/// from the dashboard thread.</summary>
internal sealed class OledSession : IOledSession
{
    private readonly TaskCompletionSource _started = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private volatile Dispatcher? _dispatcher;
    private volatile OledOverlay? _overlay;
    private volatile string? _error;
    private volatile bool _open, _abandoned;
    public OledHeartbeat Heartbeat { get; } = new();
    public bool IsOpen => _open;

    /// <summary>Shows the black window and returns once it is on screen. Throws with a readable message when the monitor
    /// is gone or the emergency key cannot be registered.</summary>
    public static OledSession Open(string monitorId, uint key, bool exitOnInput) => OpenAsync(monitorId, key, exitOnInput).GetAwaiter().GetResult();

    /// <summary>Like <see cref="Open"/>, but the caller's thread stays free while the black window starts (up to 5 s
    /// when something goes wrong): the dashboard keeps answering during that time.</summary>
    public static Task<OledSession> OpenAsync(string monitorId, uint key, bool exitOnInput) => StartAsync(session => session.Run(monitorId, key, exitOnInput));

    /// <summary>Runs the black-out on its own thread and waits, without holding the caller's, until it has started
    /// (<paramref name="run"/> says so or ends).</summary>
    internal static async Task<OledSession> StartAsync(Action<OledSession> run)
    {
        var session = new OledSession();
        var thread = new Thread(() => { try { run(session); } finally { session._started.TrySetResult(); } }) { IsBackground = true, Name = "EmberDeck OLED overlay" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        try { await session._started.Task.WaitAsync(TimeSpan.FromSeconds(5)).ConfigureAwait(false); }
        catch (TimeoutException) { session.Close(); throw new TimeoutException("OLED-Schutz reagiert nicht."); }
        if (session._error is { } error) throw new InvalidOperationException(error);
        return session;
    }

    public void Close()
    {
        _abandoned = true; _open = false;
        if (_dispatcher is { HasShutdownStarted: false } dispatcher && _overlay is { } overlay) dispatcher.InvokeAsync(overlay.Close);
    }

    private void Run(string monitorId, uint key, bool exitOnInput)
    {
        try
        {
            var dispatcher = Dispatcher.CurrentDispatcher;
            // An error in the black window closes it; it must never take the dashboard down.
            dispatcher.UnhandledException += (_, e) => { Log.Error("oled", e.Exception); e.Handled = true; _overlay?.Close(); };
            var overlay = new OledOverlay(monitorId, key, exitOnInput, Heartbeat);
            overlay.Closed += (_, _) => { _open = false; dispatcher.BeginInvokeShutdown(DispatcherPriority.Background); };
            _overlay = overlay; _dispatcher = dispatcher;
            try
            {
                overlay.Arm(key);
                if (_abandoned) { overlay.Close(); return; }
                _open = true; overlay.Show();
            }
            catch
            {
                try { overlay.Close(); } catch (Exception closing) { Log.Error("oled", closing); }
                throw;
            }
        }
        catch (Exception ex)
        {
            _open = false; Log.Error("oled", ex);
            _error = ex is InvalidOperationException ? ex.Message : "OLED-Schutz konnte nicht gestartet werden.";
            return;
        }
        finally { _started.TrySetResult(); }
        try { Dispatcher.Run(); }
        catch (Exception ex) { _open = false; Log.Error("oled", ex); }
    }
}

/// <summary>Slow, endless movement of the hint on the black screen: starts in the middle, moves diagonally a few pixels
/// per step and bounces off the edges, so the text never rests on the same pixels.</summary>
public sealed class OledDrift
{
    /// <summary>Pixels per step (the overlay steps every 400 ms: about 5 px per second).</summary>
    public const double Speed = 2;
    private double _x = double.NaN, _y, _dx = Speed, _dy = Speed * 0.6;

    public (double X, double Y) Step(double width, double height, double itemWidth, double itemHeight)
    {
        var maxX = Math.Max(0, width - itemWidth);
        var maxY = Math.Max(0, height - itemHeight);
        if (double.IsNaN(_x)) { _x = maxX / 2; _y = maxY / 2; return (_x, _y); }
        _x += _dx; _y += _dy;
        if (_x <= 0 || _x >= maxX) { _dx = -_dx; _x = Math.Clamp(_x, 0, maxX); }
        if (_y <= 0 || _y >= maxY) { _dy = -_dy; _y = Math.Clamp(_y, 0, maxY); }
        return (_x, _y);
    }
}

/// <summary>The black window itself. Created, used and closed only on its <see cref="OledSession"/> thread.</summary>
internal sealed class OledOverlay : Window
{
    private const int HotkeyId = 1;
    private readonly DispatcherTimer _timer = new() { Interval = TimeSpan.FromMilliseconds(400) };
    private int _ticks;
    private readonly string _monitorId;
    private readonly bool _exitOnInput;
    private readonly OledHeartbeat _heartbeat;
    private uint _lastInput;
    private IntPtr _hotkeyWindow, _handle;
    /// <summary>The monitor the window covered exactly at the start; null when Windows did not accept its exact size.</summary>
    private MonitorInfo? _covered;
    /// <summary>Checks in a row (about 2 s) in which Windows did not take the window back onto its monitor.</summary>
    private const int RefusalsToEnd = 5;
    private int _refused;
    private readonly System.Windows.Controls.TextBlock _hint;
    private readonly System.Windows.Controls.Canvas _stage = new();
    private readonly OledDrift _drift = new();
    private static readonly System.Windows.Media.Brush Bright = Frozen(0x8a, 0x84, 0x88), Dim = Frozen(0x3a, 0x37, 0x39);
    private DateTime _hintUntil = DateTime.UtcNow.AddSeconds(10);
    private System.Windows.Point? _lastMouse;
    public OledOverlay(string monitorId, uint key, bool exitOnInput, OledHeartbeat heartbeat)
    {
        _monitorId = monitorId; _exitOnInput = exitOnInput; _heartbeat = heartbeat;
        Background = System.Windows.Media.Brushes.Black; WindowStyle = WindowStyle.None; ResizeMode = ResizeMode.NoResize;
        Topmost = true; ShowInTaskbar = false; ShowActivated = false; Cursor = System.Windows.Input.Cursors.None;
        // How to get the screen back: always on screen, so a screen turned black by accident never stays a mystery.
        // Brighter for 10 s after the start and whenever the mouse moves, otherwise dim grey; it drifts slowly across
        // the screen and bounces off the edges, so no pixel stays lit long enough to burn in.
        var letter = (char)key;
        _hint = new System.Windows.Controls.TextBlock
        {
            Text = Loc.English
                ? $"OLED protection is on\nClick, press Esc or Ctrl+Alt+Shift+{letter} to end it.\nOn the deck: tap the OLED tile"
                : $"OLED-Schutz ist aktiv\nKlicken, Esc oder Strg+Alt+Umschalt+{letter} beendet ihn.\nAuf dem Deck: OLED-Kachel antippen",
            Foreground = Bright, FontSize = 22, TextAlignment = System.Windows.TextAlignment.Center, LineHeight = 34,
        };
        _stage.Children.Add(_hint);
        Content = _stage;
        // A screenshot of the protected screen shows what lies below, not this black window (Windows 10 2004 and later).
        SourceInitialized += (_, _) => SetWindowDisplayAffinity(new WindowInteropHelper(this).Handle, ExcludeFromCapture);
        Loaded += (_, _) => Place();
        MouseMove += (_, e) =>
        {
            var at = e.GetPosition(this);
            if (_lastMouse is { } last && (Math.Abs(at.X - last.X) > 3 || Math.Abs(at.Y - last.Y) > 3)) _hintUntil = DateTime.UtcNow.AddSeconds(4);
            _lastMouse = at;
        };
        MouseLeftButtonDown += (_, _) => Close();
        MouseRightButtonDown += (_, _) => Close();
        _timer.Tick += (_, _) =>
        {
            var bright = DateTime.UtcNow < _hintUntil;
            _hint.Foreground = bright ? Bright : Dim;
            Cursor = bright ? System.Windows.Input.Cursors.Arrow : System.Windows.Input.Cursors.None;
            Place();
            // The monitor list is read only every 12th step (about 5 s): unplugging a monitor ends the protection anyway.
            if (_heartbeat.Lost || (++_ticks % 12 == 0 && !MonitorService.Read().Any(x => x.Id == _monitorId)) || (_exitOnInput && LastInputTime() != _lastInput)) { Close(); return; }
            // A monitor that dropped out for a moment (HDR, a cable) takes its windows to another one, and with the same
            // arrangement as before the protection stays on (OledService.Outlasts): back onto it, never dark elsewhere.
            // Windows may refuse while the monitor is still away, so only several refusals in a row end it.
            if (_covered is not { } monitor || MonitorService.KeepOn(this, monitor)) _refused = 0;
            else if (++_refused >= RefusalsToEnd)
            {
                Log.Error("oled-keep", new InvalidOperationException("Windows nimmt das schwarze Fenster nicht zurück auf seinen Monitor."));
                Close(); return;
            }
            KeepOnTop();
        };
        KeyDown += (_, e) => { if (e.Key == System.Windows.Input.Key.Escape) Close(); };
        Closed += (_, _) => { _timer.Stop(); if (_hotkeyWindow != IntPtr.Zero) UnregisterHotKey(_hotkeyWindow, HotkeyId); _hotkeyWindow = IntPtr.Zero; };
    }

    /// <summary>Creates the window handle without showing it, registers the emergency key (Ctrl+Alt+Shift+key) and moves
    /// the window onto the target monitor.</summary>
    public void Arm(uint key)
    {
        var monitor = MonitorService.Find(_monitorId);
        var handle = new WindowInteropHelper(this).EnsureHandle();
        HwndSource.FromHwnd(handle)?.AddHook((IntPtr hwnd, int message, IntPtr wparam, IntPtr lparam, ref bool handled) => { if (message == 0x0312) { handled = true; Close(); } return IntPtr.Zero; });
        // MOD_ALT | MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT
        if (RegisterHotKey(handle, HotkeyId, 0x4007, key)) _hotkeyWindow = handle;
        else throw new InvalidOperationException($"Der Notfall-Hotkey Strg + Alt + Umschalt + {(char)key} ist schon belegt. Wähle in den Einstellungen der OLED-Kachel einen anderen Buchstaben.");
        Settle(monitor);
    }

    /// <summary>Moves the window onto the monitor and starts the checks that keep it there.</summary>
    internal void Settle(MonitorInfo monitor)
    {
        MonitorService.Place(this, monitor);
        _handle = new WindowInteropHelper(this).Handle;
        _covered = MonitorService.Fits(_handle, monitor) ? monitor : null;
        _lastInput = LastInputTime();
        _timer.Start();
    }

    /// <summary>Windows puts every newly shown always-on-top window above the ones already there, so an error box
    /// ("git.exe - Application Error") or another program's dialog would otherwise stay visible on the protected screen.
    /// Each tick moves the black window back to the top of that layer, without taking focus.</summary>
    private void KeepOnTop()
    {
        // HWND_TOPMOST; SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER
        if (_handle != IntPtr.Zero) SetWindowPos(_handle, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200);
    }

    /// <summary>Moves the hint one drift step inside the window.</summary>
    private void Place()
    {
        _hint.Measure(new System.Windows.Size(double.PositiveInfinity, double.PositiveInfinity));
        var (x, y) = _drift.Step(ActualWidth, ActualHeight, _hint.DesiredSize.Width, _hint.DesiredSize.Height);
        System.Windows.Controls.Canvas.SetLeft(_hint, x);
        System.Windows.Controls.Canvas.SetTop(_hint, y);
    }

    private static System.Windows.Media.Brush Frozen(byte r, byte g, byte b)
    {
        var brush = new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(r, g, b));
        brush.Freeze(); // shared between overlay threads
        return brush;
    }

    private static uint LastInputTime() { var input = new LastInput { Size = (uint)Marshal.SizeOf<LastInput>() }; GetLastInputInfo(ref input); return input.Time; }
    [StructLayout(LayoutKind.Sequential)] private struct LastInput { public uint Size, Time; }
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int width, int height, uint flags);
    internal const uint ExcludeFromCapture = 0x11; // WDA_EXCLUDEFROMCAPTURE
    [DllImport("user32.dll")] private static extern bool SetWindowDisplayAffinity(IntPtr window, uint affinity);
    [DllImport("user32.dll")] private static extern bool GetLastInputInfo(ref LastInput info);
    [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr hwnd, int id);
}

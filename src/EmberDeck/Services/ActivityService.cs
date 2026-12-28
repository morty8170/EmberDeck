using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace EmberDeck.Services;

public static class ActivityService
{
    private static string _lastForeground = "";
    /// <summary>The program in front for shortcut cards that follow it (Steps/ProgramInFront), null while none does. Of its own
    /// besides "foreground": it names an app of the Store instead of Windows' frame around it.</summary>
    internal static Func<string?>? Front;
    public static object Read()
    {
        GetWindowThreadProcessId(GetForegroundWindow(), out var pid); var foreground = "";
        // No foreground window for a moment (pid 0 is the "Idle" process): keep the last known program.
        if (pid != 0) try { using var process = Process.GetProcessById((int)pid); foreground = process.ProcessName; } catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { /* the program ended in between: the last known one stays */ }
        foreground = _lastForeground = Foreground(foreground, _lastForeground);
        var input = new LastInput { Size = (uint)Marshal.SizeOf<LastInput>() }; GetLastInputInfo(ref input);
        var idleSeconds = unchecked((uint)Environment.TickCount - input.Time) / 1000;
        // Only the game processes the person listed ("Automatische Modi") and that run now leave the host, not the names
        // of every program on the PC. Without such names no process list is read at all; with them the list game
        // detection read in the last 10 s is enough (one enumeration every few seconds instead of an own one every update).
        var watched = _watched;
        string[] processes = watched.Length == 0 ? [] : Matches(watched, new HashSet<string>(Names(ProcessList.Recent(ProcessAge)), StringComparer.OrdinalIgnoreCase));
        return new { foreground, idleSeconds, processes, attention = Attention(ownForeground: pid == (uint)Environment.ProcessId), front = Front?.Invoke() };
    }

    /// <summary>How old the process list for the watched names may be (game detection reads one every 3 s).</summary>
    internal static readonly TimeSpan ProcessAge = TimeSpan.FromSeconds(10);

    /// <summary>The app the person works in: the foreground process, but EmberDeck itself (touching the panel) or no
    /// window keeps the app before it.</summary>
    internal static string Foreground(string current, string last) =>
        current.Length > 0 && !current.Equals("EmberDeck", StringComparison.OrdinalIgnoreCase) ? current : last;

    /// <summary>Running program names, each once regardless of case.</summary>
    internal static string[] Names(IEnumerable<ProcessList.Entry> processes) =>
        [.. processes.Select(p => p.Name).Distinct(StringComparer.OrdinalIgnoreCase)];

    private static volatile string[] _watched = [];
    /// <summary>Takes the game process names from the profile (settings.gameProcesses), sorted, so the running ones always
    /// come in the same order and an unchanged list is not sent again.</summary>
    public static void Watch(JsonNode? profile) => _watched = Watched(profile);
    internal static string[] Watched(JsonNode? profile) =>
        [.. (profile?["settings"]?["gameProcesses"] as JsonArray ?? []).Select(n => n is JsonValue v && v.TryGetValue<string>(out var s) ? Normalize(s) : "").Where(s => s.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(500).Order(StringComparer.Ordinal)];
    internal static string Normalize(string name) { var n = name.Trim().ToLowerInvariant(); return n.EndsWith(".exe", StringComparison.Ordinal) ? n[..^4] : n; }
    /// <summary>The watched names that are running (normalised like the interface does: lower case, without ".exe").</summary>
    internal static string[] Matches(IEnumerable<string> watched, IReadOnlySet<string> running) =>
        watched.Where(name => running.Contains(name)).ToArray();

    /// <summary>What Windows says about interruptions right now (the same check it uses before showing toasts): a game or
    /// video in full screen, a presentation, or an app that asked not to be disturbed. Standby's optional OLED protection
    /// waits while one of these applies. <paramref name="ownForeground"/>: EmberDeck's own borderless full-screen deck is
    /// in front (after a tap); Windows may report that as "busy", which would keep the OLED protection from ever starting,
    /// so it counts as normal (games are recognised on their own).</summary>
    internal static string Attention(int? state = null, bool ownForeground = false)
    {
        if (ownForeground) return "normal";
        if (state == null) { if (SHQueryUserNotificationState(out var value) != 0) return "unknown"; state = value; }
        return state switch
        {
            2 => "busy",          // QUNS_BUSY: full-screen app or "do not disturb" app
            3 => "fullscreen",    // QUNS_RUNNING_D3D_FULL_SCREEN
            4 => "presentation",  // QUNS_PRESENTATION_MODE
            6 => "quiet",         // QUNS_QUIET_TIME
            1 or 5 or 7 => "normal", // NOT_PRESENT (locked/screensaver), ACCEPTS_NOTIFICATIONS, APP
            _ => "unknown",
        };
    }
    [DllImport("shell32.dll")] private static extern int SHQueryUserNotificationState(out int state);
    [StructLayout(LayoutKind.Sequential)] private struct LastInput { public uint Size, Time; }
    [DllImport("user32.dll")] private static extern bool GetLastInputInfo(ref LastInput input);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);
}

/// <summary>Puts a Discord window (typically a stream opened with "Pop out") onto a monitor and back. Only real app
/// windows are offered: Discord's transparent overlay, tool and helper windows are left out. A minimised or maximised
/// window is restored first (moving it as it is shows nothing). On the dashboard's own monitor the window stays above
/// EmberDeck but leaves the menu bar free, so "Stream zurücklegen" stays reachable.</summary>
public sealed class DiscordService
{
    private readonly Dictionary<IntPtr, Placement> _positions = [];
    public bool Moved => _positions.Keys.Any(IsWindow);

    // ---------- Topmost after a crash: a moved window is remembered on disk until it is put back ----------
    /// <summary>A Discord window EmberDeck moved (and possibly made "always on top"): window handle, process id and the
    /// process start time, so a reused handle or process id of another program is never touched.</summary>
    internal sealed record MovedWindow(long Window, int Pid, long Started);
    private readonly List<MovedWindow> _remembered = [];
    private static string MovedPath => AppPaths.FilePath("discord-moved.json");

    /// <summary>EmberDeck ended without putting a Discord window back (crash, killed process): that window stays
    /// "always on top". On the next start every remembered window that still belongs to the same Discord process loses
    /// that state again.</summary>
    public DiscordService() => Heal(StillSame, handle => SetWindowPos(handle, new IntPtr(-2), 0, 0, 0, 0, 0x0002 | 0x0001 | 0x0010));

    internal void Heal(Func<MovedWindow, bool> stillThere, Action<IntPtr> release)
    {
        try
        {
            if (!File.Exists(MovedPath)) return;
            var saved = JsonSerializer.Deserialize<List<MovedWindow>>(File.ReadAllText(MovedPath), JsonOptions.Default) ?? [];
            foreach (var window in saved.Take(20)) if (stillThere(window)) release(new IntPtr(window.Window));
            File.Delete(MovedPath);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException) { Log.Error("discord-heal", ex); }
    }

    internal void Remember(MovedWindow window)
    {
        if (_remembered.Any(w => w.Window == window.Window)) return;
        _remembered.Add(window);
        try { File.WriteAllText(MovedPath, JsonSerializer.Serialize(_remembered, JsonOptions.Default)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("discord-remember", ex); }
    }

    private void Forget()
    {
        _remembered.Clear();
        try { if (File.Exists(MovedPath)) File.Delete(MovedPath); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("discord-remember", ex); }
    }

    private static long StartTicks(Process process) { try { return process.StartTime.ToUniversalTime().Ticks; } catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception) { return 0; } }

    private static bool StillSame(MovedWindow window)
    {
        var handle = new IntPtr(window.Window);
        if (!IsWindow(handle)) return false;
        GetWindowThreadProcessId(handle, out var pid);
        if (pid != window.Pid) return false;
        try { using var process = Process.GetProcessById(window.Pid); return IsDiscord(process.ProcessName) && StartTicks(process) == window.Started; }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return false; }
    }

    public object[] Windows()
    {
        var windows = new List<object>();
        EnumWindows((handle, _) =>
        {
            if (!IsCandidate(handle)) return true;
            GetWindowThreadProcessId(handle, out var pid);
            try
            {
                using var process = Process.GetProcessById((int)pid);
                if (!IsDiscord(process.ProcessName)) return true;
                var title = new StringBuilder(512); GetWindowText(handle, title, title.Capacity);
                if (title.Length > 0) windows.Add(new { id = handle.ToInt64().ToString(), title = title.ToString(), process = process.ProcessName, minimized = IsIconic(handle), moved = _positions.ContainsKey(handle) });
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { /* the window's program ended during the enumeration: skipped */ }
            return true;
        }, IntPtr.Zero);
        return windows.ToArray();
    }

    internal static bool IsDiscord(string process) => process.Equals("Discord", StringComparison.OrdinalIgnoreCase) || process.Equals("DiscordCanary", StringComparison.OrdinalIgnoreCase) || process.Equals("DiscordPTB", StringComparison.OrdinalIgnoreCase);

    /// <summary>A visible, unowned app window: no tool window, not click-through (WS_EX_TRANSPARENT, the in-game
    /// overlay), not "no activate" (helper and notification windows).</summary>
    internal static bool IsAppWindow(bool visible, IntPtr owner, int exStyle) =>
        visible && owner == IntPtr.Zero && (exStyle & (0x80 | 0x20 | 0x08000000)) == 0;
    private static bool IsCandidate(IntPtr handle) => IsAppWindow(IsWindowVisible(handle), GetWindow(handle, 4), GetWindowLong(handle, -20));

    /// <param name="onDashboard">The target is the monitor EmberDeck is on: keep the window above it.</param>
    /// <param name="reserveBottom">Physical pixels at the bottom of that monitor to leave free (EmberDeck's menu bar).</param>
    public void Move(string id, string monitor, bool onDashboard, int reserveBottom)
    {
        var handle = new IntPtr(long.Parse(id, System.Globalization.CultureInfo.InvariantCulture));
        if (!IsWindow(handle) || !IsCandidate(handle)) throw new InvalidOperationException("Discord-Fenster ist nicht mehr verfügbar.");
        GetWindowThreadProcessId(handle, out var pid);
        long started;
        using (var process = Process.GetProcessById((int)pid))
        {
            if (!IsDiscord(process.ProcessName)) throw new InvalidOperationException("Discord-Fenster ist nicht mehr verfügbar.");
            started = StartTicks(process);
        }
        var target = MonitorService.Find(monitor);
        Remember(new MovedWindow(handle.ToInt64(), (int)pid, started));
        if (!_positions.ContainsKey(handle))
        {
            var placement = new Placement { Length = Marshal.SizeOf<Placement>() };
            if (GetWindowPlacement(handle, ref placement)) _positions[handle] = placement;
        }
        if (IsIconic(handle) || IsZoomed(handle)) ShowWindow(handle, 9); // SW_RESTORE
        var reserve = onDashboard ? Math.Clamp(reserveBottom, 0, target.Height / 3) : 0;
        // HWND_TOPMOST above the dashboard, otherwise HWND_TOP; SWP_SHOWWINDOW
        SetWindowPos(handle, onDashboard ? new IntPtr(-1) : IntPtr.Zero, target.X, target.Y, target.Width, target.Height - reserve, 0x0040);
        SetForegroundWindow(handle);
    }

    public void Restore()
    {
        foreach (var (handle, placement) in _positions)
        {
            if (!IsWindow(handle)) continue;
            // HWND_NOTOPMOST; SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE
            SetWindowPos(handle, new IntPtr(-2), 0, 0, 0, 0, 0x0002 | 0x0001 | 0x0010);
            var saved = placement;
            SetWindowPlacement(handle, ref saved);
        }
        _positions.Clear();
        Forget();
    }

    private delegate bool EnumCallback(IntPtr handle, IntPtr param);
    [StructLayout(LayoutKind.Sequential)] private struct PointNative { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] private struct RectNative { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] private struct Placement { public int Length, Flags, ShowCmd; public PointNative MinPosition, MaxPosition; public RectNative NormalPosition; }
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumCallback callback, IntPtr param);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsZoomed(IntPtr handle);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr handle, uint command);
    [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr handle, int index);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr handle, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool GetWindowPlacement(IntPtr handle, ref Placement placement);
    [DllImport("user32.dll")] private static extern bool SetWindowPlacement(IntPtr handle, ref Placement placement);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr handle, StringBuilder title, int max);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int width, int height, uint flags);
}

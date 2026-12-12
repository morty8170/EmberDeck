using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace EmberDeck.Services;

/// <summary>Open application windows for the window switcher: list, bring to front, move to a monitor.</summary>
public sealed class WindowService
{
    private readonly Dictionary<string, string?> _icons = new(StringComparer.OrdinalIgnoreCase);

    public object[] List()
    {
        var own = Environment.ProcessId;
        var windows = new List<object>();
        EnumWindows((handle, _) =>
        {
            if (!IsUsable(handle)) return true;
            GetWindowThreadProcessId(handle, out var pid);
            if (pid == own) return true;
            var title = new StringBuilder(512); GetWindowText(handle, title, title.Capacity);
            if (title.Length == 0) return true;
            string process = "", path = "";
            try { using var p = Process.GetProcessById((int)pid); process = p.ProcessName; try { path = p.MainModule?.FileName ?? ""; } catch (System.ComponentModel.Win32Exception) { } }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return true; }
            if (process is "TextInputHost" or "ApplicationFrameHost" or "ShellExperienceHost" or "SearchHost" or "StartMenuExperienceHost") return true;
            windows.Add(new { id = handle.ToInt64().ToString(), title = title.ToString(), process, minimized = IsIconic(handle), icon = Icon(path) });
            return true;
        }, IntPtr.Zero);
        return windows.Take(40).ToArray();
    }

    public void Focus(string id)
    {
        var handle = Find(id);
        if (IsIconic(handle)) ShowWindow(handle, 9);
        if (!SetForegroundWindow(handle)) throw new InvalidOperationException(Refused);
    }
    // Windows refuses this for windows of programs running with higher rights (e.g. Task Manager); say so.
    private const string Refused = "Das Fenster läuft mit höheren Rechten. Windows lässt EmberDeck es nicht steuern.";

    public void MoveTo(string id, string monitorId)
    {
        var handle = Find(id);
        var target = MonitorService.Find(monitorId);
        ShowWindow(handle, 9);
        if (!SetWindowPos(handle, IntPtr.Zero, target.X, target.Y, Math.Min(target.Width, 1600), Math.Min(target.Height, 1000), 0x0040)) throw new InvalidOperationException(Refused);
        ShowWindow(handle, 3);
        SetForegroundWindow(handle);
    }

    private IntPtr Find(string id)
    {
        if (!long.TryParse(id, out var raw)) throw new InvalidDataException("Ungültiges Fenster.");
        var handle = new IntPtr(raw);
        if (!IsWindow(handle) || !IsUsable(handle)) throw new InvalidOperationException("Das Fenster ist nicht mehr geöffnet.");
        return handle;
    }

    private static bool IsUsable(IntPtr handle)
    {
        if (!IsWindowVisible(handle) || GetWindow(handle, 4) != IntPtr.Zero) return false; // owned popups
        var style = GetWindowLongPtr(handle, -20).ToInt64();
        if ((style & 0x80) != 0) return false; // WS_EX_TOOLWINDOW
        return DwmGetWindowAttribute(handle, 14, out var cloaked, sizeof(int)) != 0 || cloaked == 0; // DWMWA_CLOAKED
    }

    private string? Icon(string path)
    {
        if (path.Length == 0) return null;
        if (_icons.TryGetValue(path, out var cached)) return cached;
        var png = GameService.ExeIcon(path, 48);
        return _icons[path] = png is { Length: > 0 and < 200_000 } ? "data:image/png;base64," + Convert.ToBase64String(png) : null;
    }

    private delegate bool EnumCallback(IntPtr handle, IntPtr param);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumCallback callback, IntPtr param);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr handle, uint command);
    [DllImport("user32.dll")] private static extern IntPtr GetWindowLongPtr(IntPtr handle, int index);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr handle, StringBuilder title, int max);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr handle, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr handle, int attribute, out int value, int size);
}

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace EmberDeck.Services;

/// <summary>Open application windows for the window switcher: list, bring to front, move to a monitor. Icons go out as
/// short addresses of <see cref="IconStore"/>, not as data URIs in every list.</summary>
public sealed class WindowService(IconStore? icons = null)
{
    private readonly IconStore _icons = icons ?? new IconStore();

    public void Attach(Microsoft.Web.WebView2.Core.CoreWebView2 core) => _icons.Attach(core);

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
            try { using var p = Process.GetProcessById((int)pid); process = p.ProcessName; try { path = p.MainModule?.FileName ?? ""; } catch (System.ComponentModel.Win32Exception) { /* an elevated or protected program: listed without its path */ } }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return true; }
            if (process is "TextInputHost" or "ApplicationFrameHost" or "ShellExperienceHost" or "SearchHost" or "StartMenuExperienceHost") return true;
            // "process" stays what Windows runs (steps look for it); "app" is only there when that is no name for people.
            var app = PackagedApps.Technical(process) ? PackagedApps.Name(path) : null;
            windows.Add(new { id = handle.ToInt64().ToString(), title = title.ToString(), process, app, minimized = IsIconic(handle), icon = _icons.Address(path) });
            return true;
        }, IntPtr.Zero);
        return windows.Take(40).ToArray();
    }

    /// <summary>The programs with a window open now, by file or app id, for the shortcut editor's list (Steps/ProgramList):
    /// never a title. A program with higher rights is named, too.</summary>
    internal IReadOnlyList<Steps.OpenProgram> OpenPrograms()
    {
        var own = Environment.ProcessId;
        var found = new List<Steps.OpenProgram>();
        EnumWindows((handle, _) =>
        {
            if (!IsUsable(handle) || GetWindowTextLength(handle) == 0) return true;
            GetWindowThreadProcessId(handle, out var pid);
            if (pid == own) return true;
            var program = new Steps.OpenProgram(Steps.WindowOwner.Path(handle), Steps.WindowOwner.AppId(handle));
            // Windows' own frames without an app inside, the desktop and the text input are no programs to start.
            if (Path.GetFileNameWithoutExtension(program.Path) is not ("TextInputHost" or "ApplicationFrameHost" or "ShellExperienceHost" or "SearchHost" or "StartMenuExperienceHost")) found.Add(program);
            return found.Count < 100;
        }, IntPtr.Zero);
        return [.. found.Distinct()];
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

    private delegate bool EnumCallback(IntPtr handle, IntPtr param);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumCallback callback, IntPtr param);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr handle, uint command);
    [DllImport("user32.dll")] private static extern IntPtr GetWindowLongPtr(IntPtr handle, int index);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr handle, StringBuilder title, int max);
    [DllImport("user32.dll", EntryPoint = "GetWindowTextLengthW")] private static extern int GetWindowTextLength(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr handle, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr handle, int attribute, out int value, int size);
}

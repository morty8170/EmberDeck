using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>
/// Keeps the Windows taskbar off the EmberDeck panel. Windows 11 shows a taskbar on every display by
/// default ("Taskleiste auf allen Bildschirmen anzeigen"); on the panel it covers the dock whenever
/// another window has the focus and slides in on an upward swipe. While the option is on and the panel
/// is the only secondary display, EmberDeck turns that Windows setting off (remembering the previous value so
/// switching the option off restores it); with more secondary displays the global setting stays on and only the
/// panel's taskbar is hidden. A secondary taskbar that still sits on the panel is hidden until Explorer restarts,
/// and shown again when EmberDeck closes. A taskbar on the primary display cannot be removed; Windows hides it there
/// while EmberDeck is the full-screen foreground window.
/// </summary>
public static class TaskbarService
{
    private const string AdvancedKey = @"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced";
    private const string Value = "MMTaskbarEnabled";
    private static readonly List<IntPtr> Hidden = [];
    /// <summary>Previous Windows value ("none" = not set), also read by the uninstaller to restore it.</summary>
    private static string StatePath => AppPaths.FilePath("taskbar-previous.txt");

    /// <summary>The situation the Windows setting was last decided for: the registry is only read or written again when
    /// the option, the panel or the number of monitors changes, not with every update.</summary>
    private static string? _settingFor;

    /// <summary>The Windows setting "taskbar on all displays" is global. EmberDeck switches it off only when the panel is
    /// the one and only secondary display; with more secondary displays it would also take the taskbar from the others,
    /// so then only the panel's own taskbar window is hidden.</summary>
    internal static bool UseGlobalSetting(int secondaryDisplays) => secondaryDisplays == 1;

    /// <summary>This process hid a taskbar or decided the Windows setting (it is the panel deck); and whether it has looked
    /// once (DeckScope.RestoreTaskbar).</summary>
    private static bool _changedHere, _looked;

    /// <summary>Whether this copy may give the taskbar back now: what it changed itself, or once at its first look when
    /// no other EmberDeck runs (a crash left the setting off). Another copy in a window never undoes the panel deck's.</summary>
    private static bool MayRestore()
    {
        var first = !_looked; _looked = true;
        return DeckScope.RestoreTaskbar(_changedHere, first, !_changedHere && first && DeckScope.OthersRunning());
    }

    public static void Apply(IntPtr window, bool enabled)
    {
        try
        {
            if (!enabled) { _settingFor = null; if (MayRestore()) { Restore(); _changedHere = false; } return; }
            _looked = true;
            var monitor = MonitorFromWindow(window, 2);
            if (monitor == IntPtr.Zero || IsPrimary(monitor)) return;
            _changedHere = true;
            var secondaries = System.Windows.Forms.Screen.AllScreens.Count(s => !s.Primary);
            var situation = $"{monitor}|{secondaries}";
            if (_settingFor != situation)
            {
                if (UseGlobalSetting(secondaries)) SwitchSettingOff();
                else RestoreSetting();
                _settingFor = situation;
            }
            // The running Explorer only reads the setting on restart (and with several secondary displays it stays on):
            // hide its taskbar on the panel now. Explorer re-creates it after a restart, so this runs with every update.
            for (var tray = FindWindowEx(IntPtr.Zero, IntPtr.Zero, "Shell_SecondaryTrayWnd", null); tray != IntPtr.Zero; tray = FindWindowEx(IntPtr.Zero, tray, "Shell_SecondaryTrayWnd", null))
                if (MonitorFromWindow(tray, 2) == monitor && IsWindowVisible(tray)) { ShowWindow(tray, 0); if (!Hidden.Contains(tray)) Hidden.Add(tray); }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException) { Log.Error("taskbar", ex); }
    }

    private static void SwitchSettingOff()
    {
        using var key = Registry.CurrentUser.CreateSubKey(AdvancedKey);
        var current = key.GetValue(Value);
        if (current is not int set || set != 0)
        {
            if (!File.Exists(StatePath)) File.WriteAllText(StatePath, current is int value ? value.ToString(System.Globalization.CultureInfo.InvariantCulture) : "none");
            key.SetValue(Value, 0, RegistryValueKind.DWord);
        }
    }

    /// <summary>Shows the taskbars EmberDeck hid on the panel again (when EmberDeck closes). The Windows setting stays as
    /// it is; it only ever concerns the panel, see <see cref="UseGlobalSetting"/>.</summary>
    public static void ShowHidden()
    {
        foreach (var tray in Hidden) if (IsWindow(tray)) ShowWindow(tray, 8);
        Hidden.Clear();
    }

    /// <summary>EmberDeck ends: gives back what this copy changed; a copy that changed nothing gives the setting back only
    /// when no other EmberDeck runs (the panel deck of another copy keeps its panel free).</summary>
    public static void RestoreOnExit()
    {
        if (_changedHere || !DeckScope.OthersRunning()) Restore();
        else ShowHidden();
    }

    /// <summary>Gives back what EmberDeck changed: the Windows setting and any taskbar it hid.</summary>
    public static void Restore()
    {
        ShowHidden();
        RestoreSetting();
    }

    private static void RestoreSetting()
    {
        if (!File.Exists(StatePath)) return;
        var previous = File.ReadAllText(StatePath).Trim();
        using (var key = Registry.CurrentUser.CreateSubKey(AdvancedKey))
        {
            if (int.TryParse(previous, out var value)) key.SetValue(Value, value, RegistryValueKind.DWord);
            else key.DeleteValue(Value, false);
        }
        File.Delete(StatePath);
    }

    private static bool IsPrimary(IntPtr monitor)
    {
        var info = new MonitorInfo { Size = Marshal.SizeOf<MonitorInfo>() };
        return GetMonitorInfo(monitor, ref info) && (info.Flags & 1) != 0;
    }

    [StructLayout(LayoutKind.Sequential)] private struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] private struct MonitorInfo { public int Size; public Rect Monitor, Work; public uint Flags; }
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
    [DllImport("user32.dll")] private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string? title);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr window);
}

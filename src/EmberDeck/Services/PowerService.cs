using System.Diagnostics;
using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>PC actions for the power tiles: lock, sleep, hibernate, sign out, restart, shut down, screens off.</summary>
public static class PowerService
{
    public static readonly string[] Actions = ["lock", "sleep", "hibernate", "logoff", "restart", "shutdown", "displayoff"];

    // Debug builds never lock, sleep, end or darken the session by themselves: scripts click in test hosts, and one hit the tile
    // "Neustart" by a part of its name. "--pc-actions" allows it for a trial by hand. A release does not know that word and refuses
    // nothing here; only the sentence of the refusal below is in it as well, and is never said.
#if DEBUG
    private static bool Allowed(IEnumerable<string> arguments) => arguments.Contains("--pc-actions");
#else
    private static bool Allowed(IEnumerable<string> _) => true;
#endif

    /// <summary>Refuses an action nobody knows, and in a test build every action. Does nothing itself, so a test may call it.</summary>
    /// <param name="arguments">What EmberDeck was started with.</param>
    internal static void Check(string action, IEnumerable<string> arguments)
    {
        if (!Actions.Contains(action)) throw new InvalidOperationException("Unbekannte PC-Aktion.");
        if (!Allowed(arguments)) throw new InvalidOperationException(Loc.T("Diese Testversion führt keine PC-Aktionen aus.", "This test build runs no PC actions."));
    }

    /// <summary>The only way to the session: the PC actions card, a step, a keyboard shortcut and a device all end here
    /// ("power.action"). Never called by a test (PowerGuardTests).</summary>
    /// <param name="window">EmberDeck's own window: "Bildschirme aus" is posted to it (see <see cref="DisplayOff"/>).</param>
    public static bool Run(string action, IntPtr window = default)
    {
        Check(action, Environment.GetCommandLineArgs());
        switch (action)
        {
            case "lock": return LockWorkStation();
            // Sleep/hibernate: SetSuspendState(hibernate, force=false, disableWakeEvent=false).
            case "sleep": return SetSuspendState(false, false, false);
            case "hibernate": return SetSuspendState(true, false, false);
            case "logoff": return Shutdown("/l");
            case "restart": return Shutdown("/r /t 0");
            case "shutdown": return Shutdown("/s /t 0");
            case "displayoff": return DisplayOff(window);
            default: throw new InvalidOperationException("Unbekannte PC-Aktion.");
        }
    }

    /// <summary>All monitors into power saving; any input wakes them again. The command goes to EmberDeck's own window as a
    /// posted message (its default handling switches the displays off), not as a broadcast that waits for every window
    /// on the PC: one hanging program used to freeze the dashboard. Without a window nothing is sent (a posted message
    /// without a window would land in the thread's own queue).</summary>
    internal static bool DisplayOff(IntPtr window) =>
        window != IntPtr.Zero && PostMessage(window, WmSysCommand, new IntPtr(ScMonitorPower), new IntPtr(2));

    internal const int WmSysCommand = 0x0112, ScMonitorPower = 0xF170;

    private static bool Shutdown(string arguments)
    {
        using var process = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "shutdown.exe"), arguments) { UseShellExecute = false, CreateNoWindow = true });
        return process != null;
    }

    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool LockWorkStation();
    [DllImport("powrprof.dll")] [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetSuspendState([MarshalAs(UnmanagedType.Bool)] bool hibernate, [MarshalAs(UnmanagedType.Bool)] bool force, [MarshalAs(UnmanagedType.Bool)] bool disableWake);
    [DllImport("user32.dll", EntryPoint = "PostMessageW")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool PostMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);
}

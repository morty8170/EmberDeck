# Closes an EmberDeck this run started (Test-UI.ps1, Test-Installer.ps1, Test-Fit.ps1, Test-Layout.ps1, Test-Studio.ps1,
# Update-Showcase.ps1) the way the setup does: WM_CLOSE to its window, found by title and process in Windows' list of
# windows (FindWindow also returns Explorer's stand-ins with the same title). A host without a taskbar button,
# the normal state, has no "main window" for Windows, so CloseMainWindow and taskkill did nothing and every host was
# killed. A killed host leaves its frame measurement (an ETW session "EmberDeck-FPS-<hash>") running in Windows until the
# next restart; enough of them and no EmberDeck on the PC could measure frames any more.
# Stopped by force only when the host does not end in time.
param([Parameter(Mandatory)][Diagnostics.Process]$Process, [int]$WaitSeconds = 8)
if ($Process.HasExited) { return }
if (-not ('EmberDeckHostWindow' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class EmberDeckHostWindow
{
    delegate bool Each(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
    public static bool Close(int id)
    {
        bool sent = false;
        EnumWindows((window, data) =>
        {
            uint owner; GetWindowThreadProcessId(window, out owner);
            if (owner != id) return true;
            var title = new StringBuilder(64); GetWindowText(window, title, title.Capacity);
            if (title.ToString() == "EmberDeck" && PostMessage(window, 0x0010, IntPtr.Zero, IntPtr.Zero)) sent = true;
            return true;
        }, IntPtr.Zero);
        return sent;
    }
}
'@
}
if (-not ([EmberDeckHostWindow]::Close($Process.Id) -and $Process.WaitForExit($WaitSeconds * 1000))) {
    Stop-Process -Id $Process.Id -ErrorAction SilentlyContinue
    $null = $Process.WaitForExit(5000)
}

using System.Diagnostics;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>
/// "EmberDeck vollständig entfernen" (Hilfe &amp; Info). What EmberDeck changed for the signed-in user is taken back by
/// the app itself, as that user: the autostart entry, the Claude hooks, the taskbar setting (on exit, TaskbarService)
/// and, if asked, the saved credentials and the data folder. Then Inno's uninstaller removes the program. Started from
/// Windows Settings instead, an uninstaller elevated with another administrator's account would work in that account's
/// profile, which Inno cannot avoid (it knows no "original user" when uninstalling).
/// </summary>
public static class SelfRemoval
{
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    /// <summary>Inno's uninstaller next to EmberDeck.exe (unins000.exe with its .dat); null for portable and development copies.</summary>
    internal static string? Uninstaller(string directory)
    {
        try
        {
            if (!Directory.Exists(directory)) return null;
            return Directory.EnumerateFiles(directory, "unins*.exe").Order(StringComparer.OrdinalIgnoreCase)
                .FirstOrDefault(exe => File.Exists(Path.ChangeExtension(exe, ".dat")));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>Only copies installed by Setup can be removed from the app.</summary>
    public static bool Available => !AppPaths.Portable && !AppPaths.Isolated && Uninstaller(AppContext.BaseDirectory) != null;

    /// <summary>Silent (the person confirmed in the app; Windows still asks for admin rights for all users) and with
    /// /USERDONE=1, so the uninstaller skips what the app already did in the right profile.</summary>
    internal static ProcessStartInfo UninstallerStart(string uninstaller) =>
        new(uninstaller, "/SILENT /USERDONE=1") { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(uninstaller)! };

    /// <summary>Removes this copy's autostart entry and returns what it was (null when there was none for this copy).</summary>
    internal static string? RemoveAutostart(string directory)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKey, writable: true);
            if (key?.GetValue("EmberDeck") is not string entry) return null;
            // The entry may carry --autostart after the quoted path; only an entry for this copy is ours to remove.
            if (!entry.Contains(Path.Combine(directory, "EmberDeck.exe"), StringComparison.OrdinalIgnoreCase)) return null;
            key.DeleteValue("EmberDeck", throwOnMissingValue: false);
            return entry;
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { Log.Error("uninstall-autostart", ex); return null; }
    }

    internal static void RestoreAutostart(string entry)
    {
        try { using var key = Registry.CurrentUser.CreateSubKey(RunKey); key.SetValue("EmberDeck", entry); }
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { Log.Error("uninstall-autostart", ex); }
    }

    /// <summary>
    /// PowerShell that deletes the data folder once this EmberDeck has exited and the uninstaller has removed the
    /// program file. If the program is still there after 30 minutes (the uninstall failed), the data stays. Directory
    /// deletion through .NET removes links inside the folder without following them.
    /// </summary>
    internal static string CleanupScript(int processId, string programFile, string dataFolder)
    {
        static string Quote(string text) => "'" + text.Replace("'", "''") + "'";
        return string.Join("\n",
            "$ErrorActionPreference = 'SilentlyContinue'",
            $"Wait-Process -Id {processId} -Timeout 120",
            "$deadline = (Get-Date).AddMinutes(30)",
            $"while ((Test-Path -LiteralPath {Quote(programFile)}) -and (Get-Date) -lt $deadline) {{ Start-Sleep -Seconds 2 }}",
            $"if (Test-Path -LiteralPath {Quote(programFile)}) {{ exit 1 }}",
            $"for ($i = 0; $i -lt 15 -and (Test-Path -LiteralPath {Quote(dataFolder)}); $i++) {{ try {{ [IO.Directory]::Delete({Quote(dataFolder)}, $true) }} catch {{ Start-Sleep -Seconds 2 }} }}");
    }

    /// <summary>Starts the cleanup hidden, as the signed-in user, by full path (never a bare "powershell.exe").</summary>
    internal static void StartCleanup(string programFile, string dataFolder)
    {
        var script = CleanupScript(Environment.ProcessId, programFile, dataFolder);
        var encoded = Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(script));
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded }) start.ArgumentList.Add(arg);
        Process.Start(start)?.Dispose();
    }
}

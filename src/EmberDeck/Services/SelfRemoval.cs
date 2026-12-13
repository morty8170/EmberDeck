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
    /// What the hidden clean-up decides once the uninstaller has ended. Inno's uninstaller starts without admin rights and
    /// asks Windows itself (its first phase, <see cref="Uninstaller"/>, lives until the elevated second phase is done),
    /// so whether the program was really removed is only known then. Program file still there (Windows prompt declined,
    /// uninstall failed): <see cref="Autostart"/> and the Claude hooks (<see cref="RestoreHooks"/>: program and
    /// arguments) are put back. Program file gone: <see cref="CredentialTargets"/> and, with <see cref="DeleteData"/>, the
    /// data folder are deleted.
    /// </summary>
    internal sealed record Cleanup(int AppProcess, int Uninstaller, string ProgramFile, string DataFolder, bool DeleteData,
        string? Autostart, IReadOnlyList<string>? RestoreHooks, IReadOnlyList<string> CredentialTargets)
    {
        /// <summary>How long the program file may still take to disappear after the uninstaller ended.</summary>
        public TimeSpan Grace { get; init; } = TimeSpan.FromSeconds(30);
        /// <summary>The longest wait for the uninstaller (a Windows prompt nobody answers).</summary>
        public TimeSpan UninstallerLimit { get; init; } = TimeSpan.FromHours(1);
        /// <summary>The pairing secrets of the phone/tablet display (remote-devices.bin). Deleted whenever the program is gone,
        /// whether or not the data folder stays; the same condition removes a per-user firewall rule of this exe. Null: untouched.</summary>
        public string? RemoteDevicesFile { get; init; }
        /// <summary>The folder of Google's Android tools EmberDeck loaded for the USB mode (data folder, tools – the whole
        /// folder, so an interrupted download or an older copy set aside goes as well): deleted whenever the program is
        /// gone, like the pairing secrets – they belong to EmberDeck, not to the person's data. Null: untouched.</summary>
        public string? AdbToolsFolder { get; init; }
    }

    /// <summary>remote-devices.bin, the damaged copy RemoteDeviceStore sets aside (".broken") and its unfinished write
    /// (".tmp"): all three hold pairing secrets.</summary>
    internal static string[] RemoteDevicesFiles(string file) => [file, file + ".broken", file + ".tmp"];

    /// <summary>The display names of the firewall rule (installed copy, isolated test copy).</summary>
    private static readonly string[] FirewallRuleNames = ["EmberDeck Remote Display", "EmberDeck Remote Display (test copy)"];

    /// <summary>
    /// PowerShell for <see cref="Cleanup"/>: waits for this EmberDeck and the uninstaller, then either puts back what the
    /// app took back or deletes credentials (cmdkey, as the signed-in user) and the data folder. Without a known
    /// uninstaller process it waits up to 30 minutes for the program file. Directory deletion through .NET removes links
    /// inside the folder without following them. Single quotes in values are doubled, so none can end a string.
    /// </summary>
    internal static string CleanupScript(Cleanup c)
    {
        static string Quote(string text) => "'" + text.Replace("'", "''") + "'";
        var program = Quote(c.ProgramFile);
        var lines = new List<string>
        {
            "$ErrorActionPreference = 'SilentlyContinue'",
            $"Wait-Process -Id {c.AppProcess} -Timeout 120",
            c.Uninstaller > 0
                ? $"Wait-Process -Id {c.Uninstaller} -Timeout {(int)c.UninstallerLimit.TotalSeconds}; $deadline = (Get-Date).AddSeconds({(int)Math.Ceiling(c.Grace.TotalSeconds)})"
                : "$deadline = (Get-Date).AddMinutes(30)",
            $"while ((Test-Path -LiteralPath {program}) -and (Get-Date) -lt $deadline) {{ Start-Sleep -Milliseconds 500 }}",
            $"if (Test-Path -LiteralPath {program}) {{",
        };
        if (c.Autostart != null) lines.Add($"  Set-ItemProperty -LiteralPath {Quote("HKCU:\\" + RunKey)} -Name 'EmberDeck' -Value {Quote(c.Autostart)}");
        if (c.RestoreHooks is { Count: > 0 } hooks) lines.Add($"  & {Quote(hooks[0])} {string.Join(" ", hooks.Skip(1).Select(Quote))} > $null");
        lines.Add("  exit 1");
        lines.Add("}");
        if (c.RemoteDevicesFile != null)
        {
            // Pairing secrets never outlive the program, even when the person keeps the rest of the data: the file, a
            // damaged copy set aside and an unfinished write.
            foreach (var file in RemoteDevicesFiles(c.RemoteDevicesFile)) lines.Add($"try {{ [IO.File]::Delete({Quote(file)}) }} catch {{ }}");
        }
        // EmberDeck's download of Google's platform-tools goes with the program (a link inside is removed, not followed).
        // An adb server EmberDeck started from there may still run (the app's stop had only a moment): ended first, as
        // the signed-in user – only programs from that very folder.
        if (c.AdbToolsFolder != null)
        {
            var tools = Quote(Path.TrimEndingDirectorySeparator(c.AdbToolsFolder) + Path.DirectorySeparatorChar);
            lines.Add($"try {{ Get-CimInstance Win32_Process | Where-Object {{ $_.ExecutablePath -and $_.ExecutablePath.StartsWith({tools}, [StringComparison]::OrdinalIgnoreCase) }} | " +
                "ForEach-Object { Stop-Process -Id $_.ProcessId -Force } } catch { }");
            lines.Add($"try {{ [IO.Directory]::Delete({Quote(c.AdbToolsFolder)}, $true) }} catch {{ }}");
        }
        if (c.DeleteData)
        {
            var cmdkey = Quote(Path.Combine(Environment.SystemDirectory, "cmdkey.exe"));
            foreach (var target in c.CredentialTargets) lines.Add($"& {cmdkey} {Quote("/delete:" + target)} > $null");
            var data = Quote(c.DataFolder);
            lines.Add($"for ($i = 0; $i -lt 15 -and (Test-Path -LiteralPath {data}); $i++) {{ try {{ [IO.Directory]::Delete({data}, $true) }} catch {{ Start-Sleep -Seconds 2 }} }}");
        }
        if (c.RemoteDevicesFile != null)
        {
            // Last, after everything that needs no answer: a rule from a per-user installation needs admin rights to go,
            // asked only when such a rule for this exe exists (an all-users uninstaller removed its own rule already). The
            // prompt waits for the person, so nothing else may wait behind it. Best effort: a declined prompt leaves the
            // rule, which only allows the private local subnet to reach a program that no longer exists.
            var netsh = Quote(Path.Combine(Environment.SystemDirectory, "netsh.exe"));
            var exe = Quote(c.ProgramFile);
            foreach (var name in FirewallRuleNames)
            {
                lines.Add($"try {{ $shown = (& {netsh} advfirewall firewall show rule {Quote("name=" + name)} verbose) -join \"`n\"; " +
                    $"if ($shown.IndexOf({exe}, [StringComparison]::OrdinalIgnoreCase) -ge 0) {{ " +
                    $"Start-Process -FilePath {netsh} -ArgumentList {Quote($"advfirewall firewall delete rule name=\"{name}\" program=\"{c.ProgramFile}\"")} -Verb RunAs -WindowStyle Hidden -Wait }} }} catch {{ }}");
            }
        }
        return string.Join("\n", lines);
    }

    /// <summary>Starts the cleanup hidden, as the signed-in user, by full path (never a bare "powershell.exe").</summary>
    internal static void StartCleanup(Cleanup cleanup)
    {
        var script = CleanupScript(cleanup);
        var encoded = Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(script));
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded }) start.ArgumentList.Add(arg);
        Process.Start(start)?.Dispose();
    }
}

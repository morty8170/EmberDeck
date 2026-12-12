using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace EmberDeck.Services;

public static class LauncherService
{
    public static async Task RunAsync(JsonNode action)
    {
        if (action["steps"] is JsonArray steps)
        {
            if (steps.Count is 0 or > 12) throw new InvalidDataException("Aktionsketten benötigen 1 bis 12 Schritte.");
            Confirm(Loc.T("Aktionskette ausführen?", "Run action chain?"), action.ToJsonString(JsonOptions.Pretty));
            foreach (var step in steps) if (step != null) { if (step["steps"] != null) throw new InvalidDataException("Verschachtelte Aktionsketten sind nicht erlaubt."); await ExecuteAsync(step); }
            return;
        }
        if (RequiresConfirmation(action) && !ConfirmedBefore(action))
        {
            Confirm(Loc.T("Aktion ausführen?", "Run action?"), action.ToJsonString(JsonOptions.Pretty));
            RememberConfirmed(action);
        }
        await ExecuteAsync(action);
    }
    /// <summary>Key combinations confirmed in this run. A keyboard shortcut tile asks once per combination and run instead
    /// of on every tap: the question took the focus from the program the keys were meant for (a game in exclusive full
    /// screen even minimised). Keys cannot start programs by themselves; a chain of keys still asks every time, and a
    /// tile marked "always ask" too. Nothing is stored: after a restart the first tap asks again.</summary>
    private static readonly HashSet<string> ConfirmedHotkeys = new(StringComparer.OrdinalIgnoreCase);
    internal static bool ConfirmedBefore(JsonNode action)
    {
        if (action["type"]?.GetValue<string>() != "hotkey" || action["confirm"]?.GetValue<bool>() == true || !string.IsNullOrWhiteSpace(action["arguments"]?.GetValue<string>())) return false;
        lock (ConfirmedHotkeys) return ConfirmedHotkeys.Contains(action["target"]?.GetValue<string>() ?? "");
    }
    internal static void RememberConfirmed(JsonNode action)
    {
        if (action["type"]?.GetValue<string>() != "hotkey" || action["confirm"]?.GetValue<bool>() == true) return;
        lock (ConfirmedHotkeys) ConfirmedHotkeys.Add(action["target"]?.GetValue<string>() ?? "");
    }
    /// <summary>Set by the dashboard: gives the foreground back to the program that was in front before EmberDeck (true
    /// when it switched), so a keyboard shortcut reaches that program and not EmberDeck itself.</summary>
    public static Func<bool>? BeforeKeys;
    public static bool RequiresConfirmation(JsonNode action)
    {
        var type = action["type"]?.GetValue<string>();
        var target = action["target"]?.GetValue<string>() ?? "";
        var workingDirectory = action["workingDirectory"]?.GetValue<string>();
        return type is "script" or "hotkey" || !string.IsNullOrWhiteSpace(action["arguments"]?.GetValue<string>()) || action["confirm"]?.GetValue<bool>() == true
            // A start folder other than the program's own folder decides which DLLs and files the program finds.
            || (!string.IsNullOrWhiteSpace(workingDirectory) && !string.Equals(Path.TrimEndingDirectorySeparator(workingDirectory), Path.GetDirectoryName(target), StringComparison.OrdinalIgnoreCase))
            // Network folders are opened only after a look at the address (opening authenticates to that host).
            || (type == "folder" && IsNetworkPath(target));
    }
    /// <summary>UNC, WebDAV and device paths (\\server\share, \\?\, \\.\). Checked before any file access, so no SMB login is triggered.</summary>
    public static bool IsNetworkPath(string path) => path.Length >= 2 && path[0] is '\\' or '/' && path[1] is '\\' or '/';
    /// <summary>Programs, scripts and start folders must be absolute paths on a drive letter that exists. UNC, WebDAV and
    /// device paths are refused before any file access, so a profile cannot make Windows log in to a foreign host.</summary>
    public static void RequireDrivePath(string path, string what)
    {
        // Only "X:\..." (or "X:/..."): no UNC, WebDAV, device (\\?\, \??\) or relative forms.
        var onDrive = path.Length >= 3 && char.IsAsciiLetter(path[0]) && path[1] == ':' && path[2] is '\\' or '/';
        if (string.IsNullOrWhiteSpace(path) || !onDrive || IsNetworkPath(path) || !Path.IsPathFullyQualified(path))
            throw new InvalidDataException($"{what}: nur vollständige Pfade auf einem Laufwerk sind erlaubt (keine Netzwerkadressen).");
        var root = Path.GetPathRoot(path);
        if (root == null || new DriveInfo(root).DriveType is DriveType.NoRootDirectory or DriveType.Unknown)
            throw new InvalidDataException($"{what}: Laufwerk {root} ist nicht vorhanden.");
    }
    private static void Confirm(string title, string details)
    {
        if (MessageBox.Show(details, title, System.Windows.MessageBoxButton.OKCancel, System.Windows.MessageBoxImage.Warning, System.Windows.MessageBoxResult.Cancel) != System.Windows.MessageBoxResult.OK) throw new OperationCanceledException("Aktion abgebrochen.");
    }
    private static Task ExecuteAsync(JsonNode action)
    {
        var target = action["target"]?.GetValue<string>() ?? "";
        switch (action["type"]?.GetValue<string>())
        {
            case "url":
                if (!Uri.TryCreate(target, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https")) throw new InvalidDataException("Nur HTTP- und HTTPS-Webseiten sind erlaubt.");
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); break;
            case "folder":
                // Network folders are allowed, but only after the confirmation in RunAsync (RequiresConfirmation).
                if (!IsNetworkPath(target)) RequireDrivePath(target, "Ordner");
                if (!Directory.Exists(target)) throw new DirectoryNotFoundException("Ordner nicht gefunden.");
                Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); break;
            case "app":
            case "script":
                RequireDrivePath(target, "Programm");
                var workingDirectory = action["workingDirectory"]?.GetValue<string>();
                if (!string.IsNullOrWhiteSpace(workingDirectory)) RequireDrivePath(workingDirectory, "Startordner");
                if (!File.Exists(target)) throw new FileNotFoundException("Bitte vollständigen Programmpfad wählen.");
                var extension = Path.GetExtension(target).ToLowerInvariant();
                if (action["type"]!.GetValue<string>() == "app" && extension != ".exe") throw new InvalidDataException("Programme müssen EXE-Dateien sein. Skripte als Skript konfigurieren.");
                var start = new ProcessStartInfo(target) { UseShellExecute = true, Arguments = action["arguments"]?.GetValue<string>() ?? "", WorkingDirectory = string.IsNullOrWhiteSpace(workingDirectory) ? Path.GetDirectoryName(target)! : workingDirectory };
                Process.Start(start); break;
            case "hotkey":
                var keys = target.Split('+').Select(ParseKey).ToArray();
                if (keys.Length is 0 or > 5) throw new InvalidDataException("Ungültige Tastenkombination.");
                return SendKeysAsync(keys);
            default: throw new InvalidDataException("Unbekannter Aktionstyp.");
        }
        return Task.CompletedTask;
    }
    /// <summary>Keys go to the foreground window. If that is EmberDeck itself (after a confirmation, or a click in window
    /// mode), the program from before is brought back first and given a moment to take the keyboard.</summary>
    private static async Task SendKeysAsync(byte[] keys)
    {
        if (BeforeKeys?.Invoke() == true) await Task.Delay(80);
        // Key release always runs, including when a later key fails.
        try { foreach (var key in keys) keybd_event(key, 0, 0, UIntPtr.Zero); }
        finally { foreach (var key in keys.Reverse()) keybd_event(key, 0, 2, UIntPtr.Zero); }
    }
    private static byte ParseKey(string key) => key.Trim().ToUpperInvariant() switch { "CTRL" => 0x11, "ALT" => 0x12, "SHIFT" => 0x10, "WIN" => 0x5B, "ENTER" => 0x0D, "ESC" => 0x1B, var s when s.Length == 1 && char.IsAsciiLetterOrDigit(s[0]) => (byte)s[0], var s when s.StartsWith('F') && int.TryParse(s[1..], out var n) && n is >= 1 and <= 24 => (byte)(0x6F + n), _ => throw new InvalidDataException("Nicht unterstützte Taste.") };
    /// <summary>Marks a start by Windows sign-in, so EmberDeck can stay closed without its panel.</summary>
    public const string AutostartArgument = "--autostart";
    private static string AutostartCommand => "\"" + Environment.ProcessPath + "\" " + AutostartArgument;
    public static void Autostart(bool enabled)
    {
        using var key = Registry.CurrentUser.CreateSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
        if (enabled) key.SetValue("EmberDeck", AutostartCommand); else key.DeleteValue("EmberDeck", false);
    }
    /// <summary>Entries written before 0.11 start without the argument: add it to our own entry.</summary>
    public static void MigrateAutostart()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run", true);
            if (key?.GetValue("EmberDeck") is string value && string.Equals(value.Trim().Trim('"'), Environment.ProcessPath, StringComparison.OrdinalIgnoreCase))
                key.SetValue("EmberDeck", AutostartCommand);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { Log.Error("autostart-migrate", ex); }
    }
    public static void OpenSystem(string name)
    {
        // Windows "Tablet PC Settings → Setup": tells Windows which display the touch panel belongs to.
        if (name == "touch")
        {
            var tool = Path.Combine(Environment.SystemDirectory, "MultiDigiMon.exe");
            if (!File.Exists(tool)) throw new InvalidOperationException("Die Windows-Touchzuordnung ist auf diesem PC nicht vorhanden.");
            Process.Start(new ProcessStartInfo(tool, "-touch") { UseShellExecute = true });
            return;
        }
        // Folders for the help page: where EmberDeck keeps its data, and where it is installed (licences).
        if (name is "data" or "app")
        {
            var folder = name == "data" ? AppPaths.Root : AppContext.BaseDirectory;
            Directory.CreateDirectory(folder);
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), "\"" + folder + "\"") { UseShellExecute = true });
            return;
        }
        var target = WebTarget(name) ?? name switch { "audio" => "ms-settings:sound", "display" => "ms-settings:display", "discord" => "discord://-/", _ => throw new InvalidOperationException("Unbekanntes Windows-Ziel.") };
        Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
    }
    /// <summary>Fixed web pages the interface may open in the default browser: the setup guides for the optional
    /// integrations (English or German), the Discord Developer Portal and the invite to the EmberDeck community server.
    /// Only these names, never a URL from the interface.</summary>
    internal static string? WebTarget(string name) => name switch
    {
        "guide-ha" => Guide("integrations.md", "home-assistant"),
        "guide-ha-de" => Guide("integrations.de.md", "home-assistant"),
        "guide-discord" => Guide("integrations.md", "discord"),
        "guide-discord-de" => Guide("integrations.de.md", "discord"),
        "guide-steamgriddb" => Guide("integrations.md", "games-and-fps"),
        "guide-steamgriddb-de" => Guide("integrations.de.md", "steamgriddb-spielcover"),
        "guide-security" => Guide("windows-security.md", "smart-app-control"),
        "guide-security-de" => Guide("windows-security.de.md", "intelligente-app-steuerung"),
        "discord-portal" => "https://discord.com/developers/applications",
        "steamgriddb-api" => "https://www.steamgriddb.com/profile/preferences/api",
        // Permanent invite (never expires, no use limit) made for the app, so the server statistics show joins from here.
        "community" => "https://discord.gg/pysEp7V2RD",
        _ => null,
    };
    private static string Guide(string file, string anchor) => $"https://github.com/{UpdateService.Repository}/blob/main/docs/{file}#{anchor}";
    [DllImport("user32.dll")] private static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
}

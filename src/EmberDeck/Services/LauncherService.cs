using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace EmberDeck.Services;

public static class LauncherService
{
    /// <summary>Chain steps of the kind "audio" (Audioprofil, target = the profile's id): <paramref name="Find"/> returns
    /// the saved audio profile with this id (settings.audioProfiles of the saved profile) or null, <paramref name="Apply"/>
    /// applies it the way "audio.profile" does.</summary>
    internal sealed record AudioSteps(Func<string, JsonNode?> Find, Func<JsonNode, Task<AudioProfile.Result>> Apply);

    public static Task RunAsync(JsonNode action) => RunAsync(action, null);

    /// <summary>A saved entry a phone or tablet started (RemoteHostHooks.RunSaved, built anew from the saved profile by
    /// RemoteCommands.Launch.cs): the same checks and steps as a tap on the PC, but without the PC's question – the person
    /// stands at the device, which asked where the entry is marked – and without counting as a key combination confirmed
    /// on the PC.</summary>
    internal static Task RunFromDeviceAsync(JsonNode action, AudioSteps? audio) => RunAsync(action, audio, static (_, _) => true, remember: false);

    /// <param name="audio">Finds and applies audio profile steps; without it such a step is an unknown kind.</param>
    /// <param name="ask">The question before running (LaunchConfirmation.Ask; a fake in the tests).</param>
    /// <param name="remember">Whether an answered key combination counts as confirmed for this run (<see cref="ConfirmedBefore"/>).</param>
    internal static async Task RunAsync(JsonNode action, AudioSteps? audio, Func<string, IReadOnlyList<LaunchConfirmation.Row>, bool>? ask = null, bool remember = true)
    {
        // Before anything asks or runs: of a chain not even the steps known here (NewerValues).
        if (NewerValues.InShortcut(action)) throw new InvalidOperationException("Braucht ein neueres EmberDeck.");
        ask ??= LaunchConfirmation.Ask;
        if (action["steps"] is JsonArray steps)
        {
            if (steps.Count is 0 or > 12) throw new InvalidDataException("Aktionsketten benötigen 1 bis 12 Schritte.");
            // Audio profiles are looked up before the question and before any step runs: a chain that names a deleted
            // profile does not start halfway.
            var profiles = AudioProfiles(steps, audio);
            Confirm(ask, Loc.T("Aktionskette ausführen?", "Run action chain?"), LaunchConfirmation.Rows(action, id => profiles.TryGetValue(id, out var p) ? Str(p["name"]) : null));
            var skipped = new List<string>();
            foreach (var step in steps) if (step != null)
            {
                if (step["steps"] != null) throw new InvalidDataException("Verschachtelte Aktionsketten sind nicht erlaubt.");
                if (IsAudioStep(step))
                {
                    var result = await audio!.Apply(profiles[Str(step["target"])!]);
                    skipped.AddRange(result.Missing.Concat(result.Failed));
                }
                else await ExecuteAsync(step);
            }
            // Like a tap on the profile in the mixer: devices that were not there and steps Windows refused are named,
            // once the whole chain has run. Apps without sound at that moment are no failure.
            if (skipped.Count > 0) throw new InvalidOperationException($"Audioprofil nur teilweise angewendet, übersprungen: {string.Join(", ", skipped.Distinct(StringComparer.OrdinalIgnoreCase))}.");
            return;
        }
        if (RequiresConfirmation(action) && !ConfirmedBefore(action))
        {
            Confirm(ask, Loc.T("Aktion ausführen?", "Run action?"), LaunchConfirmation.Rows(action));
            if (remember) RememberConfirmed(action);
        }
        await ExecuteAsync(action);
    }
    /// <summary>The saved shortcut with this id (profile.shortcuts), as a copy; null when the profile has none. "shortcut.start"
    /// runs exactly this entry, never what the sender would add to it.</summary>
    public static JsonObject? SavedShortcut(JsonNode? profile, string id) =>
        ((profile as JsonObject)?["shortcuts"] as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(s => Str(s["id"]) == id)?.DeepClone() as JsonObject;
    private static bool IsAudioStep(JsonNode step) => Str(step["type"]) == "audio";
    private static string? Str(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
    /// <summary>The saved profiles of the chain's audio steps by id, each checked like "audio.profile" checks it. A step
    /// whose profile was deleted stops the chain before anything asks or runs.</summary>
    internal static Dictionary<string, JsonNode> AudioProfiles(JsonArray steps, AudioSteps? audio)
    {
        var found = new Dictionary<string, JsonNode>(StringComparer.Ordinal);
        foreach (var step in steps)
        {
            if (step == null || !IsAudioStep(step)) continue;
            if (audio == null) throw new InvalidDataException("Unbekannter Aktionstyp.");
            var id = Str(step["target"]) ?? "";
            if (found.ContainsKey(id)) continue;
            var profile = (id.Length is > 0 and <= 64 ? audio.Find(id) : null) ?? throw new InvalidOperationException("Ein Audioprofil dieser Aktionskette gibt es nicht mehr.");
            AudioProfile.Validate(profile);
            found[id] = profile;
        }
        return found;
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
    /// <summary>The icon of a program on a drive as a PNG data URI, or null. Network and device paths are refused before
    /// any file access (reading an icon from \\server\share would log in to that host), like the programs themselves.</summary>
    public static string? IconFromFile(string path)
    {
        try { RequireDrivePath(path, "Programm"); }
        catch (InvalidDataException) { return null; }
        if (!File.Exists(path)) return null;
        var png = GameService.ExeIcon(path);
        return png is { Length: > 0 and < 500_000 } ? "data:image/png;base64," + Convert.ToBase64String(png) : null;
    }
    /// <summary>What the file dialog of the shortcut editor offers ("file.pick"): for a program only what an "app" shortcut
    /// can start, for a script any file (Windows' file association runs it).</summary>
    internal static string PickFilter(string? kind) => kind == "script"
        ? Loc.T("Skripte", "Scripts") + "|*.ps1;*.bat;*.cmd;*.vbs;*.ahk|" + Loc.T("Alle Dateien", "All files") + "|*.*"
        : Loc.T("Programme", "Programs") + "|*.exe";
    /// <summary>A file a "script" (or else a program) can start: a full path on a drive, for a program an EXE. Says what to
    /// choose instead; up to 0.35.2 the file dialog offered links and batch files for a program too, so saved tiles can
    /// still name one. Never touches the file.</summary>
    internal static void RequireStartable(string? kind, string path)
    {
        RequireDrivePath(path, "Programm");
        if (kind == "script") return;
        switch (Path.GetExtension(path).ToLowerInvariant())
        {
            case ".exe": return;
            case ".lnk" or ".url": throw new InvalidDataException("Verknüpfungen (.lnk, .url) kann EmberDeck nicht starten. Bitte im Shortcut die EXE-Datei des Programms wählen.");
            case ".bat" or ".cmd": throw new InvalidDataException("Stapeldateien (.bat, .cmd) startet EmberDeck nur als Skript. Bitte im Shortcut „Skript“ wählen.");
            default: throw new InvalidDataException("Programme müssen EXE-Dateien sein. Skripte als Skript konfigurieren.");
        }
    }
    /// <summary>The host's structured question (LaunchConfirmation), never the raw profile JSON.</summary>
    private static void Confirm(Func<string, IReadOnlyList<LaunchConfirmation.Row>, bool> ask, string title, IReadOnlyList<LaunchConfirmation.Row> rows)
    {
        if (!ask(title, rows)) throw new StartCancelledException("Aktion abgebrochen.");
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
                if (!Directory.Exists(target)) throw new InvalidOperationException("Ordner nicht gefunden.");
                Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); break;
            case "app":
            case "script":
                RequireStartable(action["type"]!.GetValue<string>(), target);
                var workingDirectory = action["workingDirectory"]?.GetValue<string>();
                if (!string.IsNullOrWhiteSpace(workingDirectory)) RequireDrivePath(workingDirectory, "Startordner");
                // Not a FileNotFoundException: CommandErrors words that one in general, because it can come from Windows.
                if (!File.Exists(target)) throw new InvalidOperationException("Programm oder Skript nicht gefunden. Bitte im Shortcut den vollständigen Pfad neu wählen.");
                var start = new ProcessStartInfo(target) { UseShellExecute = true, Arguments = action["arguments"]?.GetValue<string>() ?? "", WorkingDirectory = string.IsNullOrWhiteSpace(workingDirectory) ? Path.GetDirectoryName(target)! : workingDirectory };
                Process.Start(start); break;
            case "hotkey":
                return SendKeysAsync(KeySequence(target));
            default: throw new InvalidDataException("Unbekannter Aktionstyp.");
        }
        return Task.CompletedTask;
    }
    /// <summary>The key presses of a combination as one sequence: all keys down in order, then up in reverse. Modifiers
    /// are the left keys (VK_LCONTROL, VK_LMENU, VK_LSHIFT) rather than the generic ones, so programs that read raw
    /// input see a real key; the Windows key is an extended key.</summary>
    internal static (ushort Key, bool Up, bool Extended)[] KeySequence(string target)
    {
        var keys = target.Split('+').Select(ParseKey).ToArray();
        if (keys.Length is 0 or > 5) throw new InvalidDataException("Ungültige Tastenkombination.");
        return [.. keys.Select(k => ((ushort)k, false, ExtendedKeys.Contains(k))), .. keys.Reverse().Select(k => ((ushort)k, true, ExtendedKeys.Contains(k)))];
    }
    /// <summary>Keys that sit in the extended block of the keyboard (E0 scan codes): without the flag Windows reads the
    /// arrow keys as the number pad's 8/2/4/6 and Delete as the number pad's comma.</summary>
    private static readonly HashSet<byte> ExtendedKeys = [0x5B, 0xA3, 0xA5, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2C, 0x2D, 0x2E, 0x6F, 0xAD, 0xAE, 0xAF, 0xB0, 0xB1, 0xB2, 0xB3];
    /// <summary>Key names a hotkey shortcut may use (case does not matter). Layout-dependent punctuation keys are left out
    /// on purpose: their virtual key differs between keyboard layouts.</summary>
    private static readonly Dictionary<string, byte> NamedKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        ["CTRL"] = 0xA2, ["STRG"] = 0xA2, ["LCTRL"] = 0xA2, ["RCTRL"] = 0xA3, ["ALT"] = 0xA4, ["LALT"] = 0xA4, ["RALT"] = 0xA5, ["ALTGR"] = 0xA5,
        ["SHIFT"] = 0xA0, ["LSHIFT"] = 0xA0, ["RSHIFT"] = 0xA1, ["WIN"] = 0x5B,
        ["ENTER"] = 0x0D, ["ESC"] = 0x1B, ["TAB"] = 0x09, ["SPACE"] = 0x20, ["BACKSPACE"] = 0x08,
        ["UP"] = 0x26, ["DOWN"] = 0x28, ["LEFT"] = 0x25, ["RIGHT"] = 0x27,
        ["HOME"] = 0x24, ["END"] = 0x23, ["PGUP"] = 0x21, ["PAGEUP"] = 0x21, ["PGDN"] = 0x22, ["PAGEDOWN"] = 0x22,
        ["INS"] = 0x2D, ["INSERT"] = 0x2D, ["DEL"] = 0x2E, ["DELETE"] = 0x2E, ["PRINTSCREEN"] = 0x2C, ["PAUSE"] = 0x13,
        ["NUMMULTIPLY"] = 0x6A, ["NUMPLUS"] = 0x6B, ["NUMMINUS"] = 0x6D, ["NUMDECIMAL"] = 0x6E, ["NUMDIVIDE"] = 0x6F,
        ["PLAYPAUSE"] = 0xB3, ["NEXTTRACK"] = 0xB0, ["PREVTRACK"] = 0xB1, ["STOP"] = 0xB2,
        ["VOLUMEUP"] = 0xAF, ["VOLUMEDOWN"] = 0xAE, ["MUTE"] = 0xAD,
    };
    /// <summary>Keys go to the foreground window. If that is EmberDeck itself (after a confirmation, or a click in window
    /// mode), the program from before is brought back first and given a moment to take the keyboard.</summary>
    private static async Task SendKeysAsync((ushort Key, bool Up, bool Extended)[] sequence)
    {
        if (BeforeKeys?.Invoke() == true) await Task.Delay(80);
        // Windows silently drops input to a window that runs with administrator rights (UIPI), and SendInput does not
        // report it; say so instead of pretending the keys arrived.
        if (!Environment.IsPrivilegedProcess && ForegroundIsElevated())
            throw new InvalidOperationException("Das Fenster im Vordergrund läuft mit Administratorrechten. Windows lässt Tastenkürzel von EmberDeck dort nicht durch.");
        SendKeys(sequence);
    }
    /// <summary>Sends the whole sequence atomically with SendInput, with the scan code of every key.</summary>
    private static void SendKeys((ushort Key, bool Up, bool Extended)[] sequence)
    {
        var inputs = sequence.Select(s => new Input
        {
            Type = 1, // INPUT_KEYBOARD
            Data = new InputUnion { Keyboard = new KeyboardInput { Key = s.Key, Scan = (ushort)MapVirtualKey(s.Key, 0), Flags = (s.Up ? 0x0002u : 0) | (s.Extended ? 0x0001u : 0) } },
        }).ToArray();
        if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<Input>()) != inputs.Length)
            throw new InvalidOperationException("Windows hat das Tastenkürzel nicht angenommen.");
    }
    /// <summary>True when the foreground window belongs to a process with an elevated token; false when that cannot be
    /// read (then the keys are sent anyway).</summary>
    private static bool ForegroundIsElevated()
    {
        var window = GetForegroundWindow();
        if (window == IntPtr.Zero || GetWindowThreadProcessId(window, out var pid) == 0 || pid == Environment.ProcessId) return false;
        using var process = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if (process.IsInvalid || !OpenProcessToken(process, 0x0008, out var token)) return false; // TOKEN_QUERY
        using (token)
            return GetTokenInformation(token, 20, out var elevated, sizeof(int), out _) && elevated != 0; // TokenElevation
    }
    private static byte ParseKey(string key) => key.Trim().ToUpperInvariant() switch
    {
        var s when NamedKeys.TryGetValue(s, out var named) => named,
        var s when s.Length == 1 && char.IsAsciiLetterOrDigit(s[0]) => (byte)s[0],
        var s when s.StartsWith('F') && int.TryParse(s.AsSpan(1), System.Globalization.NumberStyles.None, null, out var n) && n is >= 1 and <= 24 => (byte)(0x6F + n),
        var s when s.StartsWith("NUM", StringComparison.Ordinal) && s.Length == 4 && char.IsAsciiDigit(s[3]) => (byte)(0x60 + s[3] - '0'),
        _ => throw new InvalidDataException("Nicht unterstützte Taste."),
    };
    /// <summary>Marks a start by Windows sign-in, so EmberDeck can stay closed without its panel.</summary>
    public const string AutostartArgument = "--autostart";
    private static string AutostartCommand => "\"" + Environment.ProcessPath + "\" " + AutostartArgument;
    public static void Autostart(bool enabled)
    {
        using var key = Registry.CurrentUser.CreateSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
        if (enabled) key.SetValue("EmberDeck", AutostartCommand); else key.DeleteValue("EmberDeck", false);
    }
    /// <summary>Opens Explorer (by its full path, never looked up through PATH) in a folder of this PC that the host itself names,
    /// never one the interface or a device sent.</summary>
    public static void ShowFolder(string folder) =>
        Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), "\"" + Path.TrimEndingDirectorySeparator(folder) + "\"") { UseShellExecute = true })?.Dispose();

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
        // The error log (no credentials or contents, see Log) in Notepad, by full path.
        if (name == "log")
        {
            var log = Path.Combine(AppPaths.Root, "emberdeck.log");
            if (!File.Exists(log)) throw new InvalidOperationException("Noch kein Protokoll vorhanden: Es wurden keine Fehler aufgezeichnet.");
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "notepad.exe"), "\"" + log + "\"") { UseShellExecute = false });
            return;
        }
        // Folders for the help page: where EmberDeck keeps its data, and where it is installed (licences).
        if (name is "data" or "app")
        {
            var folder = name == "data" ? AppPaths.Root : AppContext.BaseDirectory;
            Directory.CreateDirectory(folder);
            ShowFolder(folder);
            return;
        }
        // "network": Windows' network page, where the network profile is set to "Private" (Einstellungen → Handy & Tablet).
        var target = WebTarget(name) ?? SettingsTarget(name) ?? throw new InvalidOperationException("Unbekanntes Windows-Ziel.");
        Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
    }
    /// <summary>Fixed Windows pages and apps: sound, display, the network status (where the network profile is set to
    /// "Private" for phones and tablets) and Discord.</summary>
    internal static string? SettingsTarget(string name) => name switch
    {
        "audio" => "ms-settings:sound",
        "display" => "ms-settings:display",
        "network" => "ms-settings:network-status",
        "discord" => "discord://-/",
        _ => null,
    };
    /// <summary>Fixed web pages the interface may open in the default browser: the setup guides for the optional
    /// integrations (English or German), the Discord Developer Portal and the invite to the EmberDeck community server.
    /// Only these names, never a URL from the interface.</summary>
    internal static string? WebTarget(string name) => DocPage(name) ?? name switch
    {
        "guide-ha" => Guide("integrations.md", "home-assistant"),
        "guide-ha-de" => Guide("integrations.de.md", "home-assistant"),
        "guide-discord" => Guide("integrations.md", "discord"),
        "guide-discord-de" => Guide("integrations.de.md", "discord"),
        "guide-steamgriddb" => Guide("integrations.md", "games-and-fps"),
        "guide-steamgriddb-de" => Guide("integrations.de.md", "steamgriddb-spielcover"),
        "guide-security" => Guide("windows-security.md", "smart-app-control"),
        "guide-security-de" => Guide("windows-security.de.md", "intelligente-app-steuerung"),
        // "Vollständige Datenschutzerklärung" in the question about the anonymous usage numbers and in the settings.
        "privacy-usage" => Guide("PRIVACY.md", "anonymous-usage-numbers"),
        "privacy-usage-de" => Guide("PRIVACY.de.md", "anonyme-nutzungszahlen"),
        "discord-portal" => "https://discord.com/developers/applications",
        "steamgriddb-api" => "https://www.steamgriddb.com/profile/preferences/api",
        // Permanent invite (never expires, no use limit) made for the app, so the server statistics show joins from here.
        "community" => "https://discord.gg/pysEp7V2RD",
        _ => null,
    };
    private static string Guide(string file, string anchor) => $"https://github.com/{UpdateService.Repository}/blob/main/docs/{file}#{anchor}";
    /// <summary>"doc:" plus one of the listed guides below docs/ and an optional heading anchor, as the findings of
    /// "Problem melden" name them (docs/troubleshooting.md#…). Only these files and lower-case anchors; the address is
    /// built here on the fixed repository, never taken from the interface.</summary>
    internal static string? DocPage(string name)
    {
        var match = DocName.Match(name);
        return match.Success ? $"https://github.com/{UpdateService.Repository}/blob/main/docs/{match.Groups[1].Value}.md{match.Groups[2].Value}" : null;
    }
    private static readonly System.Text.RegularExpressions.Regex DocName = new(
        @"^doc:(troubleshooting|integrations|getting-started|user-guide|windows-security|faq)\.md(#[a-z0-9][a-z0-9\-]{0,79})?$",
        System.Text.RegularExpressions.RegexOptions.CultureInvariant);
    [StructLayout(LayoutKind.Sequential)] private struct KeyboardInput { public ushort Key, Scan; public uint Flags, Time; public IntPtr Extra; }
    // INPUT is a union of mouse, keyboard and hardware input; the mouse part is the largest, so the size must match it.
    [StructLayout(LayoutKind.Sequential)] private struct MouseInput { public int X, Y; public uint Data, Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Explicit)] private struct InputUnion { [FieldOffset(0)] public MouseInput Mouse; [FieldOffset(0)] public KeyboardInput Keyboard; }
    [StructLayout(LayoutKind.Sequential)] private struct Input { public uint Type; public InputUnion Data; }
    [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] private static extern uint MapVirtualKey(uint code, uint mapType);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out int processId);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern Microsoft.Win32.SafeHandles.SafeProcessHandle OpenProcess(uint access, bool inherit, int processId);
    [DllImport("advapi32.dll", SetLastError = true)] private static extern bool OpenProcessToken(Microsoft.Win32.SafeHandles.SafeProcessHandle process, uint access, out Microsoft.Win32.SafeHandles.SafeAccessTokenHandle token);
    [DllImport("advapi32.dll", SetLastError = true)] private static extern bool GetTokenInformation(Microsoft.Win32.SafeHandles.SafeAccessTokenHandle token, int informationClass, out int information, int length, out int returned);
}

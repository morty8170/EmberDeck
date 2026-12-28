namespace EmberDeck.Services.Steps;

/// <summary>When a step asks before it runs on the PC: never; once for exactly this content (<see cref="StepApprovals"/>);
/// every time.</summary>
public enum StepAsk { Never, Once, Always }

/// <summary>What a phone or tablet needs besides "Programme und Shortcuts starten" (RemoteCommands.Launch.cs checks it for
/// every step before the first one runs): the data area or the device's own right. <see cref="PcOnly"/>: never from a
/// device.</summary>
[Flags]
public enum StepNeeds { None = 0, PcOnly = 1, Media = 2, System = 4, Windows = 8, HomeAssistant = 16, Games = 32, PcControl = 64, PcActions = 128, Discord = 256 }

/// <summary>What "value" of a step holds.</summary>
public enum StepValue
{
    /// <summary>No value; one that is there makes the step unknown.</summary>
    None,
    /// <summary>"on", "off" or "toggle".</summary>
    Switch,
    /// <summary>A whole number, 0 to 100.</summary>
    Percent,
    /// <summary>How much louder or quieter: a whole number, 1 to 50.</summary>
    Change,
    /// <summary>Seconds, 0.5 to 30.</summary>
    Seconds,
    /// <summary>Whole minutes, 1 to 1440 (a kitchen timer).</summary>
    TimerMinutes,
    /// <summary>Whole minutes, 1 to 720 (the sleep timer).</summary>
    SleepMinutes,
    /// <summary>The number of a Discord voice channel, as text.</summary>
    Channel,
    /// <summary>The device's name, to find it again when its Windows id changed; may be missing.</summary>
    DeviceName,
    /// <summary>"on", "off", "toggle", or 0 to 100 where the device has a level (<see cref="StepTable.HaValue"/>).</summary>
    Home,
    /// <summary>"terminal", or missing.</summary>
    Terminal,
}

/// <summary>One row: a kind of step (<paramref name="Target"/> null: any target the kind accepts) or one of a kind's fixed
/// targets.</summary>
public sealed record StepRow(string Kind, string? Target, string Group, StepNeeds Needs, StepAsk Asks, StepValue Value, string German, string English)
{
    /// <summary>The name in the language of the host's own windows.</summary>
    public string Name => Loc.T(German, English);
}

/// <summary>
/// Everything a shortcut can do, in one table: the picker, the steps, the buttons of built widgets, the long press and the
/// keyboard shortcuts of the interface read its mirror (src/ui/src/actions/catalogue.ts; catalogue.test.ts compares every
/// row, so keep one row per line in this form). A step not in here is unknown and runs nowhere.
/// "Asks" is what the kind asks by itself; arguments, another start folder, a network folder and a Home Assistant script
/// add to it (<see cref="Step.Asks"/>), and an entry marked "Vor dem Ausführen bestätigen" always asks.
/// </summary>
public static partial class StepTable
{
    public const int MaxSteps = 12, MaxText = 500, MaxTarget = 2000, MaxFolder = 260;
    public const double MaxWait = 60;

    // Host texts (German; English in en-host.ts).
    internal const string Unknown = "Unbekannter Aktionstyp.";
    internal const string Incomplete = "Ein Schritt ist unvollständig. Bitte im Shortcut neu wählen.";
    internal const string WaitTooLong = "Alle Pausen zusammen dürfen höchstens 60 Sekunden dauern.";
    internal const string PowerLast = "Eine PC-Aktion geht nur als letzter Schritt.";
    internal const string NotThereYet = "Das kann diese Version von EmberDeck noch nicht.";

    public static IReadOnlyList<StepRow> Rows { get; } =
    [
        // ---- open ----
        new("app", null, "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Programm starten", "Start a program"),
        new("package", null, "open", StepNeeds.None, StepAsk.Never, StepValue.None, "App starten", "Start an app"),
        new("game", null, "open", StepNeeds.Games, StepAsk.Never, StepValue.None, "Spiel starten", "Start a game"),
        new("url", null, "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Webseite öffnen", "Open web page"),
        new("folder", null, "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Ordner öffnen", "Open a folder"),
        new("file", null, "open", StepNeeds.None, StepAsk.Once, StepValue.None, "Datei öffnen", "Open a file"),
        new("script", null, "open", StepNeeds.None, StepAsk.Once, StepValue.None, "Skript ausführen", "Run a script"),
        new("focus", null, "open", StepNeeds.Windows | StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Fenster nach vorn holen", "Bring a window to the front"),
        new("tool", "taskmgr", "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Task-Manager", "Task Manager"),
        new("tool", "explorer", "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Datei-Explorer", "File Explorer"),
        new("tool", "downloads", "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Downloads", "Downloads"),
        new("tool", "recyclebin", "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Papierkorb", "Recycle Bin"),
        new("tool", "calculator", "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Rechner", "Calculator"),
        new("tool", "keyboard", "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Bildschirmtastatur", "On-screen keyboard"),
        new("tool", "control", "open", StepNeeds.None, StepAsk.Never, StepValue.None, "Systemsteuerung", "Control Panel"),
        // The three Windows tiles every profile starts with; only as a tile of their own, never as a step.
        new("system", "audio", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows-Seite öffnen", "Open a Windows page"),
        new("system", "display", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows-Seite öffnen", "Open a Windows page"),
        new("system", "discord", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows-Seite öffnen", "Open a Windows page"),
        // ---- pages of the Windows settings (WindowsPages) ----
        new("settings", "sound", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Ton", "Windows: Sound"),
        new("settings", "mixer", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Lautstärkemixer", "Windows: Volume mixer"),
        new("settings", "display", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Anzeige", "Windows: Display"),
        new("settings", "nightlight", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Nachtmodus", "Windows: Night light"),
        new("settings", "bluetooth", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Bluetooth und Geräte", "Windows: Bluetooth & devices"),
        new("settings", "wifi", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: WLAN", "Windows: Wi-Fi"),
        new("settings", "network", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Netzwerk", "Windows: Network"),
        new("settings", "vpn", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: VPN", "Windows: VPN"),
        new("settings", "notifications", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Benachrichtigungen", "Windows: Notifications"),
        new("settings", "power", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Netzbetrieb und Akku", "Windows: Power & battery"),
        new("settings", "storage", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Speicher", "Windows: Storage"),
        new("settings", "update", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows Update", "Windows Update"),
        new("settings", "apps", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Installierte Apps", "Windows: Installed apps"),
        new("settings", "defaultapps", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Standard-Apps", "Windows: Default apps"),
        new("settings", "startup", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Autostart", "Windows: Startup apps"),
        new("settings", "background", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Hintergrund", "Windows: Background"),
        new("settings", "colors", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Farben", "Windows: Colors"),
        new("settings", "mouse", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Maus", "Windows: Mouse"),
        new("settings", "printers", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Drucker und Scanner", "Windows: Printers & scanners"),
        new("settings", "gamemode", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Spielmodus", "Windows: Game Mode"),
        new("settings", "microphone", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Mikrofon-Zugriff", "Windows: Microphone access"),
        new("settings", "camera", "windows", StepNeeds.None, StepAsk.Never, StepValue.None, "Windows: Kamera-Zugriff", "Windows: Camera access"),
        // ---- keys ----
        new("hotkey", null, "keys", StepNeeds.None, StepAsk.Once, StepValue.None, "Tastenkürzel senden", "Send a key combination"),
        new("text", null, "keys", StepNeeds.None, StepAsk.Once, StepValue.None, "Text eintippen", "Type a text"),
        // ---- capture ----
        new("capture", "screenshot", "capture", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Screenshot machen", "Take a screenshot"),
        new("capture", "replay", "capture", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Letzte Sekunden sichern", "Save the last seconds"),
        // ---- music and sound ----
        new("media", "toggle", "sound", StepNeeds.Media, StepAsk.Never, StepValue.None, "Wiedergabe / Pause", "Play / pause"),
        new("media", "next", "sound", StepNeeds.Media, StepAsk.Never, StepValue.None, "Nächster Titel", "Next track"),
        new("media", "previous", "sound", StepNeeds.Media, StepAsk.Never, StepValue.None, "Vorheriger Titel", "Previous track"),
        new("spotify", null, "sound", StepNeeds.Media, StepAsk.Never, StepValue.None, "Playlist starten", "Play a playlist"),
        new("volume", "output", "sound", StepNeeds.Media, StepAsk.Never, StepValue.Percent, "Lautstärke einstellen", "Set the volume"),
        new("volume", "up", "sound", StepNeeds.Media, StepAsk.Never, StepValue.Change, "Lauter", "Louder"),
        new("volume", "down", "sound", StepNeeds.Media, StepAsk.Never, StepValue.Change, "Leiser", "Quieter"),
        new("volume", "mute", "sound", StepNeeds.Media, StepAsk.Never, StepValue.Switch, "Ton stumm", "Mute sound"),
        new("mic", "default", "sound", StepNeeds.Media, StepAsk.Never, StepValue.Switch, "Mikrofon an oder aus", "Microphone on or off"),
        new("audiodevice", null, "sound", StepNeeds.Media, StepAsk.Never, StepValue.DeviceName, "Audiogerät wechseln", "Switch the audio device"),
        new("audio", null, "sound", StepNeeds.Media, StepAsk.Never, StepValue.None, "Audioprofil anwenden", "Apply an audio profile"),
        new("sleeptimer", "start", "sound", StepNeeds.Media, StepAsk.Never, StepValue.SleepMinutes, "Musik später stoppen", "Stop the music later"),
        new("sleeptimer", "toggle", "sound", StepNeeds.Media, StepAsk.Never, StepValue.SleepMinutes, "Sleep-Timer an oder aus", "Sleep timer on or off"),
        new("sleeptimer", "stop", "sound", StepNeeds.Media, StepAsk.Never, StepValue.None, "Sleep-Timer beenden", "Stop sleep timer"),
        // ---- screens ----
        new("hdr", null, "screen", StepNeeds.PcControl, StepAsk.Never, StepValue.Switch, "HDR an oder aus", "HDR on or off"),
        new("brightness", null, "screen", StepNeeds.PcControl, StepAsk.Never, StepValue.Percent, "Helligkeit einstellen", "Set the brightness"),
        new("oled", null, "screen", StepNeeds.PcControl, StepAsk.Never, StepValue.Switch, "OLED-Schutz an oder aus", "OLED protection on or off"),
        new("power", "displayoff", "screen", StepNeeds.PcActions, StepAsk.Never, StepValue.None, "Bildschirme aus", "Displays off"),
        // ---- PC ----
        new("dnd", "deck", "pc", StepNeeds.PcControl, StepAsk.Never, StepValue.Switch, "Nicht stören an oder aus", "Do not disturb on or off"),
        new("powerplan", null, "pc", StepNeeds.System | StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Energiesparplan wählen", "Choose a power plan"),
        new("powerplan", "next", "pc", StepNeeds.System | StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Nächster Energiesparplan", "Next power plan"),
        new("power", "lock", "pc", StepNeeds.PcActions, StepAsk.Never, StepValue.None, "PC sperren", "Lock PC"),
        new("power", "sleep", "pc", StepNeeds.PcActions, StepAsk.Always, StepValue.None, "Energiesparen", "Sleep"),
        new("power", "hibernate", "pc", StepNeeds.PcActions, StepAsk.Always, StepValue.None, "Ruhezustand", "Hibernate"),
        new("power", "logoff", "pc", StepNeeds.PcActions, StepAsk.Always, StepValue.None, "Abmelden", "Sign out"),
        new("power", "restart", "pc", StepNeeds.PcActions, StepAsk.Always, StepValue.None, "Neu starten", "Restart"),
        new("power", "shutdown", "pc", StepNeeds.PcActions, StepAsk.Always, StepValue.None, "Herunterfahren", "Shut down"),
        // ---- EmberDeck ----
        new("view", "standard", "deck", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Ansicht Start", "Home view"),
        new("view", "gaming", "deck", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Ansicht Gaming", "Gaming view"),
        new("view", "media", "deck", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Ansicht Medien", "Media view"),
        new("view", "discord", "deck", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Ansicht Discord Stream", "Discord Stream view"),
        new("view", "development", "deck", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Ansicht Development", "Development view"),
        new("view", "standby", "deck", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Ansicht Standby", "Standby view"),
        new("view", "next", "deck", StepNeeds.PcControl, StepAsk.Never, StepValue.None, "Nächste Ansicht", "Next view"),
        new("theme", null, "deck", StepNeeds.PcOnly, StepAsk.Never, StepValue.None, "Theme wechseln", "Change the theme"),
        new("timer", null, "deck", StepNeeds.PcControl, StepAsk.Never, StepValue.TimerMinutes, "Timer starten", "Start timer"),
        new("speedtest", "start", "deck", StepNeeds.System, StepAsk.Never, StepValue.None, "Speedtest starten", "Start speed test"),
        new("emberdeck", "toggle", "deck", StepNeeds.PcOnly, StepAsk.Never, StepValue.None, "EmberDeck ein-/ausblenden", "Show/hide EmberDeck"),
        // ---- Discord, home, AI (only where set up) ----
        new("discord", "mute", "discord", StepNeeds.Discord, StepAsk.Never, StepValue.None, "Discord: Mikro stumm", "Discord: mute mic"),
        new("discord", "deafen", "discord", StepNeeds.Discord, StepAsk.Never, StepValue.None, "Discord: Ton aus", "Discord: deafen"),
        new("discord", "leave", "discord", StepNeeds.Discord, StepAsk.Never, StepValue.None, "Discord: Auflegen", "Discord: leave the call"),
        new("discord", "join", "discord", StepNeeds.Discord, StepAsk.Never, StepValue.Channel, "Discord: Kanal beitreten", "Discord: join a channel"),
        new("ha", null, "home", StepNeeds.HomeAssistant, StepAsk.Never, StepValue.Home, "Home Assistant schalten", "Switch Home Assistant"),
        new("claude", null, "ai", StepNeeds.PcOnly, StepAsk.Once, StepValue.Terminal, "Claude Code eine Aufgabe geben", "Give Claude Code a task"),
        new("codex", null, "ai", StepNeeds.PcOnly, StepAsk.Once, StepValue.None, "Codex eine Aufgabe geben", "Give Codex a task"),
        // ---- between steps ----
        new("wait", "time", "wait", StepNeeds.None, StepAsk.Never, StepValue.Seconds, "Kurz warten", "Wait a moment"),
    ];

    /// <summary>The row of a step: its fixed target's, else the kind's own; null when neither is there.</summary>
    public static StepRow? Find(string? kind, string? target)
    {
        StepRow? any = null;
        foreach (var row in Rows)
        {
            if (row.Kind != kind) continue;
            if (row.Target is null) any = row;
            else if (row.Target == target) return row;
        }
        return any;
    }

    public static bool KnownKind(string? kind) => Rows.Any(r => r.Kind == kind);
}

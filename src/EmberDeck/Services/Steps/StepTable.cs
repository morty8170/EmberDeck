namespace EmberDeck.Services.Steps;

/// <summary>What a kind of step does when it came from somebody else's file: it asks once, before its first start, or it is quiet
/// because a stranger can do no harm with it. The person's own steps never ask, whatever they do (threat model T2).</summary>
public enum FromFile { Quiet, Asks }

/// <summary>What a phone or tablet needs besides "Programme und Shortcuts starten" (RemoteCommands.Launch.cs checks it for
/// every step before the first one runs): the data area or the device's own right. <see cref="PcOnly"/>: never from a
/// device.</summary>
[Flags]
public enum StepNeeds { None = 0, PcOnly = 1, Media = 2, System = 4, Windows = 8, HomeAssistant = 16, Games = 32, PcControl = 64, PcActions = 128, Discord = 256 }

/// <summary>What "value" of a step holds.</summary>
public enum StepValue
{
    /// <summary>No value; one that is there makes the step unknown.</summary>
    None, Screen,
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
    /// <summary>How long a clip is: whole seconds, 5 to 300; missing: everything that is kept.</summary>
    ClipSeconds,
    /// <summary>The number of a Discord voice channel, as text.</summary>
    Channel,
    /// <summary>The device's name, to find it again when its Windows id changed; may be missing.</summary>
    DeviceName,
    /// <summary>"on", "off", "toggle", or 0 to 100 where the device has a level (<see cref="Step.HaValue"/>).</summary>
    Home,
    /// <summary>"terminal", or missing.</summary>
    Terminal,
}

/// <summary>One row: a kind of step (<paramref name="Target"/> null: any target the kind accepts) or one of a kind's fixed
/// targets.</summary>
public sealed record StepRow(string Kind, string? Target, string Group, StepNeeds Needs, FromFile FromFile, StepValue Value, string German, string English)
{
    /// <summary>The name in the language of the host's own windows.</summary>
    public string Name => Loc.T(German, English);
}

/// <summary>
/// Everything a shortcut can do, in one table: the picker, the steps, the buttons of built widgets, the long press and the
/// keyboard shortcuts of the interface read its mirror (src/ui/src/actions/catalogue.ts; catalogue.test.ts compares every
/// row, so keep one row per line in this form). A step not in here is unknown and runs nowhere.
/// <see cref="FromFile"/> counts for steps that came from a file and were not agreed to yet (<see cref="StepRunner.Question"/>).
/// What starts or opens something, presses keys, reaches the home, another service or an AI plan, records the screen or ends the
/// session asks; what only changes how the PC sounds or looks, and what one more tap takes back, does not.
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
        new("app", null, "open", StepNeeds.None, FromFile.Asks, StepValue.None, "Programm starten", "Start a program"),
        new("package", null, "open", StepNeeds.None, FromFile.Asks, StepValue.None, "App starten", "Start an app"),
        new("game", null, "open", StepNeeds.Games, FromFile.Asks, StepValue.None, "Spiel starten", "Start a game"),
        new("url", null, "open", StepNeeds.None, FromFile.Asks, StepValue.None, "Webseite öffnen", "Open web page"),
        new("folder", null, "open", StepNeeds.None, FromFile.Asks, StepValue.None, "Ordner öffnen", "Open a folder"),
        new("file", null, "open", StepNeeds.None, FromFile.Asks, StepValue.None, "Datei öffnen", "Open a file"),
        new("script", null, "open", StepNeeds.None, FromFile.Asks, StepValue.None, "Skript ausführen", "Run a script"),
        // Only brings forward what is open already; keys that would follow ask themselves.
        new("focus", null, "open", StepNeeds.Windows | StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Fenster nach vorn holen", "Bring a window to the front"),
        new("tool", "taskmgr", "open", StepNeeds.None, FromFile.Quiet, StepValue.None, "Task-Manager", "Task Manager"),
        new("tool", "explorer", "open", StepNeeds.None, FromFile.Quiet, StepValue.None, "Datei-Explorer", "File Explorer"),
        new("tool", "downloads", "open", StepNeeds.None, FromFile.Quiet, StepValue.None, "Downloads", "Downloads"),
        new("tool", "recyclebin", "open", StepNeeds.None, FromFile.Quiet, StepValue.None, "Papierkorb", "Recycle Bin"),
        new("tool", "calculator", "open", StepNeeds.None, FromFile.Quiet, StepValue.None, "Rechner", "Calculator"),
        new("tool", "keyboard", "open", StepNeeds.None, FromFile.Quiet, StepValue.None, "Bildschirmtastatur", "On-screen keyboard"),
        new("tool", "control", "open", StepNeeds.None, FromFile.Quiet, StepValue.None, "Systemsteuerung", "Control Panel"),
        // The three Windows tiles every profile starts with; only as a tile of their own, never as a step.
        new("system", "audio", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows-Seite öffnen", "Open a Windows page"),
        new("system", "display", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows-Seite öffnen", "Open a Windows page"),
        new("system", "discord", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows-Seite öffnen", "Open a Windows page"),
        // ---- pages of the Windows settings (StepActions.Pages) ----
        new("settings", "sound", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Ton", "Windows: Sound"),
        new("settings", "mixer", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Lautstärkemixer", "Windows: Volume mixer"),
        new("settings", "display", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Anzeige", "Windows: Display"),
        new("settings", "nightlight", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Nachtmodus", "Windows: Night light"),
        new("settings", "bluetooth", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Bluetooth und Geräte", "Windows: Bluetooth & devices"),
        new("settings", "wifi", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: WLAN", "Windows: Wi-Fi"),
        new("settings", "network", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Netzwerk", "Windows: Network"),
        new("settings", "vpn", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: VPN", "Windows: VPN"),
        new("settings", "notifications", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Benachrichtigungen", "Windows: Notifications"),
        new("settings", "power", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Netzbetrieb und Akku", "Windows: Power & battery"),
        new("settings", "storage", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Speicher", "Windows: Storage"),
        new("settings", "update", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows Update", "Windows Update"),
        new("settings", "apps", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Installierte Apps", "Windows: Installed apps"),
        new("settings", "defaultapps", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Standard-Apps", "Windows: Default apps"),
        new("settings", "startup", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Autostart", "Windows: Startup apps"),
        new("settings", "background", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Hintergrund", "Windows: Background"),
        new("settings", "colors", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Farben", "Windows: Colors"),
        new("settings", "mouse", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Maus", "Windows: Mouse"),
        new("settings", "printers", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Drucker und Scanner", "Windows: Printers & scanners"),
        new("settings", "gamemode", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Spielmodus", "Windows: Game Mode"),
        new("settings", "microphone", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Mikrofon-Zugriff", "Windows: Microphone access"),
        new("settings", "camera", "windows", StepNeeds.None, FromFile.Quiet, StepValue.None, "Windows: Kamera-Zugriff", "Windows: Camera access"),
        // ---- keys ----
        new("hotkey", null, "keys", StepNeeds.None, FromFile.Asks, StepValue.None, "Tastenkürzel senden", "Send a key combination"),
        new("text", null, "keys", StepNeeds.None, FromFile.Asks, StepValue.None, "Text eintippen", "Type a text"),
        // ---- capture ----
        new("capture", "screenshot", "capture", StepNeeds.PcControl, FromFile.Asks, StepValue.Screen, "Screenshot machen", "Take a screenshot"),
        new("capture", "replay", "capture", StepNeeds.PcControl, FromFile.Asks, StepValue.ClipSeconds, "Letzte Sekunden speichern", "Save the last seconds"),
        // ---- music and sound ----
        new("media", "toggle", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.None, "Wiedergabe / Pause", "Play / pause"),
        new("media", "next", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.None, "Nächster Titel", "Next track"),
        new("media", "previous", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.None, "Vorheriger Titel", "Previous track"),
        // Plays what a stranger chose, with the person's account at another service.
        new("spotify", null, "sound", StepNeeds.Media, FromFile.Asks, StepValue.None, "Playlist starten", "Play a playlist"),
        new("volume", "output", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.Percent, "Lautstärke einstellen", "Set the volume"),
        new("volume", "up", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.Change, "Lauter", "Louder"),
        new("volume", "down", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.Change, "Leiser", "Quieter"),
        new("volume", "mute", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.Switch, "Ton stumm", "Mute sound"),
        new("mic", "default", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.Switch, "Mikrofon an oder aus", "Microphone on or off"),
        new("audiodevice", null, "sound", StepNeeds.Media, FromFile.Quiet, StepValue.DeviceName, "Audiogerät wechseln", "Switch the audio device"),
        new("audio", null, "sound", StepNeeds.Media, FromFile.Quiet, StepValue.None, "Audioprofil anwenden", "Apply an audio profile"),
        new("sleeptimer", "start", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.SleepMinutes, "Musik später stoppen", "Stop the music later"),
        new("sleeptimer", "toggle", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.SleepMinutes, "Sleep-Timer an oder aus", "Sleep timer on or off"),
        new("sleeptimer", "stop", "sound", StepNeeds.Media, FromFile.Quiet, StepValue.None, "Sleep-Timer beenden", "Stop sleep timer"),
        // ---- screens (dark or bright: a key, a touch or the mouse brings the picture back) ----
        new("hdr", null, "screen", StepNeeds.PcControl, FromFile.Quiet, StepValue.Switch, "HDR an oder aus", "HDR on or off"),
        new("brightness", null, "screen", StepNeeds.PcControl, FromFile.Quiet, StepValue.Percent, "Helligkeit einstellen", "Set the brightness"),
        new("oled", null, "screen", StepNeeds.PcControl, FromFile.Quiet, StepValue.Switch, "OLED-Schutz an oder aus", "OLED protection on or off"),
        new("power", "displayoff", "screen", StepNeeds.PcActions, FromFile.Quiet, StepValue.None, "Bildschirme aus", "Displays off"),
        // ---- PC ----
        new("dnd", "deck", "pc", StepNeeds.PcControl, FromFile.Quiet, StepValue.Switch, "Nicht stören an oder aus", "Do not disturb on or off"),
        new("powerplan", null, "pc", StepNeeds.System | StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Energiesparplan wählen", "Choose a power plan"),
        new("powerplan", "next", "pc", StepNeeds.System | StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Nächster Energiesparplan", "Next power plan"),
        new("power", "lock", "pc", StepNeeds.PcActions, FromFile.Quiet, StepValue.None, "PC sperren", "Lock PC"),
        new("power", "sleep", "pc", StepNeeds.PcActions, FromFile.Asks, StepValue.None, "Energiesparen", "Sleep"),
        new("power", "hibernate", "pc", StepNeeds.PcActions, FromFile.Asks, StepValue.None, "Ruhezustand", "Hibernate"),
        new("power", "logoff", "pc", StepNeeds.PcActions, FromFile.Asks, StepValue.None, "Abmelden", "Sign out"),
        new("power", "restart", "pc", StepNeeds.PcActions, FromFile.Asks, StepValue.None, "Neu starten", "Restart"),
        new("power", "shutdown", "pc", StepNeeds.PcActions, FromFile.Asks, StepValue.None, "Herunterfahren", "Shut down"),
        // ---- EmberDeck ----
        new("view", "standard", "deck", StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Ansicht Start", "Home view"),
        new("view", "gaming", "deck", StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Ansicht Gaming", "Gaming view"),
        new("view", "media", "deck", StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Ansicht Medien", "Media view"),
        new("view", "discord", "deck", StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Ansicht Discord Stream", "Discord Stream view"),
        new("view", "development", "deck", StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Ansicht Development", "Development view"),
        new("view", "standby", "deck", StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Ansicht Standby", "Standby view"),
        new("view", "next", "deck", StepNeeds.PcControl, FromFile.Quiet, StepValue.None, "Nächste Ansicht", "Next view"),
        new("theme", null, "deck", StepNeeds.PcOnly, FromFile.Quiet, StepValue.None, "Theme wechseln", "Change the theme"),
        new("timer", null, "deck", StepNeeds.PcControl, FromFile.Quiet, StepValue.TimerMinutes, "Timer starten", "Start timer"),
        // Uses up data and asks servers of others.
        new("speedtest", "start", "deck", StepNeeds.System, FromFile.Asks, StepValue.None, "Speedtest starten", "Start speed test"),
        new("emberdeck", "toggle", "deck", StepNeeds.PcOnly, FromFile.Quiet, StepValue.None, "EmberDeck ein-/ausblenden", "Show/hide EmberDeck"),
        // ---- Discord, home, AI (only where set up); every Discord button can open the microphone towards others or end a call ----
        new("discord", "mute", "discord", StepNeeds.Discord, FromFile.Asks, StepValue.None, "Discord: Mikro stumm", "Discord: mute mic"),
        new("discord", "deafen", "discord", StepNeeds.Discord, FromFile.Asks, StepValue.None, "Discord: Ton aus", "Discord: deafen"),
        new("discord", "leave", "discord", StepNeeds.Discord, FromFile.Asks, StepValue.None, "Discord: Auflegen", "Discord: leave the call"),
        new("discord", "join", "discord", StepNeeds.Discord, FromFile.Asks, StepValue.Channel, "Discord: Kanal beitreten", "Discord: join a channel"),
        new("ha", null, "home", StepNeeds.HomeAssistant, FromFile.Asks, StepValue.Home, "Home Assistant schalten", "Switch Home Assistant"),
        new("claude", null, "ai", StepNeeds.PcOnly, FromFile.Asks, StepValue.Terminal, "Claude Code eine Aufgabe geben", "Give Claude Code a task"),
        new("codex", null, "ai", StepNeeds.PcOnly, FromFile.Asks, StepValue.None, "Codex eine Aufgabe geben", "Give Codex a task"),
        // ---- between steps ----
        new("wait", "time", "wait", StepNeeds.None, FromFile.Quiet, StepValue.Seconds, "Kurz warten", "Wait a moment"),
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

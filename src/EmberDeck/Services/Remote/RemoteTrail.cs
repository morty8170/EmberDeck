using System.Collections.Frozen;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The trail phones and tablets leave on this PC: one line in the local log (emberdeck.log) per connection, start, PC
/// action, change of "PC-Steuerung", microphone switched on, Discord action, AI approval, and new task, tick or note. A
/// line holds the beginning of the device's random id (<see cref="Label"/>) and fixed words for what it did, for example
/// "device AbCd1234: shortcut.start script". Never the device's name, a tile's or game's title, an address, a path, a
/// window, a channel or what a task or note says: callers hand over fixed words only, and any other word becomes "other".
/// The PC shows no Windows notification for what a device does (the answer belongs on the device), so this trail and the
/// device list are where the PC can tell which device did something. It knows no window and no notification area.
/// Each kind has its own log area: an area writes at most <see cref="Log.AreaBudget"/> lines a minute (further ones are
/// only counted), so a device that floods one kind never hides another kind. A problem report takes areas and counts from
/// the log, never these lines (DiagnosticReport.SummarizeLog).
/// </summary>
public sealed class RemoteTrail
{
    internal const string ConnectionArea = "remote-connection", StartArea = "remote-start", PcActionArea = "remote-pc-action",
        PcControlArea = "remote-pc-control", DiscordArea = "remote-discord", ApprovalArea = "remote-approval", EntryArea = "remote-entry";

    /// <summary>What a start names besides its command: what it switched, where the command alone does not say it.</summary>
    internal const string MicrophoneOn = "microphone on", MicrophoneOff = "microphone off", HomeAssistant = "home assistant",
        AudioProfile = "audio profile", SleepTimer = "sleep timer", Chain = "chain";

    /// <summary>Characters of the device id a line shows: enough to tell the (at most 32) paired devices apart, not the
    /// whole id a device signs in with. The id itself is no secret (it travels in every sign-in; the device key proves the
    /// device), but the log has no need for it.</summary>
    internal const int LabelLength = 8;

    /// <summary>Every word a line may hold.</summary>
    private static readonly FrozenSet<string> Words = new[]
    {
        // Commands that start or switch something (RemoteHostHooks.Launched).
        "shortcut.start", "custom.run", "games.launch", "media.launch", "media.resume", "steam.open", "audio.set",
        // The kinds of a saved shortcut (Steps.StepTable; a test compares them) and what a built widget's block switches.
        "app", "folder", "url", "hotkey", "script", "system", "package", "game", "file", "focus", "tool", "settings", "text", "capture", "media", "spotify", "volume",
        "mic", "audiodevice", "audio", "sleeptimer", "hdr", "brightness", "oled", "power", "dnd", "powerplan", "view", "theme", "timer", "speedtest", "emberdeck",
        "discord", "ha", "claude", "codex", "wait", Chain, MicrophoneOn, MicrophoneOff, HomeAssistant, AudioProfile, SleepTimer,
        // PC actions (RemoteCommandTable.PcActions).
        "lock", "sleep", "displayoff", "hibernate", "logoff", "restart", "shutdown",
        // An update a device confirmed (RemoteCommands.Update.cs): that it did, no version.
        "update",
        // "PC-Steuerung" (RemoteCommands.PcControl.cs).
        "brightness", "oled on", "oled off", "dnd on", "dnd off", "hdr on", "hdr off", "power plan", "window to front",
        "timer.start", "timer.pause", "timer.reset", "timer.set", "timer.extend", "timer.dismiss",
        // A screenshot and a clip of the last seconds were asked for (RemoteCommands.Capture.cs; Steps, "capture"); keeping them was switched, or
        // the question about it brought up on the PC.
        "screenshot", "clip", "clips on", "clips off", "clips ask",
        // Discord (RemoteCommands.Launch.cs, DiscordButton; the favourites: RemoteCommands.Discord.cs).
        "mute", "deafen", "leave", "join", "userMute", "favorite on", "favorite off",
        // AI approvals (RemoteApprovals).
        RemoteApprovals.Accept, RemoteApprovals.Decline,
        // Tasks and notes (RemoteCommands.Entries.cs).
        "task added", "task ticked", "task unticked", "note added",
    }.ToFrozenSet(StringComparer.Ordinal);

    private readonly Action<string, string> _write;

    /// <param name="write">Takes a line's area and text; default <see cref="Log.Info"/>.</param>
    public RemoteTrail(Action<string, string>? write = null) => _write = write ?? Log.Info;

    /// <summary>How a line names the device: "device " and the first characters of its random id.</summary>
    internal static string Label(string deviceId) =>
        "device " + (RemoteDeviceStore.ValidId(deviceId) ? deviceId[..LabelLength] : "unknown");

    /// <summary>A device signed in (RemoteController.Connected: its id).</summary>
    public void Connected(string deviceId) => _write(ConnectionArea, Label(deviceId) + ": connected");

    /// <summary><see cref="RemoteHostHooks.Launched"/>.</summary>
    public void Launched(IRemoteCaller caller, string method, string? what) =>
        Did(StartArea, caller, what is null ? Word(method) : Word(method) + " " + Word(what));

    /// <summary><see cref="RemoteHostHooks.PcAction"/>.</summary>
    public void PcAction(IRemoteCaller caller, string action) => Did(PcActionArea, caller, Word(action));

    /// <summary><see cref="RemoteHostHooks.PcControl"/>.</summary>
    public void PcControl(IRemoteCaller caller, string what) => Did(PcControlArea, caller, Word(what));

    /// <summary><see cref="RemoteHostHooks.DiscordAction"/>.</summary>
    public void Discord(IRemoteCaller caller, string action) => Did(DiscordArea, caller, Word(action));

    /// <summary><see cref="RemoteHostHooks.Entry"/>.</summary>
    public void Entry(IRemoteCaller caller, string what) => Did(EntryArea, caller, Word(what));

    /// <summary>A device answered an AI request (<see cref="RemoteApprovals"/>): the choice, never the request.</summary>
    public void Answered(string deviceId, string agent, string choice, bool delivered) =>
        _write(ApprovalArea, Label(deviceId) + ": " + Word(choice) + (delivered ? "" : " (delivery uncertain)"));

    private void Did(string area, IRemoteCaller caller, string what)
    {
        ArgumentNullException.ThrowIfNull(caller);
        _write(area, Label(caller.Device.Id) + ": " + what);
    }

    private static string Word(string word) => Words.Contains(word) ? word : "other";
}

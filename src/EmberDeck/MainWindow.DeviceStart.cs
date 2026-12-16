using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// What phones and tablets start and switch on the PC beyond the core's starts (Android app plan, lane L8b): saved entries
// the PC itself would ask about, built widgets' blocks and the Discord buttons. The rules are in
// Services/Remote/RemoteCommands.Launch.cs; here only the host's side of its hooks (RemoteHooks in MainWindow.Remote.cs).
public partial class MainWindow
{
    /// <summary>RemoteHostHooks.RunSaved: a saved entry a device started, built anew by the remote table from the saved
    /// profile, runs like a tap on the PC but without the PC's question (the device asked where the entry is marked).
    /// Audio profile steps of a chain name the saved profile by its id, as on the PC.</summary>
    private Task RunSavedFromDeviceAsync(JsonObject action) =>
        LauncherService.RunFromDeviceAsync(action, new LauncherService.AudioSteps(id => AudioProfile.Saved(_profile, id), ApplyAudioStepAsync));

    /// <summary>"custom.run" in the host's own table: phones and tablets send it for a block of a built widget, and the
    /// remote table resolves and runs it for them from the saved profile (RemoteCommands.Launch.cs, with the device's
    /// rights). The panel's built widgets run their blocks themselves, with their own questions (CustomWidget.tsx), so the
    /// panel never sends it; if it did, nothing runs.</summary>
    private static object CustomRunOnPanel() => throw new InvalidOperationException("Eigene Widgets führen ihre Aktionen am PC selbst aus.");

    /// <summary>A device switches Discord ("Discord bedienen"): a Windows notification "… – ausgelöst von „&lt;Gerät&gt;“"
    /// before it runs (it can switch the PC's microphone on); the log only notes which action.</summary>
    private void NoticeDiscordAction(IRemoteCaller caller, string action)
    {
        Log.Info("remote", "discord action: " + action);
        if (_closed || _tray == null) return;
        var name = caller.Device.Name;
        var what = DiscordActionName(action);
        _tray.Notify(Loc.T("Discord vom Gerät", "Discord from a device"),
            Loc.T($"„{what}“ – ausgelöst von „{name}“.", $"“{what}” – triggered from “{name}”."),
            () => OpenRemote("center"));
    }

    /// <summary>What a Discord button of a device did, in the host's language.</summary>
    internal static string DiscordActionName(string action) => action switch
    {
        "mute" => Loc.T("Discord-Mikrofon umgeschaltet", "Discord microphone switched"),
        "deafen" => Loc.T("Discord-Ton umgeschaltet", "Discord sound switched"),
        "join" => Loc.T("Discord-Sprachkanal beigetreten", "Joined a Discord voice channel"),
        "leave" => Loc.T("Discord-Gespräch verlassen", "Left the Discord call"),
        "userMute" => Loc.T("Discord-Teilnehmer für den PC stumm oder hörbar geschaltet", "Muted or unmuted a Discord participant for the PC"),
        _ => action,
    };
}

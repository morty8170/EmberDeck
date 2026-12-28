using System.Diagnostics;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;

namespace EmberDeck;

// Shortcuts: one action or several steps (Services/Steps). Here only how the steps reach the window's services; what each
// does, when it asks and what a device may do is decided in StepTable, StepRunner and RemoteCommands.Launch.cs.
public partial class MainWindow
{
    private StepRunner? _stepRunner;
    private StepRunner Steps => _stepRunner ??= new StepRunner(new StepActions(StepServices()), new StepApprovals(AppPaths.FilePath("step-approvals.json")),
        LaunchConfirmation.Ask, () => _sessionLock.IsLocked);

    private StepServices StepServices()
    {
        var commands = Commands();
        return new StepServices
        {
            // The arguments arrive like those of the interface: as plain JSON, whatever .NET type a number had.
            Host = async (name, args) =>
            {
                if (!commands.TryGet(name, out var run)) throw new InvalidOperationException("Unbekannte EmberDeck-Aktion.");
                return await run(JsonNode.Parse(args.ToJsonString())!) switch { null => null, JsonNode node => node, var result => JsonOptions.Node(result) };
            },
            State = () => _publisher.Snapshot,
            Profile = () => _profile,
            Audio = () => Task.Run(_audio.Read),
            AudioProfile = ApplyAudioStepAsync,
            Keys = LauncherService.SendKeysAsync,
            Type = LauncherService.TypeTextAsync,
            Start = start => { using var process = Process.Start(start); },
            Game = (id, origin) => _games.LaunchAsync(id, origin == StepOrigin.Device ? RemoteRefused.PcOnly : null),
            HaTurn = _ha.TurnAsync,
            Panel = action => Emit("hotkey", new { action }),
            Theme = id => Emit("theme", new { id }),
            PackageInstalled = InstalledPrograms.InstalledAsync,
            GameReady = (id, origin) => _games.RequireStartableAsync(id, origin == StepOrigin.Device ? RemoteRefused.PcOnly : null),
            HaProblem = _ha.SwitchProblem,
            NotSetUp = what => what switch
            {
                "spotify" => _spotify.NotLinked,
                "discord" => DiscordConnection.NotSetUp,
                "claude" => _claude.StartProblem(),
                "codex" => _codex.StartProblem(),
                _ => null,
            },
            OledActive = () => _oled.Active,
        };
    }

    private async Task<object> RunShortcutAsync(JsonNode args) => await RunStepsAsync(args, StepOrigin.Panel);
    private async Task<object> RunStepsAsync(JsonNode entry, StepOrigin origin, Func<bool>? allowed = null)
    {
        (await Steps.RunAsync(entry, origin, allowed)).ThrowIfFailed();
        return true;
    }

    /// <summary>"shortcut.start": the saved shortcut with this id, exactly as the saved profile holds it (whatever else the
    /// sender adds), with the same questions as a tap on its tile.</summary>
    private async Task<object> StartShortcutAsync(JsonNode args) =>
        await RunShortcutAsync(LauncherService.SavedShortcut(_profile, Arg.Str(args, "id")) ?? throw new InvalidOperationException("Diesen Shortcut gibt es nicht mehr."));

    /// <summary>RemoteHostHooks.RunSaved: a saved entry a device started, built anew by the remote table from the saved
    /// profile. It runs like a tap on the PC but never asks there (the device asked where it has to be asked),
    /// and it ends once the device is removed, its rights change or the way it came in by is switched off here.</summary>
    private Task RunSavedFromDeviceAsync(IRemoteCaller caller, JsonObject action)
    {
        var way = _remote.StaysOn(caller.Listener);
        return RunStepsAsync(action, StepOrigin.Device, () => _remoteDevices.Holds(caller.Device) && way());
    }

    /* ---------------- shortcuts for a program ---------------- */

    private ProgramInFront? _programInFront;
    /// <summary>The panel learns another program in front at once instead of with the next update, while one of its cards has
    /// buttons for a program and the deck can be seen.</summary>
    private void FollowPrograms(FocusGuard focus)
    {
        _programInFront = new ProgramInFront(WindowOwner.Name, _ => { if (!_closed && IsVisible && WindowState != System.Windows.WindowState.Minimized) Patch(new JsonObject { ["activity"] = JsonOptions.Node(ActivityService.Read()) }); });
        ActivityService.Front = () => _programInFront.Current;
        focus.Foreign += _programInFront.Look;
        _programInFront.Look(focus.LastForeign);
        _programInFront.Follow(_profile);
    }
}

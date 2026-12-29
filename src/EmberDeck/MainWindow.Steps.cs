using System.Diagnostics;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;

namespace EmberDeck;

// Shortcuts: one action or several steps (Services/Steps). Here only how the steps reach the window's services; what each
// does, when it asks and what a device may do is decided in StepTable, StepRunner and RemoteCommands.Launch.cs.
public partial class MainWindow
{
    // One for the whole run, whichever thread asks first: what waits in it stands in no file yet.
    private readonly Lazy<ForeignSteps> _foreign = new(() => new ForeignSteps(AppPaths.FilePath("foreign-steps.json")));
    /// <summary>What came from somebody else's file: every file with actions goes past it before the interface gets it, and every
    /// profile that is stored.</summary>
    private ForeignSteps Foreign => _foreign.Value;
    /// <summary>Every saved profile: the shown one, the others and the backups. What stands in one of them without a mark is the
    /// person's own, whichever profile they read the file into. While one cannot be read, only the shown one counts.</summary>
    private IEnumerable<JsonNode> OwnProfiles() => new ProfileReferences().Collect(_profile?.ToJsonString() ?? "{}")?.Profiles() ?? (_profile is null ? [] : [_profile]);
    private object DismissImport(JsonNode args) { Foreign.Dismiss(Arg.Int(args, "file", 0)); return true; }
    private string ForSlot(JsonNode args)
    {
        var profile = Arg.Node(args, "profile");
        Foreign.Kept(profile);
        return profile.ToJsonString();
    }

    private StepRunner? _stepRunner;
    private StepRunner Steps => _stepRunner ??= BuildSteps();
    private StepRunner BuildSteps()
    {
        var runner = new StepRunner(new StepActions(StepServices()), Foreign, LaunchConfirmation.Ask, () => _sessionLock.IsLocked);
        // The panel owns the profile: it lifts its own marks and turns the switch off (shell/useAgreedSteps.ts).
        // The card that started it shows how far it is, and the PC can end what a phone started.
        runner.Progress += p => Emit("step", new { id = p.Id, index = p.Index, count = p.Count, state = Word(p.State) });
        runner.Agreed += yes => Emit("agreed", new { id = yes.Id, steps = yes.Steps.Select(s => (s with { Mark = default }).Json()), off = yes.Off });
        return runner;
    }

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
            GameTitle = _games.Title,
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
            Hdr = new StepHdr(_hdr),
            Capture = new Services.Capture.CaptureStep(_capture, _captureWorld),
        };
    }

    private async Task<object> RunShortcutAsync(JsonNode args) => await RunStepsAsync(args, StepOrigin.Panel);
    private async Task<object> RunStepsAsync(JsonNode entry, StepOrigin origin, Func<bool>? allowed = null, StepConsent? consent = null)
    {
        (await Steps.RunAsync(entry, origin, allowed, consent)).ThrowIfFailed();
        return true;
    }

    private static string Word(StepState state) => state.ToString().ToLowerInvariant();
    /// <summary>"shortcut.try": "Ausprobieren" in the editor.</summary>
    private async Task<object> TryShortcutAsync(JsonNode args) =>
        (await Steps.TryAsync(args)).Select(step => new { index = step.Index, state = Word(step.State), error = step.Error }).ToArray();

    /* ---------------- what the shortcut editor offers ---------------- */

    private ProgramList? _programList;
    private ProgramList Programs => _programList ??= new ProgramList(InstalledPrograms.StartMenu, InstalledPrograms.AppsAsync, _windows.OpenPrograms, path => GameService.SizedIcon(path, LauncherService.KeptIconSize), InstalledPrograms.IconAsync);
    private object FollowProgram(bool shown) { _programInFront?.Show(shown); return true; }
    /// <summary>"programs.icon": of a listed program, or of a game by "game:" and its id in the library.</summary>
    private async Task<object?> ProgramIconAsync(string id) => id.StartsWith("game:", StringComparison.Ordinal) ? await Task.Run(() => _games.ProgramIcon(id[5..])) : await Programs.IconAsync(id);

    /// <summary>"shortcut.start": the saved shortcut with this id, exactly as the saved profile holds it (whatever else the
    /// sender adds), with the same questions as a tap on its tile.</summary>
    private async Task<object> StartShortcutAsync(JsonNode args) =>
        await RunShortcutAsync(LauncherService.SavedShortcut(_profile, Arg.Str(args, "id")) ?? throw new InvalidOperationException("Diesen Shortcut gibt es nicht mehr."));

    /// <summary>RemoteHostHooks.RunSaved: a saved entry a device started, built anew by the remote table from the saved
    /// profile. It runs like a tap on the PC but never asks there (the device asked where it has to be asked),
    /// and it ends once the device is removed, its rights change or the way it came in by is switched off here.</summary>
    private Task RunSavedFromDeviceAsync(IRemoteCaller caller, JsonObject action, StepConsent? consent)
    {
        var way = _remote.StaysOn(caller.Listener);
        return RunStepsAsync(action, StepOrigin.Device, () => _remoteDevices.Holds(caller.Device) && way(), consent);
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

using System.Windows.Interop;
using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// Captures ("Aufnahme"): what the window knows about screens, games, lock and power goes in, the state "capture" goes out. The
// services do the rest off this thread.
public partial class MainWindow
{
    private CaptureWorld _captureWorld = null!;
    private CaptureConfig _captureConfig = null!;
    private CaptureLibrary _captures = null!;
    private CaptureService _capture = null!;
    private CapturePace _capturePace = null!;
    private StartMarker _captureStart = null!;
    private CaptureCommands _captureCommands = null!;
    private readonly ClipQuestion _clipQuestion = new(TimeProvider.System);

    /// <summary>Wires captures (constructor, after InitRemote).</summary>
    private void InitCapture()
    {
        var shell = new WindowsCaptureShell();
        // A copy with its own data folder that a program drives captures nothing: no test can photograph somebody's screen.
        _captureWorld = new CaptureWorld(() => _sessionLock.Presence, AppPaths.TestCopy && AgentStart.Inspected, FrontMonitor,
            () => System.Windows.Forms.SystemInformation.TerminalServerSession, GC.GetGCMemoryInfo().TotalAvailableMemoryBytes, _games.Watch);
        _captureWorld.Screens(MonitorService.Read());
        _captureWorld.Battery(OnBattery());
        _captureConfig = new CaptureConfig();
        var marker = _captureStart = new StartMarker();
        marker.Recover(_captureConfig); // did the last start of clips take EmberDeck down? Asked before anything of clips begins
        _photos.ShotFolder = () => _captureConfig.Current.ShotFolder; // frames and slideshow then also know ours by name in that folder
        _captures = new CaptureLibrary(shell);
        var files = new CaptureFiles();
        _capture = new CaptureService(new CaptureEngine(_captureConfig, marker), _captureConfig, files, _captures, shell, _captureWorld, TimeProvider.System, new AreaOverlay(), hasKey: HasClipKey);
        _captureCommands = new CaptureCommands(_capture, _captures, _captureConfig, files, _captureWorld, shell, PickCaptureFolder,
            keys => { var (shot, clip) = _hotkeys.SetCapture(keys.Shot, keys.Clip); return new CaptureHotkeyStatus(shot, clip); }, () => _capture.ProfileChanged(_profile));
        _capture.ProfileChanged(_profile);
        _capturePace = new CapturePace(() => Dispatcher.BeginInvoke(() => { if (!_closed) { var state = _capture.State(); TellCaptureTray(state); Patch(new JsonObject { ["capture"] = state }); } }), TimeProvider.System);
        _capture.Changed += _capturePace.Signal;
        _sessionLock.Changed += _captureWorld.Session;
        _audio.Changed += _capture.OutputChanged;
        // Which game runs comes from the scan, whether it is in front from Windows (FocusGuard).
        _games.Changed += _ => Dispatcher.BeginInvoke(TellCaptureGame);
        _capture.TidyAsync().Forget("capture-tidy");
    }

    /// <summary>The screen of the last window of another program in front, as <see cref="MonitorInfo.Id"/>.</summary>
    private string? FrontMonitor() => CaptureMonitor(_focus?.LastForeign ?? 0);
    private string? CaptureMonitor(nint window) => WinUser.ScreenOf(window) is { } name ? _captureWorld.Monitors.FirstOrDefault(m => m.DeviceName == name)?.Id : null;

    /// <summary>The screen the deck has for itself right now (<see cref="MonitorInfo.Id"/>), or null (UI thread). Everybody who has to know it asks
    /// here: captures and HDR once had two answers, and HDR called the panel the main screen because the deck stood in a window on that one.</summary>
    private string? DeckScreenId() => DeckScope.TakenScreen(DeckHidden, PanelFullscreen, _panelMissing, CaptureMonitor(new WindowInteropHelper(this).Handle));
    private void TellCaptureDeck() => _captureWorld.Deck(DeckScreenId());

    /// <summary>The running game, and whether the window in front is one of its (UI thread). The deck itself never counts as in
    /// front: a tap on it takes nothing away from the game.</summary>
    private void TellCaptureGame()
    {
        if (_closed) return;
        var game = _games.Current;
        _captureWorld.Playing(game == null ? null : (game.Title, game.MonitorId ?? "", _focus?.LastForeign is { } front and not 0 && game.Pids.Contains(WinUser.ProcessOf(front))));
    }

    /// <summary>The entry in the notification area: there once the person has said yes to the last seconds (UI thread).</summary>
    private void TellCaptureTray(JsonObject state)
    {
        var (offered, on, keeping) = CaptureService.Tray(state);
        _tray?.SetCapture(offered, on, keeping);
    }
    private void SwitchClips(bool on) => Task.Run(() =>
    {
        if (!_capture.SetMode(on ? null : CaptureMode.Off) && !on) TellClipsOff();
    }).Forget("capture-tray");
    /// <summary>They are off, but capture.json could not be written.</summary>
    private void TellClipsOff() => Dispatcher.BeginInvoke(() => _tray?.Notify("EmberDeck", Loc.T("Clips sind aus, aber nur bis zum nächsten Start. EmberDeck konnte das nicht speichern.", "Clips are off, but only until the next start. EmberDeck could not save that."), () => { }));

    /// <summary>A phone or tablet switches the last seconds, or asks for the first yes ("ask"): that brings up the question of the card on the
    /// dashboard, which only somebody at the PC can answer. "hidden": nobody would see it there; the deck never comes to the front for it. "busy"
    /// and "declined": <see cref="ClipQuestion"/>.</summary>
    private Task<JsonObject> ClipsForDeviceAsync(string mode, Services.Remote.RemoteDevice device) => mode != "ask"
        ? Task.Run(() => CaptureForDevices.Switch(_capture, mode == "last", TellClipsOff))
        : Dispatcher.InvokeAsync(() =>
        {
            if (_closed || DeckHidden) return CaptureForDevices.No("hidden");
            if (_clipQuestion.Ask(device.Id) is { } no) return no == ClipQuestion.Asked ? CaptureForDevices.Yes() : CaptureForDevices.No(no);
            Emit("capture.ask", new { device = device.Name, seconds = (int)ClipQuestion.Stands.TotalSeconds });
            return CaptureForDevices.Yes();
        }).Task;

    /// <summary>Whether a paired device has the clip key of its Gaming page, so that the PC keeps seconds for it. Not while phones and tablets are
    /// switched off as a whole. Null: nobody can say right now.</summary>
    private bool? HasClipKey(string id, JsonNode? profile)
    {
        if (profile == null) return null;
        if (_usage == RemoteUsage.Panel || !_remote.Config.Enabled) return false;
        try { return _remoteDevices.Find(id) is { } device && RemoteCommandTable.HasGamingClip(device, profile); }
        catch (InvalidOperationException) { return null; }
    }
    private void TellPhoneKey(string device, bool used) => Dispatcher.BeginInvoke(() => { if (!_closed) _capture.PhoneKey(device, used, _profile); });
    /// <summary>The paired devices, their rights or their layouts changed (UI thread).</summary>
    private void ClipKeysChanged() { if (_captureConfig.Current.ClipDevices.Count > 0) _capture.ProfileChanged(_profile); }

    private string? PickCaptureFolder()
    {
        var dialog = new Microsoft.Win32.OpenFolderDialog { Title = Loc.T("Ordner für Aufnahmen", "Folder for captures") };
        return dialog.ShowDialog(this) == true ? dialog.FolderName : null;
    }

    /// <summary>Closing, also for an update: a picture that is being saved gets five seconds, and one that could not be saved before is
    /// saved now, if need be in EmberDeck's own folder.</summary>
    private async Task CaptureStoppedAsync()
    {
        await _capture.IdleAsync(TimeSpan.FromSeconds(5));
        await _capture.RescueAsync(TimeSpan.FromSeconds(3));
        // A driver in the middle of a start is not left alone with a program that goes away.
        await _capture.EndReplayAsync(TimeSpan.FromSeconds(3));
    }

    /// <summary>The window is closed; nothing here waits.</summary>
    private void EndCapture()
    {
        _sessionLock.Changed -= _captureWorld.Session;
        _audio.Changed -= _capture.OutputChanged;
        _capturePace.Dispose();
        _captureStart.Close(); // also when Windows signs out and nobody could wait above
        _capture.DisposeAsync().AsTask().Forget("capture");
    }
}

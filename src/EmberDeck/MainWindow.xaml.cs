using System.Diagnostics;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using EmberDeck.Agents;
using EmberDeck.Services;
using Microsoft.Win32;

namespace EmberDeck;

// The window and its services: construction, event wiring and the start. The other parts of this class live in
// MainWindow.*.cs (bridge, state, poll, pushes, window behaviour, WebView, commands, integrations).
public partial class MainWindow : Window
{
    private readonly ProfileStore _profiles = new();
    private readonly AudioSpectrum _spectrum = new();
    private readonly NotificationCenter _notifications = new();
    private readonly RequestBroker _requests = new();
    private readonly HardwareService _hardware = new();
    private readonly GameService _games = new();
    private readonly DiscordConnection _discordConnection = new();
    private readonly TouchCursorGuard _cursorGuard = new();
    private readonly FpsService _fps;
    // Album covers go to the dashboard as short addresses served by this store, not as data URIs in every update.
    private readonly CoverStore _covers = new();
    // Game covers likewise: an address per cached picture instead of a data URI per request.
    private readonly GameArtStore _gameArt = new();
    private readonly MusicService _music;
    private readonly BackgroundService _backgrounds = new();
    private readonly ProfileSlots _slots = new();
    private readonly ProfileReferences _references = new();
    private readonly UiErrorLog _uiErrors = new();
    private readonly HotkeyService _hotkeys;
    private bool _discordProbe;
    private readonly AudioService _audio = new();
    private readonly MediaService _media;
    private readonly WeatherService _weather = new();
    private readonly OledService _oled = new();
    // Panel brightness per view; the brightness from before comes back when such a view ends, also after a crash.
    private readonly ViewBrightness _viewBrightness = ViewBrightness.ForMonitors();
    private readonly DiscordService _discord = new();
    private readonly NetworkService _network = new();
    // Program icons of the window switcher: one store, shared with the phone display's picture path (RemotePictures).
    private readonly IconStore _icons = new();
    private readonly WindowService _windows;
    private readonly UpdateService _updates = new();
    // Anonymous usage numbers (UsageStats): the decision is read (and migrated from 0.32.0) before the interface loads.
    private readonly UsageStats _usageStats;
    private readonly SecurityCheck _security = new();
    private readonly PhotoService _photos = new();
    private readonly SleepTimerService _sleep;
    private readonly DemandService _demand = new();
    private readonly StorageService _storage = new();
    private readonly PeripheralBatteryService _batteries = new();
    private readonly FeedService _feeds = new();
    private readonly MarketService _markets = new();
    private readonly GitHubService _github = new();
    private readonly SteamService _steam = new();
    private readonly SpotifyService _spotify = new();
    private readonly CloseFlush _closeFlush = new();
    private DateTimeOffset _storageAt, _powerAt, _warningsAt;
    private SensorReading[] _lastSensors = [];
    private readonly SensorRange _sensorRange = new();
    private TrayService? _tray;
    private readonly HomeAssistantService _ha;
    private readonly CodexAdapter _codex;
    private readonly ClaudeAdapter _claude;
    private readonly AgentNotices _agentNotices;
    // When Codex and Claude worked, waited and how it ended: the last two hours, in memory only ("agents.activity").
    private readonly AgentActivity _agentActivity = new();
    private readonly DispatcherTimer _timer = new() { Interval = HostSchedule.Visible };
    // Panel placement and the taskbar keep a 2-second check of their own, also while the update runs slower (hidden deck).
    private readonly DispatcherTimer _placement = new() { Interval = TimeSpan.FromSeconds(2) };
    private readonly string[] _args;
    private bool _polling, _closed;
    private bool _agentProbe;
    private DateTimeOffset _lastAgentProbe;
    // What the interface sees and what goes out for it (snapshot, delta, patch).
    private readonly StatePublisher _publisher;
    // Connected phones and tablets: the same stream, projected per device, and the profile on every save (RemoteHub).
    private readonly Services.Remote.RemoteHub _remoteHub;
    // Commands from the interface: the allowlist (Commands) and its checks.
    private readonly BridgeDispatcher _bridge;
    private JsonNode? _profile;
    public MainWindow(string[] args)
    {
        // A session that ended by itself is removed on the UI thread, behind its commands still queued there.
        _remoteHub = new(_demand, _spectrum, _network, _haInterest, () => _profile, action => Dispatcher.BeginInvoke(action));
        _windows = new(_icons);
        _publisher = new((name, data) => { Emit(name, data); FanOut(name, data); }); _bridge = new(Commands(), Respond);
        InitializeComponent(); _args = args; _fps = new FpsService(FpsServiceOnly(args)); _profile = _profiles.Read(); Loc.Apply(_profile); _hotkeys = new(() => new WindowInteropHelper(this).Handle);
        _usageStats = UsageStats.ForArgs(args); _usageStats.Load(_profile);
        _ha = new(_notifications); _codex = new(_requests, _notifications); _claude = new(_requests, _notifications);
        // Notices of Claude and Codex whose occasion has passed are gone before the interface reads the list.
        _agentNotices = new(_notifications, _requests);
        _media = new(_covers); _music = new(_covers);
        _games.ArtAddress = _gameArt.Address;
        _games.Presenting = () => _fps.Presenting; _games.FramesWanted = _fps.Want;
        _sleep = new(_media, _audio);
        _sleep.Changed += () => Dispatcher.BeginInvoke(() => { if (_closed) return; Patch(new JsonObject { ["sleepTimer"] = JsonOptions.Node(_sleep.Snapshot()) }); });
        _sleep.Finished += paused => Dispatcher.BeginInvoke(() => _notifications.Add("sleep:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds(), "Medien", "Sleep-Timer abgelaufen",
            paused > 0 ? "Die Wiedergabe wurde pausiert." : "Es lief keine Wiedergabe, die pausiert werden konnte.", "normal"));
        InitPcControl();
        InitHardwareDetails();
        InitHdr();
        _requests.Changed += () => Dispatcher.BeginInvoke(() => Emit("requests", _requests.Read()));
        _notifications.Changed += () => Dispatcher.BeginInvoke(() => Emit("notifications", _notifications.Read()));
        // Security & compatibility: a finished check goes out at once and updates the notices about blocked parts;
        // a start Windows refused (shortcut, update, library) is re-checked right away.
        _security.Checked += report => Dispatcher.BeginInvoke(() => { if (_closed) return; PublishSecurity(report); });
        AppControl.Recorded += () => _security.RunAsync().Forget("security-check");
        _media.Changed += () => Dispatcher.BeginInvoke(() => PushMediaAsync().Forget("media-push"));
        // Visualizer bands (~20/s) go straight to the dashboard as a small event, not into the snapshot.
        _spectrum.Bands += bands => Dispatcher.BeginInvoke(() => { Emit("spectrum", bands); _remoteHub.PublishEvent("spectrum", bands); });
        // Audio changes reported by Windows (volume keys, another default device, an app starting) go out at once; the
        // regular update then reads audio only every 30 s as a safety net (AudioService.Current).
        _audio.Icon = _icons.Address;
        _audio.Changed += () => Dispatcher.BeginInvoke(() => PushAudioAsync().Forget("audio-push"));
        _audio.Watch();
        // Discord events: speaking is pushed as a tiny patch; member or channel changes re-read the voice state.
        _discordConnection.SpeakingChanged += () => Dispatcher.BeginInvoke(() =>
        {
            if (_closed) return;
            Patch(new JsonObject { ["discordSpeaking"] = _discordConnection.Speaking() });
        });
        _discordConnection.VoiceChanged += () => Dispatcher.BeginInvoke(() => PushDiscordAsync().Forget("discord-push"));
        // Text channels (opt-in): new messages of the open channel go straight to the dashboard; mentions become notices.
        _discordConnection.TextChanged += (evt, message) => Dispatcher.BeginInvoke(() => { if (!_closed) Emit("discordText", new JsonObject { ["evt"] = evt, ["message"] = message }); });
        // One notice per channel: further mentions there replace it with a count (MentionGroups).
        _discordConnection.Mentioned += (key, title, body) => Dispatcher.BeginInvoke(() => _notifications.Replace("discord-mention:" + key + ":", "Discord", title, body, "normal"));
        _discordConnection.TextEnabled = _profile?["settings"]?["discordText"]?.GetValue<bool>() == true;
        _games.SetManual(_profile); ActivityService.Watch(_profile);
        ApplyAgentSettings();
        ApplyBatterySettings();
        // Agent status and answers reach the dashboard right away (at most about three updates per second) instead of
        // with the next 2-second poll.
        var agentPatch = new Coalescer(TimeSpan.FromMilliseconds(300), () => Dispatcher.BeginInvoke(() => { if (!_closed) Patch(new JsonObject { ["codex"] = _codex.Snapshot(), ["claude"] = _claude.Snapshot(), ["agentActivity"] = _agentActivity.Version }); }));
        // When they worked, noted at the moment of the change and before anybody hears of it.
        _codex.Changed += () => _codex.Note(_agentActivity); _claude.Changed += () => _claude.Note(_agentActivity);
        _codex.Changed += agentPatch.Signal; _claude.Changed += agentPatch.Signal;
        // Each change counts a version, so the regular update rebuilds these parts only after a change (PollCarry).
        _codex.Changed += () => Interlocked.Increment(ref _agentVersion); _claude.Changed += () => Interlocked.Increment(ref _agentVersion);
        // Home Assistant bundles its control changes itself (HomeAssistantService.ControlsBatch, 250 ms): one patch per
        // bundle, with only the entities widgets show.
        _ha.ControlsChanged += () =>
        {
            Interlocked.Increment(ref _haVersion);
            Dispatcher.BeginInvoke(() => { if (!_closed) Patch(new JsonObject { ["haControls"] = _ha.ControlsSnapshot(_haInterest.Union()) }); });
        };
        _updates.Changed += () => Dispatcher.BeginInvoke(() => { if (!_closed) Patch(new JsonObject { ["update"] = _updates.Snapshot() }); });
        InitRemote();
        InitCapture();
        // The frame before the first Show (R32): borderless for full screen on the panel, as before, otherwise the Windows
        // title bar. The usage (remote.json) is known from here on.
        UpdateFrame();
        Loaded += async (_, _) => await InitializeAsync();
        ShowInTaskbar = TaskbarButton;
        _tray = new TrayService(ToggleFromTray, () => ShowDeck(true), () => ReportFromTrayAsync().Forget("tray-report"), () => Close(),
            new TrayRemote(SetRemoteEnabled, () => OpenRemote("pair"), () => OpenRemote("center")), SwitchClips);
        UpdateRemoteTray(); TellCaptureTray(_capture.State());
        // Installers and Windows Update close apps through the Restart Manager (WM_QUERYENDSESSION /
        // WM_ENDSESSION with ENDSESSION_CLOSEAPP). WPF does not exit on that by itself.
        SourceInitialized += (_, _) =>
        {
            var handle = new WindowInteropHelper(this).Handle;
            HwndSource.FromHwnd(handle)?.AddHook(SessionHook);
            // A dark title bar like the dashboard, set before the window is shown (kept while it is borderless).
            NativeFrame.Dark(handle);
            _cursorGuard.Dashboard = handle;
            // Taps on the full-screen panel do not take the focus from the program in front (see FocusGuard).
            _focus = new FocusGuard(handle); HwndSource.FromHwnd(handle)?.AddHook(_focus.Hook);
            _focus.Foreign += _ => TellCaptureGame();
            _captureCommands.RegisterKeys();
            LauncherService.BeforeKeys = () => _focus?.GiveBackForeground() == true;
            FollowPrograms(_focus);
            // Edge swipes on the touch panel belong to the dashboard, not to the Windows taskbar or notification centre.
            if (!EdgeGestures.DisableWhenFullscreen(handle)) Log.Error("edge-gestures", new InvalidOperationException("Windows hat das Abschalten der Randgesten abgelehnt."));
            // Screens turned off by Windows count like a hidden deck (WM_POWERBROADCAST, see DisplayPower).
            _displayPower = DisplayPower.Register(handle);
        };
        _timer.Tick += async (_, _) => await PollAsync();
        _placement.Tick += (_, _) => KeepPlaced();
        StateChanged += (_, _) => UpdateDeckVisibility();
        IsVisibleChanged += (_, _) => UpdateDeckVisibility();
        SystemEvents.DisplaySettingsChanged += DisplayChanged;
        SystemEvents.PowerModeChanged += PowerChanged;
        Closed += (_, _) =>
        {
            _agentActivity.End();
            EndCapture(); // before the lock events go with the devices
            EndRemote(); // every session gets bye "stopped" and is removed with its leases before the services below go
            _closed = true; _timer.Stop(); _placement.Stop(); DisplayPower.Unregister(_displayPower); _spectrum.Dispose(); _audio.Dispose(); SystemEvents.DisplaySettingsChanged -= DisplayChanged; SystemEvents.PowerModeChanged -= PowerChanged;
            _sleep.Dispose(); _kitchen.Dispose(); DisposeHardwareDetails(); _batteries.Dispose(); _feeds.Dispose(); _markets.Dispose(); _github.Dispose(); _steam.Dispose(); _spotify.Dispose();
            _hdr.End(); _oled.Dispose(); RestoreViewBrightness(); _discord.Restore(); _discordConnection.Dispose(); _cursorGuard.Dispose(); _fps.Dispose(); _hotkeys.Clear(); _hotkeys.ClearCapture(); _codex.Dispose(); _claude.Dispose(); _ha.Dispose(); _games.Dispose(); _updates.Dispose(); _usageStats.Dispose(); _tray?.Dispose(); _showWait?.Unregister(null); _showSignal?.Dispose();
            if (!_polling) _hardware.Dispose(); Browser.Dispose();
            TaskbarService.ShowHidden(); // taskbars hidden on the panel come back when EmberDeck closes
            LauncherService.BeforeKeys = null; ActivityService.Front = null; _focus?.Dispose();
            // EmberDeck gives back the Windows taskbar setting whenever it ends (it applies it again at the next start),
            // as the signed-in user: an uninstaller elevated with another account could not do that for this profile.
            // Only what this copy changed (or nothing else runs): a test or developer copy never undoes the panel deck's.
            try { TaskbarService.RestoreOnExit(); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException) { Log.Error("taskbar", ex); }
        };
    }
    // Debug builds only: "--fps-service" measures through the EmberDeck system service even when EmberDeck itself may
    // record frames, so the service path can be tested on a PC whose account is in "Performance Log Users".
#if DEBUG
    private static bool FpsServiceOnly(string[] args) => args.Contains("--fps-service");
#else
    private static bool FpsServiceOnly(string[] args) => false;
#endif
    private async Task InitializeAsync()
    {
        // Fatal: without the embedded browser there is no interface. Everything after it is secondary and only logged,
        // so an optional part (Home Assistant, agents) can never show "could not start" while the deck runs.
        try { await SetUpWebViewAsync(); }
        catch (Exception ex)
        {
            Log.Error("startup", ex);
            var text = StartupProblem.Message(ex, out var offerDownload);
            var title = Loc.T("EmberDeck konnte nicht starten", "EmberDeck could not start");
            // Offer Microsoft's page when WebView2 is missing; in any case end instead of leaving an empty window.
            if (!offerDownload) MessageBox.Show(text, title, MessageBoxButton.OK, MessageBoxImage.Error);
            else if (MessageBox.Show(text, title, MessageBoxButton.YesNo, MessageBoxImage.Warning) == MessageBoxResult.Yes)
                try { Process.Start(new ProcessStartInfo(StartupProblem.WebView2Page) { UseShellExecute = true })?.Dispose(); }
                catch (System.ComponentModel.Win32Exception open) { Log.Error("startup-webview2-page", open); }
            Close(); Application.Current.Shutdown();
            return;
        }
        // A hidden start hides only now: the embedded browser learns it is hidden from that change (it was created in a
        // window outside every screen); hidden before, its page would think it is shown and keep its timers running.
        HideAfterHiddenStart();
        RestoreDisplay(); KeepPlaced(); _started = true; _timer.Start(); _placement.Start(); UpdateDeckVisibility();
        try { await PollAsync(); }
        catch (Exception ex) { Log.Error("startup-poll", ex); }
        StartRemote();
        ConnectAgentsAsync(true).Forget("agents-connect");
        await StartHomeAssistantAsync();
        // What Windows recorded about that end is read in the background; the hint follows (see NoticeUncleanExitAsync).
        if (App.LastRunUnclean) NoticeUncleanExitAsync().Forget("unclean-exit");
    }
    /// <summary>Connects Home Assistant from the saved configuration. A damaged file, a token that cannot be decrypted
    /// (another PC or account) or a missing token become the Home Assistant status and a log line, never a start error.</summary>
    private async Task StartHomeAssistantAsync()
    {
        var config = AtomicFile.TryReadJson(AppPaths.FilePath("home-assistant.json"), "ha-config");
        if (config == null)
        {
            if (File.Exists(AppPaths.FilePath("home-assistant.json.broken"))) _ha.Fail(HomeAssistantService.ConfigBroken);
            return;
        }
        try { await _ha.ConfigureAsync(config, null); }
        catch (Exception ex) when (ex is System.Security.Cryptography.CryptographicException or InvalidDataException or InvalidOperationException or FormatException or IOException or UnauthorizedAccessException)
        {
            Log.Error("ha-start", ex);
            _ha.Fail(ex is InvalidDataException ? ex.Message : HomeAssistantService.TokenInvalid);
        }
    }
}

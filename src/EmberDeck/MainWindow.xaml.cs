using System.Diagnostics;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using EmberDeck.Agents;
using EmberDeck.Services;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace EmberDeck;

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
    private readonly DiscordService _discord = new();
    private readonly NetworkService _network = new();
    private readonly WindowService _windows = new();
    private readonly UpdateService _updates = new();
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
    private TrayService? _tray;
    private readonly HomeAssistantService _ha;
    private readonly CodexAdapter _codex;
    private readonly ClaudeAdapter _claude;
    private readonly DispatcherTimer _timer = new() { Interval = HostSchedule.Visible };
    // Panel placement and the taskbar keep a 2-second check of their own, also while the update runs slower (hidden deck).
    private readonly DispatcherTimer _placement = new() { Interval = TimeSpan.FromSeconds(2) };
    private readonly string[] _args;
    private bool _polling, _closed;
    private bool _agentProbe;
    private DateTimeOffset _lastAgentProbe;
    private JsonNode _snapshot = new JsonObject();
    private JsonNode? _profile;
    public MainWindow(string[] args)
    {
        InitializeComponent(); _args = args; _fps = new FpsService(FpsServiceOnly(args)); _profile = _profiles.Read(); Loc.Apply(_profile); _hotkeys = new(() => new WindowInteropHelper(this).Handle);
        _ha = new(_notifications); _codex = new(_requests, _notifications); _claude = new(_requests, _notifications);
        _media = new(_covers); _music = new(_covers);
        _games.ArtAddress = _gameArt.Address;
        _sleep = new(_media, _audio);
        _sleep.Changed += () => Dispatcher.BeginInvoke(() => { if (_closed) return; Patch(new JsonObject { ["sleepTimer"] = JsonOptions.Node(_sleep.Snapshot()) }); });
        _sleep.Finished += paused => Dispatcher.BeginInvoke(() => _notifications.Add("sleep:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds(), "Medien", "Sleep-Timer abgelaufen",
            paused > 0 ? "Die Wiedergabe wurde pausiert." : "Es lief keine Wiedergabe, die pausiert werden konnte.", "normal"));
        _requests.Changed += () => Dispatcher.BeginInvoke(() => Emit("requests", _requests.Read()));
        _notifications.Changed += () => Dispatcher.BeginInvoke(() => Emit("notifications", _notifications.Read()));
        // Security & compatibility: a finished check goes out at once and updates the notices about blocked parts;
        // a start Windows refused (shortcut, update, library) is re-checked right away.
        _security.Checked += report => Dispatcher.BeginInvoke(() => { if (_closed) return; PublishSecurity(report); });
        AppControl.Recorded += () => _security.RunAsync().Forget("security-check");
        _media.Changed += () => Dispatcher.BeginInvoke(() => PushMediaAsync().Forget("media-push"));
        // Visualizer bands (~20/s) go straight to the dashboard as a small event, not into the snapshot.
        _spectrum.Bands += bands => Dispatcher.BeginInvoke(() => Emit("spectrum", bands));
        // Audio changes reported by Windows (volume keys, another default device, an app starting) go out at once; the
        // regular update then reads audio only every 30 s as a safety net (AudioService.Current).
        _audio.Changed += () => Dispatcher.BeginInvoke(() => { if (!_closed) PushAudio(); });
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
        // Agent status and answers reach the dashboard right away (at most about three updates per second) instead of
        // with the next 2-second poll.
        var agentPatch = new Coalescer(TimeSpan.FromMilliseconds(300), () => Dispatcher.BeginInvoke(() => { if (!_closed) Patch(new JsonObject { ["codex"] = _codex.Snapshot(), ["claude"] = _claude.Snapshot() }); }));
        _codex.Changed += agentPatch.Signal; _claude.Changed += agentPatch.Signal;
        // Each change counts a version, so the regular update rebuilds these parts only after a change (PollCarry).
        _codex.Changed += () => Interlocked.Increment(ref _agentVersion); _claude.Changed += () => Interlocked.Increment(ref _agentVersion);
        // Home Assistant bundles its control changes itself (HomeAssistantService.ControlsBatch, 250 ms): one patch per
        // bundle, with only the entities widgets show.
        _ha.ControlsChanged += () =>
        {
            Interlocked.Increment(ref _haVersion);
            Dispatcher.BeginInvoke(() => { if (!_closed) Patch(new JsonObject { ["haControls"] = _ha.ControlsSnapshot(_haInterest) }); });
        };
        _updates.Changed += () => Dispatcher.BeginInvoke(() => { if (!_closed) Patch(new JsonObject { ["update"] = _updates.Snapshot() }); });
        Loaded += async (_, _) => await InitializeAsync();
        ShowInTaskbar = TaskbarButton;
        _tray = new TrayService(() => ToggleWindow(), () => ShowDeck(true), () => Close());
        // Installers and Windows Update close apps through the Restart Manager (WM_QUERYENDSESSION /
        // WM_ENDSESSION with ENDSESSION_CLOSEAPP). WPF does not exit on that by itself.
        SourceInitialized += (_, _) =>
        {
            var handle = new WindowInteropHelper(this).Handle;
            HwndSource.FromHwnd(handle)?.AddHook(SessionHook);
            _cursorGuard.Dashboard = handle;
            // Taps on the full-screen panel do not take the focus from the program in front (see FocusGuard).
            _focus = new FocusGuard(handle); HwndSource.FromHwnd(handle)?.AddHook(_focus.Hook);
            LauncherService.BeforeKeys = () => _focus?.GiveBackForeground() == true;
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
            _closed = true; _timer.Stop(); _placement.Stop(); DisplayPower.Unregister(_displayPower); _spectrum.Dispose(); _audio.Dispose(); SystemEvents.DisplaySettingsChanged -= DisplayChanged; SystemEvents.PowerModeChanged -= PowerChanged;
            _sleep.Dispose(); _batteries.Dispose(); _feeds.Dispose(); _markets.Dispose(); _github.Dispose(); _steam.Dispose(); _spotify.Dispose();
            _oled.Dispose(); _discord.Restore(); _discordConnection.Dispose(); _cursorGuard.Dispose(); _fps.Dispose(); _hotkeys.Clear(); _codex.Dispose(); _claude.Dispose(); _ha.Dispose(); _games.Dispose(); _updates.Dispose(); _tray?.Dispose(); _showWait?.Unregister(null); _showSignal?.Dispose();
            if (!_polling) _hardware.Dispose(); Browser.Dispose();
            TaskbarService.ShowHidden(); // taskbars hidden on the panel come back when EmberDeck closes
            LauncherService.BeforeKeys = null; _focus?.Dispose();
            // EmberDeck gives back the Windows taskbar setting whenever it ends (it applies it again at the next start),
            // as the signed-in user: an uninstaller elevated with another account could not do that for this profile.
            try { TaskbarService.Restore(); }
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
        RestoreDisplay(); KeepPlaced(); _started = true; _timer.Start(); _placement.Start(); UpdateDeckVisibility();
        try { await PollAsync(); }
        catch (Exception ex) { Log.Error("startup-poll", ex); }
        ConnectAgentsAsync(true).Forget("agents-connect");
        await StartHomeAssistantAsync();
        if (App.LastRunUnclean)
            Try("unclean-exit", () => _notifications.Add("unclean-exit:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds(), "EmberDeck", "EmberDeck wurde nicht normal beendet",
                "Beim letzten Mal wurde EmberDeck unerwartet beendet (Absturz, Stromausfall oder hartes Beenden). Falls das öfter passiert: Einstellungen → Hilfe & Info → Diagnosebericht speichern und mit dem Fehlerbericht senden.", "normal"));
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
    /// <summary>The WebView part of the start (environment, safety rules, served folders, message handler, page). Also
    /// used after the browser process ended, for the new control; timers, agents and Home Assistant are not started again.</summary>
    private async Task SetUpWebViewAsync()
    {
#if DEBUG
        // UI tests (scripts/Test-UI.ps1) drive a Debug build over the DevTools protocol on 127.0.0.1. Release builds
        // ignore the switch: an open debugging port would let any local program control the interface.
        var debugArg = _args.FirstOrDefault(x => x.StartsWith("--inspect-ui=", StringComparison.Ordinal));
#else
        string? debugArg = null;
        // WEBVIEW2_* variables would override the options below (for example a DevTools port).
        foreach (var name in UiSecurity.ClearWebViewOverrides()) Log.Error("webview-environment", new InvalidOperationException("WebView2-Umgebungsvariable entfernt"), name);
#endif
        var options = new CoreWebView2EnvironmentOptions();
        if (debugArg != null && int.TryParse(debugArg.Split('=')[1], out var port) && port is >= 1024 and <= 65535) options.AdditionalBrowserArguments = "--remote-debugging-address=127.0.0.1 --remote-debugging-port=" + port;
        var environment = await CoreWebView2Environment.CreateAsync(null, AppPaths.FilePath("webview"), options);
        await Browser.EnsureCoreWebView2Async(environment);
        var core = Browser.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false; core.Settings.AreDevToolsEnabled = debugArg != null;
        core.Settings.IsStatusBarEnabled = false; core.Settings.IsZoomControlEnabled = false;
        core.SetVirtualHostNameToFolderMapping("emberdeck.local", Path.Combine(AppContext.BaseDirectory, "wwwroot"), CoreWebView2HostResourceAccessKind.DenyCors);
        core.NavigationStarting += (_, e) => { if (!UiSecurity.IsAllowedNavigation(e.Uri)) e.Cancel = true; };
        // Frames: only Wallpaper Engine web wallpapers (sandboxed iframe, Workshop or own projects), nothing from outside.
        core.FrameNavigationStarting += (_, e) => { if (!UiSecurity.IsAllowedFrame(e.Uri)) e.Cancel = true; };
        _backgrounds.Attach(core);
        _photos.Attach(core);
        _covers.Attach(core);
        _gameArt.Attach(core);
        _windows.Attach(core);
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.DownloadStarting += (_, e) => e.Cancel = true;
        core.WebMessageReceived += OnMessage;
        core.ProcessFailed += OnProcessFailed;
        core.NavigationCompleted += OnNavigationCompleted;
        ApplyUiScale();
        core.Navigate("https://emberdeck.local/index.html");
    }

    private bool _pageFailureShown;
    /// <summary>The interface page did not load (files missing or damaged): logged, and shown once with the way to
    /// repair it instead of an empty window. A navigation cancelled by a reload is not a failure.</summary>
    private void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        if (e.IsSuccess || e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
        Log.Error("navigation", new InvalidOperationException(), e.WebErrorStatus.ToString());
        if (_pageFailureShown || _closed) return;
        _pageFailureShown = true;
        MessageBox.Show(this, StartupProblem.PageFailed(e.WebErrorStatus.ToString()), "EmberDeck", MessageBoxButton.OK, MessageBoxImage.Error);
    }

    // ---------- WebView2 crashes: the deck runs unattended, so it heals itself (a few times) ----------
    private readonly RestartBudget _webViewRestarts = new(3, TimeSpan.FromMinutes(5));
    private bool _recovering, _restartNoticeShown;
    private void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        var kind = e.ProcessFailedKind;
        Log.Error("webview-failed", new InvalidOperationException(kind.ToString()), $"{kind} reason={e.Reason} exit={e.ExitCode}");
        // A crashed renderer or a hanging page: load the page again. The browser process ended: the control cannot be
        // used again and is replaced. Other processes (GPU, utilities, a wallpaper frame) recover on their own.
        if (kind is not (CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive or CoreWebView2ProcessFailedKind.BrowserProcessExited)) return;
        var browserGone = kind == CoreWebView2ProcessFailedKind.BrowserProcessExited;
        Dispatcher.BeginInvoke(async () => await RecoverWebViewAsync(browserGone));
    }
    private async Task RecoverWebViewAsync(bool browserGone)
    {
        if (_closed || _recovering) return;
        if (!_webViewRestarts.TryUse(DateTime.UtcNow))
        {
            // Crashing again and again (graphics driver, memory): stop trying and say so once; the tray icon stays.
            if (_restartNoticeShown) return;
            _restartNoticeShown = true;
            Log.Error("webview-gave-up", new InvalidOperationException("WebView2"), "3 restarts in 5 min");
            MessageBox.Show(this, Loc.T("Die Oberfläche von EmberDeck ist mehrmals kurz hintereinander abgestürzt (zum Beispiel nach einem Grafiktreiber-Fehler). EmberDeck versucht es vorerst nicht weiter. Bitte EmberDeck über das Symbol im Infobereich beenden und neu starten.",
                "EmberDeck's interface crashed several times in a row (for example after a graphics driver error). EmberDeck stops trying for now. Please quit EmberDeck from its notification area icon and start it again."), "EmberDeck");
            return;
        }
        _recovering = true;
        try
        {
            // The page asks for everything again ("init"); the next update then sends a full snapshot.
            _fullSent = false;
            if (!browserGone && Browser.CoreWebView2 != null) { Browser.CoreWebView2.Reload(); return; }
            var old = Browser;
            if (old.Parent is not System.Windows.Controls.Panel parent) return;
            parent.Children.Remove(old);
            try { old.Dispose(); } catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException or ObjectDisposedException) { Log.Error("webview-dispose", ex); }
            Browser = new Microsoft.Web.WebView2.Wpf.WebView2 { DefaultBackgroundColor = old.DefaultBackgroundColor };
            parent.Children.Add(Browser);
            await SetUpWebViewAsync();
        }
        catch (Exception ex) { Log.Error("webview-recover", ex); }
        finally { _recovering = false; }
    }
    private IntPtr SessionHook(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        const int QueryEndSession = 0x0011, EndSession = 0x0016, DpiChanged = 0x02E0, DisplayChange = 0x007E;
        // Windows signs out, restarts or an installer closes apps: the window is closed right after WM_ENDSESSION, with
        // no time to wait. The interface saves what it still holds back already now (see CloseFlush).
        if (message == QueryEndSession) { handled = true; Dispatcher.BeginInvoke(() => Emit("flush", null)); return new IntPtr(1); }
        // New scaling or resolution: check the full-screen bounds right away (after WPF has handled the message), not
        // only with the next update.
        if (message is DpiChanged or DisplayChange) Dispatcher.BeginInvoke(DispatcherPriority.Background, () => KeepOnPanel());
        if (message == DisplayPower.WmPowerBroadcast && DisplayPower.Read(wParam, lParam) is { } screensOn)
        {
            _displayOff = !screensOn;
            Dispatcher.BeginInvoke(UpdateDeckVisibility);
        }
        if (message == HotkeyService.WmHotkey && _hotkeys.Action(wParam) is { } action) { handled = true; Emit("hotkey", new { action }); return IntPtr.Zero; }
        if (message == EndSession && wParam != IntPtr.Zero)
        {
            handled = true;
            Dispatcher.BeginInvoke(() => { Close(); Application.Current.Shutdown(); });
        }
        return IntPtr.Zero;
    }
    /// <summary>Checks Codex and Claude. <paramref name="explicitCheck"/> (start, opening the KI-Center) searches the CLIs
    /// again and asks Claude's sign-in at once; a missing CLI is skipped quietly instead of logging an error every minute.</summary>
    private async Task ConnectAgentsAsync(bool explicitCheck = false)
    {
        if (_agentProbe || _closed) return; _agentProbe = true; _lastAgentProbe = DateTimeOffset.UtcNow;
        try
        {
            if (_codex.Installed(renew: explicitCheck)) try { await _codex.ProbeAsync(); } catch (Exception ex) { Log.Error("codex-connect", ex); }
            try { await _claude.RefreshAsync(force: explicitCheck); } catch (Exception ex) { Log.Error("claude-status", ex); }
        }
        finally { _agentProbe = false; }
    }
    private bool AgentsWanted() => _demand.Active("agents") || _codex.HasActiveWork() || _claude.HasActiveWork();
    private async Task PollAsync()
    {
        if (_polling || _closed) return; _polling = true;
        var pollStart = _generation;
        try
        {
            // Every slow part has a time limit: one that hangs keeps its last value instead of stopping the whole update
            // (until 0.23 a hanging part froze everything and "Windows-Daten sind veraltet" appeared).
            // Sensors follow every update only while something shows them, otherwise every 15 s for the warnings.
            var sensorsShown = _demand.Active("sensors");
            if (HostSchedule.SensorsDue(_sensorsTried, DateTimeOffset.UtcNow, sensorsShown))
            {
                _sensorsTried = DateTimeOffset.UtcNow;
                var read = await BoundedAsync("sensors", _sensorRead is { IsCompleted: false } ? _sensorRead : _sensorRead = Task.Run(_hardware.Read), _lastSensors);
                if (!ReferenceEquals(read, _lastSensors))
                {
                    _lastSensors = read; _sensorsAt = DateTimeOffset.UtcNow;
                    Try("sensor-warnings", () => _notifications.CheckSensors(read, _profile));
                }
            }
            var sensors = _lastSensors;
            // Each part on its own: one that throws keeps its field empty (and is logged) instead of ending this update.
            var state = new JsonObject { ["time"] = DateTimeOffset.UtcNow, ["sensors"] = JsonOptions.Node(sensors), ["sensorError"] = Stale("sensors") ? "Die Sensoren antworten nicht." : _hardware.Error, ["cpuTemperatureIssue"] = _hardware.CpuTemperatureIssue, ["hardwareNames"] = HardwareNames.Current is { } hardwareNames ? JsonOptions.Node(hardwareNames) : null, ["oledActive"] = _oled.Active, ["monitors"] = JsonOptions.Node(_lastMonitors), ["haStatus"] = _ha.Status };
            // Age of the sensor values (last successful reading) and whether shown values are older than 10 s.
            state["sensorsAt"] = _sensorsAt == default ? null : _sensorsAt.ToUnixTimeMilliseconds();
            state["sensorsStale"] = HostSchedule.SensorsStale(_sensorsAt, DateTimeOffset.UtcNow, sensorsShown);
            state["dashboardDeviceName"] = Try("screen", () => System.Windows.Forms.Screen.FromHandle(new WindowInteropHelper(this).Handle).DeviceName, null);
            state["haCheck"] = Try("ha-check", () => JsonOptions.Node(_ha.LastCheck), null);
            // Parts that report their changes are built again only after a change (or every 30 s); otherwise the part of
            // the last update is kept as it is (no copy, not serialised again to compare).
            var carried = new List<string>();
            void Part(string key, string area, long version, bool always, Func<JsonNode?> build)
            {
                if (!always && !_carry.Due(key, version, DateTimeOffset.UtcNow) && _snapshot is JsonObject previous && previous.ContainsKey(key)) { carried.Add(key); return; }
                try { state[key] = build(); _carry.Built(key, version, DateTimeOffset.UtcNow); }
                catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + area, ex); state[key] = null; }
            }
            // While Home Assistant is disconnected the switches empty themselves after 30 s: built every update then.
            Part("haControls", "ha-controls", Interlocked.Read(ref _haVersion), _ha.DisconnectedAt != null, () => _ha.ControlsSnapshot(_haInterest));
            Part("codex", "codex", Interlocked.Read(ref _agentVersion), false, () => _codex.Snapshot());
            Part("claude", "claude", Interlocked.Read(ref _agentVersion), false, () => _claude.Snapshot());
            state["update"] = Try("update", () => _updates.Snapshot(), null);
            // Core Audio off the UI thread (thread pool = MTA), with the same time limit and single run as the sensors.
            // Current() reads Windows again only after a reported change or every 30 s (safety net), else the cached state.
            var audio = await BoundedAsync("audio", _audioRead is { IsCompleted: false } ? _audioRead : _audioRead = Task.Run<JsonNode?>(() => _audio.Current()), null);
            if (audio != null) state["audio"] = audio;
            else if (_snapshot["audio"] is JsonNode lastAudio && !Stale("audio")) state["audio"] = lastAudio.DeepClone();
            else state["audioError"] = "Windows-Audio ist nicht verfügbar.";
            try { state["media"] = await _media.ReadAsync(); _mediaFailures = 0; }
            catch (Exception ex)
            {
                // A short hiccup keeps the last known track; only a lasting failure shows the error.
                if (++_mediaFailures < 3 && _snapshot["media"] is JsonNode known) state["media"] = known.DeepClone();
                else state["mediaError"] = ex is TimeoutException ? "Die Windows-Mediensteuerung antwortet gerade nicht." : "Windows-Mediensteuerung ist nicht verfügbar.";
                Log.Error("media", ex);
            }
            if (state["media"] is JsonNode playingNow) _music.Remember(playingNow); state["mediaLast"] = _music.Last;
            // Off the UI thread: frames may come from the EmberDeck service over a local pipe.
            var (running, fps) = await BoundedAsync("game", _gameRead is { IsCompleted: false } ? _gameRead
                : _gameRead = Task.Run<(RunningGame?, FrameReading?)>(() =>
                {
                    // Frames only while a game runs or a program covers its screen (GameService.Frames): no graphics
                    // events and no question to the system service otherwise.
                    var game = _games.Running(() => _fps.Presenting);
                    _fps.Want(_games.Frames);
                    return (game, game == null ? null : _fps.Measure(game.Pids));
                }), (null, null));
            if (running != null) state["game"] = JsonOptions.Node(running.Info);
            state["fps"] = JsonOptions.Node(new { value = fps?.Fps, low1 = fps?.Low1, low01 = fps?.Low01, frameTime = fps?.FrameTime, frames = fps?.Frames.Select(f => Math.Round(f, 1)), status = _fps.Status, needsPermission = _fps.NeedsPermission, source = _fps.Source });
            Part("discord", "discord", Interlocked.Read(ref _discordVersion), false, () => _discordConnection.Snapshot());
            state["discordSpeaking"] = Try("discord-speaking", () => _discordConnection.Speaking(), null);
            // Network only while something shows it (network widget, ping, built widget), off the UI thread.
            if (_demand.Active("network") || _network.Wanted(DateTimeOffset.UtcNow))
            {
                var network = await BoundedAsync("network", _networkRead is { IsCompleted: false } ? _networkRead : _networkRead = Task.Run<object?>(_network.Read), null);
                if (network != null) state["network"] = JsonOptions.Node(network);
                else if (_snapshot["network"] is JsonNode lastNetwork && !Stale("network")) state["network"] = lastNetwork.DeepClone();
            }
            // Discord's voice state comes by events; it is read again only while something needs it (every 30 s).
            if (!_discordProbe && HostSchedule.DiscordDue(_discordReadAt, DateTimeOffset.UtcNow, DiscordWanted())) ProbeDiscordAsync().Forget("discord-probe");
            var activity = await BoundedAsync("activity", _activityRead is { IsCompleted: false } ? _activityRead : _activityRead = Task.Run<object?>(ActivityService.Read), null);
            state["activity"] = activity == null ? _snapshot["activity"]?.DeepClone() : JsonOptions.Node(activity);
            if (Stale("activity")) state["activityStale"] = true;
            using var process = Process.GetCurrentProcess(); state["resources"] = JsonOptions.Node(new { workingSetMB = process.WorkingSet64 / 1048576d, cpuSeconds = process.TotalProcessorTime.TotalSeconds });
            if (_security.Last is { } security) state["security"] = JsonOptions.Node(security);
            if (_security.LastError is { } securityError) state["securityError"] = securityError;
            await CollectOnDemandAsync(state, sensors);
            // A push (media, audio, Discord, Home Assistant) that arrived while this update was reading is newer than
            // what the update read: keep it instead of sending the older value back.
            KeepNewerPatches(state, _snapshot, _patchedAt, pollStart);
            var unchanged = PollCarry.Carry(state, _snapshot, carried);
            _snapshot = state; EmitState(state, unchanged);
            if (_security.Due) _security.TickAsync().Forget("security-check");
            // Agents only while something shows them or an own task runs (no Codex/Claude process every minute otherwise).
            if (AgentSchedule.ProbeDue(DateTimeOffset.UtcNow, _lastAgentProbe, _demand.Active("agents"), _codex.HasActiveWork() || _claude.HasActiveWork())) ConnectAgentsAsync().Forget("agents-connect");
            if (_demand.Active("agents")) _claude.ProbeLimitsAsync().Forget("claude-limits");
            // Update check (setting "Automatisch nach Updates suchen", default on): shortly after start, then every 12 hours.
            if (_updates.Due && UpdateService.Enabled(_profile)) _updates.CheckAsync().Forget("update-check");
        }
        catch (Exception ex) { Log.Error("poll", ex); }
        finally { _polling = false; if (_closed) _hardware.Dispose(); }
    }
    private Task<SensorReading[]>? _sensorRead;
    private DateTimeOffset _sensorsTried, _sensorsAt;
    private Task<(RunningGame? Game, FrameReading? Fps)>? _gameRead;
    private Task<object?>? _activityRead, _networkRead, _storageRead;
    private Task<JsonNode?>? _audioRead;
    private MonitorInfo[] _lastMonitors = [];
    private int _mediaFailures;
    /// <summary>Waits at most 8 s for a slow part of the update. A part that takes longer keeps running in the background
    /// (the next update waits for that same run instead of starting a second one) and this update uses the fallback; a
    /// part that throws uses the fallback too. Both are logged at most every 10 minutes per part.</summary>
    private async Task<T> BoundedAsync<T>(string part, Task<T> task, T fallback)
    {
        try { var value = await task.WaitAsync(PartLimit); _fallbacks.Record(part, true); return value; }
        catch (TimeoutException ex) { Log.Warn("poll-slow-" + part, ex); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); }
        _fallbacks.Record(part, false);
        return fallback;
    }
    internal static readonly TimeSpan PartLimit = TimeSpan.FromSeconds(8);
    private readonly PollParts _fallbacks = new();
    /// <summary>True after three updates in a row that had to use the fallback for this part: its value is then marked
    /// as old instead of passing for current.</summary>
    private bool Stale(string part) => _fallbacks.Stale(part);
    /// <summary>A quick part of the update that may throw: logged (at most every 10 minutes), the update goes on.</summary>
    private static T? Try<T>(string part, Func<T> read, T? fallback)
    {
        try { return read(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); return fallback; }
    }
    private static void Try(string part, Action action)
    {
        try { action(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); }
    }
    /// <summary>Sleep timer, and the data only collected while something shows it (demand.set): drives every 3 s, power
    /// plans every 10 s, wireless batteries every 60 s (in the background, devices answer slowly). Warnings for full
    /// drives and low batteries run on their own slow schedule.</summary>
    private object? _storageLast, _powerLast;
    private async Task CollectOnDemandAsync(JsonObject state, SensorReading[] sensors)
    {
        var now = DateTimeOffset.UtcNow;
        if (_sleep.Current.Active) state["sleepTimer"] = JsonOptions.Node(_sleep.Snapshot());
        if (_demand.Active("storage"))
        {
            // WMI queries (storage management every 5 minutes, disk counters every 3 s) stay off the UI thread.
            // Same time limit and single run as the sensors: a hanging WMI provider keeps the last drives, marked.
            if (_storageLast == null || now - _storageAt > TimeSpan.FromSeconds(3))
            {
                var storage = await BoundedAsync("storage", _storageRead is { IsCompleted: false } ? _storageRead : _storageRead = Task.Run<object?>(() => _storage.Read(sensors)), null);
                if (storage != null) _storageLast = storage;
                _storageAt = now;
            }
            if (_storageLast != null)
            {
                var node = JsonOptions.Node(_storageLast);
                if (Stale("storage")) node["error"] = "Die Laufwerksdaten antworten gerade nicht.";
                state["storage"] = node;
            }
            else if (Stale("storage")) state["storage"] = JsonOptions.Node(new { drives = Array.Empty<object>(), at = now.ToUnixTimeMilliseconds(), error = "Die Laufwerksdaten antworten gerade nicht." });
        }
        else _storageLast = null;
        if (_demand.Active("power"))
        {
            if (_powerLast == null || now - _powerAt > TimeSpan.FromSeconds(10)) { _powerLast = PowerPlanService.Read(); _powerAt = now; }
            state["powerPlan"] = JsonOptions.Node(_powerLast);
        }
        else _powerLast = null;
        var batteriesShown = _demand.Active("batteries");
        if ((batteriesShown && _batteries.Due(TimeSpan.FromSeconds(60))) || (_batteries.NotifyWanted(_profile) && _batteries.Due(TimeSpan.FromMinutes(5))))
            _ = Task.Run(async () =>
            {
                try { await _batteries.RefreshAsync(); }
                catch (Exception ex) { Log.Error("batteries", ex); }
                _ = Dispatcher.BeginInvoke(() =>
                {
                    if (_closed) return;
                    _batteries.CheckWarnings(_profile, _notifications);
                    if (!_demand.Active("batteries")) return;
                    Patch(new JsonObject { ["batteries"] = JsonOptions.Node(_batteries.Last) });
                });
            });
        if (batteriesShown && _snapshot["batteries"] is JsonNode known) state["batteries"] = known.DeepClone();
        if (now - _warningsAt > TimeSpan.FromMinutes(10)) { _warningsAt = now; try { _storage.CheckWarnings(_profile, _notifications); } catch (Exception ex) { Log.Error("storage-warn", ex); } }
    }
    private object SetDemand(JsonNode args)
    {
        var topic = args["topic"]?.GetValue<string>() ?? "";
        var enabled = args["enabled"]?.GetValue<bool>() == true;
        var first = enabled && !_demand.Active(topic);
        _demand.Set(topic, enabled);
        // Drive sensors follow the 2-second update only while drive values are shown (the lease ends by itself).
        if (topic == "storage") _hardware.StorageShown = () => _demand.Active("storage");
        // The first request does not wait for the next 2-second poll. Opening the KI-Center or showing an agent widget
        // checks the agents at once (unless that just happened, e.g. on start).
        if (first) _ = Dispatcher.BeginInvoke(() => PollAsync().Forget("poll"));
        if (first && topic == "agents" && DateTimeOffset.UtcNow - _lastAgentProbe > TimeSpan.FromSeconds(10)) _ = Dispatcher.BeginInvoke(() => ConnectAgentsAsync(true).Forget("agents-connect"));
        // Showing Discord reads its state at once (it may have started meanwhile) and pushes it.
        if (first && topic == "discord") _ = Dispatcher.BeginInvoke(() => PushDiscordAsync().Forget("discord-push"));
        return true;
    }
    /// <summary>Opens a text channel in the Discord app itself (answering happens there).</summary>
    private static object OpenDiscordChannel(JsonNode args)
    {
        var guild = DiscordConnection.Snowflake(args["guildId"]); var channel = DiscordConnection.Snowflake(args["channelId"]);
        Process.Start(new ProcessStartInfo($"discord://-/channels/{guild}/{channel}") { UseShellExecute = true });
        return true;
    }
    private static string[]? Labels(JsonNode args) => args["labels"]?.AsArray().Select(l => l?.GetValue<string>()).OfType<string>().Take(5).ToArray();
    /// <summary>State of the optional internet integrations for "Einstellungen → Integrationen" (never the keys themselves).</summary>
    /// <param name="check">The result of a key check just made (market keys: checked, today's usage), else null.</param>
    private object IntegrationStatus(object? check = null) => new
    {
        github = _github.RateStatus(), markets = MarketService.Status(), steam = _steam.Status(), spotify = _spotify.Status(),
        discordText = new { enabled = _discordConnection.TextEnabled }, check,
    };
    /// <summary>Stores or removes the key of one integration; keys go only into the Windows credential store.</summary>
    private async Task<object> SetIntegrationAsync(JsonNode args)
    {
        var remove = args["remove"]?.GetValue<bool>() == true;
        object? check = null;
        switch (args["service"]?.GetValue<string>())
        {
            case "github": await _github.SetTokenAsync(remove ? null : args["key"]?.GetValue<string>()); break;
            case "coingecko":
            case "twelvedata":
                {
                    // Format, test request with this key and storing happen in the service ("Speichern und prüfen").
                    var service = args["service"]!.GetValue<string>();
                    var key = args["key"]?.GetValue<string>()?.Trim() ?? "";
                    if (remove || key.Length == 0) CredentialStore.Delete(service + "-key");
                    else check = await _markets.SaveKeyAsync(service, key);
                    break;
                }
            case "steam": await _steam.ConfigureAsync(args); break;
            case "spotify": _spotify.Configure(args); break;
            default: throw new InvalidDataException("Unbekannte Integration.");
        }
        return IntegrationStatus(check);
    }
    private object SetPowerPlan(JsonNode args)
    {
        var state = PowerPlanService.Set(args["id"]!.GetValue<string>());
        _powerLast = state; _powerAt = DateTimeOffset.UtcNow;
        var node = JsonOptions.Node(state);
        Patch(new JsonObject { ["powerPlan"] = node.DeepClone() });
        return node;
    }
    // The full state is ~200 KB and mostly unchanged (Discord avatars, Home Assistant entities, agent sessions).
    // After the first full "snapshot" only changed top-level keys go out as "delta"; removed keys as null.
    private readonly Dictionary<string, string> _sent = [];
    private bool _fullSent;
    /// <summary>The command name for the log: only names shaped like EmberDeck's own commands ("games.cover"), never
    /// arbitrary text; an unknown command is logged as "unbekannt".</summary>
    internal static string CommandName(string? method, Exception error) =>
        error is InvalidOperationException { Message: "Unbekannte EmberDeck-Aktion." } || method is null || method.Length > 40 || !CommandShape().IsMatch(method) ? "unbekannt" : method;
    [System.Text.RegularExpressions.GeneratedRegex("^[a-z]+(\\.[A-Za-z]+){1,2}$")] private static partial System.Text.RegularExpressions.Regex CommandShape();
    /// <summary>Counts pushes; per key the push that last changed it. An update only keeps keys pushed before it began.</summary>
    private long _generation;
    private readonly Dictionary<string, long> _patchedAt = [];
    internal static void KeepNewerPatches(JsonObject state, JsonNode snapshot, IReadOnlyDictionary<string, long> patchedAt, long since)
    {
        if (snapshot is not JsonObject known) return;
        foreach (var (key, at) in patchedAt)
            if (at > since && known.ContainsKey(key)) state[key] = known[key]?.DeepClone();
    }
    /// <param name="unchanged">Parts kept from the last update unchanged (PollCarry): not serialised again to compare.</param>
    private void EmitState(JsonObject state, IReadOnlySet<string> unchanged)
    {
        if (!_fullSent)
        {
            foreach (var (key, value) in state) _sent[key] = value?.ToJsonString() ?? "null";
            _fullSent = true; Emit("snapshot", state); return;
        }
        Emit("delta", PollCarry.Delta(state, _sent, unchanged));
    }
    private readonly PollCarry _carry = new();
    private long _haVersion, _agentVersion, _discordVersion;
    /// <summary>The Home Assistant entities widgets show ("ha.watch"); null until the interface said so (then all go out).</summary>
    private HashSet<string>? _haInterest;
    /// <summary>The entities widgets show (home switches, built widgets with a Home Assistant value): only they and the
    /// calendars go out with every change instead of every controllable entity of the installation. The pickers ask for
    /// the full list with "ha.controls".</summary>
    private object WatchEntities(JsonNode args)
    {
        _haInterest = HomeAssistantService.Interest(args["entities"]);
        Interlocked.Increment(ref _haVersion);
        Patch(new JsonObject { ["haControls"] = _ha.ControlsSnapshot(_haInterest) });
        return true;
    }
    /// <summary>Pushes changed top-level keys right away ("patch") and records them as sent, so the next 2-second update
    /// does not send the same values a second time (until 0.23 every media push was repeated by the next poll). Keys
    /// whose value did not change are left out; when nothing changed, nothing is sent.</summary>
    private void Patch(JsonObject patch)
    {
        if (_closed) return;
        var changed = new JsonObject();
        _generation++;
        foreach (var key in patch.Select(p => p.Key).ToList())
        {
            var value = patch[key];
            patch.Remove(key);
            _patchedAt[key] = _generation;
            _snapshot[key] = value?.DeepClone();
            if (_fullSent)
            {
                var json = value?.ToJsonString() ?? "null";
                if (_sent.TryGetValue(key, out var old) && old == json) continue;
                _sent[key] = json;
            }
            changed[key] = value;
        }
        if (changed.Count > 0) Emit("patch", changed);
    }
    // Fast paths: media and Discord changes are pushed as a partial snapshot ("patch") right away
    // instead of waiting for the next 2-second poll.
    private bool _mediaPushing, _mediaPushAgain;
    private DateTimeOffset _mediaPushedAt;
    private int _coverRetries;
    private string? _coverTrack;
    private async Task PushMediaAsync()
    {
        if (_closed) return;
        if (_mediaPushing) { _mediaPushAgain = true; return; }
        _mediaPushing = true;
        try
        {
            do
            {
                // Players report timeline changes in bursts; at most about three reads per second reach the dashboard.
                var wait = _mediaPushedAt + TimeSpan.FromMilliseconds(300) - DateTimeOffset.UtcNow;
                if (wait > TimeSpan.Zero) await Task.Delay(wait);
                if (_closed) return;
                _mediaPushAgain = false; _mediaPushedAt = DateTimeOffset.UtcNow;
                JsonNode media;
                try { media = await _media.ReadAsync(); } catch (Exception ex) { Log.Error("media-push", ex); return; } _music.Remember(media);
                Patch(new JsonObject { ["media"] = media.DeepClone(), ["mediaLast"] = _music.Last });
                // A new track without its cover yet: look again shortly (up to five times) instead of waiting for the poll.
                var track = media["title"]?.ToString() + "|" + media["artist"]?.ToString();
                if (track != _coverTrack) { _coverTrack = track; _coverRetries = 0; }
                if (media["available"]?.GetValue<bool>() == true && media["cover"] == null && _coverRetries++ < 5)
                    Task.Delay(800).ContinueWith(_ => Dispatcher.BeginInvoke(() => PushMediaAsync().Forget("media-push"))).Forget("media-push");
                else if (media["cover"] != null) _coverRetries = 0;
            } while (_mediaPushAgain);
        }
        finally { _mediaPushing = false; }
    }
    private async Task<object> ControlMediaAsync(JsonNode args)
    {
        var result = await _media.ControlAsync(args);
        // Players apply the command asynchronously; read back shortly after, then once more.
        Task.Delay(150).ContinueWith(_ => Dispatcher.BeginInvoke(() => PushMediaAsync().Forget("media-push"))).Forget("media-push");
        Task.Delay(700).ContinueWith(_ => Dispatcher.BeginInvoke(() => PushMediaAsync().Forget("media-push"))).Forget("media-push");
        return result;
    }
    private async Task<object?> DiscordActionAsync(JsonNode args)
    {
        var result = await _discordConnection.ActionAsync(args);
        if (args["action"]?.GetValue<string>() is "mute" or "deafen" or "join" or "leave") await PushDiscordAsync();
        return result;
    }
    private async Task<object> ResumeMusicAsync() { var result = await _music.ResumeAsync(_media); PushMediaAsync().Forget("media-push"); return result; }
    private bool _discordPushing, _discordPushAgain;
    private DateTimeOffset _discordReadAt;
    /// <summary>Something shows Discord (demand "discord": widget, view, built widget, settings and status pages, the
    /// automatic Discord view) or its text channels are on (mentions become notices).</summary>
    private bool DiscordWanted() => _demand.Active("discord") || _discordConnection.TextEnabled;
    private async Task PushDiscordAsync()
    {
        if (_closed) return;
        if (_discordPushing) { _discordPushAgain = true; return; }
        _discordPushing = true;
        try
        {
            do
            {
                _discordPushAgain = false;
                _discordReadAt = DateTimeOffset.UtcNow;
                var state = await _discordConnection.ReadAsync();
                Interlocked.Increment(ref _discordVersion);
                Patch(new JsonObject { ["discord"] = state, ["discordSpeaking"] = _discordConnection.Speaking() });
            } while (_discordPushAgain && !_closed);
        }
        catch (Exception ex) { Log.Error("discord-push", ex); }
        finally { _discordPushing = false; }
    }
    /// <summary>New or removed Discord application: connect (or show the new status) at once instead of with the next check.</summary>
    private async Task<object> ConfigureDiscordAsync(JsonNode args)
    {
        var result = await _discordConnection.ConfigureAsync(args);
        Interlocked.Increment(ref _discordVersion);
        PushDiscordAsync().Forget("discord-push");
        return result;
    }
    private async Task ProbeDiscordAsync()
    {
        _discordProbe = true; _discordReadAt = DateTimeOffset.UtcNow;
        try { await _discordConnection.ReadAsync(); }
        catch (Exception ex) { Log.Error("discord", ex); }
        finally { _discordProbe = false; Interlocked.Increment(ref _discordVersion); }
    }
    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string? id = null, method = null;
        try
        {
            if (!UiSecurity.IsTrustedSource(e.Source)) return;
            var raw = e.WebMessageAsJson;
            if (raw.Length > WebMessageLimit.MaxLength)
            {
                // Not parsed (protection against huge messages), but answered when the id is at the start, so the
                // interface reports it at once instead of after its 90-second timeout.
                if (WebMessageLimit.IdOf(raw) is { } tooLarge) Respond(tooLarge, null, WebMessageLimit.TooLarge);
                return;
            }
            var message = JsonNode.Parse(raw)!; id = message["id"]?.GetValue<string>();
            var args = message["args"] ?? new JsonObject();
            method = message["method"]?.GetValue<string>();
            object? result = method switch
            {
                "init" => new { profile = _profile, snapshot = _snapshot, requests = _requests.Read(), notifications = _notifications.Read(), version = AppInfo.Version, app = AppInfo.Describe(_args.Contains("--first-run"), language: Loc.Initial(_args), updates: AppInfo.TakeInstallerUpdateMode()), profileError = _profile == null ? _profiles.Unreadable : null, profileRecovered = _profiles.RecoveredFrom },
                "profile.preserve" => new { file = _profiles.Preserve() },
                "profile.backup.read" => _profiles.ReadBackup(),
                "ui.error" => _uiErrors.Record(args),
                "diagnostics.export" => ExportDiagnostics(),
            "diagnostics.copy" => CopyDiagnostics(),
                "settings.read" => ReadSettings(),
                "project.pick" => PickProject(),
                "icon.pick" => PickIcon(args),
                "file.pick" => PickFile(args),
                "icon.fromFile" => IconFromFile(args),
                "notification.sound" => PlaySound(),
                "profile.save" => SaveProfile(args),
                "profile.flushed" => Flushed(),
                "profile.export" => ExportProfile(args),
                "profile.import" => ImportProfile(),
                "background.pick" => await _backgrounds.PickAsync(this, args["kind"]?.GetValue<string>() ?? "image"),
                "background.pickFolder" => _backgrounds.PickFolder(this),
                "background.folder" => _backgrounds.Slides(),
                "wallpaper.list" => await _backgrounds.WallpapersAsync(),
                "wallpaper.online" => _backgrounds.SetOnline(args),
                "fonts.list" => Fonts(),
                "theme.export" => ExportTheme(args),
                "json.export" => ExportJson(args),
                "json.import" => ImportJson(args),
                "theme.import" => ImportTheme(),
                "hotkeys.set" => _hotkeys.Set(args["bindings"]),
                "power.action" => PowerService.Run(args["action"]!.GetValue<string>(), new WindowInteropHelper(this).Handle),
                "profiles.list" => _slots.List(),
                "profiles.create" => _slots.Create(args["name"]?.GetValue<string>() ?? "", args["profile"]!.ToJsonString(), args["auto"] is JsonValue auto && auto.TryGetValue<bool>(out var automatic) && automatic),
                "profiles.switch" => _slots.Switch(args["id"]!.GetValue<string>(), args["profile"]!.ToJsonString()),
                // The UI took the target over: save it as profile.json first, then make it the active slot.
                "profiles.confirm" => SaveProfile(args["profile"]!) is not null ? _slots.Confirm(args["id"]!.GetValue<string>()) : null,
                "profiles.rename" => _slots.Rename(args["id"]!.GetValue<string>(), args["name"]?.GetValue<string>() ?? ""),
                "profiles.delete" => _slots.Delete(args["id"]!.GetValue<string>()),
                "profiles.unusedIds" => ProfileSlots.Unused(args["ids"], new ProfileReferences().Collect(_profile?.ToJsonString() ?? "")),
                "backups.list" => _slots.Backups(),
                "backups.read" => _slots.Backup(args["day"]!.GetValue<string>()),
                "profiles.read" => _slots.Read(args["id"]!.GetValue<string>()),
                "audio.set" => SetAudio(args),
                "cursor.touch" => TouchEnded(),
                "audio.default" => SetDefaultAudio(args),
                "audio.profile" => await ApplyAudioProfileAsync(args),
                "media.control" => await ControlMediaAsync(args),
                "audio.spectrum" => SetSpectrum(args),
                "media.source" => await _media.PreferAsync(args["source"]?.GetValue<string>()),
                "network.ping" => SetPing(args),
                "weather.search" => await _weather.SearchAsync(args["name"]?.GetValue<string>() ?? "", Loc.English ? "en" : "de"),
                "weather.read" => await _weather.ReadAsync(args),
                "shortcut.run" => await RunShortcutAsync(args),
                "codex.connect" => await ConnectCodexAsync(),
                "codex.start" => await _codex.StartAsync(args),
                "codex.interrupt" => await InterruptAsync(args),
                "codex.archive" => await ArchiveCodexAsync(args), // no button: the host end-to-end tests clean up their test sessions with it
                "claude.launch" => _claude.Launch(args),
                "claude.interrupt" => _claude.Interrupt(args["sessionId"]!.GetValue<string>()),
                "claude.observe" => await _claude.ConfigureObservationAsync(args["enabled"]!.GetValue<bool>()),
                "claude.approvals" => await _claude.ConfigureApprovalsAsync(args["enabled"]!.GetValue<bool>()),
                "agents.refresh" => await RefreshAgentsAsync(),
                "request.answer" => await AnswerAsync(args),
                "requests.dismissStale" => DismissStale(),
                "notifications.delete" => DeleteNotification(args),
                "notifications.read" => MarkNotifications(),
                "notification.add" => AddNotification(args),
                "ha.configure" => await ConfigureHaAsync(args),
                "ha.test" => await _ha.TestAsync(),
                "ha.forget" => await ForgetHaAsync(),
                "ha.certificate" => await HomeAssistantService.CertificateAsync(args["url"]?.GetValue<string>() ?? ""),
                "ha.trust" => await TrustHaCertificateAsync(args),
                "ha.toggle" => await _ha.ToggleAsync(args["entity"]!.GetValue<string>()),
                "ha.call" => await _ha.CallAsync(args),
                "ha.events" => await _ha.EventsAsync(args["days"]?.GetValue<int>() ?? 7),
                "ha.watch" => WatchEntities(args),
                "ha.controls" => _ha.ControlsSnapshot(),
                "display.apply" => ApplyDisplay(args),
                "display.brightness" => await (args["value"] is JsonValue brightness
                    ? MonitorService.BrightnessChanges.SetAsync(args["id"]!.GetValue<string>(), brightness.GetValue<uint>())
                    : Task.Run(() => MonitorService.Brightness(args["id"]!.GetValue<string>()))).WaitAsync(TimeSpan.FromSeconds(5)),
                "oled.toggle" => await ToggleOledAsync(args),
                "autostart.set" => SetAutostart(args),
                "system.open" => OpenSystem(args),
                "system.keyboard" => OpenKeyboard(),
                "discord.action" => await DiscordActionAsync(args),
                "discord.configure" => await ConfigureDiscordAsync(args),
                "games.configure" => await _games.ConfigureAsync(args),
                "games.library" => await Task.Run(_games.Library),
                "games.cover" => await Task.Run(() => _games.CoverAsync(args["id"]!.GetValue<string>())),
                "games.hero" => await Task.Run(() => _games.HeroAsync(args["id"]!.GetValue<string>())),
                "media.apps" => _music.Apps(),
                "media.launch" => _music.Launch(args["id"]!.GetValue<string>()),
                "media.resume" => await ResumeMusicAsync(),
                "fps.permit" => await FpsPermission.RequestAsync(),
                "games.launch" => await LaunchGameAsync(args),
                "discord.windows" => _discord.Windows(),
                "windows.list" => _windows.List(),
                "windows.focus" => FocusWindow(args),
                "windows.move" => MoveWindowTo(args),
                "discord.move" => MoveDiscord(args),
                "discord.restore" => RestoreDiscord(),
                "window.minimize" => Minimize(),
                "window.toggle" => ToggleWindow(),
                "window.drag" => DragWindow(),
                "window.keyboard" => new { protectedFocus = _focus?.SetKeyboard(args["needed"]?.GetValue<bool>() == true) ?? false },
                "window.close" => CloseWindow(),
                "update.check" => await _updates.CheckAsync(),
                // "automatic": started by the countdown of mode "auto"; the host checks for a running game again right
                // before the installer would start (a game may have started during the download).
                "update.install" => await _updates.InstallAsync(args["automatic"]?.GetValue<bool>() == true, () => _snapshot["game"] != null),
                "update.page" => _updates.OpenPage(),
                "app.uninstall" => await UninstallAsync(args["deleteData"]?.GetValue<bool>() == true),
                "security.check" => JsonOptions.Node(await _security.RunAsync()),
                "security.open" => new { opened = WindowsProtection.OpenSmartAppControlSettings() != null },
                "demand.set" => SetDemand(args),
                "power.plans" => PowerPlanService.Read(),
                "power.setPlan" => SetPowerPlan(args),
                "photos.pickFolder" => _photos.PickFolder(this),
                "photos.pickFiles" => _photos.PickFiles(this),
                "photos.list" => await Task.Run(() => _photos.List(args["id"]!.GetValue<string>())),
                "photos.info" => await Task.Run(() => _photos.Info(args["url"]!.GetValue<string>())),
                "sleep.start" => await _sleep.StartAsync(args["mode"]?.GetValue<string>() ?? "time", args["minutes"]?.GetValue<double>() ?? 0, args["fade"]?.GetValue<int>() ?? 0),
                "sleep.pause" => _sleep.Pause(),
                "sleep.resume" => _sleep.Resume(),
                "sleep.extend" => _sleep.Extend(args["minutes"]?.GetValue<double>() ?? 0),
                "sleep.cancel" => _sleep.Cancel(),
                "feeds.test" => await _feeds.TestAsync(args["url"]?.GetValue<string>() ?? ""),
                "feeds.read" => await _feeds.ReadAsync(args),
                "feeds.images" => await _feeds.ImagesAsync(args),
                "markets.search" => await _markets.SearchAsync(args["kind"]?.GetValue<string>() ?? "crypto", args["query"]?.GetValue<string>() ?? ""),
                "markets.quotes" => await _markets.QuotesAsync(args),
                "github.check" => await _github.CheckAsync(args["repo"]?.GetValue<string>() ?? ""),
                "github.repos" => await _github.ReposAsync(args),
                "github.details" => await _github.DetailsAsync(args["repo"]?.GetValue<string>() ?? "", args["part"]?.GetValue<string>() ?? ""),
                "github.stars" => await _github.StarHistoryAsync(args["repo"]?.GetValue<string>() ?? ""),
                "github.issueUrl" => new { url = GitHubService.IssueUrl(args["repo"]?.GetValue<string>() ?? "", args["title"]?.GetValue<string>() ?? "", args["body"]?.GetValue<string>() ?? "", args["template"]?.GetValue<string>(), Labels(args), (args["fields"] as JsonObject)?.Take(12).Where(kv => kv.Value is JsonValue).ToDictionary(kv => kv.Key, kv => kv.Value!.ToString())) },
                "github.createIssue" => await _github.CreateIssueAsync(args["repo"]?.GetValue<string>() ?? "", args["title"]?.GetValue<string>() ?? "", args["body"]?.GetValue<string>() ?? "", Labels(args)),
                "games.refresh" => await Task.Run(_games.Refresh),
                "games.scanFolder" => await GameService.ScanFolderAsync(this),
                "games.pick" => GameService.PickGame(this),
                "games.owned" => await _steam.OwnedAsync(),
                "games.install" => SteamService.Install(args["appId"]?.GetValue<string>() ?? ""),
                "discord.openChannel" => OpenDiscordChannel(args),
                "steam.friends" => await _steam.FriendsAsync(),
                "steam.open" => SteamService.Open(args["action"]?.GetValue<string>() ?? "", args["id"]?.GetValue<string>()),
                "spotify.signIn" => await _spotify.SignInAsync(),
                "spotify.read" => await _spotify.ReadAsync(args["part"]?.GetValue<string>() ?? "", args["query"]?.GetValue<string>()),
                "spotify.act" => await _spotify.ActAsync(args),
                "integrations.status" => IntegrationStatus(),
                "integrations.set" => await SetIntegrationAsync(args),
                _ => throw new InvalidOperationException("Unbekannte EmberDeck-Aktion.")
            };
            Respond(id, result, null);
        }
        catch (Exception ex)
        {
            Log.Error("command", ex, CommandName(method, ex));
            // A start Windows refused is remembered for "Sicherheit & Kompatibilität": programs from shortcut, game and
            // music tiles; anything else that fails this way is a library EmberDeck itself loads.
            AppControl.Record(method is "shortcut.run" or "games.launch" or "media.launch" or "media.resume" ? "programs" : "modules", ex);
            Respond(id, null, CommandErrors.Describe(ex, CommandName(method, ex)));
        }
    }

    /// <summary>A finished security check: straight to the interface, and one notice per part Windows actually blocks
    /// (in the notification centre, source "Windows"; no pop-up unless that source is switched on). A part that works
    /// again loses its notice; a notice the person deleted stays deleted for this version.</summary>
    private void PublishSecurity(SecurityCheck.Report report)
    {
        Patch(new JsonObject { ["security"] = JsonOptions.Node(report) });
        foreach (var component in report.Components)
        {
            var prefix = $"security:{component.Id}:";
            (string Title, string Message)? text = component.State != "blocked" ? null : component.Id switch
            {
                "restart" => ("Windows würde EmberDeck nicht erneut starten", "Windows blockiert EmberDeck (Intelligente App-Steuerung oder eine andere Windows-Richtlinie). Das laufende Dashboard arbeitet weiter; nach dem Schließen startet es eventuell nicht wieder. Mehr unter Einstellungen → Sicherheit & Kompatibilität."),
                "cpuSensor" => ("Windows blockiert den CPU-Sensordienst", "CPU-Temperatur und FPS fehlen, weil Windows den EmberDeck-Dienst nicht startet. Alles andere funktioniert. Mehr unter Einstellungen → Sicherheit & Kompatibilität."),
                "modules" => ("Windows blockiert einen EmberDeck-Baustein", "Einzelne Funktionen können fehlen, der Rest funktioniert. Mehr unter Einstellungen → Sicherheit & Kompatibilität."),
                _ => null,
            };
            if (text is { } t) { if (!_notifications.HasPrefix(prefix)) _notifications.Add(prefix + AppInfo.Version, "Windows", t.Title, t.Message, "normal"); }
            else if (_notifications.HasPrefix(prefix)) _notifications.DeletePrefix(prefix);
        }
    }
    private object? SaveProfile(JsonNode node) { var json = node.ToJsonString(); _slots.DailyBackup(); _profiles.Save(json); _profile = node.DeepClone(); Loc.Apply(_profile); _tray?.UpdateTexts(); ShowInTaskbar = TaskbarButton; ApplyUiScale(); ApplyTaskbar(); PruneUnused(json); _discordConnection.TextEnabled = _profile?["settings"]?["discordText"]?.GetValue<bool>() == true; _games.SetManual(_profile); ActivityService.Watch(_profile); ApplyAgentSettings(); return true; }
    /// <summary>"Claude-Limits automatisch aktualisieren" and "Jede Antwort beobachteter Claude-Sitzungen melden" (both off by default).</summary>
    private void ApplyAgentSettings()
    {
        _claude.AutoLimits = _profile?["settings"]?["claudeLimitsAuto"]?.GetValue<bool>() == true;
        _claude.NotifyEveryTurn = _profile?["settings"]?["claudeTurnNotices"]?.GetValue<bool>() == true;
    }
    /// <summary>At most once an hour: forgets own backgrounds and picture frame folders that no saved profile state
    /// (other profiles, backups, kept unreadable profiles) uses any more. Nothing is removed when one is unreadable.</summary>
    private void PruneUnused(string json)
    {
        if (!_references.Due(DateTime.UtcNow) || _references.Collect(json) is not { } saved) return;
        _backgrounds.Prune(saved);
        _photos.Prune(saved);
    }
    /// <summary>Installed font families (names only), for the interface and clock font choice.</summary>
    private static string[] Fonts() => System.Windows.Media.Fonts.SystemFontFamilies.Select(f => f.Source).Where(n => n.Length is > 0 and <= 100 && n.IndexOfAny(['"', '\'', ';', '{', '}', '<', '>', '(', ')', '\\']) < 0).Distinct().Order(StringComparer.CurrentCultureIgnoreCase).ToArray();
    private object ExportTheme(JsonNode node)
    {
        var json = node.ToJsonString(JsonOptions.Pretty); if (json.Length > 200_000) throw new InvalidDataException("Theme ist zu groß.");
        var name = string.Concat((node["name"]?.GetValue<string>() ?? "Theme").Where(c => !Path.GetInvalidFileNameChars().Contains(c)));
        var dialog = new Microsoft.Win32.SaveFileDialog { Filter = "EmberDeck-Theme|*.emberdeck-theme.json", FileName = (name.Length > 0 ? name : "Theme") + ".emberdeck-theme.json" };
        if (dialog.ShowDialog(this) != true) return false;
        File.WriteAllText(dialog.FileName, json); return true;
    }
    // Widget builder templates as files (*.emberdeck-widget.json).
    private object ExportJson(JsonNode args)
    {
        if (args["kind"]?.GetValue<string>() != "widget") throw new InvalidDataException("Unbekannter Dateityp.");
        var json = args["data"]?.ToJsonString(JsonOptions.Pretty) ?? throw new InvalidDataException("Keine Daten.");
        if (json.Length > 600_000) throw new InvalidDataException("Vorlage ist zu groß.");
        var name = string.Concat((args["name"]?.GetValue<string>() ?? "Widget").Where(c => !Path.GetInvalidFileNameChars().Contains(c)));
        var dialog = new Microsoft.Win32.SaveFileDialog { Filter = "EmberDeck-Widget|*.emberdeck-widget.json", FileName = (name.Length > 0 ? name : "Widget") + ".emberdeck-widget.json" };
        if (dialog.ShowDialog(this) != true) return false;
        File.WriteAllText(dialog.FileName, json); return true;
    }
    private object? ImportJson(JsonNode args)
    {
        if (args["kind"]?.GetValue<string>() != "widget") throw new InvalidDataException("Unbekannter Dateityp.");
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = "EmberDeck-Widget|*.json" };
        if (dialog.ShowDialog(this) != true) return null;
        if (new FileInfo(dialog.FileName).Length > 600_000) throw new InvalidDataException("Vorlage überschreitet 600 KB.");
        return JsonNode.Parse(File.ReadAllText(dialog.FileName), documentOptions: new() { MaxDepth = 16 });
    }
    private object? ImportTheme()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = "EmberDeck-Theme|*.json" };
        if (dialog.ShowDialog(this) != true) return null;
        if (new FileInfo(dialog.FileName).Length > 200_000) throw new InvalidDataException("Theme überschreitet 200 KB.");
        return JsonNode.Parse(File.ReadAllText(dialog.FileName), documentOptions: new() { MaxDepth = 8 });
    }
    private void ApplyUiScale()
    {
        var scale = ProfileStore.UiScale(_profile);
        if (Browser.CoreWebView2 != null && Math.Abs(Browser.ZoomFactor - scale) > 0.001) Browser.ZoomFactor = scale;
        _cursorGuard.Enabled = ProfileStore.KeepCursor(_profile);
    }
    private object TouchEnded() { _cursorGuard.TouchEnded(); return true; }
    /// <summary>Saves the troubleshooting report (states and counts only, see DiagnosticReport) where the person picks.</summary>
    private object ExportDiagnostics()
    {
        var report = DiagnosticReport.Build(_snapshot, _profile, DiagnosticReport.ReadLog(), AppInfo.Describe(false, redactPaths: true));
        var dialog = new Microsoft.Win32.SaveFileDialog { Filter = Loc.T("EmberDeck-Diagnose", "EmberDeck diagnostics") + "|*.json", FileName = $"EmberDeck-{Loc.T("Diagnose", "Diagnostics")}-{DateTime.Now:yyyy-MM-dd-HHmm}.json" };
        if (dialog.ShowDialog(this) != true) return new { saved = (string?)null };
        File.WriteAllText(dialog.FileName, report.ToJsonString(JsonOptions.Pretty));
        return new { saved = Path.GetFileName(dialog.FileName) };
    }
    /// <summary>The same report on the clipboard, for pasting into a support thread (nothing is sent anywhere).</summary>
    private bool CopyDiagnostics()
    {
        System.Windows.Clipboard.SetText(DiagnosticReport.Build(_snapshot, _profile, DiagnosticReport.ReadLog(), AppInfo.Describe(false, redactPaths: true)).ToJsonString(JsonOptions.Pretty));
        return true;
    }
    private object? ExportProfile(JsonNode node)
    {
        ProfileStore.Validate(node.ToJsonString());
        var dialog = new Microsoft.Win32.SaveFileDialog { Filter = Loc.T("EmberDeck-Profil", "EmberDeck profile") + "|*.emberdeck.json", FileName = "EmberDeck.emberdeck.json" };
        if (dialog.ShowDialog(this) != true) return false;
        File.WriteAllText(dialog.FileName, node.ToJsonString(JsonOptions.Pretty)); return true;
    }
    private object? ImportProfile()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = Loc.T("EmberDeck-Profil", "EmberDeck profile") + "|*.json" };
        if (dialog.ShowDialog(this) != true) return null;
        if (new FileInfo(dialog.FileName).Length > 2_000_000) throw new InvalidDataException("Profil überschreitet 2 MB.");
        return ProfileStore.Validate(File.ReadAllText(dialog.FileName));
    }
    private async Task<object> LaunchGameAsync(JsonNode args) { await _games.LaunchAsync(args["id"]!.GetValue<string>()); return true; }
    private object DeleteNotification(JsonNode args)
    {
        _notifications.Delete(args["id"]?.GetValue<string>());
        return true;
    }
    // Audio changes are pushed right away (like media and Discord) instead of waiting for the next poll.
    private object SetAudio(JsonNode args) { _audio.Set(args); PushAudio(); return true; }
    private void PushAudio()
    {
        try { Patch(new JsonObject { ["audio"] = _audio.Read() }); }
        catch (Exception ex) { Log.Error("audio-push", ex); }
    }
    private object SetDefaultAudio(JsonNode args) { _audio.SetDefault(args["deviceId"]!.GetValue<string>()); PushAudio(); return true; }
    // Several Windows audio calls in a row: off the UI thread. The chain step "Audioprofil" of a shortcut goes the same way.
    private async Task<object> ApplyAudioProfileAsync(JsonNode args) => await AudioWorkAsync(() => _audio.ApplyProfile(args));
    private async Task<AudioProfile.Result> ApplyAudioStepAsync(JsonNode profile) => await AudioWorkAsync(() => _audio.ApplyProfileResult(profile));
    private async Task<T> AudioWorkAsync<T>(Func<T> work) { var result = await Task.Run(work); PushAudio(); return result; }
    // A chain step "Audioprofil" names the profile by its id; the host takes it from the saved profile.
    private async Task<object> RunShortcutAsync(JsonNode args) { await LauncherService.RunAsync(args, new LauncherService.AudioSteps(id => AudioProfile.Saved(_profile, id), ApplyAudioStepAsync)); return true; }
    private async Task<object> ConnectCodexAsync() { await _codex.ProbeAsync(); return _codex.Snapshot(); }
    private async Task<object> InterruptAsync(JsonNode args) { await _codex.InterruptAsync(args["sessionId"]!.GetValue<string>()); return true; }
    private async Task<object> ArchiveCodexAsync(JsonNode args) { await _codex.ArchiveAsync(args["sessionId"]!.GetValue<string>()); return true; }
    private async Task<object> RefreshAgentsAsync() { _codex.Installed(renew: true); await _codex.ProbeAsync(); await _claude.RefreshAsync(force: true); await _claude.ProbeLimitsAsync(force: true); return true; }
    private async Task<object> AnswerAsync(JsonNode args) { await _requests.AnswerAsync(args["key"]!.GetValue<string>(), args["sessionId"]!.GetValue<string>(), args["connectionId"]!.GetValue<string>(), args); return true; }
    private object DismissStale() { _requests.DismissStale(); return true; }
    private object MarkNotifications() { _notifications.MarkRead(); return true; }
    private object AddNotification(JsonNode args) { var timer = args["source"]?.GetValue<string>() == "Timer"; _notifications.Add(args["id"]!.GetValue<string>(), timer ? "Timer" : "Hardware", args["title"]!.GetValue<string>(), args["message"]!.GetValue<string>(), timer ? "normal" : "high"); return true; }
    private async Task<object> ConfigureHaAsync(JsonNode args)
    {
        var config = args.DeepClone(); var token = config["token"]?.GetValue<string>(); config.AsObject().Remove("token");
        // Keep keys the settings form does not edit (e.g. stateNotifications from the HA handoff).
        // A damaged file does not block setting up again: it is moved aside and the new configuration starts fresh.
        var path = AppPaths.FilePath("home-assistant.json");
        if (AtomicFile.TryReadJson(path, "ha-config") is { } saved)
            foreach (var (key, value) in saved) if (!config.AsObject().ContainsKey(key)) config[key] = value?.DeepClone();
        await _ha.ConfigureAsync(config, token); AtomicFile.WriteAllText(path, config.ToJsonString()); return true;
    }
    /// <summary>Confirms the certificate fingerprint the person compared (sha256) or forgets it (null) for the saved
    /// address, then connects again with it; the rules are in HomeAssistantService.Trust.</summary>
    private async Task<object> TrustHaCertificateAsync(JsonNode args)
    {
        var path = AppPaths.FilePath("home-assistant.json");
        var config = AtomicFile.TryReadJson(path, "ha-config") ?? throw new InvalidDataException("Zuerst die Verbindung mit dieser Adresse speichern.");
        var pin = HomeAssistantService.Trust(config, args["url"]?.GetValue<string>() ?? "", args["sha256"]?.GetValue<string>());
        AtomicFile.WriteAllText(path, config.ToJsonString());
        if (config["enabled"]?.GetValue<bool>() == true) await _ha.ConfigureAsync(config, null);
        return new { certificate = pin };
    }
    /// <summary>Disconnects Home Assistant and deletes the saved token. Address and state rules stay for a later connect.
    /// The token goes only after the configuration says "off", so no file is left with "on" but without a token.</summary>
    private async Task<object> ForgetHaAsync()
    {
        await _ha.ConfigureAsync(new JsonObject { ["enabled"] = false }, null);
        var path = AppPaths.FilePath("home-assistant.json");
        if (AtomicFile.TryReadJson(path, "ha-config") is { } saved) { saved["enabled"] = false; AtomicFile.WriteAllText(path, saved.ToJsonString()); }
        Secrets.Delete();
        return true;
    }
    private FocusGuard? _focus;
    private object ApplyDisplay(JsonNode args) { _oled.Stop(); _focus?.SetPanel(args["fullscreen"]?.GetValue<bool>() == true); if (args["fullscreen"]?.GetValue<bool>() == true) { MonitorService.Place(this, MonitorService.Find(args["id"]!.GetValue<string>())); ResizeMode = ResizeMode.NoResize; } else { ResizeMode = ResizeMode.CanResizeWithGrip; WindowState = WindowState.Normal; MinWidth = 800; MinHeight = 480; Width = 1280; Height = 760; } return true; }
    private bool _panelMissing;
    /// <summary>
    /// Puts the window back on the configured panel. If the panel is gone (unplugged, switched off), the
    /// window is minimised instead of landing on the main monitor, and comes back once the panel is there.
    /// </summary>
    private void RestoreDisplay()
    {
        try
        {
            var settings = _profile?["settings"];
            if (settings?["fullscreen"]?.GetValue<bool>() != true) { ApplyTaskbar(); return; }
            var id = settings["displayId"]?.GetValue<string>() ?? "";
            if (MonitorService.Resolve(id, MonitorService.Read()) is not { } panel)
            {
                if (!_panelMissing) { _panelMissing = true; HideDeck(); NoticeMissingPanel(); }
                return;
            }
            if (_panelMissing) { _panelMissing = false; ShowActivated = false; Reveal(); }
            NoticeMovedPanel(id, panel);
            ApplyDisplay(JsonOptions.Node(new { id, fullscreen = true }));
            ApplyTaskbar();
        }
        catch (Exception ex) { Log.Error("display-restore", ex); }
    }
    /// <summary>
    /// In full screen the deck covers exactly its panel. Windows can change the window behind EmberDeck's back: a new
    /// scaling, resolution or orientation of a monitor (WPF then resizes the window by the scaling ratio), a monitor
    /// that is reconnected. Checked right after such a change (window messages) and with every update as a safety net,
    /// so the deck never sticks out of the screen (seen on a portrait 1080 × 1920 panel at 125 %). If Windows does not
    /// accept the bounds, EmberDeck stops trying for this monitor layout instead of fighting Windows every two seconds,
    /// and tries again once the monitors change.
    /// </summary>
    private void KeepOnPanel(MonitorInfo[]? monitors = null)
    {
        try
        {
            // The embedded browser creates its child windows late and anew after a restart: keep their focus style.
            _focus?.Apply();
            var settings = _profile?["settings"];
            if (_closed || _panelMissing || !IsVisible || WindowState == WindowState.Minimized || settings?["fullscreen"]?.GetValue<bool>() != true) return;
            var id = settings["displayId"]?.GetValue<string>();
            monitors ??= MonitorService.Read();
            if (MonitorService.Resolve(id, monitors) is not { } panel) return;
            var handle = new WindowInteropHelper(this).Handle;
            if (handle == IntPtr.Zero) return;
            if (MonitorService.Fits(handle, panel)) { _placeGaveUpFor = null; return; }
            var layout = MonitorService.Layout(monitors);
            if (_placeGaveUpFor == layout) return;
            MonitorService.Place(this, panel);
            if (!MonitorService.Fits(handle, panel))
            {
                _placeGaveUpFor = layout;
                Log.Error("display-keep", new InvalidOperationException("Windows nimmt die Vollbildgröße des Panels nicht an."));
            }
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception) { Log.Error("display-keep", ex); }
    }
    /// <summary>The monitor layout for which placing the window failed (see <see cref="KeepOnPanel"/>).</summary>
    private string? _placeGaveUpFor;
    /// <summary>No Windows taskbar on the panel (setting "Taskleiste auf dem Panel ausblenden", default on).</summary>
    private void ApplyTaskbar()
    {
        var settings = _profile?["settings"];
        var enabled = settings?["fullscreen"]?.GetValue<bool>() == true && settings["hideTaskbar"]?.GetValue<bool>() != false && !_panelMissing;
        TaskbarService.Apply(new WindowInteropHelper(this).Handle, enabled);
    }
    private async Task<object> ToggleOledAsync(JsonNode args) { if (_oled.Active) _oled.Stop(); else await _oled.StartAsync(args["id"]!.GetValue<string>(), new WindowInteropHelper(this).Handle, args["key"]?.GetValue<uint>() ?? 0x4F, args["exitOnInput"]?.GetValue<bool>() ?? false); return _oled.Active; }
    /// <summary>A test copy with its own --data-dir must never take over the Windows autostart entry of the real one.</summary>
    private static bool AutostartAvailable => !AppPaths.Isolated;
    private static object SetAutostart(JsonNode args)
    {
        if (!AutostartAvailable) throw new InvalidOperationException("Portable Kopien und Kopien mit eigenem Datenordner ändern den Windows-Autostart nicht (er gehört der installierten Version).");
        LauncherService.Autostart(args["enabled"]!.GetValue<bool>()); return true;
    }
    private static object OpenSystem(JsonNode args) { LauncherService.OpenSystem(args["name"]!.GetValue<string>()); return true; }
    private static object OpenKeyboard() { Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "osk.exe")) { UseShellExecute = true }); return true; }
    private static object PlaySound() { System.Media.SystemSounds.Asterisk.Play(); return true; }
    private static object ReadSettings()
    {
        using var key = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
        var ha = AtomicFile.TryReadJson(AppPaths.FilePath("home-assistant.json"), "ha-config");
        return new { autostartEnabled = key?.GetValue("EmberDeck") is string, autostartAvailable = AutostartAvailable, ha, integrations = new { games = GameService.Status(), discord = DiscordConnection.Status() } };
    }
    private object? PickProject() { var dialog = new OpenFolderDialog { Title = Loc.T("Projektordner wählen", "Choose project folder") }; return dialog.ShowDialog(this) == true ? dialog.FolderName : null; }
    private object? PickFile(JsonNode args)
    {
        var kind = args["kind"]?.GetValue<string>();
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = (kind == "script" ? Loc.T("Skripte", "Scripts") + "|*.ps1;*.bat;*.cmd;*.vbs;*.ahk" : Loc.T("Programme und Verknüpfungen", "Programs and shortcuts") + "|*.exe;*.lnk;*.url;*.bat;*.cmd") + "|" + Loc.T("Alle Dateien", "All files") + "|*.*", DereferenceLinks = false };
        return dialog.ShowDialog(this) == true ? dialog.FileName : null;
    }
    private static object? IconFromFile(JsonNode args) => LauncherService.IconFromFile(args["path"]?.GetValue<string>() ?? "");
    /// <summary>A picture for a shortcut icon (scaled to 256 px) or a widget builder image (args.size, at most 1024 px).</summary>
    private object? PickIcon(JsonNode args)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = Loc.T("Rasterbilder", "Raster images") + "|*.png;*.jpg;*.jpeg;*.webp" };
        if (dialog.ShowDialog(this) != true) return null;
        if (new FileInfo(dialog.FileName).Length > IconImage.MaxSource) throw new InvalidDataException("Bild überschreitet 20 MB.");
        var size = args["size"] is JsonValue value && value.TryGetValue<int>(out var edge) ? edge : IconImage.DefaultEdge;
        return IconImage.DataUrl(File.ReadAllBytes(dialog.FileName), Path.GetExtension(dialog.FileName), size);
    }
    private object MoveDiscord(JsonNode args)
    {
        var monitorId = args["monitorId"]!.GetValue<string>();
        var target = MonitorService.Find(monitorId);
        var onDashboard = System.Windows.Forms.Screen.FromHandle(new WindowInteropHelper(this).Handle).DeviceName == target.DeviceName;
        var reserve = args["reserveBottom"]?.GetValue<double>() is { } value && double.IsFinite(value) ? (int)Math.Round(value) : 0;
        _discord.Move(args["id"]!.GetValue<string>(), monitorId, onDashboard, reserve);
        return new { onDashboard };
    }
    private object RestoreDiscord() { _discord.Restore(); return true; }
    private object FocusWindow(JsonNode args) { _windows.Focus(args["id"]!.GetValue<string>()); return true; }
    private object MoveWindowTo(JsonNode args) { _windows.MoveTo(args["id"]!.GetValue<string>(), args["monitorId"]!.GetValue<string>()); return true; }
    private object SetSpectrum(JsonNode args) { _spectrum.Request(args["enabled"]?.GetValue<bool>() == true); return true; }
    /// <summary>The interface shows a ping (network widget, gaming ping tile, built widget) and renews this request;
    /// without it EmberDeck sends no pings at all.</summary>
    private object SetPing(JsonNode args) { _network.Target = NetworkService.TargetOf(_profile); _network.Request(args["enabled"]?.GetValue<bool>() == true); return true; }
    private object Minimize() { HideDeck(); return true; }
    /// <summary>Hotkey and notification-area icon: hide EmberDeck or bring it back without stealing focus from a game.</summary>
    private object ToggleWindow() { if (DeckHidden) ShowDeck(false); else HideDeck(); return true; }
    /// <summary>Setting "Auch in der Taskleiste anzeigen" (default off): EmberDeck lives in the notification area.</summary>
    private bool TaskbarButton => _profile?["settings"]?["taskbarButton"]?.GetValue<bool>() == true;
    private bool DeckHidden => !IsVisible || WindowState == WindowState.Minimized;
    /// <summary>Without a taskbar button a minimised window would shrink to a small bar above the taskbar, so it is
    /// hidden instead; the notification-area icon, the hotkey or starting EmberDeck again bring it back.</summary>
    private void HideDeck() { if (TaskbarButton) WindowState = WindowState.Minimized; else Hide(); }
    private void Reveal() { if (!IsVisible) Show(); if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal; }
    private bool _started, _displayOff, _deckWasHidden;
    private IntPtr _displayPower;
    /// <summary>Hidden deck (notification area, minimised) or screens Windows turned off: the update runs every 10 s and
    /// the page is told it is hidden (the embedded browser reports document.hidden), so its timers, demand readers, ping
    /// and decoration rest. Showing it again makes it visible and updates at once. On battery the update runs every 5 s.</summary>
    private void UpdateDeckVisibility()
    {
        if (_closed || !_started) return;
        var hidden = DeckHidden || _displayOff;
        var interval = HostSchedule.PollInterval(hidden, OnBattery());
        if (_timer.Interval != interval) _timer.Interval = interval;
        var visibility = hidden ? Visibility.Hidden : Visibility.Visible;
        if (Browser.Visibility != visibility) Browser.Visibility = visibility;
        if (_deckWasHidden && !hidden) PollAsync().Forget("poll");
        _deckWasHidden = hidden;
    }
    private static bool OnBattery()
    {
        try { return System.Windows.Forms.SystemInformation.PowerStatus.PowerLineStatus == System.Windows.Forms.PowerLineStatus.Offline; }
        catch (System.ComponentModel.Win32Exception) { return false; }
    }
    /// <summary>The panel stays free: Explorer re-creates its taskbars after a restart or display change, and Windows can
    /// change the window's bounds (see <see cref="KeepOnPanel"/>). Every 2 s, independent of the update's pace.</summary>
    private void KeepPlaced()
    {
        if (_closed) return;
        Try("taskbar", ApplyTaskbar);
        // A failed monitor read keeps the last list and does not move the window (an empty list would hide it).
        var monitors = Try("monitors", () => MonitorService.Read(), null);
        if (monitors != null) { _lastMonitors = monitors; KeepOnPanel(monitors); }
    }
    public void ShowDeck(bool activate)
    {
        ShowActivated = activate; Reveal(); RestoreDisplay();
        if (activate) Activate();
    }
    private EventWaitHandle? _showSignal;
    private RegisteredWaitHandle? _showWait;
    /// <summary>Starting EmberDeck while it already runs (Start menu, desktop) brings the running deck back.</summary>
    public void ListenForShow(string name)
    {
        _showSignal = new EventWaitHandle(false, EventResetMode.AutoReset, name, out var created);
        if (!created) { _showSignal.Dispose(); _showSignal = null; return; }
        _showWait = ThreadPool.RegisterWaitForSingleObject(_showSignal, (_, _) => Dispatcher.BeginInvoke(() => { if (!_closed) ShowDeck(true); }), null, Timeout.Infinite, false);
    }
    private object DragWindow() { try { DragMove(); } catch (InvalidOperationException) { } return true; }
    private object CloseWindow() { Close(); return true; }
    /// <summary>Every close (quit button, tray icon, update or uninstaller, Alt+F4) first lets the interface save what it
    /// still holds back: this close is cancelled, "flush" goes out, and the window closes on the answer
    /// ("profile.flushed") or after 1.5 s (CloseFlush). Application.Shutdown (Windows signing out) ignores the cancel.</summary>
    protected override void OnClosing(System.ComponentModel.CancelEventArgs e)
    {
        base.OnClosing(e);
        if (e.Cancel || !_closeFlush.Begin(!_closed && Browser.CoreWebView2 != null, out var wait)) return;
        e.Cancel = true;
        if (wait == null) return;
        Emit("flush", null);
        CloseAfterAsync(wait).Forget("close-flush");
    }
    private async Task CloseAfterAsync(Task wait) { await wait; if (!_closed) Close(); }
    private object Flushed() { _closeFlush.Answered(); return true; }

    /// <summary>
    /// "EmberDeck vollständig entfernen": takes back, as the signed-in user, what EmberDeck changed (autostart, Claude
    /// hooks; the taskbar setting on exit; with <paramref name="deleteData"/> credentials and, after the uninstall, the
    /// data folder), then runs Inno's uninstaller and exits. Declined at the Windows prompt: nothing is removed and what
    /// was taken back already is put back.
    /// </summary>
    private async Task<object> UninstallAsync(bool deleteData)
    {
        var uninstaller = SelfRemoval.Available ? SelfRemoval.Uninstaller(AppContext.BaseDirectory) : null;
        if (uninstaller == null) throw new InvalidOperationException("Diese Kopie wurde nicht mit dem Setup installiert. Bitte den Programmordner von Hand löschen.");
        var hooks = _claude.Snapshot()["observationEnabled"]?.GetValue<bool>() == true;
        var autostart = SelfRemoval.RemoveAutostart(AppContext.BaseDirectory);
        try { await _claude.ConfigureObservationAsync(false); } catch (Exception ex) { Log.Error("uninstall-claude", ex); }
        try { Process.Start(SelfRemoval.UninstallerStart(uninstaller))?.Dispose(); }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode == 1223 || AppControl.Blocked(ex))
        {
            if (autostart != null) SelfRemoval.RestoreAutostart(autostart);
            if (hooks) try { await _claude.ConfigureObservationAsync(true); } catch (Exception restore) { Log.Error("uninstall-claude", restore); }
            if (AppControl.Blocked(ex)) { AppControl.Record("uninstaller", ex); throw new InvalidOperationException("Windows hat den Deinstaller blockiert (Smart App Control oder eine andere Windows-Richtlinie). Es wurde nichts entfernt."); }
            return new { started = false };
        }
        if (deleteData)
        {
            foreach (var name in CredentialStore.Own) CredentialStore.Delete(name);
            try { SelfRemoval.StartCleanup(Path.Combine(AppContext.BaseDirectory, "EmberDeck.exe"), AppPaths.Root); }
            catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException) { Log.Error("uninstall-cleanup", ex); }
        }
        // The uninstaller closes this window anyway; closing now lets it go on at once (Closed gives the taskbar back).
        _ = Dispatcher.BeginInvoke(() => { Close(); Application.Current.Shutdown(); });
        return new { started = true };
    }

    // ---------- Windows compatibility: display changes, standby and the panel monitor ----------
    private void DisplayChanged(object? sender, EventArgs e) => Dispatcher.BeginInvoke(() => { _oled.Stop(); RestoreDisplay(); _cursorGuard.Reinstall(); Emit("monitors", MonitorService.Read()); });
    private void PowerChanged(object sender, PowerModeChangedEventArgs e)
    {
        if (e.Mode == PowerModes.Resume) Dispatcher.BeginInvoke(() => _ = ResumeAsync());
        // Charger plugged in or pulled: the update's pace follows (5 s on battery).
        else if (e.Mode == PowerModes.StatusChange) Dispatcher.BeginInvoke(UpdateDeckVisibility);
    }
    /// <summary>Back from standby or hibernation: everything that may not have survived is checked in one place. The
    /// window goes back onto its panel, the agents reconnect, a failed update check is tried again soon, the cursor
    /// guard's mouse hook is set again (Windows may have dropped it), a frame-rate measurement that ended is started
    /// again, and the interface must answer within five seconds, otherwise it is reloaded (or replaced when its browser
    /// process is gone).</summary>
    private async Task ResumeAsync()
    {
        if (_closed) return;
        RestoreDisplay(); if (AgentsWanted()) ConnectAgentsAsync().Forget("agents-connect"); _updates.Resumed();
        _cursorGuard.Reinstall();
        try { if (_fps.Revive()) Log.Error("resume-fps", new InvalidOperationException("FPS-Messung nach dem Standby neu gestartet.")); }
        catch (Exception ex) { Log.Error("resume-fps", ex); }
        if (Browser.CoreWebView2 is not { } core || _recovering) return;
        try { await core.ExecuteScriptAsync("1").WaitAsync(TimeSpan.FromSeconds(5)); }
        catch (TimeoutException ex) { Log.Error("resume-webview", ex); await RecoverWebViewAsync(browserGone: false); }
        catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException or ObjectDisposedException) { Log.Error("resume-webview", ex); await RecoverWebViewAsync(browserGone: true); }
    }
    private bool _missingPanelNoticed;
    /// <summary>Started by hand while the saved panel is missing: the deck hides in the notification area, and a Windows
    /// notification says why, once per run (clicking it shows the deck here, where another screen can be chosen).
    /// The autostart stays closed without its panel and never gets here.</summary>
    private void NoticeMissingPanel()
    {
        if (_missingPanelNoticed || _tray == null) return;
        _missingPanelNoticed = true;
        _tray.Notify(Loc.T("Panel nicht gefunden", "Panel not found"),
            Loc.T("Der eingestellte Bildschirm ist nicht angeschlossen. EmberDeck wartet im Infobereich und erscheint, sobald er wieder da ist. Klicken, um EmberDeck hier anzuzeigen und einen anderen Bildschirm zu wählen.",
                "The chosen screen is not connected. EmberDeck waits in the notification area and appears once it is back. Click to show EmberDeck here and choose another screen."),
            () => ShowDeck(true));
    }
    private string? _movedPanelNoticed;
    /// <summary>The saved panel was found under another device path (other port or graphics card): say so once.</summary>
    private void NoticeMovedPanel(string savedId, MonitorInfo panel)
    {
        if (panel.Id == savedId || _movedPanelNoticed == panel.Id) return;
        _movedPanelNoticed = panel.Id;
        _notifications.Add("display-moved:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds(), "Windows", "Panel wiedergefunden",
            "Das Panel hängt jetzt an einem anderen Anschluss oder einer anderen Grafikkarte. EmberDeck hat es am Modell erkannt und zeigt das Dashboard wieder dort.", "normal");
    }
    private void Emit(string name, object? data) { if (!_closed && Browser.CoreWebView2 != null) Browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { @event = name, data }, JsonOptions.Default)); }
    private void Respond(string? id, object? result, string? error) { if (!_closed && Browser.CoreWebView2 != null) Browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, result, error }, JsonOptions.Default)); }
}

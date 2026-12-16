using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// "Handy & Tablet": the usage (panel, devices, both) and what it does to the window, the local server's start and stop
// (RemoteController), the USB mode (loopback listener and adb reverse, AdbBridge), the commands of the settings and the
// device centre (commands.ts: remote.*; panel only – a device's command table never contains them), the notification-area
// entries, the leases a device holds and what a device may start (RemoteHostHooks).
public partial class MainWindow
{
    // One store per data folder: created once here and reused (the server and the commands share it).
    private readonly RemoteDeviceStore _remoteDevices = new();
    private readonly NetworkWatch _remoteNetwork = new();
    // Nobody at the PC (locked, switched away): a device starts nothing then.
    private readonly SessionLock _sessionLock = new();
    private RemoteController _remote = null!;
    /// <summary>The EmberDeck app this EmberDeck ships (android\EmberDeck.apk, its checksum as the build embedded it), or null.</summary>
    private AndroidAppPackage? _androidApk;
    /// <summary>What each device's last hello said about the EmberDeck app (in memory; the server writes, the status shows).</summary>
    private readonly RemoteClients _remoteClients = new();
    /// <summary>The controller's server (built on its first start); "Problem melden" reads its refusals.</summary>
    private IRemoteServer _remoteServer = null!;
    /// <summary>The usage the window follows (remote.json; never the profile).</summary>
    private RemoteUsage _usage;
    /// <summary>Stopping the server when EmberDeck closes (started with the close, waited for at the end).</summary>
    private Task? _remoteStopping;
    /// <summary>How long an update may take over after the server stopped for it; then the server comes back.</summary>
    private static readonly TimeSpan UpdateTakeover = TimeSpan.FromMinutes(2);
#if DEBUG
    /// <summary>Started with "--remote-loopback-test=&lt;port&gt;" in a copy with its own data folder (end-to-end tests).</summary>
    private bool _remoteLoopbackTest;
#endif

    /// <summary>Builds the controller (constructor). The server starts with <see cref="StartRemote"/> once the window runs.</summary>
    private void InitRemote()
    {
        INetworkWatch network = _remoteNetwork;
        // The app's APK is looked at once (its checksum is checked again from the held file before every installation).
        _androidApk = AndroidApp.Shipped(AppContext.BaseDirectory);
        Func<int, AdbChoice?, IUsbBridge> usb = (port, adb) => new AdbBridge(AdbLocatorHere(), adb, port, app: new AndroidAppSupport(_androidApk));
        Func<IProgress<AdbDownloadProgress>, CancellationToken, Task<AdbChoice>>? download = DownloadAdbAsync;
#if DEBUG
        // End-to-end tests only (RemoteLoopbackTest): 127.0.0.1 of the given port, no LAN address, no adb, no download.
        if (RemoteLoopbackTest.Port(_args, AppPaths.Isolated) is { } testPort)
        {
            RemoteLoopbackTest.Config(testPort).Save();
            (network, usb, download, _remoteLoopbackTest) = (new RemoteLoopbackTest.NoLan(), (_, _) => new RemoteLoopbackTest.NoAdb(), null, true);
            Log.Info("remote", "loopback test");
        }
#endif
        // The installer's choice of what phones and tablets may do goes into remote.json before the controller reads it.
        AppInfo.TakeInstallerDeviceRights();
        _remoteServer = CreateRemoteServer();
        _remote = new RemoteController(_remoteServer, _remoteHub, _remoteDevices, network, new FirewallRule(),
            Environment.ProcessPath ?? "", AppPaths.Isolated, usb: usb, download: download) { Clients = _remoteClients };
        _usage = _remote.Config.Usage;
        _remote.Changed += () => Dispatcher.BeginInvoke(RemoteChanged);
        _remote.Connected += name => Dispatcher.BeginInvoke(() => NoticeConnection(name));
        _remote.GrantsRaised += count => Dispatcher.BeginInvoke(() => NoticeGrantsRaised(count));
        // Sessions come and go, a device shows the dashboard or not: the status, the tray and the update's pace follow.
        _remoteHub.Changed += () => Dispatcher.BeginInvoke(() => { if (_closed) return; UpdateDeckVisibility(); RemoteChanged(); });
    }

    /// <summary>Where EmberDeck keeps Google's Android tools it loaded (data folder; removed with the program).</summary>
    internal static string AdbToolsFolder => Path.Combine(AppPaths.Root, "tools");

    /// <summary>Finds adb; a choice of EmberDeck's own download folder counts as EmberDeck's download.</summary>
    private static AdbLocator AdbLocatorHere() => new(null, Path.Combine(AdbToolsFolder, "platform-tools"));

    /// <summary>Loads Google's platform-tools (only on the person's click, RemoteController.StartDownload): public
    /// addresses only, no automatic redirects (AdbDownloader follows only those to dl.google.com), the system proxy as
    /// Windows has it; adb.exe must be signed by Google LLC.</summary>
    private static async Task<AdbChoice> DownloadAdbAsync(IProgress<AdbDownloadProgress> progress, CancellationToken cancel)
    {
        using var http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(30), redirects: false);
        return await new AdbDownloader(http, AdbDownloader.GoogleSigned, AdbToolsFolder).DownloadAsync(progress, cancel).ConfigureAwait(false);
    }

    /// <summary>The local server for phones and tablets, built on its first start (on the controller's thread: the phone
    /// page is read and compressed then). Commands run on the UI thread, behind what is queued there; pairings are
    /// confirmed in the host's own window.</summary>
    private IRemoteServer CreateRemoteServer() => new LazyRemoteServer(() => new RemoteServer(
        _remoteHub, RemoteCommandTable.Build(Commands(), () => _profile, RemoteHooks()), _remoteDevices, RunOnUi, RemoteStatic.Load(),
        new RemotePictures(_covers, _gameArt, _icons, _photos, _backgrounds), ConfirmPairingAsync)
    {
        // The phone on Wi-Fi learns which app version plugging in the cable brings (only while it updates itself).
        AppShipped = () => _remote.AppShippedForDevices(_androidApk),
        Clients = _remoteClients,
    });

    /// <summary>A step of the server on the UI thread, in the dispatcher's order; completes when the step is done.</summary>
    private Task RunOnUi(Func<Task> step) => Dispatcher.InvokeAsync(step).Task.Unwrap();

    /// <summary>
    /// A right pairing proof waits for the person at the PC (E8): the host's own window (RemotePairPrompt, never the web
    /// interface), on the UI thread. It offers the device layouts of the profile for the device's form and "Neues
    /// automatisches Layout" (the device centre creates that layout and assigns it with remote.device.set; the host never
    /// writes the profile here). It closes by itself when the device leaves or the server stops.
    /// </summary>
    private async Task<PairDecision?> ConfirmPairingAsync(PairRequest request)
    {
        // While the one-time raise of the device rights is pending a new device's rights could be lifted by it later:
        // declined (RemoteController.TryRaisePending tries the raise first).
        if (!_remote.TryRaisePending()) return null;
        var decision = await Dispatcher.InvokeAsync(() =>
        {
            if (_closed || request.Cancelled.IsCancellationRequested) return null;
            var layouts = RemotePairPrompt.LayoutsFor(_profile, request.Form);
#if DEBUG
            if (_remoteLoopbackTest) return RemoteLoopbackTest.Confirm(layouts);
#endif
            // Every right preselected from the device defaults (remote.json "deviceDefaults"; after the update everything).
            var answer = RemotePairPrompt.Ask(request.Name, request.Compare, request.Via, request.Form, _remote.Config.DeviceDefaults, layouts, request.Cancelled);
            if (answer is not { } yes) return null;
            // Only a layout that is there; anything else means a new automatic one.
            return new PairDecision(yes.Grants, layouts.Any(l => l.Id == yes.LayoutChoice) ? yes.LayoutChoice : null);
        }).Task;
        if (decision != null) _remote.PairingConfirmed();
        return decision;
    }

    /// <summary>What the remote command table needs from this window: the state for "init", the session's picture path,
    /// the leases of a device, each held as <c>Holders.Remote(session)</c> (the panel's commands keep theirs), and for the
    /// tier "Starten" the session lock, the game start that never asks on the PC and the notice after a start; for the PC
    /// actions where the session is and their notice.</summary>
    private RemoteHostHooks RemoteHooks() => new()
    {
        Snapshot = () => _publisher.Snapshot,
        ImageBase = caller => (caller as RemoteSession)?.ImageBase ?? throw RemoteRefused.PcOnly(),
        Demand = SetDemand,
        Spectrum = SetSpectrum,
        Ping = SetPing,
        Watch = WatchEntities,
        SessionLocked = () => _sessionLock.IsLocked,
        Session = () => _sessionLock.Presence,
        LaunchGame = async id => await _games.LaunchAsync(id, RemoteRefused.PcOnly),
        Launched = NoticeLaunch,
        PcAction = NoticePcAction,
        PcControl = NoticePcControl,
        // Lane L8b (MainWindow.DeviceStart.cs): every kind of saved tile, and the Discord buttons.
        RunSaved = RunSavedFromDeviceAsync,
        DiscordAction = NoticeDiscordAction,
    };

    /// <summary>The window runs: the server starts if the usage, the switch and the network allow it.</summary>
    private void StartRemote() => _remote.Start().Forget("remote-start");

    private RemoteStatus RemoteStatusNow() => _remote.Status();

    private void RemoteChanged()
    {
        if (_closed) return;
        UpdateRemoteTray();
        EmitRemoteStatus();
    }

    /// <summary>The notification-area entries ("Handy &amp; Tablet" ticked when on; only with a usage that includes
    /// devices) and the tooltip "n Geräte verbunden".</summary>
    private void UpdateRemoteTray() => _tray?.SetRemote(_usage != RemoteUsage.Panel, _remote.Config.Enabled, _remoteHub.Count);

    /// <summary>Sends the current status to the interface (after every change).</summary>
    internal void EmitRemoteStatus()
    {
        if (_closed || Browser.CoreWebView2 == null) return;
        // The device list may be unreadable for a moment (locked file): the next change sends it again.
        try { Emit("remote", RemoteStatusNow()); }
        catch (InvalidOperationException ex) { Log.Warn("remote-status", ex); }
    }

    /* ---------------- commands (panel only) ---------------- */

    private async Task<object> RemoteUsageSet(JsonNode args)
    {
        var usage = RemoteConfig.ParseUsage(Arg.Str(args, "usage")) ?? throw Arg.Invalid("usage");
        await _remote.ApplyUsage(usage);
        ApplyUsage(usage);
        return RemoteStatusNow();
    }

    private async Task<object> RemoteConfigure(JsonNode args)
    {
        var port = RemoteController.ParsePort(args);
        var interfaceGiven = args is JsonObject fields && fields.ContainsKey("interfaceId");
        var interfaceId = Arg.OptStr(args, "interfaceId");
        if (interfaceId != null && !RemoteConfig.ValidInterfaceId(interfaceId)) throw Arg.Invalid("interfaceId");
        await _remote.Configure(port, interfaceGiven, interfaceId, OptBool(args, "startHidden"), OptBool(args, "enabled"));
        return RemoteStatusNow();
    }

    private static bool? OptBool(JsonNode args, string field) => args is JsonObject fields && fields[field] is not null ? Arg.Bool(args, field) : null;

    private async Task<object> RemoteFirewall(JsonNode args)
    {
        switch (Arg.Str(args, "action"))
        {
            case "add": await _remote.AddFirewallRule(); break;
            case "remove": await _remote.RemoveFirewallRule(); break;
            default: throw Arg.Invalid("action");
        }
        return RemoteStatusNow();
    }

    private object RemotePairStart() => _remote.StartPairing();

    private object RemotePairCancel()
    {
        _remote.CancelPairing();
        return RemoteStatusNow();
    }

    private object RemoteDeviceSet(JsonNode args)
    {
        _remote.SetDevice(RemoteDeviceChange.Read(args));
        return RemoteStatusNow();
    }

    private object RemoteIdentify(JsonNode args)
    {
        _remote.Identify(Arg.Str(args, "id"));
        return true;
    }

    private object RemoteDeviceRemove(JsonNode args)
    {
        _remote.RemoveDevice(Arg.Str(args, "id"));
        return RemoteStatusNow();
    }

    private object RemoteDeviceRemoveAll()
    {
        _remote.RemoveAllDevices();
        return RemoteStatusNow();
    }

    /// <summary>"Per USB (Android)" on or off (remote.json).</summary>
    private async Task<object> RemoteUsb(JsonNode args)
    {
        await _remote.SetUsb(Arg.Bool(args, "enabled"));
        return RemoteStatusNow();
    }

    /// <summary>"adb-Ordner wählen": the folder dialog in the host's own window, then the SHA-256 of adb.exe and its DLLs
    /// (checked before every adb start); the USB mode's adb side restarts with it. Cancelled: the status as it is.</summary>
    private async Task<object> RemoteAdbChoose()
    {
        var dialog = new Microsoft.Win32.OpenFolderDialog { Title = Loc.T("Ordner mit adb.exe wählen (Android platform-tools)", "Choose the folder with adb.exe (Android platform-tools)") };
        if (dialog.ShowDialog(this) != true) return RemoteStatusNow();
        var folder = dialog.FolderName;
        AdbChoice choice;
        // Off the UI thread: the files are hashed.
        try { choice = await Task.Run(() => AdbLocatorHere().Choose(folder)); }
        catch (FileNotFoundException ex) { throw new InvalidDataException(ex.Message); }
        await _remote.SetAdb(choice);
        return RemoteStatusNow();
    }

    /// <summary>"Android-Werkzeug laden" / "Werkzeug aktualisieren": Google's platform-tools, checked (AdbDownloader).</summary>
    private object RemoteAdbLoad()
    {
        _remote.StartDownload();
        return RemoteStatusNow();
    }

    /// <summary>Ends a running download of the Android tools.</summary>
    private object RemoteAdbCancel()
    {
        _remote.CancelDownload();
        return RemoteStatusNow();
    }

    /// <summary>The USB assistant: opens the pairing page on the phone with this serial (adb, one-time cable secret).</summary>
    private async Task<object> RemoteUsbOpen(JsonNode args) => await _remote.OpenOnPhone(Arg.Str(args, "serial"));

    /// <summary>"App installieren" / "App aktualisieren": the EmberDeck app on the phone with this serial (adb install).</summary>
    private async Task<object> RemoteAppInstall(JsonNode args) => await _remote.InstallApp(Arg.Str(args, "serial"));

    /// <summary>"Öffnen und koppeln": opens the EmberDeck app on the phone with this serial with a one-time pairing secret.</summary>
    private async Task<object> RemoteAppOpen(JsonNode args) => await _remote.OpenApp(Arg.Str(args, "serial"));

    /// <summary>"Andere App entfernen": removes the EmberDeck app from the phone with this serial (asked first in the interface).</summary>
    private async Task<object> RemoteAppRemove(JsonNode args) => await _remote.RemoveApp(Arg.Str(args, "serial"));

    /// <summary>"App automatisch aktualisieren" on or off (remote.json).</summary>
    private async Task<object> RemoteAppAutoUpdate(JsonNode args)
    {
        await _remote.SetAppAutoUpdate(Arg.Bool(args, "on"));
        return true;
    }

    /// <summary>The automatic diagnosis: <c>run: true</c> starts the checks (the status comes back at once, each finished
    /// check follows as the "remote" event); without it only the status with the last result.</summary>
    private object RemoteDiagnose(JsonNode args) => _remote.Diagnose(OptBool(args, "run") == true);

    /* ---------------- usage and window ---------------- */

    /// <summary>
    /// The usage changed while EmberDeck runs (the server has followed already): "devices" turns the full-screen panel
    /// into a normal window (the device centre) and gives the panel its taskbar back; "panel" and "both" put the window
    /// back onto the panel exactly as before. A window that was normal anyway keeps its size and place. The autostart reads
    /// the usage from remote.json at the next sign-in.
    /// </summary>
    private void ApplyUsage(RemoteUsage usage)
    {
        var before = _usage;
        _usage = usage;
        var fullscreen = _profile?["settings"]?["fullscreen"]?.GetValue<bool>() == true;
        switch (UsageMode.Switch(before, usage, fullscreen))
        {
            case WindowChange.Normal:
                _panelMissing = false;
                _placeGaveUpFor = null;
                // The device centre opens on the main screen, not on the panel it leaves (which is often unplugged next).
                MoveToMainScreen();
                ApplyDisplay(JsonOptions.Node(new { id = "", fullscreen = false }));
                ApplyTaskbar();
                break;
            case WindowChange.Panel:
                RestoreDisplay();
                break;
            default:
                if (usage == RemoteUsage.Devices) _panelMissing = false;
                ApplyTaskbar();
                break;
        }
        UpdateDeckVisibility();
        RemoteChanged();
    }

    /// <summary>Takes the window onto the main screen (its work area's top left; PlaceNormal then centres it there with that
    /// screen's scaling). Nothing when it is there already.</summary>
    private void MoveToMainScreen()
    {
        var handle = new System.Windows.Interop.WindowInteropHelper(this).Handle;
        if (handle == IntPtr.Zero || System.Windows.Forms.Screen.PrimaryScreen is not { } main || System.Windows.Forms.Screen.FromHandle(handle).Primary) return;
        NativeFrame.MoveTo(handle, main.WorkingArea.Left, main.WorkingArea.Top);
    }

    /* ---------------- notification area, notices, stopping ---------------- */

    /// <summary>"Handy &amp; Tablet" ticked or not in the notification area: the switch of the settings (Notaus).</summary>
    private void SetRemoteEnabled(bool enabled) => _remote.SetEnabled(enabled).Forget("remote-enable");

    /// <summary>Shows the window and tells the interface where to go ("pair", "center" or "settings"); from the
    /// notification area.</summary>
    internal void OpenRemote(string target)
    {
        ShowDeck(true);
        Emit("remote.open", new { target });
    }

    /// <summary>A Windows notification for a new connection (not again for the same device within ten minutes,
    /// RemoteController.NoticeQuiet), with the device's stored name; the log only notes that a device connected.</summary>
    private void NoticeConnection(string name)
    {
        if (_closed || _tray == null) return;
        Log.Info("remote", "device connected");
        _tray.Notify(Loc.T("Gerät verbunden", "Device connected"),
            Loc.T($"„{name}“ zeigt jetzt EmberDeck. Klicken, um die Geräte zu öffnen.", $"“{name}” now shows EmberDeck. Click to open the devices."),
            () => OpenRemote("center"));
    }

    /// <summary>A device started something (tier "Starten", over USB or Wi-Fi, R44): a Windows notification with the
    /// device's stored name and what started (the tile's label, the game's title, the music app, Steam; for "media.resume"
    /// without a last app the music playback); the log only notes which kind of start it was.</summary>
    private void NoticeLaunch(IRemoteCaller caller, string method, string? label)
    {
        Log.Info("remote", "launch: " + method);
        if (_closed || _tray == null) return;
        var name = caller.Device.Name;
        var what = !string.IsNullOrEmpty(label) ? label : method == "media.resume" ? Loc.T("Musikwiedergabe", "Music playback") : null;
        _tray.Notify(Loc.T("Vom Gerät gestartet", "Started from a device"),
            what == null
                ? Loc.T($"Gestartet von „{name}“.", $"Started from “{name}”.")
                : Loc.T($"„{what}“ gestartet von „{name}“.", $"“{what}” started from “{name}”."),
            () => OpenRemote("center"));
    }

    /// <summary>A device runs a PC action ("PC-Aktionen", R42): a Windows notification "ausgelöst von „&lt;Gerät&gt;“" with
    /// the action's name as the PC actions widget calls it, before the action runs; the log only notes which action.</summary>
    private void NoticePcAction(IRemoteCaller caller, string action)
    {
        Log.Info("remote", "pc action: " + action);
        if (_closed || _tray == null) return;
        var name = caller.Device.Name;
        var what = PcActionName(action);
        _tray.Notify(Loc.T("PC-Aktion vom Gerät", "PC action from a device"),
            Loc.T($"„{what}“ – ausgelöst von „{name}“.", $"“{what}” – triggered from “{name}”."),
            () => OpenRemote("center"));
    }

    /// <summary>The names of PowerWidget.tsx (powerActions), in the host's language.</summary>
    internal static string PcActionName(string action) => action switch
    {
        "lock" => Loc.T("Sperren", "Lock"),
        "sleep" => Loc.T("Energiesparen", "Sleep"),
        "displayoff" => Loc.T("Bildschirme aus", "Displays off"),
        "hibernate" => Loc.T("Ruhezustand", "Hibernate"),
        "logoff" => Loc.T("Abmelden", "Sign out"),
        "restart" => Loc.T("Neu starten", "Restart"),
        "shutdown" => Loc.T("Herunterfahren", "Shut down"),
        _ => action,
    };

    /// <summary>"update.install": once the installer runs, the devices get bye "update" (they reload after the update).
    /// If EmberDeck is still running after <see cref="UpdateTakeover"/>, the update did not happen and the server comes
    /// back.</summary>
    private async Task<object> InstallUpdateAsync(bool automatic)
    {
        var state = await _updates.InstallAsync(automatic, () => _publisher.Snapshot["game"] != null);
        if (state["status"]?.GetValue<string>() == "installing")
        {
            await _remote.StopAsync("update");
            _ = Task.Delay(UpdateTakeover).ContinueWith(_ => Dispatcher.BeginInvoke(() => { if (!_closed) _remote.Restart().Forget("remote-restart"); }), TaskScheduler.Default);
        }
        return state;
    }

    /// <summary>EmberDeck closes: every device gets bye "stopped" (started with the close, so it overlaps the flush). The
    /// stop runs on the thread pool, never on the UI thread.</summary>
    private void BeginRemoteStop() => _remoteStopping ??= _remote.StopAsync("stopped");

    /// <summary>The close waits for the devices' bye without holding the UI thread, at most <see cref="RemoteStopWait"/>.</summary>
    private async Task RemoteStoppedAsync()
    {
        BeginRemoteStop();
        if (_remoteStopping is { } stopping && await Task.WhenAny(stopping, Task.Delay(RemoteStopWait)) != stopping) Log.Info("remote", "stop: not finished in time");
    }

    private static readonly TimeSpan RemoteStopWait = TimeSpan.FromSeconds(2);

    /// <summary>The window is closed (its services go next): the stop is under way; every session is removed now, with
    /// its leases, so nothing reaches a service after it is gone. Nothing here waits.</summary>
    private void EndRemote()
    {
        BeginRemoteStop();
        _remoteHub.RemoveAll();
        _remote.Dispose();
        _remoteNetwork.Dispose();
        _sessionLock.Dispose();
    }
}

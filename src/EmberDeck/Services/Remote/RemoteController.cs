using System.Net.Sockets;
using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>Why the server does not listen (RemoteStatus.reason, commands.ts).</summary>
public static class RemoteReasons
{
    /// <summary>Usage "panel", or switched off (Notaus).</summary>
    public const string Off = "off";
    /// <summary>The network profile is not "Privat" (public, domain or unknown).</summary>
    public const string PublicProfile = "publicProfile";
    /// <summary>The address the server listened on went away or changed.</summary>
    public const string AddressChanged = "addressChanged";
    /// <summary>The firewall rule is missing (or the firewall cannot be read): the server does not bind.</summary>
    public const string NoFirewallRule = "noFirewallRule";
    public const string PortInUse = "portInUse";
    public const string PortReserved = "portReserved";
    /// <summary>No private LAN address on a real adapter (or not the chosen one).</summary>
    public const string NoAddress = "noAddress";
    /// <summary>The server could not start for another reason.</summary>
    public const string NotAvailable = "notAvailable";
    /// <summary>The remote access's VPN listener: no Tailscale adapter is listed or up (RemoteVpnInfo.Reason).</summary>
    public const string NoVpnAdapter = "noVpnAdapter";
    /// <summary>The remote access's VPN listener: the Tailscale adapter is up but has no tailnet address.</summary>
    public const string NoVpnAddress = "noVpnAddress";
}

/// <summary>A change of a paired device from its settings or the pairing ("remote.device.set"): a field that is
/// missing stays as it is. An explicit null for <see cref="LayoutId"/> removes the layout assignment and for
/// <see cref="InterfaceDesign"/> restores the PC design.
/// <see cref="PcActions"/> is the grant "PC-Aktionen" (R42); <see cref="PcControl"/>, <see cref="DiscordControl"/> and
/// <see cref="AgentApprovals"/> are "PC-Steuerung", "Discord bedienen" and "KI-Freigaben" (E10), <see cref="Files"/> and
/// <see cref="PhoneNotices"/> "Dateien an den PC senden" and "Mitteilungen dieses Handys zeigen" (0.36).</summary>
public sealed record RemoteDeviceChange(string Id, string? Name, RemoteTier? Tier, RemoteScopes? Scopes, bool? HaScripts, bool LayoutGiven, string? LayoutId, bool? PcActions = null)
{
    public bool? PcControl { get; init; }
    public bool? DiscordControl { get; init; }
    public bool? AgentApprovals { get; init; }
    public bool? Files { get; init; }
    public bool? PhoneNotices { get; init; }

    // Missing keeps the device choice. An explicit null restores inheritance from the PC.
    public bool DesignGiven { get; init; }
    public string? InterfaceDesign { get; init; }
    // Missing keeps the preference. An explicit null follows the live viewport.
    public bool OrientationGiven { get; init; }
    public string? PreferredOrientation { get; init; }

    /// <summary>The command's arguments, checked: a wrong type or value is an invalid request.</summary>
    public static RemoteDeviceChange Read(JsonNode args)
    {
        var id = Arg.Str(args, "id");
        if (!RemoteDeviceStore.ValidId(id)) throw Arg.Invalid("id");
        var name = Arg.OptStr(args, "name");
        if (name is { Length: > 200 }) throw Arg.Invalid("name");
        var tier = Arg.OptStr(args, "tier") is { } text ? RemoteStatusView.ParseTier(text) ?? throw Arg.Invalid("tier") : (RemoteTier?)null;
        var scopes = Field(args, "scopes") switch
        {
            null => (RemoteScopes?)null,
            JsonArray list when list.Count <= 32 => RemoteStatusView.ParseScopes(list.Select(n => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null)) ?? throw Arg.Invalid("scopes"),
            _ => throw Arg.Invalid("scopes"),
        };
        var haScripts = Field(args, "haScripts") is null ? (bool?)null : Arg.Bool(args, "haScripts");
        var pcActions = Flag(args, "pcActions");
        var layoutGiven = args is JsonObject fields && fields.ContainsKey("layoutId");
        var layoutId = Arg.OptStr(args, "layoutId");
        if (layoutId != null && !(layoutId.Length is > 0 and <= 64 && layoutId.All(c => c is > ' ' and <= '~'))) throw Arg.Invalid("layoutId");
        var design = Arg.OptStr(args, "interfaceDesign");
        if (design != null && RemoteDevice.DesignOrNull(design) == null) throw Arg.Invalid("interfaceDesign");
        var orientation = Arg.OptStr(args, "preferredOrientation");
        if (orientation != null && RemoteDevice.OrientationOrNull(orientation) == null) throw Arg.Invalid("preferredOrientation");
        return new RemoteDeviceChange(id, name, tier, scopes, haScripts, layoutGiven, layoutId, pcActions)
        {
            DesignGiven = args.AsObject().ContainsKey("interfaceDesign"), InterfaceDesign = design,
            OrientationGiven = args.AsObject().ContainsKey("preferredOrientation"), PreferredOrientation = orientation,
            PcControl = Flag(args, "pcControl"), DiscordControl = Flag(args, "discordControl"), AgentApprovals = Flag(args, "agentApprovals"),
            Files = Flag(args, "files"), PhoneNotices = Flag(args, "phoneNotices"),
        };
    }

    /// <summary>An optional flag: missing or null stays as it is, anything but true/false is an invalid request.</summary>
    private static bool? Flag(JsonNode args, string field) => Field(args, field) is null ? null : Arg.Bool(args, field);

    private static JsonNode? Field(JsonNode args, string field) => args is JsonObject fields ? fields[field] : throw Arg.Invalid(field);
}

/// <summary>
/// The phone and tablet display on the PC (E6, E7, E14): starts and stops the local server by the usage, the switch
/// (Notaus) and the network, answers its settings and its window, and changes paired devices. The server runs only
/// with a usage that includes devices, switched on, on a private LAN address of a real adapter (the chosen one or the
/// first one on a private network), on a network Windows calls "Privat", and with the firewall rule in place – it never
/// binds without it (Windows would ask by itself). A network that becomes public or an address that goes away stops it
/// within seconds, with the reason in the status; it starts again by itself once a private address is there again (after
/// standby, for example), but never on a network that is not private. When it comes back on another address, the paired
/// devices do not know it: the status says so (<see cref="RemoteStatus.AddressChangedAt"/>) until the next pairing.
/// Copies with their own data folder get the firewall rule only through the button, under their own name. Start, stop and
/// the network run one after the other on the thread pool; the device changes run on the host's UI thread (RemoteHub).
/// <para>The USB mode (remote.json "usbEnabled", with the same usage and switch) runs beside the LAN listener and on its
/// own: a second listener on 127.0.0.1 of the same port (no firewall rule, no private network needed) and, only once
/// that listener holds the port, the adb side (<see cref="IUsbBridge"/>: adb reverse for each Android device on the
/// cable). It stops with the switch, the usage, an update or the end of EmberDeck – the devices get bye over the cable
/// first, then the rule goes – and restarts with a new port or adb folder. A network change never touches it.</para>
/// No WPF. Split by topic: the Android app over the cable (RemoteController.App.cs), the rights of new devices
/// (RemoteController.Defaults.cs) and a port that is taken (RemoteController.Port.cs) are parts of their own.
/// </summary>
public sealed partial class RemoteController : IDisposable
{
    /// <summary>The same device connecting again within this time raises no new <see cref="Connected"/>.</summary>
    public static readonly TimeSpan ConnectedQuiet = TimeSpan.FromMinutes(10);

    private readonly IRemoteServer? _server;
    private readonly RemoteHub _hub;
    private readonly RemoteDeviceStore _devices;
    private readonly INetworkWatch _network;
    private readonly IFirewallRule _firewall;
    private readonly string _exe;
    private readonly bool _isolated;
    private readonly string _configPath;
    private readonly Func<DateTimeOffset> _now;
    private readonly SemaphoreSlim _turn = new(1, 1);
    private readonly object _gate = new();
    private RemoteConfig _config;
    private string? _reason;
    private bool? _rule;
    private NetworkCategory _category;
    private string? _boundInterface;
    // The address of the last successful start and when the server came back on another one (paired devices know the old).
    private System.Net.IPAddress? _lastAddress;
    private DateTimeOffset? _addressChangedAt;
    private readonly Dictionary<string, DateTimeOffset> _connectedAt = new(StringComparer.Ordinal);
    private PairingOffer? _offer;
    // The window a device used last and what came of it (RemotePairStates): it counts only while no other window was opened.
    private (PairingOffer Offer, string? State)? _used;
    /// <summary>How far the phone said it is, for the window it said it to (<see cref="RemotePairSteps"/>).</summary>
    private (PairingOffer Offer, string Step)? _phoneAt;
    // Stopped for an update or the end of EmberDeck: nothing starts the server again until Restart or a change by hand.
    private volatile bool _halted;
    // The USB mode: makes the adb side for a port and adb folder; the current one (kept while both stay); why its
    // loopback listener does not run.
    private readonly Func<int, AdbChoice?, IUsbBridge>? _usbFactory;
    private IUsbBridge? _usb;
    private string? _usbReason;
    // Google's Android tools on the person's click (AdbDownloader): the running download and its state, and the last
    // time the pairing page was opened on a phone.
    private readonly Func<IProgress<AdbDownloadProgress>, CancellationToken, Task<AdbChoice>>? _download;
    private CancellationTokenSource? _downloading;
    private RemoteAdbDownload? _downloadState;
    /// <summary>SetUsb calls so far: a turn starts the download only for the newest one.</summary>
    private int _usbAsks;
    private RemoteUsbOpened? _opened;
    // The page opened over the cable whose result is still open: until its pairing over the cable arrived, a newer opening,
    // or its cable secret ran out (null: none).
    private OpenWatch? _watch;
    // The last opening's window and device: opened again for the same device while that opening is still "opening" and its
    // cable secret valid, the same address goes out again (a new window would make the page loading on the phone useless);
    // in any other state opening again makes a new window (ReusableOffer).
    private (string Serial, PairingOffer Offer)? _cable;
    // RemotePairing.CableProven is watched from the first opening on (the server is built by then).
    private RemotePairing? _pairingWatched;
    private readonly Func<TimeSpan, CancellationToken, Task> _delay;
    // The automatic diagnosis ("remote.diagnose") and the phones' start reports (RemoteDiagnosis.cs).
    private readonly RemoteDiagnosisRunner _diagnosis;
    private readonly RaiseThrottle _diagnosisRaise;
    private readonly RemotePhoneLog _phone = new();

    /// <summary>How long the USB assistant waits, after Android took the intent, for the app to ask the loopback
    /// listener for the page; then the state is "noResponse" (until a later page or pairing changes it).</summary>
    public static readonly TimeSpan OpenWindow = TimeSpan.FromSeconds(12);

    /// <summary>An opening in the EmberDeck app ("remote.app.open") that nothing answered within this time goes out once
    /// more with the same address, then waits <see cref="OpenWindow"/>: the app restarts its process after a cable gap
    /// before it trusts the cable again and leaves the pairing code of that start unused (L1 round 5, integration B5).</summary>
    public static readonly TimeSpan AppOpenAgainAfter = TimeSpan.FromSeconds(10);

    /// <summary>Opening again while the last opening is still "opening" reuses its window only while its cable secret stays
    /// valid at least this long (the page has to load and pair with it).</summary>
    public static readonly TimeSpan ReuseLeft = TimeSpan.FromSeconds(30);

    /// <summary>One opening of the pairing page over the cable: its serial, its pairing window (number), when its cable
    /// secret runs out, and the end of its wait (cancelled and disposed once, by <see cref="End"/>).</summary>
    private sealed class OpenWatch(string serial, long window, DateTimeOffset expires)
    {
        private readonly CancellationTokenSource _cancel = new();
        private int _ended;
        public string Serial { get; } = serial;
        public long Window { get; } = window;
        public DateTimeOffset Expires { get; } = expires;
        public CancellationToken Token => _cancel.Token;

        public void End()
        {
            if (Interlocked.Exchange(ref _ended, 1) != 0) return;
            _cancel.Cancel();
            _cancel.Dispose();
        }
    }

    /// <param name="server">The local server; null where it cannot run (status "notAvailable").</param>
    /// <param name="exe">This EmberDeck.exe (the firewall rule names it).</param>
    /// <param name="isolated">A copy with its own data folder: its firewall rule is "… (test copy)".</param>
    /// <param name="configPath">remote.json (default: in the data folder).</param>
    /// <param name="usb">Makes the USB mode's adb side for the server's port and the chosen adb folder (AdbBridge);
    /// null: no USB mode.</param>
    /// <param name="download">Loads Google's platform-tools and returns their pin (AdbDownloader.DownloadAsync); null: no
    /// download. Only ever started by the person (the button, or switching the USB mode on by hand with adb missing).</param>
    /// <param name="delay">Waits (tests: a fake clock); default Task.Delay.</param>
    /// <param name="checks">The diagnosis's checks; default <see cref="RemoteChecks.Standard"/>.</param>
    /// <param name="ports">The PC's TCP ports; null: a taken port is only found by the start that fails.</param>
    public RemoteController(IRemoteServer? server, RemoteHub hub, RemoteDeviceStore devices, INetworkWatch network, IFirewallRule firewall,
        string exe, bool isolated, string? configPath = null, Func<DateTimeOffset>? now = null, Func<int, AdbChoice?, IUsbBridge>? usb = null,
        Func<IProgress<AdbDownloadProgress>, CancellationToken, Task<AdbChoice>>? download = null, Func<TimeSpan, CancellationToken, Task>? delay = null,
        IEnumerable<IRemoteCheck>? checks = null, IRemotePorts? ports = null)
    {
        _ports = ports;
        _usbFactory = usb;
        _download = download;
        _delay = delay ?? ((span, token) => Task.Delay(span, token));
        _server = server;
        _hub = hub ?? throw new ArgumentNullException(nameof(hub));
        _devices = devices ?? throw new ArgumentNullException(nameof(devices));
        _network = network ?? throw new ArgumentNullException(nameof(network));
        _firewall = firewall ?? throw new ArgumentNullException(nameof(firewall));
        _exe = exe ?? "";
        _isolated = isolated;
        _configPath = configPath ?? RemoteConfig.DefaultPath;
        _now = now ?? (() => DateTimeOffset.UtcNow);
        _diagnosis = new RemoteDiagnosisRunner(checks ?? RemoteChecks.Standard, _now);
        _diagnosisRaise = new RaiseThrottle(DiagnosisQuiet, Raise);
        _diagnosis.Changed += OnDiagnosisChanged;
        _config = RemoteConfig.Load(_configPath);
        // The first start of this version: every device once to everything (RemoteController.Defaults.cs), before the
        // server, the status or a pairing reads the rights.
        RaiseGrantsOnce();
        // Until Start: off, no server, or none yet (starting).
        _reason = !UsageMode.ServerWanted(_config.Usage, _config.Enabled) ? RemoteReasons.Off : server == null ? RemoteReasons.NotAvailable : null;
        _network.Changed += OnNetworkChanged;
        // A signed-in phone's "diag" frames (RemoteSession → hub), the same hub the server adds its sessions to.
        _hub.PhoneReported += PhoneReported;
        _hub.ScreenLearned += KeepScreen;
        _hub.Changed += CheckAppAddress;
        if (_server != null)
        {
            _server.SessionOpened += OnSessionOpened;
            _server.Refused += OnRefused;
            _server.DocumentServed += OnDocumentServed;
        }
    }

    /// <summary>Something the status shows changed (any thread).</summary>
    public event Action? Changed;

    /// <summary>A device signed in: its id (the host's log shows its beginning, RemoteTrail). Any thread.</summary>
    public event Action<string>? Connected;

    /// <summary>The saved configuration as it applies now.</summary>
    public RemoteConfig Config { get { lock (_gate) return _config; } }

    public bool Listening => _server?.Listening == true;

    /* ---------------- start and stop ---------------- */

    /// <summary>EmberDeck started: the server starts if the usage, the switch and the network allow it. A one-time raise
    /// of the rights that could not finish when the controller was built is tried again first, and the notice about a
    /// raise goes out once (<see cref="GrantsRaised"/>).</summary>
    public Task Start() => Turn(() =>
    {
        _halted = false;
        GrantsStarted();
        return Reconcile(starting: true);
    });

    /// <summary>The usage changes ("remote.usage"), saved in remote.json. Choosing phones and tablets after the panel alone
    /// is the wish to use them: the server is switched on with it (between "devices" and "both" the switch stays as it is).
    /// "panel" stops the server; paired devices stay (paused), with their layouts.</summary>
    public Task ApplyUsage(RemoteUsage usage) => Turn(() =>
    {
        var config = Config;
        var switchOn = config.Usage == RemoteUsage.Panel && usage != RemoteUsage.Panel;
        Save(config with { Usage = usage, Enabled = switchOn || config.Enabled });
        _halted = false;
        return Reconcile(starting: true);
    });

    /// <summary>"Handy &amp; Tablet" on or off (settings switch, notification area): off is the emergency stop.</summary>
    public Task SetEnabled(bool enabled) => Turn(() =>
    {
        Save(Config with { Enabled = enabled });
        _halted = false;
        return Reconcile(starting: true);
    });

    /// <summary>Stops the server (if it runs) and starts it again under the current conditions.</summary>
    public Task Restart() => Turn(async () =>
    {
        _halted = false;
        await StopServer("stopped", null).ConfigureAwait(false);
        await StopVpn("stopped", null).ConfigureAwait(false);
        await Reconcile(starting: true).ConfigureAwait(false);
    });

    /// <summary>"remote.configure": port, adapter (<paramref name="interfaceGiven"/>; null id = choose automatically),
    /// "Mit Windows starten (unsichtbar im Infobereich)" and the switch. A new port or adapter restarts a running server. A port
    /// given here was typed by the person: EmberDeck never replaces it by itself.</summary>
    public Task Configure(int? port, bool interfaceGiven, string? interfaceId, bool? startHidden, bool? enabled) => Turn(async () =>
    {
        var before = Config;
        var typed = port is { } wish && wish != before.Port;
        var next = before with
        {
            Port = port ?? before.Port,
            PortChosen = typed || before.PortChosen,
            InterfaceId = interfaceGiven ? interfaceId : before.InterfaceId,
            StartHidden = startHidden ?? before.StartHidden,
            Enabled = enabled ?? before.Enabled,
        };
        Save(next);
        var moved = typed || next.InterfaceId != before.InterfaceId;
        if (typed)
        {
            await LeavePort().ConfigureAwait(false);
            _portSaid = true; // the person waits for the answer
        }
        else if (moved && Listening) await StopServer("stopped", null).ConfigureAwait(false);
        if (moved || next.Enabled != before.Enabled) { _halted = false; await Reconcile(starting: next.Enabled != before.Enabled).ConfigureAwait(false); }
        else Raise();
    });

    /// <summary>EmberDeck ends ("stopped") or installs an update ("update"): every device gets bye with the reason, the
    /// server stops (both listeners, adb's rules go), and nothing starts it again until <see cref="Restart"/> (an update
    /// that did not happen).</summary>
    public Task StopAsync(string reason) => Turn(async () =>
    {
        _halted = true;
        SwitchedOff(RemoteListeners.All);
        _network.Watch(false);
        // The USB mode first: adb's rules must be gone before EmberDeck ends (the close waits only a moment for this turn).
        await StopUsb(reason).ConfigureAwait(false);
        // The Wi-Fi before the remote access: whoever is at home has had its bye when the VPN listener stops, and keeps the way
        // on the road.
        await StopServer(reason, RemoteReasons.Off).ConfigureAwait(false);
        await StopVpn(reason, RemoteReasons.Off).ConfigureAwait(false);
        Raise();
    });

    /// <summary>Starts or stops so every listener (LAN, USB, the remote access's VPN) runs exactly when it should, on another port
    /// if the home network cannot have this one and nobody knows it yet. Inside a turn.</summary>
    /// <param name="starting">The server starts or is switched on: the usual port is preferred again.</param>
    private async Task Reconcile(bool starting = false)
    {
        try
        {
            if (starting) await PreferUsualPort().ConfigureAwait(false);
            await StartWays().ConfigureAwait(false);
            if (HomeBlocked && PortUnknown && FreePort() is { } free && await TryMoveTo(free).ConfigureAwait(false))
                await StartWays().ConfigureAwait(false);
        }
        finally { PortChecked(); }
    }

    private async Task StartWays()
    {
        _portTakenAt.Clear();
        SayVpnWanted();
        await ReconcileLan().ConfigureAwait(false);
        // Before the USB mode, whose adb may take its time: switched off, a page at home would change to the VPN meanwhile.
        await ReconcileVpn().ConfigureAwait(false);
        await ReconcileUsb().ConfigureAwait(false);
    }

    /// <summary>The LAN listener. Inside a turn.</summary>
    private async Task ReconcileLan()
    {
        var config = Config;
        var wanted = UsageMode.ServerWanted(config.Usage, config.Enabled) && !_halted;
        _network.Watch(wanted);
        if (!wanted)
        {
            await StopServer("stopped", RemoteReasons.Off).ConfigureAwait(false);
            return;
        }
        if (_server == null)
        {
            Set(RemoteReasons.NotAvailable);
            return;
        }
        if (_server.Listening) { Raise(); return; }
        await StartServer(null).ConfigureAwait(false);
    }

    /// <summary>The LAN address the server takes, and what Windows calls its network; no address: none.</summary>
    private ((string Id, string Name, System.Net.IPAddress Address) Lan, NetworkCategory Category) PickLan(RemoteConfig config)
    {
        var lan = _network.LanAddresses();
        if (config.InterfaceId is { } id)
        {
            var chosen = lan.FirstOrDefault(a => a.Id == id);
            return (chosen, chosen.Address is null ? NetworkCategory.Unknown : _network.CategoryFor(chosen.Address));
        }
        // Chosen automatically: the first address on a private network (a public one beside it is never used), else
        // the first, to say why.
        var rated = lan.Select(a => (Lan: a, Category: _network.CategoryFor(a.Address))).ToList();
        var pick = rated.FindIndex(a => a.Category == NetworkCategory.Private);
        if (pick < 0 && rated.Count > 0) pick = 0;
        return pick >= 0 ? rated[pick] : (default, NetworkCategory.Unknown);
    }

    /// <summary>Chooses the address, checks the profile, the port and the firewall rule, then starts. <paramref name="noAddress"/>:
    /// the reason when there is no address (after an address change it stays "addressChanged").</summary>
    private async Task StartServer(string? noAddress)
    {
        var config = Config;
        var (chosen, category) = PickLan(config);
        if (chosen.Address is null)
        {
            Set(noAddress ?? RemoteReasons.NoAddress, NetworkCategory.Unknown);
            return;
        }
        if (category != NetworkCategory.Private)
        {
            Set(RemoteReasons.PublicProfile, category);
            return;
        }
        // The port before the rule, which names it: nobody is asked to allow one EmberDeck cannot have.
        var taken = PortTaken(chosen.Address, config.Port);
        var rule = taken == null ? _firewall.Check(config.Port, _exe) : null;
        lock (_gate) _rule = rule;
        if (taken != null)
        {
            Set(taken, category);
            return;
        }
        if (rule != true)
        {
            Set(RemoteReasons.NoFirewallRule, category);
            return;
        }
        RemoteStartResult result;
        try { result = await _server!.StartAsync(new RemoteBinding(chosen.Address, config.Port, false)).ConfigureAwait(false); }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Error("remote-start", ex);
            Set(RemoteReasons.NotAvailable, category);
            return;
        }
        if (result == RemoteStartResult.Ok)
        {
            lock (_gate)
            {
                _boundInterface = chosen.Id;
                // Back on another address than last time: the paired devices still look for the old one. The same
                // address (after standby) changes nothing.
                if (_lastAddress != null && !_lastAddress.Equals(chosen.Address)) _addressChangedAt = _now();
                _lastAddress = chosen.Address;
            }
        }
        else Log.Info("remote", "start: " + result);
        Set(result switch
        {
            RemoteStartResult.Ok => null,
            RemoteStartResult.PortInUse => RemoteReasons.PortInUse,
            RemoteStartResult.PortReserved => RemoteReasons.PortReserved,
            RemoteStartResult.NoFirewallRule => RemoteReasons.NoFirewallRule,
            _ => RemoteReasons.PublicProfile,
        }, category);
        // The Wi-Fi way is there (again): an app on the cable gets its address.
        if (result == RemoteStartResult.Ok) CheckAppAddress();
    }

    /// <summary>Stops a running LAN listener (bye with <paramref name="bye"/>: "update" or "stopped") and ends an open
    /// pairing window unless the USB mode's or the remote access's listener runs on. Inside a turn.</summary>
    private async Task StopServer(string bye, string? reason, NetworkCategory? category = null)
    {
        var usbRuns = _server?.LoopbackBinding != null || _server?.VpnBinding != null;
        if (_server?.Listening == true)
        {
            if (!usbRuns) _server.Pairing.Cancel();
            try { await _server.StopAsync(bye).ConfigureAwait(false); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-stop", ex); }
        }
        lock (_gate)
        {
            if (!usbRuns) _offer = null;
            _boundInterface = null;
        }
        Set(reason, category);
    }

    /* ---------------- USB mode ---------------- */

    /// <summary>"remote.usb": the USB mode on or off (remote.json). It runs with a usage that includes devices and the
    /// switch on, whatever the network and the firewall rule say. A change by hand like the switch. Switching it on by hand is
    /// also the person's consent to load the Android tools when none are found (R37): the download starts then (never
    /// because the USB mode is on by default), and switching it off cancels a running one. Only the newest switch decides: "on, off" in quick succession loads
    /// nothing, and a download never starts while the switch is off.</summary>
    public async Task SetUsb(bool enabled)
    {
        int ask = Interlocked.Increment(ref _usbAsks);
        // Switching off withdraws the consent at once, before waiting for a turn that may still run.
        if (!enabled) CancelDownload();
        await Turn(async () =>
        {
            Save(Config with { UsbEnabled = enabled });
            _halted = false;
            // A retry ("remote.adb.download") that started before the switch was saved ends here as well.
            if (!enabled) CancelDownload();
            await Reconcile().ConfigureAwait(false);
            if (enabled && ask == Volatile.Read(ref _usbAsks) && AdbMissing()) StartDownload();
        }).ConfigureAwait(false);
    }

    /// <summary>No usable adb was found (looked up now, without starting it).</summary>
    private bool AdbMissing()
    {
        IUsbBridge? bridge;
        lock (_gate) bridge = _usb;
        if (bridge == null) return false;
        if (bridge.Status.Adb == "unknown")
        {
            try { bridge.Check(); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Info("remote", "adb check: " + ex.GetType().Name); }
        }
        return bridge.Status.Adb == "missing";
    }

    /// <summary>"remote.adb.download": explicitly requests Google's platform-tools when USB is on by default,
    /// or loads them again after a failure or a conflict with a newer adb server. Never while one runs, and never while
    /// the USB switch is off. Starting with USB allowed by default does not request a download.</summary>
    public void StartDownload()
    {
        if (_download == null) throw new InvalidOperationException("Das Android-Werkzeug lässt sich hier nicht laden.");
        CancellationTokenSource cancel;
        lock (_gate)
        {
            if (!_config.UsbEnabled) { Log.Info("remote-usb", "adb download: usb off"); return; }
            if (_downloading != null) return;
            cancel = _downloading = new CancellationTokenSource();
            _downloadState = new RemoteAdbDownload("running", 0, 0, null);
        }
        Raise();
        DownloadAsync(cancel).Forget("remote-adb-download");
    }

    private async Task DownloadAsync(CancellationTokenSource cancel)
    {
        long shown = -1;
        var progress = new Progress(p =>
        {
            lock (_gate)
            {
                if (_downloading != cancel) return;
                _downloadState = new RemoteAdbDownload("running", p.Done, p.Total, null);
            }
            // At most about fifty updates for the whole archive.
            if (p.Total > 0 && p.Done - shown < p.Total / 50 && p.Done < p.Total) return;
            shown = p.Done;
            Raise();
        });
        try
        {
            // Asked again right before the first request goes out: switched off meanwhile, nothing is loaded.
            bool allowed;
            lock (_gate) allowed = _config.UsbEnabled && _downloading == cancel && !cancel.IsCancellationRequested;
            if (!allowed) { lock (_gate) _downloadState = null; return; }
            var choice = await _download!(progress, cancel.Token).ConfigureAwait(false);
            lock (_gate) _downloadState = new RemoteAdbDownload("done", 0, 0, null);
            Log.Info("remote-usb", "adb download: done");
            await SetAdb(choice).ConfigureAwait(false);
        }
        catch (AdbDownloadException ex)
        {
            Log.Info("remote-usb", "adb download: " + ex.Code);
            lock (_gate) _downloadState = ex.Code == "cancelled" ? null : new RemoteAdbDownload("failed", 0, 0, ex.Code);
        }
        catch (OperationCanceledException) when (cancel.IsCancellationRequested)
        {
            lock (_gate) _downloadState = null;
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Error("remote-adb-download", ex);
            lock (_gate) _downloadState = new RemoteAdbDownload("failed", 0, 0, "failed");
        }
        finally
        {
            lock (_gate) { if (_downloading == cancel) _downloading = null; }
            cancel.Dispose();
            Raise();
        }
    }

    /// <summary>"remote.adb.cancel": ends a running download (nothing stays behind).</summary>
    public void CancelDownload()
    {
        CancellationTokenSource? running;
        lock (_gate) running = _downloading;
        try { running?.Cancel(); }
        catch (ObjectDisposedException) { /* finished meanwhile */ }
    }

    /// <summary>Progress reported on the thread that reports it (no synchronisation context needed).</summary>
    private sealed class Progress(Action<AdbDownloadProgress> report) : IProgress<AdbDownloadProgress>
    {
        public void Report(AdbDownloadProgress value) => report(value);
    }

    /// <summary>The opening of "remote.app.open" (<see cref="OpenApp"/>): opens a pairing window with a one-time secret for
    /// the cable (RemotePairing, valid 120 s, once, loopback only) and lets adb start the EmberDeck app on the device with
    /// this serial with http://127.0.0.1:&lt;port&gt;/#pair=…; the pairing is then confirmed on the PC as always. "am start"
    /// ending with 0 proves nothing: the state is "opening" until the loopback listener serves the page ("loaded") or refuses
    /// it ("refused" with its code), and "noResponse" when no request came within <see cref="OpenWindow"/> – then the adb
    /// rule is read back and set again. Only the pairing over the cable with exactly this opening's one-time secret proves
    /// that this phone got there ("confirmed", <see cref="RemotePairing.CableProven"/>); a page served on the loopback
    /// listener alone is "loaded" (it may be a second phone on the cable reloading, or a page on the PC). Until the cable
    /// secret runs out (120 s) a late page, refusal or pairing still changes "noResponse" (or "refused"). "failed": Android
    /// did not take the intent, or adb failed. The wait is armed before adb is called (the app may ask before "am start"
    /// returns). Opened again for the same device while it is still "opening" and the window's cable secret stays valid
    /// (<see cref="ReuseLeft"/>), the same address goes out again: a new window would turn away the page that may be loading
    /// on the phone right now. In every other state it gets a new window (<see cref="ReusableOffer"/>).</summary>
    private async Task<RemoteStatus> OpenOverCable(string serial)
    {
        ArgumentNullException.ThrowIfNull(serial);
        // A pairing while the one-time raise is pending could be lifted by it later (RemoteController.Defaults.cs).
        RequireRaised();
        IUsbBridge? bridge;
        lock (_gate) bridge = _usb;
        var loopback = _server?.LoopbackBinding;
        if (_server is null || loopback is null || bridge is not { Running: true })
            throw new InvalidOperationException("Per USB ist gerade nichts bereit. Den Grund zeigt der Abschnitt „Per USB (Android)“.");
        // Ready and forwarded: EmberDeck's own rule stands for exactly this device (else its 127.0.0.1 may be another app's).
        var device = bridge.Status.Devices.FirstOrDefault(d => d.Serial == serial && d.State == "device" && d.Reversed)
            ?? throw new InvalidOperationException("Dieses Gerät ist gerade nicht per USB bereit.");
        var pairing = _server.Pairing;
        lock (_gate)
        {
            if (_pairingWatched != pairing)
            {
                if (_pairingWatched != null) _pairingWatched.CableProven -= OnCableProven;
                pairing.CableProven += OnCableProven;
                _pairingWatched = pairing;
            }
        }
        PairingOffer offer;
        OpenWatch watch;
        OpenWatch? before;
        lock (_gate)
        {
            // Reuse or a new window, and the state that names it, in one step: two openings at once never leave the
            // status, the watch and the open window apart. RemotePairing takes only its own lock and raises CableProven outside it: the order _gate → pairing never turns round.
            var now = _now();
            offer = ReusableOffer(serial, pairing, now) ?? pairing.Start(now, cable: true, cableName: device.Model, cableVia: RemotePairVia.App);
            watch = new OpenWatch(serial, offer.Window, offer.Expires);
            _offer = offer;
            _cable = (serial, offer);
            _addressChangedAt = null;
            (before, _watch) = (_watch, watch);
            _opened = new RemoteUsbOpened(serial, true, RemoteUsbOpenStates.Opening);
        }
        before?.End();
        Raise();
        var url = PairUrl(loopback, offer.CableSecretB64!);
        bool opened;
        try { opened = await OpenInApp(bridge, serial, url).ConfigureAwait(false); }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            // Never left on "opening" without a wait.
            Log.Info("remote-usb", "open on device: " + ex.GetType().Name);
            opened = false;
        }
        bool waits;
        lock (_gate)
        {
            // Still this opening: no newer one replaced it, its pairing did not end it.
            waits = _watch == watch;
            if (waits && !opened)
            {
                _watch = null;
                _opened = new RemoteUsbOpened(serial, false, RemoteUsbOpenStates.Failed);
            }
        }
        if (waits && opened) WaitForPage(watch, bridge, () => OpenInApp(bridge, serial, url)).Forget("remote-usb-open");
        else if (waits) watch.End();
        Raise();
        return Status();
    }

    /// <summary>The last opening's window, to open again for the same device (inside <see cref="_gate"/>): only while that
    /// opening is still "opening" – a double click, the page still loading on the phone – and its cable secret stays
    /// valid for <see cref="ReuseLeft"/>. After "noResponse", "refused", "failed" or "loaded" opening again makes a new
    /// window, so a secret that went out before is worth nothing any more (security review N1). Null: a new window.</summary>
    private PairingOffer? ReusableOffer(string serial, RemotePairing pairing, DateTimeOffset now) =>
        _cable is { } kept && kept.Serial == serial
        && _opened is { State: RemoteUsbOpenStates.Opening } opening && opening.Serial == serial
        && pairing.CableValid(kept.Offer.Window, now, ReuseLeft)
            ? kept.Offer
            : null;

    /// <summary>No request for the page within <see cref="OpenWindow"/>: "noResponse", and the adb rule is read back (it
    /// may be gone). An opening that nothing answered within <see cref="AppOpenAgainAfter"/> is sent once more first
    /// (<paramref name="openAgain"/>: same window and address), and the window counts from there. The opening is watched on
    /// until its cable secret runs out; the pairing, a newer opening or the end of EmberDeck ends the wait first.</summary>
    private async Task WaitForPage(OpenWatch watch, IUsbBridge bridge, Func<Task<bool>> openAgain)
    {
        var token = watch.Token;
        try { await _delay(AppOpenAgainAfter, token).ConfigureAwait(false); }
        catch (OperationCanceledException) { return; }
        bool again;
        lock (_gate) again = _watch == watch && _opened?.State == RemoteUsbOpenStates.Opening;
        if (again)
        {
            Log.Info("remote-usb", "open in app: sent again");
            try { await openAgain().ConfigureAwait(false); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Info("remote-usb", "open in app again: " + ex.GetType().Name); }
        }
        try { await _delay(OpenWindow, token).ConfigureAwait(false); }
        catch (OperationCanceledException) { return; }
        bool silent;
        lock (_gate)
        {
            if (_watch != watch) return;
            // Nothing came yet: an interim state (a later page or pairing still counts).
            silent = _opened?.State == RemoteUsbOpenStates.Opening;
            if (silent) _opened = new RemoteUsbOpened(watch.Serial, true, RemoteUsbOpenStates.NoResponse);
        }
        if (silent)
        {
            Log.Info("remote-usb", "open on device: " + RemoteUsbOpenStates.NoResponse);
            try { bridge.VerifySoon(); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Info("remote-usb", "verify: " + ex.GetType().Name); }
            Raise();
        }
        var left = watch.Expires - _now();
        if (left > TimeSpan.Zero)
        {
            try { await _delay(left, token).ConfigureAwait(false); }
            catch (OperationCanceledException) { return; }
        }
        // The cable secret ran out: nothing can prove this opening any more; its state stays as it is.
        lock (_gate)
        {
            if (_watch != watch) return;
            _watch = null;
        }
        watch.End();
    }

    /// <summary>The loopback listener served the page (the request's thread): a page on the cable (or on the PC)
    /// reached EmberDeck – "loaded", not yet proof that it is the phone this opening went to.</summary>
    private void OnDocumentServed(RemoteDocumentServed served)
    {
        if (served.Loopback)
            Answered(RemoteUsbOpenStates.Loaded, null, [RemoteUsbOpenStates.Opening, RemoteUsbOpenStates.NoResponse, RemoteUsbOpenStates.Refused]);
        else if (served.Step is { } step) PhoneAt(step);
    }

    /// <summary>A page that is not paired yet says which screen it shows: kept for the open pairing window, only forwards, so
    /// a window raises the status at most twice, whoever asks and however often.</summary>
    private void PhoneAt(string step)
    {
        if (_server?.Pairing.IsOpen(_now()) != true) return;
        lock (_gate)
        {
            if (_offer is not { } offer) return;
            var known = _phoneAt is { } at && ReferenceEquals(at.Offer, offer) ? at.Step : null;
            if (!RemotePairSteps.Further(step, known)) return;
            _phoneAt = (offer, step);
        }
        Raise();
    }

    /// <summary>The loopback listener refused the page itself (the request's thread); refusals of other paths or of the LAN
    /// listener say nothing about the opening, nor does one after a page went out.</summary>
    private void OnRefused(RemoteRefusal refusal)
    {
        if (refusal.Loopback && refusal.RouteClass == RemoteRouteClasses.Doc)
            Answered(RemoteUsbOpenStates.Refused, refusal.Code, [RemoteUsbOpenStates.Opening, RemoteUsbOpenStates.NoResponse]);
    }

    /// <summary>A pairing over the cable with the secret of window <paramref name="window"/> (the connection's thread): when
    /// it is this opening's, its phone got there – "confirmed", and the wait ends.</summary>
    private void OnCableProven(long window)
    {
        OpenWatch? watch;
        lock (_gate)
        {
            watch = _watch;
            if (watch == null || watch.Window != window) return;
            _watch = null;
            _opened = new RemoteUsbOpened(watch.Serial, true, RemoteUsbOpenStates.Confirmed);
        }
        watch.End();
        Log.Info("remote-usb", "open on device: " + RemoteUsbOpenStates.Confirmed);
        Raise();
    }

    /// <summary>The server's answer to a watched opening (any thread; the status goes to the UI thread through
    /// <see cref="Changed"/>), only from one of the states in <paramref name="from"/>. The opening stays watched (only its
    /// pairing proves it). Logs only the state and the fixed code.</summary>
    private void Answered(string state, string? code, string[] from)
    {
        lock (_gate)
        {
            if (_watch is not { } watch || _opened is not { } now || now.Serial != watch.Serial || !from.Contains(now.State)) return;
            _opened = new RemoteUsbOpened(watch.Serial, true, state, code);
        }
        Log.Info("remote-usb", "open on device: " + state + (code != null ? " " + code : ""));
        Raise();
    }

    /// <summary>"remote.adb.choose": the platform-tools folder the person chose, with its hashes (AdbLocator.Choose); a
    /// running adb side restarts with it.</summary>
    public Task SetAdb(AdbChoice choice)
    {
        ArgumentNullException.ThrowIfNull(choice);
        return Turn(async () =>
        {
            Save(Config with { Adb = choice });
            await StopBridge().ConfigureAwait(false);
            DropBridge();
            await ReconcileUsb().ConfigureAwait(false);
        });
    }

    /// <summary>Starts or stops the USB mode so it runs exactly when it should: the loopback listener first, adb only once
    /// the listener holds the port (never a rule that would bring the phone to another program). Inside a turn.</summary>
    private async Task ReconcileUsb()
    {
        var config = Config;
        var wanted = _usbFactory != null && _server != null && !_halted && config.UsbEnabled && UsageMode.ServerWanted(config.Usage, config.Enabled);
        if (!wanted)
        {
            await StopUsb("stopped").ConfigureAwait(false);
            lock (_gate) _usbReason = null;
            CheckAdb(config);
            Raise();
            return;
        }
        if (_server!.LoopbackBinding == null)
        {
            var reason = PortTaken(System.Net.IPAddress.Loopback, config.Port);
            if (reason == null) try
            {
                var result = await _server.StartLoopbackAsync(config.Port).ConfigureAwait(false);
                reason = result switch
                {
                    RemoteStartResult.Ok => null,
                    RemoteStartResult.PortInUse => RemoteReasons.PortInUse,
                    RemoteStartResult.PortReserved => RemoteReasons.PortReserved,
                    _ => RemoteReasons.NotAvailable,
                };
                if (reason != null) Log.Info("remote", "usb start: " + result);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                Log.Error("remote-usb-start", ex);
                reason = RemoteReasons.NotAvailable;
            }
            lock (_gate) _usbReason = reason;
            if (reason != null)
            {
                await StopBridge().ConfigureAwait(false);
                CheckAdb(config);
                Raise();
                return;
            }
        }
        lock (_gate) _usbReason = null;
        var bridge = Bridge(config);
        if (!bridge.Running) bridge.Start();
        Raise();
    }

    /// <summary>Stops the USB mode: its devices get bye over the cable first (the listener still holds the port), then adb's
    /// rules go, and only then the loopback listener releases the port – so no rule ever points at a free port another
    /// program could take. The pairing window ends when the LAN listener does not run either. Inside a turn.</summary>
    private async Task StopUsb(string bye)
    {
        var loopback = _server?.LoopbackBinding != null;
        if (loopback)
        {
            if (!_server!.Listening && _server.VpnBinding == null)
            {
                _server.Pairing.Cancel();
                lock (_gate) _offer = null;
            }
            try { await _server.ByeLoopbackAsync(bye).ConfigureAwait(false); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-usb-stop", ex); }
        }
        await StopBridge().ConfigureAwait(false);
        if (loopback)
        {
            try { await _server!.StopLoopbackAsync(bye).ConfigureAwait(false); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-usb-stop", ex); }
        }
    }

    private async Task StopBridge()
    {
        IUsbBridge? bridge;
        lock (_gate) bridge = _usb;
        if (bridge is not { Running: true }) return;
        try { await bridge.StopAsync().ConfigureAwait(false); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-usb-stop", ex); }
    }

    /// <summary>The adb side for the current port and adb folder (made on first use; a new port or folder drops it).</summary>
    private IUsbBridge Bridge(RemoteConfig config)
    {
        IUsbBridge bridge;
        lock (_gate)
        {
            if (_usb != null) return _usb;
            bridge = _usb = _usbFactory!(config.Port, config.Adb);
        }
        ConfigureApp(bridge, config);
        bridge.Changed += Raise;
        return bridge;
    }

    /// <summary>Forgets the (stopped) adb side, so the next one uses the new port or adb folder.</summary>
    private void DropBridge()
    {
        IUsbBridge? old;
        lock (_gate) (old, _usb) = (_usb, null);
        if (old != null) old.Changed -= Raise;
    }

    /// <summary>While the USB mode does not run: whether adb is there (the settings say so before it is switched on).</summary>
    private void CheckAdb(RemoteConfig config)
    {
        if (_usbFactory == null || _server == null || config.Usage == RemoteUsage.Panel) return;
        try { Bridge(config).Check(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Info("remote", "adb check: " + ex.GetType().Name); }
    }

    /* ---------------- network ---------------- */

    private void OnNetworkChanged() => NetworkChanged().Forget("remote-network");

    /// <summary>An address or a network profile changed: a running server whose address went away or changed, or whose
    /// network is no longer private, stops with the reason; a server that waits starts once the conditions hold
    /// (never on a network that is not private). The remote access's VPN listener follows the Tailscale adapter's address
    /// the same way (<see cref="ReconcileVpn"/>).</summary>
    internal Task NetworkChanged() => Turn(async () =>
    {
        var config = Config;
        if (_halted || _server == null || !UsageMode.ServerWanted(config.Usage, config.Enabled)) return;
        await LanNetworkChanged().ConfigureAwait(false);
        await VpnAlone().ConfigureAwait(false);
    });

    /// <summary>The LAN listener's part of <see cref="NetworkChanged"/>. Inside a turn.</summary>
    private async Task LanNetworkChanged()
    {
        if (_server!.Listening)
        {
            if (_server.Binding is not { } binding) return;
            string? bound;
            lock (_gate) bound = _boundInterface;
            var lan = _network.LanAddresses();
            if (!lan.Any(a => a.Id == bound && a.Address.Equals(binding.Address)))
            {
                Log.Info("remote", "stop: address changed");
                await StopServer("stopped", RemoteReasons.AddressChanged).ConfigureAwait(false);
                await StartServer(RemoteReasons.AddressChanged).ConfigureAwait(false);
                return;
            }
            var category = _network.CategoryFor(binding.Address);
            if (category != NetworkCategory.Private)
            {
                Log.Info("remote", "stop: network not private");
                await StopServer("stopped", RemoteReasons.PublicProfile, category).ConfigureAwait(false);
                // Chosen automatically, another adapter may still be on a private network; else the reason stays.
                await StartServer(null).ConfigureAwait(false);
            }
            return;
        }
        string? reason;
        lock (_gate) reason = _reason;
        await StartServer(reason == RemoteReasons.AddressChanged ? reason : null).ConfigureAwait(false);
    }

    /* ---------------- firewall ---------------- */

    /// <summary>"Freigeben": adds the firewall rule (Windows asks first) and starts the server when it may run.</summary>
    public async Task AddFirewallRule()
    {
        var config = Config;
        string? reason;
        lock (_gate) reason = _reason;
        RequirePort(reason);
        // Not on the caller's thread: starting an elevated process waits for the Windows confirmation.
        var added = await Task.Run(() => _firewall.AddAsync(config.Port, _exe, _isolated));
        await Turn(async () =>
        {
            lock (_gate) _rule = _firewall.Check(Config.Port, _exe);
            if (added) await Reconcile().ConfigureAwait(false);
            else Raise();
        });
    }

    /// <summary>Removes this copy's firewall rule (Windows asks first); a running server stops.</summary>
    public async Task RemoveFirewallRule()
    {
        var config = Config;
        await Task.Run(() => _firewall.RemoveAsync(config.Port, _exe, _isolated));
        await Turn(async () =>
        {
            var rule = _firewall.Check(Config.Port, _exe);
            lock (_gate) _rule = rule;
            if (rule != true) SwitchedOff(RemoteListeners.Lan);
            if (rule != true && Listening) await StopServer("stopped", RemoteReasons.NoFirewallRule).ConfigureAwait(false);
            else Raise();
        });
    }

    /* ---------------- pairing ---------------- */

    /// <summary>Opens the pairing window of the running server ("remote.pair.start"), on the LAN or, without it, over the
    /// cable (USB mode); the status then carries it.</summary>
    public RemoteStatus StartPairing()
    {
        if (_server is null || (!_server.Listening && _server.LoopbackBinding == null && _server.VpnBinding == null))
            throw new InvalidOperationException("Handy & Tablet ist gerade nicht bereit. Den Grund zeigt der Status unter Einstellungen → Handy & Tablet.");
        // A pairing while the one-time raise is pending could be lifted by it later (RemoteController.Defaults.cs).
        RequireRaised();
        // Over the network the code is for an iPhone or iPad: its camera reads it first, and its Home Screen app photographs it
        // once more after the page was added there. Only over the cable it stays short.
        var offer = _server.Pairing.Start(_now(), qrAsLongAsCode: _server.Listening || _server.VpnBinding != null);
        lock (_gate)
        {
            _offer = offer;
            _addressChangedAt = null; // pairing again is the answer to a new address
        }
        Raise();
        return Status();
    }

    /// <summary>How long after an allowed pairing the status waits for the server to store the device.</summary>
    internal static readonly TimeSpan StoreWait = TimeSpan.FromSeconds(3);

    /// <summary>A device's proof was right and the PC asks now (the server's confirm hook): the status says so at once, and at
    /// once what came of it, so the pairing dialog never waits for a question that was declined. <paramref name="ask"/> is the
    /// host's own window; its answer goes back to the server as it is.</summary>
    public async Task<PairDecision?> AskPairing(PairRequest request, Func<Task<PairDecision?>> ask)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(ask);
        PairingOffer? offer;
        lock (_gate) offer = _offer;
        Used(offer, RemotePairStates.Asking);
        PairDecision? decision = null;
        var state = RemotePairStates.Ended;
        try
        {
            decision = await ask().ConfigureAwait(false);
            if (!request.Cancelled.IsCancellationRequested) state = RemotePairStates.Declined;
            return decision;
        }
        finally
        {
            if (decision != null) PairingConfirmed();
            else Used(offer, state);
        }
    }

    /// <summary>What became of the device that used the window of <paramref name="offer"/> (null: it is stored). Nobody waits
    /// for it any more once another window was opened or this one was ended.</summary>
    private void Used(PairingOffer? offer, string? state)
    {
        lock (_gate)
            if (offer != null && ReferenceEquals(_offer, offer)) _used = (offer, state);
        Raise();
    }

    /// <summary>The person allowed a pairing (RemotePairPrompt): a hint about a new address is answered. The server stores
    /// the device only after this answer, so the status goes out again once the device list has it (or after
    /// <see cref="StoreWait"/>, when the server did not store it).</summary>
    public void PairingConfirmed()
    {
        PairingOffer? offer;
        lock (_gate) (offer, _addressChangedAt) = (_offer, null);
        var known = DeviceIds();
        Raise();
        RaiseWhenStoredAsync(known, offer).Forget("remote-paired");
    }

    private async Task RaiseWhenStoredAsync(HashSet<string> known, PairingOffer? offer)
    {
        var waited = TimeSpan.Zero;
        var step = TimeSpan.FromMilliseconds(100);
        var stored = false;
        while (!stored && waited < StoreWait)
        {
            await Task.Delay(step).ConfigureAwait(false);
            waited += step;
            stored = DeviceIds().Any(id => !known.Contains(id));
        }
        Used(offer, stored ? null : RemotePairStates.Ended);
    }

    /// <summary>The ids of the paired devices; none while the list cannot be read.</summary>
    private HashSet<string> DeviceIds()
    {
        try { return _devices.All.Select(d => d.Id).ToHashSet(StringComparer.Ordinal); }
        catch (InvalidOperationException) { return []; }
    }

    /// <summary>Ends the pairing window ("remote.pair.cancel").</summary>
    public void CancelPairing()
    {
        // A server that does not listen has no open window (stopping closed it).
        if (_server is { } server && (server.Listening || server.LoopbackBinding != null || server.VpnBinding != null)) server.Pairing.Cancel();
        lock (_gate) _offer = null;
        Raise();
    }

    /// <summary>The address a phone opens: the server's address and port, the QR secret in the fragment (never sent to
    /// the server). Over the cable (loopback) the phone opens its own 127.0.0.1, which adb reverse brings to the PC – the
    /// literal, never the name "localhost" (ruling R44: the rule listens on the phone's 127.0.0.1 only, and a browser may
    /// resolve "localhost" to ::1 first, where another app on the phone could listen).</summary>
    internal static string PairUrl(RemoteBinding binding, string secret)
    {
        var host = binding.Loopback ? "127.0.0.1"
            : binding.Address.AddressFamily == AddressFamily.InterNetworkV6 ? "[" + binding.Address + "]" : binding.Address.ToString();
        return "http://" + host + ":" + binding.Port.ToString(System.Globalization.CultureInfo.InvariantCulture) + "/#pair=" + secret;
    }

    /* ---------------- devices (UI thread) ---------------- */

    /// <summary>
    /// Changes a paired device ("remote.device.set"). Its live sessions never keep old rights: when its tier, data areas,
    /// any right of its own (RemoteDeviceStore.SameRights) or name change, they are closed at once (they hold no lease any
    /// more and run no further command) and the device signs in again with the stored record within about a second (its
    /// ready frame names the new rights, so its refusals point the right way, R43); a new layout or design alone reaches them
    /// directly (RemoteHub.Reassign). The grants of their own (Home Assistant scripts, PC actions, PC control, Discord,
    /// AI approvals, files, a phone's notifications) need "Bedienen": back to "Nur ansehen" they are switched off for good, so a later "Bedienen" never
    /// brings them back without a new choice.
    /// </summary>
    public void SetDevice(RemoteDeviceChange change)
    {
        ArgumentNullException.ThrowIfNull(change);
        // A change while the one-time raise is pending would be lifted by it on a later start (RemoteController.Defaults.cs).
        RequireRaised();
        var old = _devices.Find(change.Id) ?? throw NotPaired();
        var tier = change.Tier ?? old.Tier;
        var grants = RemoteDeviceStore.GrantsApply(tier);
        var next = old with
        {
            Name = change.Name ?? old.Name,
            Tier = tier,
            Scopes = change.Scopes ?? old.Scopes,
            HaScripts = grants && (change.HaScripts ?? old.HaScripts),
            PcActions = grants && (change.PcActions ?? old.PcActions),
            PcControl = grants && (change.PcControl ?? old.PcControl),
            DiscordControl = grants && (change.DiscordControl ?? old.DiscordControl),
            AgentApprovals = grants && (change.AgentApprovals ?? old.AgentApprovals),
            Files = grants && (change.Files ?? old.Files),
            PhoneNotices = grants && (change.PhoneNotices ?? old.PhoneNotices),
            LayoutId = change.LayoutGiven ? change.LayoutId : old.LayoutId,
            InterfaceDesign = change.DesignGiven ? change.InterfaceDesign : old.InterfaceDesign,
            PreferredOrientation = change.OrientationGiven ? change.PreferredOrientation : old.PreferredOrientation,
        };
        if (!_devices.Update(next)) throw NotPaired();
        var stored = _devices.Find(change.Id) ?? next;
        var signInAgain = stored.Name != old.Name || !RemoteDeviceStore.SameRights(stored, old);
        if (signInAgain)
            foreach (var session in _hub.Sessions.Where(s => s.Device.Id == change.Id).ToList()) _hub.Remove(session);
        else if (stored.LayoutId != old.LayoutId || stored.InterfaceDesign != old.InterfaceDesign)
            _hub.Reassign(change.Id, stored.LayoutId, stored.InterfaceDesign);
        Raise();
    }

    /// <summary>"Identifizieren": the device shows its name large for a few seconds.</summary>
    public void Identify(string id)
    {
        if (!_hub.Identify(id)) throw new InvalidOperationException("Das Gerät ist gerade nicht verbunden.");
    }

    /// <summary>Forgets a device ("remote.device.remove"): its key is gone and its live sessions are revoked (bye
    /// "revoked", close 4403).</summary>
    public void RemoveDevice(string id)
    {
        if (!RemoteDeviceStore.ValidId(id)) throw Arg.Invalid("id");
        _devices.Remove(id);
        _hub.Revoke(id);
        _phone.Forget(id);
        Raise();
    }

    /// <summary>Forgets every device and revokes every live session ("remote.device.removeAll").</summary>
    public void RemoveAllDevices()
    {
        _devices.RemoveAll();
        _phone.Clear();
        foreach (var id in _hub.Sessions.Select(s => s.Device.Id).Distinct(StringComparer.Ordinal).ToList()) _hub.Revoke(id);
        // A revocation is never refused; with the list empty a pending one-time raise can finish now, so a pairing after
        // it is not lifted on a later start.
        TryRaisePending();
        Raise();
    }

    private static InvalidOperationException NotPaired() => new("Dieses Gerät ist nicht mehr gekoppelt.");

    /* ---------------- diagnosis ---------------- */

    /// <summary>"remote.diagnose": with <paramref name="run"/> the checks start (RemoteDiagnosisRunner, on the thread pool;
    /// a run under way is not started twice); the status comes back at once, its <c>diagnostics</c> shows "running" for
    /// the checks still to come, and every finished check raises <see cref="Changed"/> (the "remote" event).</summary>
    public RemoteStatus Diagnose(bool run)
    {
        if (run) _diagnosis.TryStart(CheckContext);
        return Status();
    }

    /// <summary>The run under way (null: none); tests wait for it.</summary>
    internal Task? DiagnosisRun => _diagnosis.Current;

    /// <summary>A signed-in phone reported its start (RemotePhoneReport.TryRead on its session's "diag" frame, passed on by
    /// the hub's <see cref="RemoteHub.PhoneReported"/>; a device removed meanwhile is ignored). Kept among the newest <see cref="RemotePhoneLog.Capacity"/>, shown in the status. Any thread.</summary>
    public void PhoneReported(RemotePhoneReport report)
    {
        ArgumentNullException.ThrowIfNull(report);
        if (_devices.Find(report.DeviceId) == null) return;
        _phone.Add(report);
        Raise();
    }

    /// <summary>A connected device showed its screen another way (turned, opened): kept with its pairing for the preview. The
    /// status already carries it from the live session, so a list that cannot be written right now costs nothing but the
    /// memory of it. Any thread.</summary>
    private void KeepScreen(RemoteSession session)
    {
        try { _devices.SetScreen(session.Device.Id, session.Viewport); }
        catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException or CryptographicException)
        {
            Log.Info("remote", "screen: " + ex.GetType().Name);
        }
    }

    /// <summary>The phones' reports of devices still paired: a report that was on its way while its device was removed
    /// (looked up before the removal, added after its reports were forgotten) never reaches a check or the status.</summary>
    private RemotePhoneReport[] KnownPhoneReports()
    {
        var reports = _phone.Snapshot();
        if (reports.Count == 0) return [];
        var known = _devices.All.Select(d => d.Id).ToHashSet(StringComparer.Ordinal);
        return [.. reports.Where(r => known.Contains(r.DeviceId))];
    }

    private RemoteCheckContext CheckContext() =>
        new(BaseStatus(), _server?.Refusals, KnownPhoneReports(), _network, _firewall, _exe, _isolated, _now());

    private RemoteDiagnosticsView DiagnosticsView() =>
        new([.. _diagnosis.Results], _diagnosis.Running, _diagnosis.LastRun, RemoteRefusalsView.From(_server?.Refusals), KnownPhoneReports());

    /// <summary>At most one status change per this time for a diagnosis run (its start, each check, its end).</summary>
    internal static readonly TimeSpan DiagnosisQuiet = TimeSpan.FromMilliseconds(100);

    /// <summary>The diagnosis changed (any thread). Each raise has the host build the whole status – with the adapter list –
    /// on its UI thread, and a run changes about fifteen times within moments: the changes go out bundled
    /// (<see cref="RaiseThrottle"/>, review N7).</summary>
    private void OnDiagnosisChanged() => _diagnosisRaise.Signal();

    /* ---------------- status ---------------- */

    /// <summary>The status for the settings and the window of "Handy &amp; Tablet" (commands.ts: RemoteStatus), with the
    /// diagnosis.</summary>
    public RemoteStatus Status() => BaseStatus() with { Diagnostics = DiagnosticsView() };

    /// <summary>The status without the diagnosis (what a check reads).</summary>
    private RemoteStatus BaseStatus()
    {
        RemoteConfig config;
        string? reason;
        bool? rule;
        NetworkCategory category;
        PairingOffer? offer;
        DateTimeOffset? addressChangedAt;
        IUsbBridge? usb;
        string? usbReason;
        RemoteAdbDownload? download;
        RemoteUsbOpened? opened;
        string? pairingState, pairingStep;
        lock (_gate)
        {
            (config, reason, rule, category, offer, addressChangedAt) = (_config, _reason, _rule, _category, _offer, _addressChangedAt);
            (usb, usbReason, download, opened) = (_usb, _usbReason, _downloadState, _opened);
            pairingState = _used is { } used && ReferenceEquals(used.Offer, offer) ? used.State : null;
            pairingStep = _phoneAt is { } at && ReferenceEquals(at.Offer, offer) ? at.Step : null;
        }
        var binding = _server is { Listening: true } server ? server.Binding : null;
        var loopback = _server?.LoopbackBinding;
        var vpn = _server?.VpnBinding;
        // The pairing address on the LAN; over the cable when only the USB mode runs; over the VPN only when the remote access
        // runs alone (no address choice: a device paired at home gets the way on the road from its session, RemoteServer.VpnFrame).
        var pairAt = binding ?? loopback;
        var pairing = offer != null && (pairAt ?? vpn) != null && _server!.Pairing.IsOpen(_now())
            ? new RemotePairingInfo(pairAt != null ? PairUrl(pairAt, offer.QrSecretB64) : VpnPairUrl(vpn!, offer.QrSecretB64), offer.ManualCode, offer.Expires, offer.ManualExpires)
            : null;
        var sessions = _hub.Sessions;
        var lan = binding != null ? AndroidApp.LanFor(binding) : null;
        var devices = _devices.All.Select(d =>
        {
            var client = ClientOf(d);
            var own = sessions.Where(s => s.Device.Id == d.Id).ToList();
            // A rotation updates the live session, not the pairing file. Prefer the foreground session during handover.
            var live = own.Where(s => s.Viewport != null).MaxBy(s => (s.Visible, s.ConnectedAt));
            return RemoteStatusView.Info(d, own.Count > 0, own.Any(s => s.Secure)) with
            {
                LastClient = client,
                AppOutdated = ShippedApp is { VersionName: { } shipped } && AndroidApp.Older(RemoteDiagnostics.ClientVersions(client)?.Version, shipped),
                AppAddressOld = AddressOld(d, client, lan),
                Viewport = live?.Viewport ?? d.LastViewport,
            };
        }).ToArray();
        var interfaces = _network.LanAddresses().Select(a => new RemoteInterfaceInfo(a.Id, a.Name, a.Address.ToString())).ToArray();
        return new RemoteStatus(RemoteConfig.UsageText(config.Usage), config.Enabled, binding != null, binding?.Address.ToString(), config.Port,
            config.InterfaceId, binding != null ? null : Said(reason), RemoteStatusView.FirewallText(rule), RemoteStatusView.CategoryText(category), _isolated,
            config.StartHidden, pairing, devices, interfaces, addressChangedAt,
            RemoteUsbInfo.Of(config.UsbEnabled, loopback != null, loopback != null ? null : Said(usbReason), usb?.Status ?? UsbStatus.Unknown, download, opened))
        {
            AppAutoUpdate = config.AppAutoUpdate,
            PairingState = pairingState,
            PairingStep = pairing != null ? pairingStep : null,
            GrantsRaised = RaisedNotice(config),
            PortHolder = _portHolder,
            Vpn = VpnStatus(config),
        };
    }

    /// <summary>"port": a whole number within 1024–65535, checked before it is cast (null when not given).</summary>
    public static int? ParsePort(JsonNode args) =>
        Arg.OptNumber(args, "port") is not { } port ? null
        : double.IsInteger(port) && port >= RemoteConfig.MinPort && port <= RemoteConfig.MaxPort ? (int)port
        : throw Arg.Invalid("port");

    /* ---------------- helpers ---------------- */

    private void Save(RemoteConfig config)
    {
        config.Save(_configPath);
        lock (_gate)
        {
            var before = RemoteListeners.All.Where(On).ToList();
            _config = config;
            SwitchedOff(before.Where(way => !On(way)));
        }
    }

    private void Set(string? reason, NetworkCategory? category = null)
    {
        lock (_gate)
        {
            _reason = reason;
            if (category is { } known) _category = known;
        }
        Raise();
    }

    private void Raise()
    {
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-changed", ex); }
    }

    /// <summary>A device signed in: one connection event, not again for the same device within
    /// <see cref="ConnectedQuiet"/> (a phone that wakes up every few minutes, a flaky WLAN).</summary>
    private void OnSessionOpened(string deviceId)
    {
        var now = _now();
        lock (_gate)
        {
            if (_connectedAt.TryGetValue(deviceId, out var last) && now - last < ConnectedQuiet && now >= last) return;
            _connectedAt[deviceId] = now;
        }
        try { Connected?.Invoke(deviceId); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-connected", ex); }
    }

    /// <summary>One start, stop or network change at a time, on the thread pool (the firewall and the network are read
    /// through COM and may take a moment).</summary>
    private async Task Turn(Func<Task> body)
    {
        await _turn.WaitAsync().ConfigureAwait(false);
        try { await Task.Run(body).ConfigureAwait(false); }
        finally { _turn.Release(); }
    }

    /// <summary>EmberDeck's window is gone: no more events from here. The adb side is kept (only its events end), so a stop
    /// that was started before (<see cref="StopAsync"/>) and runs on still removes its rules and ends its server.</summary>
    public void Dispose()
    {
        _network.Changed -= OnNetworkChanged;
        _hub.PhoneReported -= PhoneReported;
        _hub.ScreenLearned -= KeepScreen;
        _hub.Changed -= CheckAppAddress;
        _diagnosis.Changed -= OnDiagnosisChanged;
        _diagnosis.Dispose();
        if (_server != null)
        {
            _server.SessionOpened -= OnSessionOpened;
            _server.Refused -= OnRefused;
            _server.DocumentServed -= OnDocumentServed;
        }
        IUsbBridge? bridge;
        OpenWatch? watch;
        RemotePairing? pairing;
        lock (_gate) (bridge, watch, _watch, pairing, _pairingWatched) = (_usb, _watch, null, _pairingWatched, null);
        watch?.End();
        if (pairing != null) pairing.CableProven -= OnCableProven;
        if (bridge != null) bridge.Changed -= Raise;
        // A download that still runs ends with EmberDeck (it leaves nothing behind).
        CancelDownload();
        _portWatch?.Cancel();
        _network.Watch(false);
    }
}

/// <summary>
/// Bundles a burst of changes into few raises: the first change is raised at once, the ones after it within
/// <c>quiet</c> together at the end of that time (on the thread pool), and so on while changes keep coming. The last change
/// is always followed by a raise that comes after it. <see cref="Signal"/> never waits or blocks (any thread).
/// </summary>
internal sealed class RaiseThrottle(TimeSpan quiet, Action raise, TimeProvider? time = null)
{
    private readonly TimeProvider _time = time ?? TimeProvider.System;
    // 0: quiet; 1: raised within the last quiet time; 2: and another change came since.
    private int _state;

    public void Signal()
    {
        while (true)
        {
            var state = Volatile.Read(ref _state);
            if (state == 0)
            {
                if (Interlocked.CompareExchange(ref _state, 1, 0) != 0) continue;
                // The quiet time first: a raise that throws never leaves the throttle closed.
                QuietAsync().Forget("remote-raise");
                raise();
                return;
            }
            if (state == 2 || Interlocked.CompareExchange(ref _state, 2, 1) == 1) return;
        }
    }

    private async Task QuietAsync()
    {
        while (true)
        {
            await Task.Delay(quiet, _time).ConfigureAwait(false);
            // Nothing came since the last raise: quiet again. Else raise once more; the mark is cleared first, so a change
            // during that raise brings another one.
            if (Interlocked.CompareExchange(ref _state, 0, 1) == 1) return;
            Volatile.Write(ref _state, 1);
            try { raise(); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-raise", ex); }
        }
    }
}

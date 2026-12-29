using System.Net;

namespace EmberDeck.Services.Remote;

// The port when it is taken or reserved: another program has it, a second EmberDeck, or Windows keeps it for itself.
//
// Who knows the port: the page an iPhone or iPad put on its Home Screen and every browser (the address is where their key lies),
// the EmberDeck app for Android (another port is another PC for it), the QR code, adb's rule and both firewall rules. So:
//  - No device is paired and the port is not a choice, so nobody knows it yet: when the home network cannot have it, another free
//    one is taken at once, kept in remote.json and used. The firewall is asked for that one (its rule names the port). Every later
//    start prefers the usual port again, the one the installer's rule is for, unless only the other one was allowed meanwhile.
//  - Only the cable or the remote access cannot have it: the port stays, whoever is paired. The home network works, and another
//    port would cost it its firewall rule.
//  - A device is paired, or the person typed the port: it stays. EmberDeck looks again after a moment (an EmberDeck that is just
//    closing gives it back), then the status says so and who has it, and it goes on by itself once the port is free. Only the
//    button in the settings takes another one ("remote.port.free"); every device has to be paired again then.
// Nothing is ever listened on for this, and no address is touched the listeners do not use (RemotePorts).
public sealed partial class RemoteController
{
    /// <summary>Tried first, in this order: the usual port (an installation for all users brings its firewall rule) and those
    /// behind it. Then what Windows gives.</summary>
    private static readonly int[] UsualPorts = [.. Enumerable.Range(RemoteConfig.DefaultPort, 10)];
    private const int AskWindows = 5;
    // German like every host message the interface shows; English in src/ui/src/locales/en-host.ts.
    private const string NoPort = "Gerade ist kein Port frei.";

    /// <summary>How long until the port is looked at again, and again after that.</summary>
    internal static readonly TimeSpan PortSoon = TimeSpan.FromSeconds(2), PortLater = TimeSpan.FromSeconds(10);

    // Null: the port is never looked at before a start (tests).
    private readonly IRemotePorts? _ports;
    /// <summary>The addresses at which it was taken when the listeners were started last. Inside a turn.</summary>
    private readonly List<IPAddress> _portTakenAt = [];
    /// <summary>The status says that the port is taken; until then it "starts".</summary>
    private volatile bool _portSaid;
    private volatile RemotePortHolder? _portHolder;
    private CancellationTokenSource? _portWatch;
    /// <summary>remote.json could not take another port; said once in the log until it can.</summary>
    private bool _portNotSaved;

    private static bool IsPort(string? reason) => reason is RemoteReasons.PortInUse or RemoteReasons.PortReserved;

    /// <summary>A reason as the status names it.</summary>
    private string? Said(string? reason) => _ports != null && !_portSaid && IsPort(reason) ? null : reason;

    /// <summary>A listener that should run cannot have the port.</summary>
    private bool PortBlocked
    {
        get { lock (_gate) return _ports != null && (IsPort(_reason) || IsPort(_usbReason) || IsPort(_vpnReason)); }
    }

    /// <summary>The home network's listener cannot have the port.</summary>
    private bool HomeBlocked
    {
        get { lock (_gate) return _ports != null && IsPort(_reason); }
    }

    /// <summary>Why the port cannot be had at an address, asked before the listener starts there (and before anybody is asked
    /// for a firewall rule for it).</summary>
    private string? PortTaken(IPAddress address, int port)
    {
        if (_ports?.Taken(address, port) is not { } reason) return null;
        _portTakenAt.Add(address);
        return reason;
    }

    /// <summary>Nobody knows the port yet: no device is paired, and nobody typed it.</summary>
    private bool PortUnknown
    {
        get
        {
            if (Config.PortChosen) return false;
            try { return _devices.Count() == 0; }
            // The list cannot be read right now: it may hold devices.
            catch (InvalidOperationException) { return false; }
        }
    }

    /// <summary>A port every way could have: the home network, the cable and, if it is on, the remote access.</summary>
    private int? FreePort()
    {
        var config = Config;
        List<IPAddress> ways = [IPAddress.Loopback];
        if (PickLan(config) is { Category: NetworkCategory.Private } home) ways.Add(home.Lan.Address);
        if (config.VpnEnabled && _network.Tailnet() is { Addresses: [var road, ..] }) ways.Add(road.Address);
        foreach (var port in UsualPorts.Concat(Enumerable.Range(0, AskWindows).Select(_ => _ports!.Given())))
            if (port != config.Port && RemoteConfig.ValidPort(port) && ways.TrueForAll(way => _ports!.Taken(way, port) == null)) return port;
        return null;
    }

    /// <param name="chosen">The person gave up a port the home network could use: the next start does not take that back.</param>
    private async Task MoveTo(int port, bool chosen = false)
    {
        Save(Config with { Port = port, PortChosen = chosen });
        await LeavePort().ConfigureAwait(false);
        Log.Info("remote", port == RemoteConfig.DefaultPort ? "the usual port is used again" : "port taken, another one is used");
    }

    /// <summary>The same without anybody waiting for it. False: another program holds remote.json, so the port stays for now.</summary>
    private async Task<bool> TryMoveTo(int port)
    {
        try
        {
            await MoveTo(port).ConfigureAwait(false);
            _portNotSaved = false;
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            if (!_portNotSaved) Log.Error("remote-port", ex);
            _portNotSaved = true;
            return false;
        }
    }

    /// <summary>Before the first listener of a start: back to the usual port as long as nobody knows another one, unless the home
    /// network cannot have it or it would cost a new yes to Windows. A clash of the cable alone does not count here either.</summary>
    private async Task PreferUsualPort()
    {
        var config = Config;
        if (_ports == null || _server == null || config.Port == RemoteConfig.DefaultPort || !UsageMode.ServerWanted(config.Usage, config.Enabled) || !PortUnknown) return;
        if (Listening || _server.LoopbackBinding != null || _server.VpnBinding != null) return;
        if (PickLan(config) is { Category: NetworkCategory.Private } home && _ports.Taken(home.Lan.Address, RemoteConfig.DefaultPort) != null) return;
        if (OnlyHere(_firewall.Check) || (config.VpnEnabled && OnlyHere(_firewall.CheckVpn))) return;
        await TryMoveTo(RemoteConfig.DefaultPort).ConfigureAwait(false);

        // Allowed in the firewall for the port in use and not for the usual one.
        bool OnlyHere(Func<int, string, bool?> rule) => rule(config.Port, _exe) == true && rule(RemoteConfig.DefaultPort, _exe) != true;
    }

    /// <summary>The saved port is another one: nothing listens on the old one any more, and the rules, which name it, are read
    /// again. The USB mode and the remote access listen on the same port (adb forwards exactly that one).</summary>
    private async Task LeavePort()
    {
        lock (_gate) { _rule = null; _vpnRule = null; }
        if (Listening) await StopServer("stopped", null).ConfigureAwait(false);
        await StopUsb("stopped").ConfigureAwait(false);
        DropBridge();
        await StopVpn("stopped", null).ConfigureAwait(false);
    }

    /// <summary>"remote.port.free", the button "Freien Port nehmen": another port whatever stands in the way. Paired devices stay
    /// in the list; they have to be paired again.</summary>
    /// <exception cref="InvalidOperationException">There is none (German message).</exception>
    public Task TakeFreePort() => Turn(async () =>
    {
        _halted = false;
        // The person waits for an answer.
        _portSaid = true;
        // It may be free again meanwhile: then the devices keep their address.
        await Reconcile().ConfigureAwait(false);
        if (!PortBlocked) return;
        var free = FreePort() ?? throw new InvalidOperationException(NoPort);
        await MoveTo(free, chosen: !HomeBlocked).ConfigureAwait(false);
        await Reconcile().ConfigureAwait(false);
    });

    /// <summary>After every start of the listeners: a port that is taken is looked at again. Inside a turn.</summary>
    private void PortChecked()
    {
        if (!PortBlocked || _halted)
        {
            _portSaid = false;
            _portHolder = null;
            _portWatch?.Cancel();
            _portWatch = null;
            return;
        }
        if (_portSaid) SayPort();
        if (_portWatch != null) return;
        _portWatch = new CancellationTokenSource();
        WatchPort(_portWatch.Token).Forget("remote-port");
    }

    /// <summary>Windows asks for administrator rights for a firewall rule, and the rule is for one port: not for one EmberDeck cannot
    /// have.</summary>
    /// <exception cref="InvalidOperationException">The port is taken (German message).</exception>
    private void RequirePort(string? reason)
    {
        if (_ports != null && IsPort(reason)) throw new InvalidOperationException(NoPort);
    }

    private void SayPort()
    {
        _portHolder = _ports!.Holder(Config.Port);
        _portSaid = true;
        Raise();
    }

    /// <summary>Until <see cref="PortChecked"/> ends it. A look that fails is not the last one: the next comes all the same.</summary>
    private async Task WatchPort(CancellationToken end)
    {
        var failed = false;
        for (var wait = PortSoon; !end.IsCancellationRequested; wait = PortLater)
        {
            try
            {
                await _delay(wait, end).ConfigureAwait(false);
                await Turn(() => LookAtPort(end)).ConfigureAwait(false);
            }
            catch (OperationCanceledException) when (end.IsCancellationRequested) { return; }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                if (!failed) Log.Error("remote-port", ex);
                failed = true;
            }
        }
    }

    private async Task LookAtPort(CancellationToken end)
    {
        if (end.IsCancellationRequested) return;
        try
        {
            // Only the port is looked at: the network and the firewall are read again when there is something to start.
            if (_halted) PortChecked();
            else if ((HomeBlocked && PortUnknown) || _portTakenAt.Count == 0 || _portTakenAt.Exists(at => _ports!.Taken(at, Config.Port) == null))
                await Reconcile().ConfigureAwait(false);
        }
        finally
        {
            // The moment is over, whatever came of it: never "starting" for good.
            if (!_halted && PortBlocked && !_portSaid) SayPort();
        }
    }
}

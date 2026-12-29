using System.Net;

namespace EmberDeck.Services.Remote;

// The port when it is taken or reserved: another program has it, a second EmberDeck, or Windows keeps it for itself.
//
// Who knows the port: the page an iPhone or iPad put on its Home Screen and every browser (the address is where their key lies),
// the EmberDeck app for Android (another port is another PC for it), the QR code, adb's rule and both firewall rules. So:
//  - No device is paired and the port is not a choice: another free one is taken at once, kept in remote.json and used. The
//    firewall is asked for that one (its rule names the port).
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

    private static bool IsPort(string? reason) => reason is RemoteReasons.PortInUse or RemoteReasons.PortReserved;

    /// <summary>A reason as the status names it.</summary>
    private string? Said(string? reason) => _ports != null && !_portSaid && IsPort(reason) ? null : reason;

    /// <summary>A listener that should run cannot have the port.</summary>
    private bool PortBlocked
    {
        get { lock (_gate) return _ports != null && (IsPort(_reason) || IsPort(_usbReason) || IsPort(_vpnReason)); }
    }

    /// <summary>Why the port cannot be had at an address, asked before the listener starts there (and before anybody is asked
    /// for a firewall rule for it).</summary>
    private string? PortTaken(IPAddress address, int port)
    {
        if (_ports?.Taken(address, port) is not { } reason) return null;
        _portTakenAt.Add(address);
        return reason;
    }

    /// <summary>Nobody would lose anything by another port.</summary>
    private bool PortMayMove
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

    private async Task MoveTo(int port)
    {
        Save(Config with { Port = port, PortChosen = false });
        await LeavePort().ConfigureAwait(false);
        Log.Info("remote", "port taken, another one is used");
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
        await MoveTo(FreePort() ?? throw new InvalidOperationException("Gerade ist kein Port frei. Starte den PC neu und versuche es noch einmal.")).ConfigureAwait(false);
        await Reconcile().ConfigureAwait(false);
    });

    /// <summary>After every start of the listeners: a port that is taken is looked at again. Inside a turn.</summary>
    private void PortChecked()
    {
        if (!PortBlocked)
        {
            _portSaid = false;
            _portHolder = null;
            return;
        }
        if (_portSaid) SayPort();
        if (_portWatch != null || _halted) return;
        _portWatch = new CancellationTokenSource();
        WatchPort(_portWatch.Token).Forget("remote-port");
    }

    private void SayPort()
    {
        _portHolder = _ports!.Holder(Config.Port);
        _portSaid = true;
        Raise();
    }

    private async Task WatchPort(CancellationToken end)
    {
        for (var wait = PortSoon; _portWatch != null; wait = PortLater)
        {
            try { await _delay(wait, end).ConfigureAwait(false); }
            catch (OperationCanceledException) { return; }
            await Turn(async () =>
            {
                // Only the port is looked at: the network and the firewall are read again when there is something to start.
                if (!_halted && PortBlocked && (PortMayMove || _portTakenAt.Count == 0 || _portTakenAt.Exists(at => _ports!.Taken(at, Config.Port) == null)))
                    await Reconcile().ConfigureAwait(false);
                if (_halted || !PortBlocked) _portWatch = null;
                else if (!_portSaid) SayPort();
            }).ConfigureAwait(false);
        }
    }
}

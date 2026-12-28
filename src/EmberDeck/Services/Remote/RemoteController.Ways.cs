namespace EmberDeck.Services.Remote;

// The ways a device comes in by (home network, USB cable, VPN) as the person switches them at the PC: a shortcut a device
// started ends once its way is switched off (threat model T2). A lost connection, another address or a listener that starts
// again is no switching off: a phone that goes to sleep closes its connection, too.
public sealed partial class RemoteController
{
    /// <summary>How often each way was switched off in this run of EmberDeck (under _gate): off and on again within a moment
    /// still ends what ran before.</summary>
    private readonly Dictionary<string, int> _switchedOff = RemoteListeners.All.ToDictionary(way => way, _ => 0, StringComparer.Ordinal);

    /// <summary>For what a device starts now: whether its way (<see cref="IRemoteCaller.Listener"/>) is switched on and was all
    /// the time since this call. Any thread.</summary>
    public Func<bool> StaysOn(string way)
    {
        int before;
        lock (_gate) before = _switchedOff[way];
        return () => { lock (_gate) return On(way) && _switchedOff[way] == before; };
    }

    /// <summary>The saved switches let this way in. Inside _gate.</summary>
    private bool On(string way) => !_halted && UsageMode.ServerWanted(_config.Usage, _config.Enabled) && way switch
    {
        RemoteListeners.Loopback => _config.UsbEnabled,
        RemoteListeners.Vpn => _config.VpnEnabled,
        _ => true,
    };

    private void SwitchedOff(params IEnumerable<string> ways) { lock (_gate) foreach (var way in ways) _switchedOff[way]++; }
}
namespace EmberDeck.Services.Remote;

/// <summary>Outcome of a server start. The server itself reports <see cref="Ok"/>, <see cref="PortInUse"/> and
/// <see cref="PortReserved"/>; <see cref="NoFirewallRule"/> and <see cref="NotPrivate"/> belong to the shared result the
/// controller reports.</summary>
public enum RemoteStartResult { Ok, PortInUse, PortReserved, NoFirewallRule, NotPrivate }

/// <summary>What the remote controller needs of the local server (RemoteServer; tests use a fake).</summary>
public interface IRemoteServer
{
    /// <summary>Listens on <paramref name="binding"/> (a private LAN address or, for USB, loopback).</summary>
    Task<RemoteStartResult> StartAsync(RemoteBinding binding);
    /// <summary>Sends every session <c>bye</c> with <paramref name="reason"/> ("update" or "stopped"), closes them and
    /// stops listening.</summary>
    Task StopAsync(string reason);
    bool Listening { get; }
    RemoteBinding? Binding { get; }
    /// <summary>The pairing window of this server.</summary>
    RemotePairing Pairing { get; }
    /// <summary>A device signed in (its stored name, for the notice on the PC; never logged).</summary>
    event Action<string>? SessionOpened;
}

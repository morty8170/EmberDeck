namespace EmberDeck.Services.Remote;

/// <summary>What the remote controller needs of the local server (<see cref="RemoteServer"/> through
/// <see cref="LazyRemoteServer"/>; tests use a fake).</summary>
public interface IRemoteServer
{
    /// <summary>Listens on <paramref name="binding"/> (the private LAN address).</summary>
    Task<RemoteStartResult> StartAsync(RemoteBinding binding);
    /// <summary>Sends every session of that listener <c>bye</c> with <paramref name="reason"/> ("update" or "stopped"),
    /// closes them and stops listening there (the loopback listener runs on).</summary>
    Task StopAsync(string reason);
    bool Listening { get; }
    RemoteBinding? Binding { get; }
    /// <summary>The USB mode's second listener on 127.0.0.1 of <paramref name="port"/>, beside the LAN listener or alone.</summary>
    Task<RemoteStartResult> StartLoopbackAsync(int port);
    /// <summary>Sends every session of the loopback listener <c>bye</c> with <paramref name="reason"/> and closes them; the
    /// listener keeps its port (the USB mode removes adb's rules before <see cref="StopLoopbackAsync"/> releases it).</summary>
    Task ByeLoopbackAsync(string reason);
    /// <summary>Stops the loopback listener like <see cref="StopAsync"/> stops the LAN listener.</summary>
    Task StopLoopbackAsync(string reason);
    /// <summary>The loopback listener's address and port; null while it does not run.</summary>
    RemoteBinding? LoopbackBinding { get; }
    /// <summary>The pairing window of this server.</summary>
    RemotePairing Pairing { get; }
    /// <summary>A device signed in (its id).</summary>
    event Action<string>? SessionOpened;
    /// <summary>A request was refused (<see cref="RemoteServer.Refused"/>: fixed code, route class, listener; the request's
    /// thread).</summary>
    event Action<RemoteRefusal>? Refused;
    /// <summary>The page went out with 200 on a listener (<see cref="RemoteServer.DocumentServed"/>; the request's thread):
    /// the USB assistant's proof that the phone's browser reached EmberDeck.</summary>
    event Action<RemoteDocumentServed>? DocumentServed;
    /// <summary>The server's refusals so far (<see cref="RemoteServer.Refusals"/>) for the diagnosis; null while the server
    /// was never built (or for a fake without them).</summary>
    RemoteRefusalSnapshot? Refusals => null;
    /// <summary>The remote access's VPN listener on the tailnet address (<see cref="RemoteServer.StartVpnAsync"/>); a fake
    /// without it cannot start one.</summary>
    Task<RemoteStartResult> StartVpnAsync(RemoteBinding binding) => throw new NotSupportedException("Der Fernzugriff ist hier nicht verfügbar.");
    /// <summary>Stops the VPN listener (the others run on).</summary>
    Task StopVpnAsync(string reason) => Task.CompletedTask;
    /// <summary>The VPN listener's address and port; null while it does not run.</summary>
    RemoteBinding? VpnBinding => null;
    /// <summary>The person has the remote access switched on (<see cref="RemoteServer.VpnWanted"/>).</summary>
    bool VpnWanted { get => false; set { } }
}

/// <summary>
/// The local server, built on its first start: reading and compressing the phone page and setting up the command table
/// take a moment, and a PC that only uses the panel never needs them. Stopping, <see cref="Listening"/> and
/// <see cref="Binding"/> never build it; one instance is kept for the rest of the run (its pairing lock holds across
/// restarts).
/// </summary>
public sealed class LazyRemoteServer(Func<RemoteServer> create) : IRemoteServer
{
    private readonly object _gate = new();
    private volatile RemoteServer? _server;
    private volatile bool _vpnWanted;

    /// <summary>The server, if it was built already. Never waits: the UI thread asks (status) while the first start
    /// builds it.</summary>
    internal RemoteServer? Built => _server;

    /// <summary>Built once: the lock only guards the building; a built server is read without it.</summary>
    private RemoteServer Server
    {
        get
        {
            if (_server is { } built) return built;
            lock (_gate)
            {
                if (_server is { } other) return other;
                var server = create();
                server.SessionOpened += id => SessionOpened?.Invoke(id);
                server.Refused += refusal => Refused?.Invoke(refusal);
                server.DocumentServed += served => DocumentServed?.Invoke(served);
                _server = server;
                server.VpnWanted = _vpnWanted;
                return server;
            }
        }
    }

    public Task<RemoteStartResult> StartAsync(RemoteBinding binding) => Server.StartAsync(binding);
    public Task StopAsync(string reason) => Built?.StopAsync(reason) ?? Task.CompletedTask;
    public bool Listening => Built?.Listening == true;
    public RemoteBinding? Binding => Built?.Binding;
    public Task<RemoteStartResult> StartLoopbackAsync(int port) => Server.StartLoopbackAsync(port);
    public Task ByeLoopbackAsync(string reason) => Built?.ByeLoopbackAsync(reason) ?? Task.CompletedTask;
    public Task StopLoopbackAsync(string reason) => Built?.StopLoopbackAsync(reason) ?? Task.CompletedTask;
    public RemoteBinding? LoopbackBinding => Built?.LoopbackBinding;
    public RemotePairing Pairing => Server.Pairing;
    public event Action<string>? SessionOpened;
    public event Action<RemoteRefusal>? Refused;
    public event Action<RemoteDocumentServed>? DocumentServed;
    /// <summary>Never builds the server: none built means nothing refused yet.</summary>
    public RemoteRefusalSnapshot? Refusals => Built?.Refusals;
    public Task<RemoteStartResult> StartVpnAsync(RemoteBinding binding) => Server.StartVpnAsync(binding);
    public Task StopVpnAsync(string reason) => Built?.StopVpnAsync(reason) ?? Task.CompletedTask;
    public RemoteBinding? VpnBinding => Built?.VpnBinding;
    /// <summary>Kept for a server that is not built yet.</summary>
    public bool VpnWanted
    {
        get => _vpnWanted;
        set
        {
            _vpnWanted = value;
            if (Built is { } server) server.VpnWanted = value;
        }
    }
}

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
    /// <summary>Stops the loopback listener like <see cref="StopAsync"/> stops the LAN listener.</summary>
    Task StopLoopbackAsync(string reason);
    /// <summary>The loopback listener's address and port; null while it does not run.</summary>
    RemoteBinding? LoopbackBinding { get; }
    /// <summary>The pairing window of this server.</summary>
    RemotePairing Pairing { get; }
    /// <summary>A device signed in (its stored name, for the notice on the PC; never logged).</summary>
    event Action<string>? SessionOpened;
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
    private RemoteServer? _server;

    /// <summary>The server, if it was built already.</summary>
    internal RemoteServer? Built { get { lock (_gate) return _server; } }

    private RemoteServer Server
    {
        get
        {
            lock (_gate)
            {
                if (_server != null) return _server;
                var server = create();
                server.SessionOpened += name => SessionOpened?.Invoke(name);
                return _server = server;
            }
        }
    }

    public Task<RemoteStartResult> StartAsync(RemoteBinding binding) => Server.StartAsync(binding);
    public Task StopAsync(string reason) => Built?.StopAsync(reason) ?? Task.CompletedTask;
    public bool Listening => Built?.Listening == true;
    public RemoteBinding? Binding => Built?.Binding;
    public Task<RemoteStartResult> StartLoopbackAsync(int port) => Server.StartLoopbackAsync(port);
    public Task StopLoopbackAsync(string reason) => Built?.StopLoopbackAsync(reason) ?? Task.CompletedTask;
    public RemoteBinding? LoopbackBinding => Built?.LoopbackBinding;
    public RemotePairing Pairing => Server.Pairing;
    public event Action<string>? SessionOpened;
}

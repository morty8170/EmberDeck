namespace EmberDeck.Services.Remote;

/// <summary>What the remote controller needs of the local server (<see cref="RemoteServer"/> through
/// <see cref="LazyRemoteServer"/>; tests use a fake).</summary>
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
                server.SessionOpened += name => SessionOpened?.Invoke(name);
                _server = server;
                return server;
            }
        }
    }

    public Task<RemoteStartResult> StartAsync(RemoteBinding binding) => Server.StartAsync(binding);
    public Task StopAsync(string reason) => Built?.StopAsync(reason) ?? Task.CompletedTask;
    public bool Listening => Built?.Listening == true;
    public RemoteBinding? Binding => Built?.Binding;
    public RemotePairing Pairing => Server.Pairing;
    public event Action<string>? SessionOpened;
}

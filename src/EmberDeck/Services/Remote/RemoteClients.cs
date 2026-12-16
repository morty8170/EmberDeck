namespace EmberDeck.Services.Remote;

/// <summary>
/// What each paired device's hello last said about the EmberDeck app ("app 1.0.0 · WebView 124", RemoteServer.ReadClient;
/// null: a browser), kept in memory only and shared by the server (which writes it at each sign-in) and the controller
/// (which shows it as <see cref="RemoteDevice.LastClient"/> in the status, the diagnosis and "Problem melden"). Never
/// written into the device's record: a sign-in must not write a record back over a change of the device's rights made
/// meanwhile on the PC (review I2). Display and diagnosis only, never a security decision. At most <see cref="Capacity"/>
/// devices (the oldest entry goes first). Thread-safe.
/// </summary>
public sealed class RemoteClients
{
    public const int Capacity = 64;
    private readonly object _gate = new();
    private readonly Dictionary<string, string?> _clients = new(StringComparer.Ordinal);
    private readonly List<string> _order = [];

    /// <summary>The device signed in with this hello (null: a browser).</summary>
    public void Set(string deviceId, string? client)
    {
        ArgumentNullException.ThrowIfNull(deviceId);
        lock (_gate)
        {
            if (_clients.ContainsKey(deviceId)) _order.Remove(deviceId);
            else if (_clients.Count >= Capacity)
            {
                _clients.Remove(_order[0]);
                _order.RemoveAt(0);
            }
            _clients[deviceId] = client;
            _order.Add(deviceId);
        }
    }

    /// <summary>What the device's last hello said since EmberDeck started; false when it has not signed in since.</summary>
    public bool TryGet(string deviceId, out string? client)
    {
        lock (_gate) return _clients.TryGetValue(deviceId, out client);
    }

    /// <summary>The device's line: its last hello since EmberDeck started, else what its record holds.</summary>
    public string? Of(string deviceId, string? stored) => TryGet(deviceId, out var client) ? client : stored;
}

namespace EmberDeck.Services.Remote;

/// <summary>A paired device as the interface sees it. Never carries the device key (RemoteDevice is not serialised).</summary>
public sealed record RemoteDeviceInfo(
    string Id, string Name, string Form, string Tier, string[] Scopes, bool HaScripts, string? LayoutId,
    Viewport? Viewport, bool Connected, bool Secure, DateTimeOffset PairedAt, DateTimeOffset LastSeen);

/// <summary>A running pairing offer: the address to open, the code, and when each expires.</summary>
public sealed record RemotePairingInfo(string Url, string Code, DateTimeOffset Expires, DateTimeOffset ManualExpires);

/// <summary>What the "Handy &amp; Tablet" settings and the device centre show (commands.ts: RemoteStatus).</summary>
public sealed record RemoteStatus(
    string Usage, bool Enabled, bool Listening, string? Address, int Port, string? Reason, string Firewall, string Category,
    bool Isolated, bool StartHidden, RemotePairingInfo? Pairing, RemoteDeviceInfo[] Devices);

/// <summary>Builds the status for the interface from the configuration and the paired devices.</summary>
public static class RemoteStatusView
{
    private static readonly (RemoteScopes Flag, string Name)[] ScopeNames =
    [
        (RemoteScopes.System, "system"), (RemoteScopes.Media, "media"), (RemoteScopes.Weather, "weather"),
        (RemoteScopes.Games, "games"), (RemoteScopes.HomeAssistant, "homeAssistant"), (RemoteScopes.Agents, "agents"),
        (RemoteScopes.Calendar, "calendar"), (RemoteScopes.Notes, "notes"), (RemoteScopes.Photos, "photos"),
        (RemoteScopes.Notifications, "notifications"), (RemoteScopes.DiscordVoice, "discordVoice"),
    ];

    public static string TierText(RemoteTier tier) => tier switch
    {
        RemoteTier.Control => "control",
        RemoteTier.Launch => "launch",
        _ => "view",
    };

    public static string[] ScopeTexts(RemoteScopes scopes) => [.. ScopeNames.Where(s => scopes.HasFlag(s.Flag)).Select(s => s.Name)];

    public static RemoteDeviceInfo Info(RemoteDevice device, bool connected = false, bool secure = false) => new(
        device.Id, device.Name, device.Form, TierText(device.Tier), ScopeTexts(device.Scopes), device.HaScripts, device.LayoutId,
        device.LastViewport, connected, secure, device.PairedAt, device.LastSeen);

    /// <summary>The status while no server runs: not listening, reason "notAvailable".</summary>
    public static RemoteStatus Unavailable(RemoteConfig config, IEnumerable<RemoteDevice> devices, bool isolated) => new(
        RemoteConfig.UsageText(config.Usage), false, false, null, config.Port, "notAvailable", "unknown", "unknown",
        isolated, config.StartHidden, null, [.. devices.Select(d => Info(d))]);
}

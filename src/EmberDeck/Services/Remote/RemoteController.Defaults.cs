namespace EmberDeck.Services.Remote;

// The rights of new devices (Android app plan, lane L5a): "remote.defaults" (commands.ts: DeviceDefaults), new devices
// getting RemoteConfig.DeviceDefaults instead of a fixed "Nur ansehen", and the one-time raise of existing devices
// (RemoteConfig.GrantsVersion 1 → 2). Empty until lane L5a fills it; the host registers "remote.defaults" only then.
public sealed partial class RemoteController
{
}

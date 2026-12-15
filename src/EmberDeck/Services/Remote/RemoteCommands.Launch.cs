namespace EmberDeck.Services.Remote;

// Every shortcut kind, custom widgets and the Discord buttons on the phone (Android app plan, lane L8b). Starting needs
// the tier "Programme starten"; the Discord buttons need the device's right "Discord bedienen":
//   entries["name"] = Launch(RemoteScopes.X, (t, c) => …);
//   entries["name"] = Control(RemoteScopes.DiscordVoice, Grant.DiscordControl, (t, c) => …);
// (remoteContract.test.ts reads that form). The core adds these with Add, so a name of the core or of another part fails
// at start. Empty until lane L8b fills it.
public sealed partial class RemoteCommandTable
{
    static partial void RegisterLaunch(Dictionary<string, Entry> entries)
    {
    }
}

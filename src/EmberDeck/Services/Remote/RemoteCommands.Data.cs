namespace EmberDeck.Services.Remote;

// Notifications, Steam friends, AI usage limits and AI approvals on the phone (Android app plan, lane L8c). Reads need
// their data area (RemoteScopes.Notifications, .Friends, .Agents); answering an approval needs the device's right
// "KI-Freigaben":
//   entries["name"] = View(RemoteScopes.X, (t, c) => …);
//   entries["name"] = Control(RemoteScopes.Agents, Grant.AgentApprovals, (t, c) => …);
// (remoteContract.test.ts reads that form). The core adds these with Add, so a name of the core or of another part fails
// at start. Empty until lane L8c fills it.
public sealed partial class RemoteCommandTable
{
    static partial void RegisterData(Dictionary<string, Entry> entries)
    {
    }
}

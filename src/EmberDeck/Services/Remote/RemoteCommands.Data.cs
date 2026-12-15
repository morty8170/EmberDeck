namespace EmberDeck.Services.Remote;

// Notifications, Steam friends, AI usage limits and AI approvals on the phone (Android app plan, lane L8c). Reads need
// their data area (RemoteScopes.Notifications, .Friends, .Agents) and a widget of their kind on the device's dashboard
// (the device names it, the host checks it against the saved profile, as for the news and the calendar); answering an
// approval needs the device's right "KI-Freigaben":
//   entries["name"] = View(RemoteScopes.X, (t, c) => …);
//   entries["name"] = Control(RemoteScopes.Agents, Grant.AgentApprovals, (t, c) => …);
// (remoteContract.test.ts reads that form). The core adds these with Add, so a name of the core or of another part fails
// at start. Each name is also a host command (MainWindow.Commands()); the arguments for it are built here, never taken
// from the device. The usage limits need no command: they come with the agents' state (RemoteProjection.Data.cs).
public sealed partial class RemoteCommandTable
{
    static partial void RegisterData(Dictionary<string, Entry> entries)
    {
        // "Mitteilungen": the notification centre's list, reduced (RemoteProjection.Notifications). A device reads it,
        // never marks or deletes anything.
        entries["notifications.list"] = View(RemoteScopes.Notifications, async (t, c) =>
        {
            t.WidgetOf(c, "notifications");
            return RemoteProjection.Notifications(await t.Host("notifications.list", []), c.Caller.Handles);
        });
        // "Steam-Freunde": who is online and what they play (RemoteProjection.Friends). Opening a friend's profile or chat
        // in Steam is the core's "steam.open" (tier "Programme starten", data area Games, not while Windows is locked).
        entries["steam.friends"] = View(RemoteScopes.Friends, async (t, c) =>
        {
            t.WidgetOf(c, "friends");
            return RemoteProjection.Friends(await t.Host("steam.friends", []));
        });
    }
}

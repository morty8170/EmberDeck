namespace EmberDeck.Services.Remote;

// What notifications, Steam friends, AI limits and AI approvals on the phone send to a device (Android app plan, lane
// L8c): state keys and widget fields with the data area each needs (RemoteScopes.Notifications, .Friends, .Agents),
// written as
//   part.SnapshotKeys["name"] = RemoteScopes.X;
//   part.WidgetConfigKeys["name"] = RemoteScopes.X;
// and, for a key the core keeps on a never-list (e.g. "friendFavorites"), part.NowSent.Add("name") next to its own
// entry. Names a person gave (friends, notification texts) leave the PC only with their data area. Empty until lane L8c
// fills it.
public static partial class RemoteFieldPolicy
{
    static partial void RegisterData(PolicyPart part)
    {
    }
}

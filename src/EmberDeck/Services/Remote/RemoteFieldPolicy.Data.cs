namespace EmberDeck.Services.Remote;

// What notifications, Steam friends, AI limits and AI approvals on the phone send to a device (Android app plan, lane
// L8c): state keys and widget fields with the data area each needs (RemoteScopes.Notifications, .Friends, .Agents),
// written as
//   part.SnapshotKeys["name"] = RemoteScopes.X;
//   part.WidgetConfigKeys["name"] = RemoteScopes.X;
// and, for a key the core keeps on a never-list (e.g. "friendFavorites"), part.NowSent.Add("name") next to its own
// entry. Names a person gave (friends, notification texts) leave the PC only with their data area.
// The notifications and the friends list are answers of their commands (RemoteCommands.Data.cs), the usage limits part of
// the agents' state keys "codex" and "claude" (data area Agents, RemoteProjection.Data.cs): neither needs a state key of
// its own.
public static partial class RemoteFieldPolicy
{
    static partial void RegisterData(PolicyPart part)
    {
        // The friends widget's favourites (SteamID64s, sorted first): with the data area "Steam-Freunde" only, which also
        // brings the friends' ids themselves ("steam.friends").
        part.WidgetConfigKeys["friendFavorites"] = RemoteScopes.Friends;
        part.NowSent.Add("friendFavorites");
        // A number that changes with the agents' record of the last two hours ("agents.activity"); the record itself is that
        // command's answer.
        part.SnapshotKeys["agentActivity"] = RemoteScopes.Agents;
    }
}

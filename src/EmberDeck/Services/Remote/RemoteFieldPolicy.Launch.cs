namespace EmberDeck.Services.Remote;

// What every shortcut kind, custom widgets and the Discord buttons on the phone send to a device (Android app plan, lane
// L8b): state keys and widget fields with the data area each needs, written as
//   part.SnapshotKeys["name"] = RemoteScopes.X;
//   part.WidgetConfigKeys["name"] = RemoteScopes.X;
// and, for a key the core keeps on a never-list (e.g. "custom", "longPress"), part.NowSent.Add("name") next to its own
// entry. A device gets ids and what a tile shows, never targets or programs.
public static partial class RemoteFieldPolicy
{
    static partial void RegisterLaunch(PolicyPart part)
    {
        // Built widgets: what their blocks show, never what a tap uses (RemoteProjection.Launch.cs); their data sources
        // need the data areas of their values there, a tap runs through "custom.run". Hold actions ("longPress") of other
        // widgets stay on the PC.
        part.WidgetConfigKeys["custom"] = RemoteScopes.None;
        part.NowSent.Add("custom");
    }
}

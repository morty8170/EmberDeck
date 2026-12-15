namespace EmberDeck.Services.Remote;

// What "PC-Steuerung" on the phone sends to a device (Android app plan, lane L8a): its state keys and widget fields with
// the data area each needs, written as
//   part.SnapshotKeys["name"] = RemoteScopes.X;
//   part.WidgetConfigKeys["name"] = RemoteScopes.X;
// and, for a key the core keeps on a never-list (e.g. "monitorId"), part.NowSent.Add("name") next to its own entry.
// Window titles leave the PC only with RemoteScopes.Windows. Empty until lane L8a fills it.
public static partial class RemoteFieldPolicy
{
    static partial void RegisterPcControl(PolicyPart part)
    {
    }
}

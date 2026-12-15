namespace EmberDeck.Services.Remote;

// What "PC-Steuerung" on the phone sends to a device (Android app plan, lane L8a): its state keys and widget fields with
// the data area each needs, written as
//   part.SnapshotKeys["name"] = RemoteScopes.X;
//   part.WidgetConfigKeys["name"] = RemoteScopes.X;
// and, for a key the core keeps on a never-list (e.g. "monitorId"), part.NowSent.Add("name") next to its own entry.
//
// Nothing to add (lane L8a): the widgets read what they show through the reads of RemoteCommands.PcControl.cs
// (display.list, timer.read, windows.list – window titles only with RemoteScopes.Windows), and the fields they need are the
// core's (controlTiles, timerMode, powerPlans with handles). What a widget saved for the PC – the OLED widget's monitor,
// emergency key and "end on input", the kitchen timer's "Nicht stören" – stays on the never-list: the host takes it from
// the saved profile itself. The state keys of monitors and the OLED cover stay there as well.
public static partial class RemoteFieldPolicy
{
    static partial void RegisterPcControl(PolicyPart part)
    {
    }
}

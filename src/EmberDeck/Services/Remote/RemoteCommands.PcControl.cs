namespace EmberDeck.Services.Remote;

// "PC-Steuerung" on the phone (Android app plan, lane L8a): brightness, "Nicht stören", power plan, OLED protection, kitchen
// timer and window switcher. Each entry needs the device's right besides its tier, written as
//   entries["name"] = Control(RemoteScopes.X, Grant.PcControl, (t, c) => …);
// (remoteContract.test.ts reads that form; window titles need RemoteScopes.Windows). The core adds these with Add, so a
// name of the core or of another part fails at start. Empty until lane L8a fills it.
public sealed partial class RemoteCommandTable
{
    static partial void RegisterPcControl(Dictionary<string, Entry> entries)
    {
    }
}

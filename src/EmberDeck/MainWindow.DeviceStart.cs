using EmberDeck.Services;

namespace EmberDeck;

// What phones and tablets start and switch on the PC beyond the core's starts (Android app plan, lane L8b): saved entries
// the PC itself would ask about (RunSavedFromDeviceAsync in MainWindow.Steps.cs), built widgets' blocks and the Discord buttons. The rules are in
// Services/Remote/RemoteCommands.Launch.cs; here only the host's side of its hooks (RemoteHooks in MainWindow.Remote.cs).
public partial class MainWindow
{
    /// <summary>"custom.run" in the host's own table: phones and tablets send it for a block of a built widget, and the
    /// remote table resolves and runs it for them from the saved profile (RemoteCommands.Launch.cs, with the device's
    /// rights). The panel's built widgets run their blocks themselves, with their own questions (CustomWidget.tsx), so the
    /// panel never sends it; if it did, nothing runs.</summary>
    private static object CustomRunOnPanel() => throw new InvalidOperationException("Eigene Widgets führen ihre Aktionen am PC selbst aus.");
}

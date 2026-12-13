namespace EmberDeck;

// "Problem melden": the detailed log for the next session (report.verbose).
// CONTRACT STUB (owned by the context stream): keep the command name and payload (VerboseState in src/ui/src/report/types.ts).
public partial class MainWindow
{
    /// <summary>Reads ({}) or switches ({ on }) the detailed log; answers { on, until } (until: Unix ms or null).</summary>
    private object ReportVerbose(JsonNode args) => new { on = false, until = (long?)null };
}

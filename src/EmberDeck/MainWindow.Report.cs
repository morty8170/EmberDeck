namespace EmberDeck;

// "Problem melden": the report commands of the interface (report.prepare / report.save / report.copySummary).
// CONTRACT STUB (owned by the report core stream): keep the command names and payloads (src/ui/src/report/types.ts).
public partial class MainWindow
{
    /// <summary>Runs the area's checks, evaluates the rules and builds the report; keeps it in memory under its id so
    /// that saving and copying use exactly the previewed text.</summary>
    private Task<object?> PrepareReportAsync(JsonNode args) => throw new NotImplementedException("report.prepare");

    /// <summary>Saves the prepared report to the Downloads folder and shows it selected in Explorer.</summary>
    private object SaveReport(string id) => throw new NotImplementedException("report.save");

    /// <summary>Copies the prepared report's short summary (fits one Discord message) to the clipboard.</summary>
    private object CopyReportSummary(string id) => throw new NotImplementedException("report.copySummary");
}

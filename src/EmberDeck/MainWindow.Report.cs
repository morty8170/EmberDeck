using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Report;

namespace EmberDeck;

// "Problem melden": the report commands of the interface (report.prepare / report.save / report.copySummary), the quick
// report ("Diagnosebericht speichern", the tray's "Problem melden") and where reports are saved. Nothing of it runs
// while idle: the facts are collected only when a person asks for a report (ProblemReport).
public partial class MainWindow
{
    private readonly ReportStore _reports = new();
    private bool _trayReportRunning;

    /// <summary>Runs the area's checks, evaluates the rules and builds the report; keeps it in memory under its id so
    /// that saving and copying use exactly the previewed text.</summary>
    private async Task<object?> PrepareReportAsync(JsonNode args)
    {
        var report = await BuildReportAsync(ReportRequest.Read(args));
        _reports.Add(report);
        return report.Preview();
    }

    /// <summary>Saves the prepared report to the Downloads folder and shows it selected in Explorer.</summary>
    private object SaveReport(string id)
    {
        if (_reports.Get(id) is not { } report)
        {
            Log.Warn("report-save", new KeyNotFoundException());
            return new { saved = (string?)null };
        }
        return new { saved = SaveAndReveal(report, out _) };
    }

    /// <summary>Copies the prepared report's short summary (fits one Discord message) to the clipboard.</summary>
    private object CopyReportSummary(string id)
    {
        var report = _reports.Get(id) ?? throw new InvalidDataException("Der Bericht ist abgelaufen. Bitte neu erstellen.");
        System.Windows.Clipboard.SetText(report.Summary);
        return true;
    }

    /// <summary>
    /// Builds a report on the host: the snapshot, profile and WebView2 environment are taken here on the interface
    /// thread, everything else runs in the background with time limits (ProblemReport), then the text is written and
    /// redacted with the known values of this PC (ReportText, ReportRedactor). Never throws: if writing failed, a minimal
    /// report with the id and the reason comes back.
    /// </summary>
    private async Task<ReportDocument> BuildReportAsync(ReportRequest request)
    {
        var now = DateTimeOffset.Now;
        var id = ReportId.New(now);
        var english = Loc.English;
        try
        {
            // Without anything that came from a phone: neither a report nor its checks ever see it (PhoneState).
            var snapshot = PhoneState.Without(_publisher.Snapshot);
            var profile = _profile?.DeepClone();
            // The checks and the redactor read their own copies: a part that ran out of time may still be reading another.
            var checksSnapshot = snapshot.DeepClone();
            var checksProfile = profile?.DeepClone();
            var namesSnapshot = snapshot.DeepClone();
            var namesProfile = profile?.DeepClone();
            var gitHubRate = JsonOptions.Node(_github.RateStatus());
            // The GitHub login (account name) is looked for like the other known values.
            ReportRedactor.KnownValue[] extra = gitHubRate["login"] is JsonValue login && login.TryGetValue<string>(out var name) ? [new(name, ReportRedactor.Kind.Account)] : [];
            Microsoft.Web.WebView2.Core.CoreWebView2Environment? environment = null;
            try { environment = Browser.CoreWebView2?.Environment; }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException or System.Runtime.InteropServices.COMException) { /* no browser (closing, failed start): the measurement covers the host only */ }
            var app = AppInfo.Describe(false, redactPaths: true);
            // "Handy & Tablet" as states and counts (RemoteDiagnostics); a status that cannot be read (the device list
            // locked for a moment, any other failure) becomes "nicht ermittelbar" in that section only. The server's
            // refusals (codes, counts, times; null while no server was built) go with it.
            var remote = Services.Remote.RemoteDiagnostics.Collect(RemoteStatusNow, profile, () => _remoteServer.Refusals);
            var sources = new ReportSources
            {
                Base = (log, since) => DiagnosticReport.Build(snapshot, profile, log, app, logSince: since, remote: remote),
                // Started on this (interface) thread by CollectAsync: only from here the WebView2 processes are visible.
                Perf = cancel => PerfSnapshot.CaptureAsync(environment, cancel),
                Checks = AreaChecks(checksSnapshot, checksProfile, gitHubRate.DeepClone(), _capture.Facts),
            };
            var collected = await ProblemReport.CollectAsync(request, sources, now, CancellationToken.None);
            return await Task.Run(() => ReportText.Build(collected, request, ReportRedactor.ForThisPc(namesSnapshot, namesProfile, english, extra), english, now, id));
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Error("report-build", ex);
            return ReportText.Minimal(id, english, "render");
        }
    }

    /// <summary>The area checks with what they read beyond the facts: copies of the snapshot and the profile and the
    /// GitHub rate state (CategoryChecks.RunAsync with CheckSources, from the rules stream).</summary>
    private static Func<string?, JsonObject, CancellationToken, Task<JsonObject>> AreaChecks(JsonNode? snapshot, JsonNode? profile, JsonNode gitHubRate, Func<JsonObject> capture) =>
        (category, facts, cancel) => CategoryChecks.RunAsync(category, facts, cancel, new CheckSources(snapshot, profile, gitHubRate, capture));

    /// <summary>Writes the report to the Downloads folder and opens Explorer with it selected. Returns the file name
    /// (never the folder: that holds the user name), or null when it could not be written.</summary>
    private static string? SaveAndReveal(ReportDocument report, out string? path)
    {
        path = null;
        try { path = ReportFiles.Write(report); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException or System.Security.SecurityException or NotSupportedException)
        {
            Log.Error("report-save", ex);
            return null;
        }
        Reveal(path);
        return Path.GetFileName(path);
    }

    private static void Reveal(string? path)
    {
        if (path == null) return;
        try { ReportFiles.Reveal(path); }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException or IOException) { Log.Error("report-explorer", ex); }
    }

    /// <summary>The tray's "Problem melden": a quick report without the interface (also when it hangs), saved to
    /// Downloads, shown in Explorer and announced with a notification. A second click while one is built is ignored.</summary>
    private async Task ReportFromTrayAsync()
    {
        if (_trayReportRunning || _closed) return;
        _trayReportRunning = true;
        try
        {
            var report = await BuildReportAsync(ReportRequest.Quick);
            var saved = SaveAndReveal(report, out var path);
            if (_closed) return;
            if (saved != null) _tray?.Notify("EmberDeck", Loc.T("Bericht gespeichert: ", "Report saved: ") + saved, () => Reveal(path));
            else _tray?.Notify("EmberDeck", Loc.T("Der Bericht konnte nicht gespeichert werden.", "The report could not be saved."), () => { });
        }
        finally { _trayReportRunning = false; }
    }
}

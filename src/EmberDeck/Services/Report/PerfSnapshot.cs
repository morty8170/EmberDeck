using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services.Report;

/// <summary>A short measurement of EmberDeck and its WebView2 processes, taken only while a report is built.
/// CONTRACT STUB (owned by the context stream): keep the public signatures.</summary>
internal static class PerfSnapshot
{
    public static Task<PerfFacts> CaptureAsync(CoreWebView2Environment? environment, CancellationToken cancel) =>
        Task.FromResult(new PerfFacts(null, null, null, null, null, null, 0, null, 0, null));
}

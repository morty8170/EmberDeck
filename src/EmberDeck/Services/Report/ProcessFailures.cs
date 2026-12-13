using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services.Report;

/// <summary>Counts the embedded browser's process failures of this session (WebView2 ProcessFailed) by kind: GPU,
/// renderer (also a frame's renderer), browser, utility (and other helpers) and a renderer that stopped answering. Kind
/// and reason are kept as own tokens; the failure itself is handled where it arrives (MainWindow.OnProcessFailed: the
/// GPU process is only counted, Chromium restarts it by itself).</summary>
internal static class ProcessFailures
{
    private static readonly object Gate = new();
    private static int _gpu, _renderer, _browser, _utility, _unresponsive;
    private static string? _lastKind, _lastReason;
    private static DateTimeOffset? _lastAt;

    public static ProcessFailureCounts Snapshot()
    {
        lock (Gate) return new(_gpu, _renderer, _browser, _utility, _unresponsive, _lastKind, _lastReason, _lastAt);
    }

    /// <summary>One failure from WebView2's event.</summary>
    public static void Record(CoreWebView2ProcessFailedKind kind, CoreWebView2ProcessFailedReason reason) =>
        Record(Classify(kind), Reason(reason), DateTimeOffset.UtcNow);

    internal static void Record(string kind, string reason, DateTimeOffset now)
    {
        lock (Gate)
        {
            switch (kind)
            {
                case "gpu": _gpu++; break;
                case "renderer": _renderer++; break;
                case "browser": _browser++; break;
                case "unresponsive": _unresponsive++; break;
                default: _utility++; kind = "utility"; break;
            }
            _lastKind = kind; _lastReason = reason; _lastAt = now;
        }
        Breadcrumbs.Add("webview", "failed", kind);
    }

    /// <summary>The counting class of a failed process: gpu, renderer, browser, unresponsive or utility.</summary>
    internal static string Classify(CoreWebView2ProcessFailedKind kind) => kind switch
    {
        CoreWebView2ProcessFailedKind.GpuProcessExited => "gpu",
        CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.FrameRenderProcessExited => "renderer",
        CoreWebView2ProcessFailedKind.RenderProcessUnresponsive => "unresponsive",
        CoreWebView2ProcessFailedKind.BrowserProcessExited => "browser",
        _ => "utility",
    };

    /// <summary>WebView2's reason as a lower-case token (unexpected, unresponsive, terminated, crashed, launchfailed,
    /// outofmemory, profiledeleted); "other" for a value this build does not know.</summary>
    internal static string Reason(CoreWebView2ProcessFailedReason reason) =>
        Enum.IsDefined(reason) ? reason.ToString().ToLowerInvariant() : "other";

    /// <summary>Starts counting again (tests).</summary>
    internal static void Reset()
    {
        lock (Gate) { _gpu = _renderer = _browser = _utility = _unresponsive = 0; _lastKind = _lastReason = null; _lastAt = null; }
    }
}

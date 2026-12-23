namespace EmberDeck.Services;

/// <summary>
/// The security checks between the dashboard (WebView2) and the host in one place, as plain functions that tests can
/// feed with crafted values (look-alike hosts, missing referrer, other case). The security gate checks that the host
/// uses them (scripts/security/Invoke-SecurityAudit.ps1, "Build-/Laufzeit-Richtlinie").
/// </summary>
public static class UiSecurity
{
    /// <summary>The dashboard's own origin (virtual host mapped to wwwroot); the trailing slash ends the host name.</summary>
    public const string DashboardOrigin = "https://emberdeck.local/";

    /// <summary>Host commands are only accepted from the dashboard's own pages (not from a frame or another origin).</summary>
    public static bool IsTrustedSource(string? source) => source != null && source.StartsWith(DashboardOrigin, StringComparison.Ordinal);

    /// <summary>The main frame may only show the dashboard's own pages.</summary>
    public static bool IsAllowedNavigation(string? uri) => uri != null && uri.StartsWith(DashboardOrigin, StringComparison.Ordinal);

    /// <summary>Frames: only Wallpaper Engine web wallpapers (sandboxed iframe, Workshop items or own projects) and the
    /// preview page of "Handy &amp; Tablet", nothing from outside.</summary>
    public static bool IsAllowedFrame(string? uri) => uri != null && (BackgroundService.IsWallpaperFrame(uri) || IsPreviewFrame(uri));

    /// <summary>The phone and tablet page as "Handy &amp; Tablet" shows it in a frame (live preview). Its data comes from the
    /// panel window, never from the host (BridgeDispatcher.Admit ignores it).</summary>
    public const string PreviewPage = "https://emberdeck.local/remote.html";

    /// <summary>Exactly the preview page, with or without a fragment ("#preview"); no query, no other path, no other case.</summary>
    public static bool IsPreviewFrame(string? uri) => uri != null && (uri == PreviewPage || uri.StartsWith(PreviewPage + "#", StringComparison.Ordinal));

    /// <summary>A request for pictures, covers, media or slides comes from the dashboard itself (its Referer); a web
    /// wallpaper frame, another origin or a request without Referer gets nothing.</summary>
    public static bool IsDashboardReferrer(string? referrer) => referrer != null && referrer.StartsWith(DashboardOrigin, StringComparison.Ordinal);

    /// <summary>
    /// WebView2 also reads its options from environment variables (WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS can open a
    /// DevTools port, others choose another browser, data folder or channel), and they win over the options the host
    /// passes. A release build removes every WEBVIEW2_* variable from its own process before the browser starts, so a
    /// variable set for development cannot open a debugging port that any local program could use to drive the
    /// interface. Returns the names it removed (never their values). Machine-wide policies stay an administrator matter.
    /// </summary>
    public static string[] ClearWebViewOverrides()
    {
        var removed = new List<string>();
        foreach (var name in Environment.GetEnvironmentVariables().Keys.OfType<string>())
            if (name.StartsWith("WEBVIEW2_", StringComparison.OrdinalIgnoreCase))
            {
                Environment.SetEnvironmentVariable(name, null);
                removed.Add(name);
            }
        return [.. removed];
    }
}

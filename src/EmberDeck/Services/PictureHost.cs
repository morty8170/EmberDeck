using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// The hosts that serve pictures from memory or from files the host handed out (photos.emberdeck.local, cover.emberdeck.local,
/// games.emberdeck.local, icons.emberdeck.local, captures.emberdeck.local, phone.emberdeck.local) have no folder mapping:
/// WebView2 sends every request nobody answers to the network, where a .local name is looked up by multicast DNS in the home
/// network. Until 0.26 only picture loads were
/// intercepted, so a fetch, a frame or a request with a port for such a name left EmberDeck. Now every request for these
/// names is intercepted: a picture load (img, CSS image) over https goes on to the store and its referrer check, anything
/// else gets 403. No name of EmberDeck's picture hosts is ever looked up in the network. The browser is told the same for
/// all of EmberDeck's names (<see cref="WebViewArguments.LocalNames"/>, which also saves the wait for that lookup); the
/// filters stay as a second net, should a later Chromium no longer know that switch.
/// </summary>
public static class PictureHost
{
    /// <summary>The filters of a picture host: https as handed out, with a port, and plain http (a page on https never
    /// loads it, but the name would be looked up all the same).</summary>
    internal static string[] Patterns(string host) => [$"https://{host}/*", $"https://{host}:*", $"http://{host}/*", $"http://{host}:*"];

    /// <summary>Intercepts every kind of request for <paramref name="host"/> (not only pictures) and calls the store.</summary>
    public static void Attach(CoreWebView2 core, string host, EventHandler<CoreWebView2WebResourceRequestedEventArgs> onRequest)
    {
        foreach (var pattern in Patterns(host)) core.AddWebResourceRequestedFilter(pattern, CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += onRequest;
    }

    /// <summary>A request for this host: true for a picture load over https on the default port (the store answers it),
    /// false for anything else (refused with 403), null when the request is for another host (another handler's).</summary>
    internal static bool? Serves(string uri, string host, CoreWebView2WebResourceContext context)
    {
        if (!Uri.TryCreate(uri, UriKind.Absolute, out var parsed) || parsed.Scheme is not ("https" or "http") || !parsed.Host.Equals(host, StringComparison.OrdinalIgnoreCase)) return null;
        return parsed.Scheme == Uri.UriSchemeHttps && parsed.IsDefaultPort && context == CoreWebView2WebResourceContext.Image;
    }

    /// <summary>Answers a request for a picture host that is not a picture load: 403, nothing goes to the network.</summary>
    public static void Refuse(CoreWebView2 core, CoreWebView2WebResourceRequestedEventArgs e, string area)
    {
        try { e.Response = core.Environment.CreateWebResourceResponse(null, 403, "Forbidden", ""); }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Error(area, ex); }
    }
}

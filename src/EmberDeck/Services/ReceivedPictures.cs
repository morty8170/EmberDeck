using EmberDeck.Services.Remote;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// The small pictures of received photos for the card "Vom Handy": <c>https://phone.emberdeck.local/&lt;id&gt;</c>. An address is
/// the id the state "files" names (<see cref="RemoteFilesView"/>), nothing of a path or a name. Only the dashboard gets one,
/// never a wallpaper in its frame, and only what <see cref="RemoteReceived"/> holds right now: EmberDeck's own small JPEG, never
/// the file itself. Nothing is kept by the browser, so a deleted picture is gone.
/// <para>It serves the PC's own page and therefore does not live in Services/Remote: nothing there may trust the dashboard's origin
/// (Test-BuildPolicy.ps1, SR-18).</para>
/// </summary>
internal sealed class ReceivedPictures(RemoteReceived received)
{
    public const string Host = "phone.emberdeck.local";
    private const string Area = "phone-picture";
    private CoreWebView2? _core;

    public void Attach(CoreWebView2 core)
    {
        _core = core;
        PictureHost.Attach(core, Host, OnRequest);
    }

    /// <summary>The picture for a request, or null.</summary>
    internal byte[]? Serve(string address, string? referrer) =>
        UiSecurity.IsDashboardReferrer(referrer) && address.StartsWith($"https://{Host}/", StringComparison.Ordinal) ? received.Preview(address[$"https://{Host}/".Length..]) : null;

    private void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (_core == null || PictureHost.Serves(e.Request.Uri, Host, e.ResourceContext) is not { } picture) return;
        if (!picture) { PictureHost.Refuse(_core, e, Area); return; }
        var jpeg = Serve(e.Request.Uri, e.Request.Headers.Contains("Referer") ? e.Request.Headers.GetHeader("Referer") : null);
        try
        {
            e.Response = jpeg != null
                ? _core.Environment.CreateWebResourceResponse(new MemoryStream(jpeg, writable: false), 200, "OK", "Content-Type: image/jpeg\nCache-Control: no-store\nX-Content-Type-Options: nosniff")
                : _core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "Cache-Control: no-store");
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Error(Area, ex); }
    }
}
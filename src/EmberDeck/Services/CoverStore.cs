using System.Security.Cryptography;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// Album covers for the dashboard (media card, audio island, cover background, "last played"). Until 0.23 every media
/// update carried the cover as a data URI (~140 KB), several times a minute while music played and twice per change
/// (push and the next poll), which kept the interface busy and its memory growing. Now a cover is held here in memory
/// and the update carries only its address https://cover.emberdeck.local/&lt;hash&gt; (a few bytes); the browser loads
/// and decodes each cover once. Only the dashboard itself (referrer https://emberdeck.local/) gets covers, and only the
/// last few covers are kept. CORS is allowed for the dashboard alone, so the automatic accent can read the colours.
/// </summary>
public sealed class CoverStore
{
    public const string Host = "cover.emberdeck.local";
    private const string Origin = "https://emberdeck.local";
    private const int Keep = 12, MaxBytes = 3_000_000;
    private readonly object _gate = new();
    private readonly Dictionary<string, (byte[] Bytes, string Type)> _covers = [];
    private readonly LinkedList<string> _order = new();
    private CoreWebView2? _core;

    public void Attach(CoreWebView2 core)
    {
        _core = core;
        PictureHost.Attach(core, Host, OnRequest);
    }

    /// <summary>Keeps a cover and returns its address; the same picture always gets the same address.</summary>
    public string? Add(byte[] bytes, string type)
    {
        if (bytes.Length is 0 or > MaxBytes || type is not ("image/png" or "image/jpeg" or "image/webp" or "image/gif")) return null;
        var key = Convert.ToHexString(SHA256.HashData(bytes))[..32].ToLowerInvariant();
        lock (_gate)
        {
            if (_covers.ContainsKey(key)) { _order.Remove(key); _order.AddLast(key); }
            else
            {
                _covers[key] = (bytes, type); _order.AddLast(key);
                while (_order.Count > Keep) { _covers.Remove(_order.First!.Value); _order.RemoveFirst(); }
            }
        }
        return $"https://{Host}/{key}";
    }

    /// <summary>A cover that is still on the screen is the last to go.</summary>
    public void Touch(string? address)
    {
        if (address == null || !address.StartsWith($"https://{Host}/", StringComparison.Ordinal)) return;
        var key = address[($"https://{Host}/").Length..];
        lock (_gate) if (_covers.ContainsKey(key)) { _order.Remove(key); _order.AddLast(key); }
    }

    /// <summary>A cover saved as data URI (the "last played" file) as an address of this store.</summary>
    public string? AddDataUri(string? dataUri)
    {
        if (dataUri == null || !dataUri.StartsWith("data:image/", StringComparison.Ordinal)) return null;
        var comma = dataUri.IndexOf(',');
        var head = comma > 0 ? dataUri[..comma] : "";
        if (!head.EndsWith(";base64", StringComparison.Ordinal)) return null;
        try { return Add(Convert.FromBase64String(dataUri[(comma + 1)..]), head[5..^7]); }
        catch (FormatException) { return null; }
    }

    /// <summary>The picture behind an address of this store, as data URI (to save "last played" on disk), or null.</summary>
    public string? DataUri(string? address) => Find(address) is { } cover ? $"data:{cover.Type};base64,{Convert.ToBase64String(cover.Bytes)}" : null;

    private (byte[] Bytes, string Type)? Find(string? address)
    {
        if (address == null || !address.StartsWith($"https://{Host}/", StringComparison.Ordinal)) return null;
        var key = address[($"https://{Host}/").Length..];
        lock (_gate) return _covers.TryGetValue(key, out var cover) ? cover : null;
    }

    private void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (_core == null || PictureHost.Serves(e.Request.Uri, Host, e.ResourceContext) is not { } picture) return;
        if (!picture) { PictureHost.Refuse(_core, e, "cover-serve"); return; }
        // Only the dashboard shows covers (a web wallpaper in its frame gets nothing).
        var referrer = e.Request.Headers.Contains("Referer") ? e.Request.Headers.GetHeader("Referer") : "";
        var cover = UiSecurity.IsDashboardReferrer(referrer) ? Find(e.Request.Uri) : null;
        try
        {
            e.Response = cover is { } c
                ? _core.Environment.CreateWebResourceResponse(new MemoryStream(c.Bytes, writable: false), 200, "OK",
                    $"Content-Type: {c.Type}\nCache-Control: max-age=86400, immutable\nAccess-Control-Allow-Origin: {Origin}\nX-Content-Type-Options: nosniff")
                : _core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Error("cover-serve", ex); }
    }

    /// <summary>A kept cover by its key (the part after the host), for the phone display's picture path; null when not kept.</summary>
    internal (byte[] Bytes, string Type)? ByKey(string key)
    {
        lock (_gate) return _covers.TryGetValue(key, out var cover) ? cover : null;
    }

    /// <summary>For tests: whether an address points at a kept cover.</summary>
    internal bool Contains(string? address) => Find(address) != null;
}

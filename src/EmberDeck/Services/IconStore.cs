using System.Security.Cryptography;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// Program icons for the window switcher and the audio mixer. The switcher's list is read every 4 seconds while the widget is visible; it used to carry
/// each icon as a data URI (several KB per window, every time). Now an icon is held here in memory and the list carries
/// only its address https://icons.emberdeck.local/&lt;hash&gt;; the browser loads and caches each icon once. Only the
/// dashboard itself (referrer https://emberdeck.local/) gets icons. At most <see cref="Keep"/> programs are remembered.
/// </summary>
public sealed class IconStore
{
    public const string Host = "icons.emberdeck.local";
    private const int Keep = 200, MaxBytes = 200_000;
    private readonly object _gate = new();
    private readonly Dictionary<string, string?> _byPath = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, byte[]> _icons = [];
    private readonly Func<string, byte[]?> _read;
    private CoreWebView2? _core;

    /// <param name="read">Reads a program's icon as PNG (tests pass their own).</param>
    public IconStore(Func<string, byte[]?>? read = null) => _read = read ?? (path => GameService.SizedIcon(path, 48) ?? PackagedApps.Logo(path));

    public void Attach(CoreWebView2 core)
    {
        _core = core;
        PictureHost.Attach(core, Host, OnRequest);
    }

    /// <summary>The address of a program's icon (read once per program), or null when it has none.</summary>
    public string? Address(string path)
    {
        if (path.Length == 0) return null;
        lock (_gate) if (_byPath.TryGetValue(path, out var known)) return known;
        var png = _read(path);
        string? address = null;
        lock (_gate)
        {
            if (_byPath.Count >= Keep) { _byPath.Clear(); _icons.Clear(); }
            if (png is { Length: > 0 and < MaxBytes })
            {
                var key = Convert.ToHexString(SHA256.HashData(png))[..32].ToLowerInvariant();
                _icons[key] = png;
                address = $"https://{Host}/{key}";
            }
            _byPath[path] = address;
        }
        return address;
    }

    private byte[]? Find(string address)
    {
        if (!address.StartsWith($"https://{Host}/", StringComparison.Ordinal)) return null;
        lock (_gate) return _icons.TryGetValue(address[($"https://{Host}/").Length..], out var png) ? png : null;
    }

    /// <summary>The icon for a request, or null: only the dashboard shows icons (same referrer check as the other virtual
    /// hosts, <see cref="UiSecurity.IsDashboardReferrer"/>; a web wallpaper in its frame gets nothing).</summary>
    internal byte[]? Serve(string address, string? referrer) => UiSecurity.IsDashboardReferrer(referrer) ? Find(address) : null;

    private void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (_core == null || PictureHost.Serves(e.Request.Uri, Host, e.ResourceContext) is not { } picture) return;
        if (!picture) { PictureHost.Refuse(_core, e, "icon-serve"); return; }
        var png = Serve(e.Request.Uri, e.Request.Headers.Contains("Referer") ? e.Request.Headers.GetHeader("Referer") : null);
        try
        {
            e.Response = png != null
                ? _core.Environment.CreateWebResourceResponse(new MemoryStream(png, writable: false), 200, "OK",
                    "Content-Type: image/png\nCache-Control: max-age=86400, immutable\nX-Content-Type-Options: nosniff")
                : _core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Error("icon-serve", ex); }
    }

    /// <summary>A kept icon (PNG) by its key (the part after the host), for the phone display's picture path; null when not
    /// kept.</summary>
    internal byte[]? ByKey(string key)
    {
        lock (_gate) return _icons.TryGetValue(key, out var png) ? png : null;
    }

    /// <summary>For tests: whether an address points at a kept icon.</summary>
    internal bool Contains(string address) => Find(address) != null;
}

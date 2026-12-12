using System.Security.Cryptography;
using System.Text;
using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// Game covers for the library (widget and dialog). Until 0.26 every cover crossed the bridge as a data URI (30–60 KB of
/// text per game, read and Base64-encoded again on every request), and the interface kept all of them as strings for the
/// session. Now a cover is a short address https://games.emberdeck.local/&lt;key&gt;.jpg?v=&lt;written&gt;; the browser
/// loads, decodes and caches each picture itself. Only files handed out here (EmberDeck's own artwork cache) are served,
/// only to the dashboard (referrer https://emberdeck.local/), and the version changes when a cover is renewed.
/// </summary>
public sealed class GameArtStore
{
    public const string Host = "games.emberdeck.local";
    private const int Keep = 4000;
    internal const int MaxBytes = 4_000_000;
    private readonly object _gate = new();
    private readonly Dictionary<string, string> _files = new(StringComparer.Ordinal);
    private CoreWebView2? _core;

    public void Attach(CoreWebView2 core)
    {
        _core = core;
        core.AddWebResourceRequestedFilter($"https://{Host}/*", CoreWebView2WebResourceContext.Image);
        core.WebResourceRequested += OnRequest;
    }

    /// <summary>The address of a picture in the artwork cache (a JPEG cover or a PNG program icon).</summary>
    public string Address(string file)
    {
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Path.GetFullPath(file).ToUpperInvariant())))[..32].ToLowerInvariant();
        var extension = Path.GetExtension(file).Equals(".png", StringComparison.OrdinalIgnoreCase) ? "png" : "jpg";
        lock (_gate)
        {
            if (_files.Count >= Keep && !_files.ContainsKey(key)) _files.Clear();
            _files[key] = file;
        }
        long version;
        try { version = File.GetLastWriteTimeUtc(file).Ticks; } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { version = 0; }
        return $"https://{Host}/{key}.{extension}?v={version}";
    }

    /// <summary>The file behind an address, or null for anything that was not handed out (other paths, "..", other hosts).</summary>
    internal string? Resolve(string uri)
    {
        if (!Uri.TryCreate(uri, UriKind.Absolute, out var parsed) || parsed.Scheme != Uri.UriSchemeHttps || !parsed.Host.Equals(Host, StringComparison.OrdinalIgnoreCase)) return null;
        var name = parsed.AbsolutePath.TrimStart('/');
        var dot = name.LastIndexOf('.');
        if (dot != 32 || name[(dot + 1)..] is not ("jpg" or "png")) return null;
        lock (_gate) return _files.TryGetValue(name[..dot], out var file) ? file : null;
    }

    /// <summary>The picture as it goes to the dashboard, or null when the file is gone or unusually large.</summary>
    internal static (byte[] Bytes, string Type)? Read(string file)
    {
        try
        {
            var info = new FileInfo(file);
            if (!info.Exists || info.Length is <= 0 or > MaxBytes) return null;
            return (File.ReadAllBytes(file), info.Extension.Equals(".png", StringComparison.OrdinalIgnoreCase) ? "image/png" : "image/jpeg");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return null; }
    }

    private void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (_core == null || !e.Request.Uri.StartsWith($"https://{Host}/", StringComparison.OrdinalIgnoreCase)) return;
        // Only the dashboard shows covers (a web wallpaper in its frame gets nothing).
        var referrer = e.Request.Headers.Contains("Referer") ? e.Request.Headers.GetHeader("Referer") : "";
        var file = UiSecurity.IsDashboardReferrer(referrer) ? Resolve(e.Request.Uri) : null;
        if (file == null) { e.Response = _core.Environment.CreateWebResourceResponse(null, 404, "Not Found", ""); return; }
        // The file is read off the UI thread; the answer is set on it (WebView2 objects belong to the UI thread).
        var deferral = e.GetDeferral();
        var core = _core;
        _ = Task.Run(() => Read(file)).ContinueWith(task => Application.Current?.Dispatcher.BeginInvoke(() =>
        {
            try
            {
                var picture = task.IsCompletedSuccessfully ? task.Result : null;
                e.Response = picture is { } found
                    ? core.Environment.CreateWebResourceResponse(new MemoryStream(found.Bytes, writable: false), 200, "OK",
                        $"Content-Type: {found.Type}\nCache-Control: max-age=86400\nX-Content-Type-Options: nosniff")
                    : core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Error("game-art-serve", ex); }
            finally { deferral.Complete(); }
        }), TaskScheduler.Default);
    }
}

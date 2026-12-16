using System.Net;
using System.Net.Sockets;

namespace EmberDeck.Services.Remote;

/// <summary>Pure checks for the remote display server: which addresses may be bound, which Host/Origin/Sec-Fetch values are accepted, response headers.</summary>
public static class RemoteSecurity
{
    /// <summary>Only private LAN addresses (10/8, 172.16/12, 192.168/16, fc00::/7). Never wildcard, loopback, CGNAT, link-local or public.</summary>
    public static bool IsLanBindable(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        var b = address.GetAddressBytes();
        return address.AddressFamily switch
        {
            AddressFamily.InterNetwork => b[0] == 10 || (b[0] == 172 && b[1] >= 16 && b[1] <= 31) || (b[0] == 192 && b[1] == 168),
            AddressFamily.InterNetworkV6 => (b[0] & 0xFE) == 0xFC,
            _ => false,
        };
    }

    static string Format(IPAddress a) => a.AddressFamily == AddressFamily.InterNetworkV6 ? $"[{a}]" : a.ToString();

    /// <summary>The Host header must be exactly the bound address and port (anti DNS rebinding); on loopback the loopback
    /// literals 127.0.0.1 and [::1], never the name "localhost" (ruling R44: the phone opens http://127.0.0.1:&lt;port&gt;
    /// over the cable; a page on "localhost" may come from another app on the phone's ::1, so it gets nothing here).</summary>
    public static bool IsAllowedHost(string? host, RemoteBinding binding)
    {
        if (string.IsNullOrEmpty(host)) return false;
        var p = binding.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        if (string.Equals(host, $"{Format(binding.Address)}:{p}", StringComparison.OrdinalIgnoreCase)) return true;
        return binding.Loopback && (host == $"127.0.0.1:{p}" || host == $"[::1]:{p}");
    }

    /// <summary>The Origin header must be exactly <c>http://</c> plus the Host value.</summary>
    public static bool IsAllowedOrigin(string? origin, string host) =>
        !string.IsNullOrEmpty(origin) && !string.IsNullOrEmpty(host) && string.Equals(origin, "http://" + host, StringComparison.OrdinalIgnoreCase);

    /// <summary>Sec-Fetch-Site: same-origin, or none (user-initiated navigation such as typing the address or opening a bookmark).</summary>
    public static bool IsSameOriginFetch(string? secFetchSite) => secFetchSite is "same-origin" or "none";

    /// <summary>The four values of Sec-Fetch-Site browsers send (exact spelling).</summary>
    public static bool IsKnownFetchSite(string? secFetchSite) => secFetchSite is "same-origin" or "same-site" or "cross-site" or "none";

    /// <summary>A real top-level navigation to the page: GET or HEAD, the raw request target exactly "/" (no query), exactly
    /// one <c>Sec-Fetch-Mode: navigate</c> and exactly one <c>Sec-Fetch-Dest: document</c>.</summary>
    public static bool IsDocumentNavigation(IReadOnlyList<string?> mode, IReadOnlyList<string?> dest, string method, string rawTarget) =>
        method is "GET" or "HEAD" && rawTarget == "/" && mode.Count == 1 && mode[0] == "navigate" && dest.Count == 1 && dest[0] == "document";

    /// <summary>The Sec-Fetch-Site check of every request (THREAT_MODEL T21): none sent passes (WLAN-HTTP, older
    /// browsers); exactly one <c>same-origin</c> or <c>none</c> passes; any other known value (<c>same-site</c>,
    /// <c>cross-site</c>) passes only for a real top-level navigation to "/" (<see cref="IsDocumentNavigation"/>) – Android
    /// browsers report the page EmberDeck opens with <c>adb shell am start</c> or a camera QR code as cross-site. Twice
    /// sent, an unknown value, and every subresource, picture, WebSocket or /api/* request from another site fail. The
    /// Origin check, the WebSocket's and /api/*'s own stricter checks come on top.</summary>
    public static bool IsAllowedFetch(IReadOnlyList<string?> site, IReadOnlyList<string?> mode, IReadOnlyList<string?> dest, string method, string rawTarget)
    {
        if (site.Count == 0) return true;
        if (site.Count > 1) return false;
        if (IsSameOriginFetch(site[0])) return true;
        return IsKnownFetchSite(site[0]) && IsDocumentNavigation(mode, dest, method, rawTarget);
    }

    /// <summary>Security headers for every response of the remote server.</summary>
    public static IReadOnlyDictionary<string, string> Headers(string host) => new Dictionary<string, string>
    {
        ["Content-Security-Policy"] = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
            $"font-src 'self'; connect-src 'self' ws://{host}; manifest-src 'self'; frame-src 'none'; worker-src 'none'; " +
            "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
        ["X-Content-Type-Options"] = "nosniff",
        ["Referrer-Policy"] = "no-referrer",
        ["Cache-Control"] = "no-store",
        ["Cross-Origin-Resource-Policy"] = "same-origin",
        ["Cross-Origin-Opener-Policy"] = "same-origin",
        ["X-Frame-Options"] = "DENY",
        ["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()",
    };
}

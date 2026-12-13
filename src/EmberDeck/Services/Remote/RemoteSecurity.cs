using System.Net;
using System.Net.Sockets;

namespace EmberDeck.Services.Remote;

/// <summary>Pure checks for the remote display server: which addresses may be bound, which Host/Origin values are accepted, response headers.</summary>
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

    /// <summary>The Host header must be exactly the bound address and port (anti DNS rebinding); on loopback also localhost names.</summary>
    public static bool IsAllowedHost(string? host, RemoteBinding binding)
    {
        if (string.IsNullOrEmpty(host)) return false;
        var p = binding.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        if (string.Equals(host, $"{Format(binding.Address)}:{p}", StringComparison.OrdinalIgnoreCase)) return true;
        return binding.Loopback && (host == $"localhost:{p}" || host == $"127.0.0.1:{p}" || host == $"[::1]:{p}");
    }

    /// <summary>The Origin header must be exactly <c>http://</c> plus the Host value.</summary>
    public static bool IsAllowedOrigin(string? origin, string host) =>
        !string.IsNullOrEmpty(origin) && !string.IsNullOrEmpty(host) && string.Equals(origin, "http://" + host, StringComparison.OrdinalIgnoreCase);

    /// <summary>Sec-Fetch-Site: same-origin, or none (user-initiated navigation such as typing the address or opening a bookmark).</summary>
    public static bool IsSameOriginFetch(string? secFetchSite) => secFetchSite is "same-origin" or "none";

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

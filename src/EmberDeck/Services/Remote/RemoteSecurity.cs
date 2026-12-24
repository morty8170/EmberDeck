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

    /// <summary>An address of a private VPN of the Tailscale kind (the optional remote access, "Fernzugriff"): IPv4 in the
    /// shared address space 100.64/10 that Tailscale gives its devices, or IPv6 in Tailscale's own ULA prefix
    /// fd7a:115c:a1e0::/48. Never one of <see cref="IsLanBindable"/>'s ranges, never wildcard, loopback, link-local or
    /// public. The range alone is no proof (100.64/10 is also carrier-grade NAT): the VPN listener binds such an address
    /// only on an adapter identified as Tailscale's (NetworkWatch.TailnetFilter).</summary>
    public static bool IsTailnetAddress(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        var b = address.GetAddressBytes();
        return address.AddressFamily switch
        {
            AddressFamily.InterNetwork => b[0] == 100 && (b[1] & 0xC0) == 64,
            AddressFamily.InterNetworkV6 => b[0] == 0xFD && b[1] == 0x7A && b[2] == 0x11 && b[3] == 0x5C && b[4] == 0xA1 && b[5] == 0xE0,
            _ => false,
        };
    }

    /// <summary>The longest MagicDNS name accepted (a DNS name has at most 253 characters).</summary>
    public const int TailnetNameLimit = 253;

    /// <summary>The PC's MagicDNS name for the remote access as EmberDeck keeps it, or null when <paramref name="name"/> is
    /// not one: trimmed and lower-cased, then strictly "&lt;machine&gt;.&lt;tailnet&gt;.ts.net" – at least one label before
    /// the tailnet's, each label 1–63 characters of a–z, 0–9 and "-" (not at its start or end), no trailing dot, no port,
    /// no IP address, at most <see cref="TailnetNameLimit"/> characters. Only such a name may stand beside the tailnet
    /// address in the Host check of the VPN listener.</summary>
    public static string? NormalizeTailnetName(string? name)
    {
        if (name is null) return null;
        var text = name.Trim().ToLowerInvariant();
        if (text.Length is 0 or > TailnetNameLimit || !text.EndsWith(".ts.net", StringComparison.Ordinal)) return null;
        var labels = text.Split('.');
        // machine, tailnet, "ts", "net": at least four labels.
        if (labels.Length < 4) return null;
        foreach (var label in labels)
        {
            if (label.Length is 0 or > 63 || label[0] == '-' || label[^1] == '-') return null;
            if (!label.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-')) return null;
        }
        return text;
    }

    static string Format(IPAddress a) => a.AddressFamily == AddressFamily.InterNetworkV6 ? $"[{a}]" : a.ToString();

    /// <summary>The Host header must be exactly the bound address and port (anti DNS rebinding); on loopback the loopback
    /// literals 127.0.0.1 and [::1], never the name "localhost" (ruling R44: the phone opens http://127.0.0.1:&lt;port&gt;
    /// over the cable; a page on "localhost" may come from another app on the phone's ::1, so it gets nothing here). On the
    /// VPN listener (<see cref="RemoteBinding.Vpn"/>) also the PC's MagicDNS name with the port, when the person set one
    /// (<see cref="RemoteBinding.DnsName"/>, <see cref="NormalizeTailnetName"/>); the LAN listener keeps its one rule.</summary>
    public static bool IsAllowedHost(string? host, RemoteBinding binding)
    {
        if (string.IsNullOrEmpty(host)) return false;
        var p = binding.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        if (string.Equals(host, $"{Format(binding.Address)}:{p}", StringComparison.OrdinalIgnoreCase)) return true;
        if (binding.Vpn) return binding.DnsName is { } name && NormalizeTailnetName(name) == name && string.Equals(host, $"{name}:{p}", StringComparison.OrdinalIgnoreCase);
        return binding.Loopback && (host == $"127.0.0.1:{p}" || host == $"[::1]:{p}");
    }

    /// <summary>The Origin header must be exactly <c>http://</c> plus the Host value.</summary>
    public static bool IsAllowedOrigin(string? origin, string host) =>
        !string.IsNullOrEmpty(origin) && !string.IsNullOrEmpty(host) && string.Equals(origin, "http://" + host, StringComparison.OrdinalIgnoreCase);

    /// <summary>The page of an EmberDeck at home, the origin of a LAN listener: exactly <c>http://</c>, a private LAN address
    /// (<paramref name="lan"/>, <see cref="IsLanBindable"/>) as this server writes it, and <paramref name="port"/>. Only the
    /// VPN listener's WebSocket asks (THREAT_MODEL T38): a phone keeps the page of home and signs in from there on the road,
    /// with its key and nothing else. No name, no public address and no other port ever passes, so no website does.</summary>
    public static bool IsHomeOrigin(string? origin, int port, Func<IPAddress, bool> lan)
    {
        const string scheme = "http://";
        var end = ":" + port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        if (origin is not { Length: <= 80 } || !origin.StartsWith(scheme, StringComparison.OrdinalIgnoreCase) || !origin.EndsWith(end, StringComparison.Ordinal)
            || origin.Length <= scheme.Length + end.Length) return false;
        // Parsed only to ask which kind of address it is; the text must be the one this server would write for it.
        return IPAddress.TryParse(origin[scheme.Length..^end.Length].Trim('[', ']'), out var address) && lan(address) && IsAllowedOrigin(origin, Format(address) + end);
    }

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

    /// <summary>The Host values of the VPN listener (its tailnet address and, when set, its MagicDNS name) as sources of a
    /// Content Security Policy with <paramref name="scheme"/>, each after a space; empty without a VPN listener.</summary>
    internal static string RoadSources(RemoteBinding? vpn, string scheme)
    {
        if (vpn is not { Vpn: true }) return "";
        var port = ":" + vpn.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        return $" {scheme}://{Format(vpn.Address)}{port}" + (vpn.DnsName is { } name && NormalizeTailnetName(name) == name ? $" {scheme}://{name}{port}" : "");
    }

    /// <summary>Security headers for every response of the remote server. <paramref name="road"/>: the VPN listener, for the
    /// pages of the LAN listener only: on the road such a page keeps its address and reaches the same server's WebSocket and
    /// pictures there, and nothing else. <paramref name="roadPicture"/>: a picture of the VPN listener (/m/, only with the
    /// capability of a live session), which that page may show although it comes from another address.</summary>
    public static IReadOnlyDictionary<string, string> Headers(string host, RemoteBinding? road = null, bool roadPicture = false) => new Dictionary<string, string>
    {
        ["Content-Security-Policy"] = $"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:{RoadSources(road, "http")}; " +
            $"font-src 'self'; connect-src 'self' ws://{host}{RoadSources(road, "ws")}; manifest-src 'self'; frame-src 'none'; worker-src 'none'; " +
            "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
        ["X-Content-Type-Options"] = "nosniff",
        ["Referrer-Policy"] = "no-referrer",
        ["Cache-Control"] = "no-store",
        ["Cross-Origin-Resource-Policy"] = roadPicture ? "cross-origin" : "same-origin",
        ["Cross-Origin-Opener-Policy"] = "same-origin",
        ["X-Frame-Options"] = "DENY",
        ["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()",
    };
}

using System.Net;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>Binding, Host, Origin and header checks of the remote display server with crafted values.</summary>
public sealed class RemoteSecurityTests
{
    [Theory]
    [InlineData("0.0.0.0", false)] [InlineData("::", false)] [InlineData("100.64.0.1", false)]
    [InlineData("2001:db8::1", false)] [InlineData("fe80::1", false)] [InlineData("8.8.8.8", false)]
    [InlineData("127.0.0.1", false)] [InlineData("192.168.0.10", true)] [InlineData("10.0.0.5", true)]
    [InlineData("172.16.4.2", true)] [InlineData("fd12:3456::1", true)]
    [InlineData("172.32.0.1", false)] [InlineData("172.15.0.1", false)] [InlineData("::ffff:192.168.0.10", true)]
    public void Lan_binding_only_private(string ip, bool ok) => Assert.Equal(ok, RemoteSecurity.IsLanBindable(IPAddress.Parse(ip)));

    [Theory]
    [InlineData("192.168.0.10:47823", true)] [InlineData("evil.example:47823", false)]
    [InlineData("192.168.0.10.nip.io:47823", false)] [InlineData("192.168.0.10:80", false)] [InlineData(null, false)]
    [InlineData("", false)] [InlineData("192.168.0.10", false)] [InlineData("localhost:47823", false)]
    public void Host_must_match_binding(string? host, bool ok) =>
        Assert.Equal(ok, RemoteSecurity.IsAllowedHost(host, new(IPAddress.Parse("192.168.0.10"), 47823, false)));

    /// <summary>Ruling R44: the loopback literals only. The name "localhost" is refused – the phone opens
    /// http://127.0.0.1:&lt;port&gt; over the cable, and a page on "localhost" may come from another app on the phone's ::1.</summary>
    [Theory]
    [InlineData("127.0.0.1:47823", true)] [InlineData("[::1]:47823", true)] [InlineData("localhost:47823", false)]
    [InlineData("127.0.0.1:80", false)] [InlineData("localhost:80", false)] [InlineData("localhost.evil.example:47823", false)]
    public void Loopback_binding_allows_the_loopback_literals_never_localhost(string host, bool ok) =>
        Assert.Equal(ok, RemoteSecurity.IsAllowedHost(host, new(IPAddress.Loopback, 47823, true)));

    [Fact]
    public void Ipv6_host_needs_brackets() =>
        Assert.True(RemoteSecurity.IsAllowedHost("[fd12:3456::1]:47823", new(IPAddress.Parse("fd12:3456::1"), 47823, false)));

    /// <summary>Crafted Host values on a LAN binding. Only the exact "address:port" passes: no userinfo, no
    /// space or tab inside, no mapped, shortened or trailing-dot spelling of the address, no leading zero in the port.</summary>
    [Theory]
    [InlineData("user@192.0.2.10:47823")] [InlineData("192.0.2.10 :47823")] [InlineData("192.0.2.10:47823 ")] [InlineData("192.0.2.10\t:47823")]
    [InlineData("\t192.0.2.10:47823")] [InlineData("[::ffff:192.0.2.10]:47823")] [InlineData("192.0.2.10.:47823")] [InlineData("192.0.2.10:047823")]
    [InlineData("192.0.2.10:47823/")] [InlineData("192.0.2.10:47823@127.0.0.1")] [InlineData("evil.example@192.0.2.10:47823")]
    public void Crafted_lan_hosts_are_refused(string host) =>
        Assert.False(RemoteSecurity.IsAllowedHost(host, new(IPAddress.Parse("192.0.2.10"), 47823, false)));

    /// <summary>Crafted Host values on the loopback binding of the USB mode. The loopback literals pass exactly
    /// as browsers send them; anything else is refused, any spelling of "localhost" included (fail closed).</summary>
    [Theory]
    [InlineData("user@127.0.0.1:47823")] [InlineData("127.0.0.1 :47823")] [InlineData("127.0.0.1\t:47823")] [InlineData("127.0.0.1:47823\t")]
    [InlineData("127.0.0.1.:47823")] [InlineData("127.0.0.1:047823")]
    [InlineData("user@localhost:47823")] [InlineData("localhost :47823")] [InlineData("localhost\t:47823")] [InlineData("localhost:47823\t")]
    [InlineData("[::ffff:127.0.0.1]:47823")] [InlineData("localhost.:47823")] [InlineData("LOCALHOST:47823")] [InlineData("Localhost:47823")]
    [InlineData("127.1:47823")] [InlineData("127.0.0.2:47823")] [InlineData("[0:0:0:0:0:0:0:1]:47823")] [InlineData("[::1]:047823")]
    public void Crafted_loopback_hosts_are_refused(string host) =>
        Assert.False(RemoteSecurity.IsAllowedHost(host, new(IPAddress.Loopback, 47823, true)));

    /// <summary>The bound address compares without regard to case (IPv6 hex digits are case-insensitive), but
    /// only in the one spelling the binding prints.</summary>
    [Fact]
    public void Bound_address_compares_case_insensitively_in_its_own_spelling_only()
    {
        var binding = new RemoteBinding(IPAddress.Parse("fd12:3456::abcd"), 47823, false);
        Assert.True(RemoteSecurity.IsAllowedHost("[FD12:3456::ABCD]:47823", binding));
        Assert.False(RemoteSecurity.IsAllowedHost("[fd12:3456:0::abcd]:47823", binding));
        Assert.False(RemoteSecurity.IsAllowedHost("[fd12:3456::abcd%3]:47823", binding));
    }

    /// <summary>Crafted Origin values. Scheme and host of an origin are case-insensitive (browsers send them in
    /// lower case); everything else must be exactly "http://" plus the checked Host.</summary>
    [Theory]
    [InlineData("http://user@192.0.2.10:47823", false)] [InlineData("http://192.0.2.10 :47823", false)] [InlineData("http://192.0.2.10:47823\t", false)]
    [InlineData(" http://192.0.2.10:47823", false)] [InlineData("http://[::ffff:192.0.2.10]:47823", false)] [InlineData("http://192.0.2.10.:47823", false)]
    [InlineData("http://192.0.2.10:47823@127.0.0.1", false)] [InlineData("http:/192.0.2.10:47823", false)] [InlineData("ws://192.0.2.10:47823", false)]
    [InlineData("HTTP://192.0.2.10:47823", true)]
    public void Crafted_origins(string origin, bool ok) => Assert.Equal(ok, RemoteSecurity.IsAllowedOrigin(origin, "192.0.2.10:47823"));

    [Theory]
    [InlineData("http://192.168.0.10:47823", true)] [InlineData("https://192.168.0.10:47823", false)]
    [InlineData("http://192.168.0.10:47823/", false)] [InlineData("http://evil.example", false)]
    [InlineData("null", false)] [InlineData("", false)] [InlineData(null, false)]
    public void Origin_must_equal_http_plus_host(string? origin, bool ok) =>
        Assert.Equal(ok, RemoteSecurity.IsAllowedOrigin(origin, "192.168.0.10:47823"));

    [Theory]
    [InlineData("same-origin", true)] [InlineData("none", true)] [InlineData("cross-site", false)]
    [InlineData("same-site", false)] [InlineData("", false)] [InlineData(null, false)]
    public void Fetch_site_must_be_same_origin(string? site, bool ok) => Assert.Equal(ok, RemoteSecurity.IsSameOriginFetch(site));

    private static string?[] One(string? value) => value == null ? [] : [value];

    /// <summary>0.1 option (a): every known Sec-Fetch-Site passes for a real top-level navigation to "/" (GET or HEAD,
    /// navigate, document) – the page Android opens through adb or a camera QR code arrives as cross-site.</summary>
    [Theory]
    [InlineData("same-origin", "GET")] [InlineData("same-site", "GET")] [InlineData("cross-site", "GET")] [InlineData("none", "GET")]
    [InlineData("same-origin", "HEAD")] [InlineData("same-site", "HEAD")] [InlineData("cross-site", "HEAD")] [InlineData("none", "HEAD")]
    public void Navigation_to_root_allows_any_known_fetch_site(string site, string method) =>
        Assert.True(RemoteSecurity.IsAllowedFetch(One(site), One("navigate"), One("document"), method, "/"));

    /// <summary>Everything that is not exactly such a navigation stays as strict as before: another site fails for every
    /// other destination, mode, path, method, a twice sent header and an unknown value.</summary>
    [Theory]
    // Destination not a document (frames fail on frame-ancestors anyway; subresources must never come from another site).
    [InlineData("cross-site", "navigate", "iframe", "GET", "/")] [InlineData("cross-site", "navigate", "embed", "GET", "/")]
    [InlineData("cross-site", "navigate", "object", "GET", "/")] [InlineData("cross-site", "no-cors", "script", "GET", "/")]
    [InlineData("cross-site", "no-cors", "image", "GET", "/")] [InlineData("cross-site", "cors", "empty", "GET", "/")]
    [InlineData("same-site", "navigate", "iframe", "GET", "/")]
    // Mode not navigate.
    [InlineData("cross-site", "no-cors", "document", "GET", "/")] [InlineData("cross-site", "cors", "document", "GET", "/")]
    [InlineData("cross-site", "same-origin", "document", "GET", "/")]
    // Mode or destination missing (the old 403 of a bare cross-site request).
    [InlineData("cross-site", null, "document", "GET", "/")] [InlineData("cross-site", "navigate", null, "GET", "/")]
    [InlineData("cross-site", null, null, "GET", "/")]
    // Any other path, also with a query, and the double slash.
    [InlineData("cross-site", "navigate", "document", "GET", "/assets/remote-Ab12Cd34.js")] [InlineData("cross-site", "navigate", "document", "GET", "/manifest.webmanifest")]
    [InlineData("cross-site", "navigate", "document", "GET", "/ws")] [InlineData("cross-site", "navigate", "document", "GET", "/m/x/y/z")]
    [InlineData("cross-site", "navigate", "document", "GET", "/api/session")] [InlineData("cross-site", "navigate", "document", "GET", "/?x=1")]
    [InlineData("cross-site", "navigate", "document", "GET", "//")] [InlineData("same-site", "navigate", "document", "GET", "/?")]
    // Other methods.
    [InlineData("cross-site", "navigate", "document", "POST", "/")] [InlineData("same-site", "navigate", "document", "PUT", "/")]
    // Unknown values and spellings.
    [InlineData("foo", "navigate", "document", "GET", "/")] [InlineData("", "navigate", "document", "GET", "/")]
    [InlineData("Cross-Site", "navigate", "document", "GET", "/")] [InlineData("cross-site", "Navigate", "document", "GET", "/")]
    [InlineData("cross-site", "navigate", "Document", "GET", "/")]
    public void Anything_but_a_navigation_to_root_from_another_site_is_refused(string site, string? mode, string? dest, string method, string target) =>
        Assert.False(RemoteSecurity.IsAllowedFetch(One(site), One(mode), One(dest), method, target));

    [Fact]
    public void Fetch_site_headers_sent_twice_are_refused()
    {
        Assert.False(RemoteSecurity.IsAllowedFetch(["same-origin", "same-origin"], One("navigate"), One("document"), "GET", "/"));
        Assert.False(RemoteSecurity.IsAllowedFetch(One("cross-site"), ["navigate", "navigate"], One("document"), "GET", "/"));
        Assert.False(RemoteSecurity.IsAllowedFetch(One("cross-site"), One("navigate"), ["document", "document"], "GET", "/"));
        // No Sec-Fetch-Site at all (WLAN-HTTP) passes as before; same-origin and none pass for every request.
        Assert.True(RemoteSecurity.IsAllowedFetch([], [], [], "GET", "/assets/remote-Ab12Cd34.js"));
        Assert.True(RemoteSecurity.IsAllowedFetch(One("same-origin"), One("no-cors"), One("script"), "GET", "/assets/remote-Ab12Cd34.js"));
        Assert.True(RemoteSecurity.IsAllowedFetch(One("none"), [], [], "GET", "/manifest.webmanifest"));
    }

    [Fact]
    public void Headers_carry_frame_ancestors_none()
    {
        var h = RemoteSecurity.Headers("192.168.0.10:47823");
        var csp = h["Content-Security-Policy"];
        Assert.Equal("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
            "font-src 'self'; connect-src 'self' ws://192.168.0.10:47823; manifest-src 'self'; frame-src 'none'; worker-src 'none'; " +
            "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'", csp);
        Assert.Equal("nosniff", h["X-Content-Type-Options"]);
        Assert.Equal("no-referrer", h["Referrer-Policy"]);
        Assert.Equal("no-store", h["Cache-Control"]);
        Assert.Equal("same-origin", h["Cross-Origin-Resource-Policy"]);
        Assert.Equal("same-origin", h["Cross-Origin-Opener-Policy"]);
        Assert.Equal("DENY", h["X-Frame-Options"]);
        Assert.Equal("camera=(), microphone=(), geolocation=()", h["Permissions-Policy"]);
    }

    /// <summary>While the remote access runs, a page of the LAN listener may also use the same server at its tailnet address
    /// and name: its socket and its pictures, nothing else.</summary>
    [Fact]
    public void The_page_at_home_may_use_the_same_server_at_its_vpn_address_and_name_only()
    {
        var vpn = new RemoteBinding(IPAddress.Parse("100.101.102.103"), 47823, false) { Vpn = true, DnsName = "pc.example-tailnet.ts.net" };
        Assert.Equal(" ws://100.101.102.103:47823 ws://pc.example-tailnet.ts.net:47823", RemoteSecurity.RoadSources(vpn, "ws"));
        Assert.Equal(" http://100.101.102.103:47823", RemoteSecurity.RoadSources(vpn with { DnsName = null }, "http"));
        Assert.Equal(" ws://[fd7a:115c:a1e0::5]:47823", RemoteSecurity.RoadSources(new RemoteBinding(IPAddress.Parse("fd7a:115c:a1e0::5"), 47823, false) { Vpn = true }, "ws"));
        // A name that is none stays out of the header; no VPN listener, nothing to add.
        Assert.Equal(" ws://100.101.102.103:47823", RemoteSecurity.RoadSources(vpn with { DnsName = "evil.example; script-src *" }, "ws"));
        Assert.Equal("", RemoteSecurity.RoadSources(null, "ws"));
        Assert.Equal("", RemoteSecurity.RoadSources(new RemoteBinding(IPAddress.Parse("192.168.0.10"), 47823, false), "ws"));
        var own = RemoteSecurity.Headers("192.168.0.10:47823");
        var page = RemoteSecurity.Headers("192.168.0.10:47823", vpn);
        var csp = page["Content-Security-Policy"];
        Assert.Contains("connect-src 'self' ws://192.168.0.10:47823 ws://100.101.102.103:47823 ws://pc.example-tailnet.ts.net:47823; manifest-src 'self'", csp);
        Assert.Contains("img-src 'self' data: blob: http://100.101.102.103:47823 http://pc.example-tailnet.ts.net:47823; font-src 'self'", csp);
        // Two sources more in two directives, and not one other change to any header.
        Assert.Equal(own["Content-Security-Policy"], csp.Replace(" ws://100.101.102.103:47823 ws://pc.example-tailnet.ts.net:47823", "")
            .Replace(" http://100.101.102.103:47823 http://pc.example-tailnet.ts.net:47823", ""));
        Assert.Equal(own.Where(h => h.Key != "Content-Security-Policy"), page.Where(h => h.Key != "Content-Security-Policy"));
        // A picture of the VPN listener may show on that page; that is all it changes.
        var picture = RemoteSecurity.Headers("100.101.102.103:47823", roadPicture: true);
        Assert.Equal("cross-origin", picture["Cross-Origin-Resource-Policy"]);
        Assert.Equal(["Cross-Origin-Resource-Policy"], picture.Where(h => RemoteSecurity.Headers("100.101.102.103:47823")[h.Key] != h.Value).Select(h => h.Key));
    }

    [Theory]
    [InlineData("http://192.168.0.10:47823", true)] [InlineData("http://10.0.0.7:47823", true)] [InlineData("http://172.16.0.9:47823", true)]
    [InlineData("http://[fd12:3456::abcd]:47823", true)] [InlineData("HTTP://192.168.0.10:47823", true)]
    // Another port, scheme or kind of address, a name, a path, an address written in another way.
    [InlineData("http://192.168.0.10:47824", false)] [InlineData("https://192.168.0.10:47823", false)] [InlineData("http://192.168.0.10", false)]
    [InlineData("http://100.101.102.103:47823", false)] [InlineData("http://127.0.0.1:47823", false)] [InlineData("http://8.8.8.8:47823", false)]
    [InlineData("http://169.254.1.1:47823", false)] [InlineData("http://homeassistant.local:47823", false)] [InlineData("http://evil.example:47823", false)]
    [InlineData("http://192.168.0.10:47823/", false)] [InlineData("http://u@192.168.0.10:47823", false)] [InlineData("http://192.168.10:47823", false)]
    [InlineData("http://0300.0250.0.012:47823", false)] [InlineData("http://3232235530:47823", false)] [InlineData("http://192.168.0.10 :47823", false)]
    [InlineData("http://[fd12:3456:0::abcd]:47823", false)] [InlineData("http://fd12:3456::abcd:47823", false)] [InlineData("http://[192.168.0.10]:47823", false)]
    [InlineData("http://:47823", false)] [InlineData("null", false)] [InlineData("", false)] [InlineData(null, false)]
    public void Only_the_page_of_a_private_address_with_the_same_port_is_the_page_at_home(string? origin, bool ok) =>
        Assert.Equal(ok, RemoteSecurity.IsHomeOrigin(origin, 47823, RemoteSecurity.IsLanBindable));
}

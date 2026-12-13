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

    [Theory]
    [InlineData("localhost:47823", true)] [InlineData("127.0.0.1:47823", true)] [InlineData("[::1]:47823", true)]
    [InlineData("localhost:80", false)] [InlineData("localhost.evil.example:47823", false)]
    public void Loopback_binding_also_allows_local_names(string host, bool ok) =>
        Assert.Equal(ok, RemoteSecurity.IsAllowedHost(host, new(IPAddress.Loopback, 47823, true)));

    [Fact]
    public void Ipv6_host_needs_brackets() =>
        Assert.True(RemoteSecurity.IsAllowedHost("[fd12:3456::1]:47823", new(IPAddress.Parse("fd12:3456::1"), 47823, false)));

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
}

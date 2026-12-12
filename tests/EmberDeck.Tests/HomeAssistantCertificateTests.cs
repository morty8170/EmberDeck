using System.Net;
using System.Net.Http;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>HTTPS with Home Assistant's own certificate: a certificate Windows does not trust is refused unless exactly its
/// fingerprint was confirmed for exactly this address; nothing ever accepts every certificate. Against local TLS test
/// servers on 127.0.0.1 with a self-signed certificate made for the test; no real installation, no real token.</summary>
public sealed class HomeAssistantCertificateTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.HaCertTests." + Guid.NewGuid().ToString("N"));
    private readonly List<HomeAssistantService> _services = [];
    public void Dispose()
    {
        foreach (var service in _services) service.Dispose();
        try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private HomeAssistantService Start(Uri url, string? pinned)
    {
        var ha = new HomeAssistantService(new NotificationCenter(_directory)) { RetryWait = _ => TimeSpan.FromMilliseconds(50) };
        _services.Add(ha);
        ha.Connect(HomeAssistantService.ValidateUrl(url.ToString()), "test-token", [], [], pinned);
        return ha;
    }

    [Fact]
    public void OnlyATrustedOrExactlyTheConfirmedCertificateIsAccepted()
    {
        using var certificate = FakeHomeAssistant.SelfSigned();
        var fingerprint = HomeAssistantService.Fingerprint(certificate);
        Assert.Equal(64, fingerprint.Length);
        Assert.True(HomeAssistantService.CertificateAccepted(certificate, SslPolicyErrors.None, null));
        Assert.False(HomeAssistantService.CertificateAccepted(certificate, SslPolicyErrors.RemoteCertificateChainErrors, null));
        Assert.True(HomeAssistantService.CertificateAccepted(certificate, SslPolicyErrors.RemoteCertificateChainErrors | SslPolicyErrors.RemoteCertificateNameMismatch, fingerprint.ToLowerInvariant()));
        Assert.False(HomeAssistantService.CertificateAccepted(certificate, SslPolicyErrors.RemoteCertificateChainErrors, new string('A', 64)));
        Assert.False(HomeAssistantService.CertificateAccepted(null, SslPolicyErrors.RemoteCertificateNotAvailable, fingerprint));
    }

    [Fact]
    public void AConfirmationBelongsToOneHttpsAddress()
    {
        var sha = new string('a', 64);
        var socket = HomeAssistantService.ValidateUrl("https://homeassistant.local:8123");
        JsonObject Pin(string address, string value) => new() { ["address"] = address, ["sha256"] = value };
        Assert.Equal(sha.ToUpperInvariant(), HomeAssistantService.PinnedCertificate(Pin("https://homeassistant.local:8123", sha), socket));
        Assert.Null(HomeAssistantService.PinnedCertificate(Pin("https://homeassistant.local:8124", sha), socket));
        Assert.Null(HomeAssistantService.PinnedCertificate(Pin("https://other.local:8123", sha), socket));
        Assert.Null(HomeAssistantService.PinnedCertificate(Pin("https://homeassistant.local:8123", "1234"), socket));
        Assert.Null(HomeAssistantService.PinnedCertificate(Pin("http://homeassistant.local:8123", sha), HomeAssistantService.ValidateUrl("http://homeassistant.local:8123")));
        Assert.Null(HomeAssistantService.PinnedCertificate(null, socket));

        var config = new JsonObject { ["enabled"] = true, ["url"] = "https://homeassistant.local:8123" };
        var stored = HomeAssistantService.Trust(config, "https://homeassistant.local:8123", string.Join(':', Enumerable.Repeat("ab", 32)));
        Assert.Equal("https://homeassistant.local:8123", stored!["address"]!.GetValue<string>());
        Assert.Equal(new string('A', 32).Replace("A", "AB"), config["certificate"]!["sha256"]!.GetValue<string>());
        Assert.Equal("Zuerst die Verbindung mit dieser Adresse speichern.", Assert.Throws<InvalidDataException>(() => HomeAssistantService.Trust(config, "https://other.local:8123", sha)).Message);
        Assert.Equal("Ungültiger Zertifikat-Fingerabdruck.", Assert.Throws<InvalidDataException>(() => HomeAssistantService.Trust(config, "https://homeassistant.local:8123", "nope")).Message);
        Assert.Null(HomeAssistantService.Trust(config, "https://homeassistant.local:8123", null));
        Assert.False(config.ContainsKey("certificate"));
        var plain = new JsonObject { ["url"] = "http://homeassistant.local:8123" };
        Assert.Equal("Ein Zertifikat gibt es nur bei einer https://-Adresse.", Assert.Throws<InvalidDataException>(() => HomeAssistantService.Trust(plain, "http://homeassistant.local:8123", sha)).Message);
    }

    [Fact]
    public async Task AnUntrustedCertificateIsRefusedBeforeTheTokenIsSent()
    {
        using var certificate = FakeHomeAssistant.SelfSigned();
        await using var server = new FakeHomeAssistant { Certificate = certificate };
        var ha = Start(server.Url, pinned: null);
        await FakeScope.Until(() => ha.Status.StartsWith("Home Assistant: Zertifikat nicht vertraut", StringComparison.Ordinal), 10000);
        Assert.True(server.Received.IsEmpty); // no WebSocket, no sign-in: the token never left
    }

    [Fact]
    public async Task TheConfirmedCertificateConnects()
    {
        using var certificate = FakeHomeAssistant.SelfSigned();
        await using var server = new FakeHomeAssistant { Certificate = certificate, States = [FakeHomeAssistant.State("light.desk", "on", "Schreibtisch")] };
        var ha = Start(server.Url, HomeAssistantService.Fingerprint(certificate));
        await FakeScope.Until(() => ha.Status == "Verbunden" && server.EntityEvents == 1, 10000);
        Assert.Equal("test-token", server.Received.First(m => m["type"]?.GetValue<string>() == "auth")["access_token"]!.GetValue<string>());
    }

    [Fact]
    public async Task AReplacedCertificateIsRefusedAndNamedAsChanged()
    {
        using var certificate = FakeHomeAssistant.SelfSigned();
        using var earlier = FakeHomeAssistant.SelfSigned();
        await using var server = new FakeHomeAssistant { Certificate = certificate };
        var ha = Start(server.Url, HomeAssistantService.Fingerprint(earlier));
        await FakeScope.Until(() => ha.Status == HomeAssistantService.CertificateChanged, 10000);
        Assert.True(server.Received.IsEmpty);
    }

    [Fact]
    public async Task TheCertificateCanBeReadForComparing()
    {
        using var certificate = FakeHomeAssistant.SelfSigned();
        await using var server = new FakeHomeAssistant { Certificate = certificate };
        var read = JsonOptions.Node(await HomeAssistantService.CertificateAsync(server.Url.ToString()));
        Assert.Equal(HomeAssistantService.Fingerprint(certificate), read["sha256"]!.GetValue<string>());
        Assert.False(read["trusted"]!.GetValue<bool>());
        Assert.Equal("homeassistant.local", read["subject"]!.GetValue<string>());
        Assert.Equal("https://" + server.Url.Authority, read["address"]!.GetValue<string>());
        Assert.True(server.Received.IsEmpty);
        Assert.Equal("Ein Zertifikat gibt es nur bei einer https://-Adresse.", (await Assert.ThrowsAsync<InvalidDataException>(() => HomeAssistantService.CertificateAsync("http://homeassistant.local:8123"))).Message);
    }

    [Fact]
    public async Task CalendarRequestsUseTheSameCertificateCheck()
    {
        // The calendar requests go through a SafeHttp client with the connection's own check, not Windows' alone.
        using var certificate = FakeHomeAssistant.SelfSigned();
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        using var stop = new CancellationTokenSource();
        var serving = Task.Run(async () =>
        {
            while (!stop.IsCancellationRequested)
            {
                using var client = await listener.AcceptTcpClientAsync(stop.Token);
                try
                {
                    await using var tls = new SslStream(client.GetStream());
                    await tls.AuthenticateAsServerAsync(new SslServerAuthenticationOptions { ServerCertificate = certificate }, stop.Token);
                    var buffer = new byte[4096]; var head = "";
                    while (!head.Contains("\r\n\r\n", StringComparison.Ordinal)) { var n = await tls.ReadAsync(buffer, stop.Token); if (n == 0) break; head += Encoding.ASCII.GetString(buffer, 0, n); }
                    await tls.WriteAsync(Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n[]"), stop.Token);
                }
                catch (Exception ex) when (ex is IOException or System.Security.Authentication.AuthenticationException) { }
            }
        });
        var url = $"https://127.0.0.1:{((IPEndPoint)listener.LocalEndpoint).Port}/api/calendars";
        try
        {
            using (var windowsOnly = SafeHttp.Create(publicOnly: false, TimeSpan.FromSeconds(10), redirects: false))
                await Assert.ThrowsAsync<HttpRequestException>(() => windowsOnly.GetStringAsync(url));
            var pinned = HomeAssistantService.Fingerprint(certificate);
            using var confirmed = SafeHttp.Create(publicOnly: false, TimeSpan.FromSeconds(10), redirects: false,
                certificate: (_, presented, _, errors) => HomeAssistantService.CertificateAccepted(presented, errors, pinned));
            Assert.Equal("[]", await confirmed.GetStringAsync(url));
        }
        finally { stop.Cancel(); listener.Stop(); try { await serving; } catch (Exception ex) when (ex is OperationCanceledException or SocketException or ObjectDisposedException) { } }
    }
}

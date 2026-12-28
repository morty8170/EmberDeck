using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>POST /api/app/notify over real HTTP on the server's three listeners: what the Android app sends arrives, everything
/// a stranger sends gets a plain refusal, and who floods one listener does not shut the others (contract-notify.md,
/// sections 2, 6, 7, 9 and 14).</summary>
public sealed class RemoteNotifyServerTests : IAsyncDisposable
{
    private const string DeviceId = "dev-AAAAAAAAAAAAAAAAAAAA";
    private static readonly byte[] Key = NotifyVectors.Run(1, 32);
    private static readonly string Id = RemoteCrypto.B64Url(NotifyVectors.Run(9, 16));

    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-notify-server-" + Guid.NewGuid().ToString("N"));
    private readonly RemoteDeviceStore _devices;
    private readonly SessionLock _session = new(() => SessionPresence.Unlocked, watch: false);
    private readonly PhoneInbox _inbox;
    private readonly AudioSpectrum _spectrum = new(() => "speakers", () => throw new InvalidOperationException("no capture in tests"));
    private readonly RemoteHub _hub;
    private readonly List<RemoteServer> _servers = [];
    private readonly HttpClient _http = new(new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false, UseProxy = false }) { Timeout = TimeSpan.FromSeconds(20) };

    public RemoteNotifyServerTests()
    {
        Directory.CreateDirectory(_dir);
        _devices = new RemoteDeviceStore(Path.Combine(_dir, RemoteDeviceStore.FileName));
        _devices.Add(new RemoteDevice(DeviceId, "Demo-Pixel", "phone", RemoteTier.Control, RemoteScopes.Default, false, null, null, Key, DateTimeOffset.UtcNow.AddDays(-3), DateTimeOffset.UtcNow.AddDays(-3)));
        _inbox = new PhoneInbox(_session, post: _ => { });
        _hub = new RemoteHub(new DemandService(), _spectrum, new NetworkService(), new HaInterest(), () => null, action => action());
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var server in _servers) await server.DisposeAsync();
        _http.Dispose();
        _inbox.Dispose();
        _session.Dispose();
        _spectrum.Dispose();
        try { Directory.Delete(_dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private static RemoteCommandTable Commands()
    {
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => (object?)true);
        return RemoteCommandTable.Build(host, () => null, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = caller => ((RemoteSession)caller).ImageBase, Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
        });
    }

    /// <summary>The three listeners, each on a free port of 127.0.0.1 standing in for its own address.</summary>
    private async Task<RemoteServer> Start(double refill = 1, bool notices = true, RemoteDeviceStore? devices = null)
    {
        devices ??= _devices;
        var server = new RemoteServer(_hub, Commands(), devices, step => step(), RemoteStatic.Empty, new RemotePictures(new RemotePictures.Sources()))
        {
            LanBindable = address => address.Equals(IPAddress.Loopback),
            VpnBindable = address => address.Equals(IPAddress.Loopback),
            RateRefill = refill,
            Notices = notices ? new RemoteNotices(devices, _inbox, _ => true) : null,
        };
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(new RemoteBinding(IPAddress.Loopback, 0, false)));
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        Assert.Equal(RemoteStartResult.Ok, await server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        return server;
    }

    private static int[] Ports(RemoteServer server) => [server.LoopbackBinding!.Port, server.Binding!.Port, server.VpnBinding!.Port];

    private async Task<(int Status, string Body, HttpResponseHeaders Headers)> Post(int port, HttpContent content, string? host = null, string? origin = null, string? site = null, HttpMethod? method = null)
    {
        using var request = new HttpRequestMessage(method ?? HttpMethod.Post, $"http://127.0.0.1:{port}/api/app/notify") { Content = content };
        if (host != null) request.Headers.Host = host;
        if (origin != null) request.Headers.TryAddWithoutValidation("Origin", origin);
        if (site != null) request.Headers.TryAddWithoutValidation("Sec-Fetch-Site", site);
        using var response = await _http.SendAsync(request);
        return ((int)response.StatusCode, await response.Content.ReadAsStringAsync(), response.Headers);
    }

    private static StringContent Json(string body) => new(body, Encoding.UTF8, "application/json");
    private Task<(int Status, string Body, HttpResponseHeaders Headers)> Post(int port, string body) => Post(port, Json(body));

    private static JsonObject Sealed(string epoch, long seq, string plain) => NotifyPhone.Request(Key, DeviceId, epoch, seq, RemoteCrypto.Random(12), plain);

    private async Task<JsonObject> Send(int port, string epoch, long seq, string plain)
    {
        var request = Sealed(epoch, seq, plain);
        var (status, body, _) = await Post(port, request.ToJsonString());
        Assert.Equal(200, status);
        var answer = NotifyPhone.Open(Key, request, JsonNode.Parse(body)!.AsObject());
        Assert.NotNull(answer);
        return JsonNode.Parse(answer)!.AsObject();
    }

    private static string List(string title) => $$"""{"all":true,"list":[{"id":"{{Id}}","app":"Chat","kind":"message","title":"{{title}}","age":0}]}""";
    private string Shown() => string.Join(",", _inbox.View()["items"]!.AsArray().Select(i => i!["title"]!.GetValue<string>()));

    /// <summary>No stand-in on either side: the app's Java code (HostRun.java) sends to this server.</summary>
    [AndroidJdkFact]
    public async Task The_android_apps_own_code_brings_notifications_to_this_host()
    {
        var server = await Start();
        using var app = AndroidAppRun.Begin(DeviceId, RemoteCrypto.B64Url(Key), $"http://127.0.0.1:{Ports(server)[1]}/");
        Assert.Equal("done ok", await app.Ask("post Familie Essen um sieben?"));
        Assert.Equal("Familie", Shown());
        Assert.Equal("done ok", await app.Ask("post Oma Bis gleich \U0001F44B"));
        Assert.Equal(["Familie", "Oma"], Shown().Split(',').Order());
        Assert.Equal("done ok", await app.Ask("drop Familie"));
        Assert.Equal("Oma", Shown());
        Assert.Equal("done ok", await app.Ask("many 40 " + new string('\u00FC', 300)));
        Assert.Equal(32, _inbox.View()["items"]!.AsArray().Count);
        Assert.Equal("done over", await app.Ask("off"));
        Assert.Equal("", Shown());
    }

    [Fact]
    public async Task The_app_reaches_the_desk_over_the_cable_the_wifi_and_the_vpn()
    {
        var server = await Start();
        var seen = _devices.Find(DeviceId)!.LastSeen;
        var hello = await Send(Ports(server)[0], RemoteCrypto.B64Url(RemoteCrypto.Random(16)), 1, "{}");
        Assert.Equal(NotifyCodes.Again, hello["code"]!.GetValue<string>());
        var epoch = hello["epoch"]!.GetValue<string>();
        // One epoch and one row of numbers, whichever way.
        var seq = 1;
        foreach (var (port, title) in Ports(server).Zip(["Kabel", "WLAN", "Unterwegs"]))
        {
            Assert.Equal(NotifyCodes.Ok, (await Send(port, epoch, seq++, List(title)))["code"]!.GetValue<string>());
            Assert.Equal(title, Shown());
        }
        // It is no sign-in: no session, no place taken, the device was not "seen".
        Assert.Equal(0, _hub.Count);
        Assert.Equal(seen, _devices.Find(DeviceId)!.LastSeen);
    }

    [Fact]
    public async Task The_answer_is_sealed_and_small_and_carries_the_servers_headers()
    {
        var server = await Start();
        var (status, body, headers) = await Post(Ports(server)[1], Sealed(NotifyVectors.Epoch, 1, "{}").ToJsonString());
        Assert.Equal(200, status);
        Assert.Equal(["v", "nonce", "data"], JsonNode.Parse(body)!.AsObject().Select(p => p.Key));
        // The app reads 1,024 bytes at most.
        Assert.True(body.Length < 1024);
        Assert.DoesNotContain("again", body, StringComparison.Ordinal);
        Assert.True(headers.Contains("Content-Security-Policy"));
        Assert.DoesNotContain(headers, h => h.Key.StartsWith("Access-Control", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task What_no_phone_of_this_pc_sent_gets_a_plain_404_and_never_a_500()
    {
        var server = await Start(refill: 1000);
        var good = Sealed(NotifyVectors.Epoch, 1, "{}");
        JsonObject With(string field, JsonNode? value)
        {
            var body = (JsonObject)good.DeepClone();
            body[field] = value;
            return body;
        }
        var text = good.ToJsonString();
        foreach (var body in new[]
        {
            "", "{", "[]", "null", "{}", With("device", "dev-CCCCCCCCCCCCCCCCCCCC").ToJsonString(), With("seq", 2).ToJsonString(), With("v", 2).ToJsonString(), With("more", 1).ToJsonString(),
            // A field twice, half a character (contract 14, host 6): both show only when they are read.
            text[..^1] + ",\"v\":1}", text.Replace("\"device\":\"dev-", "\"device\":\"\\ud800", StringComparison.Ordinal), "{\"\\ud800\":1,\"device\":1,\"epoch\":1,\"seq\":1,\"nonce\":1,\"data\":1}",
        })
            foreach (var port in Ports(server))
            {
                var (status, answer, _) = await Post(port, body);
                Assert.True(status == 404 && answer.Length == 0, $"{status} for {body}");
            }
        // Two reasons are counted for "Es klappt nicht?", with fixed words.
        Assert.Equal(3, server.Refusals.Counts[RemoteRefusalCodes.Revoked]);
        Assert.Equal(3, server.Refusals.Counts[RemoteRefusalCodes.Mac]);
        Assert.Equal("", Shown());
    }

    [Fact]
    public async Task The_checks_of_every_request_hold_here_too()
    {
        var server = await Start(refill: 1000);
        var good = Sealed(NotifyVectors.Epoch, 1, "{}").ToJsonString();
        foreach (var port in Ports(server))
        {
            Assert.Equal(403, (await Post(port, Json(good), origin: "http://evil.example")).Status);
            Assert.Equal(403, (await Post(port, Json(good), site: "cross-site")).Status);
            Assert.Equal(403, (await Post(port, Json(good), site: "none")).Status);
            Assert.Equal(421, (await Post(port, Json(good), host: "evil.example:" + port)).Status);
            Assert.Equal(415, (await Post(port, new StringContent(good, Encoding.UTF8, "text/plain"))).Status);
            Assert.Equal(413, (await Post(port, new string(' ', RemoteServer.MaxMessage + 1))).Status);
            Assert.Equal(405, (await Post(port, Json(good), method: HttpMethod.Put)).Status);
            Assert.Equal(405, (await Post(port, Json(good), method: HttpMethod.Options)).Status);
        }
        // The largest message the contract allows still fits, with the envelope around it.
        var full = "{\"list\":[],\"new\":\"" + new string('x', RemoteNotifyCrypto.MaxPlain - 20) + "\"}";
        Assert.Equal(RemoteNotifyCrypto.MaxPlain, Encoding.UTF8.GetByteCount(full));
        Assert.Equal(200, (await Post(Ports(server)[1], Sealed(NotifyVectors.Epoch, 1, full).ToJsonString())).Status);
    }

    [Fact]
    public async Task Without_a_desk_the_path_does_not_exist()
    {
        // Until the host connects it, everything is as before.
        var server = await Start(notices: false);
        foreach (var port in Ports(server))
        {
            var (status, answer, _) = await Post(port, Sealed(NotifyVectors.Epoch, 1, "{}").ToJsonString());
            Assert.True(status == 404 && answer.Length == 0, $"{status}: {answer}");
        }
        // Nobody looked at them: none of the reasons this path has was counted. Others are not its business (a stray request to a
        // port that was in use a moment ago).
        var counts = server.Refusals.Counts;
        Assert.True(new[] { RemoteRefusalCodes.Revoked, RemoteRefusalCodes.Mac, RemoteRefusalCodes.Rate }.All(code => counts.GetValueOrDefault(code) == 0), string.Join(", ", counts.Select(c => c.Key + " " + c.Value)));
    }

    [Fact]
    public async Task Who_floods_the_wifi_without_a_key_shuts_neither_cable_nor_vpn()
    {
        // Contract 14, host 8. Without refill exactly the burst passes.
        var server = await Start(refill: 0);
        var (cable, wifi, vpn) = (Ports(server)[0], Ports(server)[1], Ports(server)[2]);
        for (var i = 0; i < RemoteServer.NotifyBurst; i++) Assert.Equal(404, (await Post(wifi, "{}")).Status);
        // Refused before the body is read, whoever asks.
        Assert.Equal(429, (await Post(wifi, "{}")).Status);
        Assert.Equal(429, (await Post(wifi, Sealed(NotifyVectors.Epoch, 1, "{}").ToJsonString())).Status);
        Assert.True(server.Refusals.Counts[RemoteRefusalCodes.Rate] >= 2);
        var epoch = (await Send(cable, NotifyVectors.Epoch, 1, "{}"))["epoch"]!.GetValue<string>();
        Assert.Equal(NotifyCodes.Ok, (await Send(vpn, epoch, 1, List("Unterwegs")))["code"]!.GetValue<string>());
        // The cable proof has its own gate and keeps it.
        using var proof = await _http.PostAsync($"http://127.0.0.1:{cable}{RemoteServer.AppProofPath}", Json(new JsonObject { ["device"] = DeviceId, ["nonce"] = RemoteCrypto.B64Url(RemoteCrypto.Random(32)) }.ToJsonString()));
        Assert.Equal(HttpStatusCode.OK, proof.StatusCode);
        // A listener that starts anew does not give a new burst.
        await server.StopAsync("stopped");
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(new RemoteBinding(IPAddress.Loopback, 0, false)));
        Assert.Equal(429, (await Post(server.Binding!.Port, "{}")).Status);
    }

    [Fact]
    public async Task A_device_list_that_cannot_be_read_right_now_is_503()
    {
        var path = Path.Combine(_dir, "locked.bin");
        File.WriteAllBytes(path, [1]);
        using var hold = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None);
        var server = await Start(devices: new RemoteDeviceStore(path));
        Assert.Equal(503, (await Post(Ports(server)[1], Sealed(NotifyVectors.Epoch, 1, "{}").ToJsonString())).Status);
    }

    [Fact]
    public async Task The_connection_stays_usable_after_a_refusal()
    {
        var server = await Start();
        var port = Ports(server)[1];
        using var tcp = new TcpClient();
        await tcp.ConnectAsync(IPAddress.Loopback, port);
        var stream = tcp.GetStream();
        using var reader = new StreamReader(stream, Encoding.ASCII);
        foreach (var (type, status) in new[] { ("text/plain", "415"), ("application/json", "404"), ("application/json", "404") })
        {
            await stream.WriteAsync(Encoding.ASCII.GetBytes($"POST /api/app/notify HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: {type}\r\nContent-Length: 2\r\n\r\n{{}}"));
            Assert.Contains(" " + status + " ", await reader.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(20)), StringComparison.Ordinal);
            while (await reader.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(20)) is { Length: > 0 }) { }
        }
    }
}

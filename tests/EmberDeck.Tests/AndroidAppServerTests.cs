using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The EmberDeck app at the local server (Android app plan, lane L2): one device signs in over the cable and over
/// Wi-Fi with the same key (each listener keeps its own Host and Origin check), what the app's hello says about itself is
/// kept filtered for display and never decides anything, and the ready frame names the app version this EmberDeck ships
/// (so the app on Wi-Fi can ask for a cable visit).</summary>
public sealed class AndroidAppServerTests : IAsyncDisposable
{
    private const string DeviceId = "dev-AAAAAAAAAAAAAAAAAAAA";
    private static readonly byte[] Key = [.. Enumerable.Range(1, 32).Select(i => (byte)i)];
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(20);
    /// <summary>The hello of the app (lane L3: client = { app: bridge level, version, webview }).</summary>
    private static readonly JsonObject AppClient = new() { ["app"] = 1, ["version"] = "1.0.0", ["webview"] = "124.0.6367.82" };

    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-android-server-" + Guid.NewGuid().ToString("N"));
    private readonly RemoteDeviceStore _devices;
    private readonly DemandService _demand = new();
    private readonly AudioSpectrum _spectrum = new(() => "speakers", () => throw new InvalidOperationException("no capture in tests"));
    private readonly NetworkService _network = new();
    private readonly HaInterest _ha = new();
    private readonly RemoteHub _hub;
    private readonly List<RemoteServer> _servers = [];
    private readonly List<IDisposable> _disposables = [];

    public AndroidAppServerTests()
    {
        Directory.CreateDirectory(_dir);
        _devices = new RemoteDeviceStore(Path.Combine(_dir, RemoteDeviceStore.FileName));
        _devices.Add(new RemoteDevice(DeviceId, "Demo-Pixel", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null, Key, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow));
        _hub = new RemoteHub(_demand, _spectrum, _network, _ha, () => null, action => action());
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var server in _servers) await server.DisposeAsync();
        foreach (var item in _disposables) item.Dispose();
        _spectrum.Dispose();
        try { Directory.Delete(_dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    /* ---------------- helpers (as RemoteServerTests) ---------------- */

    private static RemoteCommandTable Commands()
    {
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => (object?)true);
        return RemoteCommandTable.Build(host, () => null, new RemoteHostHooks
        {
            Snapshot = () => [],
            ImageBase = caller => ((RemoteSession)caller).ImageBase,
            Demand = (_, _, _) => { },
            Spectrum = (_, _) => { },
            Ping = (_, _) => { },
            Watch = (_, _) => { },
            Version = "9.9.9",
        });
    }

    /// <summary>A server whose LAN listener is 127.0.0.1 standing in for a private address (bound as a LAN address: not
    /// secure, the LAN's Host check), and its USB listener.</summary>
    private async Task<RemoteServer> Start(Func<RemoteShippedApp?>? appShipped = null, double refill = 1)
    {
        var server = new RemoteServer(_hub, Commands(), _devices, step => step(), RemoteStatic.Empty, new RemotePictures(new RemotePictures.Sources()), null)
        {
            LanBindable = address => address.Equals(IPAddress.Loopback),
            AppShipped = appShipped,
            RateRefill = refill,
            // An HTTP session without its stream ends soon (the tests stop their servers at the end).
            HttpStreamGrace = TimeSpan.FromSeconds(2),
        };
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(new RemoteBinding(IPAddress.Loopback, 0, false)));
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        return server;
    }

    /// <summary>A server that confirms every pairing with everything allowed (the PC's dialog answered "Zulassen").</summary>
    private async Task<RemoteServer> StartConfirming()
    {
        var server = new RemoteServer(_hub, Commands(), _devices, step => step(), RemoteStatic.Empty, new RemotePictures(new RemotePictures.Sources()),
            _ => Task.FromResult<PairDecision?>(new PairDecision(RemoteDefaults.Everything, null)))
        {
            LanBindable = address => address.Equals(IPAddress.Loopback),
            HttpStreamGrace = TimeSpan.FromSeconds(2),
        };
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(new RemoteBinding(IPAddress.Loopback, 0, false)));
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        return server;
    }

    private static string LanHost(RemoteServer server) => "127.0.0.1:" + server.Binding!.Port;
    private static string UsbHost(RemoteServer server) => "127.0.0.1:" + server.LoopbackBinding!.Port;

    private static string Nonce() => RemoteCrypto.B64Url(RemoteCrypto.Random(16));

    private static JsonObject Hello(JsonNode? client) => new() { ["t"] = "hello", ["w"] = 412, ["h"] = 915, ["dpr"] = 2.6, ["form"] = "phone", ["client"] = client };

    private static JsonObject Auth(string nonceS, string nonceC, byte[]? key = null) =>
        new() { ["t"] = "auth", ["device"] = DeviceId, ["nonceC"] = nonceC, ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(key ?? Key, "auth", nonceS, nonceC)) };

    private sealed class Client(ClientWebSocket socket) : IDisposable
    {
        public WebSocketCloseStatus? CloseStatus { get; private set; }

        public async Task<JsonObject?> Next()
        {
            using var timeout = new CancellationTokenSource(Patience);
            using var message = new MemoryStream();
            var buffer = new byte[16384];
            while (true)
            {
                var result = await socket.ReceiveAsync(buffer, timeout.Token);
                if (result.MessageType == WebSocketMessageType.Close) { CloseStatus = result.CloseStatus; return null; }
                message.Write(buffer, 0, result.Count);
                if (result.EndOfMessage) return JsonNode.Parse(message.ToArray())!.AsObject();
            }
        }

        public Task Send(JsonNode frame) => socket.SendAsync(Encoding.UTF8.GetBytes(frame.ToJsonString()), WebSocketMessageType.Text, true, CancellationToken.None);
        public void Dispose() => socket.Dispose();
    }

    /// <summary>A WebSocket sign-in with the hello's <paramref name="client"/>: the frame after auth (ready, or null with
    /// the close code in the client).</summary>
    private async Task<(Client Client, JsonObject? Answer)> WsSignIn(string host, JsonNode? client, byte[]? key = null)
    {
        var socket = new ClientWebSocket();
        socket.Options.SetRequestHeader("Origin", "http://" + host);
        using (var timeout = new CancellationTokenSource(Patience)) await socket.ConnectAsync(new Uri($"ws://{host}/ws"), timeout.Token);
        var link = new Client(socket);
        _disposables.Add(link);
        var challenge = (await link.Next())!;
        var nonceS = challenge["nonceS"]!.GetValue<string>();
        var nonceC = Nonce();
        await link.Send(Hello(client));
        await link.Send(Auth(nonceS, nonceC, key));
        return (link, await link.Next());
    }

    private HttpClient Http()
    {
        var http = new HttpClient(new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(20) };
        _disposables.Add(http);
        return http;
    }

    private static async Task<(int Status, JsonObject? Body)> Post(HttpClient http, string host, string path, JsonNode body, string? session = null)
    {
        var port = host[(host.LastIndexOf(':') + 1)..];
        using var request = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{port}{path}") { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
        request.Headers.Host = host;
        request.Headers.TryAddWithoutValidation("Origin", "http://" + host);
        if (session != null) request.Headers.TryAddWithoutValidation("X-ED-Session", session);
        using var response = await http.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return ((int)response.StatusCode, text.StartsWith('{') ? JsonNode.Parse(text)!.AsObject() : null);
    }

    /// <summary>The HTTP sign-in of the phone page (/api/session with the hello, /api/auth): the answer to auth.</summary>
    private async Task<(int Status, JsonObject? Body)> HttpSignIn(string host, JsonNode? client)
    {
        var http = Http();
        var challenge = await Post(http, host, "/api/session", Hello(client));
        Assert.Equal(200, challenge.Status);
        var nonceS = challenge.Body!["nonceS"]!.GetValue<string>();
        return await Post(http, host, "/api/auth", Auth(nonceS, Nonce()), challenge.Body["session"]!.GetValue<string>());
    }

    private static async Task<int> GetStatus(int port, string host)
    {
        using var tcp = new TcpClient();
        await tcp.ConnectAsync(IPAddress.Loopback, port);
        var stream = tcp.GetStream();
        await stream.WriteAsync(Encoding.ASCII.GetBytes($"GET / HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n"));
        using var reader = new StreamReader(stream, Encoding.ASCII);
        var first = await reader.ReadLineAsync().WaitAsync(Patience);
        return int.Parse(first!.Split(' ')[1], System.Globalization.CultureInfo.InvariantCulture);
    }


    /// <summary>What the server keeps of the device's last hello (in memory); never the device's record (review I2).</summary>
    private static string? ClientOf(RemoteServer server) => server.Clients.TryGet(DeviceId, out var client) ? client : null;

    private static async Task Eventually(Func<bool> condition, string what)
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (!condition())
        {
            if (watch.Elapsed > Patience) Assert.Fail("Timed out waiting for: " + what);
            await Task.Delay(10);
        }
    }

    /// <summary>The device leaves (its WebSocket is cut) and the server has noticed: one session of the device fewer (a
    /// device may hold two at a time; an HTTP session stays a while without its stream).</summary>
    private async Task Leave(Client link)
    {
        var before = _hub.Sessions.Count(s => s.Device.Id == DeviceId);
        link.Dispose();
        await Eventually(() => _hub.Sessions.Count(s => s.Device.Id == DeviceId) < before, "the session gone");
    }

    /// <summary>One WebSocket sign-in that leaves again at once: the answer to auth.</summary>
    private async Task<JsonObject?> Once(string host, JsonNode? client, byte[]? key = null)
    {
        var (link, answer) = await WsSignIn(host, client, key);
        await Leave(link);
        return answer;
    }

    /// <summary>Refused by the Host check: Kestrel answers some names with 400 itself, the server the rest with 421.</summary>
    private static void Refused(int status) => Assert.Contains(status, new[] { 400, 421 });

    /* ---------------- the brief's cases ---------------- */

    [Fact]
    public async Task SameDeviceSignsInOverCableAndWifi()
    {
        // E6: the app keeps one key natively and tries the cable first, then the Wi-Fi address – one device, not two.
        var server = await Start();
        var (wifi, wifiReady) = await WsSignIn(LanHost(server), AppClient.DeepClone());
        var (cable, cableReady) = await WsSignIn(UsbHost(server), AppClient.DeepClone());
        Assert.Equal("ready", wifiReady!["t"]!.GetValue<string>());
        Assert.Equal("ready", cableReady!["t"]!.GetValue<string>());
        // Secure follows the listener the device came through.
        Assert.False(wifiReady["secure"]!.GetValue<bool>());
        Assert.True(cableReady["secure"]!.GetValue<bool>());
        Assert.Equal(2, _hub.Sessions.Count(s => s.Device.Id == DeviceId));
        Assert.Single(_devices.All);
        await Leave(wifi);
        await Leave(cable);
        // The HTTP way of each listener takes the same key too.
        Assert.Equal(200, (await HttpSignIn(LanHost(server), AppClient.DeepClone())).Status);
        Assert.Equal(200, (await HttpSignIn(UsbHost(server), AppClient.DeepClone())).Status);
        Assert.Single(_devices.All);

        // Each listener keeps its own Host check: the cable's name is not taken on the LAN listener and the other way
        // round, and a foreign name on neither.
        var lan = server.Binding!.Port;
        var usb = server.LoopbackBinding!.Port;
        Refused(await GetStatus(lan, "localhost:" + lan));
        Refused(await GetStatus(usb, "127.0.0.2:" + usb));
        Refused(await GetStatus(usb, "evil.example:" + usb));
        Refused(await GetStatus(lan, "evil.example:" + lan));
        // And its Origin check: a page of another origin does not get the cable's WebSocket.
        var foreign = new ClientWebSocket();
        _disposables.Add(foreign);
        foreign.Options.SetRequestHeader("Origin", "http://evil.example");
        await Assert.ThrowsAnyAsync<WebSocketException>(() => foreign.ConnectAsync(new Uri($"ws://{UsbHost(server)}/ws"), CancellationToken.None));
    }

    [Fact]
    public async Task ClientInfoIsFilteredAndNeverAuthorizes()
    {
        var server = await Start();
        // The app's hello: kept as one short line for display (the device bar, "Problem melden"), nothing else.
        var (link, ready) = await WsSignIn(UsbHost(server), AppClient.DeepClone());
        Assert.Equal("ready", ready!["t"]!.GetValue<string>());
        Assert.Equal("app 1.0.0 · WebView 124", ClientOf(server));
        Assert.Equal("app 1.0.0 · WebView 124", Assert.Single(_hub.Sessions).Device.LastClient);
        // The record keeps it too, through the store's own sign-in write (RemoteDeviceStore.Touch with the client,
        // integration B2), so it survives a restart of EmberDeck.
        Assert.Equal("app 1.0.0 · WebView 124", _devices.Find(DeviceId)!.LastClient);
        Assert.Equal("app 1.0.0 · WebView 124", new RemoteDeviceStore(Path.Combine(_dir, RemoteDeviceStore.FileName)).Find(DeviceId)!.LastClient);
        await Leave(link);

        // Anything else in it never gets through: only letters, digits, spaces, . · - and at most 40 characters.
        var odd = new JsonObject
        {
            ["app"] = 1, ["version"] = "1.0<script>alert(1)</script>" + new string('9', 60), ["webview"] = "124\n; reboot",
            ["tier"] = "launch", ["scopes"] = new JsonArray("photos"),
        };
        var again = await Once(LanHost(server), odd);
        Assert.Equal("view", again!["tier"]!.GetValue<string>());
        var stored = ClientOf(server)!;
        Assert.Matches("^[A-Za-z0-9 .·-]{0,40}$", stored);
        Assert.Equal("app 1.0scriptalert1s · WebView 124", stored);
        // The rights stay those of the device, whatever the hello claims.
        var device = _devices.Find(DeviceId)!;
        Assert.Equal((RemoteTier.View, RemoteScopes.Default), (device.Tier, device.Scopes));

        // The right client with a wrong key: refused, and the stored line stays as it was.
        var before = ClientOf(server);
        var (wrong, refused) = await WsSignIn(UsbHost(server), AppClient.DeepClone(), key: [.. Enumerable.Repeat((byte)7, 32)]);
        Assert.Null(refused);
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)wrong.CloseStatus!);
        Assert.Equal(before, ClientOf(server));

        // A browser (no client) or a client that is not the app's shape: no app line.
        await Once(UsbHost(server), null);
        Assert.Null(ClientOf(server));
        foreach (var shape in new JsonNode?[]
        {
            JsonValue.Create("app 1.0.0"), new JsonArray(1), new JsonObject { ["app"] = "1", ["version"] = "1.0.0", ["webview"] = "124" },
            new JsonObject { ["app"] = 0, ["version"] = "1.0.0", ["webview"] = "124" }, new JsonObject { ["app"] = 1.5, ["version"] = "1.0.0", ["webview"] = "124" },
            new JsonObject { ["app"] = 1, ["webview"] = "124" }, new JsonObject { ["app"] = 1, ["version"] = "1.0.0", ["webview"] = "new" },
            new JsonObject { ["app"] = 1, ["version"] = "<>", ["webview"] = "124" }, new JsonObject { ["app"] = 1, ["version"] = 100, ["webview"] = "124" },
        })
            Assert.Null(RemoteServer.ReadClient(Hello(shape)));
        // Read from parsed JSON as the server gets it, too.
        Assert.Equal("app 1.0.0 · WebView 124", RemoteServer.ReadClient(JsonNode.Parse(Hello(AppClient.DeepClone()).ToJsonString())!.AsObject()));
        Assert.Null(RemoteServer.ReadClient(JsonNode.Parse("""{"t":"hello","client":{"app":"1","version":"1.0.0","webview":"124"}}""")!.AsObject()));
        // The HTTP way keeps it the same.
        Assert.Equal(200, (await HttpSignIn(LanHost(server), AppClient.DeepClone())).Status);
        Assert.Equal("app 1.0.0 · WebView 124", ClientOf(server));
        Assert.Equal("app 1.0.0 · WebView 124", _devices.Find(DeviceId)!.LastClient);
    }

    [Fact]
    public async Task A_rights_change_during_sign_ins_is_never_undone()
    {
        // Review I2: the PC changes the device's rights while it signs in again and again (the app reconnecting): what
        // the PC set stays, whatever the sign-ins read before.
        var server = await Start();
        var sign = Enumerable.Range(0, 6).Select(i => HttpSignIn(i % 2 == 0 ? LanHost(server) : UsbHost(server), AppClient.DeepClone())).ToList();
        var stored = _devices.Find(DeviceId)!;
        Assert.True(_devices.Update(stored with { Tier = RemoteTier.Control, Scopes = RemoteScopes.All, PcControl = true }));
        await Task.WhenAll(sign);
        // The sign-ins wrote the hello's line with the store's own atomic write (integration B2): only the line and the
        // last sign-in change, so the rights the PC set meanwhile stay.
        var signed = _devices.Find(DeviceId)!;
        Assert.Equal((RemoteTier.Control, RemoteScopes.All, true), (signed.Tier, signed.Scopes, signed.PcControl));
        Assert.Equal("app 1.0.0 · WebView 124", signed.LastClient);
        foreach (var _ in Enumerable.Range(0, 3)) await HttpSignIn(UsbHost(server), null);
        var after = _devices.Find(DeviceId)!;
        Assert.Equal((RemoteTier.Control, RemoteScopes.All, true), (after.Tier, after.Scopes, after.PcControl));
        // A browser said nothing: no app line, in the record and in the server's memory.
        Assert.Null(after.LastClient);
        Assert.True(server.Clients.TryGet(DeviceId, out var last));
        Assert.Null(last);
    }

    [Fact]
    public async Task The_ready_frame_names_the_shipped_app_version_only_when_there_is_one()
    {
        // An app older than the one this EmberDeck ships asks for the cable, over Wi-Fi and on the road too, and says what
        // plugging in does ("App automatisch aktualisieren" on or off). Information only, for every device (also a browser).
        var with = await Start(appShipped: () => new RemoteShippedApp(3, AutoUpdate: true));
        var ready = await Once(LanHost(with), AppClient.DeepClone());
        Assert.Equal((3, true), (ready!["appShipped"]!.GetValue<int>(), ready["appAutoUpdate"]!.GetValue<bool>()));
        var manual = await Start(appShipped: () => new RemoteShippedApp(3, AutoUpdate: false));
        var http = await HttpSignIn(UsbHost(manual), null);
        Assert.Equal(200, http.Status);
        Assert.Equal((3, false), (http.Body!["appShipped"]!.GetValue<int>(), http.Body["appAutoUpdate"]!.GetValue<bool>()));

        // No verified APK in this build (RemoteController.AppForDevices gives null): the fields are left out (not 0, not null).
        var off = await Start(appShipped: () => null);
        Assert.False((await Once(UsbHost(off), AppClient.DeepClone()))!.ContainsKey("appShipped"));
        var without = await Start();
        var plain = await Once(UsbHost(without), AppClient.DeepClone());
        Assert.Equal("ready", plain!["t"]!.GetValue<string>());
        Assert.False(plain.ContainsKey("appShipped"));
        Assert.False(plain.ContainsKey("appAutoUpdate"));
        var httpPlain = await HttpSignIn(LanHost(without), AppClient.DeepClone());
        Assert.Equal(200, httpPlain.Status);
        Assert.False(httpPlain.Body!.ContainsKey("appShipped"));
    }

    /* ---------------- the cable proof (ruling R17) ---------------- */

    /// <summary>The app's native call: no Origin unless given, JSON.</summary>
    private static async Task<(int Status, JsonObject? Body)> Proof(HttpClient http, string host, string body, string? origin = null, string contentType = "application/json")
    {
        var port = host[(host.LastIndexOf(':') + 1)..];
        using var request = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{port}{RemoteServer.AppProofPath}") { Content = new StringContent(body, Encoding.UTF8, contentType) };
        request.Headers.Host = host;
        if (origin != null) request.Headers.TryAddWithoutValidation("Origin", origin);
        using var response = await http.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return ((int)response.StatusCode, text.StartsWith('{') ? JsonNode.Parse(text)!.AsObject() : null);
    }

    private static string ProofBody(string nonce, string device = DeviceId) => new JsonObject { ["device"] = device, ["nonce"] = nonce }.ToJsonString();

    private static string Expected(string nonce) =>
        RemoteCrypto.B64Url(System.Security.Cryptography.HMACSHA256.HashData(Key, Encoding.UTF8.GetBytes("emberdeck-cable-proof\n" + nonce)));

    [Fact]
    public async Task The_cable_proof_answers_on_the_loopback_listener_with_the_devices_mac()
    {
        var server = await Start();
        var http = Http();
        var nonce = RemoteCrypto.B64Url(RemoteCrypto.Random(32));
        var answer = await Proof(http, UsbHost(server), ProofBody(nonce));
        Assert.Equal(200, answer.Status);
        Assert.Equal(Expected(nonce), answer.Body!["mac"]!.GetValue<string>());
        // Only the MAC: never the key, nothing else.
        Assert.Equal(["mac"], answer.Body.Select(p => p.Key));
        Assert.DoesNotContain(RemoteCrypto.B64Url(Key), answer.Body.ToJsonString());
        // Another nonce, another MAC.
        var other = RemoteCrypto.B64Url(RemoteCrypto.Random(32));
        var second = await Proof(http, UsbHost(server), ProofBody(other));
        Assert.Equal(Expected(other), second.Body!["mac"]!.GetValue<string>());
        Assert.NotEqual(answer.Body["mac"]!.GetValue<string>(), second.Body["mac"]!.GetValue<string>());
        // An Origin may come with it, but only the loopback page's own.
        Assert.Equal(200, (await Proof(http, UsbHost(server), ProofBody(nonce), origin: "http://" + UsbHost(server))).Status);
        Assert.Equal(403, (await Proof(http, UsbHost(server), ProofBody(nonce), origin: "http://evil.example")).Status);
        // The Host check of every request applies.
        Refused((await Proof(http, "evil.example:" + server.LoopbackBinding!.Port, ProofBody(nonce))).Status);
    }

    [Fact]
    public async Task The_paired_device_is_stored_before_the_page_hears_of_it_so_its_key_proves_at_once()
    {
        // Integration B6 (L1 round 4): the app's pairing page reads its freshly saved key back only with a cable proof.
        // So the host has stored the device (and its key) before the "paired" frame goes out: a proof sent the moment
        // the frame arrives answers with the MAC of the derived key.
        var server = await StartConfirming();
        var offer = server.Pairing.Start(DateTimeOffset.UtcNow, cable: true, cableName: "Demo-Pixel", cableVia: RemotePairVia.App);
        var secret = RemoteCrypto.FromB64Url(offer.CableSecretB64!);
        var socket = new ClientWebSocket();
        socket.Options.SetRequestHeader("Origin", "http://" + UsbHost(server));
        using (var timeout = new CancellationTokenSource(Patience)) await socket.ConnectAsync(new Uri($"ws://{UsbHost(server)}/ws"), timeout.Token);
        var link = new Client(socket);
        _disposables.Add(link);
        var nonceS = (await link.Next())!["nonceS"]!.GetValue<string>();
        var nonceC = Nonce();
        await link.Send(Hello(AppClient.DeepClone()));
        await link.Send(new JsonObject { ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = "EmberDeck",
            ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, "EmberDeck")) });
        Assert.Equal("pairWait", (await link.Next())!["t"]!.GetValue<string>());
        var paired = (await link.Next())!;
        Assert.Equal("paired", paired["t"]!.GetValue<string>());
        var id = paired["device"]!.GetValue<string>();
        var key = RemoteCrypto.Hmac(secret, "key", nonceS, nonceC);
        var nonce = RemoteCrypto.B64Url(RemoteCrypto.Random(32));
        var proof = await Proof(Http(), UsbHost(server), ProofBody(nonce, id));
        Assert.Equal(200, proof.Status);
        Assert.Equal(RemoteCrypto.B64Url(System.Security.Cryptography.HMACSHA256.HashData(key, Encoding.UTF8.GetBytes("emberdeck-cable-proof\n" + nonce))), proof.Body!["mac"]!.GetValue<string>());
        // Paired as the app, with the rights the PC allowed.
        var stored = _devices.Find(id)!;
        Assert.Equal(RemoteTier.Launch, stored.Tier);
        Assert.True(stored.PcControl);
    }

    [Fact]
    public async Task The_cable_proof_does_not_exist_on_the_lan_and_says_nothing_about_unknown_devices()
    {
        // A refill far above the rate: this test is about the answers, not the rate.
        var server = await Start(refill: 1000);
        var http = Http();
        var nonce = RemoteCrypto.B64Url(RemoteCrypto.Random(32));
        // On the LAN listener the path does not exist (like any unknown path), with or without the page's Origin.
        Assert.Equal(404, (await Proof(http, LanHost(server), ProofBody(nonce))).Status);
        Assert.Equal(404, (await Proof(http, LanHost(server), ProofBody(nonce), origin: "http://" + LanHost(server))).Status);
        // Unknown or removed device, other shapes, other lengths: 404 without detail.
        foreach (var body in new[]
        {
            ProofBody(nonce, "dev-BBBBBBBBBBBBBBBBBBBB"), ProofBody(nonce, "x"), ProofBody(RemoteCrypto.B64Url(RemoteCrypto.Random(31))),
            ProofBody(RemoteCrypto.B64Url(RemoteCrypto.Random(33))), ProofBody(nonce + "="), ProofBody("not base64!"),
            new JsonObject { ["device"] = DeviceId }.ToJsonString(), new JsonObject { ["device"] = DeviceId, ["nonce"] = nonce, ["key"] = "x" }.ToJsonString(),
            new JsonObject { ["device"] = DeviceId, ["nonce"] = 5 }.ToJsonString(), "[1]", "{",
        })
        {
            var refused = await Proof(http, UsbHost(server), body);
            Assert.Equal(404, refused.Status);
            Assert.Null(refused.Body);
        }
        Assert.Equal(415, (await Proof(http, UsbHost(server), ProofBody(nonce), contentType: "text/plain")).Status);
        // Of all these, only the well-formed proof for an unknown device counts as "revoked" for the diagnosis (review
        // M-4: "Es klappt nicht?" then says to pair again); the malformed ones do not.
        Assert.Equal(1, server.Refusals.Counts[RemoteRefusalCodes.Revoked]);
        // A removed device's key proves nothing any more (review M6; a second device keeps the store's file, which is
        // then rewritten, not deleted).
        const string Other = "dev-CCCCCCCCCCCCCCCCCCCC";
        _devices.Add(new RemoteDevice(Other, "Demo-Pixel 2", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null,
            [.. Enumerable.Range(33, 32).Select(i => (byte)i)], DateTimeOffset.UtcNow, DateTimeOffset.UtcNow));
        Assert.Equal(200, (await Proof(http, UsbHost(server), ProofBody(nonce))).Status);
        Assert.True(_devices.Remove(DeviceId));
        var removed = await Proof(http, UsbHost(server), ProofBody(nonce));
        Assert.Equal((404, (JsonObject?)null), (removed.Status, removed.Body));
        Assert.Equal(2, server.Refusals.Counts[RemoteRefusalCodes.Revoked]);
        Assert.Equal(200, (await Proof(http, UsbHost(server), ProofBody(nonce, Other))).Status);
    }

    /// <summary>Pairs <paramref name="count"/> more invented phones ("Demo-Pixel 2" …) and gives their ids.</summary>
    private List<string> PairMore(int count) => Enumerable.Range(0, count).Select(i =>
    {
        var id = "dev-" + new string((char)('D' + i), 20);
        _devices.Add(new RemoteDevice(id, "Demo-Pixel " + (i + 2), "phone", RemoteTier.View, RemoteScopes.Default, false, null, null,
            [.. Enumerable.Range(64 + i, 32).Select(b => (byte)b)], DateTimeOffset.UtcNow, DateTimeOffset.UtcNow));
        return id;
    }).ToList();

    private static string NewNonce() => RemoteCrypto.B64Url(RemoteCrypto.Random(32));

    [Fact]
    public async Task The_cable_proof_has_a_rate_per_device_and_a_ceiling()
    {
        // Without refill exactly the bursts pass. One device: its own share, then 429 "rate" – another device still proves.
        var server = await Start(refill: 0);
        var http = Http();
        var other = PairMore(1)[0];
        for (var i = 0; i < RemoteServer.DeviceProofBurst; i++)
            Assert.Equal(200, (await Proof(http, UsbHost(server), ProofBody(NewNonce()))).Status);
        Assert.Equal(429, (await Proof(http, UsbHost(server), ProofBody(NewNonce()))).Status);
        Assert.Equal(200, (await Proof(http, UsbHost(server), ProofBody(NewNonce(), other))).Status);
        Assert.True(server.Refusals.Counts[RemoteRefusalCodes.Rate] >= 1);

        // The server's ceiling holds for anything, before the body is read: unknown devices and garbage use it up too.
        var flood = await Start(refill: 0);
        var used = 0;
        while (used < RemoteServer.ProofBurst) { Assert.Equal(404, (await Proof(http, UsbHost(flood), ProofBody("x", "y"))).Status); used++; }
        Assert.Equal(429, (await Proof(http, UsbHost(flood), ProofBody("x", "y"))).Status);
        Assert.Equal(429, (await Proof(http, UsbHost(flood), ProofBody(NewNonce()))).Status);
    }

    [Fact]
    public async Task Eight_phones_proving_at_once_never_meet_the_rate()
    {
        // Integration B4: every app proves each main-frame load, each key access and every 5 s. Eight phones at the cable
        // (adb reverse, one PC), each with a full burst at the same moment – a reload with its key accesses – all pass.
        // Each phone is its own WebView with a couple of connections (the server allows 32 at once).
        var server = await Start(refill: 0);
        var phones = PairMore(7).Prepend(DeviceId).ToList();
        Assert.Equal(8, phones.Count);
        var proofs = phones.SelectMany(id =>
        {
            var phone = new HttpClient(new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false, MaxConnectionsPerServer = 2 }) { Timeout = TimeSpan.FromSeconds(20) };
            _disposables.Add(phone);
            return Enumerable.Range(0, (int)RemoteServer.DeviceProofBurst).Select(_ => Proof(phone, UsbHost(server), ProofBody(NewNonce(), id)));
        }).ToList();
        var statuses = (await Task.WhenAll(proofs)).Select(r => r.Status).ToList();
        Assert.Equal(Enumerable.Repeat(200, phones.Count * (int)RemoteServer.DeviceProofBurst), statuses);
        // The average shares fit the ceiling, and the 5-s watchdog is far below a device's share.
        Assert.True(phones.Count * RemoteServer.DeviceProofsPerSecond <= RemoteServer.ProofsPerSecond);
        Assert.True(RemoteServer.DeviceProofsPerSecond >= 1);
    }
}

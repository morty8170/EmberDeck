using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The local server for phones and tablets on 127.0.0.1 (port 0): Host, Origin and Sec-Fetch checks, the fixed
/// file list, the picture capability, size and connection limits, sign-in, pairing with the PC's confirmation, rights read
/// again for every command, and the stop with bye.</summary>
public sealed class RemoteServerTests : IAsyncDisposable
{
    private const string DeviceId = "dev-AAAAAAAAAAAAAAAAAAAA";
    /// <summary>A cover key as CoverStore writes them (32 hex digits).</summary>
    private static readonly string CoverKey = Convert.ToHexString([.. Enumerable.Range(0, 16).Select(i => (byte)(i * 17))]).ToLowerInvariant();
    private static readonly byte[] Key = [.. Enumerable.Range(1, 32).Select(i => (byte)i)];
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(20);

    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-remote-server-" + Guid.NewGuid().ToString("N"));
    private readonly RemoteDeviceStore _devices;
    private readonly DemandService _demand = new();
    private readonly AudioSpectrum _spectrum = new(() => "speakers", () => throw new InvalidOperationException("no capture in tests"));
    private readonly NetworkService _network = new();
    private readonly HaInterest _ha = new();
    private readonly RemoteHub _hub;
    private readonly UiQueue _ui = new();
    private readonly List<string> _hostCalls = [];
    private readonly List<RemoteServer> _servers = [];
    private readonly List<IDisposable> _disposables = [];

    public RemoteServerTests()
    {
        Directory.CreateDirectory(_dir);
        _devices = new RemoteDeviceStore(Path.Combine(_dir, RemoteDeviceStore.FileName));
        _devices.Add(Device());
        _hub = new RemoteHub(_demand, _spectrum, _network, _ha, () => null, action => _ = _ui.Run(() => { action(); return Task.CompletedTask; }));
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var server in _servers) await server.DisposeAsync();
        foreach (var item in _disposables) item.Dispose();
        _spectrum.Dispose();
        try { Directory.Delete(_dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    /* ---------------- helpers ---------------- */

    private static RemoteDevice Device(RemoteTier tier = RemoteTier.View, RemoteScopes scopes = RemoteScopes.Default) =>
        new(DeviceId, "Testgerät", "phone", tier, scopes, false, null, null, Key, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);

    /// <summary>The UI thread of the tests: one step at a time, in order; <see cref="Hold"/> keeps it busy.</summary>
    private sealed class UiQueue
    {
        private readonly SemaphoreSlim _gate = new(1, 1);
        public int Waiting;

        public async Task Run(Func<Task> step)
        {
            Interlocked.Increment(ref Waiting);
            await _gate.WaitAsync();
            Interlocked.Decrement(ref Waiting);
            try { await step(); }
            finally { _gate.Release(); }
        }

        public async Task<IDisposable> Hold()
        {
            await _gate.WaitAsync();
            return new Release(_gate);
        }

        private sealed class Release(SemaphoreSlim gate) : IDisposable
        {
            public void Dispose() => gate.Release();
        }
    }

    private RemoteCommandTable Commands()
    {
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names)
            host.Add(name, _ =>
            {
                lock (_hostCalls) _hostCalls.Add(name);
                return name == "media.apps" ? new JsonArray(new JsonObject { ["id"] = "Spotify.exe", ["name"] = "Spotify", ["running"] = true }) : (object?)true;
            });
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

    private int HostCalls(string name) { lock (_hostCalls) return _hostCalls.Count(c => c == name); }

    /// <summary>A wwwroot as the Vite build leaves it: the phone page and its files, and files that must never be served.</summary>
    private string Wwwroot()
    {
        var root = Path.Combine(_dir, "wwwroot");
        Directory.CreateDirectory(Path.Combine(root, "assets"));
        Directory.CreateDirectory(Path.Combine(root, "icons"));
        File.WriteAllText(Path.Combine(root, "remote.html"),
            """<!doctype html><html><head><script type="module" crossorigin src="./assets/remote-Ab12Cd34.js"></script><link rel="stylesheet" href="./assets/remote-Ef56Gh78.css"><link rel="manifest" href="./manifest.webmanifest"></head><body></body></html>""");
        File.WriteAllText(Path.Combine(root, "assets", "remote-Ab12Cd34.js"), "import{a}from\"./shared-Ij90Kl12.js\";const l=()=>import(\"./lazy-Mn34Op56.js\");console.log(a,l);" + new string(' ', 4000));
        File.WriteAllText(Path.Combine(root, "assets", "shared-Ij90Kl12.js"), "export const a=1;");
        File.WriteAllText(Path.Combine(root, "assets", "lazy-Mn34Op56.js"), "export default 2;");
        File.WriteAllText(Path.Combine(root, "assets", "remote-Ef56Gh78.css"), "@font-face{src:url(./inter-Qr78St90.woff2)}body{color:red}");
        File.WriteAllBytes(Path.Combine(root, "assets", "inter-Qr78St90.woff2"), [1, 2, 3, 4]);
        File.WriteAllText(Path.Combine(root, "assets", "index-Uv12Wx34.js"), "window.chrome.webview.postMessage('PC-ONLY');");
        File.WriteAllText(Path.Combine(root, "index.html"), "<!doctype html><script src=\"./assets/index-Uv12Wx34.js\"></script>");
        File.WriteAllText(Path.Combine(root, "profile.json"), "{\"secret\":true}");
        File.WriteAllText(Path.Combine(root, "ha-token.bin"), "TOKEN");
        File.WriteAllText(Path.Combine(root, "manifest.webmanifest"), "{\"display\":\"standalone\",\"start_url\":\"./\"}");
        File.WriteAllBytes(Path.Combine(root, "icons", "icon-192.png"), [0x89, 0x50, 0x4E, 0x47]);
        File.WriteAllBytes(Path.Combine(root, "icons", "Evil Name.png"), [0x89, 0x50, 0x4E, 0x47]);
        return root;
    }

    private RemotePictures Pictures(string? mediaFolder = null) => new(new RemotePictures.Sources
    {
        Cover = key => key == CoverKey ? ([0x89, 0x50, 0x4E, 0x47, 1, 2, 3], "image/png") : null,
        MediaFolder = () => mediaFolder,
    });

    /// <summary>The LAN listener of the tests: 127.0.0.1 standing in for a private LAN address (the test PC may have none),
    /// bound as a LAN address – its sessions are not secure, its Host check is the LAN one.</summary>
    private static readonly RemoteBinding Lan = new(IPAddress.Loopback, 0, false);

    private static RemoteServer AsLan(RemoteServer server)
    {
        server.LanBindable = address => address.Equals(IPAddress.Loopback);
        return server;
    }

    private async Task<RemoteServer> Start(RemoteDeviceStore? devices = null, Func<PairRequest, Task<PairDecision?>>? confirm = null,
        TimeSpan? signIn = null, RemotePictures? pictures = null, RemoteStatic? files = null, RemoteUploads? uploads = null)
    {
        var server = AsLan(new RemoteServer(_hub, Commands(), devices ?? _devices, _ui.Run, files ?? RemoteStatic.Load(Wwwroot()), pictures ?? Pictures(), confirm) { Uploads = uploads });
        if (signIn is { } time) server.SignInTimeout = time;
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(Lan));
        return server;
    }

    private static string HostOf(RemoteServer server) => "127.0.0.1:" + server.Binding!.Port;

    private sealed record RawResponse(int Status, Dictionary<string, string> Headers, string Body);

    /// <summary>Sends a request exactly as written (no client normalises the path or adds a Host) and reads the answer.</summary>
    private static Task<RawResponse> Raw(RemoteServer server, string head) => Raw(server.Binding!.Port, head);

    private static Task<RawResponse> Raw(int port, string head) => RawBytes(port, Encoding.ASCII.GetBytes(head.Replace("\n", "\r\n") + "\r\n"));

    private static async Task<RawResponse> RawBytes(int port, byte[] bytes)
    {
        using var tcp = new TcpClient();
        await tcp.ConnectAsync(IPAddress.Loopback, port);
        var stream = tcp.GetStream();
        await stream.WriteAsync(bytes);
        using var reader = new MemoryStream();
        using var timeout = new CancellationTokenSource(Patience);
        var buffer = new byte[16384];
        try
        {
            while (true)
            {
                var read = await stream.ReadAsync(buffer, timeout.Token);
                if (read == 0) break;
                reader.Write(buffer, 0, read);
                if (Complete(reader.ToArray())) break;
            }
        }
        catch (IOException) { /* the server closed the connection */ }
        return Parse(Encoding.UTF8.GetString(reader.ToArray()));
    }

    private static RawResponse Parse(string text)
    {
        var split = text.IndexOf("\r\n\r\n", StringComparison.Ordinal);
        Assert.True(split > 0, "No HTTP answer: " + text);
        var lines = text[..split].Split("\r\n");
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in lines.Skip(1)) { var colon = line.IndexOf(':'); headers[line[..colon].Trim()] = line[(colon + 1)..].Trim(); }
        return new RawResponse(int.Parse(lines[0].Split(' ')[1]), headers, text[(split + 4)..]);
    }

    private static bool Complete(byte[] data)
    {
        var text = Encoding.ASCII.GetString(data);
        var split = text.IndexOf("\r\n\r\n", StringComparison.Ordinal);
        if (split < 0) return false;
        if (text.StartsWith("HTTP/1.1 101", StringComparison.Ordinal)) return true;
        var length = text[..split].Split("\r\n").FirstOrDefault(l => l.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase));
        return length != null && data.Length - split - 4 >= int.Parse(length["Content-Length:".Length..].Trim());
    }

    private static Task<RawResponse> Get(RemoteServer server, string path, string? host = null, string extra = "") =>
        Raw(server, $"GET {path} HTTP/1.1\nHost: {host ?? HostOf(server)}\nConnection: close\n{extra}");

    private static void AssertSecurityHeaders(RawResponse response, string host)
    {
        Assert.Contains("frame-ancestors 'none'", response.Headers["Content-Security-Policy"]);
        Assert.Contains("ws://" + host, response.Headers["Content-Security-Policy"]);
        Assert.Equal("nosniff", response.Headers["X-Content-Type-Options"]);
        Assert.Equal("DENY", response.Headers["X-Frame-Options"]);
        Assert.Equal("no-referrer", response.Headers["Referrer-Policy"]);
        Assert.False(response.Headers.ContainsKey("Server"));
        Assert.DoesNotContain(response.Headers.Keys, k => k.StartsWith("Access-Control-", StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>A WebSocket client of the test.</summary>
    private sealed class Client(ClientWebSocket socket) : IDisposable
    {
        public ClientWebSocket Socket { get; } = socket;
        public WebSocketCloseStatus? CloseStatus { get; private set; }
        public string? CloseReason { get; private set; }

        public async Task<JsonObject?> Next(TimeSpan? wait = null)
        {
            using var timeout = new CancellationTokenSource(wait ?? Patience);
            using var message = new MemoryStream();
            var buffer = new byte[16384];
            while (true)
            {
                var result = await Socket.ReceiveAsync(buffer, timeout.Token);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    CloseStatus = result.CloseStatus;
                    CloseReason = result.CloseStatusDescription;
                    return null;
                }
                message.Write(buffer, 0, result.Count);
                if (result.EndOfMessage) return JsonNode.Parse(message.ToArray())!.AsObject();
            }
        }

        /// <summary>Frames until the close; the close code is in <see cref="CloseStatus"/>.</summary>
        public async Task<List<JsonObject>> UntilClosed(TimeSpan? wait = null)
        {
            var frames = new List<JsonObject>();
            while (await Next(wait) is { } frame) frames.Add(frame);
            return frames;
        }

        public Task Send(object frame) => SendText(frame is JsonNode node ? node.ToJsonString() : System.Text.Json.JsonSerializer.Serialize(frame));
        public Task SendText(string text) => Socket.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, CancellationToken.None);
        public void Dispose() => Socket.Dispose();
    }

    private async Task<Client> Connect(RemoteServer server, string? origin = "", string? fetchSite = null, string? host = null)
    {
        host ??= HostOf(server);
        var socket = new ClientWebSocket();
        socket.Options.CollectHttpResponseDetails = true;
        if (origin != null) socket.Options.SetRequestHeader("Origin", origin == "" ? "http://" + host : origin);
        if (fetchSite != null) socket.Options.SetRequestHeader("Sec-Fetch-Site", fetchSite);
        using var timeout = new CancellationTokenSource(Patience);
        await socket.ConnectAsync(new Uri($"ws://{host}/ws"), timeout.Token);
        var client = new Client(socket);
        _disposables.Add(client);
        return client;
    }

    private static async Task<int> RefusedStatus(Func<Task> connect, ClientWebSocket socket)
    {
        await Assert.ThrowsAnyAsync<WebSocketException>(connect);
        return (int)socket.HttpStatusCode;
    }

    private sealed record SignedIn(Client Client, JsonObject Ready, byte[] SessionKey)
    {
        private long _seq;
        public Task Command(string id, string method, string args = "{}")
        {
            var seq = Interlocked.Increment(ref _seq);
            var mac = RemoteCrypto.B64Url(RemoteCrypto.Hmac(SessionKey, seq.ToString(System.Globalization.CultureInfo.InvariantCulture), method, args));
            return Client.Send(new JsonObject { ["id"] = id, ["seq"] = seq, ["method"] = method, ["a"] = args, ["mac"] = mac });
        }
    }

    private static async Task<(Client Client, string NonceS)> Challenge(Task<Client> connecting)
    {
        var client = await connecting;
        var challenge = (await client.Next())!;
        Assert.Equal("challenge", challenge["t"]!.GetValue<string>());
        Assert.Equal(1, challenge["v"]!.GetValue<int>());
        return (client, challenge["nonceS"]!.GetValue<string>());
    }

    private async Task<(Client Client, string NonceS, string NonceC)> SendAuth(RemoteServer server, byte[]? key = null, string device = DeviceId, string? host = null, JsonObject? hello = null)
    {
        var (client, nonceS) = await Challenge(Connect(server, host: host));
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        await client.Send(hello ?? (JsonObject)HelloFrame.DeepClone());
        await client.Send(new JsonObject { ["t"] = "auth", ["device"] = device, ["nonceC"] = nonceC, ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(key ?? Key, "auth", nonceS, nonceC)) });
        return (client, nonceS, nonceC);
    }

    private async Task<SignedIn> SignIn(RemoteServer server, byte[]? key = null, string device = DeviceId, string? host = null, JsonObject? hello = null)
    {
        var (client, nonceS, nonceC) = await SendAuth(server, key, device, host, hello);
        var ready = (await client.Next())!;
        Assert.Equal("ready", ready["t"]!.GetValue<string>());
        // Every ready frame answers the sign-in with the device's key (integration B13): the device trusts it only so.
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(key ?? Key, "ready", nonceS, nonceC)), ready["mac"]!.GetValue<string>());
        return new SignedIn(client, ready, RemoteCrypto.Hmac(key ?? Key, "sess", nonceS, nonceC));
    }

    private static async Task Eventually(Func<bool> condition, string what)
    {
        var watch = Stopwatch.StartNew();
        while (!condition())
        {
            if (watch.Elapsed > Patience) Assert.Fail("Timed out waiting for: " + what);
            await Task.Delay(10);
        }
    }

    /* ---------------- Host, Origin, Sec-Fetch ---------------- */

    [Fact]
    public async Task Foreign_host_is_421()
    {
        var server = await Start();
        var port = server.Binding!.Port;
        foreach (var host in new[] { "evil.example:" + port, "evil.example", "127.0.0.1", "127.0.0.1:1", "[fd12:3456::1]:" + port, "localhost.evil.example:" + port })
        {
            var response = await Get(server, "/", host);
            Assert.Equal(421, response.Status);
            // The headers carry the server's own address, never the foreign Host.
            AssertSecurityHeaders(response, HostOf(server));
            Assert.DoesNotContain("evil", response.Headers["Content-Security-Policy"]);
        }
    }

    /// <summary>Through the real server: crafted Host values never reach a page (Kestrel refuses some with
    /// 400 itself, the server the rest with 421); only spaces or tabs around the whole value pass, which HTTP strips
    /// before the value is read (they are not part of it).</summary>
    [Fact]
    public async Task Crafted_hosts_are_refused_by_the_server()
    {
        var server = await Start();
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var port = server.Binding!.Port;
        var usb = server.LoopbackBinding!.Port;
        foreach (var (listener, host) in new[] { (port, $"user@127.0.0.1:{port}"), (port, $"127.0.0.1 :{port}"), (port, $"127.0.0.1\t:{port}"),
            (port, $"[::ffff:127.0.0.1]:{port}"), (port, $"127.0.0.1.:{port}"), (port, $"localhost:{port}"),
            (usb, $"user@localhost:{usb}"), (usb, $"localhost :{usb}"), (usb, $"[::ffff:127.0.0.1]:{usb}"), (usb, $"localhost.:{usb}"),
            (usb, $"LOCALHOST:{usb}"), (usb, $"localhost\t:{usb}"), (usb, $"localhost:{usb}"), (usb, $"user@127.0.0.1:{usb}"), (usb, $"127.0.0.1.:{usb}") })
        {
            var status = (await Raw(listener, $"GET / HTTP/1.1\nHost: {host}\nConnection: close\n")).Status;
            Assert.True(status is 400 or 421, $"{host.Replace("\t", "<tab>", StringComparison.Ordinal)}: {status}");
        }
        Assert.Equal(200, (await Raw(port, $"GET / HTTP/1.1\nHost:\t127.0.0.1:{port}\t\nConnection: close\n")).Status);
        Assert.Equal(200, (await Raw(usb, $"GET / HTTP/1.1\nHost: 127.0.0.1:{usb} \nConnection: close\n")).Status);
    }

    [Fact]
    public async Task Missing_host_is_400()
    {
        var server = await Start();
        // HTTP/1.0 without Host reaches the server's own check; HTTP/1.1 with an empty Host as well.
        var none = await Raw(server, "GET / HTTP/1.0\nConnection: close\n");
        Assert.Equal(400, none.Status);
        AssertSecurityHeaders(none, HostOf(server));
        var empty = await Raw(server, "GET / HTTP/1.1\nHost: \nConnection: close\n");
        Assert.Equal(400, empty.Status);
        // HTTP/1.1 without any Host is refused by Kestrel itself (no body, no content).
        Assert.Equal(400, (await Raw(server, "GET / HTTP/1.1\nConnection: close\n")).Status);
    }

    private const string Navigation = "Sec-Fetch-Mode: navigate\nSec-Fetch-Dest: document\n";

    /// <summary>The checks of 0.1 option (a) through a real listener: <paramref name="host"/> on <paramref name="port"/>.</summary>
    private static async Task AssertCrossSiteNavigationRule(int port, string host, string cache)
    {
        Task<RawResponse> Request(string path, string extra, string method = "GET") =>
            Raw(port, $"{method} {path} HTTP/1.1\nHost: {host}\nConnection: close\n{extra}");
        // The page Android opens through adb (measured in Chrome 124: cross-site, navigate, document, no Sec-Fetch-User).
        foreach (var site in new[] { "cross-site", "same-site", "none", "same-origin" })
        {
            var page = await Request("/", $"Sec-Fetch-Site: {site}\n{Navigation}");
            Assert.True(page.Status == 200, $"{site}: {page.Status}");
            AssertSecurityHeaders(page, host);
            Assert.Equal(cache, page.Headers["Cache-Control"]);
            Assert.StartsWith("text/html", page.Headers["Content-Type"]);
        }
        Assert.Equal(200, (await Request("/", $"Sec-Fetch-Site: cross-site\n{Navigation}", "HEAD")).Status);
        // Everything else from another site stays 403.
        foreach (var (what, path, extra) in new[]
        {
            ("frame", "/", "Sec-Fetch-Site: cross-site\nSec-Fetch-Mode: navigate\nSec-Fetch-Dest: iframe\n"),
            ("no mode or dest", "/", "Sec-Fetch-Site: cross-site\n"),
            ("same-site without dest", "/", "Sec-Fetch-Site: same-site\nSec-Fetch-Mode: navigate\n"),
            ("script", "/assets/remote-Ab12Cd34.js", "Sec-Fetch-Site: cross-site\nSec-Fetch-Mode: no-cors\nSec-Fetch-Dest: script\n"),
            ("asset as navigation", "/assets/remote-Ab12Cd34.js", "Sec-Fetch-Site: cross-site\n" + Navigation),
            ("manifest", "/manifest.webmanifest", "Sec-Fetch-Site: cross-site\n" + Navigation),
            ("icon", "/icons/icon-192.png", "Sec-Fetch-Site: cross-site\nSec-Fetch-Mode: no-cors\nSec-Fetch-Dest: image\n"),
            ("query", "/?x=1", "Sec-Fetch-Site: cross-site\n" + Navigation),
            ("cors fetch", "/", "Sec-Fetch-Site: cross-site\nSec-Fetch-Mode: cors\nSec-Fetch-Dest: empty\n"),
            ("twice", "/", "Sec-Fetch-Site: cross-site\nSec-Fetch-Site: cross-site\n" + Navigation),
            ("twice same-origin", "/", "Sec-Fetch-Site: same-origin\nSec-Fetch-Site: same-origin\n"),
            ("unknown value", "/", "Sec-Fetch-Site: foo\n" + Navigation),
            ("foreign Origin", "/", "Sec-Fetch-Site: cross-site\n" + Navigation + "Origin: http://evil.example\n"),
        })
        {
            var refused = await Request(path, extra);
            Assert.True(refused.Status == 403, $"{what}: {refused.Status}");
            AssertSecurityHeaders(refused, host);
        }
        // A cross-site POST to the page never passes the fetch check (403 before the method's 405).
        Assert.Equal(403, (await Request("/", "Sec-Fetch-Site: cross-site\n" + Navigation + "Content-Length: 0\n", "POST")).Status);
        // Without Sec-Fetch-* (WLAN-HTTP) and same-origin loads nothing changes.
        Assert.Equal(200, (await Request("/", "")).Status);
        Assert.Equal(200, (await Request("/assets/remote-Ab12Cd34.js", "Sec-Fetch-Site: same-origin\nSec-Fetch-Mode: no-cors\nSec-Fetch-Dest: script\n")).Status);
        Assert.Equal(403, (await Request("/", "Origin: http://evil.example\n")).Status);
    }

    [Fact]
    public async Task Cross_site_navigation_to_root_passes_but_nothing_else()
    {
        var server = await Start();
        await AssertCrossSiteNavigationRule(server.Binding!.Port, HostOf(server), "private, max-age=31536000");
    }

    /// <summary>The same rule on the USB mode's loopback listener, with the phone's Host (127.0.0.1, adb reverse).</summary>
    [Fact]
    public async Task Cross_site_navigation_rule_is_the_same_on_the_loopback_listener()
    {
        var server = await Start();
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var port = server.LoopbackBinding!.Port;
        await AssertCrossSiteNavigationRule(port, "127.0.0.1:" + port, "no-store");
    }

    /// <summary>A 403 to a document navigation is the fixed help page: German and English, the reason code, no script and
    /// nothing of the request (under DNS rebinding a foreign page could read the body); so is a 421 (wrong address) to a
    /// document navigation, with its own code. HEAD, other destinations, the socket, /api/* and /m/ stay empty, so does
    /// 400, and so does every other 421.</summary>
    [Fact]
    public async Task Forbidden_page_is_fixed_html_without_reflection()
    {
        var server = await Start();
        var host = HostOf(server);
        const string Mark = "EVILMARK";
        var first = await Get(server, $"/?{Mark}=1", extra: $"Sec-Fetch-Site: cross-site\n{Navigation}Accept-Language: {Mark}\nX-Test: <script>{Mark}</script>\n");
        var second = await Get(server, "/assets/remote-Ab12Cd34.js?q=" + Mark, extra: $"Sec-Fetch-Site: same-site\n{Navigation}User-Agent: {Mark}\n");
        foreach (var page in new[] { first, second })
        {
            Assert.Equal(403, page.Status);
            Assert.Equal("text/html; charset=utf-8", page.Headers["Content-Type"]);
            Assert.Equal(Encoding.UTF8.GetByteCount(page.Body), int.Parse(page.Headers["Content-Length"]));
            AssertSecurityHeaders(page, host);
            Assert.Equal("no-store", page.Headers["Cache-Control"]);
            Assert.DoesNotContain(Mark, page.Body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(host, page.Body, StringComparison.Ordinal);
            Assert.DoesNotContain("<script", page.Body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("http", page.Body, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("<code>fetch-site</code>", page.Body, StringComparison.Ordinal);
            Assert.Contains("tippe sie von Hand", page.Body, StringComparison.Ordinal);
            Assert.Contains("type it into the browser's address bar by hand", page.Body, StringComparison.Ordinal);
            Assert.Contains("background:#111318", page.Body, StringComparison.Ordinal);
        }
        // The same bytes whatever the request said.
        Assert.Equal(first.Body, second.Body);
        // Without Sec-Fetch-Dest: a GET that accepts HTML gets the page with the Origin code.
        var origin = await Get(server, "/", extra: "Origin: http://evil.example\nAccept: text/html,application/xhtml+xml\n");
        Assert.Equal(403, origin.Status);
        Assert.Contains("<code>origin</code>", origin.Body, StringComparison.Ordinal);
        Assert.DoesNotContain("evil", origin.Body, StringComparison.Ordinal);

        // A wrong address (421) to a document navigation: the same fixed page with its own code and status, the headers of
        // the server's own host, nothing of the foreign host, path or headers.
        var port = server.Binding!.Port;
        var misdirected = await Get(server, $"/?{Mark}=1", $"evil-{Mark}.example:" + port, extra: $"Sec-Fetch-Site: cross-site\n{Navigation}Accept: text/html\nX-Test: {Mark}\n");
        var misdirectedToo = await Get(server, "/assets/remote-Ab12Cd34.js", "other.example:" + port, extra: "Accept: text/html\n");
        foreach (var page in new[] { misdirected, misdirectedToo })
        {
            Assert.Equal(421, page.Status);
            Assert.Equal("text/html; charset=utf-8", page.Headers["Content-Type"]);
            Assert.Equal(Encoding.UTF8.GetByteCount(page.Body), int.Parse(page.Headers["Content-Length"]));
            AssertSecurityHeaders(page, host);
            Assert.DoesNotContain(Mark, page.Body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("example", page.Body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(host, page.Body, StringComparison.Ordinal);
            Assert.DoesNotContain("<script", page.Body, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("<code>host-mismatch</code> (421)", page.Body, StringComparison.Ordinal);
            Assert.Contains("tippe sie von Hand", page.Body, StringComparison.Ordinal);
        }
        Assert.Equal(misdirected.Body, misdirectedToo.Body);

        // Empty: HEAD, other destinations, no Accept, the socket, /api/*, /m/, 400, and 421 to anything but a document
        // navigation (a script's request after DNS rebinding, HEAD, the socket, /api/*).
        foreach (var (what, response) in new[]
        {
            ("421 fetch", await Get(server, "/", "evil.example:" + port, extra: "Sec-Fetch-Site: cross-site\nSec-Fetch-Mode: cors\nSec-Fetch-Dest: empty\nAccept: text/html\n")),
            // Sec-Fetch-Dest decides when it is sent: Accept: text/html counts only without it (plain HTTP over WLAN).
            ("403 fetch", await Get(server, "/", extra: "Sec-Fetch-Site: cross-site\nSec-Fetch-Mode: cors\nSec-Fetch-Dest: empty\nAccept: text/html\n")),
            ("421 two dests", await Get(server, "/", "evil.example:" + port, extra: $"{Navigation}Sec-Fetch-Dest: empty\nAccept: text/html\n")),
            ("421 HEAD", await Raw(server, $"HEAD / HTTP/1.1\nHost: evil.example:{port}\n{Navigation}Accept: text/html\nConnection: close\n")),
            ("421 api", await Get(server, "/api/session", "evil.example:" + port, extra: $"{Navigation}Accept: text/html\n")),
            ("421 ws", await Get(server, "/ws", "evil.example:" + port, extra: $"{Navigation}Accept: text/html\n")),
            ("421 no accept", await Get(server, "/", "evil.example:" + port)),
            ("HEAD", await Raw(server, $"HEAD / HTTP/1.1\nHost: {host}\nSec-Fetch-Site: cross-site\nSec-Fetch-Mode: navigate\nSec-Fetch-Dest: iframe\nConnection: close\n")),
            ("script", await Get(server, "/assets/remote-Ab12Cd34.js", extra: "Sec-Fetch-Site: cross-site\nSec-Fetch-Mode: no-cors\nSec-Fetch-Dest: script\n")),
            ("no accept", await Get(server, "/", extra: "Sec-Fetch-Site: cross-site\n")),
            ("ws", await Get(server, "/ws", extra: $"Sec-Fetch-Site: cross-site\n{Navigation}")),
            ("api", await Get(server, "/api/session", extra: $"Sec-Fetch-Site: cross-site\n{Navigation}")),
            ("picture", await Get(server, "/m/x/cover/y", extra: $"Sec-Fetch-Site: cross-site\n{Navigation}")),
            ("400", await Raw(server, $"GET / HTTP/1.0\n{Navigation}Accept: text/html\nConnection: close\n")),
        })
        {
            Assert.True(response.Status is 403 or 400 or 421, $"{what}: {response.Status}");
            Assert.True(response.Body == "", $"{what}: has a body");
            Assert.Equal("0", response.Headers["Content-Length"]);
            AssertSecurityHeaders(response, host);
        }
    }

    /// <summary>Every refusal has a fixed code: counted per code, the last one with route class and listener, announced
    /// through Refused, and the page's delivery through DocumentServed. The log gets only the code, the route class and
    /// the listener, at most once a minute per code – never the Host, Origin or path.</summary>
    [Fact]
    public async Task Refusals_carry_fixed_codes_and_reach_the_log_throttled()
    {
        var server = await Start();
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var host = HostOf(server);
        var port = server.Binding!.Port;
        var usb = server.LoopbackBinding!.Port;
        var lines = new List<string>();
        var refused = new List<RemoteRefusal>();
        var served = new List<RemoteDocumentServed>();
        var now = new DateTimeOffset(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);
        server.RefusalLog.Clock = () => now;
        server.RefusalLog.Write = line => { lock (lines) lines.Add(line); };
        server.Refused += r => { lock (refused) refused.Add(r); };
        server.DocumentServed += d => { lock (served) served.Add(d); };

        Assert.Equal(400, (await Raw(server, "GET / HTTP/1.0\nConnection: close\n")).Status);
        Assert.Equal(421, (await Get(server, "/assets/remote-Ab12Cd34.js", "evil-canary.example:" + port)).Status);
        Assert.Equal(403, (await Get(server, "/?secret-canary=1", extra: "Sec-Fetch-Site: cross-site\n")).Status);
        Assert.Equal(403, (await Get(server, "/", extra: "Sec-Fetch-Site: cross-site\n")).Status);
        Assert.Equal(403, (await Get(server, "/", extra: "Origin: http://origin-canary.example\n")).Status);
        Assert.Equal(403, (await Post(server, "/api/session", HelloFrame.DeepClone(), origin: null)).Status);
        var socket = new ClientWebSocket();
        _disposables.Add(socket);
        socket.Options.CollectHttpResponseDetails = true;
        Assert.Equal(403, await RefusedStatus(() => socket.ConnectAsync(new Uri($"ws://{host}/ws"), CancellationToken.None), socket));
        Assert.Equal(403, (await Raw(usb, $"GET / HTTP/1.1\nHost: 127.0.0.1:{usb}\nSec-Fetch-Site: cross-site\nSec-Fetch-Mode: navigate\nSec-Fetch-Dest: iframe\nConnection: close\n")).Status);
        Assert.Equal(200, (await Raw(usb, $"GET / HTTP/1.1\nHost: 127.0.0.1:{usb}\nSec-Fetch-Site: cross-site\n{Navigation}Connection: close\n")).Status);
        Assert.Equal(200, (await Get(server, "/")).Status);
        // HEAD and the build files are not the page's delivery.
        Assert.Equal(200, (await Raw(server, $"HEAD / HTTP/1.1\nHost: {host}\nConnection: close\n")).Status);
        Assert.Equal(200, (await Get(server, "/assets/remote-Ab12Cd34.js")).Status);

        var snapshot = server.Refusals;
        Assert.Equal(RemoteRefusalCodes.All.Order(StringComparer.Ordinal), snapshot.Counts.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(1, snapshot.Counts[RemoteRefusalCodes.HostMissing]);
        Assert.Equal(1, snapshot.Counts[RemoteRefusalCodes.HostMismatch]);
        Assert.Equal(3, snapshot.Counts[RemoteRefusalCodes.FetchSite]);
        Assert.Equal(1, snapshot.Counts[RemoteRefusalCodes.Origin]);
        Assert.Equal(1, snapshot.Counts[RemoteRefusalCodes.ApiOrigin]);
        Assert.Equal(1, snapshot.Counts[RemoteRefusalCodes.WsOrigin]);
        Assert.Equal(8, snapshot.Total);
        Assert.Equal(new RemoteRefusal(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, true, now), snapshot.Last);
        Assert.Equal(now, snapshot.DocumentLoopback);
        Assert.Equal(now, snapshot.DocumentLan);
        lock (refused)
        {
            Assert.Equal(8, refused.Count);
            Assert.Equal(new[] { "doc", "asset", "doc", "doc", "doc", "api", "ws", "doc" }, refused.Select(r => r.RouteClass));
            Assert.Equal(new[] { false, false, false, false, false, false, false, true }, refused.Select(r => r.Loopback));
        }
        lock (served) Assert.Equal(new[] { true, false }, served.Select(d => d.Loopback));

        // One line per code within the minute; only fixed words.
        lock (lines)
        {
            Assert.Equal(new[]
            {
                "refused host-missing doc lan", "refused host-mismatch asset lan", "refused fetch-site doc lan", "refused origin doc lan",
                "refused api-origin api lan", "refused ws-origin ws lan",
            }, lines);
        }
        // A minute later the next one is written with the number left out (the cross-site one and the loopback one).
        now = now.AddMinutes(1);
        Assert.Equal(403, (await Get(server, "/", extra: "Sec-Fetch-Site: cross-site\n")).Status);
        lock (lines)
        {
            Assert.Equal("refused fetch-site doc lan (+2 not logged)", lines[^1]);
            var all = string.Join("\n", lines);
            foreach (var canary in new[] { "canary", "127.0.0.1", "localhost", port.ToString(System.Globalization.CultureInfo.InvariantCulture), "evil" })
                Assert.DoesNotContain(canary, all, StringComparison.OrdinalIgnoreCase);
        }

        // A failing handler never breaks the answer.
        server.Refused += _ => throw new InvalidOperationException("handler");
        server.DocumentServed += _ => throw new InvalidOperationException("handler");
        Assert.Equal(403, (await Get(server, "/", extra: "Sec-Fetch-Site: cross-site\n")).Status);
        Assert.Equal(200, (await Get(server, "/")).Status);
    }

    /// <summary>The throttle on its own: one line per code and minute, codes independent, unknown codes refused.</summary>
    [Fact]
    public void Refusal_log_writes_one_line_per_code_and_minute()
    {
        var log = new RemoteRefusalLog();
        var lines = new List<string>();
        var now = DateTimeOffset.UnixEpoch;
        log.Clock = () => now;
        log.Write = lines.Add;
        for (var i = 0; i < 1000; i++) log.Record(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Asset, false);
        log.Record(RemoteRefusalCodes.Busy, RemoteRouteClasses.Ws, true);
        Assert.Equal(new[] { "refused fetch-site asset lan", "refused busy ws loopback" }, lines);
        now = now.AddSeconds(59);
        log.Record(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, true);
        Assert.Equal(2, lines.Count);
        now = now.AddSeconds(1);
        log.Record(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, true);
        Assert.Equal("refused fetch-site doc loopback (+1000 not logged)", lines[^1]);
        Assert.Equal(1002, log.Snapshot().Counts[RemoteRefusalCodes.FetchSite]);
        Assert.Throws<ArgumentException>(() => log.Record("127.0.0.1", RemoteRouteClasses.Doc, false));
        Assert.Throws<ArgumentException>(() => log.Record(RemoteRefusalCodes.Origin, "/secret", false));
        Assert.Equal(3, lines.Count);
    }

    /// <summary>Chrome asks for /favicon.ico right after a refused page: that refusal is counted, but "last" keeps the page's
    /// (the meaningful one); an asset refusal is "last" only when nothing else was refused, or after another asset.</summary>
    [Fact]
    public void Refusal_log_keeps_the_page_refusal_as_last_over_a_following_asset()
    {
        var log = new RemoteRefusalLog { Write = _ => { } };
        log.Record(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Asset, false);
        Assert.Equal(RemoteRouteClasses.Asset, log.Snapshot().Last!.RouteClass);
        log.Record(RemoteRefusalCodes.HostMismatch, RemoteRouteClasses.Doc, true);
        log.Record(RemoteRefusalCodes.HostMismatch, RemoteRouteClasses.Asset, true);
        var snapshot = log.Snapshot();
        Assert.Equal((RemoteRefusalCodes.HostMismatch, RemoteRouteClasses.Doc), (snapshot.Last!.Code, snapshot.Last.RouteClass));
        Assert.Equal(2, snapshot.Counts[RemoteRefusalCodes.HostMismatch]);
        log.Record(RemoteRefusalCodes.WsOrigin, RemoteRouteClasses.Ws, true);
        Assert.Equal(RemoteRouteClasses.Ws, log.Snapshot().Last!.RouteClass);
    }

    /// <summary>The same through the server: a refused page and the browser's favicon request after it.</summary>
    [Fact]
    public async Task Favicon_after_a_refused_page_does_not_replace_the_last_refusal()
    {
        var server = await Start();
        Assert.Equal(403, (await Get(server, "/", extra: "Sec-Fetch-Site: cross-site\n")).Status);
        Assert.Equal(403, (await Get(server, "/favicon.ico", extra: "Sec-Fetch-Site: cross-site\n")).Status);
        var last = server.Refusals.Last!;
        Assert.Equal((RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc), (last.Code, last.RouteClass));
    }

    [Fact]
    public async Task Ws_with_foreign_origin_is_403()
    {
        var server = await Start();
        foreach (var origin in new[] { "http://evil.example", "https://" + HostOf(server), "http://localhost:" + server.Binding!.Port, "null" })
        {
            var socket = new ClientWebSocket();
            _disposables.Add(socket);
            socket.Options.CollectHttpResponseDetails = true;
            socket.Options.SetRequestHeader("Origin", origin);
            Assert.Equal(403, await RefusedStatus(() => socket.ConnectAsync(new Uri($"ws://{HostOf(server)}/ws"), CancellationToken.None), socket));
        }
        var none = new ClientWebSocket();
        _disposables.Add(none);
        none.Options.CollectHttpResponseDetails = true;
        Assert.Equal(403, await RefusedStatus(() => none.ConnectAsync(new Uri($"ws://{HostOf(server)}/ws"), CancellationToken.None), none));
    }

    [Fact]
    public async Task Ws_with_fetch_site_none_is_403()
    {
        var server = await Start();
        foreach (var site in new[] { "none", "cross-site", "same-site" })
        {
            var socket = new ClientWebSocket();
            _disposables.Add(socket);
            socket.Options.CollectHttpResponseDetails = true;
            socket.Options.SetRequestHeader("Origin", "http://" + HostOf(server));
            socket.Options.SetRequestHeader("Sec-Fetch-Site", site);
            Assert.Equal(403, await RefusedStatus(() => socket.ConnectAsync(new Uri($"ws://{HostOf(server)}/ws"), CancellationToken.None), socket));
            // The navigation exception of the page never applies to the socket.
            var navigating = new ClientWebSocket();
            _disposables.Add(navigating);
            navigating.Options.CollectHttpResponseDetails = true;
            navigating.Options.SetRequestHeader("Origin", "http://" + HostOf(server));
            navigating.Options.SetRequestHeader("Sec-Fetch-Site", site);
            navigating.Options.SetRequestHeader("Sec-Fetch-Mode", "navigate");
            navigating.Options.SetRequestHeader("Sec-Fetch-Dest", "document");
            Assert.Equal(403, await RefusedStatus(() => navigating.ConnectAsync(new Uri($"ws://{HostOf(server)}/ws"), CancellationToken.None), navigating));
        }
        var (client, _) = await Challenge(Connect(server, fetchSite: "same-origin"));
        Assert.Equal(WebSocketState.Open, client.Socket.State);
    }

    /* ---------------- files ---------------- */

    [Fact]
    public async Task Path_traversal_is_404()
    {
        var server = await Start();
        foreach (var path in new[] { "/../profile.json", "/%2e%2e/ha-token.bin", "/assets/../../x" })
            Assert.Equal(404, (await Get(server, path)).Status);
        // Nothing outside the fixed list, however it is spelled (Kestrel itself refuses some request targets with 400).
        foreach (var path in new[] { "/assets/..%2f..%2fprofile.json", "/profile.json", "/ha-token.bin", "/index.html", "/remote.html", "/assets/index-Uv12Wx34.js",
                     "/assets/%2e%2e/remote-Ab12Cd34.js", "/ASSETS/remote-Ab12Cd34.js", "/assets\\remote-Ab12Cd34.js", "/icons/Evil%20Name.png",
                     "//assets/remote-Ab12Cd34.js", "/m/../remote.html", "/assets/remote-Ab12Cd34.js%00",
                     // NTFS stream and short (8.3) names of files that are served, and of files that never are.
                     "/assets/remote-Ab12Cd34.js::$DATA", "/assets/remote-Ab12Cd34.js:$DATA", "/assets/REMOTE~1.JS", "/REMOTE~1.HTM", "/PROFIL~1.JSO", "/HA-TOK~1.BIN",
                     "/manifest.webmanifest::$DATA", "/icons/ICON-1~1.PNG" })
        {
            var response = await Get(server, path);
            Assert.True(response.Status is 404 or 400, $"{path}: {response.Status}");
            Assert.DoesNotContain("secret", response.Body);
            Assert.DoesNotContain("TOKEN", response.Body);
            Assert.DoesNotContain("PC-ONLY", response.Body);
        }
    }

    [Fact]
    public async Task Static_files_come_only_from_the_phone_build()
    {
        var files = RemoteStatic.Load(Wwwroot());
        Assert.Equal(
            new[] { "/", "/assets/inter-Qr78St90.woff2", "/assets/lazy-Mn34Op56.js", "/assets/remote-Ab12Cd34.js", "/assets/remote-Ef56Gh78.css", "/assets/shared-Ij90Kl12.js", "/icons/icon-192.png", "/manifest.webmanifest" },
            files.Paths.Order(StringComparer.Ordinal));
        var server = await Start(files: files);

        var page = await Get(server, "/");
        Assert.Equal(200, page.Status);
        Assert.StartsWith("text/html", page.Headers["Content-Type"]);
        Assert.Equal("private, max-age=31536000", page.Headers["Cache-Control"]);
        AssertSecurityHeaders(page, HostOf(server));

        var script = await Get(server, "/assets/remote-Ab12Cd34.js?v=1");
        Assert.Equal(200, script.Status);
        Assert.Equal("private, max-age=31536000, immutable", script.Headers["Cache-Control"]);
        Assert.StartsWith("text/javascript", script.Headers["Content-Type"]);
        Assert.False(script.Headers.ContainsKey("Content-Encoding"));

        var compressed = await Get(server, "/assets/remote-Ab12Cd34.js", extra: "Accept-Encoding: gzip, br\n");
        Assert.Equal("br", compressed.Headers["Content-Encoding"]);
        Assert.Equal("Accept-Encoding", compressed.Headers["Vary"]);
        var gzip = await Get(server, "/assets/remote-Ab12Cd34.js", extra: "Accept-Encoding: br;q=0, gzip\n");
        Assert.Equal("gzip", gzip.Headers["Content-Encoding"]);

        var manifest = await Get(server, "/manifest.webmanifest");
        Assert.Equal("application/manifest+json", manifest.Headers["Content-Type"]);
        Assert.Equal("private, max-age=31536000", manifest.Headers["Cache-Control"]);
        Assert.Equal("image/png", (await Get(server, "/icons/icon-192.png")).Headers["Content-Type"]);
        Assert.Equal(200, (await Raw(server, $"HEAD / HTTP/1.1\nHost: {HostOf(server)}\nConnection: close\n")).Status);
    }

    [Fact]
    public async Task No_phone_page_serves_nothing()
    {
        var server = await Start(files: RemoteStatic.Load(Path.Combine(_dir, "missing")));
        Assert.Equal(404, (await Get(server, "/")).Status);
    }

    [Fact]
    public async Task Options_is_405_without_cors_headers()
    {
        var server = await Start();
        var response = await Raw(server, $"OPTIONS /ws HTTP/1.1\nHost: {HostOf(server)}\nOrigin: http://{HostOf(server)}\nAccess-Control-Request-Method: GET\nConnection: close\n");
        Assert.Equal(405, response.Status);
        AssertSecurityHeaders(response, HostOf(server));
        Assert.Equal(405, (await Raw(server, $"OPTIONS * HTTP/1.1\nHost: {HostOf(server)}\nConnection: close\n")).Status);
    }

    [Fact]
    public async Task Post_is_405()
    {
        var server = await Start();
        foreach (var method in new[] { "POST", "PUT", "DELETE", "PATCH" })
        {
            var response = await Raw(server, $"{method} / HTTP/1.1\nHost: {HostOf(server)}\nContent-Length: 0\nConnection: close\n");
            Assert.Equal(405, response.Status);
            Assert.Equal("GET, HEAD", response.Headers["Allow"]);
            AssertSecurityHeaders(response, HostOf(server));
        }
    }

    [Fact]
    public async Task Every_response_has_security_headers()
    {
        var server = await Start();
        var host = HostOf(server);
        var ok = await Get(server, "/");
        var forbidden = await Get(server, "/", extra: "Sec-Fetch-Site: cross-site\n");
        var missing = await Get(server, "/nothing-here");
        var misdirected = await Get(server, "/", "evil.example:" + server.Binding!.Port);
        Assert.Equal(new[] { 200, 403, 404, 421 }, new[] { ok.Status, forbidden.Status, missing.Status, misdirected.Status });
        foreach (var response in new[] { ok, forbidden, missing, misdirected }) AssertSecurityHeaders(response, host);
        // The upgrade answer carries them too (the handshake key of RFC 6455's example).
        var handshakeKey = Convert.ToBase64String(Encoding.ASCII.GetBytes("the sample nonce"));
        var upgrade = await Raw(server, $"GET /ws HTTP/1.1\nHost: {host}\nOrigin: http://{host}\nConnection: Upgrade\nUpgrade: websocket\nSec-WebSocket-Version: 13\nSec-WebSocket-Key: {handshakeKey}\nSec-WebSocket-Extensions: permessage-deflate\n");
        Assert.Equal(101, upgrade.Status);
        AssertSecurityHeaders(upgrade, host);
        // permessage-deflate is never agreed.
        Assert.False(upgrade.Headers.ContainsKey("Sec-WebSocket-Extensions"));
    }

    /* ---------------- pictures ---------------- */

    [Fact]
    public async Task Image_cap_dies_with_session()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        var cap = signedIn.Ready["cap"]!.GetValue<string>();
        Assert.True(RemoteCrypto.TryFromB64Url(cap, 16, out _));

        var picture = await Get(server, $"/m/{cap}/cover/{CoverKey}");
        Assert.Equal(200, picture.Status);
        Assert.Equal("image/png", picture.Headers["Content-Type"]);
        AssertSecurityHeaders(picture, HostOf(server));
        Assert.Equal(404, (await Get(server, $"/m/{cap}/cover/{CoverKey[..31]}0")).Status);
        Assert.Equal(404, (await Get(server, $"/m/{RemoteCrypto.B64Url(new byte[16])}/cover/{CoverKey}")).Status);
        Assert.Equal(404, (await Get(server, $"/m/{cap}/wallpaper/{CoverKey}")).Status);

        await signedIn.Client.Socket.CloseAsync(WebSocketCloseStatus.NormalClosure, null, CancellationToken.None);
        await Eventually(() => _hub.Count == 0, "session gone");
        Assert.Equal(404, (await Get(server, $"/m/{cap}/cover/{CoverKey}")).Status);
    }

    [Fact]
    public async Task Picture_keys_are_never_paths()
    {
        var media = Path.Combine(_dir, "backgrounds");
        Directory.CreateDirectory(media);
        File.WriteAllBytes(Path.Combine(media, "Urlaub 2024.png"), [0x89, 0x50, 0x4E, 0x47]);
        File.WriteAllBytes(Path.Combine(media, "clip.mp4"), [0, 0, 0, 0x18]);
        File.WriteAllText(Path.Combine(_dir, "secret.png"), "SECRET");
        var pictures = Pictures(media);

        Assert.Equal(Path.Combine(media, "Urlaub 2024.png"), pictures.TryRead("media", "Urlaub%202024.png")?.FilePath);
        foreach (var key in new[] { "Urlaub 2024.png", "Urlaub%25202024.png", "..%2Fsecret.png", "%2e%2e/secret.png", "../secret.png", "..", "clip.mp4",
                     "Urlaub%202024.png/", "%5Csecret.png", "C%3A%5Csecret.png", "a//b", "%0asecret.png", "%zz.png", "" })
            Assert.Null(pictures.TryRead("media", key));
        Assert.Null(pictures.TryRead("slides", "Urlaub%202024.png"));
        Assert.Null(pictures.TryRead("cover", CoverKey.ToUpperInvariant()));
        Assert.Null(pictures.TryRead("evil", CoverKey));

        // Through the server: a photo art needs the Photos data area, which the default device lacks.
        var server = await Start(pictures: pictures);
        var cap = (await SignIn(server)).Ready["cap"]!.GetValue<string>();
        Assert.Equal(200, (await Get(server, $"/m/{cap}/media/Urlaub%202024.png")).Status);
        Assert.Equal(404, (await Get(server, $"/m/{cap}/media/..%2Fsecret.png")).Status);
        Assert.Equal(404, (await Get(server, $"/m/{cap}/media/../../secret.png")).Status);
        Assert.Equal(404, (await Get(server, $"/m/{cap}/media/URLAUB~1.PNG")).Status);
        Assert.Equal(404, (await Get(server, $"/m/{cap}/slides/Urlaub%202024.png")).Status);
    }

    /// <summary>A junction (no administrator rights needed), made with cmd's mklink.</summary>
    /// <summary>A junction, when the file system allows one (finding A3-6: some test machines do not, e.g. FAT or a
    /// restricted temp folder); the caller then checks the rest without it.</summary>
    private static bool TryJunction(string link, string target)
    {
        try
        {
            using var mklink = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), $"/c mklink /J \"{link}\" \"{target}\"")
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
            })!;
            mklink.WaitForExit(10_000);
        }
        catch (System.ComponentModel.Win32Exception) { return false; }
        return Directory.Exists(link) && File.GetAttributes(link).HasFlag(FileAttributes.ReparsePoint);
    }

    [Fact]
    public async Task Photo_keys_reach_only_listed_pictures()
    {
        const string Id = "0123456789abcdef";
        var folder = Path.Combine(_dir, "frame");
        var outside = Path.Combine(_dir, "outside");
        Directory.CreateDirectory(Path.Combine(folder, "Sommer 2024"));
        Directory.CreateDirectory(Path.Combine(folder, "a", "b", "c"));
        Directory.CreateDirectory(outside);
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        File.WriteAllBytes(Path.Combine(folder, "Strand.png"), png);
        File.WriteAllBytes(Path.Combine(folder, "Sommer 2024", "Berg.png"), png);
        // Three folders deep: the frame does not list it (two levels of sub-folders at most).
        File.WriteAllBytes(Path.Combine(folder, "a", "b", "c", "tief.png"), png);
        File.WriteAllBytes(Path.Combine(outside, "geheim.png"), png);
        // Without a junction the key below still must not reach the outside picture; it just proves less.
        var linked = TryJunction(Path.Combine(folder, "link"), outside);
        var registry = Path.Combine(_dir, "photos.json");
        File.WriteAllText(registry, System.Text.Json.JsonSerializer.Serialize(
            new Dictionary<string, PhotoService.Source> { [Id] = new(folder, null, "frame", DateTimeOffset.UtcNow) }, JsonOptions.Default));
        var photos = new PhotoService(registry);
        var pictures = new RemotePictures(new RemotePictures.Sources { PhotoList = photos.Handed });

        Assert.Equal("image/png", pictures.TryRead("photos", Id + "/Strand.png")?.ContentType);
        Assert.NotNull(pictures.TryRead("photos", Id + "/Sommer%202024/Berg.png"));
        foreach (var key in new[] { "/link/geheim.png", "/a/b/c/tief.png", "/Sommer%202024/../Strand.png", "/SOMMER~1/Berg.png", "/strand.png",
                     "/Strand.png::$DATA", "/Strand.png%3A%3A%24DATA", "/Sommer 2024/Berg.png", "/Sommer%2B2024/Berg.png", "/..%2F..%2Foutside%2Fgeheim.png" })
            Assert.Null(pictures.TryRead("photos", Id + key));
        Assert.Null(pictures.TryRead("photos", "ffffffffffffffff/Strand.png"));

        // Through the server, for a device with the Photos data area.
        Assert.True(_devices.Update(Device(scopes: RemoteScopes.Default | RemoteScopes.Photos)));
        var server = await Start(pictures: pictures);
        var cap = (await SignIn(server)).Ready["cap"]!.GetValue<string>();
        Assert.Equal(200, (await Get(server, $"/m/{cap}/photos/{Id}/Strand.png")).Status);
        Assert.Equal(404, (await Get(server, $"/m/{cap}/photos/{Id}/link/geheim.png")).Status);
        Assert.Equal(404, (await Get(server, $"/m/{cap}/photos/{Id}/a/b/c/tief.png")).Status);
        if (linked) Assert.True(File.Exists(Path.Combine(folder, "link", "geheim.png")), "the junction leads outside");
    }

    /* ---------------- WebSocket limits ---------------- */

    [Fact]
    public async Task Ws_without_auth_closes_after_5s_without_data()
    {
        var server = await Start();
        var time = new SteppedTime();
        server.Time = time;
        Assert.Equal(TimeSpan.FromSeconds(5), server.SignInTimeout);
        var (client, _) = await Challenge(Connect(server));
        await Eventually(() => time.Running == 1, "the sign-in time runs");
        time.Advance(server.SignInTimeout - TimeSpan.FromMilliseconds(1));
        Assert.Equal(1, time.Running); // still waiting for the sign-in
        time.Advance(TimeSpan.FromMilliseconds(1));
        var frames = await client.UntilClosed();
        Assert.Empty(frames);
        Assert.Equal(RemoteCloseCodes.SignInTimeout, (int)client.CloseStatus!);
    }

    [Fact]
    public async Task Message_over_64kb_closes_1009()
    {
        var server = await Start();
        var (client, _) = await Challenge(Connect(server));
        await client.SendText("\"" + new string('x', RemoteServer.MaxMessage) + "\"");
        Assert.Empty(await client.UntilClosed());
        Assert.Equal(1009, (int)client.CloseStatus!);

        // After sign-in as well.
        var signedIn = await SignIn(server);
        await signedIn.Client.SendText(new string(' ', RemoteServer.MaxMessage + 1));
        await signedIn.Client.UntilClosed();
        Assert.Equal(1009, (int)signedIn.Client.CloseStatus!);
    }

    private Task<int> Refused(RemoteServer server)
    {
        var socket = new ClientWebSocket();
        _disposables.Add(socket);
        socket.Options.CollectHttpResponseDetails = true;
        socket.Options.SetRequestHeader("Origin", "http://" + HostOf(server));
        return RefusedStatus(() => socket.ConnectAsync(new Uri($"ws://{HostOf(server)}/ws"), CancellationToken.None), socket);
    }

    private async Task Eventually(Func<Task> attempt)
    {
        var watch = Stopwatch.StartNew();
        while (true)
        {
            try { await attempt(); return; }
            catch (WebSocketException) when (watch.Elapsed < Patience) { await Task.Delay(50); }
        }
    }

    [Fact]
    public async Task Seventeenth_connection_is_refused()
    {
        // 16 signed-in sessions: eight devices with two each.
        var ids = Enumerable.Range(0, 8).Select(i => $"dev-{(char)('B' + i)}AAAAAAAAAAAAAAAAAAA").ToList();
        foreach (var id in ids) _devices.Add(Device() with { Id = id });
        var server = await Start();
        var sessions = new List<SignedIn>();
        foreach (var id in ids) { sessions.Add(await SignIn(server, device: id)); sessions.Add(await SignIn(server, device: id)); }
        Assert.Equal(RemoteServer.MaxConnections, _hub.Count);

        Assert.Equal(503, await Refused(server));

        // A place that becomes free can be used again.
        await sessions[0].Client.Socket.CloseAsync(WebSocketCloseStatus.NormalClosure, null, CancellationToken.None);
        await Eventually(() => Challenge(Connect(server)));
    }

    [Fact]
    public async Task Ninth_connection_not_signed_in_is_refused()
    {
        var server = await Start(signIn: TimeSpan.FromSeconds(30));
        var waiting = new List<Client>();
        for (var i = 0; i < RemoteServer.MaxUnsignedConnections; i++) waiting.Add((await Challenge(Connect(server))).Client);
        Assert.Equal(503, await Refused(server));

        // A device that signs in gives its place back: strangers cannot keep the paired devices out.
        await waiting[0].Socket.CloseAsync(WebSocketCloseStatus.NormalClosure, null, CancellationToken.None);
        await Eventually(async () => await SignIn(server));
        await Eventually(() => Challenge(Connect(server)));
        Assert.Equal(503, await Refused(server));
    }

    [Fact]
    public async Task Fifth_session_of_a_device_is_refused()
    {
        var server = await Start();
        for (var i = 0; i < RemoteServer.MaxSessionsPerDevice; i++) await SignIn(server);
        var (client, _, _) = await SendAuth(server);
        Assert.Empty(await client.UntilClosed());
        Assert.Equal(RemoteCloseCodes.TooManyAttempts, (int)client.CloseStatus!);
        // Two ways to the PC, each perhaps with a predecessor that has not timed out yet; never more.
        Assert.Equal(4, _hub.Count);
    }

    [Fact]
    public async Task Command_flood_closes_4429()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        for (var i = 0; i < RemoteServer.FrameBurst + 20; i++) await signedIn.Client.Send(new JsonObject { ["t"] = "ping" });
        await signedIn.Client.UntilClosed();
        Assert.Equal(RemoteCloseCodes.TooManyAttempts, (int)signedIn.Client.CloseStatus!);
    }

    [Fact]
    public async Task Commands_over_the_rate_are_dropped_then_4429()
    {
        var server = await Start();
        // No refill (finding A3-5): exactly the burst runs, however slow the machine is; the frame limit (100) is never
        // reached on the way (90 frames).
        server.RateRefill = 0;
        var signedIn = await SignIn(server);
        // A page start's burst runs completely.
        for (var i = 0; i < RemoteServer.CommandBurst; i++) await signedIn.Command("b" + i, "media.apps");
        for (var i = 0; i < RemoteServer.CommandBurst; i++) Assert.Null((await signedIn.Client.Next())!["error"]);
        // Then the rest is dropped and lasting load closes.
        for (var i = 0; i < RemoteServer.DropsToClose + 10; i++) await signedIn.Command("c" + i, "media.apps");
        await signedIn.Client.UntilClosed();
        Assert.Equal(RemoteCloseCodes.TooManyAttempts, (int)signedIn.Client.CloseStatus!);
        Assert.Equal(RemoteServer.CommandBurst, HostCalls("media.apps"));
    }

    [Fact]
    public async Task Unreadable_device_list_during_a_command_closes_1011()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        // RemoteDeviceStore throws this while its file cannot be read (another program holds it).
        server.FindDevice = _ => throw new InvalidOperationException("Die Liste der gekoppelten Geräte ist gerade nicht lesbar. Bitte versuche es gleich noch einmal.");
        await signedIn.Command("c1", "media.apps");
        Assert.Empty(await signedIn.Client.UntilClosed());
        Assert.Equal(WebSocketCloseStatus.InternalServerError, signedIn.Client.CloseStatus);
        Assert.Equal(0, HostCalls("media.apps"));
        Assert.Single(_devices.All);
    }

    [Fact]
    public async Task Failing_request_is_500_with_security_headers()
    {
        var pictures = new RemotePictures(new RemotePictures.Sources { Cover = _ => throw new InvalidOperationException("broken store") });
        var server = await Start(pictures: pictures);
        var cap = (await SignIn(server)).Ready["cap"]!.GetValue<string>();
        var response = await Get(server, $"/m/{cap}/cover/{CoverKey}");
        Assert.Equal(500, response.Status);
        AssertSecurityHeaders(response, HostOf(server));
        Assert.DoesNotContain("broken", response.Body);
    }

    /* ---------------- sign-in and commands ---------------- */

    [Fact]
    public async Task Ready_carries_rights_cap_and_version()
    {
        var server = await Start();
        var opened = new List<string>();
        server.SessionOpened += id => { lock (opened) opened.Add(id); };
        var ready = (await SignIn(server)).Ready;
        Assert.Equal("view", ready["tier"]!.GetValue<string>());
        Assert.Equal(new[] { "system", "media", "weather", "games", "homeAssistant", "agents" }, ready["scopes"]!.AsArray().Select(s => s!.GetValue<string>()));
        // The LAN listener never makes a secure session (SR-25); the USB mode's loopback does (Loopback_session_is_secure).
        Assert.False(ready["secure"]!.GetValue<bool>());
        Assert.False(Assert.Single(_hub.Sessions).Secure);
        Assert.Null(ready["layout"]);
        Assert.Equal(AppInfo.Version, ready["appVersion"]!.GetValue<string>());
        // Its own grants and stored name: the device names the way to a refused right (R43) and shows them in its sheet.
        Assert.Equal("Testgerät", ready["name"]!.GetValue<string>());
        Assert.False(ready["haScripts"]!.GetValue<bool>());
        Assert.False(ready["pcActions"]!.GetValue<bool>());
        await Eventually(() => { lock (opened) return opened.SequenceEqual(new[] { DeviceId }); }, "SessionOpened");
    }

    [Fact]
    public async Task Wrong_key_closes_4401_and_unknown_device_4403()
    {
        var server = await Start();
        var (wrong, _, _) = await SendAuth(server, key: [.. Enumerable.Repeat((byte)9, 32)]);
        Assert.Empty(await wrong.UntilClosed());
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)wrong.CloseStatus!);
        var (unknown, _, _) = await SendAuth(server, device: "dev-ZZZZZZZZZZZZZZZZZZZZ");
        Assert.Empty(await unknown.UntilClosed());
        Assert.Equal(RemoteCloseCodes.Revoked, (int)unknown.CloseStatus!);
        Assert.Equal(0, _hub.Count);
    }

    [Fact]
    public async Task Command_runs_on_the_ui_queue_and_answers()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        await signedIn.Command("c1", "media.apps");
        var answer = (await signedIn.Client.Next())!;
        Assert.Equal("c1", answer["id"]!.GetValue<string>());
        Assert.Null(answer["error"]);
        Assert.Equal("Spotify", answer["result"]![0]!["name"]!.GetValue<string>());

        // Not on the allowlist, and a replayed seq is dropped without an answer.
        await signedIn.Command("c2", "profile.save");
        Assert.Equal("Nur am PC möglich.", (await signedIn.Client.Next())!["error"]!.GetValue<string>());
        await signedIn.Client.Send(new JsonObject { ["id"] = "c3", ["seq"] = 1, ["method"] = "media.apps", ["a"] = "{}",
            ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(signedIn.SessionKey, "1", "media.apps", "{}")) });
        await signedIn.Client.Send(new JsonObject { ["t"] = "ping" });
        Assert.Equal("pong", (await signedIn.Client.Next())!["t"]!.GetValue<string>());
        Assert.Equal(1, HostCalls("media.apps"));
    }

    [Fact]
    public async Task A_start_from_a_device_that_windows_blocked_is_filed_under_programs()
    {
        // Like the same tile on the PC (BridgeDispatcher): "Sicherheit & Kompatibilität" names the program, not a library.
        var file = "probe-" + Guid.NewGuid().ToString("N") + ".exe";
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => (object?)true);
        var profile = JsonNode.Parse("""
            { "version": 1, "layouts": { "standard": [ { "id": "p", "name": "Start", "widgets": [ { "id": "w", "kind": "shortcuts", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} } ] } ] },
              "shortcuts": [ { "id": "s", "label": "Werkzeug", "type": "app", "target": "C:\\Tools\\tool.exe" } ], "settings": {} }
            """);
        var table = RemoteCommandTable.Build(host, () => profile, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = caller => ((RemoteSession)caller).ImageBase, Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { },
            Watch = (_, _) => { }, SessionLocked = () => false, Version = "9.9.9", Question = _ => null, RunSaved = (_, _, _) => Task.FromException(LauncherStartTests.Blocked(file)),
        });
        Assert.True(_devices.Remove(DeviceId));
        _devices.Add(Device(RemoteTier.Launch));
        var server = AsLan(new RemoteServer(_hub, table, _devices, _ui.Run, RemoteStatic.Load(Wwwroot()), Pictures()));
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(Lan));
        try
        {
            var signedIn = await SignIn(server);
            await signedIn.Command("c1", "shortcut.start", """{"id":"s"}""");
            Assert.Equal(AppControl.Message, (await signedIn.Client.Next())!["error"]!.GetValue<string>());
            Assert.Equal("programs", Assert.Single(AppControl.Recent(), block => block.File == file).Feature);
        }
        finally { AppControl.Forget("programs"); }
    }

    [Fact]
    public async Task A_refusal_inside_a_shortcut_is_an_answer_and_no_fault_in_the_log()
    {
        // The right was taken away, or the PC locked, between two steps: a protection that worked.
        Exception reason = CommandErrors.Thrown(RemoteRefused.NotGranted());
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names.Append("shortcut.run")) host.Add(name, _ => (object?)true);
        var profile = JsonNode.Parse("""
            { "version": 1, "layouts": { "standard": [ { "id": "p", "name": "Start", "widgets": [ { "id": "w", "kind": "shortcuts", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} } ] } ] },
              "shortcuts": [ { "id": "s", "label": "Zwei", "type": "app", "target": "", "steps": [ { "type": "speedtest", "target": "start" }, { "type": "speedtest", "target": "start" } ] } ], "settings": {} }
            """);
        var table = RemoteCommandTable.Build(host, () => profile, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = caller => ((RemoteSession)caller).ImageBase, Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { },
            Watch = (_, _) => { }, SessionLocked = () => false, Version = "9.9.9",
            Question = _ => null, RunSaved = (_, _, _) => throw new EmberDeck.Services.Steps.StepFailedException(2, "Speedtest", reason),
        });
        Assert.True(_devices.Remove(DeviceId));
        _devices.Add(Device(RemoteTier.Launch, RemoteScopes.All));
        var server = AsLan(new RemoteServer(_hub, table, _devices, _ui.Run, RemoteStatic.Load(Wwwroot()), Pictures()));
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(Lan));
        // Only this test has a failed step reach the log from a device.
        static int Faults()
        {
            var path = AppPaths.FilePath("emberdeck.log");
            if (!File.Exists(path)) return 0;
            using var reader = new StreamReader(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete));
            return reader.ReadToEnd().Split('\n').Count(l => l.Contains("\"area\":\"remote-command\"", StringComparison.Ordinal) && l.Contains("StepFailedException", StringComparison.Ordinal));
        }
        var before = Faults();
        var signedIn = await SignIn(server);
        async Task<string> Error(string id)
        {
            await signedIn.Command(id, "shortcut.start", """{"id":"s"}""");
            return (await signedIn.Client.Next())!["error"]!.GetValue<string>();
        }
        // The device still reads which step it was.
        Assert.Equal("Schritt 2 („Speedtest“): Für dieses Gerät nicht freigegeben.", await Error("c1"));
        reason = CommandErrors.Thrown(RemoteRefused.Locked());
        Assert.Equal("Schritt 2 („Speedtest“): Der PC ist gesperrt.", await Error("c2"));
        reason = new StartCancelledException("Aktion abgebrochen.");
        Assert.Equal("Schritt 2 („Speedtest“): Aktion abgebrochen.", await Error("c3"));
        Assert.Equal(before, Faults());
        // A step that really failed is still written down.
        reason = new IOException();
        await Error("c4");
        Assert.Equal(before + 1, Faults());
    }

    [Fact]
    public async Task Command_of_closed_session_is_dropped()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        var session = Assert.Single(_hub.Sessions);
        using (await _ui.Hold())
        {
            await signedIn.Command("c1", "media.apps");
            await Eventually(() => Volatile.Read(ref _ui.Waiting) > 0, "command queued on the UI thread");
            // The session closes while its command waits (revoked, stopped, socket gone).
            session.Close(RemoteSession.Normal);
        }
        await signedIn.Client.UntilClosed();
        await Eventually(() => Volatile.Read(ref _ui.Waiting) == 0, "UI queue drained");
        Assert.Equal(0, HostCalls("media.apps"));
    }

    [Fact]
    public async Task Bad_mac_closes_the_session()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        await signedIn.Client.Send(new JsonObject { ["id"] = "c1", ["seq"] = 5, ["method"] = "media.apps", ["a"] = "{}", ["mac"] = RemoteCrypto.B64Url(new byte[32]) });
        Assert.Empty(await signedIn.Client.UntilClosed());
        Assert.Equal(WebSocketCloseStatus.PolicyViolation, signedIn.Client.CloseStatus);
        Assert.Equal(0, HostCalls("media.apps"));
    }

    [Fact]
    public async Task Revoked_device_is_closed_4403_on_next_command()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        Assert.True(_devices.Remove(DeviceId));
        await signedIn.Command("c1", "media.apps");
        var frames = await signedIn.Client.UntilClosed();
        Assert.Equal("bye", Assert.Single(frames)["t"]!.GetValue<string>());
        Assert.Equal("revoked", frames[0]["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Revoked, (int)signedIn.Client.CloseStatus!);
        Assert.Equal(0, HostCalls("media.apps"));
    }

    [Fact]
    public async Task Changed_rights_close_without_using_the_old_ones()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        Assert.True(_devices.Update(Device(scopes: RemoteScopes.System)));
        await signedIn.Command("c1", "media.apps");
        Assert.Empty(await signedIn.Client.UntilClosed());
        Assert.Equal(WebSocketCloseStatus.NormalClosure, signedIn.Client.CloseStatus);
        Assert.Equal(0, HostCalls("media.apps"));
        // Signed in again, the device has the new rights.
        var again = await SignIn(server);
        Assert.Equal(new[] { "system" }, again.Ready["scopes"]!.AsArray().Select(s => s!.GetValue<string>()));
    }

    [Fact]
    public async Task A_changed_pc_actions_grant_closes_without_using_the_old_one()
    {
        // "PC-Aktionen" (R42) counts like every other right: the next command closes the session, the sign-in after it
        // names the new grant. "Bedienen" first: the grant counts only from there on (stored off under "Nur ansehen").
        Assert.True(_devices.Update(Device(RemoteTier.Control)));
        var server = await Start();
        var signedIn = await SignIn(server);
        Assert.True(_devices.Update(Device(RemoteTier.Control) with { PcActions = true }));
        await signedIn.Command("c1", "media.apps");
        Assert.Empty(await signedIn.Client.UntilClosed());
        Assert.Equal(WebSocketCloseStatus.NormalClosure, signedIn.Client.CloseStatus);
        Assert.Equal(0, HostCalls("media.apps"));
        var again = await SignIn(server);
        Assert.True(again.Ready["pcActions"]!.GetValue<bool>());
    }

    [Theory]
    [InlineData("pcControl")]
    [InlineData("discordControl")]
    [InlineData("agentApprovals")]
    [InlineData("files")]
    public async Task A_revoked_new_right_closes_without_using_it(string right)
    {
        // Review T0, Important 1: the check before every command compares every right (RemoteDeviceStore.SameRights), so
        // revoking "PC-Steuerung", "Discord bedienen" or "KI-Freigaben" never leaves the session with it; the ready frame
        // names each of them.
        RemoteDevice With(bool on) => Device(RemoteTier.Control) with
        {
            PcControl = right == "pcControl" && on, DiscordControl = right == "discordControl" && on, AgentApprovals = right == "agentApprovals" && on,
            Files = right == "files" && on,
        };
        Assert.True(_devices.Update(With(true)));
        // "files" is said by whoever takes them (RemoteUploads); its folder is never looked at here.
        var uploads = new RemoteUploads(new RemoteUploadFolder(Path.Combine(_dir, RemoteUploadFolder.FileName), () => throw new InvalidOperationException(), () => null), _devices.Find);
        _disposables.Add(uploads);
        var server = await Start(uploads: uploads);
        var signedIn = await SignIn(server);
        Assert.True(signedIn.Ready[right]!.GetValue<bool>());
        foreach (var other in new[] { "pcControl", "discordControl", "agentApprovals", "files" }.Where(o => o != right))
            Assert.False(signedIn.Ready[other]!.GetValue<bool>(), other);
        Assert.True(_devices.Update(With(false)));
        await signedIn.Command("c1", "media.apps");
        Assert.Empty(await signedIn.Client.UntilClosed());
        Assert.Equal(WebSocketCloseStatus.NormalClosure, signedIn.Client.CloseStatus);
        Assert.Equal(0, HostCalls("media.apps"));
        var again = await SignIn(server);
        Assert.False(again.Ready[right]!.GetValue<bool>());
    }

    [Fact]
    public async Task The_switch_for_a_phones_notifications_ends_the_session_and_is_not_told_to_the_page()
    {
        // The page cannot switch it on and needs no word about it: the app hears it from the PC when it sends. A change
        // still ends the session like every other right, so the phone signs in again and asks at once.
        Assert.True(_devices.Update(Device(RemoteTier.Control)));
        var server = await Start();
        var signedIn = await SignIn(server);
        Assert.False(signedIn.Ready.ContainsKey("phoneNotices"));
        Assert.True(_devices.Update(Device(RemoteTier.Control) with { PhoneNotices = true }));
        await signedIn.Command("c1", "media.apps");
        Assert.Empty(await signedIn.Client.UntilClosed());
        Assert.Equal(WebSocketCloseStatus.NormalClosure, signedIn.Client.CloseStatus);
        Assert.Equal(0, HostCalls("media.apps"));
        Assert.DoesNotContain("otice", (await SignIn(server)).Ready.ToJsonString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Locked_device_file_closes_without_revoke()
    {
        var path = Path.Combine(_dir, RemoteDeviceStore.FileName);
        RemoteDeviceStore locked;
        using (new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None))
            locked = new RemoteDeviceStore(path);
        using var hold = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None);
        var server = await Start(devices: locked);
        var (client, _, _) = await SendAuth(server);
        Assert.Empty(await client.UntilClosed());
        Assert.Equal(WebSocketCloseStatus.InternalServerError, client.CloseStatus);
        Assert.NotEqual(RemoteCloseCodes.Revoked, (int)client.CloseStatus!);
        Assert.Equal(0, _hub.Count);
    }

    /* ---------------- pairing ---------------- */

    private async Task<(Client Client, string NonceS, string NonceC, byte[] Secret)> SendPair(RemoteServer server, string name = "Testgerät")
    {
        var offer = server.Pairing.Start(DateTimeOffset.UtcNow);
        var secret = RemoteCrypto.FromB64Url(offer.QrSecretB64);
        var (client, nonceS) = await Challenge(Connect(server));
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        await client.Send(new JsonObject { ["t"] = "hello", ["w"] = 820, ["h"] = 1180, ["dpr"] = 2, ["form"] = "tablet" });
        await client.Send(new JsonObject { ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = name,
            ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, name)) });
        return (client, nonceS, nonceC, secret);
    }

    [Fact]
    public async Task Pairing_end_to_end_with_confirmation()
    {
        PairRequest? asked = null;
        var server = await Start(confirm: request => { asked = request; return Task.FromResult<PairDecision?>(new PairDecision(RemoteDefaults.Conservative with { Tier = RemoteTier.Control }, null)); });
        var (client, nonceS, nonceC, secret) = await SendPair(server);

        var wait = (await client.Next())!;
        Assert.Equal("pairWait", wait["t"]!.GetValue<string>());
        Assert.Equal(RemoteCrypto.CompareCode(secret, nonceS, nonceC), wait["compare"]!.GetValue<string>());
        var paired = (await client.Next())!;
        Assert.Equal("paired", paired["t"]!.GetValue<string>());
        Assert.Null(await client.Next());
        Assert.Equal(RemoteCloseCodes.Paired, (int)client.CloseStatus!);

        Assert.NotNull(asked);
        Assert.Equal(("Testgerät", "qr", "tablet", wait["compare"]!.GetValue<string>()), (asked!.Name, asked.Via, asked.Form, asked.Compare));
        var id = paired["device"]!.GetValue<string>();
        var stored = _devices.Find(id)!;
        Assert.Equal((RemoteTier.Control, "tablet", "Testgerät"), (stored.Tier, stored.Form, stored.Name));
        var key = RemoteCrypto.Hmac(secret, "key", nonceS, nonceC);
        Assert.Equal(key, stored.Key);

        // The new device signs in with its key.
        var ready = (await SignIn(server, key, id)).Ready;
        Assert.Equal("control", ready["tier"]!.GetValue<string>());
        // The window is used up: a second proof is refused.
        var (again, _) = await Challenge(Connect(server));
        await again.Send(new JsonObject { ["t"] = "pair", ["nonceC"] = RemoteCrypto.B64Url(RemoteCrypto.Random(16)), ["name"] = "x", ["proof"] = RemoteCrypto.B64Url(new byte[32]) });
        await again.UntilClosed();
        Assert.Equal(RemoteCloseCodes.PairingClosed, (int)again.CloseStatus!);
    }

    [Fact]
    public async Task Declined_pairing_stores_nothing()
    {
        var server = await Start(confirm: _ => Task.FromResult<PairDecision?>(null));
        var (client, _, _, _) = await SendPair(server);
        var frames = await client.UntilClosed();
        Assert.Equal(new[] { "pairWait" }, frames.Select(f => f["t"]!.GetValue<string>()));
        Assert.Equal(RemoteCloseCodes.PairingClosed, (int)client.CloseStatus!);
        Assert.Single(_devices.All);
    }

    [Fact]
    public async Task Device_leaving_cancels_the_question()
    {
        var cancelled = new TaskCompletionSource();
        var server = await Start(confirm: async request =>
        {
            using var registration = request.Cancelled.Register(() => cancelled.TrySetResult());
            await Task.Delay(Timeout.Infinite, request.Cancelled);
            return new PairDecision(RemoteDefaults.Conservative with { Tier = RemoteTier.Control }, null);
        });
        var (client, _, _, _) = await SendPair(server);
        Assert.Equal("pairWait", (await client.Next())!["t"]!.GetValue<string>());
        client.Socket.Abort();
        await cancelled.Task.WaitAsync(Patience);
        await Eventually(() => _devices.All.Count == 1, "nothing stored");
    }

    /// <summary>A pair frame with a proof made from <paramref name="secret"/> (any bytes) over the listener of
    /// <paramref name="host"/>; returns the client after sending.</summary>
    private async Task<Client> SendProof(RemoteServer server, byte[] secret, string? host = null, string name = "Testgerät")
    {
        // Many connections in a row: the server gives a closed connection's place back after its close; until then a new
        // one gets 503 (as a device would, which tries again later).
        Client client;
        string nonceS;
        var watch = Stopwatch.StartNew();
        while (true)
        {
            try { (client, nonceS) = await Challenge(Connect(server, host: host)); break; }
            catch (WebSocketException ex) when (ex.WebSocketErrorCode == WebSocketError.NotAWebSocket && watch.Elapsed < Patience) { await Task.Delay(20); }
        }
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        await client.Send(new JsonObject { ["t"] = "hello", ["w"] = 390, ["h"] = 844, ["dpr"] = 3, ["form"] = "phone" });
        await client.Send(new JsonObject { ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = name,
            ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, name)) });
        return client;
    }

    /// <summary>The cable's one-time secret, end to end. Over the LAN listener it is a wrong proof (4401),
    /// even while the window is open; over the loopback listener (the phone on the cable, adb reverse) it pairs once,
    /// under the name adb gave the device; then the window is used up (4409).</summary>
    [Fact]
    public async Task Cable_secret_pairs_over_the_loopback_listener_only_and_once()
    {
        PairRequest? asked = null;
        var server = await Start(confirm: request => { asked = request; return Task.FromResult<PairDecision?>(new PairDecision(RemoteDefaults.Conservative, null)); });
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var usbHost = "127.0.0.1:" + server.LoopbackBinding!.Port;
        var offer = server.Pairing.Start(DateTimeOffset.UtcNow, cable: true, cableName: "Testgerät USB");
        var cable = RemoteCrypto.FromB64Url(offer.CableSecretB64!);

        var lan = await SendProof(server, cable);
        Assert.Empty(await lan.UntilClosed());
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)lan.CloseStatus!);
        Assert.Null(asked);
        Assert.True(server.Pairing.IsOpen(DateTimeOffset.UtcNow));

        var usb = await SendProof(server, cable, usbHost, name: "Anderer Name");
        var frames = await usb.UntilClosed();
        Assert.Equal(new[] { "pairWait", "paired" }, frames.Select(f => f["t"]!.GetValue<string>()));
        Assert.Equal(RemoteCloseCodes.Paired, (int)usb.CloseStatus!);
        Assert.Equal(("cable", "Testgerät USB"), (asked!.Via, asked.Name));
        Assert.Equal("Testgerät USB", _devices.Find(frames[1]["device"]!.GetValue<string>())!.Name);

        var again = await SendProof(server, cable, usbHost);
        Assert.Empty(await again.UntilClosed());
        Assert.Equal(RemoteCloseCodes.PairingClosed, (int)again.CloseStatus!);
        Assert.Equal(2, _devices.All.Count);
    }

    /// <summary>Guessing over WebSocket. Five wrong proofs are 4401 each, the sixth closes the window for that
    /// source address (4409) and its next connection finds it closed (4409); the third window closed that way locks that
    /// source out (4429): every pair frame from it is 4429, even after a new window – while the window itself stays open
    /// for every other device (remote access: one guessing peer never locks out pairing for everyone, the source is the
    /// connection's remote address).</summary>
    [Fact]
    public async Task Wrong_proofs_close_the_window_and_the_third_closed_window_locks()
    {
        var server = await Start(confirm: _ => throw new InvalidOperationException("never asked"));
        var guess = new byte[RemotePairing.QrSecretBytes];
        for (var window = 1; window <= RemotePairing.ClosedWindowsToLock; window++)
        {
            server.Pairing.Start(DateTimeOffset.UtcNow, cable: true);
            for (var proof = 1; proof <= RemotePairing.WrongProofsAllowed + 1; proof++)
            {
                var client = await SendProof(server, guess);
                Assert.Empty(await client.UntilClosed());
                var expected = proof <= RemotePairing.WrongProofsAllowed ? RemoteCloseCodes.AuthFailed
                    : window < RemotePairing.ClosedWindowsToLock ? RemoteCloseCodes.PairingClosed : RemoteCloseCodes.TooManyAttempts;
                Assert.True(expected == (int)client.CloseStatus!, $"window {window}, proof {proof}: {(int)client.CloseStatus!}");
            }
            if (window < RemotePairing.ClosedWindowsToLock)
            {
                // Closed for this source only: the window is still open for others.
                Assert.True(server.Pairing.IsOpen(DateTimeOffset.UtcNow));
                var next = await SendProof(server, guess);
                Assert.Empty(await next.UntilClosed());
                Assert.Equal(RemoteCloseCodes.PairingClosed, (int)next.CloseStatus!);
            }
        }
        // This source (the test's 127.0.0.1) is locked out; pairing itself is not.
        Assert.NotNull(server.Pairing.LockedUntil(DateTimeOffset.UtcNow, IPAddress.Loopback));
        Assert.Null(server.Pairing.LockedUntil(DateTimeOffset.UtcNow));
        server.Pairing.Start(DateTimeOffset.UtcNow);
        var locked = await SendProof(server, guess);
        Assert.Empty(await locked.UntilClosed());
        Assert.Equal(RemoteCloseCodes.TooManyAttempts, (int)locked.CloseStatus!);
        Assert.Single(_devices.All);
    }

    /* ---------------- the remote access's VPN listener ---------------- */

    /// <summary>The VPN listener of the tests: 127.0.0.1 standing in for a tailnet address (the test PC may have none).</summary>
    private async Task<RemoteServer> StartVpn(string? name = null, Func<PairRequest, Task<PairDecision?>>? confirm = null)
    {
        var server = new RemoteServer(_hub, Commands(), _devices, _ui.Run, RemoteStatic.Load(Wwwroot()), Pictures(), confirm)
        {
            VpnBindable = address => address.Equals(IPAddress.Loopback),
        };
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true, DnsName = name }));
        return server;
    }

    [Fact]
    public async Task The_vpn_listener_answers_its_address_and_name_and_refuses_any_other_host()
    {
        const string name = "pc.example-tailnet.ts.net";
        var server = await StartVpn(name);
        Assert.False(server.Listening);
        Assert.Null(server.LoopbackBinding);
        var port = server.VpnBinding!.Port;
        Assert.True(server.VpnBinding.Vpn);
        Task<RawResponse> GetAs(string host, string extra = "") => Raw(port, $"GET / HTTP/1.1\nHost: {host}\nConnection: close\n{extra}");
        Assert.Equal(200, (await GetAs("127.0.0.1:" + port)).Status);
        var named = await GetAs(name + ":" + port);
        Assert.Equal(200, named.Status);
        AssertSecurityHeaders(named, name + ":" + port);
        foreach (var host in new[] { "localhost:" + port, "other.example-tailnet.ts.net:" + port, name + ":" + (port + 1), name, "evil.example:" + port })
            Assert.True(421 == (await GetAs(host)).Status, host);
        Assert.Equal(RemoteListeners.Vpn, server.Refusals.Last!.Listener);
        Assert.Equal(RemoteRefusalCodes.HostMismatch, server.Refusals.Last.Code);
        // The page counts as served on the VPN listener.
        Assert.NotNull(server.Refusals.DocumentVpn);
        Assert.Null(server.Refusals.DocumentLan);
        // Origin follows the Host as on the LAN.
        Assert.Equal(200, (await GetAs(name + ":" + port, $"Origin: http://{name}:{port}\n")).Status);
        Assert.Equal(403, (await GetAs(name + ":" + port, $"Origin: http://127.0.0.1:{port}\n")).Status);
        Assert.Equal(RemoteRefusalCodes.Origin, server.Refusals.Last.Code);
    }

    [Fact]
    public async Task The_vpn_listener_binds_a_tailnet_address_only()
    {
        var server = new RemoteServer(_hub, Commands(), _devices, _ui.Run, RemoteStatic.Load(Wwwroot()), Pictures());
        _servers.Add(server);
        // Not a VPN binding, or the LAN listener asked for one.
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false)));
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, true) { Vpn = true }));
        // Without the tests' stand-in, 127.0.0.1 and a LAN address are no tailnet address (nothing is bound).
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartVpnAsync(new RemoteBinding(new IPAddress([192, 168, 0, 20]), 0, false) { Vpn = true }));
        // A name that is not a ts.net name, and a LAN binding that carries one.
        server.VpnBindable = address => address.Equals(IPAddress.Loopback);
        server.LanBindable = address => address.Equals(IPAddress.Loopback);
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true, DnsName = "evil.example" }));
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { DnsName = "pc.example-tailnet.ts.net" }));
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 80, false) { Vpn = true }));
        Assert.Null(server.VpnBinding);
        Assert.False(server.Listening);
        // Started once, a second start is refused; stopped, it is gone.
        Assert.Equal(RemoteStartResult.Ok, await server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        await Assert.ThrowsAsync<InvalidOperationException>(() => server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        await server.StopVpnAsync("stopped");
        Assert.Null(server.VpnBinding);
    }

    /// <summary>A LAN server whose VPN listener starts too (both on 127.0.0.1, each with its own port).</summary>
    private async Task<RemoteServer> StartLanAndVpn()
    {
        var server = await Start();
        server.VpnBindable = address => address.Equals(IPAddress.Loopback);
        Assert.Equal(RemoteStartResult.Ok, await server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        return server;
    }

    /// <summary>Frames of a signed-in session until one of type <paramref name="type"/> (the others are skipped).</summary>
    private static async Task<JsonObject> NextOf(Client client, string type)
    {
        while (await client.Next() is { } frame)
            if (frame["t"]?.GetValue<string>() == type || (type == "" && frame["id"] != null)) return frame;
        throw new Xunit.Sdk.XunitException($"closed before a \"{type}\" frame");
    }

    private static string VpnMac(byte[] sessionKey, string? origin, string? named) =>
        RemoteCrypto.B64Url(RemoteCrypto.Hmac(sessionKey, "vpn", origin ?? "", named ?? ""));

    [Fact]
    public async Task A_signed_in_device_hears_the_vpn_address_signed_and_when_it_goes()
    {
        var server = await StartLanAndVpn();
        var origin = "http://127.0.0.1:" + server.VpnBinding!.Port;
        var signedIn = await SignIn(server);
        var vpn = await NextOf(signedIn.Client, "vpn");
        Assert.Equal(origin, vpn["origin"]!.GetValue<string>());
        Assert.Null(vpn["named"]);
        Assert.Equal(VpnMac(signedIn.SessionKey, origin, null), vpn["mac"]!.GetValue<string>());
        // The switch goes off: the device drops the way on the road (signed as well).
        await server.StopVpnAsync("stopped");
        var gone = await NextOf(signedIn.Client, "vpn");
        Assert.Null(gone["origin"]);
        Assert.Equal(VpnMac(signedIn.SessionKey, null, null), gone["mac"]!.GetValue<string>());
        // On again, with a MagicDNS name: both addresses.
        const string name = "pc.example-tailnet.ts.net";
        Assert.Equal(RemoteStartResult.Ok, await server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true, DnsName = name }));
        var port = server.VpnBinding!.Port;
        var back = await NextOf(signedIn.Client, "vpn");
        Assert.Equal("http://127.0.0.1:" + port, back["origin"]!.GetValue<string>());
        Assert.Equal("http://" + name + ":" + port, back["named"]!.GetValue<string>());
        Assert.Equal(VpnMac(signedIn.SessionKey, "http://127.0.0.1:" + port, "http://" + name + ":" + port), back["mac"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_device_on_the_wifi_hears_only_bye_when_its_listener_stops_before_the_vpn_listener()
    {
        // The order in which EmberDeck ends (RemoteController.StopAsync): the remote access is still switched on, so nothing
        // may tell the device to drop the way on the road.
        var server = await StartLanAndVpn();
        var signedIn = await SignIn(server);
        Assert.NotNull((await NextOf(signedIn.Client, "vpn"))["origin"]);
        async Task End()
        {
            await server.StopAsync("stopped");
            await server.StopVpnAsync("stopped");
        }
        var ending = End();
        var last = await signedIn.Client.UntilClosed();
        await ending;
        Assert.DoesNotContain(last, f => f["t"]?.GetValue<string>() == "vpn");
        Assert.Equal("stopped", Assert.Single(last, f => f["t"]?.GetValue<string>() == "bye")["reason"]!.GetValue<string>());
    }

    [Fact]
    public async Task While_the_remote_access_is_switched_on_no_device_loses_the_way_when_its_listener_is_away()
    {
        var server = await StartLanAndVpn();
        server.VpnWanted = true;
        var here = await SignIn(server);
        Assert.NotNull((await NextOf(here.Client, "vpn"))["origin"]);
        // Tailscale reconnects, the PC wakes up: neither those still signed in nor those that sign in now hear "off".
        await server.StopVpnAsync("stopped");
        var keeps = (JsonObject)HelloFrame.DeepClone();
        keeps["road"] = true;
        var page = await SignIn(server, hello: keeps);
        foreach (var client in new[] { here, page })
        {
            await client.Command("c1", "init");
            var before = new List<JsonObject>();
            while (await client.Client.Next() is { } frame && frame["id"] == null) before.Add(frame);
            Assert.DoesNotContain(before, f => f["t"]?.GetValue<string>() == "vpn");
        }
        // Switched off meanwhile, they hear it at once.
        server.VpnWanted = false;
        Assert.Null((await NextOf(here.Client, "vpn"))["origin"]);
        Assert.Null((await NextOf(page.Client, "vpn"))["origin"]);
    }

    [Fact]
    public async Task Whoever_keeps_the_way_on_the_road_hears_that_it_is_off_and_other_pages_hear_nothing()
    {
        var server = await Start();
        // The EmberDeck app (its hello names it): told that there is no way on the road, so it drops one it kept.
        var (app, nonceS) = await Challenge(Connect(server));
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        await app.Send(new JsonObject { ["t"] = "hello", ["w"] = 412, ["h"] = 915, ["dpr"] = 2, ["form"] = "phone",
            ["client"] = new JsonObject { ["app"] = 1, ["version"] = "1.1.0", ["webview"] = "124" } });
        await app.Send(new JsonObject { ["t"] = "auth", ["device"] = DeviceId, ["nonceC"] = nonceC, ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(Key, "auth", nonceS, nonceC)) });
        Assert.Equal("ready", (await app.Next())!["t"]!.GetValue<string>());
        var off = await NextOf(app, "vpn");
        Assert.Null(off["origin"]);
        Assert.Equal(VpnMac(RemoteCrypto.Hmac(Key, "sess", nonceS, nonceC), null, null), off["mac"]!.GetValue<string>());
        // So is a page at home that keeps one.
        var keeps = (JsonObject)HelloFrame.DeepClone();
        keeps["road"] = true;
        var page = await SignIn(server, hello: keeps);
        Assert.Null((await NextOf(page.Client, "vpn"))["origin"]);
        page.Client.Dispose();
        await Eventually(() => _hub.Count == 1, "the page's session ended");
        // A page that keeps none hears nothing (it has nothing to drop).
        var browser = await SignIn(server);
        await browser.Command("c1", "init");
        var before = new List<JsonObject>();
        while (await browser.Client.Next() is { } frame && frame["id"] == null) before.Add(frame);
        Assert.DoesNotContain(before, f => f["t"]?.GetValue<string>() == "vpn");
    }

    [Fact]
    public async Task A_connection_that_has_not_signed_in_never_hears_the_vpn_address()
    {
        var server = await StartLanAndVpn();
        var (client, _) = await Challenge(Connect(server));
        await client.Send(new JsonObject { ["t"] = "hello", ["w"] = 390, ["h"] = 844, ["dpr"] = 3, ["form"] = "phone" });
        await client.Send(new JsonObject { ["t"] = "auth", ["device"] = DeviceId, ["nonceC"] = RemoteCrypto.B64Url(RemoteCrypto.Random(16)), ["mac"] = RemoteCrypto.B64Url(new byte[32]) });
        var frames = await client.UntilClosed();
        Assert.DoesNotContain(frames, f => f["t"]?.GetValue<string>() == "vpn");
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)client.CloseStatus!);
    }

    /// <summary>The device asks for a handover nonce over its signed-in session.</summary>
    private static async Task<string?> HandoverNonce(SignedIn signedIn, string id = "h1")
    {
        await signedIn.Command(id, RemoteHandover.StartMethod);
        var answer = await NextOf(signedIn.Client, "");
        return answer["result"] is JsonObject result ? result["nonce"]!.GetValue<string>() : null;
    }

    /// <summary>A new connection to <paramref name="host"/> that redeems the handover with the page's token.</summary>
    private async Task<(Client Client, string NonceS, string NonceC)> Redeem(RemoteServer server, string host, string nonce, byte[] pageKey, string device = DeviceId)
    {
        var (client, nonceS) = await Challenge(Connect(server, host: host));
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        var token = RemoteCrypto.Hmac(pageKey, "handover", nonce);
        await client.Send(new JsonObject { ["t"] = "hello", ["w"] = 390, ["h"] = 844, ["dpr"] = 3, ["form"] = "phone" });
        await client.Send(new JsonObject
        {
            ["t"] = "handover", ["device"] = device, ["nonce"] = nonce, ["nonceC"] = nonceC,
            ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(token, "redeem", nonceS, nonceC)),
        });
        return (client, nonceS, nonceC);
    }

    [Fact]
    public async Task A_paired_page_hands_over_to_the_vpn_address_and_signs_in_there_with_its_own_credential()
    {
        var server = await StartLanAndVpn();
        var vpnHost = "127.0.0.1:" + server.VpnBinding!.Port;
        var lan = await SignIn(server);
        await NextOf(lan.Client, "vpn");
        var nonce = (await HandoverNonce(lan))!;
        var (client, nonceS, nonceC) = await Redeem(server, vpnHost, nonce, Key);
        var frames = await client.UntilClosed();
        var handed = Assert.Single(frames, f => f["t"]?.GetValue<string>() == "handedOver");
        Assert.Equal(RemoteCloseCodes.Paired, (int)client.CloseStatus!);
        var token = RemoteCrypto.Hmac(Key, "handover", nonce);
        var wrap = RemoteCrypto.Hmac(token, "wrap", nonceS, nonceC);
        var vpnKey = RemoteCrypto.FromB64Url(handed["key"]!.GetValue<string>()).Select((b, i) => (byte)(b ^ wrap[i])).ToArray();
        Assert.Equal(RemoteHandover.VpnKey(Key), vpnKey);
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(vpnKey, "handedOver", nonceS, nonceC)), handed["mac"]!.GetValue<string>());
        // Still one device: the same record signs in on the VPN listener with the new credential, same rights.
        Assert.Single(_devices.All);
        var there = await SignIn(server, vpnKey, host: vpnHost);
        Assert.Equal("view", there.Ready["tier"]!.GetValue<string>());
        // That credential is worth nothing on the LAN listener.
        var (refused, _, _) = await SendAuth(server, vpnKey);
        Assert.Empty(await refused.UntilClosed());
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)refused.CloseStatus!);
        // The nonce was used once.
        var (again, _, _) = await Redeem(server, vpnHost, nonce, Key);
        Assert.DoesNotContain(await again.UntilClosed(), f => f["t"]?.GetValue<string>() == "handedOver");
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)again.CloseStatus!);
        // A page on the VPN address hands over once more with its own credential (an iPhone's home-screen app).
        await NextOf(there.Client, "vpn");
        await Task.Delay(RemoteHandover.StartGap);
        var second = (await HandoverNonce(there, "h2"))!;
        var (home, _, _) = await Redeem(server, vpnHost, second, vpnKey);
        Assert.Contains(await home.UntilClosed(), f => f["t"]?.GetValue<string>() == "handedOver");
    }

    [Fact]
    public async Task A_handover_is_redeemed_only_on_the_vpn_listener_for_its_own_device()
    {
        var server = await StartLanAndVpn();
        var vpnHost = "127.0.0.1:" + server.VpnBinding!.Port;
        var other = new RemoteDevice("dev-BBBBBBBBBBBBBBBBBBBB", "Zweites", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null,
            [.. Enumerable.Range(40, 32).Select(i => (byte)i)], DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
        _devices.Add(other);
        var lan = await SignIn(server);
        await NextOf(lan.Client, "vpn");
        // On the LAN listener a handover frame is refused (and uses its connection's challenge).
        var nonce = (await HandoverNonce(lan))!;
        var (onLan, _, _) = await Redeem(server, HostOf(server), nonce, Key);
        Assert.Empty(await onLan.UntilClosed());
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)onLan.CloseStatus!);
        Assert.Equal(RemoteRefusalCodes.Auth, server.Refusals.Last!.Code);
        // The offer is still there for the VPN listener, but only for its own device.
        var (wrongDevice, _, _) = await Redeem(server, vpnHost, nonce, other.Key, other.Id);
        Assert.Empty(await wrongDevice.UntilClosed());
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)wrongDevice.CloseStatus!);
        // Without the VPN listener no nonce is given.
        await server.StopVpnAsync("stopped");
        await NextOf(lan.Client, "vpn");
        await Task.Delay(RemoteHandover.StartGap);
        await lan.Command("h3", RemoteHandover.StartMethod);
        var refused = await NextOf(lan.Client, "");
        Assert.Null(refused["result"]);
        Assert.Equal("Für dieses Gerät nicht freigegeben.", refused["error"]!.GetValue<string>());
    }

    /// <summary>The page at home on the road: it keeps its own origin and connects to the VPN listener's address.</summary>
    private Task<Client> FromHome(RemoteServer server, string? origin = null) =>
        Connect(server, origin ?? "http://" + HostOf(server), host: "127.0.0.1:" + server.VpnBinding!.Port);

    [Fact]
    public async Task On_the_road_the_page_at_home_keeps_its_address_and_signs_in_at_the_vpn_address_with_its_own_key()
    {
        var server = await StartLanAndVpn();
        var (client, nonceS) = await Challenge(FromHome(server));
        var nonceC = NewNonce();
        await client.Send(new JsonObject { ["t"] = "auth", ["device"] = DeviceId, ["nonceC"] = nonceC, ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(Key, "auth", nonceS, nonceC)) });
        var ready = (await client.Next())!;
        Assert.Equal("ready", ready["t"]!.GetValue<string>());
        // The PC proves itself there with the device's key as everywhere; the link is no secure one.
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(Key, "ready", nonceS, nonceC)), ready["mac"]!.GetValue<string>());
        Assert.False(ready["secure"]!.GetValue<bool>());
        await Eventually(() => _hub.Count == 1, "signed in"); // the ready frame may arrive a moment before the session is listed
        var session = Assert.Single(_hub.Sessions);
        Assert.Equal((RemoteListeners.Vpn, false, false), (session.Listener, session.Secure, session.VpnKey));
        // Same commands, same answers.
        await new SignedIn(client, ready, RemoteCrypto.Hmac(Key, "sess", nonceS, nonceC)).Command("c1", "init");
        Assert.NotNull((await NextOf(client, ""))["result"]);
        // The credential of the page on the VPN address is no key of the page at home.
        var (other, otherS) = await Challenge(FromHome(server));
        await other.Send(new JsonObject { ["t"] = "auth", ["device"] = DeviceId, ["nonceC"] = nonceC, ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(RemoteHandover.VpnKey(Key), "auth", otherS, nonceC)) });
        Assert.Empty(await other.UntilClosed());
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)other.CloseStatus!);
    }

    [Fact]
    public async Task From_the_page_at_home_there_is_only_the_sign_in_at_the_vpn_address()
    {
        var asked = 0;
        var server = await Start(confirm: _ => { asked++; return Task.FromResult<PairDecision?>(new PairDecision(RemoteDefaults.Conservative, null)); });
        server.VpnBindable = address => address.Equals(IPAddress.Loopback);
        Assert.Equal(RemoteStartResult.Ok, await server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        var vpnHost = "127.0.0.1:" + server.VpnBinding!.Port;
        // No pairing, not even with the right secret, and no handover: both belong to a page of the VPN address itself.
        var secret = RemoteCrypto.FromB64Url(server.Pairing.Start(DateTimeOffset.UtcNow).QrSecretB64);
        var nonce = server.Handover.Issue(DeviceId, false, DateTimeOffset.UtcNow)!;
        foreach (var frame in new Func<string, string, JsonObject>[]
        {
            (nonceS, nonceC) => new() { ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = "Handy", ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, "Handy")) },
            (nonceS, nonceC) => new() { ["t"] = "handover", ["device"] = DeviceId, ["nonce"] = nonce, ["nonceC"] = nonceC, ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(RemoteCrypto.Hmac(Key, "handover", nonce), "redeem", nonceS, nonceC)) },
        })
        {
            var (client, nonceS) = await Challenge(FromHome(server));
            await client.Send(frame(nonceS, NewNonce()));
            Assert.Empty(await client.UntilClosed());
            Assert.Equal(RemoteCloseCodes.AuthFailed, (int)client.CloseStatus!);
        }
        Assert.Equal(0, asked);
        Assert.Single(_devices.All);
        Assert.Empty(_hub.Sessions);
        Assert.True(server.Pairing.IsOpen(DateTimeOffset.UtcNow));
        // Any other page stays out: a website, another port, a secure or public origin, an opaque one.
        foreach (var origin in new[] { "http://evil.example:" + server.Binding!.Port, "http://127.0.0.1:1", "https://" + HostOf(server), "http://192.0.2.10:" + server.Binding.Port, "null" })
        {
            var socket = new ClientWebSocket();
            socket.Options.CollectHttpResponseDetails = true;
            socket.Options.SetRequestHeader("Origin", origin);
            Assert.Equal(403, await RefusedStatus(() => socket.ConnectAsync(new Uri($"ws://{vpnHost}/ws"), CancellationToken.None), socket));
        }
        // Only the socket: the files and the HTTP way keep to their own origin.
        var home = "http://" + HostOf(server);
        Assert.Equal(403, (await Raw(server.VpnBinding.Port, $"GET /manifest.webmanifest HTTP/1.1\nHost: {vpnHost}\nConnection: close\nOrigin: {home}\n")).Status);
        Assert.Equal(403, (await Raw(server.VpnBinding.Port, $"GET /ws HTTP/1.1\nHost: {vpnHost}\nConnection: close\nOrigin: {home}\n")).Status);
        Assert.Equal(403, (await Raw(server.VpnBinding.Port, $"POST /api/session HTTP/1.1\nHost: {vpnHost}\nConnection: close\nContent-Length: 0\nOrigin: {home}\n")).Status);
        // The other way round there is nothing: the LAN listener answers no page of the VPN address.
        var back = new ClientWebSocket();
        back.Options.CollectHttpResponseDetails = true;
        back.Options.SetRequestHeader("Origin", "http://" + vpnHost);
        Assert.Equal(403, await RefusedStatus(() => back.ConnectAsync(new Uri($"ws://{HostOf(server)}/ws"), CancellationToken.None), back));
    }

    [Fact]
    public async Task The_page_at_home_may_use_the_vpn_address_only_while_it_runs_and_only_for_its_socket_and_pictures()
    {
        var server = await StartLanAndVpn();
        var vpnHost = "127.0.0.1:" + server.VpnBinding!.Port;
        var home = await Get(server, "/");
        AssertSecurityHeaders(home, HostOf(server));
        var csp = home.Headers["Content-Security-Policy"];
        Assert.Contains($"connect-src 'self' ws://{HostOf(server)} ws://{vpnHost};", csp);
        Assert.Contains($"img-src 'self' data: blob: http://{vpnHost};", csp);
        Assert.Contains("script-src 'self';", csp);
        Assert.Contains(vpnHost, (await Get(server, "/?x")).Headers["Content-Security-Policy"]);
        // Only the start page names the address: no other answer does, whoever asks, least of all for a wrong host.
        foreach (var path in new[] { "/manifest.webmanifest", "/assets/remote-Ab12Cd34.js", "/missing", "//" })
            Assert.DoesNotContain(vpnHost, (await Get(server, path)).Headers["Content-Security-Policy"]);
        var wrong = await Raw(server.Binding!.Port, "GET / HTTP/1.1\nHost: evil.example\nConnection: close\n");
        Assert.Equal(421, wrong.Status);
        Assert.DoesNotContain(vpnHost, string.Join("\n", wrong.Headers.Values));
        // The page on the VPN address keeps to its own server.
        var road = await Raw(server.VpnBinding.Port, $"GET / HTTP/1.1\nHost: {vpnHost}\nConnection: close\n");
        Assert.Contains($"connect-src 'self' ws://{vpnHost};", road.Headers["Content-Security-Policy"]);
        Assert.Contains("img-src 'self' data: blob:;", road.Headers["Content-Security-Policy"]);
        // A picture of a live session may show on the page at home; nothing else of the VPN listener, and nothing at home.
        var session = await SignIn(server);
        var cap = session.Ready["cap"]!.GetValue<string>();
        Task<RawResponse> Vpn(string path) => Raw(server.VpnBinding!.Port, $"GET {path} HTTP/1.1\nHost: {vpnHost}\nConnection: close\n");
        var picture = await Vpn($"/m/{cap}/cover/{CoverKey}");
        Assert.Equal((200, "cross-origin"), (picture.Status, picture.Headers["Cross-Origin-Resource-Policy"]));
        foreach (var other in new[] { road, home, await Vpn("/manifest.webmanifest"), await Vpn("/assets/remote-Ab12Cd34.js"), await Get(server, $"/m/{cap}/cover/{CoverKey}") })
            Assert.Equal("same-origin", other.Headers["Cross-Origin-Resource-Policy"]);
        await server.StopVpnAsync("stopped");
        csp = (await Get(server, "/")).Headers["Content-Security-Policy"];
        Assert.Contains($"connect-src 'self' ws://{HostOf(server)};", csp);
        Assert.Contains("img-src 'self' data: blob:;", csp);
    }

    /// <summary>A page the browser kept asks for no document any more; its connection says that the phone gets through (the
    /// check "Anfrage vom Handy").</summary>
    [Fact]
    public async Task A_connection_counts_as_a_phone_that_got_through()
    {
        var server = await StartLanAndVpn();
        Assert.Equal((null, null), (server.Refusals!.DocumentLan, server.Refusals.DocumentVpn));
        await SignIn(server);
        Assert.NotNull(server.Refusals!.DocumentLan);
        Assert.Null(server.Refusals.DocumentVpn);
    }

    /// <summary>Two policies apply to the page on a phone: the header names the exact addresses, the page's own one lets the
    /// pictures of the VPN address through to it. The file itself, also the PC's preview, stays as strict as it is.</summary>
    [Fact]
    public async Task Only_the_copy_for_phones_lets_pictures_through_to_the_headers_policy()
    {
        var source = Repository.Read(Path.Combine("src", "ui", "remote.html"));
        Assert.Equal(2, source.Split(RemoteStatic.PagePictures).Length);
        Assert.DoesNotContain("img-src 'self' data: blob: http:", source.Replace("https:", ""));
        var root = Wwwroot();
        File.WriteAllText(Path.Combine(root, "remote.html"), source);
        var server = AsLan(new RemoteServer(_hub, Commands(), _devices, _ui.Run, RemoteStatic.Load(root), Pictures()));
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(Lan));
        var page = await Get(server, "/");
        Assert.Equal(source.Replace(RemoteStatic.PagePictures, RemoteStatic.PhonePictures), page.Body);
        Assert.Contains("img-src 'self' data: blob:;", page.Headers["Content-Security-Policy"]);
    }

    /// <summary>A home-screen icon opens the address of home: with the PC asleep, or on the road, only the browser's own store
    /// can start it. The page of the VPN address and the one over the cable are never kept.</summary>
    [Fact]
    public async Task The_browser_keeps_the_start_of_the_page_at_home_and_of_no_other()
    {
        var root = Wwwroot();
        File.WriteAllText(Path.Combine(root, "remote.html"), File.ReadAllText(Path.Combine(root, "remote.html")).Replace("<head>", "<head><script src=\"/assets/boot.js\"></script>"));
        File.WriteAllText(Path.Combine(root, "assets", "boot.js"), "document.title='start';");
        var server = AsLan(new RemoteServer(_hub, Commands(), _devices, _ui.Run, RemoteStatic.Load(root), Pictures()));
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(Lan));
        async Task Expect(string expected)
        {
            foreach (var path in new[] { "/", "/assets/boot.js", "/manifest.webmanifest" })
            {
                var file = await Get(server, path);
                Assert.Equal((200, expected), (file.Status, file.Headers["Cache-Control"]));
            }
            // The rest is as ever: hashed files for good, everything else never.
            Assert.Equal(RemoteStatic.ImmutableCache, (await Get(server, "/assets/remote-Ab12Cd34.js")).Headers["Cache-Control"]);
            Assert.Equal("no-store", (await Get(server, "/missing")).Headers["Cache-Control"]);
        }
        await Expect("private, max-age=31536000");
        // The icon's own address and the pairing screens' hints are the same page.
        Assert.Equal("private, max-age=31536000", (await Get(server, "/?home")).Headers["Cache-Control"]);
        server.VpnBindable = address => address.Equals(IPAddress.Loopback);
        Assert.Equal(RemoteStartResult.Ok, await server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        await Expect("private, max-age=31536000");
        // The page of the VPN address itself is reachable wherever its icon is: no store.
        var vpnHost = "127.0.0.1:" + server.VpnBinding!.Port;
        Assert.Equal("no-store", (await Raw(server.VpnBinding.Port, $"GET / HTTP/1.1\nHost: {vpnHost}\nConnection: close\n")).Headers["Cache-Control"]);
        await server.StopVpnAsync("stopped");
        await Expect("private, max-age=31536000");
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var usb = server.LoopbackBinding!.Port;
        foreach (var path in new[] { "/", "/assets/boot.js", "/manifest.webmanifest" })
            Assert.Equal("no-store", (await Raw(usb, $"GET {path} HTTP/1.1\nHost: 127.0.0.1:{usb}\nConnection: close\n")).Headers["Cache-Control"]);
        // A refusal is never kept in the page's place.
        Assert.Equal("no-store", (await Get(server, "/", "evil.example:" + server.Binding!.Port)).Headers["Cache-Control"]);
    }

    /// <summary>The page of a device that is not paired yet asks for itself with the screen it shows. Exactly two words count;
    /// the answer is the same page either way.</summary>
    [Fact]
    public async Task The_pages_own_hint_how_far_the_pairing_is_carries_two_fixed_words_only()
    {
        var server = await Start();
        var served = new List<string?>();
        server.DocumentServed += d => { lock (served) served.Add(d.Step); };
        var plain = await Get(server, "/");
        foreach (var target in new[] { "/?step=home", "/?step=code", "/?step=done", "/?step=home&x=1", "/?STEP=home", "/?step=%68ome", "/?home" })
        {
            var page = await Get(server, target);
            Assert.Equal((200, plain.Body), (page.Status, page.Body));
        }
        lock (served) Assert.Equal([null, "home", "code", null, null, null, null, null], served);
    }

    [Fact]
    public async Task A_device_pairs_over_the_vpn_listener_like_over_the_lan_and_its_session_is_not_secure()
    {
        var server = await StartVpn(confirm: _ => Task.FromResult<PairDecision?>(new PairDecision(RemoteDefaults.Conservative, null)));
        var host = "127.0.0.1:" + server.VpnBinding!.Port;
        var offer = server.Pairing.Start(DateTimeOffset.UtcNow);
        var client = await SendProof(server, RemoteCrypto.FromB64Url(offer.QrSecretB64), host);
        var frames = await client.UntilClosed();
        Assert.Contains(frames, f => f["t"]?.GetValue<string>() == "paired");
        Assert.Equal(RemoteCloseCodes.Paired, (int)client.CloseStatus!);
        Assert.Equal(2, _devices.All.Count);
        // The cable's one-time secret never counts on the VPN listener.
        var cable = server.Pairing.Start(DateTimeOffset.UtcNow, cable: true);
        var wrong = await SendProof(server, RemoteCrypto.FromB64Url(cable.CableSecretB64!), host);
        Assert.Empty(await wrong.UntilClosed());
        Assert.Equal(RemoteCloseCodes.AuthFailed, (int)wrong.CloseStatus!);
    }

    [Fact]
    public async Task The_pairing_window_ends_only_with_the_last_listener()
    {
        var server = await Start();
        server.VpnBindable = address => address.Equals(IPAddress.Loopback);
        Assert.Equal(RemoteStartResult.Ok, await server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        Assert.NotEqual(server.Binding!.Port, server.VpnBinding!.Port);
        server.Pairing.Start(DateTimeOffset.UtcNow);
        await server.StopAsync("stopped");
        Assert.True(server.Pairing.IsOpen(DateTimeOffset.UtcNow));
        await server.StopVpnAsync("stopped");
        Assert.False(server.Pairing.IsOpen(DateTimeOffset.UtcNow));
    }

    /* ---------------- start and stop ---------------- */

    [Fact]
    public async Task Stop_sends_bye_then_closes()
    {
        var server = await Start();
        var signedIn = await SignIn(server);
        var (waiting, _) = await Challenge(Connect(server));
        // The devices read all the time, like a browser does (a device that does not read is cut off after a second).
        var sessionFrames = signedIn.Client.UntilClosed();
        var waitingFrames = waiting.UntilClosed();
        await server.StopAsync("stopped");
        Assert.False(server.Listening);
        Assert.Null(server.Binding);

        var frames = await sessionFrames;
        Assert.Equal("bye", Assert.Single(frames)["t"]!.GetValue<string>());
        Assert.Equal("stopped", frames[0]["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Shutdown, (int)signedIn.Client.CloseStatus!);
        Assert.Empty(await waitingFrames);
        Assert.Equal(RemoteCloseCodes.Shutdown, (int)waiting.CloseStatus!);
        await Eventually(() => _hub.Count == 0, "hub empty");

        // Restartable; an update says so, any other host reason ("publicProfile" …) is "stopped".
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(Lan));
        var next = await SignIn(server);
        var nextFrames = next.Client.UntilClosed();
        await server.StopAsync("update");
        Assert.Equal("update", Assert.Single(await nextFrames)["reason"]!.GetValue<string>());
        Assert.Equal(RemoteStartResult.Ok, await server.StartAsync(Lan));
        var third = await SignIn(server);
        var thirdFrames = third.Client.UntilClosed();
        await server.StopAsync("publicProfile");
        Assert.Equal("stopped", Assert.Single(await thirdFrames)["reason"]!.GetValue<string>());
    }

    [Fact]
    public async Task Busy_port_is_port_in_use()
    {
        using var other = new TcpListener(IPAddress.Loopback, 0);
        other.Start();
        var port = ((IPEndPoint)other.LocalEndpoint).Port;
        var server = AsLan(new RemoteServer(_hub, Commands(), _devices, _ui.Run, RemoteStatic.Empty, Pictures()));
        _servers.Add(server);
        Assert.Equal(RemoteStartResult.PortInUse, await server.StartAsync(Lan with { Port = port }));
        Assert.False(server.Listening);
    }

    /* ---------------- the USB mode's loopback listener (Task 21a) ---------------- */

    private RemoteServer Unstarted()
    {
        var server = new RemoteServer(_hub, Commands(), _devices, _ui.Run, RemoteStatic.Load(Wwwroot()), Pictures());
        _servers.Add(server);
        return server;
    }

    [Fact]
    public async Task Loopback_session_is_secure()
    {
        // The USB mode alone (no LAN listener: a public network, no firewall rule): 127.0.0.1, no firewall rule needed.
        var server = Unstarted();
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        Assert.False(server.Listening);
        var binding = server.LoopbackBinding!;
        Assert.True(binding.Loopback);
        Assert.Equal(IPAddress.Loopback, binding.Address);
        // The phone's browser opens http://127.0.0.1:<port> (adb reverse); the host allowlist of a loopback listener.
        var host = "127.0.0.1:" + binding.Port;
        var signedIn = await SignIn(server, host: host);
        Assert.True(signedIn.Ready["secure"]!.GetValue<bool>());
        Assert.True(Assert.Single(_hub.Sessions).Secure);
        foreach (var name in new[] { "127.0.0.1", "[::1]" })
            Assert.Equal(200, (await Raw(binding.Port, $"GET / HTTP/1.1\nHost: {name}:{binding.Port}\nConnection: close\n")).Status);
        // Ruling R44: the name "localhost" is refused (a page there may come from another app on the phone's ::1).
        Assert.Equal(421, (await Raw(binding.Port, $"GET / HTTP/1.1\nHost: localhost:{binding.Port}\nConnection: close\n")).Status);
        // Anything else is still refused, as on the LAN (DNS rebinding).
        Assert.Equal(421, (await Raw(binding.Port, $"GET / HTTP/1.1\nHost: evil.example:{binding.Port}\nConnection: close\n")).Status);
        Assert.Equal(403, (await Raw(binding.Port, $"GET / HTTP/1.1\nHost: {host}\nOrigin: http://evil.example\nConnection: close\n")).Status);
        // The cable's way end to end: the page Android opens through adb arrives as a cross-site navigation and loads.
        Assert.Equal(200, (await Raw(binding.Port, $"GET / HTTP/1.1\nHost: {host}\nSec-Fetch-Site: cross-site\n{Navigation}Connection: close\n")).Status);
        Assert.Equal(403, (await Raw(binding.Port, $"GET / HTTP/1.1\nHost: {host}\nSec-Fetch-Site: cross-site\n{Navigation}Origin: http://evil.example\nConnection: close\n")).Status);
        Assert.Equal(403, (await Raw(binding.Port, $"GET /assets/remote-Ab12Cd34.js HTTP/1.1\nHost: {host}\nSec-Fetch-Site: cross-site\nSec-Fetch-Mode: no-cors\nSec-Fetch-Dest: script\nConnection: close\n")).Status);
    }

    [Fact]
    public async Task Loopback_listener_runs_beside_the_other_and_stops_on_its_own()
    {
        var server = await Start();
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var usbHost = "127.0.0.1:" + server.LoopbackBinding!.Port;
        Assert.NotEqual(HostOf(server), usbHost);
        var main = await SignIn(server);
        var usb = await SignIn(server, host: usbHost);
        Assert.Equal(2, _hub.Count);
        // Secure follows the listener the device came through, never anything the device sends.
        Assert.False(main.Ready["secure"]!.GetValue<bool>());
        Assert.True(usb.Ready["secure"]!.GetValue<bool>());
        server.Pairing.Start(DateTimeOffset.UtcNow);

        // The USB mode goes off: only its session gets bye and 4503; the other one and the pairing window stay.
        var usbFrames = usb.Client.UntilClosed();
        await server.StopLoopbackAsync("stopped");
        Assert.Null(server.LoopbackBinding);
        Assert.True(server.Listening);
        Assert.Equal("stopped", Assert.Single(await usbFrames)["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Shutdown, (int)usb.Client.CloseStatus!);
        await Eventually(() => _hub.Count == 1, "only the USB session gone");
        Assert.True(server.Pairing.IsOpen(DateTimeOffset.UtcNow));
        await main.Command("c1", "media.apps");
        Assert.Equal("c1", (await main.Client.Next())!["id"]!.GetValue<string>());

        // And the other way round: the LAN listener stops (a public network), the USB mode runs on.
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var again = await SignIn(server, host: "127.0.0.1:" + server.LoopbackBinding!.Port);
        var mainFrames = main.Client.UntilClosed();
        await server.StopAsync("stopped");
        Assert.Equal("stopped", Assert.Single(await mainFrames)["reason"]!.GetValue<string>());
        Assert.NotNull(server.LoopbackBinding);
        Assert.True(server.Pairing.IsOpen(DateTimeOffset.UtcNow));
        await again.Command("c2", "media.apps");
        Assert.Equal("c2", (await again.Client.Next())!["id"]!.GetValue<string>());

        // The last listener closes the pairing window; the end of EmberDeck stops both.
        var lastFrames = again.Client.UntilClosed();
        await server.DisposeAsync();
        Assert.Equal("stopped", Assert.Single(await lastFrames)["reason"]!.GetValue<string>());
        Assert.False(server.Pairing.IsOpen(DateTimeOffset.UtcNow));
        Assert.Null(server.LoopbackBinding);
    }

    [Fact]
    public async Task Bye_over_the_cable_keeps_the_port_until_the_listener_stops()
    {
        // The USB mode's devices get bye while the listener still holds the port; adb's rules go next, and
        // only then the port is released – no other program can take it while a rule still points there.
        var server = Unstarted();
        await server.ByeLoopbackAsync("stopped"); // safe when stopped
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var port = server.LoopbackBinding!.Port;
        var usb = await SignIn(server, host: "127.0.0.1:" + port);
        var frames = usb.Client.UntilClosed();
        await server.ByeLoopbackAsync("update");
        Assert.Equal("update", Assert.Single(await frames)["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Shutdown, (int)usb.Client.CloseStatus!);
        Assert.NotNull(server.LoopbackBinding);
        using (var other = new TcpListener(IPAddress.Loopback, port))
            Assert.Throws<SocketException>(() => other.Start());
        await server.StopLoopbackAsync("update");
        Assert.Null(server.LoopbackBinding);
    }

    [Fact]
    public async Task Loopback_listener_starts_once_and_reports_a_busy_port()
    {
        var server = Unstarted();
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        await Assert.ThrowsAsync<InvalidOperationException>(() => server.StartLoopbackAsync(0));
        await server.StopLoopbackAsync("stopped");
        await server.StopLoopbackAsync("stopped");

        using var other = new TcpListener(IPAddress.Loopback, 0);
        other.Start();
        Assert.Equal(RemoteStartResult.PortInUse, await server.StartLoopbackAsync(((IPEndPoint)other.LocalEndpoint).Port));
        Assert.Null(server.LoopbackBinding);
        await Assert.ThrowsAsync<ArgumentException>(() => server.StartLoopbackAsync(80));
    }

    [Fact]
    public async Task Only_private_or_loopback_addresses_are_bound()
    {
        var server = new RemoteServer(_hub, Commands(), _devices, _ui.Run, RemoteStatic.Empty, Pictures());
        _servers.Add(server);
        foreach (var binding in new[]
                 {
                     new RemoteBinding(IPAddress.Any, 0, false), new RemoteBinding(IPAddress.IPv6Any, 0, false), new RemoteBinding(IPAddress.Parse("8.8.8.8"), 0, false),
                     new RemoteBinding(IPAddress.Parse("169.254.1.1"), 0, false), new RemoteBinding(IPAddress.Loopback, 0, false), new RemoteBinding(IPAddress.Parse("fd12:3456::1"), 0, true),
                     new RemoteBinding(IPAddress.Loopback, 80, true),
                     // The LAN listener never takes the USB mode's loopback (its sessions would be secure in the wrong place).
                     new RemoteBinding(IPAddress.Loopback, 0, true),
                 })
            await Assert.ThrowsAsync<ArgumentException>(() => server.StartAsync(binding));
        Assert.False(server.Listening);
        Assert.Null(server.LoopbackBinding);
    }

    /* ---------------- HTTP fallback (Safari's stuck WebSockets) ---------------- */

    private static readonly JsonObject HelloFrame = new() { ["t"] = "hello", ["w"] = 390, ["h"] = 844, ["dpr"] = 3, ["form"] = "phone" };

    private HttpClient? _http;

    /// <summary>One client per test, so its connections are reused like a browser's (the server allows 32).</summary>
    private HttpClient Http()
    {
        if (_http != null) return _http;
        _http = new HttpClient(new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(20) };
        _disposables.Add(_http);
        return _http;
    }

    private sealed record ApiAnswer(int Status, JsonObject? Body, HttpResponseMessage Response);

    /// <summary>A POST to the listener of <paramref name="host"/> (always over 127.0.0.1, with that Host header).</summary>
    private static HttpRequestMessage ApiRequest(string host, string path, HttpContent content)
    {
        var port = host[(host.LastIndexOf(':') + 1)..];
        var request = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{port}{path}") { Content = content };
        request.Headers.Host = host;
        return request;
    }

    /// <summary>A POST as the phone page's fetch sends it: Origin of the page, JSON, and the session header when given.
    /// <paramref name="host"/>: the page's address (default the LAN listener's; "127.0.0.1:port" for the USB one).</summary>
    private async Task<ApiAnswer> PostText(RemoteServer server, string path, string body, string? session = null, string? origin = "", string? fetchSite = null,
        string contentType = "application/json", string? host = null)
    {
        var page = host ?? HostOf(server);
        using var request = ApiRequest(page, path, new StringContent(body, Encoding.UTF8, contentType));
        if (origin != null) request.Headers.TryAddWithoutValidation("Origin", origin == "" ? "http://" + page : origin);
        if (session != null) request.Headers.TryAddWithoutValidation("X-ED-Session", session);
        if (fetchSite != null) request.Headers.TryAddWithoutValidation("Sec-Fetch-Site", fetchSite);
        var response = await Http().SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return new ApiAnswer((int)response.StatusCode, text.StartsWith('{') ? JsonNode.Parse(text)!.AsObject() : null, response);
    }

    private Task<ApiAnswer> Post(RemoteServer server, string path, JsonNode body, string? session = null, string? origin = "", string? fetchSite = null,
        string? host = null) =>
        PostText(server, path, body.ToJsonString(), session, origin, fetchSite, host: host);

    private static void AssertApiHeaders(HttpResponseMessage response, string host)
    {
        var headers = response.Headers.Concat(response.Content.Headers)
            .ToDictionary(h => h.Key, h => string.Join(", ", h.Value), StringComparer.OrdinalIgnoreCase);
        Assert.Contains("frame-ancestors 'none'", headers["Content-Security-Policy"]);
        Assert.Contains("ws://" + host, headers["Content-Security-Policy"]);
        Assert.Equal("nosniff", headers["X-Content-Type-Options"]);
        Assert.Equal("DENY", headers["X-Frame-Options"]);
        Assert.False(headers.ContainsKey("Server"));
        Assert.DoesNotContain(headers.Keys, k => k.StartsWith("Access-Control-", StringComparison.OrdinalIgnoreCase));
    }

    private static int CloseCode(ApiAnswer answer)
    {
        Assert.Equal("close", answer.Body?["t"]?.GetValue<string>());
        return answer.Body!["code"]!.GetValue<int>();
    }

    private static JsonObject CommandFrame(byte[] key, long seq, string id, string method, string args = "{}") => new()
    {
        ["id"] = id, ["seq"] = seq, ["method"] = method, ["a"] = args,
        ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(key, seq.ToString(System.Globalization.CultureInfo.InvariantCulture), method, args)),
    };

    private static string NewNonce() => RemoteCrypto.B64Url(RemoteCrypto.Random(16));

    private async Task<(string Pending, string NonceS)> HttpChallenge(RemoteServer server, string? host = null, JsonObject? hello = null)
    {
        var answer = await Post(server, "/api/session", hello ?? HelloFrame.DeepClone(), host: host);
        Assert.Equal(200, answer.Status);
        Assert.Equal("challenge", answer.Body!["t"]!.GetValue<string>());
        Assert.Equal(1, answer.Body["v"]!.GetValue<int>());
        Assert.StartsWith("application/json", answer.Response.Content.Headers.ContentType!.ToString());
        return (answer.Body["session"]!.GetValue<string>(), answer.Body["nonceS"]!.GetValue<string>());
    }

    private Task<ApiAnswer> HttpAuth(RemoteServer server, string? pending, string nonceS, string nonceC, byte[]? key = null, string device = DeviceId,
        string? host = null) =>
        Post(server, "/api/auth", new JsonObject
        {
            ["t"] = "auth", ["device"] = device, ["nonceC"] = nonceC, ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(key ?? Key, "auth", nonceS, nonceC)),
        }, pending, host: host);

    private sealed record HttpSignedIn(string Session, JsonObject Ready, byte[] SessionKey);

    private async Task<HttpSignedIn> HttpSignIn(RemoteServer server, byte[]? key = null, string device = DeviceId, string? host = null, JsonObject? hello = null)
    {
        var (pending, nonceS) = await HttpChallenge(server, host, hello);
        var nonceC = NewNonce();
        var ready = await HttpAuth(server, pending, nonceS, nonceC, key, device, host);
        Assert.Equal(200, ready.Status);
        Assert.Equal("ready", ready.Body!["t"]!.GetValue<string>());
        // Over HTTP the same answer with the device's key (integration B13).
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(key ?? Key, "ready", nonceS, nonceC)), ready.Body["mac"]!.GetValue<string>());
        return new HttpSignedIn(ready.Body["session"]!.GetValue<string>(), ready.Body, RemoteCrypto.Hmac(key ?? Key, "sess", nonceS, nonceC));
    }

    /// <summary>The event stream of an HTTP session, read like the phone page's fetch reads it.</summary>
    private sealed class EventStream(HttpResponseMessage response, StreamReader reader) : IDisposable
    {
        public HttpResponseMessage Response => response;
        public int Comments { get; private set; }

        /// <summary>The next data frame; null when the stream ended.</summary>
        public async Task<JsonObject?> Next(TimeSpan? wait = null)
        {
            using var timeout = new CancellationTokenSource(wait ?? Patience);
            var data = new StringBuilder();
            while (true)
            {
                string? line;
                try { line = await reader.ReadLineAsync(timeout.Token); }
                catch (IOException) { return null; }
                catch (HttpRequestException) { return null; }
                if (line == null) return null;
                if (line.Length == 0)
                {
                    if (data.Length > 0) return JsonNode.Parse(data.ToString())!.AsObject();
                    continue;
                }
                if (line[0] == ':') { Comments++; continue; }
                Assert.StartsWith("data: ", line);
                if (data.Length > 0) data.Append('\n');
                data.Append(line["data: ".Length..]);
            }
        }

        /// <summary>Reads until <paramref name="count"/> comments came (the first one opens the stream).</summary>
        public async Task Heartbeats(int count)
        {
            using var timeout = new CancellationTokenSource(Patience);
            while (Comments < count)
            {
                var line = await reader.ReadLineAsync(timeout.Token);
                Assert.NotNull(line);
                if (line.StartsWith(':')) Comments++;
                else Assert.Equal("", line);
            }
        }

        public async Task<List<JsonObject>> UntilEnd(TimeSpan? wait = null)
        {
            var frames = new List<JsonObject>();
            while (await Next(wait) is { } frame) frames.Add(frame);
            return frames;
        }

        public void Dispose()
        {
            reader.Dispose();
            response.Dispose();
        }
    }

    private async Task<EventStream> OpenStream(RemoteServer server, string session, HttpClient? client = null, string? host = null)
    {
        var page = host ?? HostOf(server);
        var request = ApiRequest(page, "/api/stream", new StringContent("{}", Encoding.UTF8, "application/json"));
        request.Headers.TryAddWithoutValidation("Origin", "http://" + page);
        request.Headers.TryAddWithoutValidation("X-ED-Session", session);
        var response = await (client ?? Http()).SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
        Assert.Equal(200, (int)response.StatusCode);
        Assert.StartsWith("text/event-stream", response.Content.Headers.ContentType!.ToString());
        AssertApiHeaders(response, page);
        var stream = new EventStream(response, new StreamReader(await response.Content.ReadAsStreamAsync(), Encoding.UTF8));
        _disposables.Add(stream);
        return stream;
    }

    [Fact]
    public async Task Cmd_without_session_header_is_401()
    {
        var server = await Start();
        var signedIn = await HttpSignIn(server);
        var frame = CommandFrame(signedIn.SessionKey, 1, "c1", "media.apps");
        var none = await Post(server, "/api/cmd", frame);
        Assert.Equal(401, none.Status);
        AssertApiHeaders(none.Response, HostOf(server));
        // An unknown, malformed or still pending id is no session either.
        var (pending, _) = await HttpChallenge(server);
        foreach (var session in new[] { RemoteCrypto.B64Url(new byte[16]), "not a session", signedIn.Session + "A", pending })
            Assert.Equal(401, (await Post(server, "/api/cmd", frame, session)).Status);
        Assert.Equal(401, (await Post(server, "/api/stream", new JsonObject())).Status);
        Assert.Equal(0, HostCalls("media.apps"));

        // Nothing was used up: the device's own frame with the same seq runs, and its answer comes on the stream.
        var stream = await OpenStream(server, signedIn.Session);
        Assert.Equal(202, (await Post(server, "/api/cmd", frame, signedIn.Session)).Status);
        var answer = (await stream.Next())!;
        Assert.Equal("c1", answer["id"]!.GetValue<string>());
        Assert.Equal("Spotify", answer["result"]![0]!["name"]!.GetValue<string>());
    }

    [Fact]
    public async Task Cmd_with_reused_seq_is_dropped()
    {
        var server = await Start();
        var signedIn = await HttpSignIn(server);
        var stream = await OpenStream(server, signedIn.Session);
        var first = CommandFrame(signedIn.SessionKey, 1, "c1", "media.apps");
        Assert.Equal(202, (await Post(server, "/api/cmd", first, signedIn.Session)).Status);
        Assert.Equal("c1", (await stream.Next())!["id"]!.GetValue<string>());

        // The same frame again and a lower seq are dropped without an answer; the session stays.
        Assert.Equal(409, (await Post(server, "/api/cmd", first, signedIn.Session)).Status);
        Assert.Equal(409, (await Post(server, "/api/cmd", CommandFrame(signedIn.SessionKey, 1, "c2", "media.apps"), signedIn.Session)).Status);
        Assert.Equal(202, (await Post(server, "/api/cmd", new JsonObject { ["t"] = "ping" }, signedIn.Session)).Status);
        Assert.Equal("pong", (await stream.Next())!["t"]!.GetValue<string>());
        Assert.Equal(1, HostCalls("media.apps"));
        Assert.Equal(202, (await Post(server, "/api/cmd", CommandFrame(signedIn.SessionKey, 2, "c3", "media.apps"), signedIn.Session)).Status);
        Assert.Equal("c3", (await stream.Next())!["id"]!.GetValue<string>());
        Assert.Equal(2, HostCalls("media.apps"));
    }

    [Fact]
    public async Task Cross_site_post_is_403()
    {
        var server = await Start();
        var host = HostOf(server);
        foreach (var origin in new[] { "http://evil.example", "https://" + host, "http://localhost:" + server.Binding!.Port, "null" })
        {
            var answer = await Post(server, "/api/session", HelloFrame.DeepClone(), origin: origin);
            Assert.Equal(403, answer.Status);
            AssertApiHeaders(answer.Response, host);
        }
        // A script of this page always sends Origin with a POST; a navigation or another page's form is never same-origin.
        Assert.Equal(403, (await Post(server, "/api/session", HelloFrame.DeepClone(), origin: null)).Status);
        foreach (var site in new[] { "cross-site", "same-site", "none" })
            Assert.Equal(403, (await Post(server, "/api/session", HelloFrame.DeepClone(), fetchSite: site)).Status);
        // A form or a no-cors fetch of another page cannot send JSON without a preflight.
        Assert.Equal(415, (await PostText(server, "/api/session", "{}", contentType: "text/plain")).Status);
        Assert.Equal(415, (await PostText(server, "/api/session", "{}", contentType: "application/x-www-form-urlencoded")).Status);

        // A signed-in session's stream and commands are refused just the same.
        var signedIn = await HttpSignIn(server);
        Assert.Equal(403, (await Post(server, "/api/cmd", CommandFrame(signedIn.SessionKey, 1, "c1", "media.apps"), signedIn.Session, origin: "http://evil.example")).Status);
        Assert.Equal(403, (await Post(server, "/api/cmd", CommandFrame(signedIn.SessionKey, 2, "c2", "media.apps"), signedIn.Session, origin: null)).Status);
        Assert.Equal(403, (await Post(server, "/api/stream", new JsonObject(), signedIn.Session, fetchSite: "cross-site")).Status);
        // The navigation exception of the page never reaches /api/*.
        foreach (var path in new[] { "/api/session", "/api/stream" })
        {
            var head = $"POST {path} HTTP/1.1\nHost: {host}\nOrigin: http://{host}\nContent-Type: application/json\nSec-Fetch-Site: cross-site\n"
                + $"{Navigation}X-ED-Session: {signedIn.Session}\nContent-Length: 2\nConnection: close\n\n{{}}";
            var navigating = await RawBytes(server.Binding!.Port, Encoding.ASCII.GetBytes(head.Replace("\n", "\r\n")));
            Assert.Equal(403, navigating.Status);
            Assert.Equal("", navigating.Body);
        }
        Assert.Equal(0, HostCalls("media.apps"));
        Assert.Equal(200, (await Post(server, "/api/session", HelloFrame.DeepClone(), fetchSite: "same-origin")).Status);
    }

    [Fact]
    public async Task Api_answers_post_only_without_cors()
    {
        var server = await Start();
        var host = HostOf(server);
        // The preflight a cross-site fetch with X-ED-Session needs fails: its foreign Origin is refused before the method,
        // and no answer carries a CORS header.
        var preflight = await Raw(server, $"OPTIONS /api/cmd HTTP/1.1\nHost: {host}\nOrigin: http://evil.example\nAccess-Control-Request-Method: POST\n" +
            "Access-Control-Request-Headers: content-type, x-ed-session\nConnection: close\n");
        Assert.Equal(403, preflight.Status);
        AssertSecurityHeaders(preflight, host);
        var own = await Raw(server, $"OPTIONS /api/cmd HTTP/1.1\nHost: {host}\nOrigin: http://{host}\nAccess-Control-Request-Method: POST\nConnection: close\n");
        Assert.Equal(405, own.Status);
        AssertSecurityHeaders(own, host);
        foreach (var path in new[] { "/api/session", "/api/auth", "/api/stream", "/api/cmd" })
        {
            var get = await Get(server, path, extra: $"Origin: http://{host}\nX-ED-Session: {RemoteCrypto.B64Url(new byte[16])}\n");
            Assert.Equal(405, get.Status);
            Assert.Equal("POST", get.Headers["Allow"]);
            AssertSecurityHeaders(get, host);
        }
        Assert.Equal(404, (await Post(server, "/api/other", new JsonObject())).Status);
        Assert.Equal(404, (await Post(server, "/api/session/", new JsonObject())).Status);
        // Everything else still answers GET and HEAD only.
        Assert.Equal(405, (await PostText(server, "/", "{}")).Status);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task The_size_in_hello_has_one_limit_over_both_ways_and_the_platform_stays_known(bool http)
    {
        var server = await Start();
        async Task<RemoteSession> Hello(JsonObject hello)
        {
            hello["t"] = "hello";
            hello["form"] = "phone";
            foreach (var old in _hub.Sessions) _hub.Remove(old);
            if (http) await HttpSignIn(server, hello: hello);
            else await SignIn(server, hello: hello);
            await Eventually(() => _hub.Count == 1, "session");
            return Assert.Single(_hub.Sessions);
        }

        var first = await Hello(new JsonObject { ["w"] = 412, ["h"] = 915, ["dpr"] = 2.5, ["platform"] = "android" });
        var known = new Viewport(412, 915, 2.5) { Platform = "android" };
        Assert.Equal(known, first.Viewport);
        // No usable size (too large, too small): the last known one stays, in the session and in the pairing.
        foreach (var (w, h) in new[] { (16000, 1), (9000, 9000), (412, 100) })
        {
            Assert.Equal(known, (await Hello(new JsonObject { ["w"] = w, ["h"] = h, ["dpr"] = 2.5, ["platform"] = "ios" })).Viewport);
            Assert.Equal(known, _devices.Find(DeviceId)!.LastViewport);
        }
        // A size without a platform is the same phone.
        var turned = await Hello(new JsonObject { ["w"] = 915, ["h"] = 412, ["dpr"] = 99 });
        Assert.Equal(new Viewport(915, 412, 1) { Platform = "android" }, turned.Viewport);
        Assert.Equal(turned.Viewport, _devices.Find(DeviceId)!.LastViewport);
        // Its screen, one sign-in upright and one turned: both ways are known, in the session and in the pairing.
        static JsonObject Screen(int top, int left, int height = 915) =>
            new() { ["w"] = 412, ["h"] = height, ["top"] = top, ["right"] = 0, ["bottom"] = 0, ["left"] = left, ["bars"] = false };
        await Hello(new JsonObject { ["w"] = 412, ["h"] = 915, ["screen"] = Screen(32, 0) });
        var both = await Hello(new JsonObject { ["w"] = 915, ["h"] = 412, ["screen"] = Screen(0, 32) });
        Assert.Equal(new DeviceScreen(412, 915, false) { Portrait = new(412, 915, 32, 0, 0, 0), Landscape = new(915, 412, 0, 0, 0, 32) }, both.Viewport!.Screen);
        Assert.Equal(both.Viewport, _devices.Find(DeviceId)!.LastViewport);
        // A screen no phone has changes nothing.
        Assert.Equal(both.Viewport.Screen, (await Hello(new JsonObject { ["w"] = 412, ["h"] = 915, ["screen"] = Screen(32, 0, 20_000) })).Viewport!.Screen);
    }

    [Fact]
    public async Task Http_session_works_like_the_socket()
    {
        var server = await Start();
        server.StreamHeartbeat = TimeSpan.FromMilliseconds(100);
        var opened = new List<string>();
        server.SessionOpened += id => { lock (opened) opened.Add(id); };
        var signedIn = await HttpSignIn(server);
        var ready = signedIn.Ready;
        Assert.Equal("view", ready["tier"]!.GetValue<string>());
        Assert.Equal(new[] { "system", "media", "weather", "games", "homeAssistant", "agents" }, ready["scopes"]!.AsArray().Select(s => s!.GetValue<string>()));
        // The LAN listener is never secure; the USB mode's loopback is (Http_on_the_loopback_listener_…).
        Assert.False(ready["secure"]!.GetValue<bool>());
        Assert.Null(ready["layout"]);
        Assert.Equal(AppInfo.Version, ready["appVersion"]!.GetValue<string>());
        Assert.True(RemoteCrypto.TryFromB64Url(signedIn.Session, 16, out _));
        await Eventually(() => { lock (opened) return opened.SequenceEqual(new[] { DeviceId }); }, "SessionOpened");

        // A normal session of the hub, with the size of the hello; its lease id is not the secret session id.
        var session = Assert.Single(_hub.Sessions);
        Assert.Equal(new Viewport(390, 844, 3), session.Viewport);
        Assert.NotEqual(signedIn.Session, session.SessionId);

        var stream = await OpenStream(server, signedIn.Session);
        _hub.Identify(DeviceId);
        var identify = (await stream.Next())!;
        Assert.Equal(("identify", "Testgerät"), (identify["t"]!.GetValue<string>(), identify["name"]!.GetValue<string>()));
        await stream.Heartbeats(stream.Comments + 2);

        Assert.Equal(202, (await Post(server, "/api/cmd", new JsonObject { ["t"] = "vis", ["visible"] = true, ["w"] = 400, ["h"] = 800 }, signedIn.Session)).Status);
        await Eventually(() => session.Visible && session.Viewport == new Viewport(400, 800, 3), "visibility");

        // A start report (2.2) over the HTTP fallback: a control frame without MAC, for this session's own device.
        var reports = new List<RemotePhoneReport>();
        _hub.PhoneReported += r => { lock (reports) reports.Add(r); };
        Assert.Equal(202, (await Post(server, "/api/cmd", new JsonObject { ["t"] = "diag", ["stage"] = "init", ["code"] = "E-INIT-TIMEOUT", ["ago"] = 12 }, signedIn.Session)).Status);
        await Eventually(() => { lock (reports) return reports.Count == 1; }, "phone report");
        Assert.Equal((DeviceId, "E-INIT-TIMEOUT", "init", "lan"), (reports[0].DeviceId, reports[0].Code, reports[0].Stage, reports[0].Listener));

        // Pictures with the capability of the ready answer, commands checked and answered on the stream.
        var cap = ready["cap"]!.GetValue<string>();
        Assert.Equal(200, (await Get(server, $"/m/{cap}/cover/{CoverKey}")).Status);
        Assert.Equal(202, (await Post(server, "/api/cmd", CommandFrame(signedIn.SessionKey, 1, "c1", "profile.save"), signedIn.Session)).Status);
        Assert.Equal("Nur am PC möglich.", (await stream.Next())!["error"]!.GetValue<string>());
    }

    [Fact]
    public async Task Http_sign_in_refusals_carry_the_close_codes()
    {
        var server = await Start();
        var (pending, nonceS) = await HttpChallenge(server);
        var wrong = await HttpAuth(server, pending, nonceS, NewNonce(), key: [.. Enumerable.Repeat((byte)9, 32)]);
        Assert.Equal(401, wrong.Status);
        Assert.Equal(RemoteCloseCodes.AuthFailed, CloseCode(wrong));
        AssertApiHeaders(wrong.Response, HostOf(server));
        // The challenge answers one try only: the right answer to it no longer fits (the device just asks again).
        var replayed = await HttpAuth(server, pending, nonceS, NewNonce());
        Assert.Equal(401, replayed.Status);
        Assert.Equal(RemoteCloseCodes.SignInTimeout, CloseCode(replayed));
        Assert.Equal(RemoteCloseCodes.SignInTimeout, CloseCode(await HttpAuth(server, null, nonceS, NewNonce())));

        var (other, otherNonce) = await HttpChallenge(server);
        var unknown = await HttpAuth(server, other, otherNonce, NewNonce(), device: "dev-ZZZZZZZZZZZZZZZZZZZZ");
        Assert.Equal(403, unknown.Status);
        Assert.Equal(RemoteCloseCodes.Revoked, CloseCode(unknown));

        // A challenge lasts as long as the socket's sign-in time.
        server.SignInTimeout = TimeSpan.FromMilliseconds(200);
        var (late, lateNonce) = await HttpChallenge(server);
        await Task.Delay(400);
        Assert.Equal(RemoteCloseCodes.SignInTimeout, CloseCode(await HttpAuth(server, late, lateNonce, NewNonce())));
        Assert.Equal(0, _hub.Count);
    }

    [Fact]
    public async Task Ninth_open_challenge_is_refused()
    {
        var server = await Start(signIn: TimeSpan.FromSeconds(30));
        var challenges = new List<(string Pending, string NonceS)>();
        for (var i = 0; i < RemoteServer.MaxPendingSignIns; i++) challenges.Add(await HttpChallenge(server));
        var ninth = await Post(server, "/api/session", HelloFrame.DeepClone());
        Assert.Equal(503, ninth.Status);
        Assert.Equal("5", ninth.Response.Headers.RetryAfter!.ToString());
        AssertApiHeaders(ninth.Response, HostOf(server)); // finding A3-7: on refusals too
        // A challenge that was answered gives its place back.
        var (pending, nonceS) = challenges[0];
        Assert.Equal(200, (await HttpAuth(server, pending, nonceS, NewNonce())).Status);
        await HttpChallenge(server);
        Assert.Equal(503, (await Post(server, "/api/session", HelloFrame.DeepClone())).Status);
    }

    [Fact]
    public async Task Fifth_session_of_a_device_is_refused_over_http_too()
    {
        var server = await Start();
        await HttpSignIn(server);
        for (var i = 1; i < RemoteServer.MaxSessionsPerDevice; i++) await SignIn(server);
        var (pending, nonceS) = await HttpChallenge(server);
        var fifth = await HttpAuth(server, pending, nonceS, NewNonce());
        Assert.Equal(429, fifth.Status);
        Assert.Equal(RemoteCloseCodes.TooManyAttempts, CloseCode(fifth));
        AssertApiHeaders(fifth.Response, HostOf(server)); // finding A3-7: on refusals too
        Assert.Equal(4, _hub.Count);
    }

    [Fact]
    public async Task Stream_gone_for_longer_than_the_grace_ends_the_session()
    {
        var server = await Start();
        // Stepped, so a busy machine cannot let the grace run out before the test opens the stream again (finding A3-5).
        var time = new SteppedTime();
        server.Time = time;
        var grace = server.HttpStreamGrace;
        Assert.Equal(TimeSpan.FromSeconds(30), grace);
        // Signed in, but never a stream.
        await HttpSignIn(server);
        time.Advance(grace - TimeSpan.FromMilliseconds(1));
        Assert.Equal(1, _hub.Count);
        time.Advance(TimeSpan.FromMilliseconds(1));
        await Eventually(() => _hub.Count == 0, "session without a stream ended");

        // A stream that comes back within the grace keeps the session, past the grace.
        var signedIn = await HttpSignIn(server);
        var first = await OpenStream(server, signedIn.Session);
        await Eventually(() => time.Running == 0, "the first stream came");
        first.Dispose();
        await Eventually(() => time.Running == 1, "the grace runs");
        time.Advance(grace - TimeSpan.FromMilliseconds(1));
        var second = await OpenStream(server, signedIn.Session);
        await Eventually(() => time.Running == 0, "the second stream came in time");
        time.Advance(grace * 2);
        Assert.Equal(1, _hub.Count);
        _hub.Identify(DeviceId);
        Assert.Equal("identify", (await second.Next())!["t"]!.GetValue<string>());

        second.Dispose();
        await Eventually(() => time.Running == 1, "the grace runs again");
        time.Advance(grace);
        await Eventually(() => _hub.Count == 0, "session ended after the grace");
        Assert.Equal(401, (await Post(server, "/api/stream", new JsonObject(), signedIn.Session)).Status);
        Assert.Equal(401, (await Post(server, "/api/cmd", new JsonObject { ["t"] = "ping" }, signedIn.Session)).Status);
    }

    [Fact]
    public async Task Newer_stream_replaces_the_older_one()
    {
        var server = await Start();
        var signedIn = await HttpSignIn(server);
        var first = await OpenStream(server, signedIn.Session);
        var second = await OpenStream(server, signedIn.Session);
        Assert.Empty(await first.UntilEnd());
        _hub.Identify(DeviceId);
        Assert.Equal("identify", (await second.Next())!["t"]!.GetValue<string>());
        Assert.Equal(1, _hub.Count);
    }

    [Fact]
    public async Task Revoke_and_stop_reach_the_stream_with_bye_and_close_code()
    {
        var server = await Start();
        var signedIn = await HttpSignIn(server);
        var stream = await OpenStream(server, signedIn.Session);
        Assert.Equal(1, _hub.Revoke(DeviceId));
        var frames = await stream.UntilEnd();
        Assert.Equal(new[] { "bye", "close" }, frames.Select(f => f["t"]!.GetValue<string>()));
        Assert.Equal("revoked", frames[0]["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Revoked, frames[1]["code"]!.GetValue<int>());
        // Signed with the session key: only this session's PC can say it on the stream (integration review M-1).
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(signedIn.SessionKey, "close", "4403")), frames[1]["mac"]!.GetValue<string>());
        await Eventually(() => _hub.Count == 0, "revoked session removed");

        var again = await HttpSignIn(server);
        var next = await OpenStream(server, again.Session);
        await server.StopAsync("update");
        frames = await next.UntilEnd();
        Assert.Equal(new[] { "bye", "close" }, frames.Select(f => f["t"]!.GetValue<string>()));
        Assert.Equal("update", frames[0]["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Shutdown, frames[1]["code"]!.GetValue<int>());
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(again.SessionKey, "close", "4503")), frames[1]["mac"]!.GetValue<string>());
        await Eventually(() => _hub.Count == 0, "hub empty after the stop");
    }

    [Fact]
    public async Task Removed_device_is_closed_on_its_next_http_command()
    {
        var server = await Start();
        var signedIn = await HttpSignIn(server);
        var stream = await OpenStream(server, signedIn.Session);
        Assert.True(_devices.Remove(DeviceId));
        Assert.Equal(202, (await Post(server, "/api/cmd", CommandFrame(signedIn.SessionKey, 1, "c1", "media.apps"), signedIn.Session)).Status);
        var frames = await stream.UntilEnd();
        Assert.Equal("revoked", frames[0]["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Revoked, frames[^1]["code"]!.GetValue<int>());
        Assert.Equal(0, HostCalls("media.apps"));
        // And it cannot sign in again.
        var (pending, nonceS) = await HttpChallenge(server);
        Assert.Equal(RemoteCloseCodes.Revoked, CloseCode(await HttpAuth(server, pending, nonceS, NewNonce())));
    }

    [Fact]
    public async Task Bad_mac_over_http_closes_the_session()
    {
        var server = await Start();
        var signedIn = await HttpSignIn(server);
        var stream = await OpenStream(server, signedIn.Session);
        var forged = new JsonObject { ["id"] = "c1", ["seq"] = 5, ["method"] = "media.apps", ["a"] = "{}", ["mac"] = RemoteCrypto.B64Url(new byte[32]) };
        Assert.Equal(403, (await Post(server, "/api/cmd", forged, signedIn.Session)).Status);
        var frames = await stream.UntilEnd();
        Assert.Equal((int)WebSocketCloseStatus.PolicyViolation, Assert.Single(frames)["code"]!.GetValue<int>());
        Assert.Equal(0, HostCalls("media.apps"));
        Assert.Equal(401, (await Post(server, "/api/cmd", CommandFrame(signedIn.SessionKey, 6, "c2", "media.apps"), signedIn.Session)).Status);
    }

    /// <summary>A POST written byte for byte (body included, nothing after it), read until the server closes.</summary>
    private static Task<RawResponse> RawPost(RemoteServer server, string path, string body, string? session = null)
    {
        var host = HostOf(server);
        var head = $"POST {path} HTTP/1.1\r\nHost: {host}\r\nOrigin: http://{host}\r\nContent-Type: application/json\r\n"
            + (session == null ? "" : $"X-ED-Session: {session}\r\n") + $"Content-Length: {Encoding.UTF8.GetByteCount(body)}\r\n\r\n";
        return RawBytes(server.Binding!.Port, [.. Encoding.ASCII.GetBytes(head), .. Encoding.UTF8.GetBytes(body)]);
    }

    /// <summary>The body over the limit is read and dropped before the 413 (no reset can overtake the answer),
    /// and the connection closes after it; the security headers are on the answer (A3-7). Repeated, as the reset showed
    /// only sometimes.</summary>
    [Fact]
    public async Task Body_over_64kb_is_413_and_closes_the_session()
    {
        var server = await Start();
        var big = "{\"t\":\"" + new string('x', RemoteServer.MaxMessage - 7) + "\"}";
        Assert.True(Encoding.UTF8.GetByteCount(big) > RemoteServer.MaxMessage);
        Assert.True(Encoding.UTF8.GetByteCount(big) <= RemoteServer.TooBigDrain);
        for (var i = 0; i < 5; i++)
        {
            var refused = await RawPost(server, "/api/session", big);
            Assert.Equal(413, refused.Status);
            Assert.Equal("close", refused.Headers["Connection"]);
            AssertSecurityHeaders(refused, HostOf(server));
        }
        Assert.Equal(413, (await PostText(server, "/api/session", big)).Status);

        var signedIn = await HttpSignIn(server);
        var stream = await OpenStream(server, signedIn.Session);
        var tooBig = await RawPost(server, "/api/cmd", big, signedIn.Session);
        Assert.Equal(413, tooBig.Status);
        Assert.Equal("close", tooBig.Headers["Connection"]);
        AssertSecurityHeaders(tooBig, HostOf(server));
        Assert.Equal(RemoteCloseCodes.TooBig, Assert.Single(await stream.UntilEnd())["code"]!.GetValue<int>());
        // Text that is not JSON closes like on the socket.
        var other = await HttpSignIn(server);
        var otherStream = await OpenStream(server, other.Session);
        Assert.Equal(400, (await PostText(server, "/api/cmd", "[1,", other.Session)).Status);
        Assert.Equal((int)WebSocketCloseStatus.InvalidPayloadData, Assert.Single(await otherStream.UntilEnd())["code"]!.GetValue<int>());
    }

    /// <summary>Requests one after the other on one connection, each sent once the answer before it is complete, as a
    /// browser reuses a kept-alive connection. Stops at the first answer that does not come completely (null).</summary>
    private static async Task<List<RawResponse?>> OnOneConnection(int port, params string[] requests)
    {
        using var tcp = new TcpClient();
        await tcp.ConnectAsync(IPAddress.Loopback, port);
        var stream = tcp.GetStream();
        var answers = new List<RawResponse?>();
        var buffer = new byte[16384];
        foreach (var request in requests)
        {
            using var data = new MemoryStream();
            using var timeout = new CancellationTokenSource(Patience);
            try
            {
                await stream.WriteAsync(Encoding.UTF8.GetBytes(request), timeout.Token);
                while (!Complete(data.ToArray()))
                {
                    var read = await stream.ReadAsync(buffer, timeout.Token);
                    if (read == 0) break;
                    data.Write(buffer, 0, read);
                }
            }
            catch (Exception ex) when (ex is IOException or OperationCanceledException) { /* closed, reset or no answer */ }
            if (!Complete(data.ToArray()))
            {
                answers.Add(null);
                break;
            }
            answers.Add(Parse(Encoding.UTF8.GetString(data.ToArray())));
        }
        return answers;
    }

    /// <summary>A refusal is decided before the request body is read. The body is read and dropped (at most 64 KB) before
    /// the answer, so the connection stays usable: the browser sends its next request on it (a POST is never sent again
    /// after a broken connection), and that request must reach the server – not a connection the server closed behind an
    /// answer that promised to keep it (CI on 0.28.0: "The response ended prematurely" instead of 401, 403 and 404; for a
    /// phone "PC unreachable" instead of a new sign-in). A larger body is drained like a too big one, and its refusal says
    /// "Connection: close". The checks themselves are unchanged: every refusal keeps its status, nothing runs.</summary>
    [Fact]
    public async Task Refusals_keep_the_connection_usable()
    {
        var server = await Start();
        var host = HostOf(server);
        var port = server.Binding!.Port;
        var signedIn = await HttpSignIn(server);
        var frame = CommandFrame(signedIn.SessionKey, 1, "c1", "media.apps").ToJsonString();
        string PostRequest(string path, string headers, string? body = null, string? to = null)
        {
            body ??= frame;
            return $"POST {path} HTTP/1.1\r\nHost: {to ?? host}\r\n{headers}Content-Length: {Encoding.UTF8.GetByteCount(body)}\r\n\r\n{body}";
        }
        var own = $"Origin: http://{host}\r\nContent-Type: application/json\r\n";
        var chunk = $"{Encoding.UTF8.GetByteCount(frame):x}\r\n{frame}\r\n0\r\n\r\n";
        var cases = new (string What, string Request, int Status)[]
        {
            ("cmd without session", PostRequest("/api/cmd", own), 401),
            ("cmd with an unknown session", PostRequest("/api/cmd", own + $"X-ED-Session: {RemoteCrypto.B64Url(new byte[16])}\r\n"), 401),
            ("stream without session", PostRequest("/api/stream", own, "{}"), 401),
            ("unknown api path", PostRequest("/api/other", own), 404),
            ("foreign Origin", PostRequest("/api/session", "Origin: http://evil.example\r\nContent-Type: application/json\r\n"), 403),
            ("no Origin", PostRequest("/api/session", "Content-Type: application/json\r\n"), 403),
            ("cross-site fetch", PostRequest("/api/session", own + "Sec-Fetch-Site: cross-site\r\n"), 403),
            ("not JSON", PostRequest("/api/session", $"Origin: http://{host}\r\nContent-Type: text/plain\r\n"), 415),
            ("POST to the page", PostRequest("/", own), 405),
            ("foreign Host", PostRequest("/api/session", "Origin: http://evil.example:" + port + "\r\nContent-Type: application/json\r\n", to: "evil.example:" + port), 421),
            ("chunked cmd without session", $"POST /api/cmd HTTP/1.1\r\nHost: {host}\r\n{own}Transfer-Encoding: chunked\r\n\r\n{chunk}", 401),
        };
        foreach (var (what, request, status) in cases)
        {
            var answers = await OnOneConnection(port, request, $"GET / HTTP/1.1\r\nHost: {host}\r\n\r\n");
            Assert.True(answers[0] != null, what + ": no complete answer");
            Assert.True(status == answers[0]!.Status, $"{what}: {answers[0]!.Status} instead of {status}");
            Assert.False(answers[0]!.Headers.TryGetValue("Connection", out var connection) && connection == "close", what + ": closes");
            Assert.True(answers.Count == 2 && answers[1] != null, what + ": the next request on the connection got no answer");
            Assert.Equal(200, answers[1]!.Status);
        }

        // The 403 help page (a body) keeps the connection too.
        var page = await OnOneConnection(port, $"GET /?x=1 HTTP/1.1\r\nHost: {host}\r\nSec-Fetch-Site: cross-site\r\nSec-Fetch-Mode: navigate\r\nSec-Fetch-Dest: document\r\n\r\n",
            $"GET / HTTP/1.1\r\nHost: {host}\r\n\r\n");
        Assert.Equal(403, page[0]?.Status);
        Assert.StartsWith("text/html", page[0]!.Headers["Content-Type"]);
        Assert.Equal(200, page.Count == 2 ? page[1]?.Status : null);

        // A body over 64 KB is drained like a too big one (no reset overtakes the answer), then the connection closes.
        var big = "{\"t\":\"" + new string('x', RemoteServer.MaxMessage) + "\"}";
        var refused = await OnOneConnection(port, PostRequest("/api/session", "Origin: http://evil.example\r\nContent-Type: application/json\r\n", big));
        Assert.Equal(403, refused[0]?.Status);
        Assert.Equal("close", refused[0]!.Headers["Connection"]);

        // Nothing ran, and the session the refusals named is untouched: its own first command runs.
        Assert.Equal(0, HostCalls("media.apps"));
        var stream = await OpenStream(server, signedIn.Session);
        Assert.Equal(202, (await PostText(server, "/api/cmd", frame, signedIn.Session)).Status);
        Assert.Equal("c1", (await stream.Next())!["id"]!.GetValue<string>());
    }

    /// <summary>Session ids (the X-ED-Session value), the picture capability and the session keys never reach
    /// the log, not even through the message of an error that carries them (a log line keeps the error's type only).</summary>
    [Fact]
    public async Task Session_secrets_never_reach_the_log()
    {
        // Also lines the log's limits hold back: other tests use them up, and a leak would then not be in the file.
        var offered = new System.Collections.Concurrent.ConcurrentQueue<string>();
        Log.Offered += offered.Enqueue;
        var server = await Start();
        var ws = await SignIn(server);
        var http = await HttpSignIn(server);
        await OpenStream(server, http.Session);
        string[] secrets = [.. new[] { http.Session, ws.Ready["cap"]?.GetValue<string>(), http.Ready["cap"]?.GetValue<string>(),
            RemoteCrypto.B64Url(ws.SessionKey), RemoteCrypto.B64Url(http.SessionKey), Convert.ToHexString(ws.SessionKey) }.OfType<string>()];
        Assert.True(secrets.Length >= 5);
        // The rights check of a command fails with an error whose message holds them all; both sessions close (1011).
        server.FindDevice = _ => throw new InvalidOperationException("Gerät nicht lesbar: " + string.Join(" ", secrets));
        await ws.Command("c1", "media.apps");
        await ws.Client.UntilClosed();
        await Post(server, "/api/cmd", CommandFrame(http.SessionKey, 1, "c2", "media.apps"), http.Session);
        await Eventually(() => _hub.Count == 0, "both sessions closed");

        Log.Offered -= offered.Enqueue;
        Assert.NotEmpty(offered);
        var text = new StringBuilder().AppendJoin('\n', offered);
        foreach (var name in new[] { "emberdeck.log", "emberdeck.log.1" })
        {
            var path = AppPaths.FilePath(name);
            if (!File.Exists(path)) continue;
            // Other tests write at the same time: read without blocking them.
            using var reader = new StreamReader(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete));
            text.Append(await reader.ReadToEndAsync());
        }
        foreach (var secret in secrets) Assert.DoesNotContain(secret, text.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Http_commands_over_the_rate_are_dropped_then_4429()
    {
        var server = await Start();
        // No refill: exactly the burst runs, and the frame limit (100) is never reached on the way (82 frames).
        server.RateRefill = 0;
        var signedIn = await HttpSignIn(server);
        var stream = await OpenStream(server, signedIn.Session);
        var statuses = new List<int>();
        for (var seq = 1; seq <= RemoteServer.CommandBurst + RemoteServer.DropsToClose + 1; seq++)
            statuses.Add((await Post(server, "/api/cmd", CommandFrame(signedIn.SessionKey, seq, "c" + seq, "media.apps"), signedIn.Session)).Status);
        // The burst runs, the next ones are dropped, the 40th drop closes; then the session is gone.
        Assert.Equal(Enumerable.Repeat(202, RemoteServer.CommandBurst).Concat(Enumerable.Repeat(429, RemoteServer.DropsToClose)).Append(401), statuses);
        var frames = await stream.UntilEnd();
        Assert.Equal(RemoteCloseCodes.TooManyAttempts, frames[^1]["code"]!.GetValue<int>());
        Assert.InRange(HostCalls("media.apps"), 0, RemoteServer.CommandBurst);
    }

    [Fact]
    public async Task Http_frame_flood_closes_4429()
    {
        var server = await Start();
        server.RateRefill = 0;
        var signedIn = await HttpSignIn(server);
        // Opening the stream is the first frame.
        var stream = await OpenStream(server, signedIn.Session);
        var statuses = new List<int>();
        for (var i = 0; i < RemoteServer.FrameBurst; i++)
            statuses.Add((await Post(server, "/api/cmd", new JsonObject { ["t"] = "vis", ["visible"] = true }, signedIn.Session)).Status);
        Assert.Equal(Enumerable.Repeat(202, RemoteServer.FrameBurst - 1).Append(429), statuses);
        Assert.Equal(RemoteCloseCodes.TooManyAttempts, Assert.Single(await stream.UntilEnd())["code"]!.GetValue<int>());
    }

    [Fact]
    public async Task Api_with_a_foreign_host_is_421()
    {
        var server = await Start();
        var port = server.Binding!.Port;
        foreach (var path in new[] { "/api/session", "/api/auth", "/api/stream", "/api/cmd" })
            foreach (var host in new[] { "evil.example:" + port, "localhost.evil.example:" + port, "127.0.0.1:1" })
            {
                var response = await Raw(server, $"POST {path} HTTP/1.1\nHost: {host}\nOrigin: http://{host}\nContent-Type: application/json\n" +
                    $"X-ED-Session: {RemoteCrypto.B64Url(new byte[16])}\nContent-Length: 2\nConnection: close\n\n{{}}");
                Assert.Equal(421, response.Status);
                AssertSecurityHeaders(response, HostOf(server));
                Assert.DoesNotContain("evil", response.Headers["Content-Security-Policy"]);
            }
    }

    [Fact]
    public async Task Bye_ends_an_http_session_at_once()
    {
        var server = await Start();
        var first = await HttpSignIn(server);
        var stream = await OpenStream(server, first.Session);
        Assert.Equal(202, (await Post(server, "/api/cmd", new JsonObject { ["t"] = "bye" }, first.Session)).Status);
        Assert.Equal(RemoteSession.Normal, Assert.Single(await stream.UntilEnd())["code"]!.GetValue<int>());
        // Not after the 30 s grace: the device's two places are free again at once.
        await Eventually(() => _hub.Count == 0, "session ended");
        await HttpSignIn(server);
        await HttpSignIn(server);
        Assert.Equal(2, _hub.Count);
        Assert.Equal(401, (await Post(server, "/api/stream", new JsonObject(), first.Session)).Status);
    }

    [Fact]
    public async Task Stopping_a_listener_ends_its_http_sessions_and_leaves_the_other_listeners()
    {
        var server = await Start();
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var usbHost = "127.0.0.1:" + server.LoopbackBinding!.Port;
        var lan = await HttpSignIn(server);
        var usb = await HttpSignIn(server, host: usbHost);
        var lanStream = await OpenStream(server, lan.Session);
        var usbStream = await OpenStream(server, usb.Session, host: usbHost);
        Assert.Equal(2, _hub.Count);

        // The USB mode goes off: only its HTTP session gets bye and 4503, like a WebSocket session of that listener.
        await server.StopLoopbackAsync("stopped");
        var frames = await usbStream.UntilEnd();
        Assert.Equal(new[] { "bye", "close" }, frames.Select(f => f["t"]!.GetValue<string>()));
        Assert.Equal("stopped", frames[0]["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Shutdown, frames[1]["code"]!.GetValue<int>());
        await Eventually(() => _hub.Count == 1, "only the USB session gone");
        Assert.Equal(202, (await Post(server, "/api/cmd", CommandFrame(lan.SessionKey, 1, "c1", "media.apps"), lan.Session)).Status);
        Assert.Equal("c1", (await lanStream.Next())!["id"]!.GetValue<string>());

        // And the other way round: the LAN listener stops (a network change), the USB mode's HTTP session runs on.
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var usbAgain = "127.0.0.1:" + server.LoopbackBinding!.Port;
        var again = await HttpSignIn(server, host: usbAgain);
        var againStream = await OpenStream(server, again.Session, host: usbAgain);
        await server.StopAsync("update");
        frames = await lanStream.UntilEnd();
        Assert.Equal("update", frames[0]["reason"]!.GetValue<string>());
        Assert.Equal(RemoteCloseCodes.Shutdown, frames[^1]["code"]!.GetValue<int>());
        await Eventually(() => _hub.Count == 1, "only the LAN session gone");
        Assert.Equal(202, (await Post(server, "/api/cmd", CommandFrame(again.SessionKey, 1, "c2", "media.apps"), again.Session, host: usbAgain)).Status);
        Assert.Equal("c2", (await againStream.Next())!["id"]!.GetValue<string>());
    }

    [Fact]
    public async Task Http_on_the_loopback_listener_accepts_host_127_0_0_1_and_gives_a_secure_ready()
    {
        // The USB mode alone: the phone's browser opens http://127.0.0.1:<port> through adb reverse.
        var server = Unstarted();
        Assert.Equal(RemoteStartResult.Ok, await server.StartLoopbackAsync(0));
        var port = server.LoopbackBinding!.Port;
        // Ruling R44: never the name "localhost" (a page there may come from another app on the phone's ::1).
        Assert.Equal(421, (await PostText(server, "/api/session", "{}", host: "localhost:" + port)).Status);
        foreach (var name in new[] { "127.0.0.1", "[::1]" })
        {
            var host = $"{name}:{port}";
            var signedIn = await HttpSignIn(server, host: host);
            Assert.True(signedIn.Ready["secure"]!.GetValue<bool>());
            Assert.True(Assert.Single(_hub.Sessions).Secure);
            var stream = await OpenStream(server, signedIn.Session, host: host);
            Assert.Equal(202, (await Post(server, "/api/cmd", new JsonObject { ["t"] = "bye" }, signedIn.Session, host: host)).Status);
            Assert.Equal(RemoteSession.Normal, Assert.Single(await stream.UntilEnd())["code"]!.GetValue<int>());
            await Eventually(() => _hub.Count == 0, "left with bye");
        }
        // Any other Host is refused as on the LAN (DNS rebinding), and so is a foreign Origin.
        var foreign = await PostText(server, "/api/session", "{}", host: "evil.example:" + port);
        Assert.Equal(421, foreign.Status);
        AssertApiHeaders(foreign.Response, "127.0.0.1:" + port);
        Assert.Equal(403, (await Post(server, "/api/session", HelloFrame.DeepClone(), origin: "http://evil.example", host: "127.0.0.1:" + port)).Status);
    }
}

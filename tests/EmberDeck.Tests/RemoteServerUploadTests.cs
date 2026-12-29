using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>POST /api/upload and the files.* commands on the real server over loopback, with a client that does what the page
/// and the app do: a large file, going on after a cut, several devices, every wrong piece, and strangers in the network who
/// know an id or copy headers.</summary>
public sealed class RemoteServerUploadTests : IAsyncLifetime
{
    private const int Full = RemoteUploadKey.PieceSize;
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(30);
    private static readonly RemoteBinding Lan = new(IPAddress.Loopback, 0, false);

    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-server-upload-").FullName;
    private readonly RemoteDeviceStore _devices;
    private readonly DemandService _demand = new();
    private readonly AudioSpectrum _spectrum = new(() => "speakers", () => throw new InvalidOperationException("no capture in tests"));
    private readonly NetworkService _network = new();
    private readonly RemoteHub _hub;
    private readonly SemaphoreSlim _ui = new(1, 1);
    private readonly RemoteUploads _uploads;
    private readonly RemoteServer _server;
    private readonly System.Collections.Concurrent.ConcurrentBag<IDisposable> _open = [];
    private bool _allowed = true, _listReadable = true;
    /// <summary>What the PC said to the last session that signed in over the WebSocket.</summary>
    private JsonObject? _ready;
    private long _free = 100L << 30;

    public RemoteServerUploadTests()
    {
        _devices = new RemoteDeviceStore(Path.Combine(_root, RemoteDeviceStore.FileName));
        Pair("A");
        _hub = new RemoteHub(_demand, _spectrum, _network, new HaInterest(), () => null, action => _ = Ui(() => { action(); return Task.CompletedTask; }));
        _uploads = new RemoteUploads(new RemoteUploadFolder(Path.Combine(_root, RemoteUploadFolder.FileName), () => Target, () => new([], [])),
            id => _listReadable ? _devices.Find(id) : throw new InvalidOperationException("not readable")) { Right = _ => _allowed, Free = _ => _free, Write = (_, _) => { } };
        _server = Make(_uploads);
    }

    public Task InitializeAsync() => Task.CompletedTask;

    // Not IAsyncDisposable: xunit 2 never calls that on a test class, and each run would leave its files behind.
    public async Task DisposeAsync()
    {
        foreach (var item in _open) item.Dispose();
        await _server.DisposeAsync();
        _uploads.Dispose();
        _spectrum.Dispose();
        TestFolder.Delete(_root);
    }

    private string Target => Path.Combine(_root, "Eingang");
    private string[] Files() => Directory.Exists(Target) ? [.. Directory.EnumerateFiles(Target).Select(f => Path.GetFileName(f)!).Order(StringComparer.Ordinal)] : [];

    private async Task Ui(Func<Task> step)
    {
        await _ui.WaitAsync();
        try { await step(); }
        finally { _ui.Release(); }
    }

    private static string DeviceId(string name) => "dev-" + new string(name[0], 20);
    private static byte[] Key(string name) => SHA256.HashData(Encoding.UTF8.GetBytes("test key " + name));
    private RemoteDevice Pair(string name, RemoteTier tier = RemoteTier.Control)
    {
        var device = new RemoteDevice(DeviceId(name), "Test", "phone", tier, RemoteScopes.None, false, null, null, Key(name), DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
        _devices.Add(device);
        return device;
    }

    private RemoteServer Make(RemoteUploads? uploads)
    {
        var wwwroot = Directory.CreateDirectory(Path.Combine(_root, "wwwroot")).FullName;
        File.WriteAllText(Path.Combine(wwwroot, "remote.html"), "<!doctype html><html><head></head><body></body></html>");
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => true);
        var commands = RemoteCommandTable.Build(host, () => null, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = caller => ((RemoteSession)caller).ImageBase, Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
        });
        return new RemoteServer(_hub, commands, _devices, Ui, RemoteStatic.Load(wwwroot), new RemotePictures(new RemotePictures.Sources()))
        {
            Uploads = uploads, LanBindable = address => address.Equals(IPAddress.Loopback), VpnBindable = address => address.Equals(IPAddress.Loopback),
        };
    }

    private async Task Start(RemoteServer? server = null) => Assert.Equal(RemoteStartResult.Ok, await (server ?? _server).StartAsync(Lan));

    /* ---------------- the client ---------------- */

    /// <summary>One signed-in session, over the WebSocket or over HTTP.</summary>
    private sealed class Link(byte[] ks, string host, Func<JsonObject, Task> send, Func<Task<JsonObject?>> receive, Action? cut = null)
    {
        private readonly SemaphoreSlim _one = new(1, 1);
        private long _seq;
        public string Host { get; } = host;
        public string Sign(params string[] parts) => RemoteCrypto.B64Url(RemoteCrypto.Hmac(ks, parts));

        /// <summary>The whole answer frame of a command.</summary>
        public async Task<JsonObject> Command(string method, object args)
        {
            await _one.WaitAsync();
            try
            {
                var seq = ++_seq;
                var (id, a) = ("c" + seq, args as string ?? JsonSerializer.Serialize(args));
                await send(new JsonObject { ["id"] = id, ["seq"] = seq, ["method"] = method, ["a"] = a, ["mac"] = Sign(seq.ToString(CultureInfo.InvariantCulture), method, a) });
                while (true)
                {
                    var frame = await receive() ?? throw new IOException("closed");
                    if ((string?)frame["id"] == id) return frame;
                }
            }
            finally { _one.Release(); }
        }

        public async Task<JsonObject> Run(string method, object args)
        {
            var answer = await Command(method, args);
            Assert.Null((string?)answer["error"]);
            return answer["result"]!.AsObject();
        }

        public void Cut() => cut?.Invoke();
    }

    private static Task SendFrame(ClientWebSocket socket, JsonObject frame) => socket.SendAsync(Encoding.UTF8.GetBytes(frame.ToJsonString()), WebSocketMessageType.Text, true, CancellationToken.None);

    private static async Task<JsonObject?> Receive(ClientWebSocket socket)
    {
        using var timeout = new CancellationTokenSource(Patience);
        using var message = new MemoryStream();
        var buffer = new byte[16384];
        while (true)
        {
            var part = await socket.ReceiveAsync(buffer, timeout.Token);
            if (part.MessageType == WebSocketMessageType.Close) return null;
            message.Write(buffer, 0, part.Count);
            if (part.EndOfMessage) return JsonNode.Parse(message.ToArray())!.AsObject();
        }
    }

    private async Task<Link> SignIn(string device = "A", RemoteBinding? listener = null, string? origin = null)
    {
        var host = "127.0.0.1:" + (listener ?? _server.Binding!).Port;
        var socket = new ClientWebSocket();
        _open.Add(socket);
        socket.Options.SetRequestHeader("Origin", origin ?? "http://" + host);
        await socket.ConnectAsync(new Uri($"ws://{host}/ws"), CancellationToken.None);
        var nonceS = (string)(await Receive(socket))!["nonceS"]!;
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        await SendFrame(socket, new JsonObject { ["t"] = "auth", ["device"] = DeviceId(device), ["nonceC"] = nonceC, ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(Key(device), "auth", nonceS, nonceC)) });
        _ready = await Receive(socket);
        Assert.Equal("ready", (string)_ready!["t"]!);
        return new Link(RemoteCrypto.Hmac(Key(device), "sess", nonceS, nonceC), host, frame => SendFrame(socket, frame), () => Receive(socket), socket.Abort);
    }

    /// <summary>Signs in as the app's "Share to EmberDeck" and the page without a WebSocket do (contract, section 10).</summary>
    private async Task<Link> SignInOverHttp(HttpClient http, string device = "A")
    {
        var host = "127.0.0.1:" + _server.Binding!.Port;
        async Task<Answer> Send(string path, JsonObject body, string? session = null)
        {
            var headers = new Dictionary<string, string> { ["Origin"] = "http://" + host };
            if (session != null) headers["X-ED-Session"] = session;
            return await Post(http, host, headers, Encoding.UTF8.GetBytes(body.ToJsonString()), "application/json", path);
        }
        var challenge = JsonNode.Parse((await Send("/api/session", new JsonObject
        {
            ["t"] = "hello", ["form"] = "phone", ["platform"] = "android", ["client"] = new JsonObject { ["app"] = 1, ["version"] = "1.2.0", ["webview"] = "131" },
        })).Body)!;
        Assert.Equal(("challenge", 1), ((string)challenge["t"]!, (int)challenge["v"]!));
        string nonceS = (string)challenge["nonceS"]!, nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        var ready = JsonNode.Parse((await Send("/api/auth", new JsonObject
        {
            ["t"] = "auth", ["device"] = DeviceId(device), ["nonceC"] = nonceC, ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(Key(device), "auth", nonceS, nonceC)),
        }, (string)challenge["session"]!)).Body)!;
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(Key(device), "ready", nonceS, nonceC)), (string)ready["mac"]!);
        var signedIn = (string)ready["session"]!;

        var request = new HttpRequestMessage(HttpMethod.Post, $"http://{host}/api/stream") { Content = new StringContent("{}", Encoding.UTF8, "application/json") };
        request.Headers.TryAddWithoutValidation("Origin", "http://" + host);
        request.Headers.TryAddWithoutValidation("X-ED-Session", signedIn);
        var stream = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
        _open.Add(stream);
        Assert.Equal(200, (int)stream.StatusCode);
        var reader = new StreamReader(await stream.Content.ReadAsStreamAsync(), Encoding.UTF8);
        _open.Add(reader);
        return new Link(RemoteCrypto.Hmac(Key(device), "sess", nonceS, nonceC), host,
            async frame => Assert.Equal(202, (await Send("/api/cmd", frame, signedIn)).Status),
            async () =>
            {
                using var timeout = new CancellationTokenSource(Patience);
                while (await reader.ReadLineAsync(timeout.Token) is { } line)
                    if (line.StartsWith("data: ", StringComparison.Ordinal)) return JsonNode.Parse(line["data: ".Length..])!.AsObject();
                return null;
            }, stream.Dispose);
    }

    private HttpClient Http(int connections = 10)
    {
        var client = new HttpClient(new SocketsHttpHandler { MaxConnectionsPerServer = connections, UseProxy = false, AllowAutoRedirect = false }) { Timeout = Patience };
        _open.Add(client);
        return client;
    }

    private static Dictionary<string, string> Headers(Link link, string upload, long offset, int number, byte[] piece)
    {
        using var key = RemoteUploadKey.From(link.Sign, upload)!;
        var head = RemotePieceHead.Of(offset, number, piece);
        return new()
        {
            ["Origin"] = "http://" + link.Host, ["X-ED-Upload"] = upload, ["X-ED-Offset"] = offset.ToString(CultureInfo.InvariantCulture), ["X-ED-Try"] = number.ToString(CultureInfo.InvariantCulture),
            ["X-ED-Sum"] = head.Sum, ["X-ED-Mac"] = key.PieceMac(head),
        };
    }

    private sealed record Answer(int Status, string Body, HttpResponseHeaders? Head = null)
    {
        public string? Word => Body.Length == 0 ? null : (string?)JsonNode.Parse(Body)!["error"];
        public long? Next => Body.Length == 0 ? null : (long?)JsonNode.Parse(Body)!["next"];
        public (int, string?, long?) All => (Status, Word, Next);
    }

    private static async Task<Answer> Post(HttpClient http, string host, Dictionary<string, string> headers, byte[] body, string? type = "application/octet-stream", string path = RemoteServer.UploadPath)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"http://{host}{path}") { Content = new ByteArrayContent(body) };
        if (type != null) request.Content.Headers.TryAddWithoutValidation("Content-Type", type);
        foreach (var (name, value) in headers) request.Headers.TryAddWithoutValidation(name, value);
        using var response = await http.SendAsync(request);
        return new((int)response.StatusCode, await response.Content.ReadAsStringAsync(), response.Headers);
    }

    private static Task<Answer> Piece(HttpClient http, Link link, string upload, long offset, int number, byte[] piece) => Post(http, link.Host, Headers(link, upload, offset, number, piece), piece);

    private static async Task<string> Begin(Link link, long size, string name = "a.jpg") => (string)(await link.Run("files.begin", new { name, size, once = Once() }))["upload"]!;
    private static string Once() => RemoteCrypto.B64Url(RemoteCrypto.Random(16));
    private static string Sha(byte[] content) => RemoteCrypto.B64Url(SHA256.HashData(content));
    private static byte[] Content(long offset, int length, int seed = 1) => UploadVectors.Content(offset, length, seed);

    /// <summary>Sends a file from <paramref name="from"/> on, as the page does; the number after the last one.</summary>
    private static async Task<int> SendRest(HttpClient http, Link link, string upload, long size, long from = 0, int number = 1, int seed = 1)
    {
        for (var offset = from; offset < size; offset += Full)
        {
            var piece = Content(offset, (int)Math.Min(Full, size - offset), seed);
            Assert.Equal((200, null, (long?)(offset + piece.Length)), (await Piece(http, link, upload, offset, number++, piece)).All);
        }
        return number;
    }

    private static async Task<string> Finish(Link link, string upload, string sha256)
    {
        var saved = await link.Run("files.end", new { upload, sha256 });
        Assert.Null((string?)saved["error"]);
        using var key = RemoteUploadKey.From(link.Sign, upload)!;
        Assert.Equal(key.SavedProof(sha256, (string)saved["name"]!), (string)saved["proof"]!);
        return (string)saved["name"]!;
    }

    /// <summary>A connection of its own that sends headers and then as much of a body as it likes.</summary>
    private async Task<NetworkStream> RawPost(string host, Dictionary<string, string> headers, long length, bool chunked = false)
    {
        var tcp = new TcpClient();
        _open.Add(tcp);
        await tcp.ConnectAsync(IPAddress.Loopback, int.Parse(host.Split(':')[1], CultureInfo.InvariantCulture));
        var text = $"POST {RemoteServer.UploadPath} HTTP/1.1\r\nHost: {host}\r\nContent-Type: application/octet-stream\r\n{(chunked ? "Transfer-Encoding: chunked" : "Content-Length: " + length)}\r\n"
            + string.Concat(headers.Select(h => $"{h.Key}: {h.Value}\r\n")) + "\r\n";
        var stream = tcp.GetStream();
        await stream.WriteAsync(Encoding.ASCII.GetBytes(text));
        return stream;
    }

    /// <summary>The status line, "" when the server cut the connection without an answer.</summary>
    private static async Task<string> FirstLine(NetworkStream stream, TimeSpan? wait = null)
    {
        using var timeout = new CancellationTokenSource(wait ?? Patience);
        var line = new StringBuilder();
        var one = new byte[1];
        try
        {
            while (await stream.ReadAsync(one, timeout.Token) == 1 && one[0] != '\n') line.Append((char)one[0]);
        }
        catch (IOException) { return ""; }
        return line.ToString().Trim();
    }

    /* ---------------- whole files ---------------- */

    /// <summary>No stand-in on either side: the app's Java code (HostRun.java) sends to this server.</summary>
    [AndroidJdkFact]
    public async Task The_android_apps_own_code_sends_files_to_this_host()
    {
        await Start();
        using var app = AndroidAppRun.Begin(DeviceId("A"), RemoteCrypto.B64Url(Key("A")), $"http://127.0.0.1:{_server.Binding!.Port}/");
        int[] sizes = [0, 1, Full, Full + 1, 5 * Full + 77];
        Assert.Equal("done 5 Eingang", await app.Ask("files " + string.Join(' ', sizes)));
        foreach (var size in sizes) Assert.Equal(AndroidAppRun.Content(size), File.ReadAllBytes(Path.Combine(Target, $"Bild \u00FC\U0001F4F7 {size}.jpg")));
        Assert.Equal(5, Files().Length);

        // The listener stops in the middle and comes back on the same port: the app goes on by itself.
        const int big = 60_000_000;
        var port = _server.Binding!.Port;
        var going = app.Ask("files " + big);
        while (!Files().Any(f => f.EndsWith(".part", StringComparison.Ordinal))) await Task.Delay(20);
        await Task.Delay(150);
        Assert.False(going.IsCompleted);
        await _server.StopAsync("stopped");
        await Task.Delay(500);
        Assert.Equal(RemoteStartResult.Ok, await _server.StartAsync(new RemoteBinding(IPAddress.Loopback, port, false)));
        Assert.Equal("done 1 Eingang", await going);
        Assert.Equal(AndroidAppRun.Content(big), File.ReadAllBytes(Path.Combine(Target, $"Bild \u00FC\U0001F4F7 {big}.jpg")));
    }

    /// <summary>Two commands for each small file: more than this server takes of one session at once (CommandBurst, CommandsPerSecond).</summary>
    [AndroidJdkFact]
    public async Task A_hundred_small_files_from_the_android_app_do_not_stop()
    {
        await Start();
        using var app = AndroidAppRun.Begin(DeviceId("A"), RemoteCrypto.B64Url(Key("A")), $"http://127.0.0.1:{_server.Binding!.Port}/");
        var watch = Stopwatch.StartNew();
        Assert.Equal("done 100 Eingang", await app.Ask("files " + string.Join(' ', Enumerable.Range(5000, 100))));
        // Nothing was broken, so the screen never says so.
        Assert.Equal("done 0", await app.Ask("waits"));
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(30), $"100 files of 5 KB took {watch.Elapsed.TotalSeconds:F1} s");
        Assert.Equal(100, Files().Length);
    }

    [Fact]
    public async Task Two_hundred_megabytes_arrive_whole()
    {
        await Start();
        const long size = 200L * 1024 * 1024 + 12345;
        var link = await SignIn();
        var http = Http();
        var upload = await Begin(link, size, "Film.mp4");
        using var sum = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        // One period of the test content repeated: making 200 MB byte by byte would take longer than sending them.
        var watch = Stopwatch.StartNew();
        var number = 1;
        for (long offset = 0; offset < size; offset += Full)
        {
            var piece = Content(offset, (int)Math.Min(Full, size - offset));
            sum.AppendData(piece);
            Assert.Equal((200, null, (long?)(offset + piece.Length)), (await Piece(http, link, upload, offset, number++, piece)).All);
        }
        var sent = watch.Elapsed;
        var sha256 = RemoteCrypto.B64Url(sum.GetHashAndReset());
        Assert.Equal("Film.mp4", await Finish(link, upload, sha256));
        await using var file = File.OpenRead(Path.Combine(Target, "Film.mp4"));
        Assert.Equal((size, sha256), (file.Length, RemoteCrypto.B64Url(await SHA256.HashDataAsync(file))));
        Assert.Equal(["Film.mp4"], Files());
        Console.WriteLine($"upload: {size} bytes in {sent.TotalMilliseconds:0} ms, end in {(watch.Elapsed - sent).TotalMilliseconds:0} ms");
    }

    [Fact]
    public async Task After_a_cut_in_the_middle_of_a_piece_the_next_session_goes_on()
    {
        await Start();
        const long size = 5L * Full + 99;
        var first = await SignIn();
        var upload = await Begin(first, size);
        await SendRest(Http(), first, upload, 2 * Full);
        // The phone falls asleep: half a piece, then both links are gone.
        var piece = Content(2 * Full, Full);
        var raw = await RawPost(first.Host, Headers(first, upload, 2 * Full, 3, piece), Full);
        await raw.WriteAsync(piece.AsMemory(0, 100_000));
        raw.Socket.Close(0);
        first.Cut();

        var second = await SignIn();
        Assert.Equal(2L * Full, (long)(await second.Run("files.status", new { upload }))["next"]!);
        // A piece signed for the session that is gone proves nothing any more.
        var http = Http();
        Assert.Equal((403, "mac", null), (await Piece(http, first, upload, 2 * Full, 4, piece)).All);
        await SendRest(http, second, upload, size, 2 * Full, 5);
        await Finish(second, upload, Sha(Content(0, (int)size)));
        Assert.Equal(Content(0, (int)size), await File.ReadAllBytesAsync(Path.Combine(Target, "a.jpg")));
    }

    /// <summary>The app's "Share to EmberDeck" has no WebSocket; its session is made in another place of the server.</summary>
    [Fact]
    public async Task Over_http_alone_a_file_arrives_too_also_after_a_cut()
    {
        await Start();
        const int size = 3 * Full + 5;
        var http = Http();
        var first = await SignInOverHttp(http);
        var upload = await Begin(first, size, "Geteilt.jpg");
        await SendRest(http, first, upload, Full);
        first.Cut();
        var second = await SignInOverHttp(http);
        Assert.Equal((403, "mac", null), (await Piece(http, second, upload, Full, 2, Content(Full, Full))).All);
        Assert.Equal((long)Full, (long)(await second.Run("files.status", new { upload }))["next"]!);
        await SendRest(http, second, upload, size, Full, 3);
        Assert.Equal("Geteilt.jpg", await Finish(second, upload, Sha(Content(0, size))));
        Assert.Equal(Content(0, size), await File.ReadAllBytesAsync(Path.Combine(Target, "Geteilt.jpg")));
    }

    /// <summary>The PC's network changes, or the cable goes: the listener stops, the upload does not.</summary>
    [Fact]
    public async Task An_upload_outlasts_a_listener_that_stops()
    {
        await Start();
        var link = await SignIn();
        var upload = await Begin(link, 3 * Full);
        await SendRest(Http(), link, upload, Full);
        await _server.StopAsync("stopped");
        await Start();
        link = await SignIn();
        Assert.Equal((long)Full, (long)(await link.Run("files.status", new { upload }))["next"]!);
        await SendRest(Http(), link, upload, 3 * Full, Full, 9);
        await Finish(link, upload, Sha(Content(0, 3 * Full)));
    }

    [Fact]
    public async Task Two_devices_and_page_and_app_of_one_send_at_the_same_time()
    {
        Pair("B");
        await Start();
        const int size = 40 * Full + 7;
        async Task Send(string device, int seed)
        {
            var link = await SignIn(device);
            var http = Http();
            var upload = await Begin(link, size, "IMG_0001.jpg");
            await SendRest(http, link, upload, size, seed: seed);
            var name = await Finish(link, upload, Sha(Content(0, size, seed)));
            Assert.Equal(Content(0, size, seed), await File.ReadAllBytesAsync(Path.Combine(Target, name)));
        }
        await Task.WhenAll(Task.Run(() => Send("A", 1)), Task.Run(() => Send("A", 2)), Task.Run(() => Send("B", 3)), Task.Run(() => Send("B", 4)));
        Assert.Equal(["IMG_0001 (2).jpg", "IMG_0001 (3).jpg", "IMG_0001 (4).jpg", "IMG_0001.jpg"], Files());
    }

    [Fact]
    public async Task Pieces_never_wait_for_the_interfaces_thread()
    {
        await Start();
        var link = await SignIn();
        var upload = await Begin(link, 4 * Full);
        await _ui.WaitAsync();
        try { await SendRest(Http(), link, upload, 4 * Full).WaitAsync(TimeSpan.FromSeconds(20)); }
        finally { _ui.Release(); }
        // Nor does the interface wait for a drive: a command that takes its time holds nobody up.
        await Finish(link, upload, Sha(Content(0, 4 * Full)));
    }

    /* ---------------- commands ---------------- */

    [Fact]
    public async Task Without_the_right_a_file_command_is_refused_like_every_other()
    {
        await Start();
        var link = await SignIn();
        _allowed = false;
        foreach (var method in new[] { "files.begin", "files.status", "files.end", "files.cancel" })
        {
            var answer = await link.Command(method, new { name = "a", size = 1, once = Once(), upload = Once(), sha256 = Sha([]) });
            Assert.Equal((null, "Für dieses Gerät nicht freigegeben."), (answer["result"], (string?)answer["error"]));
        }
        _allowed = true;
        Assert.StartsWith("Ungültige Anfrage", (string)(await link.Command("files.begin", "{\"size\":\"x\"}"))["error"]!);
        Assert.Equal("Nur am PC möglich.", (string)(await link.Command("files.open", new { }))["error"]!);
        Assert.Empty(Files());
    }

    /// <summary>Page and app send only after a true "files". It says what a command would say now, not only that the switch is on:
    /// an EmberDeck that takes no files never promises to.</summary>
    [Fact]
    public async Task The_ready_frame_says_whether_a_file_may_come()
    {
        await Start();
        await SignIn();
        Assert.True((bool)_ready!["files"]!);
        _allowed = false;
        await SignIn();
        Assert.False((bool)_ready!["files"]!);
        await using var server = Make(null);
        await Start(server);
        Assert.True(_devices.Update(_devices.Find(DeviceId("A"))! with { Files = true }));
        await SignIn(listener: server.Binding);
        Assert.False((bool)_ready!["files"]!);
    }

    [Fact]
    public async Task A_device_that_only_looks_sends_nothing()
    {
        Pair("V", RemoteTier.View);
        await Start();
        Assert.Equal("Für dieses Gerät nicht freigegeben.", (string)(await (await SignIn("V")).Command("files.begin", new { name = "a", size = 1, once = Once() }))["error"]!);
    }

    [Fact]
    public async Task An_emberdeck_without_the_feature_knows_neither_command_nor_address()
    {
        await using var server = Make(null);
        await Start(server);
        var link = await SignIn(listener: server.Binding);
        Assert.Equal("Nur am PC möglich.", (string)(await link.Command("files.begin", new { name = "a", size = 1, once = Once() }))["error"]!);
        Assert.Equal((404, ""), ((await Piece(Http(), link, Once(), 0, 1, [1])).Status, (await Piece(Http(), link, Once(), 0, 1, [1])).Body));
    }

    /// <summary>The page of home on the road: its socket works, /api/* does not. In the app and on a page opened from the VPN
    /// address itself it does.</summary>
    [Fact]
    public async Task On_the_road_the_page_of_home_hears_road()
    {
        await Start();
        Assert.Equal(RemoteStartResult.Ok, await _server.StartVpnAsync(new RemoteBinding(IPAddress.Loopback, 0, false) { Vpn = true }));
        var home = await SignIn();
        var upload = await Begin(home, 5);
        await SendRest(Http(), home, upload, 5);
        var road = await SignIn(listener: _server.VpnBinding, origin: "http://" + home.Host);
        foreach (var method in new[] { "files.begin", "files.status", "files.end" })
            Assert.Equal("road", (string?)(await road.Run(method, new { name = "a", size = 1, once = Once(), upload, sha256 = Sha(Content(0, 5)) }))["error"]);
        Assert.Single(Files());
        var own = await SignIn(listener: _server.VpnBinding);
        await Finish(own, upload, Sha(Content(0, 5)));
    }

    /* ---------------- wrong pieces ---------------- */

    [Fact]
    public async Task Each_wrong_piece_gets_its_answer_and_the_connection_goes_on()
    {
        await Start();
        var link = await SignIn();
        var http = Http(1);
        const int size = 2 * Full + 7;
        var upload = await Begin(link, size);
        var piece = Content(0, Full);
        var number = 1;
        Dictionary<string, string> Good() => Headers(link, upload, 0, number++, piece);
        Dictionary<string, string> With(string name, string? value)
        {
            var headers = Good();
            if (value == null) headers.Remove(name); else headers[name] = value;
            return headers;
        }

        foreach (var name in new[] { "X-ED-Upload", "X-ED-Offset", "X-ED-Try", "X-ED-Sum", "X-ED-Mac" })
        {
            Assert.Equal((name, (400, "header", null)), (name, (await Post(http, link.Host, With(name, null), piece)).All));
            Assert.Equal((name, (400, "header", null)), (name, (await Post(http, link.Host, With(name, "?"), piece)).All));
        }
        Assert.Equal((404, "unknown", null), (await Post(http, link.Host, With("X-ED-Upload", Once()), piece)).All);
        Assert.Equal((403, "mac", null), (await Post(http, link.Host, With("X-ED-Mac", new string('A', 43)), piece)).All);
        Assert.Equal((403, "mac", null), (await Post(http, link.Host, With("X-ED-Try", "77"), piece)).All);
        Assert.Equal((403, "mac", null), (await Post(http, link.Host, With("X-ED-Offset", "262144"), piece)).All);
        // Right headers, another body.
        Assert.Equal((403, "mac", null), (await Post(http, link.Host, Good(), Content(0, Full, 2))).All);
        Assert.Equal((400, "length", null), (await Post(http, link.Host, Good(), piece[..^1])).All);
        Assert.Equal((400, "length", null), (await Post(http, link.Host, Good(), [])).All);
        Assert.Equal((409, "offset", (long?)0), (await Piece(http, link, upload, Full, number++, piece)).All);
        Assert.Equal((409, "offset", (long?)0), (await Piece(http, link, upload, 0, 1, piece)).All);
        // None of them did any harm.
        Assert.Equal((200, null, (long?)Full), (await Post(http, link.Host, Good(), piece)).All);
        Assert.Equal((409, "offset", (long?)Full), (await Post(http, link.Host, Good(), piece)).All);
        await SendRest(http, link, upload, size, Full, number);
        await Finish(link, upload, Sha(Content(0, size)));
        Assert.True(_server.Refusals.Counts[RemoteRefusalCodes.Mac] >= 4);
    }

    [Fact]
    public async Task What_is_no_piece_at_all_gets_an_empty_answer()
    {
        await Start();
        var link = await SignIn();
        var http = Http(1);
        var upload = await Begin(link, Full);
        var piece = Content(0, Full);
        var good = Headers(link, upload, 0, 1, piece);
        foreach (var type in new[] { null, "application/json", "text/plain", "multipart/form-data; boundary=x", "application/octet-stream; charset=utf-8" })
            Assert.Equal((type, 415, ""), (type, (await Post(http, link.Host, good, piece, type)).Status, (await Post(http, link.Host, good, piece, type)).Body));
        foreach (var origin in new[] { null, "http://evil.example", "https://" + link.Host })
        {
            var headers = new Dictionary<string, string>(good);
            if (origin == null) headers.Remove("Origin"); else headers["Origin"] = origin;
            var answer = await Post(http, link.Host, headers, piece);
            Assert.Equal((origin, 403, ""), (origin, answer.Status, answer.Body));
        }
        Assert.Equal((403, ""), ((await Post(http, link.Host, new(good) { ["Sec-Fetch-Site"] = "cross-site" }, piece)).Status, ""));
        Assert.Equal((421, ""), ((await Post(http, link.Host, new(good) { ["Host"] = "evil.example" }, piece)).Status, ""));
        using var get = await http.SendAsync(new HttpRequestMessage(HttpMethod.Get, $"http://{link.Host}{RemoteServer.UploadPath}"));
        Assert.Equal((405, "POST"), ((int)get.StatusCode, string.Join(",", get.Content.Headers.Allow)));
        Assert.DoesNotContain(get.Headers, h => h.Key.StartsWith("Access-Control-", StringComparison.OrdinalIgnoreCase));
        // Commands still take JSON only.
        Assert.Equal(415, (await Post(http, link.Host, new() { ["Origin"] = "http://" + link.Host, ["X-ED-Session"] = Once() }, [1], path: "/api/cmd")).Status);
        Assert.Equal((200, null, (long?)Full), (await Post(http, link.Host, good, piece)).All);
    }

    [Fact]
    public async Task A_header_twice_too_many_bytes_and_a_body_without_length_are_refused()
    {
        await Start();
        var link = await SignIn();
        var upload = await Begin(link, 2 * Full);
        var piece = Content(0, Full);
        var good = Headers(link, upload, 0, 1, piece);

        var twice = await RawPost(link.Host, new(good) { ["X-ED-Try"] = "1\r\nX-ED-Try: 1" }, Full);
        await twice.WriteAsync(piece);
        Assert.Equal("HTTP/1.1 400 Bad Request", await FirstLine(twice));

        var none = await RawPost(link.Host, good, 0, chunked: true);
        await none.WriteAsync(Encoding.ASCII.GetBytes("5\r\nabcde\r\n0\r\n\r\n"));
        Assert.Equal("HTTP/1.1 411 Length Required", await FirstLine(none));

        // Nothing of a body that is too large is read: the answer comes while the client still sends.
        var large = await RawPost(link.Host, good, Full + 1);
        Assert.Equal("HTTP/1.1 413 Payload Too Large", await FirstLine(large));
        var huge = await RawPost(link.Host, good, 5L << 30);
        Assert.Equal("HTTP/1.1 413 Payload Too Large", await FirstLine(huge));
        Assert.Equal(200, (await Post(Http(), link.Host, good, piece)).Status);
    }

    [Fact]
    public async Task Rights_the_list_and_the_drive_in_the_middle_of_a_file()
    {
        await Start();
        var link = await SignIn();
        var http = Http(1);
        var piece = Content(0, Full);
        var upload = await Begin(link, 2 * Full);
        _listReadable = false;
        var unreadable = await Piece(http, link, upload, 0, 1, piece);
        Assert.Equal((500, ""), (unreadable.Status, unreadable.Body));
        _listReadable = true;
        Assert.Equal(200, (await Piece(http, link, upload, 0, 2, piece)).Status);
        _free = (1L << 30) + 5;
        Assert.Equal((507, "space", null), (await Piece(http, link, upload, Full, 3, piece)).All);
        Assert.Empty(Files());
        _free = 100L << 30;
        upload = await Begin(link, 2 * Full);
        _allowed = false;
        Assert.Equal((403, "rights", null), (await Piece(http, link, upload, 0, 1, piece)).All);
        Assert.Equal((404, "unknown", null), (await Piece(http, link, upload, 0, 2, piece)).All);
        Assert.Empty(Files());
    }

    /* ---------------- the reading place ---------------- */

    [Fact]
    public async Task Wrong_right_wrong_right_on_one_connection()
    {
        await Start();
        var link = await SignIn();
        var upload = await Begin(link, 2 * Full);
        var http = Http(1);
        byte[] first = Content(0, Full), second = Content(Full, Full), other = Content(0, Full, 9);
        Assert.Equal((403, "mac", null), (await Post(http, link.Host, Headers(link, upload, 0, 1, first), other)).All);
        Assert.Equal((200, null, (long?)Full), (await Piece(http, link, upload, 0, 2, first)).All);
        Assert.Equal((403, "mac", null), (await Post(http, link.Host, Headers(link, upload, Full, 3, second), other)).All);
        Assert.Equal((200, null, (long?)(2 * Full)), (await Piece(http, link, upload, Full, 4, second)).All);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_body_that_is_too_slow_or_cut_holds_up_nothing(bool cut)
    {
        await Start();
        _server.PieceTime = TimeSpan.FromMilliseconds(cut ? 30_000 : 300);
        var link = await SignIn();
        var upload = await Begin(link, Full);
        var piece = Content(0, Full);
        var raw = await RawPost(link.Host, Headers(link, upload, 0, 1, piece), Full);
        await raw.WriteAsync(piece.AsMemory(0, 5000));
        if (cut) raw.Socket.Close(0);
        // Too slow: the connection goes without an answer. The body keeps trickling, or the web server's own lowest speed would
        // end it after five seconds.
        else
        {
            var trickle = Task.Run(async () =>
            {
                try { while (true) { await raw.WriteAsync(new byte[100]); await Task.Delay(100); } }
                catch (Exception ex) when (ex is IOException or ObjectDisposedException) { /* cut, as it should be */ }
            });
            var all = new StringBuilder();
            while (await FirstLine(raw) is { Length: > 0 } line) all.AppendLine(line);
            Assert.Equal("", all.ToString());
            await trickle.WaitAsync(Patience);
        }
        _server.PieceTime = TimeSpan.FromSeconds(30);
        Assert.Equal((200, null, (long?)Full), (await Piece(Http(), link, upload, 0, 2, piece)).All);
    }

    /// <summary>Somebody without a key: a refused body is dropped, but not for as long as he likes. It trickles faster than the
    /// web server's own lowest speed, which would end it otherwise.</summary>
    [Fact]
    public async Task A_refused_body_that_trickles_ends_after_five_seconds()
    {
        await Start();
        var link = await SignIn();
        var upload = await Begin(link, Full);
        var headers = Headers(link, upload, 0, 1, Content(0, Full));
        headers["X-ED-Mac"] = new string('A', 43);
        var watch = Stopwatch.StartNew();
        var raw = await RawPost(link.Host, headers, Full);
        var trickle = Task.Run(async () =>
        {
            try { while (watch.Elapsed < TimeSpan.FromSeconds(20)) { await raw.WriteAsync(new byte[100]); await Task.Delay(100); } }
            catch (Exception ex) when (ex is IOException or ObjectDisposedException) { /* cut, as it should be */ }
        });
        Assert.Equal("", await FirstLine(raw));
        Assert.InRange(watch.Elapsed, TimeSpan.FromSeconds(4), TimeSpan.FromSeconds(12));
        await trickle;
    }

    /// <summary>A newer request cuts the older one whose body still comes, and only that: whatever comes next on the older
    /// one's connection is answered.</summary>
    [Fact]
    public async Task A_newer_request_never_hits_what_comes_after_the_older_one()
    {
        await Start();
        var link = await SignIn();
        const int rounds = 400;
        var upload = await Begin(link, (long)rounds * Full);
        HttpClient one = Http(1), two = Http(1);
        var wrong = Headers(link, Once(), 0, 1, [1]);
        long at = 0;
        var number = 1;
        for (var round = 0; round < rounds; round++)
        {
            var piece = Content(at, Full);
            Dictionary<string, string> older = Headers(link, upload, at, number++, piece), newer = Headers(link, upload, at, number++, piece);
            // The older one, then an ordinary request on its connection; the newer one at about the same time.
            var first = Task.Run(async () =>
            {
                int? status = null;
                try { status = (await Post(one, link.Host, older, piece)).Status; }
                catch (HttpRequestException) { /* cut by the newer one: allowed */ }
                var next = await Post(one, link.Host, wrong, [1]);
                return (status, next.Word);
            });
            var second = await Post(two, link.Host, newer, piece);
            var (own, after) = await first;
            Assert.Equal("unknown", after);
            Assert.True(own is null or 200 or 409, $"round {round}: {own}");
            Assert.True(second.Status is 200 or 409, $"round {round}: {second.Status} {second.Word}");
            // One of the two has stored it, whichever came first.
            Assert.Equal(at += Full, second.Next);
        }
    }

    /// <summary>Three strangers in the Wi-Fi at 300 bytes a second each, who know the id or copy the headers of the request
    /// under way: the file arrives all the same (contract, section 14).</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Strangers_who_know_the_id_or_copy_headers_hold_up_nothing(bool copy)
    {
        await Start();
        var link = await SignIn();
        const int size = 4 * Full;
        var upload = await Begin(link, size);
        var http = Http();
        using var stop = new CancellationTokenSource();
        Dictionary<string, string>? seen = null;
        var tries = 0;

        async Task Stranger()
        {
            while (!stop.IsCancellationRequested)
            {
                var headers = copy ? Volatile.Read(ref seen) : new(Headers(link, upload, 0, 1, [1])) { ["X-ED-Mac"] = new string('A', 43) };
                if (headers == null) { await Task.Delay(5); continue; }
                try
                {
                    var raw = await RawPost(link.Host, headers, Full);
                    Interlocked.Increment(ref tries);
                    while (!stop.IsCancellationRequested)
                    {
                        await raw.WriteAsync(new byte[30], stop.Token);
                        await Task.Delay(100, stop.Token);
                    }
                }
                catch (Exception ex) when (ex is IOException or SocketException or OperationCanceledException) { /* cut: the next try */ }
            }
        }
        var strangers = Enumerable.Range(0, 3).Select(_ => Task.Run(Stranger)).ToArray();

        var watch = Stopwatch.StartNew();
        var number = 1;
        for (long offset = 0; offset < size;)
        {
            var piece = Content(offset, Full);
            var headers = Headers(link, upload, offset, number++, piece);
            if (copy)
            {
                // The own link breaks in the middle of the body, and the strangers have the headers.
                var raw = await RawPost(link.Host, headers, Full);
                await raw.WriteAsync(piece.AsMemory(0, 1000));
                Volatile.Write(ref seen, headers);
                await Task.Delay(150);
                raw.Socket.Close(0);
                headers = Headers(link, upload, offset, number++, piece);
            }
            Assert.Equal((200, null, (long?)(offset += Full)), (await Post(http, link.Host, headers, piece)).All);
        }
        var took = watch.Elapsed;
        await Finish(link, upload, Sha(Content(0, size)));
        Assert.True(tries >= 3);
        Assert.InRange(took, TimeSpan.Zero, TimeSpan.FromSeconds(10));
        await stop.CancelAsync();
        await Task.WhenAll(strangers);
    }
}

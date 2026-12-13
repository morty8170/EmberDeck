using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Net.Security;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Simulated HTTP answers for the services (no network, no real accounts): every request goes to
/// <see cref="Respond"/>, which returns a canned answer or throws like a failing network would.</summary>
internal sealed class FakeHttp(Func<HttpRequestMessage, Task<HttpResponseMessage>> respond) : HttpMessageHandler
{
    public ConcurrentQueue<string> Requests { get; } = new();
    public int Count(string part) => Requests.Count(r => r.Contains(part, StringComparison.Ordinal));
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
    {
        Requests.Enqueue(request.Method + " " + request.RequestUri);
        token.ThrowIfCancellationRequested();
        return await respond(request);
    }
    public static HttpResponseMessage Json(object body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body is string text ? text : JsonSerializer.Serialize(body), Encoding.UTF8, "application/json") };
    public static HttpResponseMessage Text(string body, string type, HttpStatusCode status) => new(status) { Content = new StringContent(body, Encoding.UTF8, type) };
}

/// <summary>Uses the fake HTTP answers and an in-memory credential store for everything created in this async flow,
/// so tests never touch the network or the real Windows credentials.</summary>
internal sealed class FakeScope : IDisposable
{
    public ConcurrentDictionary<string, string> Secrets { get; } = new();
    public FakeScope(FakeHttp? http = null)
    {
        SafeHttp.TestHandler.Value = http == null ? null : () => http;
        CredentialStore.TestStore.Value = Secrets;
    }
    public void Dispose() { SafeHttp.TestHandler.Value = null; CredentialStore.TestStore.Value = null; }

    public static async Task Until(Func<bool> condition, int milliseconds = 5000)
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (!condition())
        {
            if (watch.ElapsedMilliseconds > milliseconds) throw new TimeoutException("Condition not reached in time.");
            await Task.Delay(20);
        }
    }
}

/// <summary>
/// A small Home Assistant WebSocket server on 127.0.0.1 (raw TCP with the WebSocket handshake, no HTTP.sys): sign-in,
/// get_states, subscribe_entities, call_service with results and closing. Each connection runs <see cref="Script"/>;
/// the default one behaves like Home Assistant.
/// </summary>
internal sealed class FakeHomeAssistant : IAsyncDisposable
{
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _stop = new();
    public int Connections;
    public ConcurrentQueue<JsonNode> Received { get; } = new();
    public JsonArray States { get; set; } = [];
    public bool SignIn { get; set; } = true;
    public bool SubscribeEntitiesKnown { get; set; } = true;
    public bool SubscribeEntitiesRefused { get; set; }
    /// <summary>Like a token of a user without administrator rights: subscribing to a custom event (EmberDeck's own) is
    /// refused, state_changed, get_states and subscribe_entities are allowed.</summary>
    public bool OwnEventRefused { get; set; }
    public bool CloseAfterSignIn { get; set; }
    /// <summary>The answer to a call_service (null: no answer at all).</summary>
    public Func<JsonNode, object?> CallResult { get; set; } = call => new { id = call["id"]!.GetValue<int>(), type = "result", success = true, result = new { } };
    public int EntityEvents;
    /// <summary>Messages refused because their id was not larger than every id before it (Home Assistant: id_reuse).</summary>
    public int IdReuses;
    public ConcurrentQueue<Session> Sessions { get; } = new();
    /// <summary>With a certificate the server speaks HTTPS (TLS before the WebSocket handshake).</summary>
    public X509Certificate2? Certificate { get; init; }
    private readonly int _port;
    public Uri Url => new($"{(Certificate != null ? "https" : "http")}://127.0.0.1:{_port}");

    public FakeHomeAssistant()
    {
        _listener.Start();
        _port = ((IPEndPoint)_listener.LocalEndpoint).Port;
        _ = AcceptAsync();
    }

    /// <summary>A self-signed certificate like Home Assistant's own. SChannel needs a stored key for a server certificate;
    /// without PersistKeySet .NET removes that key again when the certificate is disposed.</summary>
    internal static X509Certificate2 SelfSigned(string name = "homeassistant.local")
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var request = new CertificateRequest("CN=" + name, key, HashAlgorithmName.SHA256);
        var names = new SubjectAlternativeNameBuilder();
        names.AddDnsName(name);
        request.CertificateExtensions.Add(names.Build());
        using var ephemeral = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
        return X509CertificateLoader.LoadPkcs12(ephemeral.Export(X509ContentType.Pfx), null);
    }

    private async Task AcceptAsync()
    {
        try
        {
            while (!_stop.IsCancellationRequested)
            {
                var client = await _listener.AcceptTcpClientAsync(_stop.Token);
                Interlocked.Increment(ref Connections);
                _ = HandleAsync(client);
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or ObjectDisposedException or SocketException) { }
    }

    private async Task HandleAsync(TcpClient client)
    {
        using (client)
        {
            try
            {
                Stream stream = client.GetStream();
                if (Certificate != null)
                {
                    var tls = new SslStream(stream);
                    await tls.AuthenticateAsServerAsync(new SslServerAuthenticationOptions { ServerCertificate = Certificate }, _stop.Token);
                    stream = tls;
                }
                var head = new StringBuilder();
                var one = new byte[1];
                while (!head.ToString().EndsWith("\r\n\r\n", StringComparison.Ordinal) && await stream.ReadAsync(one, _stop.Token) == 1) head.Append((char)one[0]);
                var key = head.ToString().Split("\r\n").First(l => l.StartsWith("Sec-WebSocket-Key:", StringComparison.OrdinalIgnoreCase))[18..].Trim();
                var accept = Convert.ToBase64String(SHA1.HashData(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                await stream.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n"), _stop.Token);
                using var socket = WebSocket.CreateFromStream(stream, new WebSocketCreationOptions { IsServer = true, KeepAliveInterval = TimeSpan.Zero });
                var session = new Session(socket, this);
                Sessions.Enqueue(session);
                await RunAsync(session);
            }
            catch (Exception ex) when (ex is IOException or WebSocketException or OperationCanceledException or ObjectDisposedException or InvalidOperationException or System.Security.Authentication.AuthenticationException) { }
        }
    }

    private async Task RunAsync(Session s)
    {
        await s.SendAsync(new { type = "auth_required", ha_version = "2026.12.0" });
        await s.ReceiveAsync();
        if (!SignIn) { await s.SendAsync(new { type = "auth_invalid", message = "Invalid access token or password" }); await s.CloseAsync(); return; }
        await s.SendAsync(new { type = "auth_ok", ha_version = "2026.12.0" });
        if (CloseAfterSignIn) { await s.CloseAsync(); return; }
        var last = 0;
        while (true)
        {
            var message = await s.ReceiveAsync();
            var id = message["id"]?.GetValue<int>() ?? 0;
            // Like Home Assistant: every id must be larger than all before it on this connection.
            if (id <= last) { Interlocked.Increment(ref IdReuses); await s.SendAsync(new { id, type = "result", success = false, error = new { code = "id_reuse", message = "Identifier values have to increase." } }); continue; }
            last = id;
            switch (message["type"]?.GetValue<string>())
            {
                case "subscribe_events":
                    if (OwnEventRefused && message["event_type"]?.GetValue<string>() != "state_changed")
                    { await s.SendAsync(new { id, type = "result", success = false, error = new { code = "unauthorized", message = "Unauthorized" } }); break; }
                    await s.SendAsync(new { id, type = "result", success = true, result = (object?)null });
                    break;
                case "get_states":
                    await s.SendAsync(new { id, type = "result", success = true, result = States });
                    break;
                case "subscribe_entities":
                    if (!SubscribeEntitiesKnown) { await s.SendAsync(new { id, type = "result", success = false, error = new { code = "unknown_command", message = "Unknown command." } }); break; }
                    if (SubscribeEntitiesRefused) { await s.SendAsync(new { id, type = "result", success = false, error = new { code = "unauthorized", message = "Unauthorized" } }); break; }
                    await s.SendAsync(new { id, type = "result", success = true, result = (object?)null });
                    var added = new JsonObject();
                    foreach (var entity in message["entity_ids"]!.AsArray().Select(e => e!.GetValue<string>()))
                        if (States.FirstOrDefault(st => st?["entity_id"]?.GetValue<string>() == entity) is { } state)
                            added[entity] = new JsonObject { ["s"] = state["state"]!.DeepClone(), ["a"] = state["attributes"]?.DeepClone() ?? new JsonObject(), ["lc"] = 1_700_000_000.5 };
                    await s.SendAsync(new { id, type = "event", @event = new { a = added } });
                    Interlocked.Increment(ref EntityEvents);
                    break;
                case "call_service":
                    if (CallResult(message) is { } answer) await s.SendAsync(answer);
                    break;
            }
        }
    }

    public async ValueTask DisposeAsync()
    {
        _stop.Cancel();
        _listener.Stop();
        foreach (var session in Sessions) await session.CloseAsync();
    }

    internal static JsonNode State(string entity, string state, string? name = null) =>
        new JsonObject { ["entity_id"] = entity, ["state"] = state, ["attributes"] = new JsonObject { ["friendly_name"] = name ?? entity } };

    internal sealed class Session(WebSocket socket, FakeHomeAssistant server)
    {
        private readonly SemaphoreSlim _send = new(1, 1);
        public async Task SendAsync(object data)
        {
            await _send.WaitAsync();
            try { await socket.SendAsync(new ArraySegment<byte>(JsonSerializer.SerializeToUtf8Bytes(data)), WebSocketMessageType.Text, true, CancellationToken.None); }
            finally { _send.Release(); }
        }
        public async Task<JsonNode> ReceiveAsync()
        {
            using var buffer = new MemoryStream();
            var bytes = new byte[8192];
            WebSocketReceiveResult result;
            do
            {
                result = await socket.ReceiveAsync(new ArraySegment<byte>(bytes), CancellationToken.None);
                if (result.MessageType == WebSocketMessageType.Close) throw new IOException("closed");
                buffer.Write(bytes, 0, result.Count);
            } while (!result.EndOfMessage);
            var node = JsonNode.Parse(buffer.ToArray())!;
            server.Received.Enqueue(node);
            return node;
        }
        public async Task CloseAsync()
        {
            try { if (socket.State == WebSocketState.Open) await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None); }
            catch (Exception ex) when (ex is WebSocketException or IOException or ObjectDisposedException) { }
        }
    }
}

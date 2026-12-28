using System.Buffers;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The HTTP fallback of the remote display, for Safari's stuck WebSockets (WebKit bug 308073: a new WebSocket stays
/// CONNECTING after more than ten seconds in the background; home-screen apps on iPadOS 26 drop <c>ws://</c> after about a
/// second). Protocol v1 with the WebSocket's rules, over four POST endpoints:
/// <list type="bullet">
/// <item><c>POST /api/session</c>, body the hello frame: the challenge frame plus a pending sign-in id ("session"), valid
/// for the sign-in time and for one try; at most <see cref="MaxPendingSignIns"/> at once (else 503).</item>
/// <item><c>POST /api/auth</c>, header <see cref="SessionHeader"/> with that id, body the auth frame: the ready frame plus
/// the session id ("session"). A refusal carries the protocol's close code as <c>{"t":"close","code"}</c>: 401 with 4401
/// (wrong) or 4408 (no open challenge), 403 with 4403 (removed), 429 with 4429 (too many sessions), 503 with 4503, 500
/// with 1011 (device list not readable).</item>
/// <item><c>POST /api/stream</c>, header the session id: <c>text/event-stream</c> with every frame of the session as a
/// <c>data:</c> line (events, answers, identify, bye, pong), a comment every <see cref="StreamHeartbeat"/>, and as the last
/// frame <c>{"t":"close","code"}</c> with the code the WebSocket would close with. One stream per session: a newer one
/// replaces the older (the device attaches again after a lost link; its next update is a full snapshot).</item>
/// <item><c>POST /api/cmd</c>, header the session id, body one frame of the session: a command <c>{id,seq,method,a,mac}</c>
/// (MAC and seq exactly as on the WebSocket) or a control frame (vis, ping, and <c>bye</c>: the device leaves the
/// session, which closes at once and frees the device's place). 202 when taken; the answer comes on the
/// stream like on the WebSocket. 409: seq not above the last one (dropped), 429: over the rate (dropped), 403: bad MAC,
/// 400: not JSON, 413: over 64 KB – the last three close the session like on the WebSocket. Unknown or ended session 401.</item>
/// </list>
/// <para>Every request passes the Host check first; then it needs exactly one Origin, that of this page (browsers send it
/// with every POST, never with a same-origin GET – so the stream is a POST too), Sec-Fetch-Site "same-origin" when sent,
/// and Content-Type application/json. A cross-site page cannot send JSON or the custom header without a CORS preflight,
/// and the preflight is refused (OPTIONS 405, never a CORS header). Bodies are at most <see cref="MaxMessage"/> bytes of
/// strict UTF-8 and arrive within <see cref="HeaderTimeout"/>; the body of a refused request is read and dropped within
/// the same limits before the answer, so the browser's kept-alive connection stays usable (FinishBodyAsync).</para>
/// <para>An HTTP session is a normal <see cref="RemoteSession"/> in the hub: the same projection, leases, revoke and stop,
/// the device's rights read again for each command, removal through the UI queue. It takes one of the
/// <see cref="MaxConnections"/> places, counts for <see cref="MaxSessionsPerDevice"/>, and ends when no stream was attached
/// for <see cref="HttpStreamGrace"/>. Pairing stays on the WebSocket (it happens once, in the foreground). The session id
/// (128 bits) is never the lease holder id the PC shows, and never logged.</para>
/// </summary>
public sealed partial class RemoteServer
{
    /// <summary>Open HTTP sign-ins (challenge given, not answered yet) at most.</summary>
    public const int MaxPendingSignIns = MaxUnsignedConnections;
    /// <summary>An HTTP session without a stream ends after this long.</summary>
    public static readonly TimeSpan StreamGrace = TimeSpan.FromSeconds(30);
    /// <summary>The header with the pending sign-in id (auth) or the session id (stream, cmd).</summary>
    public const string SessionHeader = "X-ED-Session";
    /// <summary>A comment at the start of a stream, so no browser waits for more data before it hands over the first
    /// frames.</summary>
    private static readonly byte[] StreamStart = Encoding.UTF8.GetBytes(":" + new string(' ', 2048) + "\n\n");
    private static readonly byte[] HeartbeatComment = Encoding.UTF8.GetBytes(":\n\n");

    /// <summary>How long an HTTP session waits for a (new) stream (tests shorten it).</summary>
    internal TimeSpan HttpStreamGrace { get; set; } = StreamGrace;

    /// <summary>The comment that keeps a stream alive and shows the device that the link still carries (tests shorten it).</summary>
    internal TimeSpan StreamHeartbeat { get; set; } = KeepAlive;

    /// <summary>HTTP sign-ins and sessions of one run of the listener.</summary>
    private sealed class HttpState
    {
        public object Gate { get; } = new();
        public Dictionary<string, PendingSignIn> Pending { get; } = new(StringComparer.Ordinal);
        public ConcurrentDictionary<string, HttpSession> Sessions { get; } = new(StringComparer.Ordinal);
    }

    /// <summary>A challenge given over HTTP, with what the device's hello said.</summary>
    private sealed record PendingSignIn(RemoteAuth Auth, Viewport? Viewport, string Form, long Started)
    {
        /// <summary>What the hello said about the app (<see cref="ReadClient"/>), or null.</summary>
        public string? Client { get; init; }
        /// <summary>The page keeps an address for on the road (<see cref="KeepsRoad"/>).</summary>
        public bool Road { get; init; }
    }

    /* ---------------- shared with the WebSocket ---------------- */

    /// <summary>The size, screen and kind a device reports in its hello frame.</summary>
    private static (Viewport? Viewport, string Form) ReadHello(JsonObject hello)
    {
        Viewport? viewport = Viewport.Side(hello["w"]) is { } w && Viewport.Side(hello["h"]) is { } h
            ? new Viewport(w, h, Viewport.Ratio(hello["dpr"])) { Platform = Text(hello["platform"]), Screen = DeviceScreen.Read(hello["screen"], w, h) } : null;
        var form = Text(hello["form"]) is "phone" or "tablet" or "desktop" ? Text(hello["form"])! : "phone";
        return (viewport, form);
    }

    /// <summary>The EmberDeck app this EmberDeck ships, asked at each sign-in: only with an APK whose checksum matches
    /// (AndroidApp.Shipped, RemoteController.AppForDevices), else null. The ready frame names its version code
    /// (<c>appShipped</c>) and whether plugging the phone in updates it by itself (<c>appAutoUpdate</c>), so the app on a phone
    /// over Wi-Fi or on the road can ask for the cable. Information only, never used for a decision.</summary>
    public Func<RemoteShippedApp?>? AppShipped { get; init; }

    /// <summary>The longest line kept of what a device's hello says about the app.</summary>
    internal const int ClientLimit = 40;

    /// <summary>What the hello of the EmberDeck app says about itself (<c>client: { app, version, webview }</c>, lane L3, ruling
    /// R13: the bridge level, the app's version name, the WebView's version) as one short line for display and diagnosis:
    /// "app &lt;version&gt; · WebView &lt;major&gt;" – the version cut to letters, digits, . and - (at most 16), the WebView
    /// to its leading digits (at most 4), the line to <see cref="ClientLimit"/> characters of
    /// <c>[A-Za-z0-9 .·-]</c>. Null for a browser (no client) and for anything that is not that shape. Never used for a
    /// decision: the device's rights come from its stored record alone.</summary>
    internal static string? ReadClient(JsonObject hello)
    {
        if (hello["client"] is not JsonObject client) return null;
        if (client["app"] is not JsonValue app || app.GetValueKind() != System.Text.Json.JsonValueKind.Number || !app.TryGetValue<int>(out var level) || level is < 1 or > 9999) return null;
        var version = new string((Text(client["version"]) ?? "").Where(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-').Take(16).ToArray());
        var webview = new string((Text(client["webview"]) ?? "").TakeWhile(char.IsAsciiDigit).Take(4).ToArray());
        if (version.Length == 0 || webview.Length == 0) return null;
        var line = new string(("app " + version + " · WebView " + webview).Where(c => char.IsAsciiLetterOrDigit(c) || c is ' ' or '.' or '·' or '-').Take(ClientLimit).ToArray());
        return line.Trim();
    }

    /// <summary>The hello of a page at home that keeps the way on the road (<c>road: true</c>, remote/road.ts): it hears after
    /// ready when the way is off.</summary>
    private static bool KeepsRoad(JsonObject hello) => hello["road"] is JsonValue road && road.TryGetValue<bool>(out var keeps) && keeps;

    /// <summary>What each device's last hello said about the app, in memory (shared with the controller, which shows it).</summary>
    public RemoteClients Clients { get; init; } = new();

    /// <summary>Keeps what the device's hello said about the app in <see cref="Clients"/> too (the record got it from the
    /// sign-in's own atomic store write, RemoteAuth.Authenticate with the client: integration B2, so it survives a
    /// restart; a rights change made on the PC meanwhile is never written back over, review I2). The session's copy of
    /// the record carries the line.</summary>
    private RemoteDevice RememberClient(RemoteDevice device, string? client)
    {
        Clients.Set(device.Id, client);
        return device.LastClient == client ? device : device with { LastClient = client };
    }

    /// <summary>The shipped app for the ready frame (<see cref="AppShipped"/>), asked before a lock is taken (it reads the
    /// controller's settings); null when it cannot be asked.</summary>
    private RemoteShippedApp? AppShippedNow()
    {
        try { return AppShipped?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Info(Area, "app shipped: " + ex.GetType().Name); return null; }
    }

    /// <summary>The ready frame of protocol v1 for a signed-in session. Besides tier and data areas it names the device's
    /// own grants and its stored name, so the device can say where on the PC a refused widget or command is enabled
    /// ("Handy &amp; Tablet → &lt;name&gt; → Einstellungen → Rechte", R43) and shows its rights read-only in its sheet; and,
    /// when this EmberDeck ships the app, its version code and the automatic update (<c>appShipped</c>, <c>appAutoUpdate</c>,
    /// <see cref="AppShipped"/>, read by the caller before it takes the session lock: <see cref="AppShippedNow"/>).</summary>
    private JsonObject ReadyFrame(RemoteDevice device, RemoteSession session, RemoteShippedApp? appShipped, string? mac)
    {
        var ready = ReadyFields(device, session);
        if (appShipped is { } shipped)
        {
            ready["appShipped"] = shipped.VersionCode;
            ready["appAutoUpdate"] = shipped.AutoUpdate;
        }
        // The sign-in's answer with the device's key (RemoteAuth.ReadyMac): the device trusts the frame only with it.
        ready["mac"] = mac;
        return ready;
    }

    /// <summary>The MAC of a close frame on the HTTP stream: base64url of Hmac(Ks, "close", code) with the session key
    /// (the page: protocol.ts closeMac).</summary>
    internal static string CloseMac(byte[] sessionKey, int code) =>
        RemoteCrypto.B64Url(RemoteCrypto.Hmac(sessionKey, "close", code.ToString(System.Globalization.CultureInfo.InvariantCulture)));

    private JsonObject ReadyFields(RemoteDevice device, RemoteSession session) => new()
    {
        ["t"] = "ready",
        ["tier"] = RemoteStatusView.TierText(device.Tier),
        ["scopes"] = new JsonArray(RemoteStatusView.ScopeTexts(device.Scopes).Select(s => (JsonNode?)JsonValue.Create(s)).ToArray()),
        ["name"] = device.Name,
        ["haScripts"] = device.HaScripts,
        ["pcActions"] = device.PcActions,
        ["pcControl"] = device.PcControl,
        ["discordControl"] = device.DiscordControl,
        ["agentApprovals"] = device.AgentApprovals,
        // "phoneNotices" is not among them: the page can do nothing with it, the app hears it when it sends.
        ["files"] = Uploads?.Allows(device) == true,
        ["cap"] = session.ImageCap,
        ["secure"] = session.Secure,
        ["layout"] = device.LayoutId,
        ["appVersion"] = AppInfo.Version,
    };

    /* ---------------- requests ---------------- */

    /// <summary>/api/*: POST only, from a script of this page only, JSON only.</summary>
    private async Task ApiAsync(HttpContext context, Running running, RemoteBinding binding, string path)
    {
        var request = context.Request;
        var response = context.Response;
        if (!HttpMethods.IsPost(request.Method))
        {
            response.Headers.Allow = "POST";
            Status(response, StatusCodes.Status405MethodNotAllowed);
            return;
        }
        // The app's cable proof (RemoteServer.AppProof.cs) exists only on the USB mode's loopback listener: a native call,
        // without the page's Origin.
        if (path == AppProofPath && binding.Loopback)
        {
            await AppProofAsync(context, binding).ConfigureAwait(false);
            return;
        }
        // The app's notifications (RemoteServer.Notify.cs), on every listener: a native call too.
        if (path == NotifyPath && Notices is { } notices) { await NotifyAsync(context, notices, binding).ConfigureAwait(false); return; }
        if (path is not ("/api/session" or "/api/auth" or "/api/stream" or "/api/cmd") && (path != UploadPath || Uploads == null)) { Status(response, StatusCodes.Status404NotFound); return; }
        // Origin was checked against this page already when sent; here it must be sent (every POST of a script carries
        // it), and Sec-Fetch-Site, when sent, must be same-origin (not "none": a navigation or another page's form).
        var site = request.Headers["Sec-Fetch-Site"];
        if (request.Headers.Origin.Count != 1 || (site.Count == 1 && site[0] != "same-origin"))
        {
            Refuse(context, StatusCodes.Status403Forbidden, RemoteRefusalCodes.ApiOrigin, RemoteRouteClasses.Api, binding);
            return;
        }
        // A piece of a file (RemoteServer.Upload.cs) is no JSON and proves itself.
        if (path == UploadPath)
        {
            await UploadAsync(context, Uploads!, binding).ConfigureAwait(false);
            return;
        }
        if (!IsJson(request.ContentType)) { Status(response, StatusCodes.Status415UnsupportedMediaType); return; }

        switch (path)
        {
            case "/api/session":
                await ChallengeAsync(context, running, binding).ConfigureAwait(false);
                return;
            case "/api/auth":
                await SignInAsync(context, running, binding).ConfigureAwait(false);
                return;
        }
        // Stream and commands belong to a live session.
        if (SessionId(request) is not { } id || !running.Http.Sessions.TryGetValue(id, out var http) || http.Session.IsClosed)
        {
            Status(response, StatusCodes.Status401Unauthorized);
            return;
        }
        if (path == "/api/stream") await StreamAsync(context, http, binding).ConfigureAwait(false);
        else await FrameAsync(context, http, binding).ConfigureAwait(false);
    }

    /// <summary>application/json, with or without parameters (charset).</summary>
    private static bool IsJson(string? contentType)
    {
        if (string.IsNullOrEmpty(contentType)) return false;
        var semicolon = contentType.IndexOf(';');
        return (semicolon < 0 ? contentType : contentType[..semicolon]).Trim().Equals("application/json", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>The id in <see cref="SessionHeader"/>: exactly one value, 16 bytes as canonical base64url.</summary>
    private static string? SessionId(HttpRequest request)
    {
        var values = request.Headers[SessionHeader];
        return values.Count == 1 && RemoteCrypto.TryFromB64Url(values[0], 16, out _) ? values[0] : null;
    }

    private enum BodyKind { Json, TooBig, NotJson, Gone }

    /// <summary>A body over <see cref="MaxMessage"/> with a stated length up to this is read and dropped before the 413.</summary>
    internal const int TooBigDrain = 4 * MaxMessage;

    /// <summary>The request body as a JSON object: at most <see cref="MaxMessage"/> bytes of strict UTF-8, within
    /// <see cref="HeaderTimeout"/>.</summary>
    private static async Task<(BodyKind Kind, JsonObject? Json)> ReadBodyAsync(HttpContext context)
    {
        var request = context.Request;
        if (request.ContentLength > MaxMessage)
        {
            await DrainTooBigAsync(context).ConfigureAwait(false);
            return (BodyKind.TooBig, null);
        }
        if (context.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit) limit.MaxRequestBodySize = MaxMessage;
        var buffer = ArrayPool<byte>.Shared.Rent(MaxMessage + 1);
        try
        {
            var count = 0;
            using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted))
            {
                timeout.CancelAfter(HeaderTimeout);
                try
                {
                    while (count <= MaxMessage)
                    {
                        var read = await request.Body.ReadAsync(buffer.AsMemory(count, MaxMessage + 1 - count), timeout.Token).ConfigureAwait(false);
                        if (read == 0) break;
                        count += read;
                    }
                }
                catch (BadHttpRequestException ex) when (ex.StatusCode == StatusCodes.Status413PayloadTooLarge)
                {
                    context.Response.Headers.Connection = "close";
                    return (BodyKind.TooBig, null);
                }
                catch (Exception ex) when (ex is BadHttpRequestException or OperationCanceledException or IOException) { return (BodyKind.Gone, null); }
            }
            if (count > MaxMessage)
            {
                context.Response.Headers.Connection = "close";
                return (BodyKind.TooBig, null);
            }
            try
            {
                return JsonNode.Parse(StrictUtf8.GetString(buffer, 0, count), documentOptions: FrameJson) is JsonObject json
                    ? (BodyKind.Json, json) : (BodyKind.NotJson, null);
            }
            catch (Exception ex) when (ex is JsonException or DecoderFallbackException) { return (BodyKind.NotJson, null); }
        }
        finally { ArrayPool<byte>.Shared.Return(buffer); }
    }

    /// <summary>A body whose stated length is over <see cref="MaxMessage"/> (finding A3-3): read and dropped, up to
    /// <see cref="TooBigDrain"/> bytes and within <see cref="HeaderTimeout"/>, before the 413 goes out with
    /// "Connection: close". A socket closed with unread data resets the connection, and that reset could overtake the
    /// answer (the device, a browser in the fallback too, then saw a broken link instead of 413). Larger bodies are not
    /// read: the connection closes after the answer, whatever the client still sends.</summary>
    private static async Task DrainTooBigAsync(HttpContext context)
    {
        context.Response.Headers.Connection = "close";
        if (context.Request.ContentLength > TooBigDrain || context.Features.Get<IHttpMaxRequestBodySizeFeature>() is not { IsReadOnly: false } limit) return;
        limit.MaxRequestBodySize = TooBigDrain;
        var buffer = ArrayPool<byte>.Shared.Rent(16384);
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
            timeout.CancelAfter(HeaderTimeout);
            while (await context.Request.Body.ReadAsync(buffer, timeout.Token).ConfigureAwait(false) > 0) { }
        }
        catch (Exception ex) when (ex is BadHttpRequestException or OperationCanceledException or IOException) { /* closed after the answer */ }
        finally { ArrayPool<byte>.Shared.Return(buffer); }
    }

    /// <summary>The rest of a request body that was not read when the answer was decided: every refusal (Host, Origin,
    /// Sec-Fetch-Site, method, path, type or session wrong) answers before the body, and so does a failure's 500. Kestrel
    /// reads such a rest itself after the answer to keep the connection, but only up to the server's body limit, which is
    /// 0 (<c>Limits.MaxRequestBodySize</c>: nothing reads a body unasked). So it closed the connection behind an answer
    /// that had promised to keep it, and the browser's next request on that connection – a POST is never sent again –
    /// failed as a broken link: "PC unreachable" instead of, for example, the new sign-in after a 401 (CI on 0.28.0:
    /// "The response ended prematurely" instead of 401, 403 and 404). The rest is therefore read and dropped here before
    /// the answer goes out, within the limits of a body that is read (at most <see cref="MaxMessage"/> bytes, within
    /// <see cref="HeaderTimeout"/>), and the connection stays. A larger stated length is drained like a too big body
    /// (<see cref="DrainTooBigAsync"/>), and a body that does not end within the limits gets "Connection: close". Nothing
    /// of it is looked at. Never throws.</summary>
    private static async Task FinishBodyAsync(HttpContext context)
    {
        var request = context.Request;
        // HTTP/1.1 has a body only with a length or chunked (an upgrade request never: Kestrel refuses one with a body).
        if (request.ContentLength is not > 0 && request.Headers.TransferEncoding.Count == 0) return;
        var response = context.Response;
        // Cut, or the connection closes after the answer anyway (a too big body was drained already).
        if (context.RequestAborted.IsCancellationRequested || response.Headers.Connection == "close") return;
        if (context.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit)
        {
            // Not read at all yet.
            if (request.ContentLength > MaxMessage)
            {
                if (!response.HasStarted) await DrainTooBigAsync(context).ConfigureAwait(false);
                return;
            }
            limit.MaxRequestBodySize = MaxMessage;
        }
        var buffer = ArrayPool<byte>.Shared.Rent(16384);
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
            timeout.CancelAfter(HeaderTimeout);
            while (await request.Body.ReadAsync(buffer, timeout.Token).ConfigureAwait(false) > 0) { }
        }
        catch (Exception ex) when (ex is BadHttpRequestException or OperationCanceledException or IOException or InvalidOperationException)
        {
            // Over the limit (chunked), malformed, too slow or gone: the connection closes after the answer.
            if (!response.HasStarted) response.Headers.Connection = "close";
        }
        finally { ArrayPool<byte>.Shared.Return(buffer); }
    }

    /// <summary>The answer to a body that could not be read before a session exists.</summary>
    private static void Unreadable(HttpContext context, BodyKind kind)
    {
        if (kind == BodyKind.Gone) { context.Abort(); return; }
        Status(context.Response, kind == BodyKind.TooBig ? StatusCodes.Status413PayloadTooLarge : StatusCodes.Status400BadRequest);
    }

    private static async Task JsonAsync(HttpResponse response, int status, JsonObject body)
    {
        var bytes = Encoding.UTF8.GetBytes(body.ToJsonString());
        response.StatusCode = status;
        response.ContentType = "application/json; charset=utf-8";
        response.ContentLength = bytes.Length;
        await response.Body.WriteAsync(bytes).ConfigureAwait(false);
    }

    /// <summary>A refused sign-in with the close code the WebSocket would have used.</summary>
    private static Task RefuseAsync(HttpResponse response, int status, int code) =>
        JsonAsync(response, status, new JsonObject { ["t"] = "close", ["code"] = code });

    /* ---------------- sign-in ---------------- */

    /// <summary>Forgets challenges older than the sign-in time (under the gate).</summary>
    private void PurgeLocked(HttpState http)
    {
        var expired = http.Pending.Where(p => Stopwatch.GetElapsedTime(p.Value.Started) > SignInTimeout).ToList();
        foreach (var (id, pending) in expired)
        {
            pending.Auth.SignOut();
            http.Pending.Remove(id);
        }
    }

    /// <summary>/api/session: a challenge for one sign-in try.</summary>
    private async Task ChallengeAsync(HttpContext context, Running running, RemoteBinding binding)
    {
        var (kind, hello) = await ReadBodyAsync(context).ConfigureAwait(false);
        if (kind != BodyKind.Json) { Unreadable(context, kind); return; }
        if (running.Stop.IsCancellationRequested)
        {
            Busy(context.Response);
            NoteRefusal(RemoteRefusalCodes.Busy, RemoteRouteClasses.Api, binding);
            return;
        }
        var (viewport, form) = ReadHello(hello!);
        // On the VPN listener a handed-over page signs in with the device's VPN key too (RemoteHandover).
        var auth = new RemoteAuth { AcceptVpnKey = binding.Vpn };
        var nonceS = auth.NewChallenge();
        var id = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        bool placed;
        lock (running.Http.Gate)
        {
            PurgeLocked(running.Http);
            placed = running.Http.Pending.Count < MaxPendingSignIns;
            if (placed) running.Http.Pending[id] = new PendingSignIn(auth, viewport, form, Stopwatch.GetTimestamp()) { Client = ReadClient(hello!), Road = KeepsRoad(hello!) };
        }
        if (!placed)
        {
            auth.SignOut();
            Busy(context.Response);
            NoteRefusal(RemoteRefusalCodes.Busy, RemoteRouteClasses.Api, binding);
            return;
        }
        var challenge = RemoteAuth.ChallengeFrame(nonceS);
        challenge["session"] = id;
        await JsonAsync(context.Response, StatusCodes.Status200OK, challenge).ConfigureAwait(false);
    }

    /// <summary>/api/auth: the sign-in of the WebSocket (the challenge is used up by the try), then the session joins the
    /// hub like a WebSocket session.</summary>
    private async Task SignInAsync(HttpContext context, Running running, RemoteBinding binding)
    {
        var response = context.Response;
        var (kind, frame) = await ReadBodyAsync(context).ConfigureAwait(false);
        if (kind != BodyKind.Json) { Unreadable(context, kind); return; }
        PendingSignIn? pending = null;
        if (SessionId(context.Request) is { } pendingId)
        {
            lock (running.Http.Gate)
            {
                PurgeLocked(running.Http);
                if (running.Http.Pending.Remove(pendingId, out var found)) pending = found;
            }
        }
        // No open challenge (never given, used or too old): the device asks for a new one, its pairing stays.
        if (pending == null) { await RefuseAsync(response, StatusCodes.Status401Unauthorized, RemoteCloseCodes.SignInTimeout).ConfigureAwait(false); return; }

        AuthResult result;
        try { result = pending.Auth.Authenticate(frame, _devices, DateTimeOffset.UtcNow, pending.Viewport, pending.Client); }
        catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException or CryptographicException)
        {
            // The device list cannot be read or written right now: no revoke code, the device tries again.
            Log.Info(Area, "http sign-in: " + ex.GetType().Name);
            await RefuseAsync(response, StatusCodes.Status500InternalServerError, RemoteSession.Failed).ConfigureAwait(false);
            return;
        }
        if (result == AuthResult.Revoked)
        {
            NoteRefusal(RemoteRefusalCodes.Revoked, RemoteRouteClasses.Api, binding);
            await RefuseAsync(response, StatusCodes.Status403Forbidden, RemoteCloseCodes.Revoked).ConfigureAwait(false);
            return;
        }
        if (result != AuthResult.Ok || pending.Auth.Device is not { } signedIn)
        {
            NoteRefusal(RemoteRefusalCodes.Auth, RemoteRouteClasses.Api, binding);
            await RefuseAsync(response, StatusCodes.Status401Unauthorized, RemoteCloseCodes.AuthFailed).ConfigureAwait(false);
            return;
        }
        var device = RememberClient(signedIn, pending.Client);

        HttpSession? admitted = null;
        var stopping = false;
        lock (_sessionGate)
        {
            // A listener's stop cancels under this gate: a session either joins its listener before (and the stop ends
            // it) or not at all.
            if (running.Stop.IsCancellationRequested) stopping = true;
            else if (_hub.Sessions.Count(s => s.Device.Id == device.Id) < MaxSessionsPerDevice && TakePlace())
            {
                var token = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
                var http = new HttpSession(this, pending.Auth, token);
                var session = new RemoteSession(RemoteCrypto.B64Url(RemoteCrypto.Random(12)), device, http.SendAsync, http.CloseAsync, pending.Viewport,
                    secure: binding.Loopback) { Listener = RemoteListeners.Of(binding), Sign = pending.Auth.Sign, VpnKey = pending.Auth.VpnKeyUsed };
                http.Start(session);
                running.Http.Sessions[token] = http;
                // It belongs to this listener like a WebSocket session: stopping the listener (the USB one, or the LAN
                // one on a network change) ends it.
                running.Sessions.TryAdd(session, 0);
                session.OnEnded(ended =>
                {
                    running.Http.Sessions.TryRemove(new KeyValuePair<string, HttpSession>(token, http));
                    running.Sessions.TryRemove(ended, out _);
                    http.Ended();
                    Interlocked.Decrement(ref _sockets);
                });
                _hub.Add(session);
                admitted = http;
            }
        }
        if (admitted == null)
        {
            pending.Auth.SignOut();
            NoteRefusal(stopping ? RemoteRefusalCodes.Busy : RemoteRefusalCodes.Rate, RemoteRouteClasses.Api, binding);
            if (stopping) await RefuseAsync(response, StatusCodes.Status503ServiceUnavailable, RemoteCloseCodes.Shutdown).ConfigureAwait(false);
            else await RefuseAsync(response, StatusCodes.Status429TooManyRequests, RemoteCloseCodes.TooManyAttempts).ConfigureAwait(false);
            return;
        }
        var id = device.Id;
        Post(() => SessionOpened?.Invoke(id), "opened");
        var ready = ReadyFrame(device, admitted.Session, AppShippedNow(), pending.Auth.ReadyMac);
        ready["session"] = admitted.Token;
        // The remote access's address comes first on the stream, signed with the session key (after the ready of this answer).
        // As over the socket: the EmberDeck app and a page that keeps the way also hear that it is off.
        if (SaysVpn(pending.Client != null || pending.Road) && VpnFrame(admitted.Session) is { } vpn) admitted.Session.SendControl(vpn);
        await JsonAsync(response, StatusCodes.Status200OK, ready).ConfigureAwait(false);
    }

    /// <summary>One of the <see cref="MaxConnections"/> places (given back when the session has ended).</summary>
    private bool TakePlace()
    {
        if (Interlocked.Increment(ref _sockets) <= MaxConnections) return true;
        Interlocked.Decrement(ref _sockets);
        return false;
    }

    /* ---------------- stream and frames ---------------- */

    /// <summary>/api/stream: the session's frames until it ends or a newer stream takes over.</summary>
    private async Task StreamAsync(HttpContext context, HttpSession http, RemoteBinding binding)
    {
        var response = context.Response;
        var (kind, _) = await ReadBodyAsync(context).ConfigureAwait(false);
        if (kind != BodyKind.Json) { Unreadable(context, kind); return; }
        // Opening streams counts like frames: a flood closes the session.
        if (!http.TakeFrame())
        {
            http.Session.Close(RemoteCloseCodes.TooManyAttempts);
            Refuse(context, StatusCodes.Status429TooManyRequests, RemoteRefusalCodes.Rate, RemoteRouteClasses.Api, binding);
            return;
        }
        // The answer starts (headers and the first comment) before the session's frames may be written into it.
        response.StatusCode = StatusCodes.Status200OK;
        response.ContentType = "text/event-stream; charset=utf-8";
        try
        {
            await response.Body.WriteAsync(StreamStart, context.RequestAborted).ConfigureAwait(false);
            await response.Body.FlushAsync(context.RequestAborted).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is IOException or OperationCanceledException or ObjectDisposedException or InvalidOperationException)
        {
            context.Abort();
            return;
        }
        // Closed meanwhile: cut, the device signs in again (its next stream request gets 401).
        if (http.Attach(response, context.RequestAborted) is not { } stream) { context.Abort(); return; }
        if (stream.Number > 1)
        {
            // Frames may have gone with the older stream: the next update is a full snapshot (the device asks init again).
            var session = http.Session;
            Post(() => { if (!session.IsClosed) session.Publisher.ResendFull(); }, "resend");
        }
        try
        {
            while (true)
            {
                using (var beat = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted))
                {
                    var delay = Task.Delay(StreamHeartbeat, beat.Token);
                    await Task.WhenAny(stream.Ended, delay).ConfigureAwait(false);
                    beat.Cancel();
                }
                if (stream.Ended.IsCompleted || context.RequestAborted.IsCancellationRequested) break;
                // Gives up when the stream ends meanwhile (the attachment cancels its writes then).
                if (await stream.WriteAsync(HeartbeatComment, CancellationToken.None).ConfigureAwait(false) != WriteResult.Written) break;
            }
        }
        finally
        {
            http.Detach(stream);
            // No write may still be going on when the answer completes or is cut.
            await stream.DrainAsync().ConfigureAwait(false);
        }
        // Ended by the session's close frame: the answer completes. Otherwise (link gone, replaced, a write failed half
        // way) the connection is cut, so the device never reads half a frame as the end.
        if (!stream.Clean) context.Abort();
    }

    /// <summary>/api/cmd: one frame of the session, checked like a WebSocket frame.</summary>
    private async Task FrameAsync(HttpContext context, HttpSession http, RemoteBinding binding)
    {
        var response = context.Response;
        var session = http.Session;
        var (kind, json) = await ReadBodyAsync(context).ConfigureAwait(false);
        if (kind == BodyKind.Gone) { context.Abort(); return; }
        if (session.IsClosed) { Status(response, StatusCodes.Status401Unauthorized); return; }
        if (kind == BodyKind.TooBig) { session.Close(RemoteCloseCodes.TooBig); Status(response, StatusCodes.Status413PayloadTooLarge); return; }
        if (kind == BodyKind.NotJson) { session.Close((int)WebSocketCloseStatus.InvalidPayloadData); Status(response, StatusCodes.Status400BadRequest); return; }
        if (!http.TakeFrame())
        {
            session.Close(RemoteCloseCodes.TooManyAttempts);
            Refuse(context, StatusCodes.Status429TooManyRequests, RemoteRefusalCodes.Rate, RemoteRouteClasses.Api, binding);
            return;
        }
        if (json!.ContainsKey("t"))
        {
            // "bye": the device leaves this session (it moved to the WebSocket or let the link go), so the place of the
            // device is free at once instead of after the grace.
            if (Text(json["t"]) == "bye") session.Close(RemoteSession.Normal);
            else session.HandleControl(json);
            Status(response, StatusCodes.Status202Accepted);
            return;
        }
        switch (http.Auth.VerifyCommand(json))
        {
            case CommandCheck.Repeated:
                Status(response, StatusCodes.Status409Conflict);
                return;
            case CommandCheck.Ok:
                break;
            default:
                session.Close((int)WebSocketCloseStatus.PolicyViolation);
                Refuse(context, StatusCodes.Status403Forbidden, RemoteRefusalCodes.Mac, RemoteRouteClasses.Api, binding);
                return;
        }
        switch (http.Commands.TryStart())
        {
            case CommandAdmission.Drop:
                Refuse(context, StatusCodes.Status429TooManyRequests, RemoteRefusalCodes.Rate, RemoteRouteClasses.Api, binding);
                return;
            case CommandAdmission.DropAndClose:
                session.Close(RemoteCloseCodes.TooManyAttempts);
                Refuse(context, StatusCodes.Status429TooManyRequests, RemoteRefusalCodes.Rate, RemoteRouteClasses.Api, binding);
                return;
        }
        var id = Text(json["id"]) is { Length: <= 64 } given ? given : null;
        var commands = http.Commands;
        _ = RunCommandAsync(session, id, Text(json["method"])!, Text(json["a"])!).ContinueWith(_ => commands.Done(),
            CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        Status(response, StatusCodes.Status202Accepted);
    }

    /// <summary>One frame on the stream: a data line per line of the JSON text (the event stream joins them with "\n";
    /// JSON written here has no raw line breaks anyway), then the empty line.</summary>
    private static byte[] DataFrame(string json)
    {
        var text = new StringBuilder(json.Length + 10);
        foreach (var line in json.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n').Split('\n'))
            text.Append("data: ").Append(line).Append('\n');
        return Encoding.UTF8.GetBytes(text.Append('\n').ToString());
    }

    /// <summary>Outcome of a write: <see cref="Skipped"/> – nothing was written (the stream had ended, or the write gave
    /// up while it waited), so the frame may go on another stream; <see cref="Failed"/> – the stream broke while the frame
    /// was written.</summary>
    private enum WriteResult { Written, Skipped, Failed }

    /// <summary>One attached stream: writes one at a time; ends when the session closed it, a newer one replaced it, the
    /// link went away or a write failed. Once ended nothing more is written, and a write that blocks (a device that
    /// stopped reading) gives up.</summary>
    private sealed class Attachment(HttpResponse response, CancellationToken aborted, int number)
    {
        private readonly SemaphoreSlim _write = new(1, 1);
        private readonly TaskCompletionSource _ended = new(TaskCreationOptions.RunContinuationsAsynchronously);
        // Never disposed: a write may still link to it while the stream ends.
        private readonly CancellationTokenSource _ending = new();

        /// <summary>1 for the session's first stream.</summary>
        public int Number { get; } = number;
        public Task Ended => _ended.Task;
        /// <summary>The close frame went out completely; nothing followed it.</summary>
        public bool Clean { get; private set; }

        public void End()
        {
            if (_ended.TrySetResult()) _ending.Cancel();
        }

        /// <summary>Writes and flushes one frame. With <paramref name="last"/> the stream ends while the write still holds
        /// the lock, so nothing can follow the frame. Never throws.</summary>
        public async Task<WriteResult> WriteAsync(byte[] bytes, CancellationToken cancel, bool last = false)
        {
            if (Ended.IsCompleted) return WriteResult.Skipped;
            using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancel, aborted, _ending.Token);
            try { await _write.WaitAsync(linked.Token).ConfigureAwait(false); }
            catch (OperationCanceledException) { return WriteResult.Skipped; }
            try
            {
                if (Ended.IsCompleted) return WriteResult.Skipped;
                await response.Body.WriteAsync(bytes, linked.Token).ConfigureAwait(false);
                await response.Body.FlushAsync(linked.Token).ConfigureAwait(false);
                if (last)
                {
                    Clean = true;
                    End();
                }
                return WriteResult.Written;
            }
            catch (Exception ex) when (ex is IOException or OperationCanceledException or ObjectDisposedException or InvalidOperationException)
            {
                End();
                return WriteResult.Failed;
            }
            finally { _write.Release(); }
        }

        /// <summary>Ends the stream and waits until no write goes on any more (a running one gives up at once).</summary>
        public async Task DrainAsync()
        {
            End();
            await _write.WaitAsync().ConfigureAwait(false);
            _write.Release();
        }
    }

    /// <summary>The HTTP side of one session: the stream it writes to, the time it waits for one, and the WebSocket's
    /// limits for its frames (requests run in parallel, so the gates are locked; the session is always closed outside
    /// the lock).</summary>
    private sealed class HttpSession(RemoteServer server, RemoteAuth auth, string token)
    {
        private readonly object _gate = new();
        private readonly RateGate _frames = new(FramesPerSecond * server.RateRefill, FrameBurst);
        private TaskCompletionSource _attached = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private Attachment? _stream;
        private System.Threading.Timer? _grace;
        private bool _closed;
        private int _streams;

        public RemoteAuth Auth { get; } = auth;
        /// <summary>The session id the device sends in <see cref="SessionHeader"/>.</summary>
        public string Token { get; } = token;
        public RemoteSession Session { get; private set; } = null!;
        /// <summary>The command limits, the same as on the WebSocket.</summary>
        public CommandGate Commands { get; } = new(server.RateRefill);

        /// <summary>Joins the session; the grace for the first stream starts.</summary>
        public void Start(RemoteSession session)
        {
            Session = session;
            lock (_gate) StartGraceLocked();
        }

        private void StartGraceLocked()
        {
            _grace?.Dispose();
            System.Threading.Timer? timer = null;
            // Created under the gate, so the callback sees itself as _grace unless a stream came or a newer timer runs.
            timer = new System.Threading.Timer(_ =>
            {
                lock (_gate)
                {
                    if (_grace != timer || _stream != null) return;
                }
                Session.Close(RemoteSession.Normal);
            }, null, server.HttpStreamGrace, Timeout.InfiniteTimeSpan);
            _grace = timer;
        }

        private void StopGraceLocked()
        {
            _grace?.Dispose();
            _grace = null;
        }

        /// <summary>A new stream takes over (the older one ends); null when the session closes already.</summary>
        public Attachment? Attach(HttpResponse response, CancellationToken aborted)
        {
            Attachment next;
            Attachment? old;
            lock (_gate)
            {
                if (_closed) return null;
                old = _stream;
                next = new Attachment(response, aborted, ++_streams);
                _stream = next;
                StopGraceLocked();
                _attached.TrySetResult();
            }
            old?.End();
            return next;
        }

        /// <summary>The stream is gone: frames wait for the next one, which has <see cref="HttpStreamGrace"/> to come.</summary>
        public void Detach(Attachment stream)
        {
            stream.End();
            lock (_gate)
            {
                if (_stream != stream) return;
                _stream = null;
                _attached = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                if (!_closed) StartGraceLocked();
            }
        }

        /// <summary>The session's send: the frame goes on the current stream, waiting for one while none is attached (the
        /// session's queue fills meanwhile; a full queue closes it). A frame not written because its stream had just ended
        /// goes on the next one; a frame whose stream broke while it was written is not sent again (the device attaches
        /// anew and asks init again, and its next update is a full snapshot).</summary>
        public async Task SendAsync(string text, CancellationToken cancel)
        {
            var bytes = DataFrame(text);
            while (true)
            {
                Attachment? stream;
                Task attached;
                lock (_gate)
                {
                    stream = _stream;
                    attached = _attached.Task;
                }
                if (stream == null)
                {
                    await attached.WaitAsync(cancel).ConfigureAwait(false);
                    continue;
                }
                var result = await stream.WriteAsync(bytes, cancel).ConfigureAwait(false);
                if (result == WriteResult.Written) return;
                // The session closes: stop here, the close frame still goes on this stream.
                cancel.ThrowIfCancellationRequested();
                Detach(stream);
                if (result == WriteResult.Failed) return;
            }
        }

        /// <summary>The session's close: the close frame with the code as the stream's last frame, if one is attached,
        /// within <see cref="CloseSend"/>. Signed with the session key (<see cref="CloseMac"/>), so the device lets its key
        /// go only for a close of this session's PC – a frame put into the stream by anything else does not prove it
        /// (integration review M-1). Never throws.</summary>
        public async Task CloseAsync(int code)
        {
            Attachment? stream;
            lock (_gate)
            {
                _closed = true;
                StopGraceLocked();
                stream = _stream;
            }
            if (stream == null) return;
            using var timeout = new CancellationTokenSource(CloseSend);
            var close = new JsonObject { ["t"] = "close", ["code"] = code };
            if (Auth.SessionKey is { } ks)
            {
                try { close["mac"] = CloseMac(ks, code); }
                finally { CryptographicOperations.ZeroMemory(ks); }
            }
            var frame = DataFrame(close.ToJsonString());
            if (await stream.WriteAsync(frame, timeout.Token, last: true).ConfigureAwait(false) != WriteResult.Written) stream.End();
        }

        /// <summary>The session has ended (its close may have timed out): no stream stays open, no timer runs.</summary>
        public void Ended()
        {
            Attachment? stream;
            lock (_gate)
            {
                _closed = true;
                StopGraceLocked();
                stream = _stream;
            }
            stream?.End();
            Auth.SignOut();
        }

        /// <summary>One more frame (or stream request) within <see cref="FramesPerSecond"/>; the caller closes the session
        /// when not.</summary>
        public bool TakeFrame()
        {
            lock (_gate) return _frames.TryTake();
        }
    }
}

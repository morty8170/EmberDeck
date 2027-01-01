using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services;

/// <summary>
/// Optional Spotify extension of the media view: queue, playlists, liked songs, recently played, devices and search,
/// through the official Web API with the person's own Spotify app (developer.spotify.com, Development Mode). Sign-in
/// uses Authorization Code with PKCE: no client secret; the browser returns once to http://127.0.0.1:43819/callback,
/// where EmberDeck listens only during that sign-in (at most 5 minutes, only for this one answer, state checked). The
/// refresh token stays in the Windows credential store. Controlling playback, the queue and devices needs Spotify
/// Premium; reading the library works without. The universal Windows media control is not touched by any of this.
/// </summary>
public sealed partial class SpotifyService : IDisposable
{
    public const int CallbackPort = 43819;
    public static string RedirectUri => $"http://127.0.0.1:{CallbackPort}/callback";
    private const string Scopes = "user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative user-library-read user-library-modify user-read-recently-played";
    private readonly HttpClient _http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(12));
    private readonly string _configPath;
    /// <summary>Opens the sign-in page in the browser; tests replace it.</summary>
    private readonly Action<string> _openBrowser;
    private readonly TimeProvider _time;

    public SpotifyService() : this(null) { }
    /// <param name="configPath">Tests: a settings file of their own instead of the person's.</param>
    /// <param name="time">Tests: the timer of <see cref="WaitingAfter"/>.</param>
    internal SpotifyService(string? configPath, Action<string>? openBrowser = null, TimeProvider? time = null)
    {
        _configPath = configPath ?? AppPaths.FilePath("spotify.json");
        _openBrowser = openBrowser ?? (url => Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }));
        _time = time ?? TimeProvider.System;
    }
    private readonly Dictionary<string, string?> _covers = [];
    /// <summary>The title of the last answer about the player and its pictures; and the one large picture kept ("art").</summary>
    private volatile PlayingArt? _playing;
    private volatile LargeArt? _art;
    private sealed record PlayingArt(string? Name, string? Url);
    private sealed record LargeArt(string Url, string? Data);
    /// <summary>Endpoints Spotify asked to leave alone (HTTP 429) and until when. Asking again during the pause can
    /// make it longer, so EmberDeck waits for the time Spotify names in Retry-After.</summary>
    private readonly Dictionary<string, DateTimeOffset> _paused = [];
    private readonly SpotifyLists _lists = new();
    private readonly LikedCache _liked = new();
    private readonly SharedReads _shared = new();
    /// <summary>The access token and until when it is used; replaced as a whole, so no caller sees half of it.</summary>
    private sealed record AccessToken(string Value, DateTimeOffset Until);
    private volatile AccessToken? _access;
    private readonly RenewOnce<AccessToken> _renew = new();
    private string? _user;
    private bool? _premium;
    private CancellationTokenSource? _signIn;

    private string? ClientId
    {
        get
        {
            try { return File.Exists(_configPath) ? JsonNode.Parse(File.ReadAllText(_configPath))?["clientId"]?.GetValue<string>() : null; }
            catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException) { return null; }
        }
    }
    private bool _profileAsked;
    /// <summary>State for the settings (never the token). After a restart the account name is asked for once in the
    /// background, so "Verbunden" shows whose account it is again.</summary>
    public object Status()
    {
        // The Windows credential can belong to a different data folder. Settings and media must agree.
        var clientId = ClientId;
        var connected = Linked(clientId);
        if (connected && _user == null && !_profileAsked) { _profileAsked = true; _ = Task.Run(ProfileQuietlyAsync); }
        return new
        {
            clientId, connected, user = connected ? _user : null, premium = connected ? _premium : null, redirectUri = RedirectUri, signingIn = _signIn != null,
            // The cause of the last failure (camelCase SpotifyProblemKind), "waiting" = the browser has been open for
            // WaitingAfter without an answer, "checking"/"checked" = the check of the settings ("Spotify-Einstellungen prüfen").
            problem = _problem is { } problem ? SpotifyProblem.Name(problem) : null, waiting = _waiting, checking = _checking, @checked = _checked,
        };
    }
    private SpotifyProblemKind? _problem; // display only; a stale read for a moment does no harm
    // Where _problem comes from: the settings check (its result stays until the next one), or the Web API endpoint that
    // refused the account.
    private volatile bool _problemFromCheck;
    private volatile string? _refusedAt;
    /// <summary>Spotify answered with data: a failed "Neu verbinden" (timed out, declined, port in use) or an earlier
    /// refusal of the same endpoint is over; the saved connection works.</summary>
    private void Working(string endpoint)
    {
        if (_problem == null || _problemFromCheck || _signIn != null || _refusedAt is { } refused && refused != endpoint) return;
        _problem = null; _refusedAt = null;
    }
    private volatile bool _waiting, _checking, _checked;
    /// <summary>How long the browser may stay open without an answer before the settings name the usual causes.</summary>
    internal static readonly TimeSpan WaitingAfter = TimeSpan.FromSeconds(45);
    /// <summary>Remembers the cause and gives the exception that tells the person.</summary>
    private InvalidDataException Fail(SpotifyProblemKind kind, string? message = null) { _problemFromCheck = false; _refusedAt = null; _problem = kind; return new InvalidDataException(message ?? SpotifyProblem.Message(kind)); }
    private async Task ProfileQuietlyAsync()
    {
        try { await ProfileAsync(); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or JsonException) { Log.Error("spotify-profile", ex); }
    }

    public object Configure(JsonNode args)
    {
        if (args["check"]?.GetValue<bool>() == true) return StartCheck();
        _problem = null; _checked = false;
        if (args["remove"]?.GetValue<bool>() == true)
        {
            CredentialStore.Delete("spotify-refresh"); _access = null; _user = null; _premium = null;
            ForgetAccount();
            // The sign-in is gone either way; a settings file that stays (held by another program) is at least logged.
            if (args["all"]?.GetValue<bool>() == true) try { File.Delete(_configPath); } catch (IOException ex) { Log.Warn("spotify-remove", ex); }
            return Status();
        }
        var id = args["clientId"]?.GetValue<string>()?.Trim() ?? "";
        if (!(id.Length == 32 && id.All(char.IsAsciiHexDigit))) throw new InvalidDataException("Die Client-ID der Spotify-App hat 32 Zeichen (0–9, a–f).");
        AtomicFile.WriteAllText(_configPath, new JsonObject { ["clientId"] = id.ToLowerInvariant() }.ToJsonString());
        CredentialStore.Delete("spotify-refresh"); _access = null;
        return Status();
    }

    /// <summary>"Spotify-Einstellungen prüfen": the checks that need no sign-in (Client ID format, the port of the answer,
    /// the authorize page), in the background; the settings read the result with the next status.</summary>
    private object StartCheck()
    {
        var clientId = ClientId ?? throw new InvalidDataException(Loc.T("Zuerst die Client-ID der eigenen Spotify-App eintragen.", "First enter the client ID of your own Spotify app."));
        if (_checking) return Status();
        _checking = true; _checked = false; _problem = null; _problemFromCheck = true;
        _ = Task.Run(async () =>
        {
            try
            {
                if (!SpotifyProblem.ValidClientId(clientId)) _problem = SpotifyProblemKind.ClientIdFormat;
                else if (_signIn == null && PortBusy()) _problem = SpotifyProblemKind.PortBusy;
                else _problem = await PreflightAsync(clientId);
            }
            catch (Exception ex) { Log.Error("spotify-check", ex); }
            finally { _checked = true; _checking = false; }
        });
        return Status();
    }
    private static bool PortBusy()
    {
        try { var probe = new TcpListener(IPAddress.Loopback, CallbackPort); probe.Start(1); probe.Stop(); return false; }
        catch (SocketException) { return true; }
    }

    private static string AuthorizeUrl(string clientId, string challenge, string state) => "https://accounts.spotify.com/authorize?" + string.Join('&',
        "client_id=" + clientId, "response_type=code", "redirect_uri=" + Uri.EscapeDataString(RedirectUri), "code_challenge_method=S256",
        "code_challenge=" + challenge, "state=" + state, "scope=" + Uri.EscapeDataString(Scopes));

    /// <summary>
    /// The check before the browser opens: asks the authorize page with the sign-in's parameters, without cookies and
    /// without following redirects, and names the cause only when Spotify's page says it in plain words (redirect address
    /// unknown, Client ID unknown). Everything else, also no connection, gives <c>null</c> and the sign-in goes on: this
    /// never blocks connecting. Spotify shows these errors after sign-in in most cases (see <see cref="SpotifyProblem.ClassifyPreflight"/>).
    /// </summary>
    public async Task<SpotifyProblemKind?> PreflightAsync(string clientId)
    {
        try
        {
            using var http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(6), redirects: false);
            using var request = new HttpRequestMessage(HttpMethod.Get, AuthorizeUrl(clientId, Base64Url(RandomNumberGenerator.GetBytes(32)), Base64Url(RandomNumberGenerator.GetBytes(18))));
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
            var body = Encoding.UTF8.GetString(await SafeHttp.ReadLimitedAsync(response.Content, 200_000));
            return SpotifyProblem.ClassifyPreflight((int)response.StatusCode, response.Headers.Location?.OriginalString, body);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException or IOException or InvalidOperationException or InvalidDataException)
        {
            return null; // offline, blocked or slow: the sign-in goes on as usual
        }
    }

    // ---------- One sign-in at a time ----------
    // A second tap on "Verbinden" while the browser sign-in still waits opens the same page again and waits for the same
    // answer, instead of starting a second listener on the same port ("Port belegt").
    private readonly object _signInGate = new();
    private Task<object>? _signInTask;
    private string? _signInUrl;
    /// <summary>Opens Spotify's sign-in in the browser and waits (up to 5 minutes) for the one answer on 127.0.0.1.</summary>
    public Task<object> SignInAsync()
    {
        lock (_signInGate)
        {
            if (_signInTask is { IsCompleted: false } running)
            {
                if (_signInUrl != null) _openBrowser(_signInUrl);
                return running;
            }
            return _signInTask = SignInOnceAsync();
        }
    }

    /// <summary>Lists, liked states, pauses and covers belong to one account: forgotten when it disconnects or another
    /// account signs in.</summary>
    private void ForgetAccount()
    {
        _lists.Clear(); _liked.Clear(); _shared.Clear();
        lock (_paused) _paused.Clear();
        lock (_covers) _covers.Clear();
        _playing = null; _art = null;
        _profileAsked = false;
    }

    private async Task<object> SignInOnceAsync()
    {
        _problem = null; _checked = false; _waiting = false;
        var clientId = ClientId ?? throw new InvalidDataException(Loc.T("Zuerst die Client-ID der eigenen Spotify-App eintragen.", "First enter the client ID of your own Spotify app."));
        // A Client ID of the wrong shape never reaches Spotify: no browser, the cause at once.
        if (!SpotifyProblem.ValidClientId(clientId)) throw Fail(SpotifyProblemKind.ClientIdFormat);
        using var cancel = new CancellationTokenSource(TimeSpan.FromMinutes(5));
        _signIn = cancel;
        var verifier = Base64Url(RandomNumberGenerator.GetBytes(48));
        var challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var state = Base64Url(RandomNumberGenerator.GetBytes(18));
        var listener = new TcpListener(IPAddress.Loopback, CallbackPort);
        try { listener.Start(1); }
        catch (SocketException) { _signIn = null; throw new InvalidOperationException(Fail(SpotifyProblemKind.PortBusy).Message); }
        try
        {
            // Before the browser opens: a cause Spotify names plainly is told now. Unclear or no connection: carry on.
            if (await PreflightAsync(clientId) is { } found) throw Fail(found);
            var url = AuthorizeUrl(clientId, challenge, state);
            _signInUrl = url;
            _openBrowser(url);
            // No answer after WaitingAfter: the settings name what Spotify's own page usually says and how to fix it.
            var waitToken = cancel.Token;
            _ = Task.Delay(WaitingAfter, _time, waitToken).ContinueWith(task => { if (!task.IsCanceled && ReferenceEquals(_signIn, cancel)) _waiting = true; }, TaskScheduler.Default);
            string? code = null, error = null;
            while (code == null && error == null)
            {
                using var client = await listener.AcceptTcpClientAsync(cancel.Token);
                client.ReceiveTimeout = 5000;
                await using var stream = client.GetStream();
                var line = await ReadRequestLineAsync(stream, cancel.Token);
                var target = line?.Split(' ') is [ "GET", var path, ..] ? path : null;
                if (target == null || !target.StartsWith("/callback?", StringComparison.Ordinal)) { await RespondAsync(stream, 404, "", cancel.Token); continue; }
                var query = System.Web.HttpUtility.ParseQueryString(target[(target.IndexOf('?') + 1)..]);
                if (query["state"] != state) { await RespondAsync(stream, 400, Loc.T("Ungültige Anfrage.", "Invalid request."), cancel.Token); continue; }
                code = query["code"]; error = query["error"] ?? (code == null ? "missing" : null);
                await RespondAsync(stream, 200, error == null ? Loc.T("Spotify ist mit EmberDeck verbunden. Dieses Fenster kann geschlossen werden.", "Spotify is connected to EmberDeck. You can close this window.")
                    : Loc.T("Anmeldung abgebrochen. Dieses Fenster kann geschlossen werden.", "Sign-in cancelled. You can close this window."), cancel.Token);
            }
            if (error != null)
            {
                var kind = SpotifyProblem.Classify(0, new JsonObject { ["error"] = error }.ToJsonString(), "authorize");
                throw Fail(kind, kind == SpotifyProblemKind.Unknown ? Loc.T("Spotify hat die Anmeldung nicht bestätigt.", "Spotify did not confirm the sign-in.") : null);
            }
            using var response = await _http.PostAsync("https://accounts.spotify.com/api/token", new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "authorization_code", ["code"] = code!, ["redirect_uri"] = RedirectUri, ["client_id"] = clientId, ["code_verifier"] = verifier,
            }));
            // Until Spotify has confirmed the new sign-in, the connection so far stays as it is.
            await StoreTokensAsync(response, signIn: true);
            ForgetAccount(); _premium = null; _user = null;
            await ProfileAsync();
            return Status();
        }
        catch (OperationCanceledException) { throw new InvalidOperationException(Fail(SpotifyProblemKind.Timeout).Message); }
        finally { listener.Stop(); if (ReferenceEquals(_signIn, cancel)) { _signIn = null; _waiting = false; } _signInUrl = null; }
    }

    private static async Task<string?> ReadRequestLineAsync(NetworkStream stream, CancellationToken token)
    {
        var buffer = new byte[4096]; var used = 0;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(TimeSpan.FromSeconds(5));
        while (used < buffer.Length)
        {
            var read = await stream.ReadAsync(buffer.AsMemory(used), limit.Token);
            if (read == 0) break;
            used += read;
            var text = Encoding.ASCII.GetString(buffer, 0, used);
            var end = text.IndexOf("\r\n", StringComparison.Ordinal);
            if (end >= 0) return text[..end];
        }
        return null;
    }
    private static async Task RespondAsync(NetworkStream stream, int status, string message, CancellationToken token)
    {
        var html = $"<!doctype html><meta charset=utf-8><title>EmberDeck</title><body style=\"font:16px system-ui;background:#100e11;color:#fff5ee;display:grid;place-items:center;height:90vh\"><p>{WebUtility.HtmlEncode(message)}</p>";
        var body = Encoding.UTF8.GetBytes(html);
        var head = Encoding.ASCII.GetBytes($"HTTP/1.1 {status} {(status == 200 ? "OK" : "Error")}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {body.Length}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\n\r\n");
        await stream.WriteAsync(head, token); await stream.WriteAsync(body, token);
    }

    /// <param name="signIn">The answer to a new sign-in; "invalid_grant" then means its one-time code, not the saved sign-in.</param>
    private async Task StoreTokensAsync(HttpResponseMessage response, bool signIn = false)
    {
        var bytes = await SafeHttp.ReadLimitedAsync(response.Content, 100_000);
        var data = TryParse(bytes);
        if (!response.IsSuccessStatusCode || data?["access_token"]?.GetValue<string>() is not { } access)
        {
            // Spotify names two causes the person can fix in the app's settings: say which one.
            var kind = SpotifyProblem.Classify((int)response.StatusCode, Encoding.UTF8.GetString(bytes), "token");
            if (kind is SpotifyProblemKind.RedirectUri or SpotifyProblemKind.ClientUnknown) throw Fail(kind);
            if (!signIn && data?["error"]?.GetValue<string>() == "invalid_grant") { CredentialStore.Delete("spotify-refresh"); throw new InvalidDataException("Die Spotify-Anmeldung ist abgelaufen. Bitte neu verbinden."); }
            if (response.StatusCode == HttpStatusCode.TooManyRequests) throw new InvalidDataException("Spotify bittet um eine kurze Pause.");
            if (Unreachable(response.StatusCode)) throw new InvalidDataException("Spotify ist gerade nicht erreichbar.");
            throw new InvalidDataException("Spotify hat keinen Zugang ausgestellt. Client-ID und Weiterleitungsadresse der App prüfen.");
        }
        if (data["refresh_token"]?.GetValue<string>() is { Length: > 0 } refresh) CredentialStore.Write("spotify-refresh", refresh);
        _access = new AccessToken(access, DateTimeOffset.UtcNow.AddSeconds(Math.Clamp(data["expires_in"]?.GetValue<int>() ?? 3600, 60, 86_400) - 60));
    }

    /// <summary>A valid access token. Parallel requests (player and queue when the library opens) share one renewal.</summary>
    private async Task<string> AccessAsync() => (await _renew.GetAsync(
        () => _access is { } token && DateTimeOffset.UtcNow < token.Until ? token : null,
        async () =>
        {
            var refresh = CredentialStore.Read("spotify-refresh") ?? throw new InvalidDataException("Spotify ist nicht verbunden.");
            var clientId = ClientId ?? throw new InvalidDataException("Spotify ist nicht verbunden.");
            using var response = await _http.PostAsync("https://accounts.spotify.com/api/token", new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "refresh_token", ["refresh_token"] = refresh, ["client_id"] = clientId,
            }));
            await StoreTokensAsync(response);
            return _access ?? throw new InvalidDataException("Spotify hat keinen Zugang ausgestellt. Client-ID und Weiterleitungsadresse der App prüfen.");
        })).Value;

    /// <summary>How long Spotify wants a pause after HTTP 429: Retry-After (seconds or a date), 30 s when missing,
    /// at least 5 s and at most a day.</summary>
    internal static TimeSpan PauseFor(RetryConditionHeaderValue? retry, DateTimeOffset now)
    {
        var wait = retry?.Delta ?? (retry?.Date is { } date ? date - now : TimeSpan.FromSeconds(30));
        return wait < TimeSpan.FromSeconds(5) ? TimeSpan.FromSeconds(5) : wait > TimeSpan.FromDays(1) ? TimeSpan.FromDays(1) : wait;
    }
    /// <summary>The endpoint a pause applies to (path without query).</summary>
    internal static string Endpoint(string path) => path.Split('?')[0];
    /// <summary>What the person reads during a pause: short ones as before, longer ones with the time it ends.</summary>
    internal static string PauseMessage(DateTimeOffset until, DateTimeOffset now) => until - now <= TimeSpan.FromMinutes(2)
        ? "Spotify bittet um eine kurze Pause."
        : $"Spotify bittet um eine Pause: wieder möglich um {until.ToLocalTime():HH:mm} Uhr.";

    private async Task<JsonNode?> CallAsync(HttpMethod method, string path, object? body = null)
    {
        var endpoint = Endpoint(path);
        lock (_paused)
            if (_paused.TryGetValue(endpoint, out var pausedUntil) && pausedUntil > DateTimeOffset.UtcNow)
                throw new InvalidDataException(PauseMessage(pausedUntil, DateTimeOffset.UtcNow));
        using var response = await SendAuthorizedAsync(method, path, body);
        if (response.IsSuccessStatusCode) Working(endpoint);
        if (response.StatusCode == HttpStatusCode.NoContent || response.StatusCode == HttpStatusCode.Accepted) return null;
        var bytes = await SafeHttp.ReadLimitedAsync(response.Content, 3_000_000);
        if (response.IsSuccessStatusCode) return bytes.Length == 0 ? null : JsonNode.Parse(bytes);
        // Error bodies are not always JSON (an HTML page, an empty 503): then the status alone decides.
        var data = TryParse(bytes);
        var reason = data?["error"]?["reason"]?.GetValue<string>();
        // Only Spotify's own reason marks the account as without Premium; another 403 on the player keeps the state open.
        if (reason == "PREMIUM_REQUIRED") { _premium = false; throw new InvalidDataException("Steuern über Spotify braucht Spotify Premium."); }
        if (response.StatusCode == HttpStatusCode.Forbidden && SpotifyProblem.Classify(403, Encoding.UTF8.GetString(bytes), path == "me" ? "profile" : "player") is var forbidden and (SpotifyProblemKind.NotAllowedUser or SpotifyProblemKind.OwnerNoPremium))
        {
            // Spotify's own words: this account is not listed in the app, or the app's owner has no Premium.
            _problemFromCheck = false; _refusedAt = endpoint; _problem = forbidden;
            throw SpotifyRefused.Create(response.StatusCode, SpotifyProblem.Message(forbidden));
        }
        if (response.StatusCode == HttpStatusCode.Forbidden && path.StartsWith("me/player", StringComparison.Ordinal)) throw new InvalidDataException("Spotify hat die Steuerung abgelehnt (Premium nötig oder Gerät eingeschränkt).");
        if (reason == "NO_ACTIVE_DEVICE" || response.StatusCode == HttpStatusCode.NotFound && path.StartsWith("me/player", StringComparison.Ordinal)) throw new InvalidDataException("Kein aktives Spotify-Gerät. Spotify einmal öffnen und abspielen.");
        if (response.StatusCode == HttpStatusCode.Unauthorized) { _access = null; throw new InvalidDataException("Spotify lehnt den Zugang ab. Bitte neu verbinden."); }
        if (response.StatusCode == HttpStatusCode.Forbidden) throw SpotifyRefused.Create(response.StatusCode, "Diese Funktion erlaubt Spotify für die eigene App nicht (Development Mode).");
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
        {
            var now = DateTimeOffset.UtcNow;
            var wait = PauseFor(response.Headers.RetryAfter, now);
            lock (_paused) _paused[endpoint] = now + wait;
            Log.Error("spotify-pause", new InvalidDataException("Spotify 429"), $"{endpoint} {Math.Round(wait.TotalSeconds)}s");
            throw new InvalidDataException(PauseMessage(now + wait, now));
        }
        throw SpotifyRefused.Create(response.StatusCode, ErrorMessage(response.StatusCode));
    }

    /// <summary>Sends a Web API request with the access token. A token Spotify refuses before it expires (changed rights,
    /// revoked) is renewed once and the request sent again (a refused request did nothing); only a second refusal reaches
    /// the caller, which then asks the person to connect again.</summary>
    private async Task<HttpResponseMessage> SendAuthorizedAsync(HttpMethod method, string path, object? body)
    {
        for (var attempt = 0; ; attempt++)
        {
            var token = await AccessAsync();
            using var request = new HttpRequestMessage(method, "https://api.spotify.com/v1/" + path);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            if (body != null) request.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
            else if (method != HttpMethod.Get) request.Content = new StringContent("", Encoding.UTF8, "application/json");
            var response = await _http.SendAsync(request);
            if (response.StatusCode != HttpStatusCode.Unauthorized || attempt > 0) return response;
            response.Dispose();
            // Dropped only if no other request has renewed it meanwhile; parallel requests then share one renewal.
            if (_access?.Value == token) _access = null;
        }
    }

    /// <summary>A response body as JSON, or null when it is empty or not JSON.</summary>
    internal static JsonNode? TryParse(byte[] bytes)
    {
        if (bytes.Length == 0) return null;
        try { return JsonNode.Parse(bytes); }
        catch (JsonException) { return null; }
    }
    /// <summary>Spotify's servers have a problem (5xx), not the request.</summary>
    internal static bool Unreachable(HttpStatusCode status) => (int)status >= 500;
    /// <summary>What the person reads for an error status without a more specific reason.</summary>
    internal static string ErrorMessage(HttpStatusCode status) => Unreachable(status) ? "Spotify ist gerade nicht erreichbar." : $"Spotify antwortet mit Fehler {(int)status}.";

    private async Task ProfileAsync()
    {
        try { _user = (await CallAsync(HttpMethod.Get, "me"))?["display_name"]?.GetValue<string>(); }
        catch (InvalidDataException) { /* the account name is optional: the panel works without it */ }
    }

    private Task<object> ListAsync(string part, Func<Task<List<object?>>> load) => _lists.GetAsync(part, load);
    private void Outdated(string part) => _lists.Outdated(part);

    /// <summary>Why nothing can be played over the account, or null: no account is connected. Asks Spotify nothing.</summary>
    internal string? NotLinked => Linked(ClientId) ? null : "Spotify ist nicht verbunden.";
    /// <summary>Whether an account is connected: a client ID and a saved sign-in (no request to Spotify).</summary>
    private static bool Linked(string? clientId) => SpotifyProblem.ValidClientId(clientId) && CredentialStore.HasOwn("spotify-refresh");

    /// <summary>The empty answer for a part while no Spotify account is connected: a normal state with
    /// <c>connected = false</c>, not an error (a dashboard without Spotify is no fault, so nothing lands in the log).
    /// Unknown parts stay an error.</summary>
    internal static object? NotConnected(string part) => part switch
    {
        "player" => new { active = false, playing = false, device = (object?)null, track = (object?)null, liked = (bool?)null, connected = false },
        "queue" => new { current = (object?)null, items = Array.Empty<object>(), connected = false },
        "playlists" or "liked" or "recent" or "devices" => new { items = Array.Empty<object>(), connected = false },
        "search" => new { items = Array.Empty<object>(), playlists = Array.Empty<object>(), connected = false },
        "art" => new { name = (string?)null, cover = (string?)null, connected = false },
        "playlist" => new { items = Array.Empty<object>(), total = 0, connected = false },
        _ => null,
    };

    /// <summary>One part of the library for the Spotify panel.</summary>
    public async Task<object> ReadAsync(string part, string? query)
    {
        if (!Linked(ClientId) && NotConnected(part) is { } empty) return empty;
        switch (part)
        {
            case "player":
                return await _shared.GetAsync("player", async () =>
                {
                    var player = await CallAsync(HttpMethod.Get, "me/player?additional_types=episode");
                    var item = player?["item"];
                    _playing = new(item?["name"]?.GetValue<string>(), LargeUrl(item?["album"]?["images"] ?? item?["images"]));
                    // null = unknown (Spotify did not answer, e.g. during a pause): the heart then shows no state and
                    // cannot like a song that may already be liked.
                    bool? liked = null;
                    if (item?["uri"]?.GetValue<string>() is { } uri && uri.StartsWith("spotify:track:", StringComparison.Ordinal))
                    {
                        // Asked once per track (and again after 10 minutes), not with every player refresh: checking it
                        // every 15-30 s all day used up Spotify's allowance for the app (HTTP 429 for about 12 hours).
                        if (_liked.Get(uri) is { } known) liked = known;
                        else
                            try { liked = (await CallAsync(HttpMethod.Get, "me/library/contains?uris=" + Uri.EscapeDataString(uri)))?.AsArray().FirstOrDefault()?.GetValue<bool>() == true; _liked.Set(uri, liked.Value); }
                            catch (InvalidDataException) { /* stays unknown (null), see above */ }
                    }
                    return new { active = player != null, playing = player?["is_playing"]?.GetValue<bool>() == true, device = Device(player?["device"]), track = Track(item, await CoverAsync(item)), liked, premium = _premium, user = _user };
                });
            case "art":
                // The large cover for the media page (Windows itself gives 300 × 300 px): the title comes from the answer the heart
                // reads anyway, so it costs Spotify's Web API no question of its own, and one picture per title.
                await ReadAsync("player", null);
                return new { name = _playing?.Name, cover = await LargeCoverAsync(_playing?.Url) };
            case "queue":
                return await _shared.GetAsync("queue", async () =>
                {
                    var queue = await CallAsync(HttpMethod.Get, "me/player/queue");
                    var items = new List<object?>();
                    foreach (var t in queue?["queue"]?.AsArray().Take(20) ?? []) items.Add(Track(t, await CoverAsync(t)));
                    return new { current = Track(queue?["currently_playing"], await CoverAsync(queue?["currently_playing"])), items };
                });
            case "playlists":
                return await ListAsync("playlists", async () =>
                {
                    var list = await CallAsync(HttpMethod.Get, "me/playlists?limit=50");
                    var items = new List<object?>();
                    foreach (var p in list?["items"]?.AsArray() ?? [])
                        items.Add(new { uri = p?["uri"]?.GetValue<string>(), name = p?["name"]?.GetValue<string>(), owner = p?["owner"]?["display_name"]?.GetValue<string>(), count = p?["items"]?["total"]?.GetValue<int>() ?? p?["tracks"]?["total"]?.GetValue<int>(), cover = await CoverUrlAsync(p?["images"]) });
                    return items;
                });
            case "liked":
                return await ListAsync("liked", async () =>
                {
                    var list = await CallAsync(HttpMethod.Get, "me/tracks?limit=50");
                    var items = new List<object?>();
                    foreach (var t in list?["items"]?.AsArray() ?? []) items.Add(Track(t?["track"], await CoverAsync(t?["track"])));
                    return items;
                });
            case "recent":
                return await ListAsync("recent", async () =>
                {
                    var list = await CallAsync(HttpMethod.Get, "me/player/recently-played?limit=30");
                    var items = new List<object?>();
                    foreach (var t in list?["items"]?.AsArray() ?? []) items.Add(Track(t?["track"], await CoverAsync(t?["track"])));
                    return items;
                });
            case "devices":
                return new { items = (await CallAsync(HttpMethod.Get, "me/player/devices"))?["devices"]?.AsArray().Select(Device).ToArray() ?? [] };
            case "search":
                {
                    var q = (query ?? "").Trim();
                    if (q.Length is 0 or > 100) return new { items = Array.Empty<object>() };
                    var found = await CallAsync(HttpMethod.Get, "search?type=track,playlist&limit=10&q=" + Uri.EscapeDataString(q));
                    var items = new List<object?>();
                    foreach (var t in found?["tracks"]?["items"]?.AsArray() ?? []) items.Add(Track(t, await CoverAsync(t)));
                    var playlists = new List<object>();
                    foreach (var p in found?["playlists"]?["items"]?.AsArray().Where(p => p != null) ?? []) playlists.Add(new { uri = p?["uri"]?.GetValue<string>(), name = p?["name"]?.GetValue<string>(), owner = p?["owner"]?["display_name"]?.GetValue<string>(), cover = await CoverUrlAsync(p?["images"]) });
                    return new { items, playlists };
                }
            case "playlist":
                return await PlaylistAsync(query);
            default: throw new InvalidDataException("Unbekannte Spotify-Ansicht.");
        }
    }

    /// <summary>Playback actions (Premium): play a playlist or track, add to the queue, switch the device, like/unlike.</summary>
    public async Task<object?> ActAsync(JsonNode args)
    {
        // Player and queue change with every action: the next read asks Spotify again.
        try
        {
            var result = await ActOnceAsync(args);
            if (args["action"]?.GetValue<string>() is "play" or "queue" or "device") _premium = true; // control worked
            return result;
        }
        finally { _shared.Clear(); }
    }
    private async Task<object?> ActOnceAsync(JsonNode args)
    {
        var uri = args["uri"]?.GetValue<string>();
        static bool Valid(string? u, params string[] kinds) => u != null && u.Length <= 120 && kinds.Any(k => u.StartsWith("spotify:" + k + ":", StringComparison.Ordinal)) && u.All(c => char.IsAsciiLetterOrDigit(c) || c == ':');
        switch (args["action"]?.GetValue<string>())
        {
            case "play":
                if (Valid(uri, "playlist", "album", "artist")) await CallAsync(HttpMethod.Put, "me/player/play", new { context_uri = uri });
                // A song tapped in an opened playlist plays inside that playlist: next, previous and shuffle as in the Spotify app.
                else if (args["context"] is JsonValue context && context.TryGetValue<string>(out var contextUri)) await CallAsync(HttpMethod.Put, "me/player/play", ContextPlay(contextUri, uri));
                else if (Valid(uri, "track", "episode"))
                {
                    // A song tapped in a list (liked songs) plays on with the songs after it, like in the Spotify app.
                    var (list, offset) = PlayList(uri!, args["uris"] is JsonArray uris ? uris.Select(u => u is JsonValue v && v.TryGetValue<string>(out var s) ? s : null) : null, u => Valid(u, "track", "episode"));
                    await CallAsync(HttpMethod.Put, "me/player/play", new { uris = list, offset = new { position = offset } });
                }
                else throw new InvalidDataException("Unbekannter Spotify-Eintrag.");
                return true;
            case "queue":
                if (!Valid(uri, "track", "episode")) throw new InvalidDataException("Unbekannter Spotify-Eintrag.");
                await CallAsync(HttpMethod.Post, "me/player/queue?uri=" + Uri.EscapeDataString(uri!)); return true;
            case "device":
                var device = args["id"]?.GetValue<string>();
                if (device == null || device.Length is 0 or > 100 || !device.All(char.IsAsciiLetterOrDigit)) throw new InvalidDataException("Unbekanntes Gerät.");
                await CallAsync(HttpMethod.Put, "me/player", new { device_ids = new[] { device }, play = args["play"]?.GetValue<bool>() == true }); return true;
            case "like":
            case "unlike":
                if (!Valid(uri, "track", "episode")) throw new InvalidDataException("Unbekannter Spotify-Eintrag.");
                var like = args["action"]!.GetValue<string>() == "like";
                await CallAsync(like ? HttpMethod.Put : HttpMethod.Delete, "me/library?uris=" + Uri.EscapeDataString(uri!));
                _liked.Set(uri!, like);
                Outdated("liked");
                return true;
            default: throw new InvalidDataException("Unbekannte Spotify-Aktion.");
        }
    }

    /// <summary>The songs to play for a tapped song and where in them playback starts: the list it was tapped in (invalid
    /// entries skipped), so "Next" continues with the following songs and "Previous" goes back. Longer lists are cut to
    /// <see cref="MaxPlayList"/> songs from the tapped one on. Without a list, or when the song is not in it, only the
    /// song itself.</summary>
    internal static (string[] Uris, int Offset) PlayList(string uri, IEnumerable<string?>? list, Func<string?, bool> valid)
    {
        var items = list?.Where(valid).Select(u => u!).Take(500).ToList() ?? [];
        var start = items.IndexOf(uri);
        if (start < 0) return ([uri], 0);
        return items.Count <= MaxPlayList ? (items.ToArray(), start) : (items.Skip(start).Take(MaxPlayList).ToArray(), 0);
    }
    internal const int MaxPlayList = 100;

    private static object? Device(JsonNode? d) => d == null ? null : new { id = d["id"]?.GetValue<string>(), name = d["name"]?.GetValue<string>(), type = d["type"]?.GetValue<string>(), active = d["is_active"]?.GetValue<bool>() == true, volume = d["volume_percent"]?.GetValue<int?>(), restricted = d["is_restricted"]?.GetValue<bool>() == true };
    private static object? Track(JsonNode? t, string? cover) => t == null ? null : new
    {
        uri = t["uri"]?.GetValue<string>(), name = t["name"]?.GetValue<string>(), duration = t["duration_ms"]?.GetValue<int>(),
        artists = string.Join(", ", t["artists"]?.AsArray().Select(a => a?["name"]?.GetValue<string>()).OfType<string>() ?? [t["show"]?["name"]?.GetValue<string>() ?? ""]),
        album = t["album"]?["name"]?.GetValue<string>(), cover,
    };
    private Task<string?> CoverAsync(JsonNode? track) => CoverUrlAsync(track?["album"]?["images"] ?? track?["images"]);
    /// <summary>The smallest cover of at least 64 px as a data URI (the dashboard shows no pictures from the internet).</summary>
    private async Task<string?> CoverUrlAsync(JsonNode? images)
    {
        var url = images?.AsArray().OrderBy(i => i?["width"]?.GetValue<int?>() ?? 300).FirstOrDefault(i => (i?["width"]?.GetValue<int?>() ?? 300) >= 64)?["url"]?.GetValue<string>()
            ?? images?.AsArray().FirstOrDefault()?["url"]?.GetValue<string>();
        if (url == null || !IsPicture(url)) return null;
        lock (_covers) if (_covers.TryGetValue(url, out var known)) return known;
        var data = await SafeHttp.ThumbnailAsync(_http, url, 120);
        lock (_covers) { if (_covers.Count > 500) _covers.Clear(); _covers[url] = data; }
        return data;
    }

    /// <summary>Spotify's own hosts for pictures; an address of any other is never asked.</summary>
    internal static bool IsPicture(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
        && new[] { "scdn.co", "spotifycdn.com" }.Any(host => uri.Host.Equals(host, StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith("." + host, StringComparison.OrdinalIgnoreCase));
    /// <summary>Side of the large cover in px: Spotify's largest one, and enough for a record on a full HD screen.</summary>
    internal const int LargeSide = 640;
    /// <summary>The largest picture up to <see cref="LargeSide"/>, else the smallest above it; none that is no larger than Windows' own.</summary>
    internal static string? LargeUrl(JsonNode? images)
    {
        var sizes = (images as JsonArray ?? []).Select(i => (Url: i?["url"]?.GetValue<string>(), Width: i?["width"]?.GetValue<int?>() ?? 0)).Where(i => i.Url != null && i.Width > 300 && IsPicture(i.Url)).ToList();
        return (sizes.Where(i => i.Width <= LargeSide).OrderByDescending(i => i.Width).FirstOrDefault() is { Url: { } fits } ? fits : sizes.OrderBy(i => i.Width).FirstOrDefault().Url);
    }
    private async Task<string?> LargeCoverAsync(string? url)
    {
        if (url == null) return null;
        if (_art is { } known && known.Url == url && known.Data != null) return known.Data;
        var data = await SafeHttp.ThumbnailAsync(_http, url, LargeSide);
        _art = new(url, data);
        return data;
    }

    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    public void Dispose() { _signIn?.Cancel(); _http.Dispose(); }
}

/// <summary>Whether a track is in the liked songs, remembered for <see cref="Fresh"/> (Spotify's "contains" check is
/// limited per app; the heart refreshes every 15-30 s). Liking or removing here updates it at once.</summary>
internal sealed class LikedCache(Func<DateTimeOffset>? clock = null)
{
    public static readonly TimeSpan Fresh = TimeSpan.FromMinutes(10);
    private readonly Func<DateTimeOffset> _now = clock ?? (() => DateTimeOffset.UtcNow);
    private readonly Dictionary<string, (bool Liked, DateTimeOffset At)> _known = [];
    public bool? Get(string uri) { lock (_known) return _known.TryGetValue(uri, out var k) && _now() - k.At < Fresh ? k.Liked : null; }
    public void Set(string uri, bool liked) { lock (_known) { if (_known.Count > 200) _known.Clear(); _known[uri] = (liked, _now()); } }
    public void Clear() { lock (_known) _known.Clear(); }
}

/// <summary>
/// Player and queue for several places at once (heart, media widget, Spotify library): a request that is still running
/// is shared, and an answer from a request started less than <see cref="Fresh"/> ago is used again, so Spotify's strict
/// limit for own apps is not spent twice. Failures are not kept; actions clear everything.
/// </summary>
internal sealed class SharedReads(Func<DateTimeOffset>? clock = null)
{
    public static readonly TimeSpan Fresh = TimeSpan.FromSeconds(10);
    private readonly Func<DateTimeOffset> _now = clock ?? (() => DateTimeOffset.UtcNow);
    private readonly Dictionary<string, (Task<object> Task, DateTimeOffset At)> _reads = [];

    public Task<object> GetAsync(string part, Func<Task<object>> load)
    {
        lock (_reads)
        {
            if (_reads.TryGetValue(part, out var known) && (!known.Task.IsCompleted || (known.Task.IsCompletedSuccessfully && _now() - known.At < Fresh)))
                return known.Task;
            var task = load();
            _reads[part] = (task, _now());
            return task;
        }
    }

    public void Clear() { lock (_reads) _reads.Clear(); }
}

/// <summary>
/// The last library lists that loaded (liked songs, recently played, playlists). A list younger than <see cref="Fresh"/>
/// comes from memory, so switching tabs does not ask Spotify again. When loading fails (Spotify pauses the endpoint, no
/// connection) and a list is known, that list comes back with the reason in <c>stale</c> and its time in <c>at</c>,
/// instead of an empty page.
/// </summary>
internal sealed class SpotifyLists(Func<DateTimeOffset>? clock = null)
{
    public static readonly TimeSpan Fresh = TimeSpan.FromSeconds(60);
    private readonly Func<DateTimeOffset> _now = clock ?? (() => DateTimeOffset.UtcNow);
    private readonly Dictionary<string, (List<object?> Items, DateTimeOffset At, bool Current)> _lists = [];

    public async Task<object> GetAsync(string part, Func<Task<List<object?>>> load)
    {
        (List<object?> Items, DateTimeOffset At, bool Current) known;
        bool has;
        lock (_lists) has = _lists.TryGetValue(part, out known);
        if (has && known.Current && _now() - known.At < Fresh) return new { items = known.Items };
        try
        {
            var items = await load();
            lock (_lists) _lists[part] = (items, _now(), true);
            return new { items };
        }
        catch (Exception ex) when (has && ex is InvalidDataException or HttpRequestException or TaskCanceledException or JsonException)
        {
            return new { items = known.Items, stale = ex is InvalidDataException ? ex.Message : "Spotify ist gerade nicht erreichbar.", at = known.At };
        }
    }

    /// <summary>A list changed by an action here (a song liked or removed) is loaded again next time; the old one stays
    /// as the fallback.</summary>
    public void Outdated(string part) { lock (_lists) if (_lists.TryGetValue(part, out var known)) _lists[part] = known with { Current = false }; }
    public void Clear() { lock (_lists) _lists.Clear(); }
}

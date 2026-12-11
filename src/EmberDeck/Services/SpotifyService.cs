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
public sealed class SpotifyService : IDisposable
{
    public const int CallbackPort = 43819;
    public static string RedirectUri => $"http://127.0.0.1:{CallbackPort}/callback";
    private const string Scopes = "user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative user-library-read user-library-modify user-read-recently-played";
    private readonly HttpClient _http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(12));
    private readonly string _configPath = AppPaths.FilePath("spotify.json");
    private readonly Dictionary<string, string?> _covers = [];
    private string? _access; private DateTimeOffset _accessUntil;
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
        var connected = CredentialStore.HasOwn("spotify-refresh");
        if (connected && _user == null && !_profileAsked) { _profileAsked = true; _ = Task.Run(ProfileQuietlyAsync); }
        return new { clientId = ClientId, connected, user = _user, premium = _premium, redirectUri = RedirectUri, signingIn = _signIn != null };
    }
    private async Task ProfileQuietlyAsync()
    {
        try { await ProfileAsync(); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or JsonException) { Log.Error("spotify-profile", ex); }
    }

    public object Configure(JsonNode args)
    {
        if (args["remove"]?.GetValue<bool>() == true)
        {
            CredentialStore.Delete("spotify-refresh"); _access = null; _user = null; _premium = null;
            if (args["all"]?.GetValue<bool>() == true) try { File.Delete(_configPath); } catch (IOException) { }
            return Status();
        }
        var id = args["clientId"]?.GetValue<string>()?.Trim() ?? "";
        if (!(id.Length == 32 && id.All(char.IsAsciiHexDigit))) throw new InvalidDataException("Die Client-ID der Spotify-App hat 32 Zeichen (0–9, a–f).");
        File.WriteAllText(_configPath, new JsonObject { ["clientId"] = id.ToLowerInvariant() }.ToJsonString());
        CredentialStore.Delete("spotify-refresh"); _access = null;
        return Status();
    }

    /// <summary>Opens Spotify's sign-in in the browser and waits (up to 5 minutes) for the one answer on 127.0.0.1.</summary>
    public async Task<object> SignInAsync()
    {
        var clientId = ClientId ?? throw new InvalidDataException("Zuerst die Client-ID der eigenen Spotify-App eintragen.");
        _signIn?.Cancel();
        using var cancel = new CancellationTokenSource(TimeSpan.FromMinutes(5));
        _signIn = cancel;
        var verifier = Base64Url(RandomNumberGenerator.GetBytes(48));
        var challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var state = Base64Url(RandomNumberGenerator.GetBytes(18));
        var listener = new TcpListener(IPAddress.Loopback, CallbackPort);
        try { listener.Start(1); }
        catch (SocketException) { _signIn = null; throw new InvalidOperationException($"Port {CallbackPort} ist belegt. Ein anderes Programm nutzt ihn gerade."); }
        try
        {
            var url = "https://accounts.spotify.com/authorize?" + string.Join('&',
                "client_id=" + clientId, "response_type=code", "redirect_uri=" + Uri.EscapeDataString(RedirectUri), "code_challenge_method=S256",
                "code_challenge=" + challenge, "state=" + state, "scope=" + Uri.EscapeDataString(Scopes));
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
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
            if (error != null) throw new InvalidDataException(error == "access_denied" ? "Anmeldung bei Spotify abgelehnt." : "Spotify hat die Anmeldung nicht bestätigt.");
            using var response = await _http.PostAsync("https://accounts.spotify.com/api/token", new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "authorization_code", ["code"] = code!, ["redirect_uri"] = RedirectUri, ["client_id"] = clientId, ["code_verifier"] = verifier,
            }));
            await StoreTokensAsync(response);
            await ProfileAsync();
            return Status();
        }
        catch (OperationCanceledException) { throw new InvalidOperationException("Die Spotify-Anmeldung wurde nicht rechtzeitig abgeschlossen."); }
        finally { listener.Stop(); _signIn = null; }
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

    private async Task StoreTokensAsync(HttpResponseMessage response)
    {
        var data = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 100_000));
        if (!response.IsSuccessStatusCode || data?["access_token"]?.GetValue<string>() is not { } access)
        {
            if (data?["error"]?.GetValue<string>() == "invalid_grant") { CredentialStore.Delete("spotify-refresh"); throw new InvalidDataException("Die Spotify-Anmeldung ist abgelaufen. Bitte neu verbinden."); }
            throw new InvalidDataException("Spotify hat keinen Zugang ausgestellt. Client-ID und Weiterleitungsadresse der App prüfen.");
        }
        _access = access;
        _accessUntil = DateTimeOffset.UtcNow.AddSeconds(Math.Clamp(data["expires_in"]?.GetValue<int>() ?? 3600, 60, 86_400) - 60);
        if (data["refresh_token"]?.GetValue<string>() is { Length: > 0 } refresh) CredentialStore.Write("spotify-refresh", refresh);
    }

    private async Task<string> AccessAsync()
    {
        if (_access != null && DateTimeOffset.UtcNow < _accessUntil) return _access;
        var refresh = CredentialStore.Read("spotify-refresh") ?? throw new InvalidDataException("Spotify ist nicht verbunden.");
        var clientId = ClientId ?? throw new InvalidDataException("Spotify ist nicht verbunden.");
        using var response = await _http.PostAsync("https://accounts.spotify.com/api/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token", ["refresh_token"] = refresh, ["client_id"] = clientId,
        }));
        await StoreTokensAsync(response);
        return _access!;
    }

    private async Task<JsonNode?> CallAsync(HttpMethod method, string path, object? body = null)
    {
        var token = await AccessAsync();
        using var request = new HttpRequestMessage(method, "https://api.spotify.com/v1/" + path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body != null) request.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
        else if (method != HttpMethod.Get) request.Content = new StringContent("", Encoding.UTF8, "application/json");
        using var response = await _http.SendAsync(request);
        if (response.StatusCode == HttpStatusCode.NoContent || response.StatusCode == HttpStatusCode.Accepted) return null;
        var bytes = await SafeHttp.ReadLimitedAsync(response.Content, 3_000_000);
        var data = bytes.Length == 0 ? null : JsonNode.Parse(bytes);
        if (response.IsSuccessStatusCode) return data;
        var reason = data?["error"]?["reason"]?.GetValue<string>();
        if (reason == "PREMIUM_REQUIRED" || (response.StatusCode == HttpStatusCode.Forbidden && path.StartsWith("me/player", StringComparison.Ordinal))) { _premium = false; throw new InvalidDataException("Steuern über Spotify braucht Spotify Premium."); }
        if (reason == "NO_ACTIVE_DEVICE" || response.StatusCode == HttpStatusCode.NotFound && path.StartsWith("me/player", StringComparison.Ordinal)) throw new InvalidDataException("Kein aktives Spotify-Gerät. Spotify einmal öffnen und abspielen.");
        if (response.StatusCode == HttpStatusCode.Unauthorized) { _access = null; throw new InvalidDataException("Spotify lehnt den Zugang ab. Bitte neu verbinden."); }
        if (response.StatusCode == HttpStatusCode.Forbidden) throw new InvalidDataException("Diese Funktion erlaubt Spotify für die eigene App nicht (Development Mode).");
        if (response.StatusCode == HttpStatusCode.TooManyRequests) throw new InvalidDataException("Spotify bittet um eine kurze Pause.");
        throw new InvalidDataException($"Spotify antwortet mit Fehler {(int)response.StatusCode}.");
    }

    private async Task ProfileAsync()
    {
        try { _user = (await CallAsync(HttpMethod.Get, "me"))?["display_name"]?.GetValue<string>(); }
        catch (InvalidDataException) { }
    }

    /// <summary>One part of the library for the Spotify panel.</summary>
    public async Task<object> ReadAsync(string part, string? query)
    {
        switch (part)
        {
            case "player":
                {
                    var player = await CallAsync(HttpMethod.Get, "me/player?additional_types=episode");
                    var item = player?["item"];
                    var liked = false;
                    if (item?["uri"]?.GetValue<string>() is { } uri && uri.StartsWith("spotify:track:", StringComparison.Ordinal))
                        try { liked = (await CallAsync(HttpMethod.Get, "me/library/contains?uris=" + Uri.EscapeDataString(uri)))?.AsArray().FirstOrDefault()?.GetValue<bool>() == true; }
                        catch (InvalidDataException) { }
                    return new { active = player != null, playing = player?["is_playing"]?.GetValue<bool>() == true, device = Device(player?["device"]), track = Track(item, await CoverAsync(item)), liked, premium = _premium, user = _user };
                }
            case "queue":
                {
                    var queue = await CallAsync(HttpMethod.Get, "me/player/queue");
                    var items = new List<object?>();
                    foreach (var t in queue?["queue"]?.AsArray().Take(20) ?? []) items.Add(Track(t, await CoverAsync(t)));
                    return new { current = Track(queue?["currently_playing"], await CoverAsync(queue?["currently_playing"])), items };
                }
            case "playlists":
                {
                    var list = await CallAsync(HttpMethod.Get, "me/playlists?limit=50");
                    var items = new List<object?>();
                    foreach (var p in list?["items"]?.AsArray() ?? [])
                        items.Add(new { uri = p?["uri"]?.GetValue<string>(), name = p?["name"]?.GetValue<string>(), owner = p?["owner"]?["display_name"]?.GetValue<string>(), count = p?["items"]?["total"]?.GetValue<int>() ?? p?["tracks"]?["total"]?.GetValue<int>(), cover = await CoverUrlAsync(p?["images"]) });
                    return new { items };
                }
            case "liked":
                {
                    var list = await CallAsync(HttpMethod.Get, "me/tracks?limit=50");
                    var items = new List<object?>();
                    foreach (var t in list?["items"]?.AsArray() ?? []) items.Add(Track(t?["track"], await CoverAsync(t?["track"])));
                    return new { items };
                }
            case "recent":
                {
                    var list = await CallAsync(HttpMethod.Get, "me/player/recently-played?limit=30");
                    var items = new List<object?>();
                    foreach (var t in list?["items"]?.AsArray() ?? []) items.Add(Track(t?["track"], await CoverAsync(t?["track"])));
                    return new { items };
                }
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
            default: throw new InvalidDataException("Unbekannte Spotify-Ansicht.");
        }
    }

    /// <summary>Playback actions (Premium): play a playlist or track, add to the queue, switch the device, like/unlike.</summary>
    public async Task<object?> ActAsync(JsonNode args)
    {
        var uri = args["uri"]?.GetValue<string>();
        static bool Valid(string? u, params string[] kinds) => u != null && u.Length <= 120 && kinds.Any(k => u.StartsWith("spotify:" + k + ":", StringComparison.Ordinal)) && u.All(c => char.IsAsciiLetterOrDigit(c) || c == ':');
        switch (args["action"]?.GetValue<string>())
        {
            case "play":
                if (Valid(uri, "playlist", "album", "artist")) await CallAsync(HttpMethod.Put, "me/player/play", new { context_uri = uri });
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
                await CallAsync(args["action"]!.GetValue<string>() == "like" ? HttpMethod.Put : HttpMethod.Delete, "me/library?uris=" + Uri.EscapeDataString(uri!)); return true;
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
        if (url == null || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || !(uri.Host.EndsWith("scdn.co", StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith("spotifycdn.com", StringComparison.OrdinalIgnoreCase))) return null;
        lock (_covers) if (_covers.TryGetValue(url, out var known)) return known;
        var data = await SafeHttp.ThumbnailAsync(_http, url, 120);
        lock (_covers) { if (_covers.Count > 500) _covers.Clear(); _covers[url] = data; }
        return data;
    }

    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    public void Dispose() { _signIn?.Cancel(); _http.Dispose(); }
}

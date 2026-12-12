using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>
/// Optional Steam friends list through the official Steam Web API with the person's own Web API key (stored in the
/// Windows credential store). The SteamID64 comes from the Steam client on this PC (loginusers.vdf, read only) or is
/// entered by hand. Steam only returns friends when the person's friends list is public, and a friend's game only when
/// that friend's game details are public; both are explained instead of guessed. Quick actions use Steam's own
/// steam:// links (profile, chat, friends list); nothing is sent on anyone's behalf.
/// </summary>
public sealed partial class SteamService : IDisposable
{
    private readonly HttpClient _http;
    private readonly string _configPath;
    private readonly Func<string?> _key;
    private readonly Dictionary<string, string?> _avatars = [];
    public SteamService() : this(SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(12)), () => CredentialStore.Read("steam-key"), AppPaths.FilePath("steam.json")) { }
    /// <summary>Tests: their own HTTP answers, key and settings file (never the Windows credential store).</summary>
    internal SteamService(HttpClient http, Func<string?> key, string configPath) { _http = http; _key = key; _configPath = configPath; }
    private (DateTimeOffset At, object Data)? _last;

    private string? SteamId
    {
        get
        {
            try { if (File.Exists(_configPath) && JsonNode.Parse(File.ReadAllText(_configPath))?["steamId"]?.GetValue<string>() is { } id && ValidId(id)) return id; }
            // The account Steam itself signed in with is used instead of the one entered (no account id in the log).
            catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException) { Log.Swallow("steam-config", ex); }
            return DetectSteamId();
        }
    }

    public object Status() => new { key = CredentialStore.HasOwn("steam-key"), steamId = SteamId, detected = DetectSteamId() };

    public async Task<object> ConfigureAsync(JsonNode args)
    {
        if (args["remove"]?.GetValue<bool>() == true)
        {
            CredentialStore.Delete("steam-key");
            // The key is gone either way; a settings file that stays (held by another program) is at least logged.
            try { File.Delete(_configPath); } catch (IOException ex) { Log.Warn("steam-remove", ex); }
            _last = null; _good = null;
            return Status();
        }
        if (args["steamId"]?.GetValue<string>() is { } id)
        {
            id = id.Trim();
            if (id.Length > 0 && !ValidId(id)) throw new InvalidDataException("Die SteamID64 hat 17 Ziffern und beginnt mit 7656.");
            AtomicFile.WriteAllText(_configPath, new JsonObject { ["steamId"] = id.Length == 0 ? null : id }.ToJsonString());
        }
        if (args["key"]?.GetValue<string>() is { } key)
        {
            key = key.Trim();
            if (!KeyRegex().IsMatch(key)) throw new InvalidDataException("Der Steam-Web-API-Schlüssel hat 32 Zeichen (0–9, A–F).");
            var steamId = SteamId ?? throw new InvalidDataException("Keine SteamID gefunden. Steam einmal starten oder die SteamID64 eintragen.");
            using var response = await _http.GetAsync($"https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key={key}&steamids={steamId}");
            if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized) throw new InvalidDataException("Steam lehnt den Schlüssel ab.");
            if (!response.IsSuccessStatusCode) throw new InvalidDataException($"Steam antwortet mit Fehler {(int)response.StatusCode}.");
            CredentialStore.Write("steam-key", key);
        }
        _last = null;
        return Status();
    }

    /// <summary>Friends with status and game; cached for 60 seconds. Several widgets asking at the same moment share one
    /// request.</summary>
    public Task<object> FriendsAsync()
    {
        if (_last is { } last && DateTimeOffset.UtcNow - last.At < TimeSpan.FromSeconds(60)) return Task.FromResult(last.Data);
        lock (_avatars)
        {
            if (_inflight is { IsCompleted: false } running) return running;
            return _inflight = LoadFriendsAsync();
        }
    }
    private Task<object>? _inflight;

    private async Task<object> LoadFriendsAsync()
    {
        var key = _key();
        var steamId = SteamId;
        if (key == null || steamId == null) return new { ready = false, error = key == null ? "Steam-Web-API-Schlüssel fehlt." : "Keine SteamID gefunden.", friends = Array.Empty<object>() };
        try
        {
            using var list = await _http.GetAsync($"https://api.steampowered.com/ISteamUser/GetFriendList/v1/?key={key}&steamid={steamId}&relationship=friend");
            if (list.StatusCode == HttpStatusCode.Unauthorized) return Remember(new { ready = false, error = "Deine Freundesliste ist bei Steam nicht öffentlich. In Steam unter Profil → Privatsphäre „Freundesliste: Öffentlich“ wählen.", friends = Array.Empty<object>() });
            if (list.StatusCode == HttpStatusCode.Forbidden) return Remember(new { ready = false, error = "Steam lehnt den Schlüssel ab.", friends = Array.Empty<object>() });
            if (!list.IsSuccessStatusCode) throw new HttpRequestException($"Fehler {(int)list.StatusCode}");
            var ids = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(list.Content, 2_000_000))?["friendslist"]?["friends"]?.AsArray()
                .Select(f => f?["steamid"]?.GetValue<string>()).OfType<string>().Where(ValidId).Take(500).ToList() ?? [];
            var friends = new List<object>();
            var partial = false;
            foreach (var chunk in ids.Chunk(100))
            {
                // A part of the list that fails is reported (partial), instead of friends silently missing.
                JsonArray players;
                try
                {
                    using var summaries = await _http.GetAsync($"https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key={key}&steamids={string.Join(',', chunk)}");
                    if (!summaries.IsSuccessStatusCode) { partial = true; continue; }
                    players = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(summaries.Content, 4_000_000))?["response"]?["players"]?.AsArray() ?? [];
                }
                catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException or JsonException) { Log.Error("steam-friends", ex); partial = true; continue; }
                foreach (var p in players)
                {
                    var id = p?["steamid"]?.GetValue<string>(); if (id == null || !ValidId(id)) continue;
                    var state = p?["personastate"]?.GetValue<int>() ?? 0;
                    friends.Add(new
                    {
                        id, name = Clip(p?["personaname"]?.GetValue<string>(), 64) ?? id, state = State(state), game = Clip(p?["gameextrainfo"]?.GetValue<string>(), 80),
                        gameId = p?["gameid"]?.GetValue<string>(), lastOnline = p?["lastlogoff"]?.GetValue<long>() is long off ? off * 1000 : (long?)null,
                        visible = p?["communityvisibilitystate"]?.GetValue<int>() == 3, avatar = await AvatarAsync(p?["avatarmedium"]?.GetValue<string>()),
                    });
                }
            }
            var at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            _good = (friends, at, partial);
            return Remember(new { ready = true, error = (string?)null, friends, at, partial });
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException or JsonException)
        {
            Log.Error("steam-friends", ex);
            // The last list stays, but marked as old (with its time), never as the current online state.
            if (_good is { } good) return new { ready = true, error = (string?)null, friends = good.Friends, at = good.At, partial = good.Partial, stale = "Steam ist gerade nicht erreichbar." };
            return _last?.Data ?? new { ready = false, error = "Steam ist gerade nicht erreichbar.", friends = Array.Empty<object>() };
        }
    }
    private (List<object> Friends, long At, bool Partial)? _good;
    private object Remember(object data) { _last = (DateTimeOffset.UtcNow, data); return data; }

    private (DateTimeOffset At, JsonArray Games)? _owned;
    /// <summary>Steam games the account owns (Web API, own key), for "Verfügbar" in the library: not installed ones are
    /// listed with play time; installing goes through Steam (steam://install). Cached for 6 hours.</summary>
    public async Task<object> OwnedAsync()
    {
        var key = _key(); var steamId = SteamId;
        if (key == null || steamId == null) return new { ready = false, games = Array.Empty<object>() };
        if (_owned is not { } cache || DateTimeOffset.UtcNow - cache.At > TimeSpan.FromHours(6))
        {
            try
            {
                using var response = await _http.GetAsync($"https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key={key}&steamid={steamId}&include_appinfo=1&include_played_free_games=1");
                if (!response.IsSuccessStatusCode) return new { ready = false, games = Array.Empty<object>(), error = "Steam liefert die Spieleliste nicht (Profil-Spieldetails privat?)." };
                var games = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 8_000_000))?["response"]?["games"]?.AsArray() ?? [];
                _owned = (DateTimeOffset.UtcNow, games);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException or JsonException)
            { Log.Error("steam-owned", ex); return new { ready = false, games = Array.Empty<object>(), error = "Steam ist gerade nicht erreichbar." }; }
        }
        return new
        {
            ready = true,
            games = _owned!.Value.Games.Take(3000).Select(g => new
            {
                id = "steam:" + g?["appid"]?.GetValue<long>(), title = Clip(g?["name"]?.GetValue<string>(), 120) ?? "",
                playtime = g?["playtime_forever"]?.GetValue<long>() ?? 0, lastPlayed = g?["rtime_last_played"]?.GetValue<long>() is long t && t > 0 ? t : (long?)null,
            }).Where(g => g.title.Length > 0),
        };
    }
    public static object Install(string appId)
    {
        if (appId.Length is 0 or > 10 || !appId.All(char.IsAsciiDigit)) throw new InvalidDataException("Ungültige Steam-App.");
        Process.Start(new ProcessStartInfo("steam://install/" + appId) { UseShellExecute = true });
        return true;
    }

    /// <summary>Steam's own links only: profile, chat window, friends list.</summary>
    public static object Open(string action, string? id)
    {
        var target = action switch
        {
            "profile" when id != null && ValidId(id) => $"steam://url/SteamIDPage/{id}",
            "chat" when id != null && ValidId(id) => $"steam://friends/message/{id}",
            "friends" => "steam://open/friends",
            _ => throw new InvalidDataException("Unbekannte Steam-Aktion."),
        };
        Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
        return true;
    }

    private static string State(int state) => state switch { 0 => "offline", 1 => "online", 2 => "busy", 3 => "away", 4 => "snooze", 5 or 6 => "online", _ => "offline" };

    private async Task<string?> AvatarAsync(string? url)
    {
        if (url == null || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || !uri.Host.EndsWith("steamstatic.com", StringComparison.OrdinalIgnoreCase)) return null;
        lock (_avatars) if (_avatars.TryGetValue(url, out var known)) return known;
        var data = await SafeHttp.ThumbnailAsync(_http, url, 64);
        lock (_avatars) { if (_avatars.Count > 600) _avatars.Clear(); _avatars[url] = data; }
        return data;
    }

    /// <summary>The most recent account of the Steam client on this PC (SteamID64), read from loginusers.vdf.</summary>
    internal static string? DetectSteamId()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam");
            var steam = (key?.GetValue("SteamPath") as string)?.Replace('/', '\\');
            var file = steam == null ? null : Path.Combine(steam, "config", "loginusers.vdf");
            return file != null && File.Exists(file) ? MostRecent(File.ReadAllText(file)) : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException) { return null; }
    }
    internal static string? MostRecent(string vdf)
    {
        string? first = null;
        foreach (Match m in UserBlock().Matches(vdf))
        {
            var id = m.Groups[1].Value;
            first ??= id;
            if (Regex.IsMatch(m.Groups[2].Value, "\"MostRecent\"\\s+\"1\"", RegexOptions.IgnoreCase)) return id;
        }
        return first;
    }
    internal static bool ValidId(string id) => id.Length == 17 && id.StartsWith("7656", StringComparison.Ordinal) && id.All(char.IsAsciiDigit);
    private static string? Clip(string? text, int max) => text == null ? null : text.Length <= max ? text : text[..max];
    public void Dispose() => _http.Dispose();

    [GeneratedRegex("\"(7656\\d{13})\"\\s*\\{([^}]*)\\}")] private static partial Regex UserBlock();
    [GeneratedRegex("^[0-9A-Fa-f]{32}$")] private static partial Regex KeyRegex();
}

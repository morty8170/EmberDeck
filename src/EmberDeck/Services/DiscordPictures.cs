using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

// The pictures of people and servers, from Discord's public picture store, as data URIs: the interface shows only local pictures. Each is
// loaded once in the background, never while the connection to Discord is held, kept on disk by its address (another picture has another
// address), and is there with the next state. One that could not be loaded is tried again after a pause.
//
// Also the server of the call ("voice.guild"): its name is known only here in memory, its logo is the one of the server list.
public sealed partial class DiscordConnection
{
    /// <summary>Bytes of a still picture, and of the own one while it moves: it goes to the interface with every change of the call, so a
    /// heavier one gives way to a smaller one, and that to a still one.</summary>
    internal const int MostStill = 500_000, MostMoving = 1_500_000;
    /// <summary>The most pixels of all pictures of an animation together: a longer one stands still in the interface (AnimatedPicture.tsx,
    /// MAX_PIXELS), so it is taken smaller.</summary>
    internal const int MostPixels = 6_000_000;
    /// <summary>When to try again: after the network failed, and after the store said no.</summary>
    internal static readonly TimeSpan PictureRetry = TimeSpan.FromMinutes(1), PictureRefused = TimeSpan.FromMinutes(30);
    /// <summary>How long a server's logo, or that it has none, counts without asking Discord again; and how many old ones a look at the
    /// server list renews (each costs a question of about a sixth of a second).</summary>
    internal static readonly TimeSpan LogoFresh = TimeSpan.FromDays(1);
    private const int MostOldLogos = 10;
    /// <summary>Where the pictures are kept (tests have their own folder).</summary>
    internal string PictureFolder { get; init; } = Path.Combine(AppPaths.Root, "discord-icons");

    /// <summary>A picture: the name it is kept under, and where it comes from, the best first.</summary>
    private sealed record Picture(string Key, params (string Url, int Most)[] Sources);

    [GeneratedRegex("^(a_)?[0-9a-f]{32}$")] private static partial Regex AvatarHash();
    private static string? AvatarPath(JsonObject user) =>
        Word(user["id"]) is { Length: <= 20 } id && id.All(char.IsAsciiDigit) && Word(user["avatar"]) is { } hash && AvatarHash().IsMatch(hash) ? $"https://cdn.discordapp.com/avatars/{id}/{hash}" : null;
    /// <summary>A server's logo, a face in a list or a message (96 pixels). <paramref name="url"/> names it with its ending.</summary>
    private static Picture? Small(string? url) => url != null && Uri.TryCreate(url, UriKind.Absolute, out var uri) && IsDiscordCdn(uri)
        ? new(IconKey(uri), (new UriBuilder(uri) { Query = "size=96", Path = Path.ChangeExtension(uri.AbsolutePath, ".png") }.Uri.AbsoluteUri, MostStill)) : null;
    /// <summary>A face in the call, drawn up to 190 pixels: 256 as WebP, no heavier than the small PNG was.</summary>
    private static Picture Large(string path) => new(IconKey(new Uri(path)) + "-256", (path + ".webp?size=256", MostStill));
    /// <summary>The own picture: as it moves, where it does.</summary>
    private static Picture Own(string path) => path[(path.LastIndexOf('/') + 1)..].StartsWith("a_", StringComparison.Ordinal)
        ? new(IconKey(new Uri(path)) + "-own", [(path + ".gif?size=256", MostMoving), (path + ".gif?size=128", MostMoving), .. Large(path).Sources]) : Large(path);

    /// <summary>The people of the call, or of another channel, with the pictures that are here; the rest is loaded for the next time.</summary>
    private async Task AddAvatarsAsync(JsonNode? voice, bool large)
    {
        var missing = new List<Picture>();
        foreach (var user in (voice?["voice_states"] as JsonArray ?? []).Select(state => state?["user"]).OfType<JsonObject>())
        {
            if (AvatarPath(user) is not { } path || (large ? Large(path) : Small(path + ".png")) is not { } picture) continue;
            if (await KnownAsync(picture.Key) is { } data) user["avatarData"] = data; else missing.Add(picture);
        }
        Load(missing);
    }

    /// <summary>Discord names the signed-in user only once, when the connection signs in. Among the people of the call they stand with the
    /// name and picture of now.</summary>
    private void FollowOwnUser(JsonNode? voice)
    {
        if (_user is not JsonObject me) return;
        foreach (var user in (voice?["voice_states"] as JsonArray ?? []).Select(state => state?["user"]).OfType<JsonObject>().Where(user => Word(user["id"]) is { } id && id == Word(me["id"])))
            foreach (var field in new[] { "username", "global_name", "avatar" }) if (user.ContainsKey(field)) me[field] = user[field]?.DeepClone();
    }
    private async Task<JsonNode?> SelfWithAvatarAsync()
    {
        if (_user?.DeepClone() is not JsonObject user) return null;
        if (AvatarPath(user) is not { } path) return user;
        var picture = Own(path);
        if (await KnownAsync(picture.Key) is { } data) user["avatarData"] = data; else Load([picture]);
        return user;
    }

    /* ---------------- loading and keeping ---------------- */

    /// <summary>What is here already, by key. With text channels every author's avatar is one: memory keeps at most 300, the disk drops
    /// files unused for 90 days.</summary>
    private readonly ConcurrentDictionary<string, string> _pictures = new(StringComparer.Ordinal);
    private const int PictureMemory = 300;
    private readonly ConcurrentDictionary<string, byte> _loading = new(StringComparer.Ordinal);
    /// <summary>Not before: pictures by key, and the questions about a server ("server:" and its id).</summary>
    private readonly ConcurrentDictionary<string, DateTimeOffset> _notBefore = new(StringComparer.Ordinal);
    private bool Waits(string key) => _notBefore.TryGetValue(key, out var until) && Clock() < until;
    private int _picturesPruned;

    private string PictureFile(string key) => Path.Combine(PictureFolder, key + (key.Contains('-') ? ".img" : ".png"));

    private async Task<string?> KnownAsync(string key)
    {
        if (_pictures.Count > PictureMemory) _pictures.Clear();
        if (Interlocked.Exchange(ref _picturesPruned, 1) == 0) Task.Run(() => PruneIcons(PictureFolder, DateTime.UtcNow)).Forget("discord-pictures");
        if (_pictures.TryGetValue(key, out var known)) return known;
        try
        {
            var file = PictureFile(key);
            return File.Exists(file) && DataUri(await File.ReadAllBytesAsync(file)) is { } data ? _pictures[key] = data : null;
        }
        // Being written or not readable: as if it were not here; never a reason to lose the connection to Discord.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("discord-picture", ex); return null; }
    }

    /// <summary>Loads what is not on its way already and need not wait; the state is told again once something has come.</summary>
    private void Load(IEnumerable<Picture> wanted)
    {
        var pictures = wanted.Where(picture => !Waits(picture.Key) && _loading.TryAdd(picture.Key, 0)).ToList();
        if (pictures.Count > 0) LoadAllAsync(pictures).Forget("discord-pictures");
    }
    private async Task LoadAllAsync(List<Picture> pictures)
    {
        var came = false;
        foreach (var picture in pictures)
            try { came |= await LoadAsync(picture) != null; }
            finally { _loading.TryRemove(picture.Key, out _); }
        if (came) VoiceChanged?.Invoke();
    }

    /// <summary>The picture, from the store where it is not here; null: not now (<see cref="Waits"/>).</summary>
    private async Task<string?> LoadAsync(Picture picture)
    {
        if (await KnownAsync(picture.Key) is { } known) return known;
        var pause = PictureRefused;
        try
        {
            foreach (var (url, most) in picture.Sources)
            {
                using var response = await _http.GetAsync(url).ConfigureAwait(false);
                if (!response.IsSuccessStatusCode) { if (response.StatusCode == HttpStatusCode.TooManyRequests || (int)response.StatusCode >= 500) pause = PictureRetry; continue; }
                byte[] bytes;
                try { bytes = response.Content.Headers.ContentLength > most ? [] : await SafeHttp.ReadLimitedAsync(response.Content, most).ConfigureAwait(false); }
                catch (InvalidDataException) { continue; } // heavier than its header said
                if (DataUri(bytes) is not { } data || Pixels(bytes) > MostPixels) continue;
                try { AtomicFile.WriteAllBytes(PictureFile(picture.Key), bytes); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("discord-picture", ex); } // loaded again with the next start
                _notBefore.TryRemove(picture.Key, out _);
                return _pictures[picture.Key] = data;
            }
        }
        // Offline this fails for every one, hence throttled in the log.
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException or ObjectDisposedException) { Log.Swallow("discord-picture", ex); pause = PictureRetry; }
        _notBefore[picture.Key] = Clock() + pause;
        return null;
    }

    /// <summary>The picture as a data URI by what its bytes are, not by what the store calls them; null: no picture.</summary>
    private static string? DataUri(byte[] bytes)
    {
        var type = bytes.AsSpan() switch
        {
            [0x89, (byte)'P', (byte)'N', (byte)'G', ..] => "png",
            [(byte)'G', (byte)'I', (byte)'F', (byte)'8', ..] => "gif",
            [0xFF, 0xD8, 0xFF, ..] => "jpeg",
            [(byte)'R', (byte)'I', (byte)'F', (byte)'F', _, _, _, _, (byte)'W', (byte)'E', (byte)'B', (byte)'P', ..] => "webp",
            _ => null,
        };
        return type == null ? null : $"data:image/{type};base64,{Convert.ToBase64String(bytes)}";
    }

    /// <summary>The pixels of all pictures of a GIF together; 0 for anything else. Only its blocks are walked through, nothing is decoded.</summary>
    internal static long Pixels(ReadOnlySpan<byte> gif)
    {
        if (gif.Length < 13 || !gif.StartsWith("GIF8"u8)) return 0;
        long frames = 0, size = (long)(gif[6] | gif[7] << 8) * (gif[8] | gif[9] << 8);
        static int Colors(byte flags) => (flags & 0x80) == 0 ? 0 : 3 * (2 << (flags & 7));
        var at = 13 + Colors(gif[10]);
        while (at < gif.Length && gif[at] != 0x3B)
        {
            if (gif[at] == 0x2C && at + 10 < gif.Length) { frames++; at += 11 + Colors(gif[at + 9]); } // a picture: its place, colours, and the first code size
            else if (gif[at] == 0x21) at += 2;
            else break;
            while (at < gif.Length && gif[at] != 0) at += gif[at] + 1;
            at++;
        }
        return frames * size;
    }

    /// <summary>Deletes cached pictures not written or read for 90 days (the server index stays).</summary>
    internal static int PruneIcons(string folder, DateTime now)
    {
        var removed = 0;
        try
        {
            foreach (var file in Directory.EnumerateFiles(folder))
            {
                if (Path.GetFileName(file).Equals("index.json", StringComparison.OrdinalIgnoreCase)) continue;
                var info = new FileInfo(file);
                if (now - (info.LastAccessTimeUtc > info.LastWriteTimeUtc ? info.LastAccessTimeUtc : info.LastWriteTimeUtc) <= TimeSpan.FromDays(90)) continue;
                try { info.Delete(); removed++; } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* in use: the next clean-up tries again */ }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* no cache folder yet, or not readable: nothing to clean up */ }
        return removed;
    }

    /// <summary>Icons are loaded only from Discord's own CDN over HTTPS on the default port (exact host or a subdomain;
    /// "evildiscordapp.com" does not count).</summary>
    internal static bool IsDiscordCdn(Uri uri) => uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && string.IsNullOrEmpty(uri.UserInfo)
        && (uri.Host.Equals("discordapp.com", StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith(".discordapp.com", StringComparison.OrdinalIgnoreCase));
    private static string IconKey(Uri uri) => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(uri.AbsolutePath)))[..32];

    /* ---------------- servers ---------------- */

    /// <summary>A server's logo as the index on disk has it: the key of its picture, empty where the server has none, and when Discord said so.</summary>
    private sealed record Logo(string Key, DateTimeOffset At);
    private ConcurrentDictionary<string, Logo>? _logos;
    private readonly Lock _logosLock = new();
    private string LogoIndex => Path.Combine(PictureFolder, "index.json");
    private ConcurrentDictionary<string, Logo> Logos()
    {
        lock (_logosLock)
        {
            if (_logos != null) return _logos;
            var logos = new ConcurrentDictionary<string, Logo>(StringComparer.Ordinal);
            try
            {
                // Up to 0.36 a server had its key alone, and a logo that could not be loaded counted as none: both are old, so they are asked again.
                foreach (var (id, entry) in File.Exists(LogoIndex) && JsonNode.Parse(File.ReadAllText(LogoIndex)) is JsonObject index ? index : [])
                    if (entry is JsonValue) logos[id] = new(LogoKey(entry), DateTimeOffset.MinValue);
                    else if (entry is JsonObject && entry["at"] is JsonValue at && at.TryGetValue<long>(out var seconds) && seconds is >= 0 and < 100_000_000_000)
                        logos[id] = new(LogoKey(entry["key"]), DateTimeOffset.FromUnixTimeSeconds(seconds));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or ArgumentException or InvalidOperationException) { /* the logos are asked again and the index is written anew */ }
            return _logos = logos;
        }
    }
    /// <summary>A key as IconKey makes it, the name of a file; anything else is none.</summary>
    private static string LogoKey(JsonNode? entry) => Word(entry) is { Length: 32 } key && key.All(char.IsAsciiHexDigitUpper) ? key : "";
    private void KeepLogos()
    {
        lock (_logosLock)
            try { AtomicFile.WriteAllText(LogoIndex, new JsonObject(Logos().Select(logo => KeyValuePair.Create(logo.Key, (JsonNode?)new JsonObject { ["key"] = logo.Value.Key, ["at"] = logo.Value.At.ToUnixTimeSeconds() }))).ToJsonString()); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("discord-server-icon", ex); }
    }
    /// <summary>A server's logo as it is known, and whether Discord is to be asked: nothing is known of it, or that is old.</summary>
    private async Task<(string? Icon, bool Missing, bool Old)> LogoAsync(string id)
    {
        if (!Logos().TryGetValue(id, out var logo)) return (null, true, false);
        var icon = logo.Key.Length == 0 ? null : await KnownAsync(logo.Key);
        // (Its file is gone: cleaned up after a while without it.)
        return (icon, logo.Key.Length > 0 && icon == null, Clock() - logo.At >= LogoFresh);
    }

    /// <summary>The servers' names as Discord told them; in memory only.</summary>
    private readonly ConcurrentDictionary<string, string> _serverNames = new(StringComparer.Ordinal);
    private static string AboutServer(string id) => "server:" + id;

    /// <summary>Asks Discord about one server and loads its logo. The state is told again as soon as the name of the call's server is there,
    /// and once more with its logo.</summary>
    private async Task AskServerAsync(string id, bool ofCall)
    {
        try
        {
            var (name, url) = await AskAsync("GET_GUILD", new { guild_id = id }, server => Task.FromResult((Word(server?["name"]), Word(server?["icon_url"]))));
            var news = name != null && (!_serverNames.TryGetValue(id, out var before) || before != name);
            if (name != null) _serverNames[id] = name;
            var (shown, _, _) = await LogoAsync(id);
            if (ofCall && news) VoiceChanged?.Invoke();
            var picture = Small(url);
            var icon = picture == null ? null : await LoadAsync(picture);
            // It could not be loaded: what was known stays, and it is asked again after a pause.
            if (picture != null && icon == null) { _notBefore[AboutServer(id)] = _notBefore.TryGetValue(picture.Key, out var until) ? until : Clock() + PictureRetry; return; }
            Logos()[id] = new(picture?.Key ?? "", Clock());
            if (ofCall && icon != shown) VoiceChanged?.Invoke();
        }
        // Refused, too slow, or Discord went away: the server keeps its initial, and the next look after a pause asks again.
        catch (Exception ex) when (ex is InvalidDataException or IOException or TimeoutException or OperationCanceledException or ObjectDisposedException)
        {
            Log.Swallow("discord-server-icon", ex);
            _notBefore[AboutServer(id)] = Clock() + PictureRetry;
        }
    }

    /// <summary>The server of the call with its logo; a private call has none. What is not known is asked at once, before the rest of a long
    /// server list: one question waits at most for the one under way.</summary>
    private async Task AddServerAsync(JsonNode? voice)
    {
        if (voice is not JsonObject call || Word(call["guild_id"]) is not { Length: <= 20 } id || !id.All(char.IsAsciiDigit)) return;
        var (icon, missing, old) = await LogoAsync(id);
        var known = _serverNames.TryGetValue(id, out var name);
        if (known) call["guild"] = new JsonObject { ["id"] = id, ["name"] = name, ["icon"] = icon };
        if ((!known || missing || old) && !Waits(AboutServer(id)) && _loading.TryAdd(AboutServer(id), 0)) OfCallAsync().Forget("discord-server-icon");

        async Task OfCallAsync()
        {
            try { await AskServerAsync(id, ofCall: true); }
            finally { _loading.TryRemove(AboutServer(id), out _); }
            KeepLogos();
        }
    }

    // GET_GUILDS has no logos; GET_GUILD per server returns its address. Asking for every server takes about 170 ms each (13 s for 72
    // servers), so the list comes at once with the logos known so far; missing ones are asked in the background and there with the next look,
    // and a few that are old with every look.
    private bool _listing;
    private async Task<JsonNode> GuildsWithIconsAsync()
    {
        var result = new JsonArray();
        List<string> missing = [], old = [];
        foreach (var guild in (await RequestAsync("GET_GUILDS", new { }))?["guilds"]?.AsArray() ?? [])
        {
            if (Word(guild?["id"]) is not { } id || Word(guild?["name"]) is not { } name) continue;
            _serverNames[id] = name;
            var (icon, gone, aged) = await LogoAsync(id);
            result.Add(new JsonObject { ["id"] = id, ["name"] = name, ["icon"] = icon });
            if (!Waits(AboutServer(id))) { if (gone) missing.Add(id); else if (aged) old.Add(id); }
        }
        if (missing.Count + old.Count > 0 && !_listing) { _listing = true; ListAsync([.. missing, .. old.OrderBy(id => Logos()[id].At).Take(MostOldLogos)]).Forget("discord-server-icon"); }
        return new JsonObject { ["guilds"] = result, ["iconsPending"] = missing.Count > 0 };
    }
    private async Task ListAsync(List<string> ids)
    {
        try
        {
            foreach (var id in ids)
                // (The call's server may be on its way already.)
                if (_loading.TryAdd(AboutServer(id), 0))
                    try { await AskServerAsync(id, ofCall: false); }
                    finally { _loading.TryRemove(AboutServer(id), out _); }
            KeepLogos();
        }
        finally { _listing = false; }
    }
}

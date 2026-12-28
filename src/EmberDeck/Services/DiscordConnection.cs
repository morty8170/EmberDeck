using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.IO.Pipes;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

// Uses an own Discord application stored in EmberDeck settings; an existing Console registration is an optional fallback.
// One reader task per pipe receives every frame: replies are matched to their request by nonce, events
// (speaking, voice states, channel switches) are raised so the dashboard updates without waiting for a poll.
public sealed partial class DiscordConnection : IDisposable
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly SemaphoreSlim _write = new(1, 1);
    // Avatars and activity pictures: public addresses only, like every online integration (SafeHttp).
    private readonly HttpClient _http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(8));
    private readonly ConcurrentDictionary<string, TaskCompletionSource<JsonNode?>> _pending = new();
    private NamedPipeClientStream? _pipe;
    private DateTimeOffset _retry, _tokenExpires;
    private string? _token, _application;
    // The token in use was fetched for this connection attempt (not kept from an earlier one).
    private bool _tokenFresh;
    // Refusals in a row (wrong client id or secret, another account, Discord throttling): each one waits longer.
    private int _refusals;
    /// <summary>Name of Discord's local pipes plus a number 0-9 (tests use their own name).</summary>
    internal string PipePrefix { get; init; } = "discord-ipc-";
    internal int Refusals => _refusals;
    internal DateTimeOffset RetryAt => _retry;
    internal bool Connected => _pipe?.IsConnected == true;
    private JsonNode _state = JsonOptions.Node(new { ready = false, message = "Discord wird geprüft." });
    private JsonNode? _user;

    // Voice channel the speaking and voice-state events are subscribed for.
    private static readonly string[] ChannelEvents = ["SPEAKING_START", "SPEAKING_STOP", "VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE"];
    private string? _subscribedChannel;
    // The official EmberDeck community server. Compared only here with the server list Discord already reports over
    // the local connection, so the dashboard does not invite someone who is already a member; nothing is sent anywhere.
    internal const string CommunityGuild = "1580582861747261584";
    private bool? _community;
    private DateTimeOffset _communityChecked;
    private readonly HashSet<string> _speaking = [];
    private readonly Lock _speakingLock = new();

    // The voice channel this account is in and since when, noted when Discord says so, whatever is on screen.
    private (string Channel, DateTimeOffset Since, DateTimeOffset? Left)? _call;
    private readonly Lock _callLock = new();
    /// <summary>The same channel again within this time (Discord restarted, or the connection was lost and came back with the
    /// next look for it) is still the same call.</summary>
    internal static readonly TimeSpan CallBreak = TimeSpan.FromMinutes(2);
    /// <summary>The time now (tests set their own).</summary>
    internal Func<DateTimeOffset> Clock { get; init; } = () => DateTimeOffset.UtcNow;
    /// <summary>Since when the call in this channel goes on; null outside a call.</summary>
    private DateTimeOffset? NoteCall(string? channel)
    {
        lock (_callLock)
        {
            var now = Clock();
            if (channel == null) { if (_call is { Left: null } open) _call = open with { Left = now }; return null; }
            if (_call is not { } call || call.Channel != channel || now - call.Left > CallBreak) _call = (channel, now, null);
            else if (call.Left != null) _call = call with { Left = null };
            return _call.Value.Since;
        }
    }

    /// <summary>Someone in the current voice channel started or stopped speaking. Raised on the reader thread.</summary>
    public event Action? SpeakingChanged;
    /// <summary>Members, their mute state or the selected channel changed; read the state again. Raised on a background thread.</summary>
    public event Action? VoiceChanged;

    public JsonNode Snapshot() => _state.DeepClone();

    /// <summary>User ids currently speaking in the subscribed voice channel.</summary>
    public JsonArray Speaking()
    {
        lock (_speakingLock) return new JsonArray([.. _speaking.Order().Select(id => (JsonNode?)JsonValue.Create(id))]);
    }

    public async Task<JsonNode> ReadAsync()
    {
        await _gate.WaitAsync();
        try
        {
            if (_pipe == null && DateTimeOffset.UtcNow < _retry) return _state.DeepClone();
            try { await EnsureConnectedAsync(); }
            // Discord refused the access token kept since an earlier connection (it revokes one, for example, when a
            // newer one was issued for the application): connect once more with a fresh one. Only when that one is
            // refused too, the account hint below is shown.
            catch (InvalidDataException ex) when (TokenRefused(ex) && !_tokenFresh && CredentialStore.HasOwn("discord-id")) { _token = null; await EnsureConnectedAsync(); }
            var voice = await RequestAsync("GET_SELECTED_VOICE_CHANNEL", new { });
            // Noted with the event already; here for a call that was going on before the connection.
            if (NoteCall(voice?["id"]?.GetValue<string>()) is { } since) voice!["since"] = since;
            var audio = await RequestAsync("GET_VOICE_SETTINGS", new { });
            await FollowChannelAsync(voice?["id"]?.GetValue<string>());
            await AddAvatarsAsync(voice);
            await CheckCommunityAsync();
            _state = JsonOptions.Node(new { ready = true, user = SelfWithAvatar(), voice, audio, community = _community, message = (string?)null, text = TextState() });
            _refusals = 0;
        }
        catch (Exception ex) when (ex is IOException or TimeoutException or OperationCanceledException or InvalidDataException or HttpRequestException or JsonException)
        {
            _pipe?.Dispose(); _pipe = null; _subscribedChannel = null; ClearSpeaking(); NoteCall(null);
            // A refused token is never sent again: the next attempt fetches a new one.
            if (TokenRefused(ex)) _token = null;
            // Discord closed or busy: again in 30 s (looking for the pipe asks nobody). A refusal waits longer each time.
            if (ex is InvalidDataException) _refusals++;
            _retry = DateTimeOffset.UtcNow + RetryDelay(ex is InvalidDataException ? _refusals : 0, Random.Shared.NextDouble());
            _state = JsonOptions.Node(new { ready = false, message = ex is InvalidDataException ? ex.Message : "Die lokale Discord-Verbindung ist momentan nicht erreichbar." });
        }
        finally { _gate.Release(); }
        return _state.DeepClone();
    }

    /// <summary>Wait before the next automatic attempt: 30 s; after refusals in a row 30 s, 1, 2, 4, 8 and at most 10
    /// minutes, each shortened by up to a fifth at random (<paramref name="random"/> 0-1). Saving the connection again
    /// or switching text channels starts from the beginning.</summary>
    internal static TimeSpan RetryDelay(int refusals, double random)
    {
        if (refusals <= 1) return TimeSpan.FromSeconds(30);
        var seconds = Math.Min(30 * Math.Pow(2, refusals - 1), 600);
        return TimeSpan.FromSeconds(seconds * (1 - 0.2 * Math.Clamp(random, 0, 1)));
    }

    public async Task<object?> ActionAsync(JsonNode args)
    {
        if (IsVoiceSetting(args["action"]?.GetValue<string>())) return await VoiceSettingAsync(args);
        await _gate.WaitAsync();
        try
        {
            await EnsureConnectedAsync();
            switch (args["action"]?.GetValue<string>())
            {
                case "servers":
                    return await GuildsWithIconsAsync();
                case "channels":
                    return await RequestAsync("GET_CHANNELS", new { guild_id = Snowflake(args["id"]) });
                case "join":
                    // force switches directly when already connected to another voice channel.
                    return await RequestAsync("SELECT_VOICE_CHANNEL", new { channel_id = Snowflake(args["id"]), force = true, timeout = 10 });
                case "leave":
                    return await RequestAsync("SELECT_VOICE_CHANNEL", new { channel_id = (string?)null });
                case "textChannels":
                    return TextChannels(await RequestAsync("GET_CHANNELS", new { guild_id = Snowflake(args["id"]) }));
                case "messages":
                    return await MessagesAsync(Snowflake(args["id"]));
                case "watch":
                    return await WatchTextAsync(args["id"] == null ? null : Snowflake(args["id"]));
                case "mute":
                case "deafen":
                    var audio = await RequestAsync("GET_VOICE_SETTINGS", new { });
                    string key = args["action"]!.GetValue<string>() == "mute" ? "mute" : "deaf";
                    bool current = audio?[key]?.GetValue<bool>() ?? throw new InvalidDataException("Discord meldet keinen Audiozustand.");
                    return await RequestAsync("SET_VOICE_SETTINGS", new Dictionary<string, bool> { [key] = !current });
                default: throw new InvalidDataException("Unbekannte Discord-Aktion.");
            }
        }
        finally { _gate.Release(); }
    }

    // Speaking and member events are channel-scoped: follow the selected channel. A rejected subscription
    // (e.g. missing rpc.voice.read) is logged once per channel; the member list still works by polling.
    private async Task FollowChannelAsync(string? channel)
    {
        if (channel == _subscribedChannel) return;
        if (_subscribedChannel != null)
            foreach (var evt in ChannelEvents)
                try { await RequestAsync("UNSUBSCRIBE", new { channel_id = _subscribedChannel }, evt); }
                catch (InvalidDataException) { /* Discord refused (channel gone, never subscribed): nothing left to undo */ }
        _subscribedChannel = channel; ClearSpeaking();
        if (channel == null) return;
        try { foreach (var evt in ChannelEvents) await RequestAsync("SUBSCRIBE", new { channel_id = channel }, evt); }
        catch (InvalidDataException ex) { Log.Error("discord-subscribe", ex); }
    }

    // Once per connection, and again every 10 minutes while not a member (someone may join in between). A refused or
    // slow answer only leaves the membership unknown; it never breaks the voice connection.
    private async Task CheckCommunityAsync()
    {
        if (_community == true || DateTimeOffset.UtcNow - _communityChecked < TimeSpan.FromMinutes(10)) return;
        _communityChecked = DateTimeOffset.UtcNow;
        try { _community = IsCommunityMember(await RequestAsync("GET_GUILDS", new { })); }
        catch (Exception ex) when (ex is InvalidDataException or TimeoutException) { Log.Error("discord-guilds", ex); }
    }

    /// <summary>True when Discord's server list (GET_GUILDS) contains the EmberDeck community server.</summary>
    internal static bool IsCommunityMember(JsonNode? data) =>
        data?["guilds"] is JsonArray guilds && guilds.Any(g => g?["id"] is JsonValue id && id.TryGetValue<string>(out var value) && value == CommunityGuild);

    private void ClearSpeaking()
    {
        bool had;
        lock (_speakingLock) { had = _speaking.Count > 0; _speaking.Clear(); }
        if (had) SpeakingChanged?.Invoke();
    }

    internal void OnEvent(string? evt, JsonNode? data)
    {
        try
        {
            switch (evt)
            {
                case "SPEAKING_START" or "SPEAKING_STOP":
                    var user = data?["user_id"]?.GetValue<string>();
                    if (user == null) return;
                    bool changed;
                    lock (_speakingLock) changed = evt == "SPEAKING_START" ? _speaking.Add(user) : _speaking.Remove(user);
                    if (changed) SpeakingChanged?.Invoke();
                    break;
                case "VOICE_STATE_DELETE":
                    var left = data?["user"]?["id"]?.GetValue<string>();
                    bool removed = false;
                    if (left != null) lock (_speakingLock) removed = _speaking.Remove(left);
                    if (removed) SpeakingChanged?.Invoke();
                    VoiceChanged?.Invoke();
                    break;
                case "VOICE_CHANNEL_SELECT":
                    NoteCall(data?["channel_id"]?.GetValue<string>());
                    VoiceChanged?.Invoke();
                    break;
                case "VOICE_STATE_CREATE" or "VOICE_STATE_UPDATE" or "VOICE_SETTINGS_UPDATE":
                    VoiceChanged?.Invoke();
                    break;
                case "MESSAGE_CREATE" or "MESSAGE_UPDATE" or "MESSAGE_DELETE":
                    OnTextEvent(evt!, data);
                    break;
                case "NOTIFICATION_CREATE":
                    OnMention(data);
                    break;
            }
        }
        catch (Exception ex) when (ex is InvalidOperationException or FormatException) { Log.Error("discord-event", ex); }
    }

    // Voice members get their avatar as a data URI, cached on disk like the server icons. Unknown avatars
    // are downloaded in the background and appear with the next update.
    [GeneratedRegex("^(a_)?[0-9a-f]{32}$")] private static partial Regex AvatarHash();
    private bool _avatarFetching;
    private async Task AddAvatarsAsync(JsonNode? voice)
    {
        if (voice?["voice_states"] is not JsonArray states) return;
        var missing = new List<string>();
        foreach (var state in states)
        {
            if (state?["user"] is not JsonObject user) continue;
            string? id = user["id"]?.GetValue<string>(), hash = user["avatar"]?.GetValue<string>();
            if (id == null || hash == null || id.Length is < 1 or > 20 || id.Any(c => c is < '0' or > '9') || !AvatarHash().IsMatch(hash)) continue;
            string url = $"https://cdn.discordapp.com/avatars/{id}/{hash}.png";
            if (IconKey(url) is not { } key) continue;
            if (await CachedIconAsync(key) is { } data) user["avatarData"] = data;
            else if (!_iconCache.ContainsKey(key)) missing.Add(url);
        }
        if (missing.Count > 0 && !_avatarFetching) { _avatarFetching = true; _ = FetchAvatarsAsync(missing); }
    }
    // The signed-in user's own picture for the Discord card. Animated avatars (hash "a_…") are fetched
    // as GIF so they move on the dashboard too; cached on disk per hash, fetched once in the background.
    private (string Hash, string? Data)? _selfAvatar;
    private bool _selfFetching;
    private JsonNode? SelfWithAvatar()
    {
        if (_user?.DeepClone() is not JsonObject user) return null;
        string? id = user["id"]?.GetValue<string>(), hash = user["avatar"]?.GetValue<string>();
        if (id == null || hash == null || id.Length is < 1 or > 20 || id.Any(c => c is < '0' or > '9') || !AvatarHash().IsMatch(hash)) return user;
        if (_selfAvatar is { } known && known.Hash == hash) user["avatarData"] = known.Data;
        else if (!_selfFetching) { _selfFetching = true; _ = FetchSelfAvatarAsync(id, hash); }
        return user;
    }
    private async Task FetchSelfAvatarAsync(string id, string hash)
    {
        var animated = hash.StartsWith("a_", StringComparison.Ordinal);
        var extension = animated ? ".gif" : ".png";
        try
        {
            var file = Path.Combine(AppPaths.Root, "discord-icons", "self-" + hash + extension);
            var bytes = File.Exists(file) ? await File.ReadAllBytesAsync(file) : null;
            if (bytes == null)
            {
                using var response = await _http.GetAsync($"https://cdn.discordapp.com/avatars/{id}/{hash}{extension}?size=128");
                if (response.IsSuccessStatusCode && response.Content.Headers.ContentLength is null or <= 4_000_000)
                {
                    bytes = await SafeHttp.ReadLimitedAsync(response.Content, 4_000_000);
                    if (bytes.Length == 0) bytes = null;
                    else { Directory.CreateDirectory(Path.GetDirectoryName(file)!); await File.WriteAllBytesAsync(file, bytes); }
                }
            }
            _selfAvatar = (hash, bytes == null ? null : $"data:image/{(animated ? "gif" : "png")};base64,{Convert.ToBase64String(bytes)}");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or InvalidDataException) { _selfAvatar = (hash, null); Log.Error("discord-avatar", ex); }
        finally { _selfFetching = false; }
        VoiceChanged?.Invoke();
    }
    private async Task FetchAvatarsAsync(List<string> urls)
    {
        try
        {
            foreach (var url in urls)
                try { await IconAsync(url); }
                // That person shows initials instead of a picture; offline this fails for every one, hence throttled.
                catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or InvalidDataException) { Log.Swallow("discord-member-avatar", ex); }
        }
        finally { _avatarFetching = false; }
        VoiceChanged?.Invoke();
    }

    // GET_GUILDS has no icons; GET_GUILD per server returns icon_url. Icons are downloaded once and
    // cached on disk, because the dashboard only shows local images (data URIs).
    // Asking Discord for every server's icon takes ~170 ms per server (13 s for 72 servers), so the
    // list is returned immediately with the icons known so far; missing ones are fetched in the
    // background (index on disk: guild id -> cached file) and appear on the next request.
    private readonly ConcurrentDictionary<string, string?> _iconCache = [];
    // With text channels every author's avatar is cached: memory keeps at most 300, the disk drops files unused for 90 days.
    private const int IconMemory = 300;
    private int _iconsPruned;
    private void KeepIconCacheSmall()
    {
        if (_iconCache.Count > IconMemory) _iconCache.Clear();
        if (Interlocked.Exchange(ref _iconsPruned, 1) == 0)
            _ = Task.Run(() => PruneIcons(Path.Combine(AppPaths.Root, "discord-icons"), DateTime.UtcNow));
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
    private readonly string _iconIndexPath = Path.Combine(AppPaths.Root, "discord-icons", "index.json");
    private Dictionary<string, string>? _iconIndex;
    private bool _iconFetching;
    public bool IconsPending { get; private set; }
    private Dictionary<string, string> IconIndex()
    {
        if (_iconIndex != null) return _iconIndex;
        try { _iconIndex = File.Exists(_iconIndexPath) ? JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(_iconIndexPath)) : null; }
        catch (Exception ex) when (ex is IOException or JsonException) { /* the server icons are fetched again and the index is written anew */ }
        return _iconIndex ??= [];
    }
    private async Task<JsonNode> GuildsWithIconsAsync()
    {
        var guilds = (await RequestAsync("GET_GUILDS", new { }))?["guilds"]?.AsArray() ?? [];
        var index = IconIndex();
        var result = new JsonArray(); var missing = new List<string>();
        foreach (var guild in guilds)
        {
            var id = guild?["id"]?.GetValue<string>(); var name = guild?["name"]?.GetValue<string>();
            if (id == null || name == null) continue;
            string? icon = null;
            if (index.TryGetValue(id, out var key)) icon = key.Length == 0 ? null : await CachedIconAsync(key);
            if (!index.ContainsKey(id) || (key?.Length > 0 && icon == null)) missing.Add(id);
            result.Add(JsonOptions.Node(new { id, name, icon }));
        }
        IconsPending = missing.Count > 0;
        if (missing.Count > 0 && !_iconFetching) { _iconFetching = true; _ = FetchIconsAsync(missing); }
        return new JsonObject { ["guilds"] = result, ["iconsPending"] = IconsPending };
    }
    private async Task FetchIconsAsync(List<string> ids)
    {
        try
        {
            foreach (var id in ids)
            {
                await _gate.WaitAsync();
                try
                {
                    await EnsureConnectedAsync();
                    var url = (await RequestAsync("GET_GUILD", new { guild_id = Snowflake(JsonValue.Create(id)) }))?["icon_url"]?.GetValue<string>();
                    IconIndex()[id] = url != null && await IconAsync(url) is { } && IconKey(url) is { } key ? key : "";
                }
                // Not in the index: the server keeps its initial and the next server list asks again.
                catch (Exception ex) when (ex is InvalidDataException or HttpRequestException or TaskCanceledException or IOException or TimeoutException or OperationCanceledException) { Log.Swallow("discord-server-icon", ex); }
                finally { _gate.Release(); }
            }
            Directory.CreateDirectory(Path.GetDirectoryName(_iconIndexPath)!);
            await File.WriteAllTextAsync(_iconIndexPath, JsonSerializer.Serialize(IconIndex()));
        }
        finally { _iconFetching = false; IconsPending = false; }
    }
    /// <summary>Icons are loaded only from Discord's own CDN over HTTPS on the default port (exact host or a subdomain;
    /// "evildiscordapp.com" does not count).</summary>
    internal static bool IsDiscordCdn(Uri uri) => uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && string.IsNullOrEmpty(uri.UserInfo)
        && (uri.Host.Equals("discordapp.com", StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith(".discordapp.com", StringComparison.OrdinalIgnoreCase));
    private static string? IconKey(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) ? Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(uri.AbsolutePath)))[..32] : null;
    private async Task<string?> CachedIconAsync(string key)
    {
        KeepIconCacheSmall();
        if (_iconCache.TryGetValue(key, out var cached)) return cached;
        var file = Path.Combine(AppPaths.Root, "discord-icons", key + ".png");
        return File.Exists(file) ? _iconCache[key] = "data:image/png;base64," + Convert.ToBase64String(await File.ReadAllBytesAsync(file)) : null;
    }

    private async Task<string?> IconAsync(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || !IsDiscordCdn(uri)) return null;
        var key = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(uri.AbsolutePath)))[..32];
        KeepIconCacheSmall();
        if (_iconCache.TryGetValue(key, out var cached)) return cached;
        var file = Path.Combine(AppPaths.Root, "discord-icons", key + ".png");
        if (File.Exists(file)) return _iconCache[key] = "data:image/png;base64," + Convert.ToBase64String(await File.ReadAllBytesAsync(file));
        var sized = new UriBuilder(uri) { Query = "size=96", Path = Path.ChangeExtension(uri.AbsolutePath, ".png") }.Uri;
        using var response = await _http.GetAsync(sized);
        if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > 500_000) return _iconCache[key] = null;
        byte[] bytes;
        try { bytes = await SafeHttp.ReadLimitedAsync(response.Content, 500_000); }
        catch (InvalidDataException) { return _iconCache[key] = null; }
        if (bytes.Length == 0) return _iconCache[key] = null;
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        await File.WriteAllBytesAsync(file, bytes);
        return _iconCache[key] = "data:image/png;base64," + Convert.ToBase64String(bytes);
    }

    /// <summary>A readable reason for Discord's error codes (ERROR answers carry data.code; a closed pipe carries the close
    /// code), or null for codes without a known meaning. The codes follow Discord's RPC documentation; the most common
    /// setup error is a Discord client signed in with another account than the one that connected or owns the application.</summary>
    internal static string? RpcErrorMessage(JsonNode? data, bool closed)
    {
        if (data?["code"] is not JsonValue value || !value.TryGetValue<int>(out var code)) return null;
        return (closed, code) switch
        {
            (true, 4000) or (false, 4007) => "Discord kennt diese Client-ID nicht. Client-ID der Anwendung unter Einstellungen → Integrationen prüfen.",
            (true, 4002) => "Discord bremst gerade neue Verbindungen. In einer Minute geht es wieder.",
            (true, 4003) or (false, 4009) or (false, 4010) => "Discord lehnt den gespeicherten Zugang ab: Discord ist vermutlich mit einem anderen Konto angemeldet. Unter Einstellungen → Integrationen neu verbinden (Anleitung dort).",
            (false, 4006) => "Discord verweigert die Berechtigung. Discord muss mit dem Konto angemeldet sein, dem die Anwendung gehört oder das in ihr als Tester eingetragen ist (Anleitung unter Einstellungen → Integrationen).",
            (false, 5000) => "Discord hat die Anmeldung der Anwendung abgelehnt. Client-ID und Secret unter Einstellungen → Integrationen prüfen.",
            _ => null,
        };
    }

    /// <summary>Discord's refusal as an exception. The codes for a revoked or invalid access token, or one of another
    /// account, are marked (<see cref="TokenRefused"/>), so that token is dropped and never sent again.</summary>
    internal static InvalidDataException RpcError(JsonNode? data, bool closed, string fallback)
    {
        bool token = data?["code"] is JsonValue value && value.TryGetValue<int>(out var code) && (closed, code) is (true, 4003) or (false, 4009) or (false, 4010);
        return Refusal(RpcErrorMessage(data, closed) ?? fallback, token);
    }

    private const string TokenRefusedKey = "discord-token-refused";
    private static InvalidDataException Refusal(string message, bool token)
    {
        var error = new InvalidDataException(message);
        if (token) error.Data[TokenRefusedKey] = true;
        return error;
    }

    /// <summary>Discord refused the access token (revoked, invalid, or issued for another account than the one signed in).</summary>
    internal static bool TokenRefused(Exception ex) => ex is InvalidDataException && ex.Data.Contains(TokenRefusedKey);

    internal static string Snowflake(JsonNode? value)
    {
        string id = value?.GetValue<string>() ?? "";
        if (id.Length is < 1 or > 20 || id.Any(c => c is < '0' or > '9')) throw new InvalidDataException("Ungültige Discord-ID.");
        return id;
    }

    private async Task EnsureConnectedAsync()
    {
        if (_pipe?.IsConnected == true) return;
        _pipe?.Dispose(); _pipe = null;
        string id = Credential("discord-id") ?? throw new InvalidDataException("Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen.");
        Snowflake(JsonValue.Create(id));
        // Discord first: without a running Discord client nothing is asked at discord.com.
        _pipe = await OpenPipeAsync() ?? throw new IOException("Discord Desktop ist nicht geöffnet.");
        var pipe = _pipe;
        try
        {
            await WriteAsync(0, new { v = 1, client_id = id });
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(4));
            JsonNode? ready;
            do
            {
                ready = await FrameAsync(pipe, timeout.Token);
                // Discord answers a refused handshake with an ERROR frame before it closes the pipe: keep its reason.
                if (ready?["evt"]?.GetValue<string>() == "ERROR") throw RpcError(ready["data"], closed: false, "Discord hat die Anwendung abgelehnt. Client-ID und Secret in den Einstellungen prüfen.");
            } while (ready?["evt"]?.GetValue<string>() != "READY");
            // The access token only now: Discord runs and accepted this client id (a refused id costs no token request).
            await EnsureTokenAsync(id);
            _ = ReadLoopAsync(pipe);
            var auth = await RequestAsync("AUTHENTICATE", new { access_token = _token });
            _user = auth?["user"]?.DeepClone();
            // Another Discord account may be signed in now: ask for its server list again.
            _community = null; _communityChecked = default;
            _subscribedChannel = null; ClearSpeaking();
            try { await RequestAsync("SUBSCRIBE", new { }, "VOICE_CHANNEL_SELECT"); }
            catch (InvalidDataException ex) { Log.Error("discord-subscribe", ex); }
            // Own mute and deafen come as an event too, so the state is read only on a change (or as a safety net).
            try { await RequestAsync("SUBSCRIBE", new { }, "VOICE_SETTINGS_UPDATE"); }
            catch (InvalidDataException ex) { Log.Error("discord-subscribe", ex); }
            _watchedText = null;
            if (_textGranted)
                try { await RequestAsync("SUBSCRIBE", new { }, "NOTIFICATION_CREATE"); }
                catch (InvalidDataException ex) { Log.Error("discord-notifications", ex); }
            await ResubscribeTextAsync();
        }
        catch (Exception ex)
        {
            pipe.Dispose(); if (ReferenceEquals(_pipe, pipe)) _pipe = null;
            // A refused token is never sent again, whichever request found out (the next connection fetches a new one).
            if (TokenRefused(ex)) _token = null;
            throw;
        }
    }

    /// <summary>Discord is set up here and its app runs, but there is no connection: what the regular update asks before it
    /// connects without anything showing Discord (a look at the names of the pipes, nothing is opened).</summary>
    internal bool Reachable => !Connected && Clock() >= _retry && Pipes().Any() && Credential("discord-id") != null;

    /// <summary>The names of Discord's local pipes (0-9) that exist now, the lowest first; all of them where Windows does
    /// not list them.</summary>
    internal IReadOnlyList<string> Pipes()
    {
        try
        {
            var there = Directory.EnumerateFiles(@"\\.\pipe\", PipePrefix + "?").Select(path => path[(path.LastIndexOf('\\') + 1)..]).ToHashSet(StringComparer.OrdinalIgnoreCase);
            return [.. AllPipes().Where(there.Contains)];
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { Log.Swallow("discord-pipes", ex); return [.. AllPipes()]; }
        IEnumerable<string> AllPipes() => Enumerable.Range(0, 10).Select(i => PipePrefix + i);
    }

    /// <summary>The first of Discord's pipes that belongs to this Windows account, or null when Discord is not running.</summary>
    private async Task<NamedPipeClientStream?> OpenPipeAsync()
    {
        foreach (var name in Pipes())
        {
            // The connection is used only when the pipe belongs to this Windows account, so a program of another account
            // that creates "discord-ipc-N" first never receives the access token sent later (see OwnedByThisAccount).
            var candidate = new NamedPipeClientStream(".", name, PipeDirection.InOut, PipeOptions.Asynchronous);
            try
            {
                await candidate.ConnectAsync(100);
                if (OwnedByThisAccount(candidate)) return candidate;
                candidate.Dispose(); Log.Error("discord-pipe-owner", new UnauthorizedAccessException("discord-ipc pipe of another account"));
            }
            catch (UnauthorizedAccessException ex) { candidate.Dispose(); Log.Error("discord-pipe-owner", ex); }
            catch (Exception ex) when (ex is TimeoutException or IOException) { candidate.Dispose(); }
        }
        return null;
    }

    /// <summary>An access token for the application, kept until shortly before it expires.</summary>
    private async Task EnsureTokenAsync(string id)
    {
        _tokenFresh = false;
        if (_application == id && _token != null && _tokenExpires > DateTimeOffset.UtcNow.AddSeconds(60) && _tokenText == TextEnabled) return;
        // A saved RPC token exists only from the Console registration (EmberDeck itself never stores one): read it only
        // while that fallback is in use, own applications always get a fresh token from their client secret.
        var saved = !CredentialStore.HasOwn("discord-id") ? Credential("discord-rpc-token") : null;
        var data = saved == null ? null : JsonNode.Parse(saved);
        if (!TextEnabled && data?["application"]?.GetValue<string>() == id && data["expires"]?.GetValue<long>() > DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 60)
        {
            _token = data["access"]?.GetValue<string>();
            _tokenExpires = DateTimeOffset.FromUnixTimeSeconds(data["expires"]!.GetValue<long>());
            _tokenText = false; _textGranted = false;
        }
        else
        {
            string secret = Credential("discord-secret") ?? throw new InvalidDataException("Client Secret der Discord-Anwendung fehlt. In den Einstellungen unter Integrationen ergänzen.");
            // Text channels (opt-in) ask for the reading scopes too; if Discord refuses them for this application,
            // voice keeps working with the usual scopes and the refusal is shown.
            var withText = TextEnabled;
            var response = await TokenRequestAsync(id, secret, withText);
            if (!response.IsSuccessStatusCode && withText) { response.Dispose(); withText = false; _textRefused = true; response = await TokenRequestAsync(id, secret, false); }
            using var _ = response;
            if (!response.IsSuccessStatusCode) throw new InvalidDataException("Discord hat die Anwendung abgelehnt. Client-ID und Secret in den Einstellungen prüfen.");
            _textGranted = withText; _tokenText = TextEnabled;
            if (withText) _textRefused = false;
            var token = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 100_000));
            _token = token?["access_token"]?.GetValue<string>();
            int seconds = token?["expires_in"]?.GetValue<int>() ?? 0;
            if (string.IsNullOrEmpty(_token) || seconds is < 1 or > 31_536_000) throw new InvalidDataException("Discord meldet keinen gültigen Zugang.");
            _tokenExpires = DateTimeOffset.UtcNow.AddSeconds(seconds);
            _tokenFresh = true;
        }
        _application = id;
    }

    private async Task ReadLoopAsync(Stream pipe)
    {
        try
        {
            while (true)
            {
                var frame = await FrameAsync(pipe, CancellationToken.None);
                if (frame == null) continue;
                if (frame["nonce"] is JsonValue nonce && nonce.TryGetValue<string>(out var key) && _pending.TryRemove(key, out var waiter))
                {
                    if (frame["evt"] is JsonValue evt && evt.TryGetValue<string>(out var name) && name == "ERROR")
                        waiter.TrySetException(CommandErrors.Thrown(RpcError(frame["data"], closed: false, "Discord hat die Aktion abgelehnt.")));
                    else waiter.TrySetResult(frame["data"]?.DeepClone());
                }
                else if (frame["cmd"] is JsonValue cmd && cmd.TryGetValue<string>(out var command) && command == "DISPATCH")
                    OnEvent(frame["evt"] is JsonValue e && e.TryGetValue<string>(out var ev) ? ev : null, frame["data"]);
            }
        }
        catch (Exception ex) when (ex is IOException or ObjectDisposedException or InvalidDataException or JsonException or OperationCanceledException or InvalidOperationException)
        {
            // The next ReadAsync sees the closed pipe and reconnects; waiting requests fail right away.
            pipe.Dispose();
            foreach (var key in _pending.Keys)
                if (_pending.TryRemove(key, out var waiter)) waiter.TrySetException(ex is InvalidDataException known ? CommandErrors.Thrown(Refusal(known.Message, TokenRefused(known))) : new IOException("Discord hat die Verbindung geschlossen."));
            ClearSpeaking();
            // Discord closed (or restarted): read again at once, so the deck shows it without waiting for the safety net.
            VoiceChanged?.Invoke();
        }
    }

    private async Task<JsonNode?> RequestAsync(string command, object args, string? evt = null)
    {
        string nonce = Guid.NewGuid().ToString("N");
        var waiter = new TaskCompletionSource<JsonNode?>(TaskCreationOptions.RunContinuationsAsynchronously);
        _pending[nonce] = waiter;
        try
        {
            await WriteAsync(1, evt == null ? new { cmd = command, args, nonce } : (object)new { cmd = command, args, evt, nonce });
            return await waiter.Task.WaitAsync(TimeSpan.FromSeconds(4));
        }
        finally { _pending.TryRemove(nonce, out _); }
    }

    private async Task WriteAsync(uint operation, object data, Stream? target = null)
    {
        var pipe = target ?? _pipe ?? throw new IOException("Discord ist nicht verbunden.");
        byte[] bytes = JsonSerializer.SerializeToUtf8Bytes(data), header = new byte[8];
        BinaryPrimitives.WriteUInt32LittleEndian(header, operation);
        BinaryPrimitives.WriteInt32LittleEndian(header.AsSpan(4), bytes.Length);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(4));
        await _write.WaitAsync(timeout.Token);
        try
        {
            await pipe.WriteAsync(header, timeout.Token);
            await pipe.WriteAsync(bytes, timeout.Token);
        }
        finally { _write.Release(); }
    }

    /// <summary>One frame of Discord's local protocol: an 8-byte header (operation, length) and JSON. 1 = message,
    /// 2 = close (with Discord's reason), 3 = ping (answered with 4 on the same stream); other operations are skipped.</summary>
    internal async Task<JsonNode?> FrameAsync(Stream pipe, CancellationToken token)
    {
        byte[] header = new byte[8];
        await pipe.ReadExactlyAsync(header, token);
        uint operation = BinaryPrimitives.ReadUInt32LittleEndian(header);
        int length = BinaryPrimitives.ReadInt32LittleEndian(header.AsSpan(4));
        if (length is < 0 or > 2_000_000) throw new InvalidDataException("Ungültiger Discord-Datenrahmen.");
        byte[] bytes = new byte[length];
        await pipe.ReadExactlyAsync(bytes, token);
        if (operation == 2)
        {
            JsonNode? reason = null;
            try { reason = JsonNode.Parse(bytes); } catch (JsonException) { /* no readable reason: the general message below */ }
            if (RpcErrorMessage(reason, closed: true) is not null) throw RpcError(reason, closed: true, "");
            throw new IOException("Discord hat die Verbindung geschlossen.");
        }
        if (operation == 3)
        {
            await WriteAsync(4, JsonNode.Parse(bytes) ?? new JsonObject(), pipe);
            return null;
        }
        return operation == 1 ? JsonNode.Parse(bytes) : null;
    }

    /// <summary>
    /// True when the pipe belongs to the signed-in Windows account: its owner is the account itself (user SID) or the
    /// default owner of EmberDeck's own token. .NET's PipeOptions.CurrentUserOnly checks only the latter, which is the
    /// Administrators group whenever EmberDeck runs with admin rights (for example right after an update): Discord,
    /// running normally and owned by the account, was then refused until the next start. A program of another
    /// standard account can create neither owner.
    /// </summary>
    internal static bool OwnedByThisAccount(PipeStream pipe)
    {
        var owner = pipe.GetAccessControl().GetOwner(typeof(System.Security.Principal.SecurityIdentifier)) as System.Security.Principal.SecurityIdentifier;
        using var account = System.Security.Principal.WindowsIdentity.GetCurrent();
        return owner != null && (owner == account.User || owner == account.Owner);
    }

    // Own and Console entries are never mixed: an own client id also requires an own secret.
    private static string? Credential(string name) => CredentialStore.Read(name, consoleFallback: !CredentialStore.HasOwn("discord-id"));

    /// <summary>Why Discord can never answer here, or null: no application is saved. Not whether Discord runs right now.</summary>
    internal static string? NotSetUp => Credential("discord-id") != null ? null : "Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen.";
    public static object Status() => new
    {
        configured = CredentialStore.HasOwn("discord-id") && CredentialStore.HasOwn("discord-secret"),
        consoleFallback = !CredentialStore.HasOwn("discord-id") && CredentialStore.Read("discord-id", consoleFallback: true) != null,
    };

    public async Task<object> ConfigureAsync(JsonNode args)
    {
        await _gate.WaitAsync();
        try
        {
            if (args["remove"]?.GetValue<bool>() == true)
            {
                CredentialStore.Delete("discord-id"); CredentialStore.Delete("discord-secret");
            }
            else
            {
                string id = Snowflake(args["clientId"]);
                string secret = args["clientSecret"]?.GetValue<string>()?.Trim() ?? "";
                if (secret.Length is < 8 or > 256) throw new InvalidDataException("Client Secret fehlt oder ist ungültig.");
                CredentialStore.Write("discord-id", id); CredentialStore.Write("discord-secret", secret);
            }
            _pipe?.Dispose(); _pipe = null; _token = null; _application = null; _retry = default; _refusals = 0; _subscribedChannel = null; ClearSpeaking();
            _state = JsonOptions.Node(new { ready = false, message = "Discord wird geprüft." });
        }
        finally { _gate.Release(); }
        return Status();
    }

    public void Dispose() { _pipe?.Dispose(); _http.Dispose(); }
}

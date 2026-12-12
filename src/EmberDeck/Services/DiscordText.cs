using System.Net.Http;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

// Text channels over the same local Discord connection (opt-in, settings → Discord → "Textkanäle"). Discord's local
// interface can list a server's text channels, return a channel's recent messages, report new messages of a watched
// channel and mentions (notifications). It has no command to send a message, and EmberDeck does not use any other way
// (no user tokens, no self-bots): answering happens in Discord itself, opened right at the channel.
public sealed partial class DiscordConnection
{
    private bool _textEnabled, _tokenText, _textGranted, _textRefused;
    private string? _watchedText;
    // The channel the card wants to follow, kept apart from the subscription itself: after a quiet reconnect (new pipe,
    // new AUTHENTICATE) it is subscribed again, so new messages keep arriving.
    private string? _wantedText;
    private static readonly string[] TextEvents = ["MESSAGE_CREATE", "MESSAGE_UPDATE", "MESSAGE_DELETE"];
    /// <summary>A message in the watched text channel was created, changed or deleted (event name, compact message).</summary>
    public event Action<string, JsonNode>? TextChanged;
    /// <summary>Discord reported a notification for the signed-in user (mention, direct message): a key per source
    /// (channel), title and text. Several mentions from the same channel in a row come as one notice with a count
    /// (see <see cref="MentionGroups"/>), so a busy channel does not flood the notification list.</summary>
    public event Action<string, string, string>? Mentioned;
    private readonly MentionGroups _mentions = new();

    /// <summary>Text channels on or off; a change signs in again with the matching scopes.</summary>
    public bool TextEnabled
    {
        get => _textEnabled;
        set
        {
            if (_textEnabled == value) return;
            _textEnabled = value; _textRefused = false;
            _pipe?.Dispose(); _pipe = null; _retry = default; _refusals = 0;
        }
    }

    private object TextState() => new { enabled = _textEnabled, granted = _textGranted, refused = _textRefused, watching = _watchedText };

    private Task<HttpResponseMessage> TokenRequestAsync(string id, string secret, bool text) =>
        _http.PostAsync("https://discord.com/api/oauth2/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = id, ["client_secret"] = secret, ["grant_type"] = "client_credentials",
            ["scope"] = text ? "rpc rpc.voice.read rpc.voice.write messages.read rpc.notifications.read" : "rpc rpc.voice.read rpc.voice.write",
        }));

    /// <summary>Text and announcement channels of a server, in Discord's order.</summary>
    internal static JsonNode TextChannels(JsonNode? data)
    {
        var result = new JsonArray();
        foreach (var channel in data?["channels"]?.AsArray() ?? [])
        {
            var type = channel?["type"]?.GetValue<int>() ?? -1;
            if (type is not (0 or 5)) continue;
            result.Add(JsonOptions.Node(new { id = channel!["id"]?.GetValue<string>(), name = channel["name"]?.GetValue<string>(), type }));
        }
        return new JsonObject { ["channels"] = result };
    }

    private async Task<object> MessagesAsync(string channel)
    {
        if (!_textGranted) throw new InvalidDataException(_textRefused ? "Discord erlaubt dieser Anwendung keine Textkanäle (Bereich messages.read)." : "Textkanäle sind in EmberDeck ausgeschaltet (Einstellungen → Integrationen → Discord-Textkanäle).");
        var data = await RequestAsync("GET_CHANNEL", new { channel_id = channel });
        var self = _user?["id"]?.GetValue<string>();
        var missing = new List<string>();
        var messages = new JsonArray();
        foreach (var message in (data?["messages"]?.AsArray() ?? []).TakeLast(50))
        {
            var compact = await CompactAsync(message, self, missing);
            if (compact != null) messages.Add(compact);
        }
        if (missing.Count > 0 && !_avatarFetching) { _avatarFetching = true; _ = FetchAvatarsAsync(missing); }
        return new JsonObject { ["id"] = channel, ["name"] = data?["name"]?.GetValue<string>(), ["guildId"] = data?["guild_id"]?.GetValue<string>(), ["messages"] = messages };
    }

    /// <summary>Follows one text channel (new, changed and deleted messages); null stops following.</summary>
    private async Task<object> WatchTextAsync(string? channel)
    {
        _wantedText = channel;
        if (channel == _watchedText) return TextState();
        if (_watchedText != null)
            foreach (var evt in TextEvents)
                try { await RequestAsync("UNSUBSCRIBE", new { channel_id = _watchedText }, evt); }
                catch (InvalidDataException) { /* Discord refused (channel gone, never subscribed): nothing left to undo */ }
        _watchedText = null;
        if (channel != null && _textGranted)
        {
            try { foreach (var evt in TextEvents) await RequestAsync("SUBSCRIBE", new { channel_id = channel }, evt); _watchedText = channel; }
            catch (InvalidDataException ex) { Log.Error("discord-text-subscribe", ex); throw new InvalidDataException("Discord liefert für diesen Kanal keine neuen Nachrichten."); }
        }
        return TextState();
    }

    /// <summary>After a reconnect: follow the wanted channel again (the old subscription ended with the old pipe).</summary>
    private async Task ResubscribeTextAsync()
    {
        if (_wantedText is not { } wanted || !_textGranted) return;
        try { await WatchTextAsync(wanted); }
        catch (InvalidDataException ex) { Log.Error("discord-text-resubscribe", ex); }
    }

    private void OnTextEvent(string evt, JsonNode? data)
    {
        var channel = data?["channel_id"]?.GetValue<string>();
        if (channel == null || channel != _watchedText) return;
        _ = Task.Run(async () =>
        {
            try
            {
                var missing = new List<string>();
                var message = await CompactAsync(data?["message"], _user?["id"]?.GetValue<string>(), missing);
                if (message == null) return;
                message["channelId"] = channel;
                TextChanged?.Invoke(evt, message);
                if (missing.Count > 0 && !_avatarFetching) { _avatarFetching = true; await FetchAvatarsAsync(missing); }
            }
            catch (Exception ex) when (ex is InvalidOperationException or FormatException or IOException) { Log.Error("discord-text-event", ex); }
        });
    }

    private void OnMention(JsonNode? data)
    {
        var title = Plain(data?["title"]?.GetValue<string>(), 120) ?? "Discord";
        var body = Plain(data?["body"]?.GetValue<string>(), 300) ?? "";
        var channel = data?["channel_id"] is JsonValue id && id.TryGetValue<string>(out var text) && text.Length is > 0 and <= 24 && text.All(char.IsAsciiDigit) ? text : null;
        var (key, message) = _mentions.Next(channel ?? title, body, DateTimeOffset.UtcNow);
        Mentioned?.Invoke(key, title, message);
    }

    /// <summary>A message as plain text with author, time and whether it mentions the signed-in user; mentions of users
    /// appear as @name. Attachments and embeds are only counted (not shown).</summary>
    private async Task<JsonNode?> CompactAsync(JsonNode? message, string? self, List<string> missingAvatars)
    {
        var id = message?["id"]?.GetValue<string>();
        if (id == null) return null;
        var author = message!["author"];
        string? avatar = null;
        string? authorId = author?["id"]?.GetValue<string>(), hash = author?["avatar"]?.GetValue<string>();
        if (authorId != null && hash != null && authorId.All(char.IsAsciiDigit) && AvatarHash().IsMatch(hash))
        {
            var url = $"https://cdn.discordapp.com/avatars/{authorId}/{hash}.png";
            if (IconKey(url) is { } key) { avatar = await CachedIconAsync(key); if (avatar == null && !_iconCache.ContainsKey(key)) missingAvatars.Add(url); }
        }
        var content = message["content"]?.GetValue<string>() ?? "";
        foreach (var mention in message["mentions"]?.AsArray() ?? [])
            if (mention?["id"]?.GetValue<string>() is { } mid)
                content = content.Replace($"<@{mid}>", "@" + (mention["global_name"]?.GetValue<string>() ?? mention["username"]?.GetValue<string>() ?? "?")).Replace($"<@!{mid}>", "@" + (mention["username"]?.GetValue<string>() ?? "?"));
        content = CustomEmoji().Replace(content, ":$1:");
        var mentioned = message["mention_everyone"]?.GetValue<bool>() == true || (self != null && (message["mentions"]?.AsArray().Any(m => m?["id"]?.GetValue<string>() == self) ?? false));
        return JsonOptions.Node(new
        {
            id, author = message["nick"]?.GetValue<string>() ?? author?["global_name"]?.GetValue<string>() ?? author?["username"]?.GetValue<string>() ?? "?", authorId, avatarData = avatar,
            content = Plain(content, 1000), time = message["timestamp"]?.GetValue<string>() is { } ts && DateTimeOffset.TryParse(ts, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal, out var at) ? at.ToUnixTimeMilliseconds() : (long?)null,
            mentioned, attachments = message["attachments"]?.AsArray().Count ?? 0, embeds = message["embeds"]?.AsArray().Count ?? 0, edited = message["edited_timestamp"] != null,
        });
    }

    private static string? Plain(string? text, int max)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        text = text.Replace('\r', ' ').Trim();
        return text.Length <= max ? text : text[..(max - 1)] + "…";
    }

    [GeneratedRegex("<a?:(\\w{1,32}):\\d{1,20}>")] private static partial Regex CustomEmoji();
}

/// <summary>Groups Discord mentions per source: a mention within 30 minutes of the previous one from the same channel
/// replaces that notice and counts up ("3 Erwähnungen – zuletzt: …"); after a quiet half hour it starts at one again.</summary>
public sealed class MentionGroups
{
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(30);
    private readonly Dictionary<string, (int Count, DateTimeOffset Last)> _groups = [];

    /// <returns>The key of the notice for this source (stable while it counts) and the text to show.</returns>
    public (string Key, string Message) Next(string source, string body, DateTimeOffset now)
    {
        lock (_groups)
        {
            var count = _groups.TryGetValue(source, out var group) && now - group.Last < Window ? group.Count + 1 : 1;
            _groups[source] = (count, now);
            if (_groups.Count > 200) foreach (var old in _groups.Where(g => now - g.Value.Last >= Window).Select(g => g.Key).ToList()) _groups.Remove(old);
            var key = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(source)))[..12];
            return (key, count == 1 ? body : $"{count} Erwähnungen – zuletzt: {body}");
        }
    }
}

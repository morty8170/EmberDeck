using System.Collections.Concurrent;

namespace EmberDeck.Services;

// Who sits in a voice channel this account is not in ("discord.members"), for the favourites of a page that shows them. Discord's
// local interface answers GET_CHANNEL with the "voice_states" of a voice channel, in the form it gives those of the account's own
// call; there is no other question and no subscription. Asked rarely: only while something shows Discord (demand "discord"), one
// answer serves everybody for a few seconds, what Discord refuses waits longer, and a lost connection is left to whoever shows
// Discord (ReadAsync). Names leave the memory after a minute or two (ForgetAsync) and never reach the log.
public sealed partial class DiscordConnection
{
    /// <summary>Channels of one question, and people named per channel (their number is always the whole one).</summary>
    internal const int MaxMemberChannels = 12, MaxMembers = 25;
    /// <summary>How long an answer counts as new; how long it still stands in for one that cannot be had now; how long a channel
    /// Discord does not tell about is left alone; how long nothing is asked after Discord did not answer.</summary>
    internal static readonly TimeSpan MembersFresh = TimeSpan.FromSeconds(5), MembersKept = TimeSpan.FromSeconds(60), MembersRefused = TimeSpan.FromMinutes(2), MembersPause = TimeSpan.FromSeconds(30);
    /// <summary>Discord's kinds of channels people sit in: a voice channel, a stage.</summary>
    private const int VoiceType = 2, StageType = 13;

    /// <summary>The last answer per channel; People null: Discord does not tell. Pictures: they were looked for.</summary>
    private readonly ConcurrentDictionary<string, (JsonObject? People, DateTimeOffset At, bool Pictures)> _sitting = new(StringComparer.Ordinal);
    /// <summary>One question at a time: whoever asks meanwhile finds the answer here.</summary>
    private readonly SemaphoreSlim _membersGate = new(1, 1);
    private DateTimeOffset _membersPause;

    /// <summary>The channels a command names ("ids"): Discord ids, each once, at most <see cref="MaxMemberChannels"/>.</summary>
    internal static string[] MemberChannels(JsonNode args)
    {
        if (args is not JsonObject fields || fields["ids"] is not JsonArray { Count: <= MaxMemberChannels } ids) throw Arg.Invalid("ids");
        return [.. ids.Select(id => id is JsonValue value && value.TryGetValue<string>(out _) ? Snowflake(value) : throw Arg.Invalid("ids")).Distinct(StringComparer.Ordinal)];
    }

    /// <summary>"discord.members": per channel how many are there and the people (id, name, whether they are muted or deafened and their
    /// picture as in the call), or null where Discord does not tell.</summary>
    /// <param name="shown">Something shows Discord right now. Without it only what is known already is told.</param>
    /// <param name="pictures">False leaves out the pictures, for whoever has them already.</param>
    public async Task<JsonObject> MembersAsync(IReadOnlyList<string> channels, bool shown, bool pictures = true)
    {
        await _membersGate.WaitAsync();
        try
        {
            var answer = new JsonObject();
            foreach (var id in channels)
            {
                var people = (await SittingAsync(id, shown, pictures))?.DeepClone() as JsonObject;
                if (!pictures) foreach (var person in people?["people"] as JsonArray ?? []) (person as JsonObject)?.Remove("avatarData");
                answer[id] = people;
            }
            if (!_sitting.IsEmpty && Interlocked.Exchange(ref _forgetting, 1) == 0) ForgetAsync().Forget("discord-members");
            return new JsonObject { ["channels"] = answer };
        }
        finally { _membersGate.Release(); }
    }

    private int _forgetting;
    /// <summary>Names leave the memory by themselves, also when nobody asks any more.</summary>
    private async Task ForgetAsync()
    {
        do
        {
            do await Task.Delay(MembersKept).ConfigureAwait(false); while (!ForgetOld());
            Interlocked.Exchange(ref _forgetting, 0);
        }
        // An answer that came in between is not left behind.
        while (!_sitting.IsEmpty && Interlocked.Exchange(ref _forgetting, 1) == 0);
    }
    /// <summary>Takes away what is too old to be told; true when nothing is left.</summary>
    internal bool ForgetOld()
    {
        var now = Clock();
        foreach (var (id, known) in _sitting) if (now - known.At >= (known.People == null ? MembersRefused : MembersKept)) _sitting.TryRemove(id, out _);
        return _sitting.IsEmpty;
    }

    private async Task<JsonObject?> SittingAsync(string id, bool shown, bool pictures)
    {
        // The call this account is in: Discord reports its changes, so the state has it already.
        if (_state["voice"] is JsonObject call && Word(call["id"]) == id && call["voice_states"] is JsonArray) return People(call);
        var now = Clock();
        var known = _sitting.TryGetValue(id, out var found) ? found : default;
        // An answer made without pictures is none for somebody who wants them.
        if (known.At != default && now - known.At < (known.People == null ? MembersRefused : known.Pictures || !pictures ? MembersFresh : TimeSpan.Zero)) return known.People;
        var last = known.At != default && now - known.At < MembersKept ? known.People : null;
        if (!shown || !Connected || now < _membersPause) return last;
        try
        {
            var channel = await AskAsync("GET_CHANNEL", new { channel_id = id }, async data =>
            {
                // The rest of the channel (its topic, its messages) is dropped here.
                if (data is not JsonObject told || told["voice_states"] is not JsonArray states || told["type"] is JsonValue type && !(type.TryGetValue<int>(out var kind) && kind is VoiceType or StageType)) return null;
                var part = new JsonObject { ["count"] = states.Count, ["voice_states"] = new JsonArray([.. states.Take(MaxMembers).Select(state => state?.DeepClone())]) };
                if (pictures) await AddAvatarsAsync(part, large: false);
                return People(part);
            });
            _sitting[id] = (channel, now, pictures);
            return channel;
        }
        // Refused: a channel this account may not see, or one that is gone.
        catch (InvalidDataException) { _sitting[id] = (null, now, pictures); return null; }
        catch (Exception ex) when (ex is IOException or TimeoutException or OperationCanceledException or ObjectDisposedException)
        {
            Log.Swallow("discord-members", ex);
            _membersPause = now + MembersPause;
            return last;
        }
    }

    /// <summary>One question over the connection that is there, never making one; the gate is free again between two of them, so a
    /// tap of the person waits for one at most.</summary>
    private async Task<T> AskAsync<T>(string command, object args, Func<JsonNode?, Task<T>> read)
    {
        await _gate.WaitAsync();
        try { return Connected ? await read(await RequestAsync(command, args)) : throw new IOException("Discord ist nicht verbunden."); }
        finally { _gate.Release(); }
    }
    /// <summary>The check by hand (DiscordMembersCheck): Discord's answer as it is.</summary>
    internal Task<JsonNode?> AskAsync(string command, object args) => AskAsync(command, args, Task.FromResult);

    private static string? Word(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > 0 ? text : null;

    private static JsonObject People(JsonObject channel)
    {
        var states = channel["voice_states"] as JsonArray ?? [];
        var people = new JsonArray();
        foreach (var state in states.OfType<JsonObject>().Take(MaxMembers))
        {
            if (state["user"] is not JsonObject user || Word(user["id"]) is not { Length: <= 20 } id || !id.All(char.IsAsciiDigit)) continue;
            var voice = state["voice_state"] as JsonObject;
            bool Is(params string[] fields) => fields.Any(field => voice?[field] is JsonValue value && value.TryGetValue<bool>(out var on) && on);
            var deaf = Is("deaf", "self_deaf");
            var person = new JsonObject
            {
                ["id"] = id, ["name"] = Word(state["nick"]) ?? Word(user["global_name"]) ?? Word(user["username"]) ?? "?",
                // As the call shows it: who hears nothing is not heard either.
                ["mute"] = deaf || Is("mute", "self_mute", "suppress"), ["deaf"] = deaf,
            };
            if (Word(user["avatarData"]) is { } picture) person["avatarData"] = picture;
            people.Add(person);
        }
        return new JsonObject { ["count"] = channel["count"]?.DeepClone() ?? states.Count, ["people"] = people };
    }
}

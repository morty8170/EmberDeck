namespace EmberDeck.Services;

// Volume controls for Discord voice: own microphone (input), own speakers (output) and the local volume or mute of one
// member. All of them are covered by the rpc.voice.write scope the connection already asks for; nothing new is requested.
// The member settings are local to this Discord client (nobody else hears a difference).
public sealed partial class DiscordConnection
{
    /// <summary>Voice actions the panel may send; anything else goes through the normal action list.</summary>
    internal static bool IsVoiceSetting(string? action) => action is "inputVolume" or "outputVolume" or "userVolume" or "userMute";

    /// <summary>The RPC command and its arguments for a volume action, after checking every value: numbers must be finite and
    /// inside Discord's documented range (input 0-100, output and members 0-200), member ids must be snowflakes, mute must be
    /// true or false. Empty or wrong values are refused, never replaced by 0. Key: what "newest wins" groups by.</summary>
    internal static (string Command, JsonObject Args, string Key) VoiceSettingRequest(JsonNode args)
    {
        var action = args["action"]?.GetValue<string>();
        switch (action)
        {
            case "inputVolume":
                return ("SET_VOICE_SETTINGS", new JsonObject { ["input"] = new JsonObject { ["volume"] = Volume(args["value"], 100) } }, "input");
            case "outputVolume":
                return ("SET_VOICE_SETTINGS", new JsonObject { ["output"] = new JsonObject { ["volume"] = Volume(args["value"], 200) } }, "output");
            case "userVolume":
                {
                    var user = Snowflake(args["id"]);
                    return ("SET_USER_VOICE_SETTINGS", new JsonObject { ["user_id"] = user, ["volume"] = Volume(args["value"], 200) }, "volume:" + user);
                }
            case "userMute":
                {
                    var user = Snowflake(args["id"]);
                    if (args["mute"] is not JsonValue mute || !mute.TryGetValue<bool>(out var muted)) throw new InvalidDataException("Ungültiger Stumm-Wert.");
                    return ("SET_USER_VOICE_SETTINGS", new JsonObject { ["user_id"] = user, ["mute"] = muted }, "mute:" + user);
                }
            default: throw new InvalidDataException("Unbekannte Discord-Aktion.");
        }
    }

    private static int Volume(JsonNode? value, int max)
    {
        // Read through the JSON text, so parsed bridge values and values built in code are treated alike.
        if (value is not JsonValue number || number.GetValueKind() != JsonValueKind.Number
            || !double.TryParse(number.ToJsonString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var volume)
            || !double.IsFinite(volume) || volume < 0 || volume > max)
            throw new InvalidDataException($"Lautstärke muss zwischen 0 und {max} liegen.");
        return (int)Math.Round(volume);
    }

    // A slider sends many values while it moves. Each call takes a ticket per key before it waits for the connection; when
    // its turn comes and a newer value for the same key is already waiting, it is skipped, so only the newest reaches Discord.
    private readonly LatestWins _voiceTickets = new();

    private async Task<object?> VoiceSettingAsync(JsonNode args)
    {
        var (command, payload, key) = VoiceSettingRequest(args);
        var ticket = _voiceTickets.Take(key);
        await _gate.WaitAsync();
        try
        {
            if (!_voiceTickets.IsNewest(key, ticket)) return new JsonObject { ["skipped"] = true };
            await EnsureConnectedAsync();
            return await RequestAsync(command, payload);
        }
        finally { _gate.Release(); }
    }
}

/// <summary>Numbered tickets per key: only the most recently taken ticket of a key counts as newest.</summary>
internal sealed class LatestWins
{
    private readonly Dictionary<string, long> _newest = [];
    private readonly Lock _lock = new();
    private long _next;

    public long Take(string key)
    {
        lock (_lock)
        {
            if (_newest.Count > 200) _newest.Clear(); // one entry per member; never grows without bound
            return _newest[key] = ++_next;
        }
    }

    public bool IsNewest(string key, long ticket)
    {
        lock (_lock) return !_newest.TryGetValue(key, out var newest) || newest == ticket;
    }
}

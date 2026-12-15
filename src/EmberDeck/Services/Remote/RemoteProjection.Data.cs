using System.Collections.Frozen;
using System.Globalization;

namespace EmberDeck.Services.Remote;

// What notifications, Steam friends and the AI usage limits look like on a phone or tablet (Android app plan, lane L8c;
// RemoteCommands.Data.cs sends them, RemoteFieldPolicy.Data.cs names the widget fields). Like the rest of the projection
// an allowlist: known fields of the expected kind only, a fixed vocabulary for everything that is not a text a person or
// a third party wrote, ids that name something on the PC only as handles of the session. Texts a person or a third party
// chose (notification texts, friends' names, their games) leave the PC only with their data area; pictures of
// notifications never.
public static partial class RemoteProjection
{
    /// <summary>Handle kind of a notification's id: EmberDeck builds it from what it is about (a battery device, a Home
    /// Assistant entity, a Codex session …), so a device gets it only as a handle of its session.</summary>
    public const string NotificationHandle = "notification";

    /// <summary>The sources EmberDeck's notifications come from (NotificationCenter callers and
    /// NotificationCenter.FromInterface): a fixed vocabulary; any other source is sent as none.</summary>
    public static readonly FrozenSet<string> NotificationSources = new[]
    {
        "EmberDeck", "Windows", "Hardware", "Medien", "Discord", "Home Assistant", "Codex", "Claude Code", "Timer", "Kurse",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>At most this many notifications, the newest first (the card shows three).</summary>
    internal const int MaxNotifications = 20;
    internal const int MaxNotificationTitle = 120, MaxNotificationMessage = 300;

    /// <summary>The notification centre's list (NotificationCenter.Read, newest first) as a device gets it with the data
    /// area "Mitteilungen": id as a handle, source and priority from a fixed vocabulary, title and text as host texts
    /// (<see cref="RemoteFieldPolicy.SafeText"/>: one with a path, an address or a token stays on the PC), the time and
    /// whether it was read. Nothing else – no pictures, icons or actions. Garbage gives no entry.</summary>
    public static JsonArray Notifications(JsonNode? list, RemoteHandles handles)
    {
        ArgumentNullException.ThrowIfNull(handles);
        var output = new JsonArray();
        foreach (var item in (list as JsonArray ?? []).OfType<JsonObject>())
        {
            if (output.Count == MaxNotifications) break;
            if (Str(item["id"]) is not { Length: > 0 and <= 512 } id || Str(item["title"]) is not { } title) continue;
            output.Add(new JsonObject
            {
                ["id"] = handles.Handle(NotificationHandle, id),
                ["source"] = Str(item["source"]) is { } source && NotificationSources.Contains(source) ? source : null,
                ["title"] = RemoteFieldPolicy.SafeText(Clip(title, MaxNotificationTitle)),
                ["message"] = Str(item["message"]) is { Length: > 0 } message ? RemoteFieldPolicy.SafeText(Clip(message, MaxNotificationMessage)) : null,
                ["priority"] = Str(item["priority"]) == "high" ? "high" : "normal",
                ["time"] = Time(item["time"]),
                ["read"] = item["read"] is JsonValue read && read.TryGetValue<bool>(out var seen) && seen,
            });
        }
        return output;
    }

    /// <summary>Steam's own words for a friend's state (SteamService.State); any other is "offline".</summary>
    public static readonly FrozenSet<string> FriendStates = new[] { "online", "busy", "away", "snooze", "offline" }.ToFrozenSet(StringComparer.Ordinal);
    internal const int MaxFriends = 500, MaxFriendName = 64, MaxFriendGame = 80;
    /// <summary>The host's small copy of a friend's Steam avatar (64 px, SafeHttp.ThumbnailAsync) stays far below this.</summary>
    internal const int MaxFriendAvatar = 100_000;

    /// <summary>The Steam friends list (SteamService.FriendsAsync) as a device gets it with the data area "Steam-Freunde":
    /// whether it is ready, why not (a host text), when it was read and whether it is old or incomplete; per friend the
    /// SteamID64 (only a valid one: the device opens Steam's profile or chat with it through "steam.open"), the name and
    /// game Steam shows, the state from Steam's own list, when the friend was last online, whether the profile is public
    /// and the host's small copy of the avatar (a data picture; never an address). Nothing else of the Steam profile.</summary>
    public static JsonObject Friends(JsonNode? answer)
    {
        var source = answer as JsonObject;
        var friends = new JsonArray();
        foreach (var friend in (source?["friends"] as JsonArray ?? []).OfType<JsonObject>())
        {
            if (friends.Count == MaxFriends) break;
            if (Str(friend["id"]) is not { } id || !SteamFriendId(id) || Str(friend["name"]) is not { Length: > 0 } name) continue;
            friends.Add(new JsonObject
            {
                ["id"] = id,
                ["name"] = Clip(name, MaxFriendName),
                ["state"] = Str(friend["state"]) is { } state && FriendStates.Contains(state) ? state : "offline",
                ["game"] = Str(friend["game"]) is { Length: > 0 } game ? Clip(game, MaxFriendGame) : null,
                ["gameId"] = Str(friend["gameId"]) is { Length: > 0 and <= 20 } gameId && gameId.All(char.IsAsciiDigit) ? gameId : null,
                ["lastOnline"] = WholeNumber(friend["lastOnline"]),
                ["visible"] = friend["visible"] is JsonValue visible && visible.TryGetValue<bool>(out var shown) && shown,
                ["avatar"] = DataImage(Str(friend["avatar"]), MaxFriendAvatar),
            });
        }
        return new JsonObject
        {
            ["ready"] = source?["ready"] is JsonValue ready && ready.TryGetValue<bool>(out var isReady) && isReady,
            ["error"] = Text(source?["error"]),
            ["friends"] = friends,
            ["at"] = WholeNumber(source?["at"]),
            ["stale"] = Text(source?["stale"]),
            ["partial"] = source?["partial"] is JsonValue partial && partial.TryGetValue<bool>(out var isPartial) && isPartial,
        };
    }

    /// <summary>A SteamID64 as SteamService accepts it: 17 digits beginning with 7656.</summary>
    internal static bool SteamFriendId(string id) => id.Length == 17 && id.StartsWith("7656", StringComparison.Ordinal) && id.All(char.IsAsciiDigit);

    /// <summary>The widget field "friendFavorites" (data area "Steam-Freunde"): its SteamID64s only.</summary>
    private static JsonArray? FriendIds(JsonNode value) => Strings(value, item => Str(item) is { } id && SteamFriendId(id) ? id : null);

    /// <summary>The usage limits of an agent (data area "KI-Agenten", with its status and counts; the core's projection of
    /// "codex" and "claude" calls this): the two windows Codex and Claude Code report ("rateLimits.primary" and
    /// ".secondary") as used percent, length in minutes and reset time, and when they were read ("limitsAt"). Never the
    /// plan, credits, account or anything else of the agent's answer; a window that is not a number is no data.</summary>
    private static void AgentLimits(JsonObject agent, JsonObject source)
    {
        Put(agent, source, "limits", limits => limits is JsonObject l
            ? new JsonObject { ["rateLimits"] = l["rateLimits"] is JsonObject rate ? new JsonObject { ["primary"] = RateWindow(rate["primary"]), ["secondary"] = RateWindow(rate["secondary"]) } : null }
            : null);
        Put(agent, source, "limitsAt", at => Time(at));
    }

    private static JsonObject? RateWindow(JsonNode? node) =>
        node is JsonObject window && FiniteNumber(window["usedPercent"]) is { } used
            ? new JsonObject { ["usedPercent"] = used, ["windowDurationMins"] = FiniteNumber(window["windowDurationMins"]), ["resetsAt"] = FiniteNumber(window["resetsAt"]) }
            : null;

    /// <summary>A finite JSON number, else null.</summary>
    private static double? FiniteNumber(JsonNode? node) =>
        node is JsonValue value && value.GetValueKind() == JsonValueKind.Number && value.TryGetValue<double>(out var number) && double.IsFinite(number) ? number : null;

    /// <summary>A whole JSON number (milliseconds, seconds), else null.</summary>
    private static long? WholeNumber(JsonNode? node) => node is JsonValue value && value.TryGetValue<long>(out var number) ? number : null;

    /// <summary>A point in time as the host writes it (ISO 8601), again in the round-trip form; anything else is null.</summary>
    private static string? Time(JsonNode? node) =>
        Str(node) is { Length: <= 40 } text && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var time)
            ? time.ToString("O", CultureInfo.InvariantCulture) : null;

    /// <summary>At most <paramref name="max"/> characters, the last one an ellipsis when cut.</summary>
    private static string Clip(string text, int max) => text.Length <= max ? text : text[..(max - 1)] + "…";
}

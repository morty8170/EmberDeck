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

    /// <summary>The sources of EmberDeck's notifications a device may get, each with the data area its content belongs to
    /// besides "Mitteilungen" (review L8c): batteries, drives and sensors with System, the sleep timer with Media, Home
    /// Assistant with its area, the agents with Agents, Discord with its voice area, price alerts with none (the markets
    /// widget goes to every device). Windows' own notices (its protection, the panel's monitor), EmberDeck's own, the
    /// kitchen timer's and every other source stay on the PC.</summary>
    public static readonly FrozenDictionary<string, RemoteScopes> NotificationSources = new Dictionary<string, RemoteScopes>
    {
        ["Hardware"] = RemoteScopes.System,
        ["Medien"] = RemoteScopes.Media,
        ["Home Assistant"] = RemoteScopes.HomeAssistant,
        ["Codex"] = RemoteScopes.Agents,
        ["Claude Code"] = RemoteScopes.Agents,
        ["Discord"] = RemoteScopes.DiscordVoice,
        ["Kurse"] = RemoteScopes.None,
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>The fixed headlines of the agents' notifications (CodexAdapter, ClaudeTelemetry). Any other headline (Claude's
    /// own notification title) is sent as "Claude-Mitteilung" or "Codex-Mitteilung"; an agent's text never (a task's title, a
    /// question, a folder, an error), except the fixed sentence of a reached limit.</summary>
    private static readonly FrozenSet<string> AgentTitles = new[]
    {
        "Aufgabe beendet", "Nicht unterstützte Codex-Anfrage abgelehnt", "5-Stunden-Limit erreicht", "Wochenlimit erreicht",
        "Claude hat eine Rückfrage", "Claude wartet auf Freigabe", "Claude wartet auf dich", "Claude-Antwort beendet", "Claude-Fehler",
        "Claude-Mitteilung",
    }.ToFrozenSet(StringComparer.Ordinal);
    private const string LimitMessage = "Claude meldet 100 % Nutzung. Resetzeit im KI-Center.";

    /// <summary>A battery device's kind as the batteries card names it (SystemWidgets.tsx typeLabel), never its name (R46).</summary>
    private static string BatteryKind(string? type) => type switch
    {
        "mouse" => "Maus", "keyboard" => "Tastatur", "headset" => "Headset", "controller" => "Controller", "speaker" => "Lautsprecher",
        "phone" => "Telefon", _ => "Gerät",
    };

    /// <summary>At most this many notifications, the newest first (the card shows three).</summary>
    internal const int MaxNotifications = 20;
    internal const int MaxNotificationTitle = 120, MaxNotificationMessage = 300;

    /// <summary>The notification centre's list (NotificationCenter.Read, newest first) as a device gets it with the data
    /// area "Mitteilungen": only notifications whose source is in <see cref="NotificationSources"/> and whose own data area
    /// the device also holds; id as a handle; title and text as host texts, checked whole
    /// (<see cref="RemoteFieldPolicy.SafeText"/>: one with a path, an address or a token stays on the PC) and then cut; per
    /// source what the other data areas also withhold: a battery by its kind, a Home Assistant entity only when the device's
    /// dashboard shows it, a price alert only when the device's dashboard has a markets widget, an agent's notice with its
    /// fixed headline only, a Discord mention without the text channel's words. Priority, time and whether it was read.
    /// Nothing else – no pictures, icons or actions. Garbage gives no entry.</summary>
    /// <param name="batteryType">The kind of a battery device by its id (the host's "batteries" state); null: unknown.</param>
    /// <param name="haEntities">The Home Assistant entities on the device's dashboard; null: none.</param>
    /// <param name="widgetKinds">The widget kinds on the device's dashboard (price alerts need "markets"); null: none.</param>
    public static JsonArray Notifications(JsonNode? list, RemoteHandles handles, RemoteScopes scopes, Func<string, string?>? batteryType = null,
        IReadOnlySet<string>? haEntities = null, IReadOnlySet<string>? widgetKinds = null)
    {
        ArgumentNullException.ThrowIfNull(handles);
        var output = new JsonArray();
        foreach (var item in (list as JsonArray ?? []).OfType<JsonObject>())
        {
            if (output.Count == MaxNotifications) break;
            if (Str(item["id"]) is not { Length: > 0 and <= 512 } id || Str(item["title"]) is not { } title) continue;
            if (Str(item["source"]) is not { } source || !NotificationSources.TryGetValue(source, out var needed) || !RemoteFieldPolicy.Granted(scopes, needed)) continue;
            var message = Str(item["message"]);
            switch (source)
            {
                case "Hardware" when id.StartsWith("battery:", StringComparison.Ordinal):
                    var device = id["battery:".Length..] is var rest && rest.LastIndexOf(':') is var cut and > 0 ? rest[..cut] : rest;
                    title = "Akku fast leer: " + BatteryKind(batteryType?.Invoke(device));
                    break;
                case "Home Assistant" when id.StartsWith("ha:", StringComparison.Ordinal):
                    var end = id.IndexOf(':', 3);
                    if (end < 0 || haEntities?.Contains(id[3..end]) != true) continue;
                    break;
                case "Codex" or "Claude Code":
                    if (!AgentTitles.Contains(title)) title = source == "Claude Code" ? "Claude-Mitteilung" : "Codex-Mitteilung";
                    message = message == LimitMessage ? message : null;
                    break;
                case "Discord":
                    (title, message) = ("Neue Erwähnung in Discord", null);
                    break;
                // The markets widget's alerts: only for a device whose dashboard shows prices (re-review L8c, 2).
                case "Kurse" when widgetKinds?.Contains("markets") != true:
                    continue;
            }
            output.Add(new JsonObject
            {
                ["id"] = handles.Handle(NotificationHandle, id),
                ["source"] = source,
                ["title"] = RemoteFieldPolicy.SafeText(title) is { } safeTitle ? Clip(safeTitle, MaxNotificationTitle) : null,
                ["message"] = message is { Length: > 0 } && RemoteFieldPolicy.SafeText(message) is { } safeMessage ? Clip(safeMessage, MaxNotificationMessage) : null,
                ["priority"] = Str(item["priority"]) == "high" ? "high" : "normal",
                ["time"] = Time(item["time"]),
                ["read"] = item["read"] is JsonValue read && read.TryGetValue<bool>(out var seen) && seen,
            });
        }
        return output;
    }

    /// <summary>Whether the projection's last line (<see cref="Scrub"/>, run on every answer as well) would remove or
    /// rewrite this text on its way to a device: a file: address, an address of the dashboard's own hosts. A request whose
    /// text a device would not see as it is may not be allowed from there (RemoteApprovals).</summary>
    internal static bool Rewritten(string value) =>
        !ReferenceEquals(Clean(value, new Ctx(RemoteScopes.All, new RemoteHandles(), "/m/probe", null)), value);

    /// <summary>The kind of each battery device by its id, from the host's state ("batteries.devices[].type").</summary>
    internal static Func<string, string?> BatteryTypes(JsonObject? state)
    {
        var types = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var device in ((state?["batteries"] as JsonObject)?["devices"] as JsonArray ?? []).OfType<JsonObject>())
            if (Str(device["id"]) is { } id && Str(device["type"]) is { } type) types[id] = type;
        return id => types.GetValueOrDefault(id);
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
    /// plan, credits, account or anything else of the agent's answer. A window with a length but no number keeps its place
    /// without a value, as on the PC; anything else that is not a number is no data.</summary>
    private static void AgentLimits(JsonObject agent, JsonObject source)
    {
        Put(agent, source, "limits", limits => limits is JsonObject l
            ? new JsonObject { ["rateLimits"] = l["rateLimits"] is JsonObject rate ? new JsonObject { ["primary"] = RateWindow(rate["primary"]), ["secondary"] = RateWindow(rate["secondary"]) } : null }
            : null);
        Put(agent, source, "limitsAt", at => Time(at));
    }

    private static readonly FrozenSet<string> ActivityAgents = new[] { "codex", "claude" }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> ActivityStates = new[] { "working", "waiting" }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> ActivityEnds = new[] { "done", "failed", "stopped", "lost" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>"agents.activity" for a device (data area "KI-Agenten"): since when it is known, and per stretch the agent, whether it
    /// worked or waited, from when to when and how it ended, each a time or a word of a fixed list. Never the session: two
    /// tasks at the same time are two stretches, and which is which stays on the PC.</summary>
    public static JsonNode? AgentActivity(JsonNode? answer) => answer is not JsonObject o ? null : new JsonObject
    {
        ["since"] = Time(o["since"]),
        ["spans"] = Each(o["spans"], span =>
        {
            if (span is not JsonObject s || Str(s["agent"]) is not { } agent || !ActivityAgents.Contains(agent)
                || Str(s["state"]) is not { } state || !ActivityStates.Contains(state) || Time(s["from"]) is not { } from) return null;
            var kept = new JsonObject { ["agent"] = agent, ["state"] = state, ["from"] = from, ["to"] = Time(s["to"]) };
            if (Str(s["end"]) is { } end && ActivityEnds.Contains(end)) kept["end"] = end;
            return kept;
        }) ?? [],
    };

    private static JsonObject? RateWindow(JsonNode? node) =>
        node is JsonObject window && (FiniteNumber(window["usedPercent"]), FiniteNumber(window["windowDurationMins"])) is var (used, length) && (used ?? length) != null
            ? new JsonObject { ["usedPercent"] = used, ["windowDurationMins"] = length, ["resetsAt"] = FiniteNumber(window["resetsAt"]) }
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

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

    /// <summary>A point in time as the host writes it (ISO 8601), again in the round-trip form; anything else is null.</summary>
    private static string? Time(JsonNode? node) =>
        Str(node) is { Length: <= 40 } text && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var time)
            ? time.ToString("O", CultureInfo.InvariantCulture) : null;

    /// <summary>At most <paramref name="max"/> characters, the last one an ellipsis when cut.</summary>
    private static string Clip(string text, int max) => text.Length <= max ? text : text[..(max - 1)] + "…";
}

using System.Globalization;

namespace EmberDeck.Services.Report;

/// <summary>
/// Safe reads from the facts of a report (see ProblemRules for their shape). A missing field, another JSON type or a
/// value that does not parse gives null instead of an exception, so a rule over missing facts simply does not match.
/// Works the same for nodes built in memory (JsonValue of an int, a DateTimeOffset …) and for parsed JSON.
/// </summary>
internal static class ReportFacts
{
    /// <summary>The node at a dotted path ("context.crash.powerLoss"), or null.</summary>
    public static JsonNode? At(JsonNode? root, string path)
    {
        var node = root;
        foreach (var part in path.Split('.'))
            if (node is not JsonObject parent || !parent.TryGetPropertyValue(part, out node)) return null;
        return node;
    }

    public static string? Str(JsonNode? root, string path) => Text(At(root, path));
    public static double? Num(JsonNode? root, string path) => Number(At(root, path));
    public static bool? Bool(JsonNode? root, string path) =>
        At(root, path) is JsonValue value ? value.GetValueKind() switch { JsonValueKind.True => true, JsonValueKind.False => false, _ => null } : null;
    /// <summary>True only for a real JSON true (a missing field or "unknown" is not true).</summary>
    public static bool Is(JsonNode? root, string path) => Bool(root, path) == true;
    /// <summary>True only for a real JSON false (a missing field or "unknown" is not false).</summary>
    public static bool IsNot(JsonNode? root, string path) => Bool(root, path) == false;

    public static string? Text(JsonNode? node)
    {
        if (node is not JsonValue value) return null;
        if (value.TryGetValue<string>(out var text)) return text;
        // A DateTimeOffset or Guid built in memory: its JSON form is a string.
        try { return value.GetValueKind() == JsonValueKind.String ? JsonSerializer.Deserialize<string>(value.ToJsonString()) : null; }
        catch (JsonException) { return null; }
    }

    public static double? Number(JsonNode? node) =>
        node is JsonValue value && value.GetValueKind() == JsonValueKind.Number
        && double.TryParse(value.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var number) ? number : null;

    public static DateTimeOffset? Time(JsonNode? node)
    {
        if (node is JsonValue value && value.TryGetValue<DateTimeOffset>(out var time)) return time;
        return Text(node) is { } text && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed) ? parsed : null;
    }

    /// <summary>The objects of an array at a path (other entries are skipped).</summary>
    public static IEnumerable<JsonObject> Objects(JsonNode? root, string path) => At(root, path) is JsonArray array ? array.OfType<JsonObject>() : [];

    /// <summary>The report's own time (createdAt), so rules about "recent" log entries also work on a saved report;
    /// now when it is missing.</summary>
    public static DateTimeOffset Now(JsonNode? facts) => Time(At(facts, "createdAt")) ?? DateTimeOffset.UtcNow;

    /// <summary>How many widgets of this kind the profile has, over all views and pages (profile.layouts.*.widgets).</summary>
    public static int Widgets(JsonNode? facts, string kind)
    {
        var total = 0;
        if (At(facts, "profile.layouts") is JsonObject layouts)
            foreach (var (_, mode) in layouts)
                total += (int)(Number(At(mode, "widgets." + kind)) ?? 0);
        return total;
    }

    /// <summary>Whether the menu bar (profile.dock) shows this entry.</summary>
    public static bool Dock(JsonNode? facts, string id) => At(facts, "profile.dock") is JsonArray dock && dock.Any(item => Text(item) == id);

    /// <summary>Log groups (log.groups: area, type, code, count, first, last) of an area that occurred at least
    /// <paramref name="minimum"/> times and last within <paramref name="window"/> before the report.</summary>
    public static IEnumerable<JsonObject> RecentLog(JsonNode? facts, Func<string, bool> area, TimeSpan window, int minimum = 1)
    {
        var now = Now(facts);
        return Objects(facts, "log.groups").Where(group =>
            Text(group["area"]) is { } name && area(name)
            && (Number(group["count"]) ?? 0) >= minimum
            && Time(group["last"]) is { } last && last <= now + TimeSpan.FromMinutes(5) && now - last <= window);
    }
}

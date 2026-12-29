using System.Text.RegularExpressions;

namespace EmberDeck.Services.Capture;

/// <summary>How many seconds have to be kept, read from the saved profile: the longest clip that a card, a button or a step can
/// ask for. 0: nothing saves clips, so nothing is recorded. Pure, and calm about a profile in an odd shape.</summary>
internal static partial class CaptureNeeds
{
    /// <summary>What a card has before anybody set it up, and what everything without a length of its own saves.</summary>
    public const int Usual = 30;
    // As validCaptureKeys and shownCaptureKeys in src/ui/src/capture/captureGrammar.ts.
    private const int MostKeys = 6, LongestKey = 40;
    private static readonly string[] UsualKeys = ["screen:main", "clip:30"];

    [GeneratedRegex(@"\A(?:screen:(?:main|[0-9a-f]{16})|area|clip:(?:15|30|60|120|300))\z", RegexOptions.CultureInvariant)]
    private static partial Regex KnownKey();
    /// <summary>Whether this version knows the key of a capture card.</summary>
    public static bool IsKey(string? key) => key != null && KnownKey().IsMatch(key);

    /// <summary>The keys a capture card with these settings shows: the known ones, else the usual ones.</summary>
    public static IReadOnlyList<string> Keys(JsonNode? config)
    {
        if ((config as JsonObject)?["captureKeys"] is not JsonArray { Count: >= 1 and <= MostKeys } given) return UsualKeys;
        var keys = given.Select(Text).ToArray();
        // One entry that is none, or the same key twice: the interface does not take such a field, so it does not count here either.
        if (keys.Any(key => key is not { Length: <= LongestKey }) || keys.Distinct(StringComparer.Ordinal).Count() != keys.Length) return UsualKeys;
        var known = keys.OfType<string>().Where(IsKey).ToArray();
        return known.Length > 0 ? known : UsualKeys;
    }

    /// <param name="clipHotkey">The keyboard shortcut of capture.json that saves the last seconds.</param>
    public static int Seconds(JsonNode? profile, string? clipHotkey)
    {
        var most = string.IsNullOrEmpty(clipHotkey) ? 0 : Usual;
        if (profile is not JsonObject saved) return most;
        // Every mode of the PC, and the own pages of phones and tablets. A layout that follows the PC shows the PC's pages;
        // pages left over in it are not in use.
        var pages = Values(saved["layouts"]).Concat(Items(saved["deviceLayouts"]).Where(layout => Text(layout["mode"]) == "custom").Select(layout => layout["pages"])).SelectMany(Items);
        foreach (var widget in pages.SelectMany(page => Items(page["widgets"])))
        {
            if (Text(widget["kind"]) == "capture")
                foreach (var key in Keys(widget["config"]))
                    if (key.StartsWith("clip:", StringComparison.Ordinal)) most = Math.Max(most, int.Parse(key.AsSpan(5), System.Globalization.CultureInfo.InvariantCulture));
            if (SavesClip(widget["config"])) most = Math.Max(most, Usual);
        }
        return SavesClip(saved["shortcuts"]) ? Math.Max(most, Usual) : most;
    }

    /// <summary>Whether anything in there could ask for clips one day, wherever it stands and whether it is in use or not: a file somebody
    /// else made, or what a saved profile holds of one.</summary>
    /// <exception cref="ArgumentException">A field stands there twice.</exception>
    public static bool Anywhere(JsonNode? node) => SavesClip(node) || Cards(node).Any(card => Keys(card["config"]).Any(key => key.StartsWith("clip:", StringComparison.Ordinal)));
    private static IEnumerable<JsonObject> Cards(JsonNode? node) => node switch
    {
        JsonObject o => (Text(o["kind"]) == "capture" ? [o] : Enumerable.Empty<JsonObject>()).Concat(o.SelectMany(field => Cards(field.Value))),
        JsonArray a => a.SelectMany(Cards),
        _ => [],
    };

    /// <summary>A button or a long press with the deck's action, or a shortcut or step that saves the last seconds, at any depth.</summary>
    private static bool SavesClip(JsonNode? node) => node switch
    {
        JsonObject o => (Text(o["kind"]) == "deck" && Text(o["action"]) == "captureClip") || (Text(o["type"]) == "capture" && Text(o["target"]) == "replay") || o.Any(field => SavesClip(field.Value)),
        JsonArray a => a.Any(SavesClip),
        _ => false,
    };

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    private static IEnumerable<JsonObject> Items(JsonNode? node) => (node as JsonArray ?? []).OfType<JsonObject>();
    private static IEnumerable<JsonNode?> Values(JsonNode? node) => (node as JsonObject)?.Select(field => field.Value) ?? [];
}
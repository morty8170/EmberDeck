using System.Text.RegularExpressions;

namespace EmberDeck.Services.Capture;

/// <summary>How many seconds have to be kept, read from the saved profile: the longest clip that a card, a button or a step can
/// ask for. 0: nothing saves clips, so nothing is recorded. Pure, and calm about a profile in an odd shape.</summary>
internal static partial class CaptureNeeds
{
    /// <summary>What a card has before anybody set it up, and what everything without a length of its own saves.</summary>
    public const int Usual = 30;
    /// <summary>The shortest and the longest clip, in seconds; clipShortest and clipLongest in captureGrammar.ts.</summary>
    public const int Shortest = 5, Longest = 300;
    /// <summary>Whether a clip can have this length: every whole number of seconds between the two.</summary>
    public static bool IsLength(int seconds) => seconds is >= Shortest and <= Longest;
    // As validCaptureKeys and shownCaptureKeys in src/ui/src/capture/captureGrammar.ts.
    private const int MostKeys = 6, LongestKey = 40;
    private static readonly string[] UsualKeys = ["screen:main", "clip:30"];

    [GeneratedRegex(@"\A(?:screen:(?:main|[0-9a-f]{16})|area|clip:(?:[5-9]|[1-9][0-9]|[12][0-9]{2}|300))\z", RegexOptions.CultureInvariant)]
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
    /// <param name="hotkeyLength">Its own length there; null: it takes everything that is kept.</param>
    public static int Seconds(JsonNode? profile, string? clipHotkey, int? hotkeyLength = null)
    {
        var most = string.IsNullOrEmpty(clipHotkey) ? 0 : hotkeyLength ?? Usual;
        if (profile is not JsonObject saved) return most;
        // Every mode of the PC, and the own pages of phones and tablets. A layout that follows the PC shows the PC's pages;
        // pages left over in it are not in use.
        var pages = Values(saved["layouts"]).Concat(Items(saved["deviceLayouts"]).Where(layout => Text(layout["mode"]) == "custom").Select(layout => layout["pages"])).SelectMany(Items);
        foreach (var widget in pages.SelectMany(page => Items(page["widgets"])))
        {
            if (Text(widget["kind"]) == "capture")
                foreach (var key in Keys(widget["config"]))
                    if (key.StartsWith("clip:", StringComparison.Ordinal)) most = Math.Max(most, int.Parse(key.AsSpan(5), System.Globalization.CultureInfo.InvariantCulture));
            most = Math.Max(most, Asked(widget["config"]));
        }
        return Math.Max(Math.Max(most, PageKey(saved) ? Usual : 0), Asked(saved["shortcuts"]));
    }

    /// <summary>The key "Letzte 30 s" of the Gaming page is in use: the person switched the last seconds on with it (settings.pages.gamingClip,
    /// gaming/GamingPage.tsx). The page is there for everybody, so it alone never makes the PC keep anything.</summary>
    private static bool PageKey(JsonObject saved) => (saved["settings"] as JsonObject)?["pages"] is JsonObject pages && pages["gamingClip"] is JsonValue flag && flag.GetValueKind() == JsonValueKind.True;

    /// <summary>Takes that out of a file somebody else may have made: whoever used the key there is not the person here. The interface
    /// leaves it out as well (profileShare.ts), but what is recorded must not hang on that alone. A file with a field that stands there
    /// twice stays as it is, the check that follows refuses it (<see cref="Steps.ForeignSteps.Arrived"/>).</summary>
    public static void WithoutPageKey(JsonNode? file)
    {
        try { if (((file as JsonObject)?["settings"] as JsonObject)?["pages"] is JsonObject pages) pages.Remove("gamingClip"); }
        catch (ArgumentException) { /* a field stands there twice: the check that follows refuses the whole file */ }
    }

    /// <summary>Whether anything in there could ask for clips one day, wherever it stands and whether it is in use or not: a file somebody
    /// else made, or what a saved profile holds of one.</summary>
    /// <exception cref="ArgumentException">A field stands there twice.</exception>
    public static bool Anywhere(JsonNode? node) => Asked(node) > 0 || node is JsonObject saved && PageKey(saved) || Cards(node).Any(card => Keys(card["config"]).Any(key => key.StartsWith("clip:", StringComparison.Ordinal)));
    private static IEnumerable<JsonObject> Cards(JsonNode? node) => node switch
    {
        JsonObject o => (Text(o["kind"]) == "capture" ? [o] : Enumerable.Empty<JsonObject>()).Concat(o.SelectMany(field => Cards(field.Value))),
        JsonArray a => a.SelectMany(Cards),
        _ => [],
    };

    /// <summary>The longest clip that a button or a long press with the deck's action, a shortcut or a step in there saves, at any depth;
    /// 0: none.</summary>
    private static int Asked(JsonNode? node) => node switch
    {
        JsonObject o => o.Select(field => Asked(field.Value)).Append(Text(o["kind"]) == "deck" && Text(o["action"]) == "captureClip" ? Usual
            : Text(o["type"]) == "capture" && Text(o["target"]) == "replay" ? o["value"] is JsonValue value && value.TryGetValue<int>(out var own) && IsLength(own) ? own : Usual : 0).Max(),
        JsonArray a => a.Select(Asked).Append(0).Max(),
        _ => 0,
    };

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    private static IEnumerable<JsonObject> Items(JsonNode? node) => (node as JsonArray ?? []).OfType<JsonObject>();
    private static IEnumerable<JsonNode?> Values(JsonNode? node) => (node as JsonObject)?.Select(field => field.Value) ?? [];
}
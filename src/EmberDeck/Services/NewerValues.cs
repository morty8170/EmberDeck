using System.Collections.Frozen;

namespace EmberDeck.Services;

/// <summary>
/// Values a later version may have saved in the profile: a kind of shortcut or step, a part of a built widget this version
/// does not know. The interface keeps them in the file and says "Braucht ein neueres EmberDeck." where they stand
/// (newer.ts); the host never starts anything of such a shortcut and sends a device nothing of such a block but its name.
/// Anything not on these lists counts, whatever it looks like. The lists are the interface's (newer.test.ts compares them).
/// </summary>
internal static class NewerValues
{
    /// <summary>The type a device gets in place of such a block's: none of the builder's, so its page shows the sentence.</summary>
    public const string Placeholder = "newer";

    /// <summary>Kinds of a shortcut and of a step ("system" is no step, "audio" no shortcut: there they are wrong, not new).</summary>
    private static readonly FrozenSet<string> ActionKinds = Names("app", "folder", "url", "hotkey", "script", "system", "audio");
    private static readonly FrozenSet<string> BlockTypes = Names("text", "value", "ring", "bar", "graph", "image", "button", "toggle");
    private static readonly FrozenSet<string> RuleOps = Names(">", "<", "=", "!=");
    private static readonly FrozenSet<string> PowerActions = Names("lock", "sleep", "displayoff", "hibernate", "logoff", "restart", "shutdown");
    private static readonly FrozenSet<string> DeckActions = Names("micMute", "dnd", "oled", "mediaToggle", "mediaNext", "mediaPrevious", "discordMute", "discordDeafen", "nextView",
        "viewStandard", "viewGaming", "viewMedia", "viewDiscord", "viewDevelopment", "viewStandby", "toggleWindow", "lock", "displayOff", "sleepTimer", "powerPlanNext", "captureShot");
    /// <summary>A block's data sources with their fields; null: the source names itself what it reads.</summary>
    private static readonly FrozenDictionary<string, FrozenSet<string>?> Sources = new Dictionary<string, FrozenSet<string>?>
    {
        ["sensor"] = null,
        ["ha"] = null,
        ["formula"] = null,
        ["media"] = Names("title", "artist", "album", "progress", "playing"),
        ["network"] = Names("down", "up", "ping"),
        ["time"] = Names("time", "date", "weekday", "seconds"),
        ["discord"] = Names("channel", "members", "speaking", "muted"),
        ["audio"] = Names("volume", "micMuted"),
        ["game"] = Names("title", "fps", "low1"),
        ["deck"] = Names("unread", "pending", "dnd"),
        ["system"] = Names("storageUsed", "storageFree", "battery", "powerPlan", "sleepLeft"),
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>A shortcut of a kind this version does not know or with a step of one. A chain with such a step never starts,
    /// not even in part.</summary>
    public static bool InShortcut(JsonNode? shortcut) => shortcut is JsonObject action
        && (Unknown(action["type"], ActionKinds) || (action["steps"] as JsonArray ?? []).Any(step => Unknown((step as JsonObject)?["type"], ActionKinds)));

    /// <summary>A block of a built widget with any part this version does not know.</summary>
    public static bool InBlock(JsonObject block) =>
        Unknown(block["type"], BlockTypes) || InSource(block["source"], 0) || InAction(block["action"]) || InAction(block["longAction"])
        || (block["rules"] as JsonArray ?? []).Any(rule => Unknown((rule as JsonObject)?["op"], RuleOps));

    private static bool InAction(JsonNode? node) => node is JsonObject action && Text(action["kind"]) switch
    {
        "deck" => Unknown(action["action"], DeckActions),
        "power" => Unknown(action["action"], PowerActions),
        "shortcut" or "ha" or "url" or "audio" or null => false,
        _ => true,
    };

    /// <summary>A formula as deep as a device gets it (RemoteProjection.Launch.cs); deeper ones never leave the PC.</summary>
    private static bool InSource(JsonNode? node, int depth)
    {
        if (node is not JsonObject source || depth > 2 || Text(source["kind"]) is not { } kind) return false;
        if (!Sources.TryGetValue(kind, out var fields)) return true;
        return kind == "formula" ? (source["vars"] as JsonObject ?? []).Any(v => InSource(v.Value, depth + 1)) : fields != null && Unknown(source["field"], fields);
    }

    /// <summary>A name that is not on the list. No text or an empty one is broken, not new.</summary>
    private static bool Unknown(JsonNode? node, FrozenSet<string> known) => Text(node) is { Length: > 0 } name && !known.Contains(name);
    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    private static FrozenSet<string> Names(params string[] names) => names.ToFrozenSet(StringComparer.Ordinal);
}

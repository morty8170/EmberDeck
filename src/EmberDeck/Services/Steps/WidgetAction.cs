namespace EmberDeck.Services.Steps;

/// <summary>The step a button or long press of a built widget runs as. The interface has the same table
/// (src/ui/src/actions/fromAction.ts); both are tested with the "actions" of tests/step-cases.json.</summary>
internal static class WidgetAction
{
    /// <summary>EmberDeck's own actions (hotkeys.ts), which a keyboard shortcut can run, too.</summary>
    internal static readonly IReadOnlyDictionary<string, (string Kind, string Target, JsonNode? Value)> Deck = new Dictionary<string, (string, string, JsonNode?)>(StringComparer.Ordinal)
    {
        ["micMute"] = ("mic", "default", "toggle"), ["dnd"] = ("dnd", "deck", "toggle"), ["oled"] = ("oled", "auto", "toggle"),
        ["mediaToggle"] = ("media", "toggle", null), ["mediaNext"] = ("media", "next", null), ["mediaPrevious"] = ("media", "previous", null),
        ["discordMute"] = ("discord", "mute", null), ["discordDeafen"] = ("discord", "deafen", null),
        ["nextView"] = ("view", "next", null), ["viewStandard"] = ("view", "standard", null), ["viewGaming"] = ("view", "gaming", null), ["viewMedia"] = ("view", "media", null),
        ["viewDiscord"] = ("view", "discord", null), ["viewDevelopment"] = ("view", "development", null), ["viewStandby"] = ("view", "standby", null),
        ["toggleWindow"] = ("emberdeck", "toggle", null), ["lock"] = ("power", "lock", null), ["displayOff"] = ("power", "displayoff", null),
        ["sleepTimer"] = ("sleeptimer", "toggle", 30), ["powerPlanNext"] = ("powerplan", "next", null),
        ["captureShot"] = ("capture", "screenshot", null), ["captureClip"] = ("capture", "replay", null),
    };

    /// <summary>The step as JSON, with the marks of the action; null for a shortcut (it has steps of its own), for what is no
    /// action and for one this version does not know. Not checked yet: <see cref="Step.Parse"/>.</summary>
    public static JsonObject? AsStep(JsonObject action)
    {
        var step = Step.Text(action["kind"]) switch
        {
            "deck" => AsStep(Step.Text(action["action"])),
            "power" => Of("power", Step.Text(action["action"])),
            "audio" => Of("audio", Step.Text(action["profile"])),
            "url" => Of("url", Step.Text(action["url"])),
            // Scripts and scenes can only be started.
            "ha" when Step.Text(action["entity"]) is { } entity => Of("ha", entity, entity.StartsWith("script.", StringComparison.Ordinal) || entity.StartsWith("scene.", StringComparison.Ordinal) ? "on" : "toggle"),
            _ => null,
        };
        if (step != null) foreach (var mark in new[] { "confirm", "imported" }) if (action[mark] is { } set) step[mark] = set.DeepClone();
        return step;
    }

    public static JsonObject? AsStep(string? deck) => deck != null && Deck.TryGetValue(deck, out var step) ? Of(step.Kind, step.Target, step.Value?.DeepClone()) : null;

    private static JsonObject? Of(string kind, string? target, JsonNode? value = null)
    {
        if (target is null) return null;
        var step = new JsonObject { ["type"] = kind, ["target"] = target };
        if (value != null) step["value"] = value;
        return step;
    }
}
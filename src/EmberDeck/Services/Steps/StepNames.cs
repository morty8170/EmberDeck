namespace EmberDeck.Services.Steps;

/// <summary>The name behind an id a step holds, for the question before a start (on the PC and on a phone or tablet): from the
/// saved profile and the host's state, never from Windows or the network. A screen, an audio device or a channel is told by
/// its name; its id says nothing to anybody.</summary>
internal static class StepNames
{
    /// <summary>The kinds whose target a person can read and a device may see: a path, an address, a program, keys, a Windows
    /// page, a smart home entity (its own widgets name it to the device, too). Every other target is an id or private: a device
    /// only gets its name (<see cref="LaunchConfirmation.Rows(JsonNode, Func{string, string, string?}, bool, Func{int, bool})"/>), so a new kind
    /// cannot leak by being forgotten here.</summary>
    internal static bool Readable(string kind) => kind is "app" or "script" or "file" or "folder" or "url" or "package" or "focus" or "hotkey" or "system" or "ha";

    /// <summary>Whether the name of this is one the profile gives (a file from someone else brings its own), not Windows, a
    /// launcher or a service.</summary>
    internal static bool FromProfile(string kind, string id) => kind is "audio" or "theme" or "discord" || (kind == "game" && id.StartsWith("manual:", StringComparison.Ordinal));

    /// <summary>The kinds whose target can be any words, so that a stranger can write a sentence there; the others have a form of
    /// their own that is checked (<see cref="Step.Parse"/>) or must be there on the PC before anything asks.</summary>
    internal static bool FreeWords(string kind) => kind is not ("app" or "script" or "file" or "folder" or "url" or "package" or "hotkey" or "system" or "ha" or "spotify" or "powerplan" or "claude" or "codex");

    /// <summary>The kinds whose target is a screen.</summary>
    internal static bool IsScreen(string kind) => kind is "hdr" or "brightness" or "oled";

    /// <summary>The name, or null where none is known. <paramref name="id"/>: the step's target; for "discord" the channel, for "capture"
    /// the screen.</summary>
    public static string? Of(string kind, string id, JsonNode? profile, JsonObject state) => (kind, id) switch
    {
        ("hdr" or "brightness", "all") => Loc.T("Alle Bildschirme", "All screens"),
        ("oled" or "timer", "auto") => Loc.T("Automatisch gewählt", "Chosen automatically"),
        // By its exact id, as StepHdr switches it.
        ("hdr", _) => Named(Remote.RemoteCommandTable.Displays(state, null, false, own => own)["monitors"], id, "label"),
        ("brightness" or "oled", _) => Named(Remote.RemoteCommandTable.Displays(state, null, false, own => own)["monitors"], MonitorId(id, state) ?? id, "label"),
        ("capture", _) => Screen(state["capture"], id),
        ("audiodevice", _) => Named(Field(state["audio"], "devices"), id, "name"),
        ("powerplan", _) => Named(Field(state["powerPlan"], "plans"), id, "name"),
        ("ha", _) => Named(state["haControls"], id, "name"),
        ("audio", _) => Named(Field(Field(profile, "settings"), "audioProfiles"), id, "name"),
        ("theme", _) => Named(Field(Field(profile, "settings"), "themes"), id, "name"),
        ("discord", _) => Entry(Field(Field(profile, "settings"), "discordFavorites"), id) is { } channel && Step.Text(channel["name"]) is { Length: > 0 } name
            ? Step.Text(channel["guildName"]) is { Length: > 0 } server ? $"{name} ({server})" : name : null,
        _ => null,
    };

    /// <summary>The screen of a screenshot ("screen:main", "screen:" and 16 hex) as its card and a sentence call it
    /// (src/ui/src/screens/screenNames.ts); null: this PC has never had one with that key.</summary>
    private static string? Screen(JsonNode? capture, string key)
    {
        var main = key == "screen:main";
        var one = (Field(capture, "screens") as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(s => main ? s["main"] is JsonValue m && m.TryGetValue<bool>(out var on) && on : "screen:" + Step.Text(s["key"]) == key);
        if (one == null)
            return main ? Loc.T("Hauptbildschirm", "Main screen")
                : (Field(capture, "missing") as JsonArray ?? []).Any(k => "screen:" + Step.Text(k) == key) ? Loc.T("Ein Bildschirm, der nicht angeschlossen ist", "A screen that is not connected") : null;
        var name = Step.Text(one["place"]) switch
        {
            "only" => Loc.T("Hauptbildschirm", "Main screen"),
            "left" => Loc.T("Links", "Left"),
            "middle" => Loc.T("Mitte", "Middle"),
            "right" => Loc.T("Rechts", "Right"),
            "top" => Loc.T("Oben", "Top"),
            "bottom" => Loc.T("Unten", "Bottom"),
            "deck" => Loc.T("EmberDeck-Bildschirm", "EmberDeck screen"),
            _ => Loc.T("Bildschirm", "Screen") + " " + (one["number"] is JsonValue n && n.TryGetValue<int>(out var number) ? number : 0).ToString(System.Globalization.CultureInfo.InvariantCulture),
        };
        return main && Step.Text(one["place"]) != "only" ? name + Loc.T(" (Hauptbildschirm)", " (main screen)") : name;
    }

    /// <summary>The connected screen a saved id means now: Windows changes part of the id when the screen moves to another port
    /// or graphics card (<see cref="MonitorService.Resolve"/>). Null when it is not there, or two of the same model are.</summary>
    public static string? MonitorId(string saved, JsonObject state) =>
        MonitorService.Resolve(saved, [.. MonitorIds(state).Select(id => new MonitorInfo(id, "", false, 0, 0, 0, 0))])?.Id;
    public static IEnumerable<string> MonitorIds(JsonObject state) => (state["monitors"] as JsonArray ?? []).Select(m => Step.Text(Field(m, "id"))).OfType<string>();

    private static JsonNode? Field(JsonNode? node, string name) => node is JsonObject o ? o[name] : null;
    private static JsonObject? Entry(JsonNode? list, string id) => (list as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(e => string.Equals(Step.Text(e["id"]), id, StringComparison.OrdinalIgnoreCase));
    private static string? Named(JsonNode? list, string id, string field) => Step.Text(Entry(list, id)?[field]) is { Length: > 0 } name ? name : null;
}

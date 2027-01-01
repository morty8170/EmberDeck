namespace EmberDeck.Services.Remote;

// The fixed pages of a phone or tablet ("Automatische Ansichten": Gaming, Medien, Development, Discord, Standby). The
// device draws them as cards of its own, not as saved widgets (src/ui/src/remote/DeviceViews.tsx, deviceViewCards; Standby as
// one page whose lines are these cards, src/ui/src/remote/DeviceStandby.tsx), and a
// card's command names it like a widget ("view-claude"). Which cards there are, their kind and their settings stand here:
// the PC knows them as part of the device's dashboard, so every check that asks for a widget of it (WidgetOf, Offering …)
// treats them alike, and nothing the device says about a card counts. A card opens nothing by itself: the tier, the data
// areas and the rights are checked for every command as before.
public static partial class RemoteDashboard
{
    /// <summary>The cards per page with the interface's id, kind and settings (src/ui/src/remote/deviceViewsOnPc.test.tsx
    /// compares them: a card the interface adds or changes is added or changed here too).</summary>
    private const string ViewCardsJson = """
    {
      "gaming": [
        { "id": "view-game", "kind": "game", "config": {} },
        { "id": "view-sensors", "kind": "sensors", "config": { "display": "graph" } },
        { "id": "view-capture", "kind": "capture", "config": {} },
        { "id": "view-discord", "kind": "discord", "config": {} },
        { "id": "view-friends", "kind": "friends", "config": {} },
        { "id": "view-dnd", "kind": "dnd", "config": {} },
        { "id": "view-oled", "kind": "oled", "config": {} }
      ],
      "media": [
        { "id": "view-media", "kind": "media", "config": {} }
      ],
      "development": [
        { "id": "view-codex", "kind": "agents", "config": { "agent": "codex" } },
        { "id": "view-claude", "kind": "agents", "config": { "agent": "claude" } },
        { "id": "view-focus", "kind": "timer", "config": { "timerDnd": true } }
      ],
      "discord": [
        { "id": "view-discord", "kind": "discord", "config": {} },
        { "id": "view-mixer", "kind": "mixer", "config": {} }
      ],
      "standby": [
        { "id": "view-clock", "kind": "clock", "config": { "showDate": true } },
        { "id": "view-weather", "kind": "weather", "config": {} },
        { "id": "view-calendar", "kind": "calendar", "config": {} },
        { "id": "view-notifications", "kind": "notifications", "config": {} },
        { "id": "view-oled", "kind": "oled", "config": {} }
      ]
    }
    """;

    /// <summary>The card in whose name a fixed page asks for its capture keys: the Gaming page and the Discord page have the same two. No command
    /// says which page is open, so the right "PC-Steuerung" covers them on both alike.</summary>
    internal const string GamingCapture = "view-capture";

    /// <summary>Every card once (two pages may show the same one). Shared by all devices: read only.</summary>
    private static readonly JsonObject[] ViewCards =
        [.. JsonNode.Parse(ViewCardsJson)!.AsObject().SelectMany(view => view.Value!.AsArray()).OfType<JsonObject>().DistinctBy(card => Text(card["id"]))];

    /// <summary>The device can open the fixed pages: always without a layout (none assigned, or one that is gone), otherwise
    /// unless its layout has "Automatische Ansichten" switched off. The interface decides the same way (App.tsx, autoViews),
    /// and the profile a device gets has their pages by this rule (RemoteProjection.Profile).</summary>
    internal static bool ShowsViews(JsonObject? layout) =>
        !(layout?["autoViews"] is JsonValue flag && flag.GetValueKind() == JsonValueKind.False);

    /// <summary>The widgets of the device's dashboard: those of its own pages, then the cards of the fixed pages while it can
    /// open them. The saved profile's own objects and shared ones: read only.</summary>
    public static IReadOnlyList<JsonObject> Widgets(JsonNode? profile, string? layoutId) =>
        profile is JsonObject saved && ShowsViews(LayoutOf(saved, layoutId))
            ? [.. PageWidgets(profile, layoutId), .. ViewCards]
            : PageWidgets(profile, layoutId);

    /// <summary>The device's layout in the saved profile, or null (none assigned, or it is gone).</summary>
    private static JsonObject? LayoutOf(JsonObject saved, string? layoutId) =>
        layoutId == null ? null : (saved["deviceLayouts"] as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(l => Text(l["id"]) == layoutId);
}

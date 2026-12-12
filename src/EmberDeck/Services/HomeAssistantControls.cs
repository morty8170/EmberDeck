using System.Net.WebSockets;

namespace EmberDeck.Services;

// Finer control of Home Assistant devices (bridge command "ha.call"): brightness and colour temperature of lights, fan
// speed, cover position, thermostat temperature and mode, media player volume and transport. Fixed allowlist of domain,
// service and fields; every value is checked against what the device itself reports (ranges, modes, supported
// features) before anything is sent, and an empty value is refused instead of becoming 0. Locks, alarm panels, garage
// doors, gates and doors are never offered.
public sealed partial class HomeAssistantService
{
    /// <summary>Attributes kept per control: only what the finer controls and their checks need.</summary>
    private static readonly HashSet<string> KeptAttributes =
    [
        "brightness", "supported_color_modes", "min_color_temp_kelvin", "max_color_temp_kelvin", "color_temp_kelvin",
        "current_position", "supported_features", "device_class", "temperature", "target_temp_step", "min_temp", "max_temp",
        "hvac_modes", "current_temperature", "volume_level", "is_volume_muted", "percentage",
    ];

    /// <summary>Covers that open something people walk or drive through stay out of EmberDeck completely.</summary>
    internal static bool Excluded(string entity, JsonNode? attributes) =>
        entity.StartsWith("cover.", StringComparison.Ordinal) && Text(attributes?["device_class"]) is "garage" or "gate" or "door";

    /// <summary>The kept attributes of a full attribute set, or of <paramref name="previous"/> updated with a change
    /// (subscribe_entities sends changed attributes under "+" and removed names under "-").</summary>
    internal static JsonObject KeepAttributes(JsonNode? attributes, JsonObject? previous = null, JsonNode? removed = null)
    {
        var kept = previous?.DeepClone() as JsonObject ?? [];
        foreach (var name in removed as JsonArray ?? []) if (Text(name) is { Length: > 0 } key) kept.Remove(key);
        foreach (var (key, value) in attributes as JsonObject ?? [])
            if (KeptAttributes.Contains(key)) kept[key] = value?.DeepClone();
        return kept;
    }

    /// <summary>The Home Assistant service call for one finer control after all checks. <paramref name="control"/> is the
    /// entry of the control list (id, domain, state, attributes).</summary>
    internal static (string Domain, string Service, JsonObject Data) ControlCall(JsonObject control, string action, JsonNode? value)
    {
        var entity = Text(control["id"]); var domain = Text(control["domain"]);
        var attributes = control["attributes"] as JsonObject ?? [];
        if (Text(control["state"]) is "unavailable" or "unknown" or "") throw new InvalidOperationException("Das Gerät ist gerade nicht erreichbar.");
        if (Excluded(entity, attributes)) throw new InvalidOperationException("Tore, Garagen und Türen steuert EmberDeck nicht.");
        var features = (long)(Number(attributes["supported_features"]) ?? 0);
        switch (domain, action)
        {
            case ("light", "off"): return ("light", "turn_off", []);
            case ("light", "brightness"):
                {
                    var modes = (attributes["supported_color_modes"] as JsonArray)?.Select(Text).ToArray() ?? [];
                    if (modes.Length == 0 || modes.All(m => m is "onoff" or "unknown")) throw new InvalidOperationException("Dieses Licht lässt sich nicht dimmen.");
                    return ("light", "turn_on", new JsonObject { ["brightness_pct"] = Whole(value, 1, 100) });
                }
            case ("light", "colorTemp"):
                {
                    var modes = (attributes["supported_color_modes"] as JsonArray)?.Select(Text).ToArray() ?? [];
                    if (!modes.Contains("color_temp") || Number(attributes["min_color_temp_kelvin"]) is not { } min || Number(attributes["max_color_temp_kelvin"]) is not { } max)
                        throw new InvalidOperationException("Dieses Licht hat keine einstellbare Farbtemperatur.");
                    return ("light", "turn_on", new JsonObject { ["color_temp_kelvin"] = Whole(value, (int)Math.Ceiling(min), (int)Math.Floor(max)) });
                }
            case ("fan", "percentage"):
                Require(features, 1, "Dieser Lüfter hat keine einstellbare Stufe.");
                return ("fan", "set_percentage", new JsonObject { ["percentage"] = Whole(value, 0, 100) });
            case ("cover", "open"): Require(features, 1, "Dieser Rollladen lässt sich nicht öffnen."); return ("cover", "open_cover", []);
            case ("cover", "close"): Require(features, 2, "Dieser Rollladen lässt sich nicht schließen."); return ("cover", "close_cover", []);
            case ("cover", "stop"): Require(features, 8, "Dieser Rollladen lässt sich nicht anhalten."); return ("cover", "stop_cover", []);
            case ("cover", "position"):
                Require(features, 4, "Dieser Rollladen hat keine einstellbare Position.");
                return ("cover", "set_cover_position", new JsonObject { ["position"] = Whole(value, 0, 100) });
            case ("climate", "temperature"):
                {
                    Require(features, 1, "Dieses Gerät hat keine einstellbare Temperatur.");
                    if (Number(attributes["min_temp"]) is not { } min || Number(attributes["max_temp"]) is not { } max || min >= max)
                        throw new InvalidOperationException("Home Assistant meldet keinen Temperaturbereich für dieses Gerät.");
                    var step = Number(attributes["target_temp_step"]) is { } s && s > 0 ? s : 0.5;
                    var temperature = Value(value);
                    if (temperature < min - 1e-9 || temperature > max + 1e-9) throw new InvalidDataException("Wert liegt außerhalb des erlaubten Bereichs.");
                    var steps = (temperature - min) / step;
                    if (Math.Abs(steps - Math.Round(steps)) > 1e-6 && Math.Abs(temperature / step - Math.Round(temperature / step)) > 1e-6)
                        throw new InvalidDataException("Wert passt nicht zur Schrittweite des Geräts.");
                    return ("climate", "set_temperature", new JsonObject { ["temperature"] = Math.Round(temperature, 2) });
                }
            case ("climate", "hvacMode"):
                {
                    var mode = value is JsonValue v && v.TryGetValue<string>(out var text) ? text : "";
                    var modes = (attributes["hvac_modes"] as JsonArray)?.Select(Text).ToArray() ?? [];
                    if (mode.Length == 0 || !modes.Contains(mode)) throw new InvalidDataException("Diesen Modus meldet das Gerät nicht.");
                    return ("climate", "set_hvac_mode", new JsonObject { ["hvac_mode"] = mode });
                }
            case ("media_player", "playPause"):
                Require(features, 1 | 16384, "Dieser Player lässt sich nicht starten oder anhalten.");
                return ("media_player", "media_play_pause", []);
            case ("media_player", "next"): Require(features, 32, "Dieser Player kann nicht weiterspringen."); return ("media_player", "media_next_track", []);
            case ("media_player", "previous"): Require(features, 16, "Dieser Player kann nicht zurückspringen."); return ("media_player", "media_previous_track", []);
            case ("media_player", "volume"):
                Require(features, 4, "Dieser Player hat keine einstellbare Lautstärke.");
                return ("media_player", "volume_set", new JsonObject { ["volume_level"] = Whole(value, 0, 100) / 100.0 });
            default: throw new InvalidOperationException("Diese Steuerung gibt es für dieses Gerät nicht.");
        }
    }

    private static void Require(long features, long any, string message)
    {
        if ((features & any) == 0) throw new InvalidOperationException(message);
    }

    /// <summary>A JSON number (never a string, never empty), finite.</summary>
    private static double Value(JsonNode? value)
    {
        if (value is not JsonValue number || number.GetValueKind() != JsonValueKind.Number
            || !double.TryParse(number.ToJsonString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var result) || !double.IsFinite(result))
            throw new InvalidDataException("Wert fehlt oder ist keine Zahl.");
        return result;
    }

    private static int Whole(JsonNode? value, int min, int max)
    {
        var number = Value(value);
        if (number < min || number > max) throw new InvalidDataException("Wert liegt außerhalb des erlaubten Bereichs.");
        return (int)Math.Round(number);
    }

    public async Task<object> CallAsync(JsonNode args)
    {
        var socket = _socket;
        if (socket?.State != WebSocketState.Open) throw new InvalidOperationException("Home Assistant ist nicht verbunden.");
        var entity = args["entity"] is JsonValue e && e.TryGetValue<string>(out var id) ? id : "";
        var action = args["action"] is JsonValue a && a.TryGetValue<string>(out var name) ? name : "";
        JsonObject control;
        // The checks use the newest state Home Assistant pushed over the live subscription.
        lock (_controlsGate)
            control = _controls.TryGetValue(entity, out var known) ? (JsonObject)known.DeepClone() : throw new InvalidOperationException("Unbekannte oder nicht schaltbare Entität.");
        var (domain, service, data) = ControlCall(control, action, args["value"]);
        var result = await CallServiceAsync(socket, domain, service, entity, data);
        if (result["success"]?.GetValue<bool>() != true) throw new InvalidOperationException(ServiceError(result["error"]));
        return true;
    }
}

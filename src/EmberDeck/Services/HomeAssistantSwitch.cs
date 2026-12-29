using System.Net.WebSockets;

namespace EmberDeck.Services;

// "On" and "off" of a Home Assistant device, for the step "ha" of a shortcut: switching over ("ha.toggle") gives another
// result each time it runs. The same devices as there; locks, alarm panels, gates and doors are never in that list.
public sealed partial class HomeAssistantService
{
    /// <summary>The service that brings a device of this kind to a known state.</summary>
    internal static (string Domain, string Service) TurnCall(string entity, bool on) => entity.Split('.')[0] switch
    {
        "light" or "switch" or "input_boolean" or "fan" => ("homeassistant", on ? "turn_on" : "turn_off"),
        "cover" => ("cover", on ? "open_cover" : "close_cover"),
        "media_player" => ("media_player", on ? "media_play" : "media_pause"),
        _ => throw new InvalidOperationException("Diese Steuerung gibt es für dieses Gerät nicht."),
    };

    internal const string NoPlainSwitch = "Thermostate lassen sich nicht einfach umschalten. Temperatur und Modus über die Feinsteuerung einstellen.";

    /// <summary>Why this device cannot be switched right now, or null. Sends nothing.</summary>
    internal string? SwitchProblem(string entity)
    {
        if (entity.StartsWith("climate.", StringComparison.Ordinal)) return NoPlainSwitch;
        if (_socket?.State != WebSocketState.Open) return "Home Assistant ist nicht verbunden.";
        lock (_controlsGate) return _controls.ContainsKey(entity) ? null : "Unbekannte oder nicht schaltbare Entität.";
    }

    public async Task TurnAsync(string entity, bool on)
    {
        var (domain, service) = TurnCall(entity, on);
        var socket = _socket;
        if (socket?.State != WebSocketState.Open) throw new InvalidOperationException("Home Assistant ist nicht verbunden.");
        lock (_controlsGate) if (!_controls.ContainsKey(entity)) throw new InvalidOperationException("Unbekannte oder nicht schaltbare Entität.");
        var result = await CallServiceAsync(socket, domain, service, entity);
        if (result["success"]?.GetValue<bool>() != true) throw new InvalidOperationException(ServiceError(result["error"]));
    }
}

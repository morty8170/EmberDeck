namespace EmberDeck.Services.Remote;

/// <summary>
/// The update a phone or tablet may confirm ("EmberDeck 1.2.3 ist bereit"), for people who look at their phone and never see
/// the PC's own notice. A device learns the version, how far it is and whether Windows asks on the PC, nothing else: never the
/// notes, an address, a path or an error ("update" itself never leaves the PC, RemoteFieldPolicy). Only a device with the right
/// "PC-Aktionen" gets it (<see cref="Allowed"/>), and only for an update that is downloaded, verified and does not come by
/// itself (<see cref="Of"/>). The answer is "update.install" (RemoteCommands.Update.cs); looking for updates, the mode and any
/// other version or address stay on the PC. Pure: no WPF, no I/O.
/// </summary>
internal sealed record RemoteUpdateOffer(string Version, string State, bool Confirm)
{
    /// <summary>Its key in the state a device gets (types.ts: Snapshot.updateOffer). The PC's own state has no such key.</summary>
    public const string Key = "updateOffer";
    /// <summary><see cref="State"/>: to confirm, being installed right now, to confirm once more after a failed attempt.</summary>
    public const string Ready = "ready", Installing = "installing", Failed = "failed";

    /// <summary>What there is to confirm in the host's state (the same for every device), or null. An update that comes by
    /// itself is nobody's business: mode "Automatisch" installs it for this user without a question. It does not come by
    /// itself in mode "Manuell", when EmberDeck is installed for all users (<see cref="Confirm"/>: someone has to answer
    /// Windows at the PC) and after a failed attempt at this version. Nothing while a game runs.</summary>
    public static RemoteUpdateOffer? Of(JsonObject state, JsonNode? profile)
    {
        if (state["update"] is not JsonObject update || Flag(update["canInstall"]) != true) return null;
        if (Text(update["latest"]) is not { } version || !UpdateService.TryVersion(version, out _)) return null;
        var confirm = Flag(update["perUser"]) == false;
        var failed = Text(update["failedVersion"]) == version || Flag(update["installFailed"]) == true;
        if (!confirm && !failed && !ByHand(profile)) return null;
        if (Installs(state, version)) return new(version, Installing, confirm);
        // "checking" ("Jetzt suchen" on the PC) takes nothing away for its moment.
        if (Text(update["status"]) is not ("available" or "checking") || Text(update["prepared"]) != "ready" || state["game"] != null) return null;
        return new(version, failed ? Failed : Ready, confirm);
    }

    /// <summary>The PC installs exactly this version right now, whoever started it.</summary>
    public static bool Installs(JsonObject state, string version) =>
        state["update"] is JsonObject update && Text(update["latest"]) == version && Text(update["status"]) is "downloading" or "verifying" or "installing";

    /// <summary>The mode "Manuell", read as the interface reads it (updatePolicy.ts, updateModeOf): "auto" when nothing is
    /// saved; the "off" and the switched-off check of earlier versions count as by hand.</summary>
    internal static bool ByHand(JsonNode? profile)
    {
        var settings = (profile as JsonObject)?["settings"] as JsonObject;
        return Text(settings?["updateMode"]) switch
        {
            "auto" => false,
            null => Flag(settings?["updateCheck"]) == false,
            _ => true,
        };
    }

    /// <summary>The device's right to it, the same as for its PC actions: "Bedienen" at least and "PC-Aktionen".</summary>
    public static bool Allowed(IRemoteCaller caller) =>
        RemoteCommandTable.Permits(caller, RemoteTier.Control, RemoteScopes.None, RemoteCommandTable.Grant.None) && caller.Device.PcActions;

    /// <summary>Adds the offer to what a device gets of the state, if the device has the right to it.</summary>
    public static JsonObject AddTo(JsonObject projected, RemoteUpdateOffer? offer, IRemoteCaller caller)
    {
        if (offer != null && Allowed(caller))
            projected[Key] = new JsonObject { ["version"] = offer.Version, ["state"] = offer.State, ["confirm"] = offer.Confirm };
        return projected;
    }

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    private static bool? Flag(JsonNode? node) => node is JsonValue value && value.TryGetValue<bool>(out var flag) ? flag : null;
}

namespace EmberDeck.Services.Remote;

/// <summary>
/// The rights a newly paired phone or tablet gets (E7, rights model of the Android app plan): its tier, its data areas
/// and each right of its own. Kept in remote.json as "deviceDefaults" (<see cref="RemoteConfig.DeviceDefaults"/>), set by
/// the installer and the setup (everything ticked unless the person unticks something) and in the settings
/// ("remote.defaults"; commands.ts: DeviceDefaults). Every right of its own needs at least <see cref="RemoteTier.Control"/>:
/// <see cref="Normalized"/> turns them off for "Nur ansehen", and every way in (<see cref="FromSetupTokens"/>,
/// <see cref="FromJson"/>, <see cref="ApplyTo"/>) normalizes.
/// </summary>
/// <param name="Tier">"Nur ansehen", "Bedienen" or "Programme starten".</param>
/// <param name="Scopes">The data areas.</param>
/// <param name="HaScripts">Home Assistant scripts and scenes.</param>
/// <param name="PcActions">"PC-Aktionen" (R42).</param>
/// <param name="PcControl">"PC-Steuerung": brightness, "Nicht stören", power plan, OLED protection, kitchen timer, window
/// switcher, HDR, capture.</param>
/// <param name="DiscordControl">"Discord bedienen": microphone, sound, looking through servers and voice channels, joining,
/// leaving and keeping one as a favourite.</param>
/// <param name="AgentApprovals">"KI-Freigaben": allow or deny the requests of Claude Code and Codex.</param>
/// <param name="Files">"Dateien an den PC senden": files into the one folder of their own on the PC (0.36).</param>
/// <remarks><see cref="RemoteDevice.PhoneNotices"/> is left out on purpose: no default, no installer and no "Alles erlauben"
/// ever switches on that a phone's notifications come to the PC.</remarks>
public sealed record RemoteDefaults(RemoteTier Tier, RemoteScopes Scopes, bool HaScripts, bool PcActions, bool PcControl, bool DiscordControl, bool AgentApprovals, bool Files)
{
    /// <summary>What a device got before device defaults existed: "Nur ansehen" with <see cref="RemoteScopes.Default"/>,
    /// no right of its own. Also what a missing or damaged "deviceDefaults" reads as (fail-closed).</summary>
    public static RemoteDefaults Conservative { get; } = new(RemoteTier.View, RemoteScopes.Default, false, false, false, false, false, false);

    /// <summary>Everything ticked: "Programme starten", every data area, every right of its own (the installer's and the
    /// setup's preselection, and the one-time raise of existing devices, F2).</summary>
    public static RemoteDefaults Everything { get; } = new(RemoteTier.Launch, RemoteScopes.All, true, true, true, true, true, true);

    /// <summary>The tokens of the installer and the setup (<see cref="FromSetupTokens"/>), in the order of the rights
    /// model. "data" stands for every data area; "view" is "Nur ansehen" as a choice of its own (everything unticked,
    /// ruling R12).</summary>
    public static readonly IReadOnlyList<string> SetupTokens = ["view", "control", "launch", "haScripts", "pcActions", "pcControl", "discord", "approvals", "files", "data"];

    /// <summary>The same defaults as the host may keep them: a tier that is none counts as "Nur ansehen", data areas the
    /// host does not know are dropped, and "Nur ansehen" carries no right of its own.</summary>
    public RemoteDefaults Normalized()
    {
        var tier = Enum.IsDefined(Tier) ? Tier : RemoteTier.View;
        var grants = tier >= RemoteTier.Control;
        return new RemoteDefaults(tier, Scopes & RemoteScopes.All, grants && HaScripts, grants && PcActions, grants && PcControl, grants && DiscordControl, grants && AgentApprovals, grants && Files);
    }

    /// <summary>The installer's or the setup's choice as a comma list of <see cref="SetupTokens"/> (case and spaces do
    /// not matter, empty items are skipped): "launch" gives "Programme starten", "control" or any right of its own at
    /// least "Bedienen", otherwise "Nur ansehen" ("view" alone says so); "data" every data area, otherwise
    /// <see cref="RemoteScopes.Default"/>. The tokens add up ("view,pcControl" is "Bedienen" with "PC-Steuerung"). Null
    /// for a list without a token or with a token that is none (the caller then keeps what it has).</summary>
    public static RemoteDefaults? FromSetupTokens(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var tokens = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in text.Split(','))
        {
            var token = raw.Trim();
            if (token.Length == 0) continue;
            var known = SetupTokens.FirstOrDefault(t => string.Equals(t, token, StringComparison.OrdinalIgnoreCase));
            if (known is null) return null;
            tokens.Add(known);
        }
        if (tokens.Count == 0) return null;
        bool Has(string token) => tokens.Contains(token);
        var grant = Has("haScripts") || Has("pcActions") || Has("pcControl") || Has("discord") || Has("approvals") || Has("files");
        var tier = Has("launch") ? RemoteTier.Launch : Has("control") || grant ? RemoteTier.Control : RemoteTier.View;
        return new RemoteDefaults(tier, Has("data") ? RemoteScopes.All : RemoteScopes.Default,
            Has("haScripts"), Has("pcActions"), Has("pcControl"), Has("discord"), Has("approvals"), Has("files")).Normalized();
    }

    /// <summary>"deviceDefaults" as remote.json and "remote.defaults" carry it (commands.ts: DeviceDefaults): the tier and
    /// the data areas by name, each right as a flag.</summary>
    public JsonObject ToJson()
    {
        var normalized = Normalized();
        var scopes = new JsonArray();
        foreach (var name in RemoteStatusView.ScopeTexts(normalized.Scopes)) scopes.Add(name);
        return new JsonObject
        {
            ["tier"] = RemoteStatusView.TierText(normalized.Tier),
            ["scopes"] = scopes,
            ["haScripts"] = normalized.HaScripts,
            ["pcActions"] = normalized.PcActions,
            ["pcControl"] = normalized.PcControl,
            ["discordControl"] = normalized.DiscordControl,
            ["agentApprovals"] = normalized.AgentApprovals,
            ["files"] = normalized.Files,
        };
    }

    /// <summary>The defaults <see cref="ToJson"/> wrote, normalized. Anything that is not such an object – no object, a
    /// tier or a list of data areas that is missing or holds something that is none – is <see cref="Conservative"/>; a
    /// right that is missing or not a flag is off.</summary>
    public static RemoteDefaults FromJson(JsonNode? node)
    {
        if (node is not JsonObject json) return Conservative;
        if (json["tier"] is not JsonValue tierValue || !tierValue.TryGetValue<string>(out var tierText) || RemoteStatusView.ParseTier(tierText) is not { } tier)
            return Conservative;
        if (json["scopes"] is not JsonArray list) return Conservative;
        var names = new List<string?>();
        foreach (var item in list)
        {
            if (item is not JsonValue value || !value.TryGetValue<string>(out var name)) return Conservative;
            names.Add(name);
        }
        if (RemoteStatusView.ParseScopes(names) is not { } scopes) return Conservative;
        bool Flag(string key) => json[key] is JsonValue flag && flag.TryGetValue<bool>(out var on) && on;
        return new RemoteDefaults(tier, scopes, Flag("haScripts"), Flag("pcActions"), Flag("pcControl"), Flag("discordControl"), Flag("agentApprovals"), Flag("files")).Normalized();
    }

    /// <summary>"remote.defaults" <c>set</c> from the PC's interface (settings, setup), read strictly: an object with a
    /// tier, a list of at most 32 data area names and each right as a flag (a missing right is off); anything else is an
    /// invalid request (<see cref="Arg.Invalid"/>), never a quiet guess. Normalized.</summary>
    /// <exception cref="InvalidDataException">Not such an object.</exception>
    public static RemoteDefaults Read(JsonNode? node)
    {
        if (node is not JsonObject json) throw Arg.Invalid("set");
        var tier = json["tier"] is JsonValue tierValue && tierValue.TryGetValue<string>(out var tierText) && RemoteStatusView.ParseTier(tierText) is { } known
            ? known : throw Arg.Invalid("tier");
        if (json["scopes"] is not JsonArray { Count: <= 32 } list) throw Arg.Invalid("scopes");
        var scopes = RemoteStatusView.ParseScopes(list.Select(n => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null)) ?? throw Arg.Invalid("scopes");
        bool Flag(string key) => json[key] switch
        {
            null => false,
            JsonValue value when value.TryGetValue<bool>(out var on) => on,
            _ => throw Arg.Invalid(key),
        };
        return new RemoteDefaults(tier, scopes, Flag("haScripts"), Flag("pcActions"), Flag("pcControl"), Flag("discordControl"), Flag("agentApprovals"), Flag("files")).Normalized();
    }

    /// <summary><paramref name="device"/> with these defaults' tier, data areas and rights (normalized); its name, form,
    /// layout, key and times stay, and so does "Mitteilungen dieses Handys zeigen", which is no part of any default
    /// ("Nur ansehen" alone switches it off, like every right of its own).</summary>
    public RemoteDevice ApplyTo(RemoteDevice device)
    {
        ArgumentNullException.ThrowIfNull(device);
        var normalized = Normalized();
        return device with
        {
            Tier = normalized.Tier,
            Scopes = normalized.Scopes,
            HaScripts = normalized.HaScripts,
            PcActions = normalized.PcActions,
            PcControl = normalized.PcControl,
            DiscordControl = normalized.DiscordControl,
            AgentApprovals = normalized.AgentApprovals,
            Files = normalized.Files,
            PhoneNotices = device.PhoneNotices && RemoteDeviceStore.GrantsApply(normalized.Tier),
        };
    }
}

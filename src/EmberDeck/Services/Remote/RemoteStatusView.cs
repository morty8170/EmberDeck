namespace EmberDeck.Services.Remote;

/// <summary>A paired device as the interface sees it. Never carries the device key (RemoteDevice is not serialised).
/// <paramref name="PcActions"/>: the grant "PC-Aktionen" (R42).</summary>
public sealed record RemoteDeviceInfo(
    string Id, string Name, string Form, string Tier, string[] Scopes, bool HaScripts, bool PcActions, string? LayoutId,
    Viewport? Viewport, bool Connected, bool Secure, DateTimeOffset PairedAt, DateTimeOffset LastSeen)
{
    /// <summary>"PC-Steuerung" (<see cref="RemoteDevice.PcControl"/>).</summary>
    public bool PcControl { get; init; }
    /// <summary>"Discord bedienen" (<see cref="RemoteDevice.DiscordControl"/>).</summary>
    public bool DiscordControl { get; init; }
    /// <summary>"KI-Freigaben" (<see cref="RemoteDevice.AgentApprovals"/>).</summary>
    public bool AgentApprovals { get; init; }
    /// <summary>"Dateien an den PC senden" (<see cref="RemoteDevice.Files"/>).</summary>
    public bool Files { get; init; }
    /// <summary>"Mitteilungen dieses Handys zeigen" (<see cref="RemoteDevice.PhoneNotices"/>).</summary>
    public bool PhoneNotices { get; init; }
    public string? InterfaceDesign { get; init; }
    public string? PreferredOrientation { get; init; }
    /// <summary>What the device last said it runs as (<see cref="RemoteDevice.LastClient"/>; display only).</summary>
    public string? LastClient { get; init; }
    /// <summary>The EmberDeck app on this device is older than the one this EmberDeck ships: the cable brings the update
    /// (never the Wi-Fi). Known from its last hello, also while it is away.</summary>
    public bool AppOutdated { get; init; }
    /// <summary>The EmberDeck app on this device does not have the PC's present Wi-Fi address: plugging the phone in once
    /// gives it (<see cref="RemoteDevice.AppLan"/>).</summary>
    public bool AppAddressOld { get; init; }
}

/// <summary>A running pairing offer: the address to open, the code, and when each expires.</summary>
public sealed record RemotePairingInfo(string Url, string Code, DateTimeOffset Expires, DateTimeOffset ManualExpires);

/// <summary>What became of the device that used the pairing window (commands.ts: RemoteStatus.pairingState). For the PC's own
/// interface only: the device learns nothing but the server's answer to it (pairWait, then paired or a close).</summary>
public static class RemotePairStates
{
    /// <summary>Its proof was right: the PC asks the person in the host's own window (RemotePairPrompt).</summary>
    public const string Asking = "asking";
    /// <summary>The person did not allow it.</summary>
    public const string Declined = "declined";
    /// <summary>The question ended without an answer (the device left, the time ran out, the server stopped), or the device
    /// was allowed and could not be stored.</summary>
    public const string Ended = "ended";
}

/// <summary>The optional remote access over a private VPN ("Fernzugriff"; commands.ts: RemoteVpnStatus): the switch
/// ("Zugriff über VPN erlauben", <paramref name="Enabled"/>), whether the VPN listener runs (<paramref name="Listening"/>)
/// or why not (<paramref name="Reason"/>), the tailnet address it uses or would use (<paramref name="Address"/>), its own
/// firewall rule ("ok", "missing", "unknown"), the Windows profile of the Tailscale adapter (information only: the VPN
/// listener does not need "Privat"), whether a Tailscale adapter is listed and up, and the MagicDNS name the person set
/// (<paramref name="Name"/>, or null).</summary>
public sealed record RemoteVpnInfo(bool Enabled, bool Listening, string? Address, string? Reason, string Firewall, string Category,
    bool AdapterFound, bool AdapterUp, string? Name);

/// <summary>A network adapter with a private LAN address the server could listen on ("Schnittstelle").</summary>
public sealed record RemoteInterfaceInfo(string Id, string Name, string Address);

/// <summary>The USB mode (commands.ts: RemoteUsbStatus): switched on in remote.json (<paramref name="Enabled"/>), its
/// 127.0.0.1 listener runs (<paramref name="Listening"/>) or why not (<paramref name="Reason"/>: "portInUse",
/// "portReserved", "notAvailable"), and the adb side (<see cref="UsbStatus"/>: "unknown" until adb was looked for).</summary>
public sealed record RemoteUsbInfo(bool Enabled, bool Listening, string? Reason, string Adb, string? Source, IReadOnlyList<UsbDevice> Devices, bool Reverse)
{
    /// <summary>The download of the Android tools (null: none since EmberDeck started).</summary>
    public RemoteAdbDownload? Download { get; init; }
    /// <summary>The last time EmberDeck opened the pairing page on a phone (null: not in this run).</summary>
    public RemoteUsbOpened? Opened { get; init; }

    public static RemoteUsbInfo Of(bool enabled, bool listening, string? reason, UsbStatus adb, RemoteAdbDownload? download = null, RemoteUsbOpened? opened = null) =>
        new(enabled, listening, reason, adb.Adb, adb.Source, adb.Devices, adb.Reverse) { Download = download, Opened = opened };
}

/// <summary>The download of Google's platform-tools (AdbDownloader): "running" with bytes so far and in all, "failed"
/// with the reason (<see cref="AdbDownloadException.Code"/>), or "done".</summary>
public sealed record RemoteAdbDownload(string State, long Done, long Total, string? Error);

/// <summary>EmberDeck asked the phone with this serial to open the pairing page: Android took the intent
/// (<paramref name="Ok"/>; false: no app, intent refused) and what came of it (<paramref name="State"/>, one of
/// <see cref="RemoteUsbOpenStates"/>; <paramref name="Code"/>: the server's refusal code from
/// <see cref="RemoteRefusalCodes"/> for "refused", else null). Holds no address and no secret.</summary>
public sealed record RemoteUsbOpened(string Serial, bool Ok, string State, string? Code = null);

/// <summary>What became of the pairing page opened over the cable (commands.ts: RemoteUsbStatus.opened.state).</summary>
public static class RemoteUsbOpenStates
{
    /// <summary>adb is asked, or Android took the intent and the server waits for the app's request.</summary>
    public const string Opening = "opening";
    /// <summary>The page this opening sent to the phone paired over the cable with exactly its one-time cable secret
    /// (RemotePairing.CableProven): that phone's app reached EmberDeck; the PC now asks with the comparison code.</summary>
    public const string Confirmed = "confirmed";
    /// <summary>A page went out with 200 on the loopback listener during the opening, but nothing says yet whose it is (a
    /// second phone on the cable reloading, a page on the PC itself on 127.0.0.1): "Seite geladen", not proof.</summary>
    public const string Loaded = "loaded";
    /// <summary>The server refused the page on the loopback listener (the code says why).</summary>
    public const string Refused = "refused";
    /// <summary>Android took the intent but no request for the page came within RemoteController.OpenWindow (a browser
    /// that blocks it, another app took the link, the adb rule is gone). Only an interim state: a page or pairing that
    /// arrives later, while the cable secret is valid, still turns it into "loaded" or "confirmed".</summary>
    public const string NoResponse = "noResponse";
    /// <summary>Android did not take the intent (no app, adb failed).</summary>
    public const string Failed = "failed";

    public static readonly IReadOnlyList<string> All = [Opening, Confirmed, Loaded, Refused, NoResponse, Failed];
}

/// <summary>What the settings and the window of "Handy &amp; Tablet" show (commands.ts: RemoteStatus).
/// <paramref name="InterfaceId"/> is the adapter chosen in remote.json (null = automatically);
/// <paramref name="AddressChangedAt"/> is when the server came back on another address than before (the paired devices
/// still look for the old one), null again after the next pairing; <paramref name="Usb"/> the USB mode;
/// <paramref name="Diagnostics"/> the automatic diagnosis ("remote.diagnose", RemoteDiagnosis.cs; null where no
/// controller builds it).</summary>
public sealed record RemoteStatus(
    string Usage, bool Enabled, bool Listening, string? Address, int Port, string? InterfaceId, string? Reason, string Firewall, string Category,
    bool Isolated, bool StartHidden, RemotePairingInfo? Pairing, RemoteDeviceInfo[] Devices, RemoteInterfaceInfo[] Interfaces,
    DateTimeOffset? AddressChangedAt = null, RemoteUsbInfo? Usb = null, RemoteDiagnosticsView? Diagnostics = null)
{
    /// <summary>"App automatisch aktualisieren" (<see cref="RemoteConfig.AppAutoUpdate"/>).</summary>
    public bool AppAutoUpdate { get; init; } = true;

    /// <summary>Who has the port while a listener cannot have it ("portInUse", "portReserved"); null: nobody Windows can name.</summary>
    public RemotePortHolder? PortHolder { get; init; }

    /// <summary>What became of the device that used the last pairing window (<see cref="RemotePairStates"/>); null while none
    /// did, once it is stored, and as soon as another window is opened or this one is ended.</summary>
    public string? PairingState { get; init; }

    /// <summary>Which screen the phone says it shows while the pairing window is open (<see cref="RemotePairSteps"/>: "home",
    /// "code"); null while it said nothing. A hint for the dialog's pages, never more.</summary>
    public string? PairingStep { get; init; }

    /// <summary>How many paired devices the one-time raise of the rights gave more (F2), while the card about it in "Handy
    /// &amp; Tablet" is not closed ("remote.defaults" <c>noticeSeen</c>); null: no card (<see cref="RemoteConfig.GrantsNotice"/>).</summary>
    public int? GrantsRaised { get; init; }

    /// <summary>The remote access over a private VPN (<see cref="RemoteVpnInfo"/>); null where no controller builds it.</summary>
    public RemoteVpnInfo? Vpn { get; init; }
}

/// <summary>Builds the status for the interface from the configuration and the paired devices.</summary>
public static class RemoteStatusView
{
    private static readonly (RemoteScopes Flag, string Name)[] ScopeNames =
    [
        (RemoteScopes.System, "system"), (RemoteScopes.Media, "media"), (RemoteScopes.Weather, "weather"),
        (RemoteScopes.Games, "games"), (RemoteScopes.HomeAssistant, "homeAssistant"), (RemoteScopes.Agents, "agents"),
        (RemoteScopes.Calendar, "calendar"), (RemoteScopes.Notes, "notes"), (RemoteScopes.Photos, "photos"),
        (RemoteScopes.Notifications, "notifications"), (RemoteScopes.DiscordVoice, "discordVoice"),
        (RemoteScopes.Friends, "friends"), (RemoteScopes.Windows, "windows"),
    ];

    public static string TierText(RemoteTier tier) => tier switch
    {
        RemoteTier.Control => "control",
        RemoteTier.Launch => "launch",
        _ => "view",
    };

    /// <summary>The tier for "view", "control" or "launch"; anything else is none (null).</summary>
    public static RemoteTier? ParseTier(string? text) => text switch
    {
        "view" => RemoteTier.View,
        "control" => RemoteTier.Control,
        "launch" => RemoteTier.Launch,
        _ => null,
    };

    public static string[] ScopeTexts(RemoteScopes scopes) => [.. ScopeNames.Where(s => scopes.HasFlag(s.Flag)).Select(s => s.Name)];

    /// <summary>The data areas named in <paramref name="names"/>; null when one of them is not a data area.</summary>
    public static RemoteScopes? ParseScopes(IEnumerable<string?> names)
    {
        var scopes = RemoteScopes.None;
        foreach (var name in names)
        {
            var match = ScopeNames.FirstOrDefault(s => s.Name == name);
            if (match.Name == null) return null;
            scopes |= match.Flag;
        }
        return scopes;
    }

    public static RemoteDeviceInfo Info(RemoteDevice device, bool connected = false, bool secure = false) => new(
        device.Id, device.Name, device.Form, TierText(device.Tier), ScopeTexts(device.Scopes), device.HaScripts, device.PcActions, device.LayoutId,
        device.LastViewport, connected, secure, device.PairedAt, device.LastSeen)
    {
        PcControl = device.PcControl, DiscordControl = device.DiscordControl, AgentApprovals = device.AgentApprovals,
        Files = device.Files, PhoneNotices = device.PhoneNotices,
        InterfaceDesign = device.InterfaceDesign, LastClient = device.LastClient,
        PreferredOrientation = device.PreferredOrientation,
    };

    /// <summary>The status while no server runs: not listening, reason "notAvailable".</summary>
    public static RemoteStatus Unavailable(RemoteConfig config, IEnumerable<RemoteDevice> devices, bool isolated) => new(
        RemoteConfig.UsageText(config.Usage), false, false, null, config.Port, config.InterfaceId, "notAvailable", "unknown", "unknown",
        isolated, config.StartHidden, null, [.. devices.Select(d => Info(d))], [], null, RemoteUsbInfo.Of(config.UsbEnabled, false, null, UsbStatus.Unknown))
    {
        AppAutoUpdate = config.AppAutoUpdate,
    };

    /// <summary>"private", "public", "domain" or "unknown".</summary>
    public static string CategoryText(NetworkCategory category) => category switch
    {
        NetworkCategory.Private => "private",
        NetworkCategory.Public => "public",
        NetworkCategory.Domain => "domain",
        _ => "unknown",
    };

    /// <summary>"ok", "missing" or "unknown" (not read yet, or the firewall could not be read).</summary>
    public static string FirewallText(bool? rule) => rule switch
    {
        true => "ok",
        false => "missing",
        null => "unknown",
    };
}

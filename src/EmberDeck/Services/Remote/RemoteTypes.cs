using System.Net;

namespace EmberDeck.Services.Remote;

// Shared shapes of the phone and tablet display ("Fernanzeige"). Kept in one file so the parallel parts of the feature
// (security, pairing, projection, commands, sessions, server) agree on them. No behaviour here.

/// <summary>Where EmberDeck is shown: the panel next to the PC, phones and tablets, or both. Stored in remote.json, never in
/// the profile (a profile switch or import must not change it).</summary>
public enum RemoteUsage { Panel, Devices, Both }

/// <summary>What a paired device may do. Checked by the host for every message.</summary>
public enum RemoteTier
{
    /// <summary>Sees the cleaned state; may only ask for data.</summary>
    View,
    /// <summary>Also controls harmless things: media, volume, Home Assistant entities on its dashboard, sleep timer.</summary>
    Control,
    /// <summary>Also starts saved tiles by id, over USB and (ruling R44) over Wi-Fi; never while Windows is locked.</summary>
    Launch,
}

/// <summary>Data areas a device may see. Everything off is cut from the state before it leaves the PC.</summary>
[Flags]
public enum RemoteScopes
{
    None = 0,
    System = 1,
    Media = 2,
    Weather = 4,
    Games = 8,
    HomeAssistant = 16,
    Agents = 32,
    Calendar = 64,
    Notes = 128,
    Photos = 256,
    Notifications = 512,
    DiscordVoice = 1024,
    /// <summary>Steam friends (names, status, the game they play): the friends widget (E10).</summary>
    Friends = 2048,
    /// <summary>Window titles of the PC: the window switcher (E10).</summary>
    Windows = 4096,
    /// <summary>The areas a device without device defaults sees (<see cref="RemoteDefaults.Conservative"/>); calendar,
    /// notes, photos, notifications, Discord voice, Steam friends and windows stay off.</summary>
    Default = System | Media | Weather | Games | HomeAssistant | Agents,
    /// <summary>Every data area (all 13): "Alle Datenbereiche" of the pairing dialog, the installer and the setup.</summary>
    All = System | Media | Weather | Games | HomeAssistant | Agents | Calendar | Notes | Photos | Notifications | DiscordVoice | Friends | Windows,
}

/// <summary>The CSS viewport a device reported (for "size like the device" in the preview).</summary>
public sealed record Viewport(int W, int H, double Dpr);

/// <summary>One paired phone or tablet, as remote-devices.bin (DPAPI) keeps it. <paramref name="Form"/> is "phone" or
/// "tablet"; <paramref name="LayoutId"/> names an entry of profile.deviceLayouts (null = none assigned yet);
/// <paramref name="Key"/> is the 256-bit device key and never leaves this PC.</summary>
public sealed record RemoteDevice(
    string Id,
    string Name,
    string Form,
    RemoteTier Tier,
    RemoteScopes Scopes,
    bool HaScripts,
    string? LayoutId,
    Viewport? LastViewport,
    byte[] Key,
    DateTimeOffset PairedAt,
    DateTimeOffset LastSeen)
{
    /// <summary>"PC-Aktionen" (ruling R42): with at least <see cref="RemoteTier.Control"/>, the device may run the actions of
    /// the PC actions widget (lock, screens off, sleep, hibernate, sign out, restart, shut down). Off for every new device
    /// and for a stored one without the field.</summary>
    public bool PcActions { get; init; }

    /// <summary>"PC-Steuerung" (E10): with at least <see cref="RemoteTier.Control"/>, brightness, "Nicht stören", power
    /// plan, OLED protection, kitchen timer and window switcher. Off for a stored device without the field.</summary>
    public bool PcControl { get; init; }

    /// <summary>"Discord bedienen" (E10): with at least <see cref="RemoteTier.Control"/>, microphone, sound and joining or
    /// leaving a voice channel. Off for a stored device without the field.</summary>
    public bool DiscordControl { get; init; }

    /// <summary>"KI-Freigaben" (E10): with at least <see cref="RemoteTier.Control"/>, allow or deny the requests of Claude
    /// Code and Codex. Off for a stored device without the field.</summary>
    public bool AgentApprovals { get; init; }

    /// <summary>What the device last said it runs as, from its hello (e.g. "app 1.0.0 · WebView 124"; null: a browser or
    /// not known): for display and diagnosis only, never for a security decision.</summary>
    public string? LastClient { get; init; }
}

/// <summary>How a device paired (PendingPair.Via, PairRequest.Via, the pairing dialog).</summary>
public static class RemotePairVia
{
    /// <summary>The QR code.</summary>
    public const string Qr = "qr";
    /// <summary>The short code typed by hand.</summary>
    public const string Code = "code";
    /// <summary>The page EmberDeck opened in the phone's browser over the USB cable.</summary>
    public const string Cable = "cable";
    /// <summary>The EmberDeck app on an Android phone, opened by EmberDeck over the USB cable.</summary>
    public const string App = "app";

    public static readonly IReadOnlyList<string> All = [Qr, Code, Cable, App];
}

/// <summary>The EmberDeck app on one Android device on the cable (UsbDevice.App; commands.ts: RemoteAppState).
/// <paramref name="State"/> is one of <see cref="AndroidAppStates"/>; <paramref name="Installed"/> the version code on the
/// device (null: none or not known); <paramref name="Shipped"/> the version code of the APK in this EmberDeck (0 when
/// <see cref="AndroidAppStates.Unavailable"/>); <paramref name="Code"/> the last error code (E-APP-…) or null.</summary>
public sealed record AndroidAppState(string State, int? Installed, int Shipped, string? Code)
{
    /// <summary>The version name of the app on the device ("1.0.0"; ruling R16), or null when not known.</summary>
    public string? InstalledName { get; init; }
    /// <summary>The version name of the APK this EmberDeck ships, or null when not known.</summary>
    public string? ShippedName { get; init; }
}

/// <summary>What <see cref="AndroidAppState.State"/> says.</summary>
public static class AndroidAppStates
{
    /// <summary>Not installed on the device.</summary>
    public const string Missing = "missing";
    /// <summary>Installed with the version this EmberDeck ships.</summary>
    public const string Current = "current";
    /// <summary>Installed, older than the one this EmberDeck ships.</summary>
    public const string Outdated = "outdated";
    /// <summary>Installed, newer than the one this EmberDeck ships (an older EmberDeck on this PC).</summary>
    public const string Newer = "newer";
    /// <summary>EmberDeck installs or updates it right now.</summary>
    public const string Installing = "installing";
    /// <summary>The last install or update failed (<see cref="AndroidAppState.Code"/> says why).</summary>
    public const string Failed = "failed";
    /// <summary>This build of EmberDeck has no APK (or its checksum does not match).</summary>
    public const string Unavailable = "unavailable";

    public static readonly IReadOnlyList<string> All = [Missing, Current, Outdated, Newer, Installing, Failed, Unavailable];
}

/// <summary>The address the local server listens on: a private LAN address, or 127.0.0.1 for the USB mode
/// (<paramref name="Loopback"/>), or the tailnet address of the optional remote access over a private VPN
/// (<see cref="Vpn"/>).</summary>
public sealed record RemoteBinding(IPAddress Address, int Port, bool Loopback)
{
    /// <summary>The VPN listener ("Fernzugriff"): <see cref="Address"/> is a tailnet address
    /// (RemoteSecurity.IsTailnetAddress) on the Tailscale adapter; never together with <see cref="Loopback"/>.</summary>
    public bool Vpn { get; init; }

    /// <summary>For the VPN listener only: the PC's MagicDNS name the Host check accepts beside the address (lower case,
    /// RemoteSecurity.NormalizeTailnetName), or null.</summary>
    public string? DnsName { get; init; }
}

/// <summary>The fixed words for a listener in refusals, phone reports and the diagnosis: the LAN listener, the USB mode's
/// 127.0.0.1 listener and the VPN listener of the remote access.</summary>
public static class RemoteListeners
{
    public const string Lan = "lan";
    public const string Loopback = "loopback";
    public const string Vpn = "vpn";

    public static readonly IReadOnlyList<string> All = [Loopback, Lan, Vpn];

    /// <summary>The word for a binding.</summary>
    public static string Of(RemoteBinding binding) => binding.Loopback ? Loopback : binding.Vpn ? Vpn : Lan;
}

/// <summary>The connected device a remote command comes from. RemoteSession implements it; RemoteCommands only reads
/// it. Lease holder for this caller: <c>Holders.Remote(SessionId)</c>.</summary>
public interface IRemoteCaller
{
    string SessionId { get; }
    RemoteDevice Device { get; }
    RemoteTier Tier { get; }
    RemoteScopes Scopes { get; }
    /// <summary>Opaque ids of this session (audio devices and sessions, Home Assistant entities, games …).</summary>
    RemoteHandles Handles { get; }
    /// <summary>True over loopback (USB mode) or, later, TLS. Since ruling R44 no command depends on it (starting tiles
    /// works over Wi-Fi too); the page shows it ("Unverschlüsselt (WLAN)") and keeps the screen on over USB.</summary>
    bool Secure { get; }
}

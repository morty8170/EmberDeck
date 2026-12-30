using System.Net;

namespace EmberDeck.Services.Remote;

// Shared shapes of the phone and tablet display ("Fernanzeige"). Kept in one file so the parallel parts of the feature
// (security, pairing, projection, commands, sessions, server) agree on them. No behaviour here but
// the limits of a reported screen size.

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

/// <summary>The CSS viewport a device reported (for "size like the device" in the preview). Every way in (the hello frame
/// over the socket and over HTTP, a session's "vis" frames, the stored record) takes a size through <see cref="Side"/> and
/// <see cref="Usable"/>, so one limit holds everywhere.</summary>
public sealed record Viewport(int W, int H, double Dpr)
{
    /// <summary>The CSS pixels a side of a phone or tablet has: below, a keyboard covers the page or the window is not
    /// laid out yet; above, it is no phone or tablet. The interface draws the same sizes (deviceSizes.ts fromDevice).</summary>
    public const int MinSide = 240, MaxSide = 4096;
    /// <summary>The largest pixel ratio that counts.</summary>
    public const double MaxDpr = 10;

    /// <summary>A reported side within the limits, else null.</summary>
    internal static int? Side(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue<int>(out var side) && side is >= MinSide and <= MaxSide ? side : null;

    /// <summary>A reported pixel ratio within the limits, else 1.</summary>
    internal static double Ratio(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue<double>(out var ratio) && ratio is > 0 and <= MaxDpr ? ratio : 1;

    /// <summary><paramref name="viewport"/> when its size and ratio are within the limits (its screen without what is not),
    /// else null.</summary>
    internal static Viewport? Usable(Viewport? viewport) =>
        viewport is { W: >= MinSide and <= MaxSide, H: >= MinSide and <= MaxSide, Dpr: > 0 and <= MaxDpr } ? viewport with { Screen = DeviceScreen.Usable(viewport.Screen) } : null;

    /// <summary>What is known after a report: the reported size when it is usable, else the one before; a report without a
    /// platform (a browser that shows itself as a desktop) keeps the last known one, since a pairing never moves to another
    /// device. Its screen: <see cref="DeviceScreen.Known"/>.</summary>
    internal static Viewport? Known(Viewport? reported, Viewport? before)
    {
        var last = Usable(before);
        return Usable(reported) is { } now ? now with { Platform = now.Platform ?? last?.Platform, Screen = DeviceScreen.Known(now.Screen, last?.Screen) } : last;
    }

    /// <summary>Generic preview frame only. Never used for access decisions, no model or user-agent string.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Platform { get; init => field = value is "ios" or "android" ? value : null; }

    /// <summary>The device's whole screen and its page for each way it has been held (null: never said). For the preview only,
    /// as <see cref="Platform"/>.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public DeviceScreen? Screen { get; init; }
}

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
    /// the PC actions widget (lock, screens off, sleep, hibernate, sign out, restart, shut down) and confirm an EmberDeck
    /// update that is ready on the PC (RemoteCommands.Update.cs). A new device gets what the
    /// device defaults say (<see cref="RemoteDefaults"/>); off for a stored one without the field.</summary>
    public bool PcActions { get; init; }

    /// <summary>"PC-Steuerung" (E10): with at least <see cref="RemoteTier.Control"/>, brightness, "Nicht stören", power
    /// plan, OLED protection, kitchen timer, window switcher, HDR and capture. Off for a stored device without the
    /// field.</summary>
    public bool PcControl { get; init; }

    /// <summary>"Discord bedienen" (E10): with at least <see cref="RemoteTier.Control"/>, microphone, sound, looking through
    /// servers and voice channels, joining, leaving and keeping one as a favourite. Off for a stored device without the
    /// field.</summary>
    public bool DiscordControl { get; init; }

    /// <summary>"KI-Freigaben" (E10): with at least <see cref="RemoteTier.Control"/>, allow or deny the requests of Claude
    /// Code and Codex. Off for a stored device without the field.</summary>
    public bool AgentApprovals { get; init; }

    /// <summary>"Dateien an den PC senden" (0.36): with at least <see cref="RemoteTier.Control"/>, send files into the one
    /// folder of their own on the PC. Off for a stored device without the field.</summary>
    public bool Files { get; init; }

    /// <summary>"Mitteilungen dieses Handys zeigen" (0.36): the PC takes the notifications this phone sends and shows them. A
    /// switch of its own in the device's settings: off for every device, in no default, not in the installer or the pairing
    /// dialog, not part of "Alles erlauben" (it is not in <see cref="RemoteDefaults"/> at all), and no update switches it on.
    /// Counts from <see cref="RemoteTier.Control"/> on like every right of its own.</summary>
    public bool PhoneNotices { get; init; }

    /// <summary>Optional design override for this pairing, independent of the shared layout.</summary>
    public string? InterfaceDesign { get; init; }
    internal static string? DesignOrNull(string? value) => value is "classic" or "glass" ? value : null;
    /// <summary>Initial view in the PC layout editor for this pairing; never a lock on the device.</summary>
    public string? PreferredOrientation { get; init; }
    internal static string? OrientationOrNull(string? value) => value is "portrait" or "landscape" ? value : null;

    /// <summary>What the device last said it runs as, from its hello (e.g. "app 1.0.0 · WebView 124"; null: a browser or
    /// not known): for display and diagnosis only, never for a security decision.</summary>
    public string? LastClient { get; init; }

    /// <summary>The Wi-Fi address of this PC the EmberDeck app on this device last got over the cable
    /// (AndroidApp.LanFor); "" when there was none to give (no LAN listener ran then); null when not known (a browser, or
    /// paired before EmberDeck kept it). Only to tell whether plugging the phone in helps, never for a decision about rights.</summary>
    public string? AppLan { get; init; }
}

/// <summary>How a device paired (PendingPair.Via, PairRequest.Via, the pairing dialog).</summary>
public static class RemotePairVia
{
    /// <summary>The QR code.</summary>
    public const string Qr = "qr";
    /// <summary>The short code typed by hand.</summary>
    public const string Code = "code";
    /// <summary>A one-time secret for the cable that names no app (EmberDeck itself opens only <see cref="App"/>).</summary>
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

/// <summary>The EmberDeck app this EmberDeck ships, as the ready frame tells every device: its version code, and whether
/// plugging the phone in updates an older one by itself ("App automatisch aktualisieren").</summary>
public sealed record RemoteShippedApp(int VersionCode, bool AutoUpdate);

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
    /// works over Wi-Fi too); the page's menu says it ("Unverschlüsselt (Heimnetz)") and keeps the screen on over USB.</summary>
    bool Secure { get; }
    /// <summary>The session is over: the device left, or its rights were changed on the PC (which ends its sessions). What
    /// still waits for its turn then no longer happens.</summary>
    bool Gone => false;
    /// <summary>The way the device came in by (<see cref="RemoteListeners"/>), said by the server's own listener,
    /// never by the device: once it is switched off at the PC, what the device started ends (RemoteController.StaysOn).</summary>
    string Listener => Secure ? RemoteListeners.Loopback : RemoteListeners.Lan;
}

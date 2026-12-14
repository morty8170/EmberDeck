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
    /// <summary>A new device sees these; calendar, notes, photos, notifications and Discord voice stay off.</summary>
    Default = System | Media | Weather | Games | HomeAssistant | Agents,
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
}

/// <summary>The address the local server listens on: a private LAN address, or 127.0.0.1 for the USB mode
/// (<paramref name="Loopback"/>).</summary>
public sealed record RemoteBinding(IPAddress Address, int Port, bool Loopback);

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

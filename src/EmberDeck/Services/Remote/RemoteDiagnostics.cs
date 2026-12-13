namespace EmberDeck.Services.Remote;

/// <summary>
/// The "Handy &amp; Tablet" part of "Problem melden" (facts.remote, written by ReportText): built from the status the
/// settings show (<see cref="RemoteStatus"/>) and the profile's device layouts, as an allowlist of states and counts.
/// Never an address, port, adapter, interface id, device name or id, USB serial number, key, pairing address or code,
/// layout name or adb folder. Every text is one of a fixed set of words ("other" for anything else), so no text from
/// elsewhere can end up in the report. There is no counter of refused connections to report (the server keeps none).
/// </summary>
public static class RemoteDiagnostics
{
    internal static readonly HashSet<string> Usages = ["panel", "devices", "both"];
    internal static readonly HashSet<string> Reasons =
    [
        RemoteReasons.Off, RemoteReasons.PublicProfile, RemoteReasons.AddressChanged, RemoteReasons.NoFirewallRule,
        RemoteReasons.PortInUse, RemoteReasons.PortReserved, RemoteReasons.NoAddress, RemoteReasons.NotAvailable,
    ];
    internal static readonly HashSet<string> FirewallStates = ["ok", "missing", "unknown"];
    internal static readonly HashSet<string> Categories = ["private", "public", "domain", "unknown"];
    internal static readonly HashSet<string> AdbStates = ["ok", "missing", "hashChanged", "versionMismatch", "failed", "unknown"];
    /// <summary>Where adb was found (AdbBridge.SourceText): a chosen folder, EmberDeck's own download, the Android SDK, an
    /// installation (winget, scoop, Chocolatey) or PATH.</summary>
    internal static readonly HashSet<string> AdbSources = ["chosen", "emberdeck", "androidSdk", "installed", "path"];
    internal static readonly string[] UsbDeviceStates = ["device", "unauthorized", "offline", "wireless"];
    internal static readonly string[] Tiers = ["view", "control", "launch"];
    /// <summary>The ways the server can be reachable (<c>bindKind</c>): the LAN listener, the USB mode's 127.0.0.1
    /// listener, both or none.</summary>
    internal static readonly HashSet<string> BindKinds = ["none", "lan", "loopback", "lan+loopback"];

    /// <summary>The section from the current status; when the status cannot be read (any failure but running out of
    /// memory), only why: <c>{ "unavailable": "error:&lt;Type&gt;" }</c>, so the rest of the report is still written. The
    /// failure is logged by its type.</summary>
    public static JsonObject Collect(Func<RemoteStatus> status, JsonNode? profile)
    {
        ArgumentNullException.ThrowIfNull(status);
        try { return From(status(), profile); }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Warn("report-remote", ex);
            var type = ex.GetType().Name;
            return new JsonObject { ["unavailable"] = "error:" + (type.Length <= 80 && type.All(c => char.IsAsciiLetterOrDigit(c) || c == '_') ? type : "other") };
        }
    }

    public static JsonObject From(RemoteStatus status, JsonNode? profile)
    {
        ArgumentNullException.ThrowIfNull(status);
        var usb = status.Usb;
        var loopback = usb?.Listening == true;
        var usbDevices = new JsonObject();
        foreach (var state in UsbDeviceStates) usbDevices[state] = usb?.Devices.Count(d => d.State == state) ?? 0;
        usbDevices["other"] = usb?.Devices.Count(d => !UsbDeviceStates.Contains(d.State)) ?? 0;
        var devices = new JsonObject { ["total"] = status.Devices.Length };
        foreach (var tier in Tiers) devices[tier] = status.Devices.Count(d => d.Tier == tier);
        var connected = status.Devices.Where(d => d.Connected).ToList();
        var layouts = profile?["deviceLayouts"] as JsonArray ?? [];
        return new JsonObject
        {
            ["usage"] = OneOf(status.Usage, Usages),
            ["enabled"] = status.Enabled,
            ["bindKind"] = (status.Listening, loopback) switch { (true, true) => "lan+loopback", (true, false) => "lan", (false, true) => "loopback", _ => "none" },
            ["listening"] = status.Listening,
            ["reason"] = OneOf(status.Reason, Reasons),
            ["firewallRule"] = OneOf(status.Firewall, FirewallStates),
            ["networkCategory"] = OneOf(status.Category, Categories),
            ["addressChanged"] = status.AddressChangedAt != null,
            ["usb"] = new JsonObject
            {
                ["enabled"] = usb?.Enabled == true,
                ["listening"] = loopback,
                ["reason"] = OneOf(usb?.Reason, Reasons),
                ["adb"] = OneOf(usb?.Adb ?? "unknown", AdbStates),
                ["source"] = OneOf(usb?.Source, AdbSources),
                ["reverse"] = usb?.Reverse == true,
                ["devices"] = usbDevices,
            },
            ["devices"] = devices,
            ["connected"] = new JsonObject
            {
                ["total"] = connected.Count, ["secure"] = connected.Count(d => d.Secure), ["insecure"] = connected.Count(d => !d.Secure),
            },
            ["layouts"] = new JsonObject
            {
                ["auto"] = layouts.Count(l => Mode(l) == "auto"), ["custom"] = layouts.Count(l => Mode(l) == "custom"),
            },
        };
    }

    /// <summary>The value when it is one of <paramref name="allowed"/>, "other" for any other text, null for none.</summary>
    private static string? OneOf(string? value, HashSet<string> allowed) => value is null ? null : allowed.Contains(value) ? value : "other";

    private static string? Mode(JsonNode? layout) =>
        layout?["mode"] is JsonValue value && value.TryGetValue<string>(out var mode) ? mode : null;
}

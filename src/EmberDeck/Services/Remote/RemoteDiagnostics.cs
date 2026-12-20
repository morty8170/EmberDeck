namespace EmberDeck.Services.Remote;

/// <summary>
/// The "Handy &amp; Tablet" part of "Problem melden" (facts.remote, written by ReportText): built from the status the
/// settings show (<see cref="RemoteStatus"/>) and the profile's device layouts, as an allowlist of states and counts.
/// Never an address, port, adapter, interface id, device name or id, USB serial number, key, pairing address or code,
/// layout name or adb folder. Every text is one of a fixed set of words ("other" for anything else), so no text from
/// elsewhere can end up in the report. With the server's <see cref="RemoteRefusalSnapshot"/> (or the status's diagnosis)
/// the section also holds <c>refusals</c>: a count per fixed reason code, the last refusal (code, route class, listener,
/// time) and when each listener last served the page – never a host, origin, header or path. <c>usb.opened</c> is the
/// state of the last opening over the cable; <c>diagnosis</c> the automatic diagnosis (checks with fixed parameter words,
/// phone reports with the device only as a number). <c>vpn</c> is the remote access over a private VPN as states and flags
/// (never its tailnet address or MagicDNS name). The EmberDeck app (Android app plan): <c>usb.apps</c> holds per device on
/// the cable only its app state, version codes and names and its code; <c>devices.apps</c> per paired device that signed
/// in as the app only the app's version and the WebView's major version – never a serial, model or name.
/// </summary>
public static class RemoteDiagnostics
{
    internal static readonly HashSet<string> Usages = ["panel", "devices", "both"];
    internal static readonly HashSet<string> Reasons =
    [
        RemoteReasons.Off, RemoteReasons.PublicProfile, RemoteReasons.AddressChanged, RemoteReasons.NoFirewallRule,
        RemoteReasons.PortInUse, RemoteReasons.PortReserved, RemoteReasons.NoAddress, RemoteReasons.NotAvailable,
        RemoteReasons.NoVpnAdapter, RemoteReasons.NoVpnAddress,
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
    public static JsonObject Collect(Func<RemoteStatus> status, JsonNode? profile, Func<RemoteRefusalSnapshot?>? refusals = null)
    {
        ArgumentNullException.ThrowIfNull(status);
        try { return From(status(), profile, refusals?.Invoke()); }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Warn("report-remote", ex);
            var type = ex.GetType().Name;
            return new JsonObject { ["unavailable"] = "error:" + (type.Length <= 80 && type.All(c => char.IsAsciiLetterOrDigit(c) || c == '_') ? type : "other") };
        }
    }

    /// <param name="refusals">The server's refusals (<see cref="RemoteServer.Refusals"/>); null takes them from the status's
    /// diagnosis (<see cref="RemoteDiagnosticsView.Refusals"/>) and leaves <c>refusals</c> out when that is missing too.</param>
    public static JsonObject From(RemoteStatus status, JsonNode? profile, RemoteRefusalSnapshot? refusals = null)
    {
        var facts = Base(status, profile);
        var view = refusals != null ? RemoteRefusalsView.From(refusals) : status.Diagnostics?.Refusals;
        if (view != null) facts["refusals"] = Refusals(view);
        if (status.Diagnostics is { } diagnosis) facts["diagnosis"] = Diagnosis(diagnosis);
        return facts;
    }

    internal static readonly HashSet<string> RefusalCodes = [.. RemoteRefusalCodes.All];
    internal static readonly HashSet<string> RouteClasses = [.. RemoteRouteClasses.All];
    internal static readonly HashSet<string> Listeners = [.. RemoteListeners.All];
    internal static readonly HashSet<string> OpenStates = [.. RemoteUsbOpenStates.All];
    internal static readonly HashSet<string> CheckIds = [.. RemoteCheckIds.All];
    internal static readonly HashSet<string> CheckStates = [.. RemoteCheckStates.All];
    internal static readonly HashSet<string> CheckCodes = [.. RemoteCheckCodes.All];
    internal static readonly HashSet<string> PhoneCodes = [.. RemotePhoneCodes.All, .. AndroidAppCodes.Reported];
    internal static readonly HashSet<string> AppStates = [.. AndroidAppStates.All];
    internal static readonly HashSet<string> AppCodes = [.. AndroidAppCodes.All];
    internal static readonly HashSet<string> PhoneStages = [.. RemotePhoneStages.All];
    /// <summary>The kind words a check may give for an adapter (never its name).</summary>
    internal static readonly HashSet<string> AdapterKinds = ["ethernet", "wifi", "virtual", "vpn", "other"];
    /// <summary>At most this many checks and phone reports in the report.</summary>
    internal const int MaxChecks = 32, MaxPhone = RemotePhoneLog.Capacity;

    /// <summary>A check parameter's value when it is one of the words its name allows ("count": digits only), "other" for
    /// anything else – so a parameter can never carry an adapter or host name, even one that passes the contract's pattern.</summary>
    internal static string ParamValue(string name, string? value)
    {
        if (value is null) return "other";
        HashSet<string>? allowed = name switch
        {
            RemoteCheckParams.Category => Categories,
            RemoteCheckParams.AdapterKind => AdapterKinds,
            RemoteCheckParams.Reason => Reasons,
            RemoteCheckParams.Refusal => RefusalCodes,
            RemoteCheckParams.Route => RouteClasses,
            RemoteCheckParams.Listener => Listeners,
            RemoteCheckParams.BootCode => PhoneCodes,
            RemoteCheckParams.Stage => PhoneStages,
            RemoteCheckParams.AppCode => AppCodes,
            _ => null,
        };
        if (allowed != null) return allowed.Contains(value) ? value : "other";
        return name == RemoteCheckParams.Count && value.Length is > 0 and <= 9 && value.All(char.IsAsciiDigit) ? value : "other";
    }

    /// <summary>The refusals as fixed words, counts and UTC times to the second.</summary>
    private static JsonObject Refusals(RemoteRefusalsView view)
    {
        var counts = new JsonObject();
        foreach (var code in RemoteRefusalCodes.All) counts[code] = Count(view.Counts, code);
        var last = view.Last is { } refusal
            ? new JsonObject
            {
                ["code"] = OneOf(refusal.Code, RefusalCodes),
                ["route"] = OneOf(refusal.RouteClass, RouteClasses),
                ["listener"] = OneOf(refusal.Listener, Listeners),
                ["at"] = Time(refusal.At),
            }
            : null;
        return new JsonObject
        {
            ["total"] = RemoteRefusalCodes.All.Sum(c => Count(view.Counts, c)),
            ["counts"] = counts,
            ["last"] = last,
            ["documentServed"] = new JsonObject { ["loopback"] = Time(view.DocumentServed?.Loopback), ["lan"] = Time(view.DocumentServed?.Lan), ["vpn"] = Time(view.DocumentServed?.Vpn) },
        };
    }

    private static long Count(IReadOnlyDictionary<string, long>? counts, string code) =>
        counts != null && counts.TryGetValue(code, out var n) && n > 0 ? n : 0;

    /// <summary>The automatic diagnosis: whether it runs, when the last run ended, each check (id, state, code and only the
    /// allowed parameters) and the phones' reports. A phone is only "device 1, 2, …" in the order of its first report
    /// here (newest first); never its id or name.</summary>
    private static JsonObject Diagnosis(RemoteDiagnosticsView view)
    {
        var checks = new JsonArray();
        foreach (var check in (view.Checks ?? []).Where(c => c != null).Take(MaxChecks))
        {
            JsonObject? parameters = null;
            if (check.Params is { Count: > 0 })
            {
                parameters = [];
                foreach (var name in RemoteCheckParams.All)
                    if (check.Params.TryGetValue(name, out var value)) parameters[name] = ParamValue(name, value);
            }
            checks.Add(new JsonObject
            {
                ["id"] = OneOf(check.Id, CheckIds),
                ["state"] = OneOf(check.State, CheckStates),
                ["code"] = OneOf(check.Code, CheckCodes),
                ["params"] = parameters,
            });
        }
        var numbers = new Dictionary<string, int>(StringComparer.Ordinal);
        var phone = new JsonArray();
        foreach (var report in (view.Phone ?? []).Where(r => r != null).Take(MaxPhone))
        {
            var key = report.DeviceId ?? "";
            if (!numbers.TryGetValue(key, out var number)) numbers[key] = number = numbers.Count + 1;
            phone.Add(new JsonObject
            {
                ["device"] = number,
                ["code"] = OneOf(report.Code, PhoneCodes),
                ["stage"] = OneOf(report.Stage, PhoneStages),
                ["listener"] = OneOf(report.Listener, Listeners),
                ["at"] = Time(report.At),
            });
        }
        return new JsonObject
        {
            ["running"] = view.Running,
            ["lastRun"] = Time(view.LastRun),
            ["checks"] = checks,
            ["phone"] = phone,
        };
    }

    private static string? Time(DateTimeOffset? at) =>
        at?.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture);

    private static JsonObject Base(RemoteStatus status, JsonNode? profile)
    {
        ArgumentNullException.ThrowIfNull(status);
        var usb = status.Usb;
        var loopback = usb?.Listening == true;
        var usbDevices = new JsonObject();
        foreach (var state in UsbDeviceStates) usbDevices[state] = usb?.Devices.Count(d => d.State == state) ?? 0;
        usbDevices["other"] = usb?.Devices.Count(d => !UsbDeviceStates.Contains(d.State)) ?? 0;
        var devices = new JsonObject { ["total"] = status.Devices.Length };
        foreach (var tier in Tiers) devices[tier] = status.Devices.Count(d => d.Tier == tier);
        // The EmberDeck app: what the hello of each paired device said (its version and the WebView's), nothing of the device.
        devices["apps"] = new JsonArray([.. status.Devices.Select(d => ClientVersions(d.LastClient)).OfType<(string Version, string WebView)>()
            .Take(MaxApps).Select(v => (JsonNode)new JsonObject { ["version"] = v.Version, ["webview"] = v.WebView })]);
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
                // The EmberDeck app of each device on the cable: state, versions and code – never the serial or the model.
                ["apps"] = new JsonArray([.. (usb?.Devices ?? []).Where(d => d.State == "device" && d.App != null).Take(MaxApps).Select(d => (JsonNode)AppFacts(d.App!))]),
                // The last opening of the pairing page over the cable: its state and the refusal code, never the serial.
                ["opened"] = usb?.Opened is { } opened
                    ? new JsonObject { ["state"] = OneOf(opened.State, OpenStates), ["ok"] = opened.Ok, ["code"] = OneOf(opened.Code, RefusalCodes) }
                    : null,
            },
            // The remote access over a private VPN: states and flags only – never the tailnet address or the MagicDNS name.
            ["vpn"] = status.Vpn is { } vpn
                ? new JsonObject
                {
                    ["enabled"] = vpn.Enabled,
                    ["listening"] = vpn.Listening,
                    ["reason"] = OneOf(vpn.Reason, Reasons),
                    ["firewallRule"] = OneOf(vpn.Firewall, FirewallStates),
                    ["networkCategory"] = OneOf(vpn.Category, Categories),
                    ["adapterFound"] = vpn.AdapterFound,
                    ["adapterUp"] = vpn.AdapterUp,
                    ["address"] = vpn.Address != null,
                    ["name"] = vpn.Name != null,
                }
                : null,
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

    /// <summary>At most this many app entries (devices on the cable, paired devices with the app) in the report.</summary>
    internal const int MaxApps = 16;

    /// <summary>One device's app on the cable as facts: its state and code as fixed words, the version codes, the version
    /// names only as <see cref="Version"/> allows them.</summary>
    private static JsonObject AppFacts(AndroidAppState app) => new()
    {
        ["state"] = OneOf(app.State, AppStates),
        ["installed"] = app.Installed,
        ["shipped"] = app.Shipped,
        ["installedName"] = Version(app.InstalledName),
        ["shippedName"] = Version(app.ShippedName),
        ["code"] = OneOf(app.Code, AppCodes),
    };

    /// <summary>A version name fit for the report: a valid one (AndroidApp.ValidVersionName) that holds nothing that reads
    /// as an IPv4 address; null otherwise.</summary>
    internal static string? Version(string? name) =>
        AndroidApp.ValidVersionName(name) && !System.Text.RegularExpressions.Regex.IsMatch(name!, @"[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+") ? name : null;

    /// <summary>The app's version and the WebView's major version from what a device's hello said
    /// (RemoteServer.ReadClient: "app &lt;version&gt; · WebView &lt;major&gt;"); null for anything else (a browser).</summary>
    internal static (string Version, string WebView)? ClientVersions(string? client)
    {
        if (client is null || !client.StartsWith("app ", StringComparison.Ordinal)) return null;
        var parts = client["app ".Length..].Split(" · WebView ", StringSplitOptions.None);
        return parts.Length == 2 && Version(parts[0]) is { } version && parts[1].Length is > 0 and <= 4 && parts[1].All(char.IsAsciiDigit)
            ? (version, parts[1]) : null;
    }

    /// <summary>The value when it is one of <paramref name="allowed"/>, "other" for any other text, null for none.</summary>
    private static string? OneOf(string? value, HashSet<string> allowed) => value is null ? null : allowed.Contains(value) ? value : "other";

    private static string? Mode(JsonNode? layout) =>
        layout?["mode"] is JsonValue value && value.TryGetValue<string>(out var mode) ? mode : null;
}

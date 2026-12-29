namespace EmberDeck.Services.Remote;

/// <summary>
/// How this PC uses EmberDeck and how the local server for phones and tablets is set up. Lives in remote.json in the data
/// folder, never in profile.json, an export, a backup, a profile slot or the diagnosis: a profile switch or import must
/// not switch anything on (SR-01). Off by default. Copies with their own data folder (tests, showcase, dev copy) read
/// and write their own file the same way; only automatic firewall changes are left out for them (FirewallRule).
/// </summary>
/// <param name="Usage">Panel next to the PC (default), phones and tablets, or both.</param>
/// <param name="Enabled">The local server may run (only together with a usage that includes devices).</param>
/// <param name="Port">TCP port of the local server, <see cref="DefaultPort"/> unless changed in the settings.</param>
/// <param name="InterfaceId">The chosen network adapter (Windows interface id); null = choose automatically.</param>
/// <param name="StartHidden">Autostart without a panel starts hidden in the notification area.</param>
/// <param name="UsbEnabled">The USB mode (adb reverse to 127.0.0.1) is allowed.</param>
/// <param name="Adb">The platform-tools folder the person chose for the USB mode, with the SHA-256 of its files at that
/// moment (AdbLocator.Choose); null: adb from PATH or the Android SDK.</param>
public sealed record RemoteConfig(RemoteUsage Usage, bool Enabled, int Port, string? InterfaceId, bool StartHidden, bool UsbEnabled, AdbChoice? Adb = null)
{
    /// <summary>The rights a newly paired device gets ("deviceDefaults", E7); missing or damaged:
    /// <see cref="RemoteDefaults.Conservative"/>.</summary>
    public RemoteDefaults DeviceDefaults { get; init; } = RemoteDefaults.Conservative;

    /// <summary>Which state of the device rights this file has seen ("grantsVersion"): missing = 1, from before device
    /// defaults; <see cref="CurrentGrantsVersion"/> once every step for existing devices (RemoteController.GrantsSteps; the
    /// first is the one-time raise, F2) or a new install's choice is in place. Read as the higher of remote.json and <see cref="GrantsFileName"/>, so an older EmberDeck that
    /// rewrote remote.json never makes the raise run a second time.</summary>
    public int GrantsVersion { get; init; } = 1;

    /// <summary>The version of the device rights this EmberDeck brings: 2 since 0.31 (everything by default), 3 since 0.36
    /// ("Dateien an den PC senden"). Raising it needs a step of its own in RemoteController.GrantsSteps that says exactly
    /// which device gets what; without one nobody gets anything, and a test fails.</summary>
    public const int CurrentGrantsVersion = 3;

    /// <summary>How many paired devices the one-time raise gave more rights ("grantsNotice"), while its card in the device
    /// centre is not closed; null: no card. Written before the devices are raised and kept until "Schließen", so a start
    /// that ended in between still tells about them.</summary>
    public int? GrantsNotice { get; init; }

    /// <summary>"defaultsChosen": <see cref="DeviceDefaults"/> are a choice the person made before the one-time raise ran
    /// (the installer's choice taken over on the first start, <see cref="RemoteController.TakeInstallerDefaults"/>, lane
    /// L5b): the raise lifts the paired devices but keeps these defaults. Cleared when the raise is marked.</summary>
    public bool DefaultsChosen { get; init; }

    /// <summary>"remote-grants.json" beside remote.json: <see cref="GrantsVersion"/> and <see cref="DeviceDefaults"/> once
    /// more, in a file no older EmberDeck knows (versions before 0.31 rebuild remote.json from the fields they know and so
    /// drop "grantsVersion" and "deviceDefaults" with any settings change). Written with every save from version
    /// <see cref="CurrentGrantsVersion"/> on; never lowered. Holds no secret.</summary>
    public const string GrantsFileName = "remote-grants.json";

    /// <summary>"App automatisch aktualisieren" ("appAutoUpdate"): EmberDeck updates its Android app on a phone on the
    /// cable by itself (E4). On unless switched off.</summary>
    public bool AppAutoUpdate { get; init; } = true;

    /// <summary>"Zugriff über VPN erlauben" ("vpnEnabled"): the optional remote access – a second listener on the address of
    /// a private VPN of the Tailscale kind (RemoteController's VPN listener). Off unless the person switched it on; an older
    /// EmberDeck that rewrites remote.json drops it, which switches it off (never on).</summary>
    public bool VpnEnabled { get; init; }

    /// <summary>The PC's MagicDNS name the person entered for the remote access ("vpnName"; RemoteSecurity.NormalizeTailnetName,
    /// lower case), or null: the VPN listener's Host check accepts it beside the tailnet address.</summary>
    public string? VpnName { get; init; }

    /// <summary>The person typed <see cref="Port"/> ("portChosen"), or took it for the cable by hand: EmberDeck never replaces it by
    /// itself. False: the usual port or one EmberDeck took because that was taken (RemoteController.Port.cs). Missing: a port other than the usual one is a choice,
    /// for before 0.36 only typing led to one.</summary>
    public bool PortChosen { get; init; }

    public const string FileName = "remote.json";
    /// <summary>Not assigned in the IANA registry and outside the dynamic range 49152–65535 (E5).</summary>
    public const int DefaultPort = 47823;
    /// <summary>Ports a user may choose: no well-known port below 1024.</summary>
    public const int MinPort = 1024, MaxPort = 65535;
    private const int InterfaceIdLimit = 128;

    // Cable access is ready when the user enables devices. A panel-only installation still starts no listener.
    // An explicit false in remote.json survives upgrades and setup. This default never requests an adb download.
    public static RemoteConfig Default { get; } = new(RemoteUsage.Panel, false, DefaultPort, null, true, UsbEnabled: true);

    /// <summary>remote.json in this copy's data folder.</summary>
    public static string DefaultPath => AppPaths.FilePath(FileName);

    public static bool ValidPort(int port) => port is >= MinPort and <= MaxPort;

    /// <summary>The saved configuration; missing → <see cref="Default"/>. Each value that is missing or not valid falls
    /// back to its default on its own; a damaged file is moved aside as remote.json.broken.</summary>
    public static RemoteConfig Load() => Load(DefaultPath);

    internal static RemoteConfig Load(string path)
    {
        var json = AtomicFile.TryReadJson(path, "remote-config");
        var config = json == null ? Default : new RemoteConfig(
            Text(json, "usage") is { } usage && ParseUsage(usage) is { } parsed ? parsed : Default.Usage,
            Flag(json, "enabled") ?? Default.Enabled,
            Number(json, "port") is { } port && ValidPort(port) ? port : Default.Port,
            Text(json, "interfaceId") is { } id && ValidInterfaceId(id) ? id : null,
            Flag(json, "startHidden") ?? Default.StartHidden,
            Flag(json, "usbEnabled") ?? Default.UsbEnabled,
            ReadAdb(json["adb"]))
        {
            DeviceDefaults = json.ContainsKey("deviceDefaults") ? RemoteDefaults.FromJson(json["deviceDefaults"]) : Default.DeviceDefaults,
            GrantsVersion = Version(json) ?? Default.GrantsVersion,
            GrantsNotice = Number(json, "grantsNotice") is int notice and > 0 and <= RemoteDeviceStore.MaxDevices ? notice : null,
            DefaultsChosen = Flag(json, "defaultsChosen") == true,
            PortChosen = Flag(json, "portChosen") ?? (Number(json, "port") is { } typed and not DefaultPort && ValidPort(typed)),
            AppAutoUpdate = Flag(json, "appAutoUpdate") ?? Default.AppAutoUpdate,
            VpnEnabled = Flag(json, "vpnEnabled") == true,
            VpnName = RemoteSecurity.NormalizeTailnetName(Text(json, "vpnName")),
        };
        // The rights' own file: its version when it is higher, its defaults when remote.json lost them (an older
        // EmberDeck rewrote it); remote.json's own defaults win while it has them.
        if (AtomicFile.TryReadJson(GrantsPath(path), "remote-grants") is not { } kept) return config;
        if (Version(kept) is int keptVersion && keptVersion > config.GrantsVersion) config = config with { GrantsVersion = keptVersion };
        if (json?.ContainsKey("deviceDefaults") != true && kept.ContainsKey("deviceDefaults")) config = config with { DeviceDefaults = RemoteDefaults.FromJson(kept["deviceDefaults"]) };
        return config;
    }

    /// <summary><see cref="GrantsFileName"/> in the folder of <paramref name="configPath"/>.</summary>
    internal static string GrantsPath(string configPath) => Path.Combine(Path.GetDirectoryName(Path.GetFullPath(configPath))!, GrantsFileName);

    private static int? Version(JsonObject json) => Number(json, "grantsVersion") is int version and >= 1 ? version : null;

    /// <summary>Writes remote.json completely or not at all, then (from <see cref="CurrentGrantsVersion"/> on)
    /// <see cref="GrantsFileName"/>. A port outside 1024–65535 is refused.</summary>
    public void Save() => Save(DefaultPath);

    internal void Save(string path)
    {
        // German like every host message the interface shows; English in src/ui/src/locales/en-host.ts.
        if (!ValidPort(Port)) throw new ArgumentException("Der Port muss zwischen 1024 und 65535 liegen.");
        var json = new JsonObject
        {
            ["usage"] = UsageText(Usage),
            ["enabled"] = Enabled,
            ["port"] = Port,
            ["portChosen"] = PortChosen,
            ["interfaceId"] = InterfaceId != null && ValidInterfaceId(InterfaceId) ? InterfaceId : null,
            ["startHidden"] = StartHidden,
            ["usbEnabled"] = UsbEnabled,
            ["adb"] = Adb is { } adb && ValidAdb(adb)
                ? new JsonObject
                {
                    ["folder"] = adb.Folder,
                    ["sha256"] = new JsonObject(adb.Sha256.OrderBy(h => h.Key, StringComparer.OrdinalIgnoreCase).Select(h => KeyValuePair.Create(h.Key, (JsonNode?)h.Value))),
                }
                : null,
            ["deviceDefaults"] = DeviceDefaults.ToJson(),
            ["grantsVersion"] = GrantsVersion,
            ["grantsNotice"] = GrantsNotice is int notice and > 0 ? notice : null,
            ["appAutoUpdate"] = AppAutoUpdate,
            ["vpnEnabled"] = VpnEnabled,
            ["vpnName"] = RemoteSecurity.NormalizeTailnetName(VpnName),
        };
        if (DefaultsChosen) json["defaultsChosen"] = true;
        AtomicFile.WriteAllText(path, json.ToJsonString(JsonOptions.Pretty));
        // A version before the raise writes no mark (and so never lowers one).
        if (GrantsVersion >= CurrentGrantsVersion) WriteGrantsMark(path);
    }

    /// <summary>Writes <see cref="GrantsFileName"/> when this configuration marks the current rights but the file beside
    /// <paramref name="path"/> is missing or older – remote.json was written by other means (the installer's takeover,
    /// lane L5b). Without it a downgrade that rewrites remote.json would make the raise run again.</summary>
    internal void KeepGrantsMark(string path)
    {
        if (GrantsVersion < CurrentGrantsVersion) return;
        if (AtomicFile.TryReadJson(GrantsPath(path), "remote-grants") is { } kept && Version(kept) >= GrantsVersion) return;
        WriteGrantsMark(path);
    }

    private void WriteGrantsMark(string path)
    {
        var kept = new JsonObject { ["grantsVersion"] = GrantsVersion, ["deviceDefaults"] = DeviceDefaults.ToJson() };
        AtomicFile.WriteAllText(GrantsPath(path), kept.ToJsonString(JsonOptions.Pretty));
    }

    /// <summary>"adb": { "folder", "sha256": { file: hash } } as <see cref="Save(string)"/> writes it; anything else (a
    /// network or relative folder, a file that is not one of adb's, a hash that is not 64 hex digits, no adb.exe) is no
    /// choice.</summary>
    private static AdbChoice? ReadAdb(JsonNode? node)
    {
        if (node is not JsonObject adb || Text(adb, "folder") is not { } folder || adb["sha256"] is not JsonObject hashes) return null;
        var read = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (name, value) in hashes)
        {
            if (value is not JsonValue text || !text.TryGetValue<string>(out var hash)) return null;
            read[name] = hash;
        }
        var choice = new AdbChoice(folder, read);
        return ValidAdb(choice) ? choice : null;
    }

    private static bool ValidAdb(AdbChoice choice) =>
        choice.Folder.Length is >= 3 and <= 260 && char.IsAsciiLetter(choice.Folder[0]) && choice.Folder[1] == ':' && choice.Folder[2] is '\\' or '/'
        && Path.IsPathFullyQualified(choice.Folder) && !LauncherService.IsNetworkPath(choice.Folder)
        && choice.Sha256.ContainsKey(AdbLocator.ExeName)
        && choice.Sha256.All(h => AdbLocator.Files.Contains(h.Key, StringComparer.OrdinalIgnoreCase) && h.Value.Length == 64 && h.Value.All(char.IsAsciiHexDigit));

    /// <summary>"panel", "devices" or "both" (the words of remote.json, the installer and the interface).</summary>
    public static string UsageText(RemoteUsage usage) => usage switch
    {
        RemoteUsage.Devices => "devices",
        RemoteUsage.Both => "both",
        _ => "panel",
    };

    /// <summary>The usage for "panel", "devices" or "both"; anything else is no usage (null).</summary>
    public static RemoteUsage? ParseUsage(string? text) => text switch
    {
        "panel" => RemoteUsage.Panel,
        "devices" => RemoteUsage.Devices,
        "both" => RemoteUsage.Both,
        _ => null,
    };

    /// <summary>A Windows interface id as remote.json keeps it: 1–128 printable ASCII characters.</summary>
    internal static bool ValidInterfaceId(string id) =>
        id.Length is > 0 and <= InterfaceIdLimit && id.All(c => c is > ' ' and <= '~');

    private static string? Text(JsonObject json, string key) =>
        json[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    private static bool? Flag(JsonObject json, string key) =>
        json[key] is JsonValue value && value.TryGetValue<bool>(out var flag) ? flag : null;

    private static int? Number(JsonObject json, string key) =>
        json[key] is JsonValue value && value.TryGetValue<int>(out var number) ? number : null;
}

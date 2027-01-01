using System.Collections.Frozen;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>How one profile setting goes to a phone or tablet.</summary>
public enum RemoteSetting
{
    /// <summary>Sent as it is: look and behaviour of the dashboard, nothing personal.</summary>
    Keep,
    /// <summary>Required by the interface's types, but PC-only or personal: sent as a fixed neutral value.</summary>
    Neutral,
    /// <summary>Sent reduced, as <see cref="RemoteProjection"/> describes: the weather place (data area Weather, coarse
    /// coordinates), a picture background only, themes without video or web backgrounds, the game list without paths, the hidden music apps (data area Media).</summary>
    Reduced,
    /// <summary>Never sent.</summary>
    Drop,
}

/// <summary>
/// What may leave the PC for a phone or tablet (E11): an allowlist, never a blocklist. Every top-level state key, every
/// profile setting and every widget field that is not named here stays on the PC; a new one stays there until it is
/// classified (RemoteProjectionTests read the interface's types and fail for anything unclassified). Each entry names the
/// data area (<see cref="RemoteScopes"/>) a device needs for it; a device without that area gets the key not at all.
/// <see cref="RemoteProjection"/> applies it and also reduces the allowed keys to known fields.
/// </summary>
public static partial class RemoteFieldPolicy
{
    /// <summary>Top-level state keys (MainWindow.Poll and the pushes) a device may get, with the data area each needs
    /// (<see cref="RemoteScopes.None"/>: always): the core's below and the parts'. Never here:
    /// <see cref="NeverSnapshotKeys"/>.</summary>
    public static readonly FrozenDictionary<string, RemoteScopes> SnapshotKeys;
    /// <summary>State keys that never go to a device (the core's list without the keys a part sends now).</summary>
    public static readonly FrozenSet<string> NeverSnapshotKeys;
    /// <summary>Widget configuration fields a device may get (the core's and the parts'). Never here:
    /// <see cref="NeverWidgetConfigKeys"/>.</summary>
    public static readonly FrozenDictionary<string, RemoteScopes> WidgetConfigKeys;
    /// <summary>Widget fields that never go to a device (the core's list without the fields a part sends now).</summary>
    public static readonly FrozenSet<string> NeverWidgetConfigKeys;

    /// <summary>What one part of the policy adds (RemoteFieldPolicy.PcControl.cs, .Launch.cs, .Data.cs): state keys and
    /// widget fields with the data area each needs, written as <c>part.SnapshotKeys["name"] = RemoteScopes.X;</c> and
    /// <c>part.WidgetConfigKeys["name"] = RemoteScopes.X;</c> (remoteContract.test.ts reads that form), and in
    /// <see cref="NowSent"/> the keys of the core's never-lists it sends from now on – each one of its own keys, named
    /// on purpose. A key the core or another part already sends fails at start: no part changes another's decision.</summary>
    internal sealed class PolicyPart
    {
        public Dictionary<string, RemoteScopes> SnapshotKeys { get; } = new(StringComparer.Ordinal);
        public Dictionary<string, RemoteScopes> WidgetConfigKeys { get; } = new(StringComparer.Ordinal);
        public HashSet<string> NowSent { get; } = new(StringComparer.Ordinal);
    }

    /// <summary>The merged tables (<see cref="Merge"/>).</summary>
    internal sealed record PolicyTables(FrozenDictionary<string, RemoteScopes> SnapshotKeys, FrozenDictionary<string, RemoteScopes> WidgetConfigKeys,
        FrozenSet<string> NeverSnapshotKeys, FrozenSet<string> NeverWidgetConfigKeys);

    /// <summary>The core's tables with the parts' additions. Fails (InvalidOperationException; ArgumentException for a key
    /// sent twice) when a part sends a key the core or another part already sends, sends a key of a core never-list
    /// without naming it in <see cref="PolicyPart.NowSent"/>, or names in NowSent a key that is not one of its own of
    /// the same table and on that table's never-list. A key leaves only the never-list of the table the part adds it to
    /// (review T0).</summary>
    internal static PolicyTables Merge(params PolicyPart[] parts)
    {
        var snapshot = new Dictionary<string, RemoteScopes>(CoreSnapshotKeys, StringComparer.Ordinal);
        var widget = new Dictionary<string, RemoteScopes>(CoreWidgetConfigKeys, StringComparer.Ordinal);
        var neverSnapshot = new HashSet<string>(CoreNeverSnapshotKeys, StringComparer.Ordinal);
        var neverWidget = new HashSet<string>(CoreNeverWidgetConfigKeys, StringComparer.Ordinal);
        foreach (var part in parts)
        {
            Add(part, part.SnapshotKeys, snapshot, neverSnapshot);
            Add(part, part.WidgetConfigKeys, widget, neverWidget);
            var stray = part.NowSent.FirstOrDefault(key => !part.SnapshotKeys.ContainsKey(key) && !part.WidgetConfigKeys.ContainsKey(key));
            if (stray != null) throw new InvalidOperationException("Feld ohne eigene Freigabe von der Sperrliste genommen: " + stray);
        }
        return new PolicyTables(snapshot.ToFrozenDictionary(StringComparer.Ordinal), widget.ToFrozenDictionary(StringComparer.Ordinal),
            neverSnapshot.ToFrozenSet(StringComparer.Ordinal), neverWidget.ToFrozenSet(StringComparer.Ordinal));

        static void Add(PolicyPart part, Dictionary<string, RemoteScopes> added, Dictionary<string, RemoteScopes> table, HashSet<string> never)
        {
            foreach (var (key, scopes) in added)
            {
                var onNeverList = never.Contains(key);
                if (onNeverList && !part.NowSent.Contains(key)) throw new InvalidOperationException("Feld der Sperrliste ohne NowSent freigegeben: " + key);
                if (!onNeverList && part.NowSent.Contains(key)) throw new InvalidOperationException("Feld steht auf keiner passenden Sperrliste: " + key);
                table.Add(key, scopes);
                never.Remove(key);
            }
        }
    }

    /// <summary>The state keys, widget fields and data areas of "PC-Steuerung" on the phone (lane L8a).</summary>
    static partial void RegisterPcControl(PolicyPart part);
    /// <summary>Those of every shortcut kind, custom widgets and the Discord buttons (lane L8b).</summary>
    static partial void RegisterLaunch(PolicyPart part);
    /// <summary>Those of notifications, Steam friends, AI limits and AI approvals (lane L8c).</summary>
    static partial void RegisterData(PolicyPart part);

    // A static constructor, not a field initializer: it runs after every static field of every part file is set.
    static RemoteFieldPolicy()
    {
        var pcControl = new PolicyPart();
        RegisterPcControl(pcControl);
        var launch = new PolicyPart();
        RegisterLaunch(launch);
        var data = new PolicyPart();
        RegisterData(data);
        var merged = Merge(pcControl, launch, data);
        SnapshotKeys = merged.SnapshotKeys;
        WidgetConfigKeys = merged.WidgetConfigKeys;
        NeverSnapshotKeys = merged.NeverSnapshotKeys;
        NeverWidgetConfigKeys = merged.NeverWidgetConfigKeys;
    }

    /// <summary>The core's state keys (<see cref="SnapshotKeys"/>).</summary>
    private static readonly FrozenDictionary<string, RemoteScopes> CoreSnapshotKeys = new Dictionary<string, RemoteScopes>
    {
        ["time"] = RemoteScopes.None,
        ["sensors"] = RemoteScopes.System,
        ["sensorError"] = RemoteScopes.System,
        ["sensorsAt"] = RemoteScopes.System,
        ["sensorsStale"] = RemoteScopes.System,
        ["cpuTemperatureIssue"] = RemoteScopes.System,
        ["hardwareNames"] = RemoteScopes.System,
        ["network"] = RemoteScopes.System,
        ["storage"] = RemoteScopes.System,
        ["batteries"] = RemoteScopes.System,
        ["powerPlan"] = RemoteScopes.System,
        // The speed test of the network detail view: phase, progress, rates, ping, the connection's kind (no address).
        ["speedtest"] = RemoteScopes.System,
        // The top programs of the hardware detail views (names, shares, memory): program names tell what someone does on
        // the PC like window titles, so the data area Windows here, and RemoteProjection.Processes also needs System (the
        // processor and memory figures are hardware values; demand "processes" asks for both areas as well).
        ["processes"] = RemoteScopes.Windows,
        ["audio"] = RemoteScopes.Media,
        ["audioError"] = RemoteScopes.Media,
        ["media"] = RemoteScopes.Media,
        ["mediaError"] = RemoteScopes.Media,
        ["mediaLast"] = RemoteScopes.Media,
        ["sleepTimer"] = RemoteScopes.Media,
        ["game"] = RemoteScopes.Games,
        ["fps"] = RemoteScopes.Games,
        ["haStatus"] = RemoteScopes.HomeAssistant,
        // Calendars inside it additionally need Calendar (RemoteProjection).
        ["haControls"] = RemoteScopes.HomeAssistant,
        // Reduced to status and counts: no titles, prompts, folders, output, accounts.
        ["codex"] = RemoteScopes.Agents,
        ["claude"] = RemoteScopes.Agents,
        ["discord"] = RemoteScopes.DiscordVoice,
        ["discordSpeaking"] = RemoteScopes.DiscordVoice,
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>State keys that never go to a device, whatever its data areas: foreground window and idle time, Windows
    /// protection, monitors and the panel's device name, OLED protection, Home Assistant's raw check lines, updates (of them a
    /// device gets <see cref="RightSnapshotKeys"/> at most), EmberDeck's own resources and the PC window's frame; HDR by
    /// monitor and what capture keeps ready (0.36: a device that may use them asks with a command of its own), and what came
    /// from a phone, which no device ever gets. Listed for the classification test only; the allowlist above is what counts.</summary>
    private static readonly FrozenSet<string> CoreNeverSnapshotKeys = new[]
    {
        "activity", "activityStale", "security", "securityError", "monitors", "dashboardDeviceName", "deckMonitor", "oledActive", "haCheck",
        "update", "resources", "titleBar", "hdr", "capture", "phone", "files",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>State keys that depend on a right of the device instead of a data area. The host makes them for each device
    /// after the projection; the PC's own state has none of them, and one that came in there would not pass.</summary>
    public static readonly FrozenSet<string> RightSnapshotKeys = new[] { RemoteUpdateOffer.Key }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Every key of profile.settings (types.ts) with its decision.</summary>
    public static readonly FrozenDictionary<string, RemoteSetting> SettingsKeys = new Dictionary<string, RemoteSetting>
    {
        // Look and behaviour of the dashboard.
        ["language"] = RemoteSetting.Keep,
        ["interfaceDesign"] = RemoteSetting.Keep,
        ["glassStrength"] = RemoteSetting.Keep,
        ["background"] = RemoteSetting.Keep,
        ["backgroundBrightness"] = RemoteSetting.Keep,
        ["backgroundTint"] = RemoteSetting.Keep,
        ["backgroundDim"] = RemoteSetting.Keep,
        ["backgroundBlur"] = RemoteSetting.Keep,
        ["accent"] = RemoteSetting.Keep,
        ["fontScale"] = RemoteSetting.Keep,
        ["radius"] = RemoteSetting.Keep,
        ["gap"] = RemoteSetting.Keep,
        ["transparency"] = RemoteSetting.Keep,
        ["reducedTransparency"] = RemoteSetting.Keep,
        ["reducedMotion"] = RemoteSetting.Keep,
        ["splash"] = RemoteSetting.Keep,
        ["audioIsland"] = RemoteSetting.Keep,
        ["visualizer"] = RemoteSetting.Keep,
        // The choice of the media page, which a device shows as its view "Medien" too (data area Media); a card has its own (below).
        ["musicAppsHidden"] = RemoteSetting.Reduced,
        ["dockItems"] = RemoteSetting.Keep,
        ["autoMode"] = RemoteSetting.Keep,
        ["colors"] = RemoteSetting.Keep,
        ["modeDelay"] = RemoteSetting.Keep,
        ["standbyAfter"] = RemoteSetting.Keep,
        ["dnd"] = RemoteSetting.Keep,
        ["popupSeconds"] = RemoteSetting.Keep,
        ["notificationSources"] = RemoteSetting.Keep,
        ["columns"] = RemoteSetting.Keep,
        ["orientation"] = RemoteSetting.Keep,
        ["evening"] = RemoteSetting.Keep,
        ["fontFamily"] = RemoteSetting.Keep,
        ["clockFont"] = RemoteSetting.Keep,
        ["cardStyle"] = RemoteSetting.Keep,
        ["style"] = RemoteSetting.Keep,
        ["decor"] = RemoteSetting.Keep,
        ["autoAccent"] = RemoteSetting.Keep,
        ["dynamicBackground"] = RemoteSetting.Keep,
        ["modeThemes"] = RemoteSetting.Keep,
        ["clock24"] = RemoteSetting.Keep,
        ["rateUnit"] = RemoteSetting.Keep,
        ["pages"] = RemoteSetting.Keep,
        // Kept so the device never runs the profile migrations on what it got.
        ["schema"] = RemoteSetting.Keep,
        // Required fields that only concern the PC (zoom, panel monitor, full screen, sounds) or name its programs.
        ["uiScale"] = RemoteSetting.Neutral,
        ["displayId"] = RemoteSetting.Neutral,
        ["fullscreen"] = RemoteSetting.Neutral,
        ["gameProcesses"] = RemoteSetting.Neutral,
        ["sound"] = RemoteSetting.Neutral,
        ["weather"] = RemoteSetting.Reduced,
        ["backgroundMedia"] = RemoteSetting.Reduced,
        ["themes"] = RemoteSetting.Reduced,
        ["games"] = RemoteSetting.Reduced,
        // PC behaviour, editors, integrations and everything that names devices, programs, addresses or channels.
        ["keepCursor"] = RemoteSetting.Drop,
        ["hideTaskbar"] = RemoteSetting.Drop,
        ["taskbarButton"] = RemoteSetting.Drop,
        ["securityHintDismissed"] = RemoteSetting.Drop,
        ["autoModeReviewed"] = RemoteSetting.Drop,
        ["savedAccents"] = RemoteSetting.Drop,
        ["modeRules"] = RemoteSetting.Drop,
        ["discordText"] = RemoteSetting.Drop,
        ["discordTextFavorites"] = RemoteSetting.Drop,
        ["discordFavorites"] = RemoteSetting.Drop,
        ["claudeLimitsAuto"] = RemoteSetting.Drop,
        ["batteryReceivers"] = RemoteSetting.Drop,
        ["claudeTurnNotices"] = RemoteSetting.Drop,
        ["hotkeys"] = RemoteSetting.Drop,
        ["pingTarget"] = RemoteSetting.Drop,
        ["savedBy"] = RemoteSetting.Drop,
        ["viewBrightness"] = RemoteSetting.Drop,
        // The panel's Standby (0.34): its template and background, with the photo folder's name; a device shows its views
        // as cards and keeps its own standby in its layout.
        ["standby"] = RemoteSetting.Drop,
        // The look from before the Christmas theme (season.ts), with the name of an own picture: the PC brings it back itself, and
        // the device gets the profile it then shows.
        ["beforeSeason"] = RemoteSetting.Drop,
        ["widgetTemplates"] = RemoteSetting.Drop,
        ["audioProfiles"] = RemoteSetting.Drop,
        ["updateMode"] = RemoteSetting.Drop,
        ["updateCheck"] = RemoteSetting.Drop,
        ["updateSkip"] = RemoteSetting.Drop,
        ["usageStats"] = RemoteSetting.Drop,
        ["onboarding"] = RemoteSetting.Drop,
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>Widget configuration fields (WidgetConfig in types.ts) a device may get, with the data area each needs.
    /// Battery and power plan ids become handles, sensor ids keep their structure with handles for the parts that name a
    /// device (as in the state); news feeds lose their addresses (feeds.read takes them from the saved profile). Never
    /// here: <see cref="NeverWidgetConfigKeys"/>. The core's fields (<see cref="WidgetConfigKeys"/>).</summary>
    private static readonly FrozenDictionary<string, RemoteScopes> CoreWidgetConfigKeys = new Dictionary<string, RemoteScopes>
    {
        ["title"] = RemoteScopes.None,
        ["cardStyle"] = RemoteScopes.None,
        ["accent"] = RemoteScopes.None,
        ["hideTitle"] = RemoteScopes.None,
        ["mixerMode"] = RemoteScopes.None,
        // Names of programs, also of ones that are not open: like the programs themselves only with "Medien".
        ["mixerPinned"] = RemoteScopes.Media,
        ["mixerHidden"] = RemoteScopes.Media,
        ["musicAppsHidden"] = RemoteScopes.Media,
        ["mediaSkip"] = RemoteScopes.None,
        ["controlTiles"] = RemoteScopes.None,
        // Structured ids (SensorIdWords): only with System (review U3, I1).
        ["sensorIds"] = RemoteScopes.System,
        ["hardwareNames"] = RemoteScopes.None,
        ["display"] = RemoteScopes.None,
        ["warning"] = RemoteScopes.None,
        ["pollSeconds"] = RemoteScopes.None,
        ["showRange"] = RemoteScopes.None,
        ["agent"] = RemoteScopes.None,
        ["limitsAgent"] = RemoteScopes.None,
        ["showSeconds"] = RemoteScopes.None,
        ["showDate"] = RemoteScopes.None,
        ["shortcutGroup"] = RemoteScopes.None,
        ["shortcutIds"] = RemoteScopes.None,
        ["shortcutShows"] = RemoteScopes.None,
        ["haEntities"] = RemoteScopes.HomeAssistant,
        ["timerMode"] = RemoteScopes.None,
        ["idleWeather"] = RemoteScopes.None,
        ["visualizer"] = RemoteScopes.None,
        ["visualizerOff"] = RemoteScopes.None,
        ["powerAction"] = RemoteScopes.None,
        ["clockStyle"] = RemoteScopes.None,
        ["clockFace"] = RemoteScopes.None,
        ["clockNumbers"] = RemoteScopes.None,
        ["clockHands"] = RemoteScopes.None,
        ["timeZone"] = RemoteScopes.None,
        ["zoneLabel"] = RemoteScopes.None,
        // The clock designs (0.34): looks and options only; the world clock's places as zone and own name (like
        // zoneLabel), each picked field by field (RemoteProjection).
        ["clockDesign"] = RemoteScopes.None,
        ["clockColor"] = RemoteScopes.None,
        ["clockOwnColor"] = RemoteScopes.None,
        ["clockFontFamily"] = RemoteScopes.None,
        ["clockHours"] = RemoteScopes.None,
        ["clockDateStyle"] = RemoteScopes.None,
        ["clockWeekday"] = RemoteScopes.None,
        ["clockWeek"] = RemoteScopes.None,
        ["clockGlow"] = RemoteScopes.None,
        ["clockMotion"] = RemoteScopes.None,
        ["clockWords"] = RemoteScopes.None,
        ["clockWordDots"] = RemoteScopes.None,
        ["clockWordRegional"] = RemoteScopes.None,
        ["clockZones"] = RemoteScopes.None,
        ["clockDial"] = RemoteScopes.None,
        ["notes"] = RemoteScopes.Notes,
        ["noteSize"] = RemoteScopes.None,
        ["notePaper"] = RemoteScopes.None,
        ["lists"] = RemoteScopes.Notes,
        ["showDone"] = RemoteScopes.None,
        ["showProgress"] = RemoteScopes.None,
        ["photoSource"] = RemoteScopes.Photos,
        ["photoSeconds"] = RemoteScopes.None,
        ["photoOrder"] = RemoteScopes.None,
        ["photoTransition"] = RemoteScopes.None,
        ["photoFit"] = RemoteScopes.None,
        ["photoRound"] = RemoteScopes.None,
        ["photoInfo"] = RemoteScopes.None,
        // Drive letters: only with System (ruling R46).
        ["storageDrives"] = RemoteScopes.System,
        ["storageWarn"] = RemoteScopes.None,
        ["storageDetails"] = RemoteScopes.None,
        ["batteryDevices"] = RemoteScopes.None,
        ["batteryWarn"] = RemoteScopes.None,
        ["powerPlans"] = RemoteScopes.None,
        ["newsFeeds"] = RemoteScopes.None,
        ["newsLayout"] = RemoteScopes.None,
        ["newsImages"] = RemoteScopes.None,
        ["newsRefresh"] = RemoteScopes.None,
        ["newsUnreadOnly"] = RemoteScopes.None,
        ["marketSymbols"] = RemoteScopes.None,
        ["marketCurrency"] = RemoteScopes.None,
        ["marketRange"] = RemoteScopes.None,
        ["githubRepos"] = RemoteScopes.None,
        ["githubShow"] = RemoteScopes.None,
        ["githubRefresh"] = RemoteScopes.None,
        ["friendsFilter"] = RemoteScopes.None,
        // What a card captures; a screen is named by random hex that only capture.json of this PC can read.
        ["captureKeys"] = RemoteScopes.None,
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>Widget fields that never go to a device: agent sessions and monitors by id, OLED and hotkey behaviour,
    /// "Nicht stören" of the PC, built widgets and hold actions (addresses, shortcuts, programs), the PC's battery
    /// notification, Steam friends' ids, the programs a shortcut card follows and the parts of "Vom Handy"
    /// (no device shows that card).</summary>
    private static readonly FrozenSet<string> CoreNeverWidgetConfigKeys = new[]
    {
        "pinnedSession", "monitorId", "exitOnInput", "hotkey", "timerDnd", "timerRepeat", "custom", "longPress", "batteryNotify", "friendFavorites",
        "programs", "programsOff", "phoneShows",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>The words a sensor id may keep on its way to a device (ruling R46, E11 relaxed for the data area System):
    /// EmberDeck's own sources (HardwareService: "windows/ram/total", "drive/…", the CPU service's "…/temperature/package"),
    /// LibreHardwareMonitor's hardware identifiers of what EmberDeck reads (processors, graphics cards, memory, drives) and
    /// its sensor types in lower case (its ids read "/&lt;hardware&gt;/&lt;number&gt;/&lt;sensor type&gt;/&lt;number&gt;").
    /// Besides these only numbers of at most three digits stay; any other part (a device path, a drive letter, a word not
    /// listed here) becomes a handle (RemoteProjection.SensorId). An allowlist, not a pattern: a word a person chose can
    /// never pass. RemoteProjectionTests compares the sensor types with LibreHardwareMonitor's and finds the hardware words
    /// in its library.</summary>
    public static readonly FrozenSet<string> SensorIdWords = new[]
    {
        // EmberDeck's own (HardwareService, CpuSensorAccess).
        "windows", "cpu", "ram", "network", "drive", "load", "used", "total", "rate", "package",
        // LibreHardwareMonitor's hardware (CPU, GPU, memory and storage are read; mainboard and network are not).
        "intelcpu", "amdcpu", "gpu-nvidia", "gpu-amd", "gpu-intel", "gpu-intel-integrated", "memory", "dimm", "vram", "nvme", "ssd", "hdd",
        // LibreHardwareMonitor's sensor types (SensorType, lower case).
        "voltage", "current", "power", "clock", "temperature", "frequency", "fan", "flow", "control", "level", "factor", "data",
        "smalldata", "throughput", "timespan", "timing", "energy", "noise", "conductivity", "humidity",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Picture hosts of the dashboard whose addresses a device gets rewritten to the session's capability path
    /// (E12): https://&lt;art&gt;.emberdeck.local/&lt;path&gt; becomes &lt;imageBase&gt;/&lt;art&gt;/&lt;path&gt;. Keyed by
    /// the art (first label of the host), with the data area each needs. Wallpaper Engine's hosts (web wallpapers) and
    /// anything else are never rewritten and so never sent.</summary>
    public static readonly FrozenDictionary<string, RemoteScopes> ImageHosts = new Dictionary<string, RemoteScopes>
    {
        ["cover"] = RemoteScopes.None,
        ["games"] = RemoteScopes.None,
        ["icons"] = RemoteScopes.None,
        ["media"] = RemoteScopes.None,
        ["photos"] = RemoteScopes.Photos,
        ["slides"] = RemoteScopes.Photos,
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>The domain of the picture hosts in <see cref="ImageHosts"/>.</summary>
    public const string ImageDomain = ".emberdeck.local";

    /// <summary>Home Assistant attributes a device gets (the host's own kept list, HomeAssistantService.KeptAttributes,
    /// checked again here).</summary>
    public static readonly FrozenSet<string> HaAttributeKeys = new[]
    {
        "brightness", "supported_color_modes", "min_color_temp_kelvin", "max_color_temp_kelvin", "color_temp_kelvin",
        "current_position", "supported_features", "device_class", "temperature", "target_temp_step", "min_temp", "max_temp",
        "hvac_modes", "current_temperature", "volume_level", "is_volume_muted", "percentage",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Fields of a saved theme (ThemeValues) a device gets; its background goes through the same reduction as
    /// settings.backgroundMedia.</summary>
    public static readonly FrozenSet<string> ThemeValueKeys = new[]
    {
        "colors", "accent", "background", "backgroundMedia", "backgroundBrightness", "backgroundTint", "backgroundDim",
        "backgroundBlur", "radius", "gap", "transparency", "fontFamily", "clockFont", "cardStyle", "style", "decor",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Fields of the assigned device layout (DeviceLayout in types.ts) a device gets. "seenPanelWidgets" and
    /// "widened" are editing state of the PC. "controlMode" is the layout's „Bedienung“, "island" its „Audio-Insel“ (plain
    /// values, no secret).</summary>
    public static readonly FrozenSet<string> DeviceLayoutKeys = new[]
    {
        "id", "name", "form", "mode", "hidden", "pages", "fontScale", "orientation", "columns", "autoViews", "startPage", "standby",
        "controlMode", "island", "gamingHardware",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Profile layouts (modes in types.ts) a device gets, each with the widget allowlist applied.</summary>
    public static readonly FrozenSet<string> Modes = new[] { "standard", "gaming", "development", "media", "discord", "standby" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Whether <paramref name="scopes"/> holds every area of <paramref name="needed"/>.</summary>
    public static bool Granted(RemoteScopes scopes, RemoteScopes needed) => (scopes & needed) == needed;

    /// <summary>A host text (status, error) as a device may see it, or null: texts with a path (any backslash), an
    /// address (URL, e-mail, IPv4, host:port), an environment variable or something that looks like a token stay on the
    /// PC. Host texts are written without such details; this is the second line for one that carries an exception
    /// message.</summary>
    public static string? SafeText(string? text) => text is null || text.Length > 500 || UnsafeText().IsMatch(text) ? null : text;

    /// <summary>Whether an id names a place on the disk: any backslash (drive, network and "{known folder}\…" paths), a
    /// drive with a forward slash, a known-folder GUID prefix, an environment variable or a file URL.</summary>
    public static bool LocalPath(string id) => LocalPathPattern().IsMatch(id);

    [GeneratedRegex(@"\\|[A-Za-z]:/|%[A-Za-z_]+%|://|eyJ[A-Za-z0-9_-]{8,}|[A-Za-z0-9_+/=-]{40,}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(?=[A-Za-z0-9.-]*[A-Za-z])[A-Za-z0-9.-]+:\d{2,5}\b")]
    private static partial Regex UnsafeText();

    [GeneratedRegex(@"\\|[A-Za-z]:/|^\{[0-9A-Fa-f-]{36}\}|%[A-Za-z_]+%|^file:", RegexOptions.IgnoreCase)]
    private static partial Regex LocalPathPattern();
}

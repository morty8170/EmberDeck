using System.Collections.Frozen;
using System.Globalization;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>A command a phone or tablet may not run. Three texts for every command, German like every host text (English in
/// en-host.ts): never from a device, not for this device, not while the PC is locked; and four for the update a device
/// confirms, which the card shows as they are. The device itself adds where on the PC a refused right or data area is enabled
/// (R43, src/ui/src/remote/grants.ts: it knows its rights from the ready frame); the host's texts stay as they are.</summary>
public sealed class RemoteRefused(string message) : InvalidOperationException(message)
{
    /// <summary>Never from a phone or tablet, whatever its rights: settings, profile, credentials, updates (but for confirming
    /// the one that is ready on the PC, RemoteCommands.Update.cs), files, pairing and rights, whole actions ("shortcut.run") –
    /// everything that is not on the allowlist and the parts of an
    /// allowed command that stay on the PC (a network folder, a view of the PC's own interface, moving a window …). AI
    /// approvals, notifications and the window switcher reach a device only behind their own right or data area (Android
    /// app plan, E10: RemoteCommands.Data.cs, RemoteCommands.PcControl.cs).</summary>
    public static RemoteRefused PcOnly() => new RemoteRefused("Nur am PC möglich.");

    /// <summary>An answer to the device and no fault of EmberDeck: a refusal or a "no", also as the reason why a step of a shortcut
    /// did not run (PC locked or a right taken away in between).</summary>
    internal static bool IsAnswer(Exception error) => error is RemoteRefused or StartCancelledException or Steps.StepFailedException { InnerException: RemoteRefused or StartCancelledException };

    /// <summary>On the allowlist, but not for this device: its tier ("Nur ansehen"), a data area it lacks, something
    /// that is not on its dashboard, a Home Assistant script or scene without the grant, a PC action without the grant
    /// "PC-Aktionen".</summary>
    public static RemoteRefused NotGranted() => new RemoteRefused("Für dieses Gerät nicht freigegeben.");

    /// <summary>A shortcut or block a later version saved (<see cref="NewerValues"/>): nothing of it runs, on the PC neither.</summary>
    public static RemoteRefused NeedsNewer() => new RemoteRefused("Braucht ein neueres EmberDeck.");

    /// <summary>A start while the Windows session is locked or not at this screen: nobody at the PC would see it.</summary>
    public static RemoteRefused Locked() => new RemoteRefused("Der PC ist gesperrt.");

    /// <summary>What asks first was not asked, too long ago, or what stands behind it has changed since.</summary>
    internal static RemoteRefused AskAgain() => new RemoteRefused("Die Rückfrage gilt nicht mehr. Bitte noch einmal tippen.");

    // "update.install" (RemoteCommands.Update.cs): why the update a device confirmed does not start.
    /// <summary>Not the version this PC offers now (a newer one came, it was taken back, it is loading again).</summary>
    internal static RemoteRefused UpdateGone() => new RemoteRefused("Dieses Update ist nicht mehr bereit.");
    /// <summary>Never while a game runs, also not when it started during the last check.</summary>
    internal static RemoteRefused UpdateWaits() => new RemoteRefused("Am PC läuft gerade ein Spiel. Bitte danach installieren.");
    /// <summary>For all users Windows asks at the PC, and nobody sees that while it is locked.</summary>
    internal static RemoteRefused UpdateNeedsPc() => new RemoteRefused("Der PC ist gesperrt. Bitte zuerst entsperren: Windows fragt dort einmal nach.");
    /// <summary>The installer did not start; the PC's own notice says why.</summary>
    internal static RemoteRefused UpdateFailed() => new RemoteRefused("Das Update hat nicht geklappt. Am PC ist alles wie vorher.");
}

/// <summary>What the remote commands need from the host besides its command table. The panel's lease commands
/// ("demand.set", "audio.spectrum", "network.ping", "ha.watch") always hold for <see cref="Holders.Panel"/>, so a
/// device's leases go to the readers here, held as <c>Holders.Remote(session)</c> (the session releases them when it
/// ends).</summary>
public sealed class RemoteHostHooks
{
    /// <summary>The host's full state right now (MainWindow: the publisher's snapshot); "init" projects it per device.</summary>
    public required Func<JsonObject> Snapshot { get; init; }
    /// <summary>The picture path of the caller's session, "/m/&lt;cap&gt;" (the server's capability).</summary>
    public required Func<IRemoteCaller, string> ImageBase { get; init; }
    /// <summary>DemandService.Set(holder, topic, enabled), with what the panel's "demand.set" does on a first request.</summary>
    public required Action<string, string, bool> Demand { get; init; }
    /// <summary>AudioSpectrum.Set(holder, enabled).</summary>
    public required Action<string, bool> Spectrum { get; init; }
    /// <summary>NetworkService.Ping(holder, enabled).</summary>
    public required Action<string, bool> Ping { get; init; }
    /// <summary>HaInterest.Set(holder, entities), with the push of the controls the panel's "ha.watch" does.</summary>
    public required Action<string, IReadOnlyCollection<string>> Watch { get; init; }
    /// <summary>EmberDeck's version, for "init".</summary>
    public string Version { get; init; } = AppInfo.Version;
    /// <summary>The Windows session is locked or not at this screen right now (SessionLock): a device starts nothing then.
    /// Without it every start counts as locked.</summary>
    public Func<bool> SessionLocked { get; init; } = () => true;
    /// <summary>Where the Windows session is (SessionLock.Presence), for the PC actions: Windows offers no sign-out on its
    /// lock screen, and while the session is not at this screen someone else may be using the PC. Without it every PC
    /// action but locking and switching the displays off is refused (fail-closed).</summary>
    public Func<SessionPresence> Session { get; init; } = () => SessionPresence.Away;
    /// <summary>Starts a game of the library without any question on the PC (GameService.LaunchAsync);
    /// a game that would ask first (from an imported profile, a guessed start file) is refused with
    /// <see cref="RemoteRefused.PcOnly"/>. Null: no game starts from a device.</summary>
    public Func<string, Task>? LaunchGame { get; init; }
    // The hooks below that return nothing report what a device does, once per action (the host: RemoteTrail, one line in
    // the log with the device's shortened id). They get fixed words only, never a title, a label, an address, a window, a
    // channel or the text of an entry.
    /// <summary>A device started something, or a built widget's block or the microphone tile switched something outside
    /// EmberDeck: the command and, where that says too little, what it was (a tile's kind, RemoteTrail.MicrophoneOn …).</summary>
    public Action<IRemoteCaller, string, string?>? Launched { get; init; }
    /// <summary>Called before a PC action runs, with the action ("lock", "restart", "update" …).</summary>
    public Action<IRemoteCaller, string>? PcAction { get; init; }
    /// <summary>Called before something of "PC-Steuerung" changes, with what ("brightness", "oled on", "timer.start" …).</summary>
    public Action<IRemoteCaller, string>? PcControl { get; init; }
    /// <summary>HDR of the PC's screens as Windows says it now (<see cref="HdrScreens.ReadAsync"/>), for "display.list". Null: a
    /// device learns nothing about it.</summary>
    public Func<Task<JsonArray>>? Hdr { get; init; }
    /// <summary>Switches HDR of one screen (its Windows id, on or off) and answers what was read afterwards. A tap may wait
    /// behind another switch: the action is called right before Windows gets it and throws <see cref="RemoteRefused"/> when it
    /// must not happen any more. Null: HDR stays on the PC.</summary>
    public Func<string, bool, Action, Task<JsonNode?>>? SwitchHdr { get; init; }
    /// <summary>The PC's state of captures (<see cref="Capture.CaptureService.State"/>); a device gets only what
    /// <see cref="Services.Capture.CaptureForDevices.Read"/> takes from it. Null: captures stay on the PC.</summary>
    public Func<JsonObject>? Captures { get; init; }
    /// <summary>Takes what a key of a capture card says ("screen:…", "clip:30") and answers whether it worked. Null: captures stay on the PC.</summary>
    public Func<string, Task<JsonObject>>? Capture { get; init; }
    /// <summary>The last seconds: "off", "last" (on again as the person at the PC had them) or "ask" (the PC's own question comes up there, with
    /// the device's name). Answers whether it worked. Null: that stays at the PC.</summary>
    public Func<string, RemoteDevice, Task<JsonObject>>? Clips { get; init; }
    /// <summary>A device has switched the last seconds on with the key of its Gaming page, asked for them there, or saved some: from now on
    /// the PC has to keep as many as that key says.</summary>
    public Action<RemoteDevice>? ClipKeyUsed { get; init; }
    /// <summary>Runs a saved entry a device started, built anew from the saved profile (RemoteCommands.Launch.cs, StepRunner),
    /// without a question on the PC: with the yes given on the device where the entry asks. It ends once the device is removed or
    /// its rights change. Null: nothing saved starts from a device.</summary>
    public Func<IRemoteCaller, JsonObject, Steps.StepConsent?, Task>? RunSaved { get; init; }
    /// <summary>Why an entry asks before it starts, or null (StepRunner.Question). Without it everything asks (fail-closed).</summary>
    public Func<Steps.StepEntry, Steps.StepQuestion?> Question { get; init; } = _ => new Steps.StepQuestion(true, [], false);
    /// <summary>Called before a Discord action runs, with the action ("mute", "join", "favorite on" …); looking through servers
    /// and channels is none. Null: Discord stays on the PC.</summary>
    public Action<IRemoteCaller, string>? DiscordAction { get; init; }
    /// <summary>Called before a task, a tick or a note of a device goes to the interface, with what ("task added", "task
    /// ticked" …), never with its text (RemoteCommands.Entries.cs).</summary>
    public Action<IRemoteCaller, string>? Entry { get; init; }
}

/// <summary>
/// The commands a phone or tablet may send (E10, E11, A7): a fixed allowlist, never a blocklist. Each entry names the
/// tier it needs (View, every paired device: what the dashboard shows; Control, granted per device: media, volume,
/// Home Assistant entities on its dashboard, the sleep timer, new tasks, ticks and notes in the cards of its dashboard
/// (RemoteCommands.Entries.cs), and with the device's own grant "PC-Aktionen" (R42) the actions of the PC actions widget and
/// the confirmation of an update that is ready (RemoteCommands.Update.cs);
/// Launch, granted per device: saved shortcut tiles by id, games of the library, music apps, Steam's own windows) and its
/// data area (<see cref="RemoteScopes"/>).
/// A start needs, besides the tier, a Windows session that is not locked, and starts only what the saved profile holds
/// (a tile marked to ask first asks on the device: RemoteCommands.Launch.cs); since ruling R44 it works over Wi-Fi as
/// over USB (the person chose it, with a warning on the PC: threat model T31). The rights of their own (PC-Steuerung,
/// Discord bedienen, KI-Freigaben) add their entries through the parts (RegisterPcControl, RegisterLaunch, RegisterData).
/// Anything else – settings, profile, credentials, everything else about updates, files, pairing and rights, whole actions –
/// is refused with "Nur am PC möglich.". Arguments are checked and built anew: what names
/// something of the dashboard (feeds, repositories, symbols, the weather place, Home Assistant entities, picture
/// sources) comes from the saved profile and the device's dashboard (<see cref="RemoteDashboard"/>), Windows ids from
/// the session's <see cref="RemoteHandles"/>; the device's own values for those are never passed on. Leases hold for
/// <c>Holders.Remote(session)</c>. Answers are reduced per command and go through <see cref="RemoteProjection.Answer"/>.
/// The host's own commands run unchanged, on the thread that calls <see cref="RunAsync"/> (the server hands every
/// command to the UI thread).
/// </summary>
public sealed partial class RemoteCommandTable
{
    private readonly record struct Call(IRemoteCaller Caller, JsonObject Args)
    {
        public string Holder => Holders.Remote(Caller.SessionId);
        public string? LayoutId => Caller.Device.LayoutId;
    }

    /// <summary>A right of the device's own that an entry needs besides its tier (rights model of the Android app plan,
    /// E10). Each needs at least <see cref="RemoteTier.Control"/>, so only Control and Launch entries carry one.
    /// "PC-Aktionen" stays checked in its handlers (<c>RunPcAction</c>, R42; <c>InstallUpdate</c>).</summary>
    internal enum Grant
    {
        /// <summary>The tier and the data area decide.</summary>
        None,
        /// <summary>"PC-Steuerung" (<see cref="RemoteDevice.PcControl"/>).</summary>
        PcControl,
        /// <summary>"Discord bedienen" (<see cref="RemoteDevice.DiscordControl"/>).</summary>
        DiscordControl,
        /// <summary>"KI-Freigaben" (<see cref="RemoteDevice.AgentApprovals"/>).</summary>
        AgentApprovals,
        /// <summary>"Dateien an den PC senden" (<see cref="RemoteDevice.Files"/>).</summary>
        Files,
    }

    private sealed record Entry(RemoteTier Tier, RemoteScopes Scopes, Func<RemoteCommandTable, Call, Task<JsonNode?>> Run, Grant Grant = Grant.None);

    private static Entry View(RemoteScopes scopes, Func<RemoteCommandTable, Call, Task<JsonNode?>> run) => new(RemoteTier.View, scopes, run);
    private static Entry Control(RemoteScopes scopes, Func<RemoteCommandTable, Call, Task<JsonNode?>> run) => new(RemoteTier.Control, scopes, run);
    private static Entry Launch(RemoteScopes scopes, Func<RemoteCommandTable, Call, Task<JsonNode?>> run) => new(RemoteTier.Launch, scopes, run);
    /// <summary>A "Bedienen" entry that also needs <paramref name="grant"/> (the parts write
    /// <c>entries["name"] = Control(RemoteScopes.X, Grant.Y, …)</c>; remoteContract.test.ts reads that form).</summary>
    private static Entry Control(RemoteScopes scopes, Grant grant, Func<RemoteCommandTable, Call, Task<JsonNode?>> run) => new(RemoteTier.Control, scopes, run, grant);
    /// <summary>A "Programme starten" entry that also needs <paramref name="grant"/>.</summary>
    private static Entry Launch(RemoteScopes scopes, Grant grant, Func<RemoteCommandTable, Call, Task<JsonNode?>> run) => new(RemoteTier.Launch, scopes, run, grant);

    /// <summary>Data area per demand topic (DemandService.Topics without "hdr" and "files", which only the panel holds; a test keeps
    /// both lists equal).</summary>
    private static readonly FrozenDictionary<string, RemoteScopes> DemandScopes = new Dictionary<string, RemoteScopes>
    {
        ["storage"] = RemoteScopes.System,
        ["batteries"] = RemoteScopes.System,
        ["power"] = RemoteScopes.System,
        ["network"] = RemoteScopes.System,
        ["sensors"] = RemoteScopes.System,
        ["agents"] = RemoteScopes.Agents,
        ["discord"] = RemoteScopes.DiscordVoice,
        // The top programs of a hardware detail view: program names tell what someone does on the PC, like the window
        // titles of the data area Windows, so both areas (RemoteFieldPolicy: "processes").
        ["processes"] = RemoteScopes.System | RemoteScopes.Windows,
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>The groups of "hardware.history" (SensorHistory.Groups).</summary>
    private static readonly FrozenSet<string> HistoryGroups = SensorHistory.Groups.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Home Assistant domains a device may switch ("ha.toggle"), checked here before the host's own rules
    /// (SR-15); scripts and scenes in addition with the device's grant. Locks, alarm panels, cameras, thermostats (no
    /// plain on/off) and every other domain stay on the PC.</summary>
    private static readonly FrozenSet<string> HaToggleDomains = new[] { "light", "switch", "input_boolean", "fan", "cover", "media_player" }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> HaScriptDomains = new[] { "script", "scene" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>The finer controls per domain a device may use ("ha.call"), taken from HomeAssistantService.ControlCall
    /// for the domains a device may switch (a test compares both); the host still checks each value against the device.
    /// Not thermostats (ruling R40, least privilege): a device shows them read-only, so it never sets a temperature.</summary>
    private static readonly FrozenDictionary<string, FrozenSet<string>> HaCallActions = new Dictionary<string, FrozenSet<string>>
    {
        ["light"] = new[] { "off", "brightness", "colorTemp" }.ToFrozenSet(StringComparer.Ordinal),
        ["fan"] = new[] { "percentage" }.ToFrozenSet(StringComparer.Ordinal),
        ["cover"] = new[] { "open", "close", "stop", "position" }.ToFrozenSet(StringComparer.Ordinal),
        ["media_player"] = new[] { "playPause", "next", "previous", "volume" }.ToFrozenSet(StringComparer.Ordinal),
    }.ToFrozenDictionary(StringComparer.Ordinal);
    /// <summary>At most this many news pictures per "feeds.images".</summary>
    private const int MaxFeedImages = 50;
    private static readonly FrozenSet<string> MediaActions = new[] { "toggle", "next", "previous", "seek", "shuffle", "repeat" }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> SpotifyParts = new[] { "player", "art", "queue", "playlists", "liked", "recent", "devices", "search", "playlist" }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> SpotifyActions = new[] { "play", "queue", "like", "unlike", "device" }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> SleepModes = new[] { "time", "track" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>GitHub lists a device may read; issue templates belong to writing an issue, which stays on the PC.</summary>
    private static readonly FrozenSet<string> GithubParts = new[] { "issues", "mine", "pulls", "runs", "releases" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>What the weather widgets read of Open-Meteo's answer; its coordinates, height and time zone name stay
    /// on the PC (the device gets the place rounded to 0.1°, RemoteProjection).</summary>
    private static readonly string[] WeatherDataKeys = ["current", "current_units", "hourly", "daily", "utc_offset_seconds"];
    /// <summary>Steam's own windows a device may open on the PC (SteamService.Open); installing stays on the PC.</summary>
    private static readonly FrozenSet<string> SteamActions = new[] { "profile", "chat", "friends" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>The actions of the PC actions widget (PowerWidget.tsx, powerActions; a test compares both and PowerService):
    /// exactly what a device with the grant "PC-Aktionen" may run (R42). Anything else is an invalid request.</summary>
    private static readonly FrozenSet<string> PcActions = new[] { "lock", "sleep", "displayoff", "hibernate", "logoff", "restart", "shutdown" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>The core of the allowlist. The parts add theirs in <see cref="RegisterPcControl"/>,
    /// <see cref="RegisterLaunch"/> and <see cref="RegisterData"/> (RemoteCommands.PcControl.cs, .Launch.cs, .Data.cs).</summary>
    private static readonly FrozenDictionary<string, Entry> CoreEntries = new Dictionary<string, Entry>(StringComparer.Ordinal)
    {
        // ---- View ("Nur ansehen"): what the dashboard shows ----
        ["init"] = View(RemoteScopes.None, (t, c) => Done(t.Init(c.Caller))),
        // Each topic needs its own data area (DemandScopes).
        ["demand.set"] = View(RemoteScopes.None, (t, c) => t.Demand(c)),
        ["audio.spectrum"] = View(RemoteScopes.Media, (t, c) => { t._hooks.Spectrum(c.Holder, Arg.Flag(c.Args, "enabled")); return Done(true); }),
        ["network.ping"] = View(RemoteScopes.System, (t, c) => { t._hooks.Ping(c.Holder, Arg.Flag(c.Args, "enabled")); return Done(true); }),
        ["ha.watch"] = View(RemoteScopes.HomeAssistant, (t, c) => t.Watch(c)),
        ["games.library"] = View(RemoteScopes.Games, async (t, _) => GameList(await t.Host("games.library", []))),
        ["games.cover"] = View(RemoteScopes.Games, async (t, c) => await t.Host("games.cover", new() { ["id"] = GameId(c.Args) })),
        ["media.apps"] = View(RemoteScopes.Media, async (t, _) => MusicApps(await t.Host("media.apps", []))),
        ["weather.read"] = View(RemoteScopes.Weather, async (t, _) => Weather(await t.Host("weather.read", t.SavedPlace()))),
        ["feeds.read"] = View(RemoteScopes.None, async (t, c) => await t.Host("feeds.read", t.FeedArgs(c))),
        ["feeds.images"] = View(RemoteScopes.None, async (t, c) => t.FeedImageIds(c) is { Count: > 0 } ids ? await t.Host("feeds.images", new() { ["ids"] = ids }) : new JsonObject()),
        ["markets.quotes"] = View(RemoteScopes.None, async (t, c) => await t.Host("markets.quotes", t.QuoteArgs(c))),
        ["github.repos"] = View(RemoteScopes.None, async (t, c) => await t.Host("github.repos", t.RepoArgs(c))),
        ["github.details"] = View(RemoteScopes.None, async (t, c) => await t.Host("github.details", t.DetailArgs(c))),
        ["github.stars"] = View(RemoteScopes.None, async (t, c) => await t.Host("github.stars", new() { ["repo"] = t.SavedRepo(c) })),
        ["spotify.read"] = View(RemoteScopes.Media, async (t, c) => await t.Host("spotify.read", SpotifyRead(c.Args))),
        ["photos.list"] = View(RemoteScopes.Photos, async (t, c) => PhotoService.ForDevice(await t.Host("photos.list", new() { ["id"] = t.PhotoSource(c) }))),
        // Appointments of the Home Assistant calendars: both data areas.
        ["ha.events"] = View(RemoteScopes.HomeAssistant | RemoteScopes.Calendar, async (t, c) => await t.Host("ha.events", t.CalendarArgs(c))),
        // The hardware detail views (0.34): the hour of history of one group (graphics adapters as in the sensor ids) and
        // the stored speed test results (time, rates, ping, the connection's kind). The frame rate's hour also needs Games (HistoryArgs).
        ["hardware.history"] = View(RemoteScopes.System, async (t, c) => RemoteProjection.HardwareHistory(await t.Host("hardware.history", HistoryArgs(c)), c.Caller.Handles, c.Caller.Scopes)),
        ["speedtest.history"] = View(RemoteScopes.System, async (t, _) => RemoteProjection.SpeedTestHistory(await t.Host("speedtest.history", []))),
        // ---- Control ("Bedienen"): granted per device ----
        ["media.control"] = Control(RemoteScopes.Media, async (t, c) => await t.Host("media.control", MediaControl(c))),
        ["media.source"] = Control(RemoteScopes.Media, async (t, c) => await t.Host("media.source", MediaSource(c))),
        ["spotify.act"] = Control(RemoteScopes.Media, async (t, c) => await t.Host("spotify.act", SpotifyAct(c.Args))),
        ["audio.set"] = Control(RemoteScopes.Media, (t, c) => t.SetAudio(c)),
        ["audio.default"] = Control(RemoteScopes.Media, async (t, c) => await t.Host("audio.default", new() { ["deviceId"] = Resolve(c, RemoteHandles.AudioDevice, "deviceId") })),
        ["ha.toggle"] = Control(RemoteScopes.HomeAssistant, async (t, c) => await t.Host("ha.toggle", new() { ["entity"] = t.ToggleEntity(c) })),
        ["ha.call"] = Control(RemoteScopes.HomeAssistant, async (t, c) => await t.Host("ha.call", t.HaCall(c))),
        ["sleep.start"] = Control(RemoteScopes.Media, async (t, c) => await t.Host("sleep.start", SleepStart(c.Args))),
        ["sleep.pause"] = Control(RemoteScopes.Media, async (t, _) => await t.Host("sleep.pause", [])),
        ["sleep.resume"] = Control(RemoteScopes.Media, async (t, _) => await t.Host("sleep.resume", [])),
        ["sleep.extend"] = Control(RemoteScopes.Media, async (t, c) => await t.Host("sleep.extend", new() { ["minutes"] = Arg.Number(c.Args, "minutes", 0) })),
        ["sleep.cancel"] = Control(RemoteScopes.Media, async (t, _) => await t.Host("sleep.cancel", [])),
        // The speed test of the network detail view: "Bedienen" like the sleep timer – it changes nothing on the PC, but
        // uses its line for about half a minute. Forward the choice between two fixed services, never an address.
        ["speedtest.start"] = Control(RemoteScopes.System, async (t, c) =>
        {
            JsonObject args = new() { ["confirmMetered"] = Arg.Flag(c.Args, "confirmMetered"), ["source"] = "device" };
            if (Arg.Flag(c.Args, "libreSpeed")) args["libreSpeed"] = true;
            return RemoteProjection.SpeedTestStarted(await t.Host("speedtest.start", args));
        }),
        ["speedtest.cancel"] = Control(RemoteScopes.System, async (t, _) => await t.Host("speedtest.cancel", [])),
        // A new task, a tick, a new note in a checklist or notes card of the device's dashboard: plain text, checked here
        // and written by the PC's interface (RemoteCommands.Entries.cs). Everything else about them stays on the PC.
        ["lists.add"] = Control(RemoteScopes.Notes, (t, c) => t.AddTask(c)),
        ["lists.tick"] = Control(RemoteScopes.Notes, (t, c) => t.TickTask(c)),
        ["notes.add"] = Control(RemoteScopes.Notes, (t, c) => t.AddNote(c)),
        // The PC actions widget's actions, only with the device's own grant "PC-Aktionen" (R42; it lifts ruling
        // R40 for this grant only): over Wi-Fi too; while Windows is locked or away only what Windows itself offers
        // there (PcActionAllowed). The widget asks first on the device as on the panel.
        ["power.action"] = Control(RemoteScopes.None, (t, c) => t.RunPcAction(c)),
        // With the same grant: confirms the update this PC offers right now (RemoteCommands.Update.cs).
        ["update.install"] = Control(RemoteScopes.None, (t, c) => t.InstallUpdate(c)),
        // "discord.action" (with "Discord bedienen"), "shortcut.start" (every kind of saved tile) and "custom.run" (built
        // widgets) are entries of the part RemoteCommands.Launch.cs.
        // ---- Launch ("Starten"): granted per device; over USB and Wi-Fi (R44), not while Windows is locked (RunAsync) ----
        ["games.launch"] = Launch(RemoteScopes.Games, (t, c) => t.LaunchGame(c)),
        ["media.launch"] = Launch(RemoteScopes.Media, (t, c) => t.LaunchMusicApp(c)),
        ["media.resume"] = Launch(RemoteScopes.Media, async (t, c) => t.Started(c, "media.resume", await t.Host("media.resume", []))),
        ["steam.open"] = Launch(RemoteScopes.Games, async (t, c) => t.Started(c, "steam.open", await t.Host("steam.open", SteamOpen(c.Args)))),
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>The allowlist: the core and the three parts, each name once.</summary>
    private static readonly FrozenDictionary<string, Entry> Entries;
    /// <summary>The names of the core and of each part (the pinned tests of each part check their own).</summary>
    internal static readonly FrozenSet<string> CoreNames, PcControlNames, LaunchNames, DataNames;

    /// <summary>Adds the entries of "PC-Steuerung" on the phone (RemoteCommands.PcControl.cs, lane L8a).</summary>
    static partial void RegisterPcControl(Dictionary<string, Entry> entries);
    /// <summary>Adds the entries of every shortcut kind, custom widgets and the Discord buttons (RemoteCommands.Launch.cs,
    /// lane L8b).</summary>
    static partial void RegisterLaunch(Dictionary<string, Entry> entries);
    /// <summary>Adds the entries of notifications, Steam friends, AI limits and AI approvals (RemoteCommands.Data.cs, lane
    /// L8c).</summary>
    static partial void RegisterData(Dictionary<string, Entry> entries);

    // A static constructor, not a field initializer: it runs after every static field of every part file is set (the
    // order of field initializers across the files of a partial class is not defined).
    static RemoteCommandTable()
    {
        var pcControl = new Dictionary<string, Entry>(StringComparer.Ordinal);
        RegisterPcControl(pcControl);
        var launch = new Dictionary<string, Entry>(StringComparer.Ordinal);
        RegisterLaunch(launch);
        var data = new Dictionary<string, Entry>(StringComparer.Ordinal);
        RegisterData(data);
        // Add, never overwrite: a part cannot change an entry of the core or of another part.
        var all = new Dictionary<string, Entry>(CoreEntries, StringComparer.Ordinal);
        foreach (var (part, entries) in new[] { (nameof(RegisterPcControl), pcControl), (nameof(RegisterLaunch), launch), (nameof(RegisterData), data) })
            foreach (var (name, entry) in entries)
            {
                if (PartProblem(part, entry.Tier, entry.Grant) is { } problem) throw new InvalidOperationException(problem + ": " + name);
                all.Add(name, entry);
            }
        Entries = all.ToFrozenDictionary(StringComparer.Ordinal);
        CoreNames = CoreEntries.Keys.ToFrozenSet(StringComparer.Ordinal);
        PcControlNames = pcControl.Keys.ToFrozenSet(StringComparer.Ordinal);
        LaunchNames = launch.Keys.ToFrozenSet(StringComparer.Ordinal);
        DataNames = data.Keys.ToFrozenSet(StringComparer.Ordinal);
    }

    /// <summary>Why an entry of a part may not be in the table, or null. Each part has exactly one right of its own, and
    /// every entry of it that changes something needs that right (review T0): in <see cref="RegisterPcControl"/> every
    /// "Bedienen" or "Programme starten" entry needs <see cref="Grant.PcControl"/>; in <see cref="RegisterLaunch"/> the
    /// "Bedienen" entries (the Discord buttons) need <see cref="Grant.DiscordControl"/> (its starts need the tier
    /// "Programme starten"); in <see cref="RegisterData"/> every "Bedienen" or "Programme starten" entry (answering an
    /// approval) needs <see cref="Grant.AgentApprovals"/>. No part uses another part's right, and no right sits on an
    /// entry below "Bedienen" (it would never run). Reads ("Nur ansehen") need none.</summary>
    internal static string? PartProblem(string part, RemoteTier tier, Grant grant)
    {
        Grant? own = part switch
        {
            nameof(RegisterPcControl) => Grant.PcControl,
            nameof(RegisterLaunch) => Grant.DiscordControl,
            nameof(RegisterData) => Grant.AgentApprovals,
            _ => null,
        };
        if (own is not { } right) return "Fernbefehl eines unbekannten Teils";
        if (grant != Grant.None && grant != right) return "Fernbefehl mit dem Recht eines anderen Teils";
        if (grant != Grant.None && tier < RemoteTier.Control) return "Fernbefehl mit Recht unter „Bedienen“";
        var needsRight = part == nameof(RegisterLaunch) ? tier == RemoteTier.Control : tier >= RemoteTier.Control;
        if (needsRight && grant == Grant.None) return "Fernbefehl ohne das Recht seines Teils";
        return null;
    }

    private readonly BridgeCommands _host;
    private readonly Func<JsonNode?> _savedProfile;
    private readonly RemoteHostHooks _hooks;

    private RemoteCommandTable(BridgeCommands host, Func<JsonNode?> savedProfile, RemoteHostHooks hooks) =>
        (_host, _savedProfile, _hooks) = (host, savedProfile, hooks);

    /// <summary>The table over the host's own commands. <paramref name="savedProfile"/> gives the saved profile
    /// (profile.json as the host holds it, null before the first save); every argument that names something of the
    /// dashboard is taken from it. A remote command without a host command is a programming error and fails here.</summary>
    public static RemoteCommandTable Build(BridgeCommands host, Func<JsonNode?> savedProfile, RemoteHostHooks hooks)
    {
        ArgumentNullException.ThrowIfNull(host);
        ArgumentNullException.ThrowIfNull(savedProfile);
        ArgumentNullException.ThrowIfNull(hooks);
        var missing = Entries.Keys.Where(name => !host.TryGet(name, out _)).Order(StringComparer.Ordinal).ToList();
        if (missing.Count > 0) throw new InvalidOperationException("Fernbefehl ohne Host-Befehl: " + string.Join(", ", missing));
        return new RemoteCommandTable(host, savedProfile, hooks);
    }

    /// <summary>The commands a device may send at all (each still needs its tier and data area).</summary>
    public static IEnumerable<string> Names => Entries.Keys;
    internal static RemoteTier TierOf(string name) => Entries[name].Tier;
    internal static RemoteScopes ScopesOf(string name) => Entries[name].Scopes;
    internal static Grant GrantOf(string name) => Entries[name].Grant;
    internal static IEnumerable<string> DemandTopics => DemandScopes.Keys;
    internal static IReadOnlyDictionary<string, FrozenSet<string>> HaActions => HaCallActions;
    internal static IReadOnlySet<string> PcActionNames => PcActions;

    /// <summary>Runs <paramref name="method"/> for <paramref name="caller"/>, or throws <see cref="RemoteRefused"/>
    /// (not on the allowlist, not for this device, not while the PC is locked) or an invalid request
    /// (<see cref="Arg.Invalid"/>). The answer is already reduced for the device.</summary>
    public async Task<JsonNode?> RunAsync(IRemoteCaller caller, string? method, JsonNode? args)
    {
        ArgumentNullException.ThrowIfNull(caller);
        if (method is null || !Entries.TryGetValue(method, out var entry)) throw RemoteRefused.PcOnly();
        if (!Permits(caller, entry.Tier, entry.Scopes, entry.Grant)) throw RemoteRefused.NotGranted();
        // Ruling R44: the level "Programme starten" takes effect over Wi-Fi as over USB (until then SR-25 asked for the
        // USB mode's loopback). The person turns it on per device, warned on the PC that Wi-Fi is unencrypted (threat
        // model T31); everything else below and in each start stays as it was.
        // Nobody at the PC would see what starts.
        if (entry.Tier == RemoteTier.Launch && _hooks.SessionLocked()) throw RemoteRefused.Locked();
        var fields = args switch { null => new JsonObject(), JsonObject given => given, _ => throw Arg.Invalid("args") };
        var answer = await entry.Run(this, new Call(caller, fields));
        return RemoteProjection.Answer(answer, caller.Scopes, caller.Handles, _hooks.ImageBase(caller));
    }

    /// <summary>Whether <paramref name="caller"/> may run an entry of <paramref name="tier"/> in <paramref name="scopes"/>
    /// that needs <paramref name="grant"/>: a tier that is one and reaches it, every data area, and the device's own right
    /// (an entry with a right is "Bedienen" at least, so "Nur ansehen" never passes with a right it kept).</summary>
    internal static bool Permits(IRemoteCaller caller, RemoteTier tier, RemoteScopes scopes, Grant grant) =>
        Enum.IsDefined(caller.Tier) && caller.Tier >= tier && RemoteFieldPolicy.Granted(caller.Scopes, scopes)
        && (grant == Grant.None || caller.Tier >= RemoteTier.Control && HasGrant(caller.Device, grant));

    private static bool HasGrant(RemoteDevice device, Grant grant) => grant switch
    {
        Grant.PcControl => device.PcControl,
        Grant.DiscordControl => device.DiscordControl,
        Grant.AgentApprovals => device.AgentApprovals,
        Grant.Files => device.Files,
        _ => false,
    };

    /// <summary>A host command with arguments built here (never the device's object).</summary>
    private async Task<JsonNode?> Host(string name, JsonObject args)
    {
        if (!_host.TryGet(name, out var run)) throw RemoteRefused.PcOnly();
        var result = await run(args);
        return result switch { null => null, JsonNode node => node, _ => JsonOptions.Node(result) };
    }

    private static Task<JsonNode?> Done(JsonNode? value) => Task.FromResult(value);

    /* ---------------- view ---------------- */

    /// <summary>The device's own "init": the saved profile and the state as this device may see them (its data areas,
    /// its handles, its picture path, of the device layouts only its own), the Home Assistant controls of its dashboard.
    /// The lists of approvals and notifications start empty here: a device reads them with "agents.requests" (with
    /// "KI-Freigaben") and "notifications.list" (data area Mitteilungen) – RemoteCommands.Data.cs.</summary>
    private JsonNode Init(IRemoteCaller caller)
    {
        var imageBase = _hooks.ImageBase(caller);
        var saved = _savedProfile();
        var device = caller.Device;
        var profile = saved is JsonObject ? RemoteProjection.Profile(saved, caller.Scopes, caller.Handles, imageBase, device.LayoutId, device.InterfaceDesign) : null;
        var snapshot = RemoteProjection.Snapshot(_hooks.Snapshot(), caller.Scopes, caller.Handles, imageBase);
        // The state is up to an update old; the device tells the PC's clock by this answer (hostClock.ts).
        snapshot["time"] = Clock();
        RemoteDashboard.KeepHaControls(snapshot, RemoteDashboard.HaShown(saved, device.LayoutId));
        RemoteUpdateOffer.AddTo(snapshot, RemoteUpdateOffer.Of(_hooks.Snapshot(), saved), caller);
        return new JsonObject
        {
            ["profile"] = profile,
            ["snapshot"] = snapshot,
            // The assigned layout while the profile still has it; none: the Start dashboard.
            ["layoutId"] = Text(((profile?["deviceLayouts"] as JsonArray)?.FirstOrDefault() as JsonObject)?["id"]),
            ["version"] = _hooks.Version,
            ["requests"] = new JsonArray(),
            ["notifications"] = new JsonArray(),
        };
    }

    private Task<JsonNode?> Demand(Call c)
    {
        var topic = Arg.Str(c.Args, "topic");
        if (!DemandScopes.TryGetValue(topic, out var needed)) throw Arg.Invalid("topic");
        if (!RemoteFieldPolicy.Granted(c.Caller.Scopes, needed)) throw RemoteRefused.NotGranted();
        _hooks.Demand(c.Holder, topic, Arg.Flag(c.Args, "enabled"));
        return Done(true);
    }

    /// <summary>The entities the device shows, as far as they are on its dashboard.</summary>
    private Task<JsonNode?> Watch(Call c)
    {
        var asked = c.Args["entities"] switch { null => new JsonArray(), JsonArray list => list, _ => throw Arg.Invalid("entities") };
        var shown = RemoteDashboard.HaShown(_savedProfile(), c.LayoutId);
        _hooks.Watch(c.Holder, asked.Select(Text).OfType<string>().Where(shown.Contains).Distinct(StringComparer.Ordinal).ToList());
        return Done(true);
    }

    private static string GameId(JsonObject args)
    {
        var id = Arg.Str(args, "id");
        return id.Length is > 0 and <= 200 && !RemoteFieldPolicy.LocalPath(id) ? id : throw Arg.Invalid("id");
    }

    private static JsonArray GameList(JsonNode? answer) =>
        Each(answer, game => Text(game["id"]) is { } id && !RemoteFieldPolicy.LocalPath(id) ? Pick(game, "id", "title", "source", "lastPlayed", "manual") : null);

    private static JsonArray MusicApps(JsonNode? answer) => Each(answer, app =>
    {
        var kept = Pick(app, "id", "name", "icon", "running");
        if (kept != null && Text(kept["icon"]) is { } icon && !icon.StartsWith("data:image/", StringComparison.Ordinal)) kept["icon"] = null;
        return kept;
    });

    /// <summary>The weather place as saved on the PC (exact; the device only knows it rounded), whatever the device names or
    /// which of its cards asks. Weather switched off on the PC means no weather request for a device either. "kept": the
    /// device gets the weather the PC has at once and does not wait for the weather service (WeatherService).</summary>
    private JsonObject SavedPlace()
    {
        var place = Field(Field(_savedProfile(), "settings"), "weather") as JsonObject ?? throw new InvalidDataException("Wetterstandort fehlt.");
        if (Flag(place["enabled"]) != true) throw RemoteRefused.NotGranted();
        return new JsonObject { ["latitude"] = Number(place["latitude"]), ["longitude"] = Number(place["longitude"]), ["unit"] = Text(place["unit"]), ["kept"] = true };
    }

    private static JsonObject? Weather(JsonNode? answer)
    {
        if (answer is not JsonObject weather) return null;
        var kept = Pick(weather, "provider", "attribution", "updatedAt", "stale", "renewing")!;
        if (weather["data"] is JsonObject data)
        {
            var reduced = new JsonObject();
            foreach (var key in WeatherDataKeys)
                if (data.TryGetPropertyValue(key, out var value)) reduced[key] = value?.DeepClone();
            kept["data"] = reduced;
        }
        return kept;
    }

    /// <summary>A widget of <paramref name="kind"/> on the device's dashboard, named by the device ("widget").</summary>
    private JsonObject WidgetOf(Call c, string kind)
    {
        var id = Arg.Str(c.Args, "widget");
        return RemoteDashboard.Widgets(_savedProfile(), c.LayoutId).FirstOrDefault(w => Text(w["id"]) == id) is { } widget && Text(widget["kind"]) == kind
            ? widget
            : throw RemoteRefused.NotGranted();
    }

    private static JsonObject Config(JsonObject widget) => widget["config"] as JsonObject ?? [];

    /// <summary>The feeds of a news widget that may be fetched. Like the panel: none while one came from an imported
    /// file ("confirm") and the person has not allowed it there.</summary>
    private static List<JsonObject> FetchedFeeds(JsonObject config)
    {
        var saved = (config["newsFeeds"] as JsonArray ?? []).OfType<JsonObject>().ToList();
        return saved.Any(f => f["confirm"] is not null && Flag(f["confirm"]) != false) ? [] : saved;
    }

    private JsonObject FeedArgs(Call c)
    {
        var config = Config(WidgetOf(c, "news"));
        var feeds = new JsonArray();
        foreach (var feed in FetchedFeeds(config))
            if (Text(feed["id"]) is { } id && Text(feed["url"]) is { } url) feeds.Add(new JsonObject { ["id"] = id, ["url"] = url });
        // Never "force": the saved refresh interval holds for a device (at least 5 minutes, FeedService).
        var args = new JsonObject { ["feeds"] = feeds, ["images"] = Flag(config["newsImages"]) ?? true };
        if (Number(config["newsRefresh"]) is { } minutes) args["refresh"] = minutes;
        return args;
    }

    /// <summary>Item ids of "feeds.read" answers ("&lt;feed id&gt;:&lt;item&gt;") whose feed belongs to a news widget on
    /// the device's dashboard; others are left out. At most <see cref="MaxFeedImages"/>.</summary>
    private JsonArray FeedImageIds(Call c)
    {
        var asked = c.Args["ids"] switch { null => new JsonArray(), JsonArray list => list, _ => throw Arg.Invalid("ids") };
        var feeds = RemoteDashboard.Widgets(_savedProfile(), c.LayoutId).Where(w => Text(w["kind"]) == "news")
            .SelectMany(w => FetchedFeeds(Config(w))).Select(f => Text(f["id"])).OfType<string>().ToHashSet(StringComparer.Ordinal);
        var ids = new JsonArray();
        foreach (var id in asked.Select(Text).OfType<string>().Distinct(StringComparer.Ordinal))
        {
            if (ids.Count == MaxFeedImages) break;
            if (FeedItemPattern().Match(id) is { Success: true } item && feeds.Contains(item.Groups[1].Value)) ids.Add(id);
        }
        return ids;
    }

    /// <summary>The calendar widget keeps no range of its own: like the panel, the next seven days. Without a widget only
    /// for the clock screen saver of the device's layout when it shows the next appointment (0.34); the data areas are
    /// checked as for the widget (Home Assistant and Calendar).</summary>
    private JsonObject CalendarArgs(Call c)
    {
        if (Arg.OptStr(c.Args, "widget") is null && RemoteDashboard.SaverShowsAppointment(_savedProfile(), c.LayoutId))
            return new JsonObject { ["days"] = 7 };
        WidgetOf(c, "calendar");
        return new JsonObject { ["days"] = 7 };
    }

    private JsonObject QuoteArgs(Call c)
    {
        var config = Config(WidgetOf(c, "markets"));
        var symbols = new JsonArray();
        foreach (var symbol in (config["marketSymbols"] as JsonArray ?? []).OfType<JsonObject>())
            if (Text(symbol["kind"]) is { } kind && Text(symbol["symbol"]) is { } name) symbols.Add(new JsonObject { ["kind"] = kind, ["symbol"] = name });
        var args = new JsonObject { ["symbols"] = symbols };
        if (Text(config["marketCurrency"]) is { } currency) args["currency"] = currency;
        if (Text(config["marketRange"]) is { } range) args["range"] = range;
        return args;
    }

    private static IEnumerable<string> Repos(JsonObject config) => (config["githubRepos"] as JsonArray ?? []).Select(Text).OfType<string>();

    private JsonObject RepoArgs(Call c)
    {
        var config = Config(WidgetOf(c, "github"));
        var repos = new JsonArray();
        foreach (var repo in Repos(config)) repos.Add(repo);
        // Never "force", as with the feeds.
        var args = new JsonObject { ["repos"] = repos };
        if (Number(config["githubRefresh"]) is { } minutes) args["refresh"] = minutes;
        return args;
    }

    /// <summary>A repository of the device's GitHub widget, in the spelling saved there.</summary>
    private string SavedRepo(Call c)
    {
        var config = Config(WidgetOf(c, "github"));
        var repo = Arg.Str(c.Args, "repo");
        return Repos(config).FirstOrDefault(r => string.Equals(r, repo, StringComparison.OrdinalIgnoreCase)) ?? throw RemoteRefused.NotGranted();
    }

    private JsonObject DetailArgs(Call c) => new() { ["repo"] = SavedRepo(c), ["part"] = PcOnlyOtherwise(c.Args, "part", GithubParts) };

    private static JsonObject SpotifyRead(JsonObject args)
    {
        var read = new JsonObject { ["part"] = Choice(args, "part", SpotifyParts) };
        if (Arg.OptStr(args, "query") is { } query) read["query"] = query.Length <= 200 ? query : throw Arg.Invalid("query");
        return read;
    }

    /// <summary>A picture source of a picture frame on the device's dashboard.</summary>
    private string PhotoSource(Call c)
    {
        var id = Arg.Str(c.Args, "id");
        return RemoteDashboard.Widgets(_savedProfile(), c.LayoutId).Any(w => Text(w["kind"]) == "photos" && Text(Field(Config(w)["photoSource"], "id")) == id)
            ? id
            : throw RemoteRefused.NotGranted();
    }

    /* ---------------- control ---------------- */

    /// <summary>With the player the tap was for, if the page names it (<see cref="MediaService.Meant"/>).</summary>
    private static JsonObject MediaControl(Call c)
    {
        var args = c.Args;
        var control = new JsonObject { ["action"] = Choice(args, "action", MediaActions) };
        if (Text(control["action"]) == "seek")
            control["position"] = Arg.OptNumber(args, "position") is { } position && double.IsFinite(position) ? position : throw Arg.Invalid("position");
        if (Arg.OptStr(args, "source") is { } source) control["source"] = Player(c, source);
        return control;
    }

    /// <summary>The player to show; null lets Windows choose.</summary>
    private static JsonObject MediaSource(Call c) => new() { ["source"] = Arg.OptStr(c.Args, "source") is { } source ? Player(c, source) : null };
    /// <summary>A player of the state: a plain id ("Spotify.exe") as it is, a path-like one (the projection sends those
    /// as <see cref="RemoteHandles.MediaSource"/> handles) only as a handle of this session.</summary>
    private static string Player(Call c, string source)
    {
        if (c.Caller.Handles.TryResolve(RemoteHandles.MediaSource, source, out var real)) return real;
        var plain = source.Length <= 300 && !source.Contains('\\') && !RemoteFieldPolicy.LocalPath(source);
        return plain ? source : throw Arg.Invalid("source");
    }

    private static JsonObject SpotifyAct(JsonObject args)
    {
        var act = new JsonObject { ["action"] = Choice(args, "action", SpotifyActions) };
        foreach (var field in new[] { "uri", "context", "id" })
            if (Arg.OptStr(args, field) is { } text) act[field] = text.Length <= 200 ? text : throw Arg.Invalid(field);
        if (args["uris"] is { } uris)
        {
            if (uris is not JsonArray list || list.Count > 500) throw Arg.Invalid("uris");
            var kept = new JsonArray();
            foreach (var uri in list) kept.Add(Text(uri) is { Length: <= 200 } text ? text : throw Arg.Invalid("uris"));
            act["uris"] = kept;
        }
        if (args["play"] is not null) act["play"] = Arg.Bool(args, "play");
        return act;
    }

    /// <summary>Volume and mute of an output, input or program, named by the session's handles; of a program with several
    /// sessions all of them in one command ("sessions"). One wrong handle refuses the whole command.</summary>
    private static JsonObject AudioSet(Call c)
    {
        JsonObject set;
        if (c.Args["sessions"] is { } several)
        {
            if (several is not JsonArray { Count: > 0 and <= AudioService.MaxSessions } list) throw Arg.Invalid("sessions");
            set = new JsonObject { ["sessions"] = new JsonArray([.. list.Select(one => (JsonNode)AudioTarget(c, one as JsonObject ?? throw Arg.Invalid("sessions"), session: true))]) };
        }
        else set = AudioTarget(c, c.Args, session: c.Args["sessionId"] is not null);
        if (c.Args["mute"] is not null) set["mute"] = Arg.Bool(c.Args, "mute");
        return set;
    }
    private static JsonObject AudioTarget(Call c, JsonObject args, bool session)
    {
        var target = new JsonObject { ["deviceId"] = Resolve(c, args, RemoteHandles.AudioDevice, "deviceId") };
        if (session) target["sessionId"] = Resolve(c, args, RemoteHandles.AudioSession, "sessionId");
        if (Arg.OptNumber(args, "volume") is { } volume) target["volume"] = double.IsFinite(volume) && volume is >= 0 and <= 1 ? (float)volume : throw Arg.Invalid("volume");
        return target;
    }

    /// <summary>"audio.set" of a device. Unmuting a microphone of the snapshot (a Capture device that is not known to be
    /// open already) is reported before it runs, as the built widget's block "Mikro stumm" (MuteMicrophones) and Discord
    /// are: a device never opens the PC's microphone without a trace. Muting, the volume and speakers leave none.</summary>
    private async Task<JsonNode?> SetAudio(Call c)
    {
        var set = AudioSet(c);
        if (set["mute"] is JsonValue mute && !mute.GetValue<bool>() && set["sessionId"] is null && set["sessions"] is null
            && (Field(_hooks.Snapshot()["audio"], "devices") as JsonArray ?? []).OfType<JsonObject>()
                .Any(d => Text(d["id"]) == Text(set["deviceId"]) && Text(d["flow"]) == "Capture" && Flag(d["mute"]) != false))
            _hooks.Launched?.Invoke(c.Caller, "audio.set", RemoteTrail.MicrophoneOn);
        return await Host("audio.set", set);
    }

    /// <summary>The Windows id behind a handle this session handed out; a Windows id itself, a handle of another kind
    /// or of another session is an invalid request.</summary>
    private static string Resolve(Call c, string kind, string field) => Resolve(c, c.Args, kind, field);
    private static string Resolve(Call c, JsonObject args, string kind, string field) =>
        c.Caller.Handles.TryResolve(kind, Arg.Str(args, field), out var real) ? real : throw Arg.Invalid(field);

    /// <summary>An entity on the device's dashboard; scripts and scenes (they can do anything in the home) only with
    /// the device's own grant.</summary>
    private string Entity(Call c)
    {
        var entity = Arg.Str(c.Args, "entity");
        if (!RemoteDashboard.HaEntities(_savedProfile(), c.LayoutId).Contains(entity)) throw RemoteRefused.NotGranted();
        if (!c.Caller.Device.HaScripts && HaScriptDomains.Contains(Domain(entity))) throw RemoteRefused.NotGranted();
        return entity;
    }

    /// <summary>The domain of an entity id (checked by <see cref="RemoteDashboard.HaEntities"/>: "domain.object").</summary>
    private static string Domain(string entity) => entity[..entity.IndexOf('.')];

    /// <summary>An entity of the dashboard in a domain a device may switch (scripts and scenes with the grant).</summary>
    private string ToggleEntity(Call c)
    {
        var entity = Entity(c);
        var domain = Domain(entity);
        return HaToggleDomains.Contains(domain) || HaScriptDomains.Contains(domain) ? entity : throw RemoteRefused.PcOnly();
    }

    private JsonObject HaCall(Call c)
    {
        var entity = Entity(c);
        var action = Arg.Str(c.Args, "action");
        if (!HaCallActions.TryGetValue(Domain(entity), out var actions) || !actions.Contains(action)) throw RemoteRefused.PcOnly();
        var call = new JsonObject { ["entity"] = entity, ["action"] = action };
        switch (c.Args["value"])
        {
            case null: break;
            case JsonValue number when Number(number) is { } value: call["value"] = value; break;
            case JsonValue text when text.TryGetValue<string>(out var mode) && mode.Length <= 100: call["value"] = mode; break;
            default: throw Arg.Invalid("value");
        }
        return call;
    }

    /// <summary>"hardware.history": one of the groups and at most SensorHistory.MaxPoints points. "fps" needs the data area
    /// of the frame rate in the state (Games) as well: its hour tells when somebody played.</summary>
    private static JsonObject HistoryArgs(Call c)
    {
        var group = Choice(c.Args, "group", HistoryGroups);
        if (group == "fps") Needs(c, RemoteScopes.Games);
        return new() { ["group"] = group, ["points"] = Math.Clamp(Arg.Int(c.Args, "points", SensorHistory.MaxPoints), 10, SensorHistory.MaxPoints) };
    }

    private static JsonObject SleepStart(JsonObject args) => new()
    {
        ["mode"] = Choice(args, "mode", SleepModes, "time"),
        ["minutes"] = Arg.Number(args, "minutes", 0),
        ["fade"] = Arg.Int(args, "fade", 0),
    };

    /// <summary>"PC-Aktionen" (R42): one action of the PC actions widget, only with the device's own grant (the tier
    /// "Bedienen" is checked already) and never more than Windows itself offers where the session is
    /// (<see cref="PcActionAllowed"/>, else "Der PC ist gesperrt."). The host's own "power.action" runs exactly that
    /// action, built anew; it is reported first (the PC may be gone right after).</summary>
    private async Task<JsonNode?> RunPcAction(Call c)
    {
        if (!c.Caller.Device.PcActions) throw RemoteRefused.NotGranted();
        var action = Choice(c.Args, "action", PcActions);
        if (!PcActionAllowed(action, _hooks.Session())) throw RemoteRefused.Locked();
        _hooks.PcAction?.Invoke(c.Caller, action);
        return await Host("power.action", new() { ["action"] = action });
    }

    /// <summary>Whether a PC action may run where the Windows session is. Locking and switching the displays off always.
    /// Signing out only at an unlocked screen: Windows' lock screen offers no sign-out (it would end every program of the
    /// locked session). Sleep, hibernate, restart and shut down also at the lock screen of this session (its power button
    /// offers them), but not while the session is away or unreadable: someone else may be working at the PC, and these
    /// would skip the warning Windows gives that person.</summary>
    internal static bool PcActionAllowed(string action, SessionPresence presence) => action switch
    {
        "lock" or "displayoff" => true,
        "logoff" => presence == SessionPresence.Unlocked,
        _ => presence != SessionPresence.Away,
    };

    /* ---------------- launch ---------------- */

    /// <summary>Reports a start of the core once it went through (a refused or failed one started nothing) and passes the
    /// answer on. Saved tiles and blocks report before they run (RemoteCommands.Launch.cs): a chain may stop half way.</summary>
    private JsonNode? Started(Call c, string method, JsonNode? answer)
    {
        _hooks.Launched?.Invoke(c.Caller, method, null);
        return answer;
    }

    /// <summary>A game of the library, through the host's start that never asks on the PC (<see cref="RemoteHostHooks.LaunchGame"/>).</summary>
    private async Task<JsonNode?> LaunchGame(Call c)
    {
        var id = GameId(c.Args);
        if (_hooks.LaunchGame is not { } launch) throw RemoteRefused.PcOnly();
        await launch(id);
        return Started(c, "games.launch", true);
    }

    /// <summary>A music app of the host's catalogue (MusicService checks the id itself).</summary>
    private async Task<JsonNode?> LaunchMusicApp(Call c) =>
        Started(c, "media.launch", await Host("media.launch", new() { ["id"] = MusicApp(c.Args) }));

    private static string MusicApp(JsonObject args)
    {
        var id = Arg.Str(args, "id");
        return id.Length is > 0 and <= 64 && id.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '-' or '_' or '.') ? id : throw Arg.Invalid("id");
    }

    /// <summary>Steam's profile, chat window or friends list; a profile or chat needs a SteamID64 (digits).</summary>
    private static JsonObject SteamOpen(JsonObject args)
    {
        var open = new JsonObject { ["action"] = Choice(args, "action", SteamActions) };
        if (Text(open["action"]) != "friends")
        {
            var id = Arg.Str(args, "id");
            open["id"] = id.Length is > 0 and <= 20 && id.All(char.IsAsciiDigit) ? id : throw Arg.Invalid("id");
        }
        return open;
    }

    /* ---------------- helpers ---------------- */

    /// <summary>One of <paramref name="allowed"/>; anything else is an invalid request.</summary>
    private static string Choice(JsonObject args, string field, FrozenSet<string> allowed, string? fallback = null)
    {
        var value = fallback is null ? Arg.Str(args, field) : Arg.Str(args, field, fallback);
        return allowed.Contains(value) ? value : throw Arg.Invalid(field);
    }

    /// <summary>One of <paramref name="allowed"/>; the host's other values of the field stay on the PC.</summary>
    private static string PcOnlyOtherwise(JsonObject args, string field, FrozenSet<string> allowed)
    {
        var value = Arg.Str(args, field);
        return allowed.Contains(value) ? value : throw RemoteRefused.PcOnly();
    }

    private static JsonNode? Field(JsonNode? node, string key) => node is JsonObject o ? o[key] : null;

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    private static bool? Flag(JsonNode? node) => node is JsonValue value && value.TryGetValue<bool>(out var flag) ? flag : null;

    /// <summary>A finite JSON number, however it was made (parsed or built).</summary>
    private static double? Number(JsonNode? node) =>
        node is JsonValue value && value.GetValueKind() == JsonValueKind.Number
        && double.TryParse(value.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var number) && double.IsFinite(number) ? number : null;

    /// <summary>The named fields of an object that hold a plain value (or null).</summary>
    private static JsonObject? Pick(JsonNode? node, params string[] keys)
    {
        if (node is not JsonObject source) return null;
        var picked = new JsonObject();
        foreach (var key in keys)
            if (source.TryGetPropertyValue(key, out var value) && (value is null || value is JsonValue)) picked[key] = value?.DeepClone();
        return picked;
    }

    private static JsonArray Each(JsonNode? node, Func<JsonObject, JsonNode?> project)
    {
        var output = new JsonArray();
        foreach (var item in (node as JsonArray ?? []).OfType<JsonObject>())
            if (project(item) is { } projected) output.Add(projected);
        return output;
    }

    /// <summary>A news item id as FeedService builds it: the feed's id (profile rule [\w-]{1,64}), a colon, the item.</summary>
    [GeneratedRegex(@"^([\w-]{1,64}):[\w-]{1,40}$")]
    private static partial Regex FeedItemPattern();
}

/// <summary>
/// What a device's dashboard holds, worked out on the PC from the saved profile – never from what the device says: the
/// widgets of the device layout assigned to it (profile.deviceLayouts, id = <see cref="RemoteDevice.LayoutId"/>;
/// "custom": its own pages; otherwise the Start dashboard without its hidden widgets) or, with no layout assigned (or
/// one that is gone), the Start dashboard; and the cards of the fixed pages while the device can open them
/// (RemoteDashboard.Views.cs, <see cref="Widgets"/>). Commands that act on something of the dashboard take it from here.
/// Pure.
/// </summary>
public static partial class RemoteDashboard
{
    /// <summary>The widgets of the device's own pages only, in page order (the saved profile's own objects: read only).</summary>
    public static IReadOnlyList<JsonObject> PageWidgets(JsonNode? profile, string? layoutId)
    {
        if (profile is not JsonObject saved) return [];
        var layout = LayoutOf(saved, layoutId);
        var custom = layout != null && Text(layout["mode"]) == "custom";
        var pages = custom ? layout!["pages"] : (saved["layouts"] as JsonObject)?["standard"];
        var hidden = layout != null && !custom
            ? (layout["hidden"] as JsonArray ?? []).Select(Text).OfType<string>().ToHashSet(StringComparer.Ordinal)
            : [];
        return (pages as JsonArray ?? []).OfType<JsonObject>()
            .SelectMany(page => (page["widgets"] as JsonArray ?? []).OfType<JsonObject>())
            .Where(widget => Text(widget["id"]) is { } id && !hidden.Contains(id))
            .ToList();
    }

    /// <summary>The device's layout shows the next appointment in its clock screen saver (standby "saver": "clock" with
    /// "infoCalendar": true; 0.34). Only the layout assigned to the device on the PC counts, never what the device asks.</summary>
    public static bool SaverShowsAppointment(JsonNode? profile, string? layoutId)
    {
        if (profile is not JsonObject saved || layoutId == null) return false;
        var layout = (saved["deviceLayouts"] as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(l => Text(l["id"]) == layoutId);
        return layout?["standby"] is JsonObject standby && Text(standby["saver"]) == "clock"
            && standby["infoCalendar"] is JsonValue flag && flag.TryGetValue<bool>(out var on) && on;
    }

    /// <summary>The Home Assistant entities a device may switch ("ha.toggle", "ha.call"; still each under the domain rules):
    /// the home switches' "haEntities" of its dashboard. Only valid entity ids. A built widget's switch blocks run through
    /// "custom.run" (Launch); what a built widget only shows is in <see cref="HaShown"/>, never here (review L8b).</summary>
    public static IReadOnlySet<string> HaEntities(JsonNode? profile, string? layoutId) =>
        Valid(Widgets(profile, layoutId).SelectMany(widget => ((widget["config"] as JsonObject)?["haEntities"] as JsonArray ?? []).Select(Text)));

    /// <summary>The Home Assistant entities the dashboard shows: <see cref="HaEntities"/> and the values built widgets
    /// display, also inside a formula (as the panel's hostInterest.ts haEntitiesInUse; lane L8b). For what a device sees
    /// and watches ("ha.watch", haControls), never for switching.</summary>
    public static IReadOnlySet<string> HaShown(JsonNode? profile, string? layoutId) =>
        Valid(Widgets(profile, layoutId).SelectMany(widget => ((widget["config"] as JsonObject)?["haEntities"] as JsonArray ?? []).Select(Text)
            .Concat(BuiltWidgetEntities((widget["config"] as JsonObject)?["custom"]))));

    private static HashSet<string> Valid(IEnumerable<string?> entities) =>
        entities.OfType<string>().Where(entity => entity.Length <= 255 && EntityPattern().IsMatch(entity)).ToHashSet(StringComparer.Ordinal);

    /// <summary>The entities of a built widget's Home Assistant values (a formula's variables two levels deep, as the
    /// builder allows); none of a block of a later version, which shows nothing.</summary>
    private static IEnumerable<string?> BuiltWidgetEntities(JsonNode? custom)
    {
        IEnumerable<string?> Of(JsonNode? source, int depth) =>
            source is not JsonObject s || depth > 2 ? []
            : Text(s["kind"]) == "ha" ? [Text(s["entity"])]
            : Text(s["kind"]) == "formula" && s["vars"] is JsonObject vars ? vars.SelectMany(v => Of(v.Value, depth + 1))
            : [];
        return ((custom as JsonObject)?["blocks"] as JsonArray ?? []).OfType<JsonObject>().Where(block => !NewerValues.InBlock(block)).SelectMany(block => Of(block["source"], 0));
    }

    /// <summary>Keeps of a projected state's "haControls" the entities of <paramref name="entities"/> and the calendars
    /// (which the projection already removed without the Calendar data area). The host sends every entity some display
    /// watches; a device gets those of its own dashboard.</summary>
    public static void KeepHaControls(JsonObject state, IReadOnlySet<string> entities)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(entities);
        if (state["haControls"] is not JsonArray controls) return;
        for (var i = controls.Count - 1; i >= 0; i--)
            if (Text((controls[i] as JsonObject)?["id"]) is not { } id || !(entities.Contains(id) || id.StartsWith("calendar.", StringComparison.Ordinal)))
                controls.RemoveAt(i);
    }

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    /// <summary>A Home Assistant entity id ("domain.object"); also for built widgets' blocks (RemoteCommands.Launch.cs).</summary>
    [GeneratedRegex(@"^[a-z_]+\.[a-z0-9_]+$")]
    internal static partial Regex EntityPattern();
}

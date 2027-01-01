using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>What a phone or tablet may run on the PC: a fixed allowlist in tiers (view, control), each command with the
/// data area it needs; arguments that name something of the dashboard (feeds, repositories, Home Assistant entities,
/// the weather place) come from the saved profile, never from the device. Everything else is refused.</summary>
public sealed class RemoteCommandsTests
{
    private const string ProfileJson = """
    {
      "version": 1,
      "layouts": {
        "standard": [
          { "id": "p1", "name": "Start", "widgets": [
            { "id": "w-home", "kind": "homecontrols", "x": 0, "y": 0, "w": 3, "h": 2, "config": { "haEntities": ["light.hall", "script.night", "scene.movie", "climate.living", "lock.x", "alarm_control_panel.x", "camera.x"] } },
            { "id": "w-news", "kind": "news", "x": 3, "y": 0, "w": 3, "h": 2, "config": { "newsFeeds": [{ "id": "f1", "url": "https://news.example.com/feed.xml", "title": "News" }], "newsRefresh": 15, "newsImages": false } },
            { "id": "w-markets", "kind": "markets", "x": 6, "y": 0, "w": 3, "h": 2, "config": { "marketSymbols": [{ "id": "s1", "kind": "crypto", "symbol": "bitcoin", "above": 1 }], "marketCurrency": "USD", "marketRange": "30d" } },
            { "id": "w-github", "kind": "github", "x": 9, "y": 0, "w": 3, "h": 2, "config": { "githubRepos": ["octo/Demo"], "githubRefresh": 30 } },
            { "id": "w-photos", "kind": "photos", "x": 0, "y": 2, "w": 3, "h": 2, "config": { "photoSource": { "id": "0123456789abcdef", "name": "Urlaub", "kind": "folder" } } },
            { "id": "w-hidden", "kind": "homecontrols", "x": 3, "y": 2, "w": 3, "h": 2, "config": { "haEntities": ["switch.hidden"] } }
          ] },
          { "id": "p2", "name": "Mehr", "widgets": [
            { "id": "w-imported", "kind": "news", "x": 0, "y": 0, "w": 3, "h": 2, "config": { "newsFeeds": [{ "id": "f2", "url": "https://news.example.com/b.xml" }, { "id": "f3", "url": "http://nas.local/feed", "confirm": true }] } },
            { "id": "w-calendar", "kind": "calendar", "x": 3, "y": 0, "w": 3, "h": 2, "config": {} },
            { "id": "w-shortcuts", "kind": "shortcuts", "x": 6, "y": 0, "w": 3, "h": 2, "config": { "shortcutGroup": "Spiele" } }
          ] }
        ],
        "gaming": [ { "id": "g1", "name": "Gaming", "widgets": [ { "id": "w-gaming", "kind": "homecontrols", "x": 0, "y": 0, "w": 3, "h": 2, "config": { "haEntities": ["light.gaming"] } } ] } ]
      },
      "deviceLayouts": [
        { "id": "auto-1", "name": "Handy", "form": "phone", "mode": "auto", "hidden": ["w-hidden"] },
        { "id": "custom-1", "name": "Tablet", "form": "tablet", "mode": "custom", "hidden": ["w-kitchen"], "pages": [
          { "id": "c1", "name": "Küche", "widgets": [ { "id": "w-kitchen", "kind": "homecontrols", "x": 0, "y": 0, "w": 3, "h": 2, "config": { "haEntities": ["light.kitchen"] } } ] }
        ] }
      ],
      "shortcuts": [
        { "id": "sc1", "label": "Editor", "type": "app", "target": "C:\\Tools\\editor.exe", "icon": "data:image/png;base64,AAAA", "group": "Werkzeuge" },
        { "id": "sc-same-folder", "label": "Editor im eigenen Ordner", "type": "app", "target": "C:\\Tools\\editor.exe", "workingDirectory": "C:\\Tools", "arguments": "" },
        { "id": "sc-web", "label": "Seite", "type": "url", "target": "https://example.com/" },
        { "id": "sc-docs", "label": "Dokumente", "type": "folder", "target": "C:\\Docs" },
        { "id": "sc-args", "label": "Mit Argumenten", "type": "app", "target": "C:\\Tools\\editor.exe", "arguments": "--evil" },
        { "id": "sc-script", "label": "Skript", "type": "script", "target": "C:\\Tools\\run.ps1" },
        { "id": "sc-keys", "label": "Tasten", "type": "hotkey", "target": "CTRL+ALT+T" },
        { "id": "sc-chain", "label": "Kette", "type": "url", "target": "https://example.com/", "steps": [ { "type": "url", "target": "https://example.com/" } ] },
        { "id": "sc-imported", "label": "Importiert", "type": "url", "target": "https://example.com/", "confirm": true },
        { "id": "sc-other-folder", "label": "Anderer Startordner", "type": "app", "target": "C:\\Tools\\editor.exe", "workingDirectory": "C:\\Other" },
        { "id": "sc-system", "label": "Ton", "type": "system", "target": "audio" },
        { "id": "sc-share", "label": "Freigabe", "type": "folder", "target": "\\\\nas\\share" },
        { "id": "sc-odd", "label": "Kaputt", "type": "app", "target": "C:\\Tools\\editor.exe", "arguments": 5 },
        { "id": "sc-empty", "label": "Leer", "type": "app", "target": "" }
      ],
      "settings": { "language": "de", "weather": { "enabled": true, "name": "Testort", "latitude": 52.123456, "longitude": 13.654321, "unit": "celsius" } }
    }
    """;

    private const string AudioDevice = "{0.0.0.00000000}.{11111111-2222-3333-4444-555555555555}";
    private const string AudioSession = AudioDevice + "|session-of-a-program%b{00000000-0000-0000-0000-000000000000}";

    /// <summary>The names of the real host table (MainWindow.Commands()), read from its source.</summary>
    private static readonly string[] HostNames = ReadHostNames();

    private static string[] ReadHostNames()
    {
        var source = Repository.ReadMainWindow();
        var start = source.IndexOf("private BridgeCommands Commands() => new()", StringComparison.Ordinal);
        Assert.True(start >= 0, "MainWindow.Commands() not found.");
        var end = source.IndexOf("\n    };", start, StringComparison.Ordinal);
        var names = Regex.Matches(source[start..end], @"^\s*\{\s*""([a-z]+(?:\.[A-Za-z]+){0,2})""\s*,", RegexOptions.Multiline).Select(m => m.Groups[1].Value).ToArray();
        Assert.True(names.Length > 100, "Too few host commands found.");
        return names;
    }

    private sealed class Caller(RemoteTier tier, RemoteScopes scopes = RemoteScopes.Default, string? layoutId = "auto-1", bool haScripts = false, bool secure = false, bool pcActions = false, string? design = null) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Testgerät", "phone", tier, scopes, haScripts, layoutId, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch) { PcActions = pcActions, InterfaceDesign = design };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => secure;
    }

    /// <summary>A host table with every real command name; each records its call and answers true or a set answer.</summary>
    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        public readonly Dictionary<string, Func<JsonNode, object?>> Answers = [];
        public readonly List<string> Leases = [];
        /// <summary>Games started through the hook that never asks on the PC.</summary>
        public readonly List<string> Games = [];
        /// <summary>What the table reported as started (RemoteHostHooks.Launched): the device's id and fixed words.</summary>
        public readonly List<string> Reports = [];
        /// <summary>The notices "ausgelöst von …" of PC actions, each with the host's power calls made so far (the notice
        /// comes first).</summary>
        public readonly List<string> PcReports = [];
        public bool Locked;
        /// <summary>Where the Windows session is, for the PC actions.</summary>
        public SessionPresence Presence = SessionPresence.Unlocked;
        /// <summary>Game ids the quiet start refuses as the PC would ask first (an imported entry).</summary>
        public readonly HashSet<string> AskingGames = [];
        public JsonNode? Profile = JsonNode.Parse(ProfileJson);
        public JsonObject State = new();

        public BridgeCommands Commands(IEnumerable<string>? names = null)
        {
            var table = new BridgeCommands();
            foreach (var name in names ?? HostNames)
                table.Add(name, args =>
                {
                    Calls.Add((name, (JsonObject)args.DeepClone()));
                    return Answers.TryGetValue(name, out var answer) ? answer(args) : true;
                });
            return table;
        }

        public RemoteCommandTable Table() => RemoteCommandTable.Build(Commands(), () => Profile, new RemoteHostHooks
        {
            Snapshot = () => State,
            ImageBase = _ => "/m/CAP",
            Demand = (holder, topic, enabled) => Leases.Add($"demand {holder} {topic} {enabled}"),
            Spectrum = (holder, enabled) => Leases.Add($"spectrum {holder} {enabled}"),
            Ping = (holder, enabled) => Leases.Add($"ping {holder} {enabled}"),
            Watch = (holder, entities) => Leases.Add($"watch {holder} {string.Join(",", entities.Order(StringComparer.Ordinal))}"),
            Version = "9.9.9",
            SessionLocked = () => Locked,
            Session = () => Presence,
            LaunchGame = id => { if (AskingGames.Contains(id)) throw RemoteRefused.PcOnly(); Games.Add(id); return Task.FromResult<string?>("Lantern Woods"); },
            Launched = (caller, method, what) => Reports.Add($"{caller.Device.Id}|{method}|{what}"),
            PcAction = (caller, action) => PcReports.Add($"{caller.Device.Id}|{action}|{Calls.Count(c => c.Name == "power.action")}"),
            // The one way a saved entry starts (its own tests: RemoteCommandsLaunchTests, RemoteCommandsStepsTests).
            Question = entry => entry.EveryTime ? new EmberDeck.Services.Steps.StepQuestion(true, [], false) : null,
            RunSaved = (_, action, _) => { Calls.Add(("saved", (JsonObject)action.DeepClone())); return Task.CompletedTask; },
        });

        public (string Name, JsonObject Args) Only(string name) => Assert.Single(Calls, c => c.Name == name);
    }

    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();

    private static async Task<RemoteRefused> Refused(RemoteCommandTable table, IRemoteCaller caller, string method, string args = "{}") =>
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, method, A(args)));

    private const string PcOnly = "Nur am PC möglich.";
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";
    private const string LockedText = "Der PC ist gesperrt.";

    /* ---------------- the brief's cases ---------------- */

    [Fact]
    public async Task View_cannot_control_media()
    {
        var host = new Host();
        var table = host.Table();
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "media.control", """{"action":"toggle"}""")).Message);
        foreach (var control in new[] { "media.source", "spotify.act", "audio.set", "audio.default", "ha.toggle", "ha.call", "sleep.start", "sleep.cancel" })
            await Refused(table, new Caller(RemoteTier.View), control, """{"action":"lock","entity":"light.hall"}""");
        Assert.Empty(host.Calls);

        await table.RunAsync(new Caller(RemoteTier.Control), "media.control", A("""{"action":"toggle"}"""));
        Assert.Equal("toggle", host.Only("media.control").Args["action"]!.GetValue<string>());
    }

    [Fact]
    public async Task Profile_save_is_never_remote()
    {
        var host = new Host();
        var table = host.Table();
        foreach (var caller in new[] { new Caller(RemoteTier.View), new Caller(RemoteTier.Control), new Caller(RemoteTier.Launch, secure: true) })
        {
            Assert.Equal(PcOnly, (await Refused(table, caller, "profile.save", ProfileJson)).Message);
            foreach (var never in new[] { "profiles.switch", "profile.import", "settings.read", "ha.configure", "integrations.set", "codex.start", "claude.launch", "request.answer", "update.check", "update.page", "app.uninstall", "file.pick", "windows.move", "remote.pair.start", "unknown.command" })
                Assert.Equal(PcOnly, (await Refused(table, caller, never)).Message);
        }
        Assert.Empty(host.Calls);
    }

    /* ---------------- rights of their own (E10, lane L5a) ---------------- */

    /// <summary>A device with the given tier and rights of its own, every data area.</summary>
    private sealed class GrantCaller(RemoteTier tier, bool pcControl = false, bool discordControl = false, bool agentApprovals = false) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Demo-Pixel", "phone", tier, RemoteScopes.All, false, "auto-1", null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)
        {
            PcControl = pcControl, DiscordControl = discordControl, AgentApprovals = agentApprovals,
        };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => RemoteScopes.All;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    private static readonly RemoteCommandTable.Grant[] NewGrants = [RemoteCommandTable.Grant.PcControl, RemoteCommandTable.Grant.DiscordControl, RemoteCommandTable.Grant.AgentApprovals];

    private static GrantCaller With(RemoteCommandTable.Grant grant, RemoteTier tier = RemoteTier.Launch, bool held = true) => new(tier,
        pcControl: held && grant == RemoteCommandTable.Grant.PcControl, discordControl: held && grant == RemoteCommandTable.Grant.DiscordControl,
        agentApprovals: held && grant == RemoteCommandTable.Grant.AgentApprovals);

    [Fact]
    public void NewGrantsNeedControlTier()
    {
        // "PC-Steuerung", "Discord bedienen" and "KI-Freigaben" act only from "Bedienen" on: "Nur ansehen" never passes
        // with a right it kept, whatever its data areas.
        foreach (var grant in NewGrants)
        {
            Assert.False(RemoteCommandTable.Permits(With(grant, RemoteTier.View), RemoteTier.Control, RemoteScopes.None, grant), grant.ToString());
            Assert.True(RemoteCommandTable.Permits(With(grant, RemoteTier.Control), RemoteTier.Control, RemoteScopes.None, grant), grant.ToString());
            Assert.True(RemoteCommandTable.Permits(With(grant, RemoteTier.Launch), RemoteTier.Control, RemoteScopes.None, grant), grant.ToString());
            // A tier that is none passes nothing.
            Assert.False(RemoteCommandTable.Permits(With(grant, (RemoteTier)7), RemoteTier.Control, RemoteScopes.None, grant), grant.ToString());
        }
        // The parts may never put a right on an entry below "Bedienen".
        Assert.NotNull(RemoteCommandTable.PartProblem("RegisterPcControl", RemoteTier.View, RemoteCommandTable.Grant.PcControl));
    }

    [Fact]
    public void CommandOfNewGrantRefusedWithoutIt()
    {
        // The parts (lanes L8a–c) write their entries as Control(scopes, Grant.X, …): such an entry runs only for a device
        // that holds exactly that right, never for one holding another right or "Programme starten" alone.
        foreach (var grant in NewGrants)
        {
            Assert.False(RemoteCommandTable.Permits(With(grant, held: false), RemoteTier.Control, RemoteScopes.System, grant), grant.ToString());
            foreach (var other in NewGrants.Where(g => g != grant))
                Assert.False(RemoteCommandTable.Permits(With(other), RemoteTier.Control, RemoteScopes.System, grant), $"{other} for {grant}");
            Assert.True(RemoteCommandTable.Permits(With(grant), RemoteTier.Control, RemoteScopes.System, grant), grant.ToString());
            // Its data area still counts on top.
            var noAreas = new FakeAreas(With(grant), RemoteScopes.Media);
            Assert.False(RemoteCommandTable.Permits(noAreas, RemoteTier.Control, RemoteScopes.System, grant), grant.ToString());
        }
        // Every entry the parts registered so far is checked the same way (RunAsync uses Permits with its entry's right).
        foreach (var name in RemoteCommandTable.PcControlNames.Concat(RemoteCommandTable.LaunchNames).Concat(RemoteCommandTable.DataNames))
            if (RemoteCommandTable.GrantOf(name) is var grant && grant != RemoteCommandTable.Grant.None)
                Assert.False(RemoteCommandTable.Permits(With(grant, held: false), RemoteCommandTable.TierOf(name), RemoteCommandTable.ScopesOf(name), grant), name);
    }

    /// <summary>A caller as another one, with other data areas.</summary>
    private sealed class FakeAreas(IRemoteCaller caller, RemoteScopes scopes) : IRemoteCaller
    {
        public string SessionId => caller.SessionId;
        public RemoteDevice Device => caller.Device;
        public RemoteTier Tier => caller.Tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles => caller.Handles;
        public bool Secure => caller.Secure;
    }

    [Fact]
    public async Task DefaultsNeverSettableFromDevice()
    {
        // "remote.defaults" (the rights of newly paired devices) is a command of the PC's own interface: on the host's
        // bridge, never on a device's allowlist – not even for a device that may do everything (E10).
        Assert.Contains("remote.defaults", HostNames);
        Assert.DoesNotContain("remote.defaults", RemoteCommandTable.Names);
        Assert.DoesNotContain(RemoteCommandTable.Names, name => name.StartsWith("remote.", StringComparison.Ordinal));
        var host = new Host();
        var table = host.Table();
        var everything = new GrantCaller(RemoteTier.Launch, pcControl: true, discordControl: true, agentApprovals: true);
        foreach (var args in new[] { "{}", """{"set":{"tier":"launch","scopes":["system"]}}""" })
            Assert.Equal(PcOnly, (await Refused(table, everything, "remote.defaults", args)).Message);
        Assert.Empty(host.Calls);
    }

    [Fact]
    public async Task Shortcut_run_and_other_starts_stay_on_the_pc()
    {
        // "shortcut.run" takes a whole action from the sender: never from a device, which starts saved tiles by id only.
        var host = new Host();
        var table = host.Table();
        Assert.Equal(PcOnly, (await Refused(table, new Caller(RemoteTier.Launch, RemoteScopes.Default, secure: true), "shortcut.run", """{"id":"sc1","type":"app","target":"C:\\Tools\\editor.exe"}""")).Message);
        foreach (var start in new[] { "system.open", "games.install", "claude.launch", "codex.start" })
            Assert.Equal(PcOnly, (await Refused(table, new Caller(RemoteTier.Launch, secure: true), start, """{"id":"x","name":"audio","appId":"1"}""")).Message);
        Assert.Empty(host.Calls);
        Assert.DoesNotContain("shortcut.run", RemoteCommandTable.Names);
    }

    /* ---------------- Launch ("Starten"): Task 21a ---------------- */

    private static readonly (string Method, string Args)[] Starts =
    [
        ("shortcut.start", """{"id":"sc1"}"""),
        ("games.launch", """{"id":"steam:730"}"""),
        ("media.launch", """{"id":"spotify"}"""),
        ("media.resume", "{}"),
        ("steam.open", """{"action":"friends"}"""),
    ];

    [Fact]
    public async Task Launch_works_over_wifi_with_the_level()
    {
        // Ruling R44 (changed on purpose; until then SR-25 refused every start over plain HTTP in the home network): the
        // level "Programme starten" takes effect over Wi-Fi as over USB, with the same reports to the host.
        var host = new Host();
        var table = host.Table();
        var wifi = new Caller(RemoteTier.Launch, secure: false);
        foreach (var (method, args) in Starts) await table.RunAsync(wifi, method, A(args));
        Assert.Equal(["saved", "media.launch", "media.resume", "steam.open"], host.Calls.Select(c => c.Name));
        Assert.Equal(["steam:730"], host.Games);
        Assert.Equal(5, host.Reports.Count);
        // The same device over the USB link (loopback, secure) starts them as before.
        foreach (var (method, args) in Starts) await table.RunAsync(new Caller(RemoteTier.Launch, secure: true), method, A(args));
        Assert.Equal(10, host.Reports.Count);
    }

    [Fact]
    public async Task Launch_over_wifi_keeps_every_other_limit()
    {
        // R44 drops only the USB requirement: without the level, while Windows is locked, for a network folder, for a tile that
        // asks first, without shortcut tiles on the device's dashboard and for games the PC would ask about, nothing starts.
        var host = new Host();
        var table = host.Table();
        foreach (var tier in new[] { RemoteTier.View, RemoteTier.Control })
            foreach (var (method, args) in Starts)
                Assert.Equal(NotGranted, (await Refused(table, new Caller(tier, secure: false), method, args)).Message);
        var wifi = new Caller(RemoteTier.Launch, secure: false);
        Assert.Equal(PcOnly, (await Refused(table, wifi, "shortcut.start", """{"id":"sc-share"}""")).Message);
        Assert.NotNull((await table.RunAsync(wifi, "shortcut.start", A("""{"id":"sc-imported"}""")))!["ask"]);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Launch, layoutId: "custom-1", secure: false), "shortcut.start", """{"id":"sc1"}""")).Message);
        host.AskingGames.Add("imported:1");
        Assert.Equal(PcOnly, (await Refused(table, wifi, "games.launch", """{"id":"imported:1"}""")).Message);
        // The payload's target never counts, over Wi-Fi either.
        await table.RunAsync(wifi, "shortcut.start", A("""{"id":"sc1","target":"C:\\Windows\\System32\\cmd.exe","arguments":"/c evil"}"""));
        Assert.Equal("""{"id":"sc1","label":"Editor","type":"app","target":"C:\\Tools\\editor.exe"}""", host.Only("saved").Args.ToJsonString());
        host.Locked = true;
        foreach (var (method, args) in Starts)
            Assert.Equal(LockedText, (await Refused(table, wifi, method, args)).Message);
        Assert.Empty(host.Games);
        Assert.Equal(["d1|shortcut.start|app"], host.Reports);
    }

    [Fact]
    public async Task A_start_reports_the_command_and_never_what_it_was_called()
    {
        // One report per start, with the device and fixed words: never the tile's label, the game's title or the music app.
        var host = new Host();
        host.State = new JsonObject { ["mediaLast"] = new JsonObject { ["title"] = "Lied", ["app"] = "tidal", ["appName"] = "TIDAL" } };
        var table = host.Table();
        foreach (var (method, args) in Starts) await table.RunAsync(new Caller(RemoteTier.Launch, secure: true), method, A(args));
        Assert.Equal(
            ["d1|shortcut.start|app", "d1|games.launch|", "d1|media.launch|", "d1|media.resume|", "d1|steam.open|"],
            host.Reports);
    }

    [Fact]
    public async Task A_music_app_starts_without_reading_the_list_of_music_apps()
    {
        var host = new Host();
        host.Answers["media.apps"] = _ => throw new IOException("list not readable");
        var table = host.Table();
        await table.RunAsync(new Caller(RemoteTier.Launch, secure: true), "media.launch", A("""{"id":"spotify"}"""));
        Assert.Equal("""{"id":"spotify"}""", Assert.Single(host.Calls).Args.ToJsonString());
        Assert.Equal(["d1|media.launch|"], host.Reports);
    }

    [Fact]
    public async Task Launch_refused_without_launch_tier()
    {
        var host = new Host();
        var table = host.Table();
        foreach (var tier in new[] { RemoteTier.View, RemoteTier.Control })
            foreach (var (method, args) in Starts)
                Assert.Equal(NotGranted, (await Refused(table, new Caller(tier, secure: true), method, args)).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Games);
        // And each start needs its data area: games and Steam the games, music apps the media.
        foreach (var (method, args, area) in new[] { ("games.launch", """{"id":"steam:730"}""", RemoteScopes.Games), ("steam.open", """{"action":"friends"}""", RemoteScopes.Games),
                     ("media.launch", """{"id":"spotify"}""", RemoteScopes.Media), ("media.resume", "{}", RemoteScopes.Media) })
            Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Launch, RemoteScopes.Default & ~area, secure: true), method, args)).Message);
        Assert.Empty(host.Calls);
    }

    [Fact]
    public async Task A_table_that_cannot_say_whether_something_asks_asks_about_everything()
    {
        // Network folders and broken entries stay on the PC, whatever else is wired.
        var host = new Host();
        var table = host.Table();
        var usb = new Caller(RemoteTier.Launch, secure: true);
        foreach (var id in new[] { "sc-share", "sc-odd", "sc-empty" })
            Assert.Equal(PcOnly, (await Refused(table, usb, "shortcut.start", $$"""{"id":"{{id}}"}""")).Message);
        // Forgotten RemoteHostHooks.Question: nothing starts unseen.
        var started = 0;
        var forgotten = RemoteCommandTable.Build(host.Commands(), () => host.Profile, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            SessionLocked = () => false, RunSaved = (_, _, _) => { started++; return Task.CompletedTask; },
        });
        foreach (var id in new[] { "sc1", "sc-web", "sc-script", "sc-system" })
            Assert.NotNull((await forgotten.RunAsync(usb, "shortcut.start", A($$"""{"id":"{{id}}"}""")))!["ask"]);
        Assert.Equal(0, started);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);

        // An app with an empty argument and its own folder as start folder, a web page and a local folder start.
        foreach (var id in new[] { "sc-same-folder", "sc-web", "sc-docs" })
            await table.RunAsync(usb, "shortcut.start", A($$"""{"id":"{{id}}"}"""));
        Assert.Equal(
            ["""{"id":"sc-same-folder","label":"Editor im eigenen Ordner","type":"app","target":"C:\\Tools\\editor.exe","workingDirectory":"C:\\Tools"}""",
             """{"id":"sc-web","label":"Seite","type":"url","target":"https://example.com/"}""",
             """{"id":"sc-docs","label":"Dokumente","type":"folder","target":"C:\\Docs"}"""],
            host.Calls.Select(c => c.Args.ToJsonString(new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping })));
    }

    [Fact]
    public async Task Shortcut_start_resolves_target_from_profile()
    {
        var host = new Host();
        var table = host.Table();
        var usb = new Caller(RemoteTier.Launch, secure: true);
        await table.RunAsync(usb, "shortcut.start", A("""{"id":"sc1","target":"C:\\Windows\\System32\\cmd.exe","type":"script","arguments":"/c evil","workingDirectory":"C:\\Windows"}"""));
        var run = host.Only("saved").Args;
        Assert.Equal("""{"id":"sc1","label":"Editor","type":"app","target":"C:\\Tools\\editor.exe"}""", run.ToJsonString());
        Assert.DoesNotContain("cmd.exe", run.ToJsonString());
        Assert.Equal(["d1|shortcut.start|app"], host.Reports);

        // An id the profile does not have, or none: nothing starts.
        Assert.Equal(NotGranted, (await Refused(table, usb, "shortcut.start", """{"id":"gone"}""")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(usb, "shortcut.start", A("""{"target":"C:\\Windows\\System32\\cmd.exe"}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(usb, "shortcut.start", A($$"""{"id":"{{new string('x', 200)}}"}""")));
        // Only with shortcut tiles on the device's dashboard (the tablet's own layout has none).
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Launch, layoutId: "custom-1", secure: true), "shortcut.start", """{"id":"sc1"}""")).Message);
        // No saved profile yet: nothing to start.
        host.Profile = null;
        Assert.Equal(NotGranted, (await Refused(table, usb, "shortcut.start", """{"id":"sc1"}""")).Message);
        Assert.Single(host.Calls);
    }

    [Fact]
    public async Task Launch_refused_while_session_locked()
    {
        var host = new Host { Locked = true };
        var table = host.Table();
        foreach (var (method, args) in Starts)
            Assert.Equal(LockedText, (await Refused(table, new Caller(RemoteTier.Launch, secure: true), method, args)).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Games);
        // Controlling (media, Home Assistant) still works on a locked PC.
        await table.RunAsync(new Caller(RemoteTier.Launch, secure: true), "media.control", A("""{"action":"toggle"}"""));

        // A table built without the lock check never starts anything (it counts as locked).
        var bare = RemoteCommandTable.Build(host.Commands(), () => host.Profile, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
        });
        Assert.Equal(LockedText, (await Refused(bare, new Caller(RemoteTier.Launch, secure: true), "shortcut.start", """{"id":"sc1"}""")).Message);
    }

    [Fact]
    public async Task Launch_arguments_are_checked_and_rebuilt()
    {
        var host = new Host();
        var table = host.Table();
        var usb = new Caller(RemoteTier.Launch, secure: true);
        await table.RunAsync(usb, "media.launch", A("""{"id":"spotify","path":"C:\\evil.exe"}"""));
        Assert.Equal("""{"id":"spotify"}""", host.Only("media.launch").Args.ToJsonString());
        await table.RunAsync(usb, "steam.open", A("""{"action":"chat","id":"76561190000000000","url":"steam://evil"}"""));
        Assert.Equal("""{"action":"chat","id":"76561190000000000"}""", host.Only("steam.open").Args.ToJsonString());
        await table.RunAsync(usb, "media.resume", A("""{"app":"x"}"""));
        Assert.Equal("{}", host.Only("media.resume").Args.ToJsonString());
        foreach (var (method, args) in new[] { ("media.launch", """{"id":"C:\\evil.exe"}"""), ("media.launch", "{}"), ("steam.open", """{"action":"chat","id":"abc"}"""),
                     ("steam.open", """{"action":"install"}"""), ("games.launch", """{"id":"C:\\Games\\x.exe"}"""), ("games.launch", "{}") })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(usb, method, A(args)));
        Assert.Empty(host.Games);
        Assert.Equal(["media.launch", "steam.open", "media.resume"], host.Calls.Select(c => c.Name));

        // A table without the quiet game start never starts a game (the host's own would ask on the PC).
        var quiet = RemoteCommandTable.Build(host.Commands(), () => host.Profile, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            SessionLocked = () => false,
        });
        Assert.Equal(PcOnly, (await Refused(quiet, usb, "games.launch", """{"id":"steam:730"}""")).Message);
        Assert.DoesNotContain(host.Calls, c => c.Name == "games.launch");
    }

    [Fact]
    public async Task Feeds_read_ignores_device_urls()
    {
        var host = new Host();
        var table = host.Table();
        await table.RunAsync(new Caller(RemoteTier.View), "feeds.read",
            A("""{"widget":"w-news","feeds":[{"id":"x","url":"http://router.example/admin"}],"refresh":5,"images":true,"force":true}"""));
        var args = host.Only("feeds.read").Args;
        var feed = Assert.Single(args["feeds"]!.AsArray())!;
        Assert.Equal("f1", feed["id"]!.GetValue<string>());
        Assert.Equal("https://news.example.com/feed.xml", feed["url"]!.GetValue<string>());
        Assert.Equal(15, args["refresh"]!.GetValue<double>());
        Assert.False(args["images"]!.GetValue<bool>());
        Assert.Null(args["force"]);
        Assert.DoesNotContain("router.example", args.ToJsonString());

        // Like the panel: feeds of an imported file wait for the person's permission on the PC.
        await table.RunAsync(new Caller(RemoteTier.View), "feeds.read", A("""{"widget":"w-imported"}"""));
        Assert.Empty(host.Calls.Last().Args["feeds"]!.AsArray());

        // Only a news widget on this device's dashboard.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "feeds.read", """{"widget":"w-markets"}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "feeds.read", """{"widget":"w-unknown"}""")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(RemoteTier.View), "feeds.read", A("""{"feeds":[]}""")));
    }

    [Fact]
    public async Task Ha_toggle_refuses_entity_not_on_device_dashboard()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        await table.RunAsync(phone, "ha.toggle", A("""{"entity":"light.hall"}"""));
        Assert.Equal("light.hall", host.Only("ha.toggle").Args["entity"]!.GetValue<string>());

        // Hidden on this device, only on another view, only on another device's layout, unknown.
        foreach (var entity in new[] { "switch.hidden", "light.gaming", "light.kitchen", "lock.front_door" })
        {
            Assert.Equal(NotGranted, (await Refused(table, phone, "ha.toggle", $$"""{"entity":"{{entity}}"}""")).Message);
            Assert.Equal(NotGranted, (await Refused(table, phone, "ha.call", $$"""{"entity":"{{entity}}","action":"brightness","value":50}""")).Message);
        }
        // The tablet's own layout has the kitchen light (its "hidden" list does not apply to an own layout).
        await table.RunAsync(new Caller(RemoteTier.Control, layoutId: "custom-1"), "ha.call", A("""{"entity":"light.kitchen","action":"brightness","value":50}"""));
        var call = host.Only("ha.call").Args;
        Assert.Equal("light.kitchen", call["entity"]!.GetValue<string>());
        Assert.Equal(50, call["value"]!.GetValue<double>());
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, layoutId: "custom-1"), "ha.toggle", """{"entity":"light.hall"}""")).Message);
        // Without a layout (or a layout that is gone): the Start dashboard.
        await table.RunAsync(new Caller(RemoteTier.Control, layoutId: null), "ha.toggle", A("""{"entity":"switch.hidden"}"""));
        await table.RunAsync(new Caller(RemoteTier.Control, layoutId: "gone"), "ha.toggle", A("""{"entity":"switch.hidden"}"""));
        // Without Home Assistant in its data areas: nothing.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, RemoteScopes.Default & ~RemoteScopes.HomeAssistant), "ha.toggle", """{"entity":"light.hall"}""")).Message);
    }

    [Fact]
    public async Task Ha_script_needs_grant()
    {
        var host = new Host();
        var table = host.Table();
        foreach (var entity in new[] { "script.night", "scene.movie" })
        {
            Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control), "ha.toggle", $$"""{"entity":"{{entity}}"}""")).Message);
            Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control), "ha.call", $$"""{"entity":"{{entity}}","action":"playPause"}""")).Message);
        }
        Assert.Empty(host.Calls);
        await table.RunAsync(new Caller(RemoteTier.Control, haScripts: true), "ha.toggle", A("""{"entity":"script.night"}"""));
        await table.RunAsync(new Caller(RemoteTier.Control, haScripts: true), "ha.toggle", A("""{"entity":"scene.movie"}"""));
        Assert.Equal(2, host.Calls.Count(c => c.Name == "ha.toggle"));
        // Scripts and scenes have no finer controls, granted or not.
        Assert.Equal(PcOnly, (await Refused(table, new Caller(RemoteTier.Control, haScripts: true), "ha.call", """{"entity":"script.night","action":"playPause"}""")).Message);
        Assert.DoesNotContain(host.Calls, c => c.Name == "ha.call");
    }

    [Fact]
    public async Task Ha_controls_only_allowlisted_domains_and_actions()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control, haScripts: true);
        // On the device's dashboard, and still never from a device: whatever the host itself would allow.
        foreach (var entity in new[] { "lock.x", "alarm_control_panel.x", "camera.x", "climate.living" })
            Assert.Equal(PcOnly, (await Refused(table, phone, "ha.toggle", $$"""{"entity":"{{entity}}"}""")).Message);
        // Thermostats too (ruling R40): a device shows them read-only and never sets a temperature or a mode.
        foreach (var (entity, action) in new[] { ("lock.x", "open"), ("alarm_control_panel.x", "off"), ("camera.x", "playPause"), ("light.hall", "unlock"), ("light.hall", "percentage"),
                     ("climate.living", "off"), ("climate.living", "temperature"), ("climate.living", "hvacMode") })
            Assert.Equal(PcOnly, (await Refused(table, phone, "ha.call", $$"""{"entity":"{{entity}}","action":"{{action}}","value":1}""")).Message);
        Assert.Empty(host.Calls);

        await table.RunAsync(phone, "ha.call", A("""{"entity":"light.hall","action":"off"}"""));
        Assert.Equal(1, host.Calls.Count(c => c.Name == "ha.call"));
    }

    [Fact]
    public void Ha_call_actions_are_the_hosts_finer_controls_of_the_switchable_domains_only()
    {
        // Ruling R40: exactly the host's own finer controls (HomeAssistantControls.ControlCall), but only for the domains a
        // device may switch – never a thermostat's.
        var source = Repository.Read("src/EmberDeck/Services/HomeAssistantControls.cs");
        var host = Regex.Matches(source, @"case \(""([a-z_]+)"", ""([A-Za-z]+)""\)").Select(m => $"{m.Groups[1].Value}.{m.Groups[2].Value}").Order(StringComparer.Ordinal).ToArray();
        Assert.True(host.Length > 10, "ControlCall cases not found.");
        var remote = RemoteCommandTable.HaActions.SelectMany(p => p.Value.Select(action => $"{p.Key}.{action}")).Order(StringComparer.Ordinal).ToArray();
        Assert.Equal(host.Where(call => !call.StartsWith("climate.", StringComparison.Ordinal)), remote);
        Assert.Contains(host, call => call.StartsWith("climate.", StringComparison.Ordinal));
        Assert.DoesNotContain("climate", RemoteCommandTable.HaActions.Keys);
    }

    [Fact]
    public async Task Discord_switches_need_the_right_Discord_bedienen()
    {
        // The host's mute and deafen switch over, so they may turn the PC's microphone on: since the Android app plan
        // (E10, lane L8b) a device switches Discord only with its own right "Discord bedienen" (RemoteCommandsLaunchTests);
        // without it nothing, whatever its tier and link.
        var host = new Host();
        var table = host.Table();
        foreach (var caller in new[] { new Caller(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.DiscordVoice), new Caller(RemoteTier.Launch, RemoteScopes.Default | RemoteScopes.DiscordVoice, secure: true) })
            foreach (var action in new[] { "mute", "deafen", "join", "leave", "servers", "messages", "userVolume" })
                Assert.Equal(NotGranted, (await Refused(table, caller, "discord.action", $$"""{"action":"{{action}}","id":"1"}""")).Message);
        Assert.Empty(host.Calls);
        Assert.Contains("discord.action", (IEnumerable<string>)RemoteCommandTable.LaunchNames);
    }

    [Fact]
    public async Task Pc_actions_are_refused_without_the_grant()
    {
        // Ruling R42 (it lifts R40 for this grant only): without "PC-Aktionen" a device gets none of the power actions,
        // whatever its tier and link; with the grant but only "Nur ansehen", none either.
        var host = new Host();
        var table = host.Table();
        foreach (var caller in new[] { new Caller(RemoteTier.Control), new Caller(RemoteTier.Launch, secure: true), new Caller(RemoteTier.Launch, secure: false),
                     new Caller(RemoteTier.View, pcActions: true) })
            foreach (var action in PowerService.Actions)
                Assert.Equal(NotGranted, (await Refused(table, caller, "power.action", $$"""{"action":"{{action}}"}""")).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.PcReports);
    }

    [Fact]
    public async Task Pc_actions_run_exactly_the_widgets_actions_with_the_grant()
    {
        // With the grant and at least "Bedienen", at an unlocked screen: every action of the PC actions widget, over
        // Wi-Fi too; the host gets exactly the action, built anew, and the action is reported before the
        // action runs. (Locked or away: Pc_actions_follow_what_windows_offers_where_the_session_is.)
        var host = new Host();
        var table = host.Table();
        var wifi = new Caller(RemoteTier.Control, pcActions: true);
        foreach (var action in PowerService.Actions)
            await table.RunAsync(wifi, "power.action", A($$"""{"action":"{{action}}","window":"123","force":true}"""));
        Assert.Equal(PowerService.Actions.Select(action => $$"""{"action":"{{action}}"}"""), host.Calls.Select(c => c.Args.ToJsonString()));
        Assert.Equal(PowerService.Actions.Select((action, i) => $"d1|{action}|{i}"), host.PcReports);
        await table.RunAsync(new Caller(RemoteTier.Launch, pcActions: true), "power.action", A("""{"action":"lock"}"""));

        // Anything else is an invalid request: nothing runs, no report.
        var before = host.Calls.Count;
        foreach (var args in new[] { """{"action":"format"}""", """{"action":"LOCK"}""", "{}", """{"action":5}""" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(wifi, "power.action", A(args)));
        Assert.Equal(before, host.Calls.Count);
        Assert.Equal(PowerService.Actions.Length + 1, host.PcReports.Count);
    }

    [Theory]
    // Unlocked at the screen: everything.
    [InlineData(SessionPresence.Unlocked, "lock", true)]
    [InlineData(SessionPresence.Unlocked, "displayoff", true)]
    [InlineData(SessionPresence.Unlocked, "sleep", true)]
    [InlineData(SessionPresence.Unlocked, "hibernate", true)]
    [InlineData(SessionPresence.Unlocked, "restart", true)]
    [InlineData(SessionPresence.Unlocked, "shutdown", true)]
    [InlineData(SessionPresence.Unlocked, "logoff", true)]
    // This session's lock screen: what its power button offers, never signing out.
    [InlineData(SessionPresence.LockedHere, "lock", true)]
    [InlineData(SessionPresence.LockedHere, "displayoff", true)]
    [InlineData(SessionPresence.LockedHere, "sleep", true)]
    [InlineData(SessionPresence.LockedHere, "hibernate", true)]
    [InlineData(SessionPresence.LockedHere, "restart", true)]
    [InlineData(SessionPresence.LockedHere, "shutdown", true)]
    [InlineData(SessionPresence.LockedHere, "logoff", false)]
    // Away (fast user switching, disconnected) or unreadable: someone else may be at the PC; only lock and displays off.
    [InlineData(SessionPresence.Away, "lock", true)]
    [InlineData(SessionPresence.Away, "displayoff", true)]
    [InlineData(SessionPresence.Away, "sleep", false)]
    [InlineData(SessionPresence.Away, "hibernate", false)]
    [InlineData(SessionPresence.Away, "restart", false)]
    [InlineData(SessionPresence.Away, "shutdown", false)]
    [InlineData(SessionPresence.Away, "logoff", false)]
    public async Task Pc_actions_follow_what_windows_offers_where_the_session_is(SessionPresence presence, string action, bool runs)
    {
        var host = new Host { Presence = presence };
        var table = host.Table();
        var caller = new Caller(RemoteTier.Control, pcActions: true);
        if (runs)
        {
            await table.RunAsync(caller, "power.action", A($$"""{"action":"{{action}}"}"""));
            Assert.Equal($$"""{"action":"{{action}}"}""", host.Only("power.action").Args.ToJsonString());
            Assert.Equal([$"d1|{action}|0"], host.PcReports);
        }
        else
        {
            // "Der PC ist gesperrt.", before any report and without the host's action.
            Assert.Equal(LockedText, (await Refused(table, caller, "power.action", $$"""{"action":"{{action}}"}""")).Message);
            Assert.Empty(host.Calls);
            Assert.Empty(host.PcReports);
        }
    }

    [Fact]
    public async Task Pc_actions_without_the_session_hook_count_as_away()
    {
        // A table built without the session's presence: only locking and switching the displays off (fail-closed).
        var host = new Host();
        var table = RemoteCommandTable.Build(host.Commands(), () => host.Profile, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
        });
        var caller = new Caller(RemoteTier.Control, pcActions: true);
        foreach (var action in new[] { "sleep", "hibernate", "restart", "shutdown", "logoff" })
            Assert.Equal(LockedText, (await Refused(table, caller, "power.action", $$"""{"action":"{{action}}"}""")).Message);
        await table.RunAsync(caller, "power.action", A("""{"action":"lock"}"""));
        await table.RunAsync(caller, "power.action", A("""{"action":"displayoff"}"""));
        Assert.Equal(["lock", "displayoff"], host.Calls.Select(c => c.Args["action"]!.GetValue<string>()));
    }

    [Fact]
    public void Pc_actions_are_the_widgets_and_the_power_services_actions()
    {
        // The host's list, PowerService and the PC actions widget (PowerWidget.tsx, powerActions) name the same actions.
        Assert.Equal(PowerService.Actions.Order(StringComparer.Ordinal), RemoteCommandTable.PcActionNames.Order(StringComparer.Ordinal));
        var widget = Repository.Read("src/ui/src/PowerWidget.tsx");
        var block = widget[widget.IndexOf("export const powerActions = {", StringComparison.Ordinal)..widget.IndexOf("} as const satisfies", StringComparison.Ordinal)];
        var offered = Regex.Matches(block, @"^\s*([a-z]+):\s*\{", RegexOptions.Multiline).Select(m => m.Groups[1].Value).Order(StringComparer.Ordinal).ToArray();
        Assert.Equal(RemoteCommandTable.PcActionNames.Order(StringComparer.Ordinal), offered);
    }

    [Fact]
    public void Every_remote_command_exists_in_host_table()
    {
        Assert.Empty(RemoteCommandTable.Names.Except(HostNames));
        // A host table that lacks one of them is a programming error, found when the table is built.
        var host = new Host();
        var missing = host.Commands(HostNames.Where(n => n != "ha.toggle"));
        var error = Assert.Throws<InvalidOperationException>(() => RemoteCommandTable.Build(missing, () => null, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
        }));
        Assert.Contains("ha.toggle", error.Message);
    }

    /* ---------------- tiers, data areas, never-remote ---------------- */

    [Fact]
    public void The_allowlist_is_pinned_with_tier_and_data_area()
    {
        var expected = new Dictionary<string, (RemoteTier Tier, RemoteScopes Scopes)>
        {
            ["init"] = (RemoteTier.View, RemoteScopes.None),
            ["demand.set"] = (RemoteTier.View, RemoteScopes.None), // the topic's own area on top (DemandScopes)
            ["audio.spectrum"] = (RemoteTier.View, RemoteScopes.Media),
            ["network.ping"] = (RemoteTier.View, RemoteScopes.System),
            ["ha.watch"] = (RemoteTier.View, RemoteScopes.HomeAssistant),
            ["ha.events"] = (RemoteTier.View, RemoteScopes.HomeAssistant | RemoteScopes.Calendar),
            ["games.library"] = (RemoteTier.View, RemoteScopes.Games),
            ["games.cover"] = (RemoteTier.View, RemoteScopes.Games),
            ["media.apps"] = (RemoteTier.View, RemoteScopes.Media),
            ["weather.read"] = (RemoteTier.View, RemoteScopes.Weather),
            ["feeds.read"] = (RemoteTier.View, RemoteScopes.None),
            ["feeds.images"] = (RemoteTier.View, RemoteScopes.None),
            ["markets.quotes"] = (RemoteTier.View, RemoteScopes.None),
            ["github.repos"] = (RemoteTier.View, RemoteScopes.None),
            ["github.details"] = (RemoteTier.View, RemoteScopes.None),
            ["github.stars"] = (RemoteTier.View, RemoteScopes.None),
            ["spotify.read"] = (RemoteTier.View, RemoteScopes.Media),
            ["photos.list"] = (RemoteTier.View, RemoteScopes.Photos),
            // The hardware detail views (0.34, RemoteHardwareTests).
            ["hardware.history"] = (RemoteTier.View, RemoteScopes.System),
            ["speedtest.history"] = (RemoteTier.View, RemoteScopes.System),
            ["speedtest.start"] = (RemoteTier.Control, RemoteScopes.System),
            ["speedtest.cancel"] = (RemoteTier.Control, RemoteScopes.System),
            ["media.control"] = (RemoteTier.Control, RemoteScopes.Media),
            ["media.source"] = (RemoteTier.Control, RemoteScopes.Media),
            ["spotify.act"] = (RemoteTier.Control, RemoteScopes.Media),
            ["audio.set"] = (RemoteTier.Control, RemoteScopes.Media),
            ["audio.default"] = (RemoteTier.Control, RemoteScopes.Media),
            ["ha.toggle"] = (RemoteTier.Control, RemoteScopes.HomeAssistant),
            ["ha.call"] = (RemoteTier.Control, RemoteScopes.HomeAssistant),
            ["sleep.start"] = (RemoteTier.Control, RemoteScopes.Media),
            ["sleep.pause"] = (RemoteTier.Control, RemoteScopes.Media),
            ["sleep.resume"] = (RemoteTier.Control, RemoteScopes.Media),
            ["sleep.extend"] = (RemoteTier.Control, RemoteScopes.Media),
            ["sleep.cancel"] = (RemoteTier.Control, RemoteScopes.Media),
            // A task, a tick, a note: text the PC checks, written by its own interface (RemoteCommandsEntriesTests).
            ["lists.add"] = (RemoteTier.Control, RemoteScopes.Notes),
            ["lists.tick"] = (RemoteTier.Control, RemoteScopes.Notes),
            ["notes.add"] = (RemoteTier.Control, RemoteScopes.Notes),
            // Besides the tier the device's own grant "PC-Aktionen" (R42).
            ["power.action"] = (RemoteTier.Control, RemoteScopes.None),
            // With the same grant, and only the update this PC offers right now (RemoteUpdateTests).
            ["update.install"] = (RemoteTier.Control, RemoteScopes.None),
            // Launch: over USB and Wi-Fi (R44), not while Windows is locked (RunAsync). "shortcut.start" (saved tiles by
            // id) is an entry of the part RemoteCommands.Launch.cs (RemoteCommandsLaunchTests pins it).
            ["games.launch"] = (RemoteTier.Launch, RemoteScopes.Games),
            ["media.launch"] = (RemoteTier.Launch, RemoteScopes.Media),
            ["media.resume"] = (RemoteTier.Launch, RemoteScopes.Media),
            ["steam.open"] = (RemoteTier.Launch, RemoteScopes.Games),
        };
        // The core's entries; each part (RemoteCommands.PcControl.cs, .Launch.cs, .Data.cs) pins its own in its tests.
        Assert.Equal(expected.Keys.Order(StringComparer.Ordinal), RemoteCommandTable.CoreNames.Order(StringComparer.Ordinal));
        Assert.All(expected, entry => Assert.Equal(entry.Value, (RemoteCommandTable.TierOf(entry.Key), RemoteCommandTable.ScopesOf(entry.Key))));
    }

    [Theory]
    [InlineData("media.control", """{"action":"toggle"}""", RemoteScopes.Media)]
    [InlineData("audio.spectrum", """{"enabled":true}""", RemoteScopes.Media)]
    [InlineData("sleep.cancel", "{}", RemoteScopes.Media)]
    [InlineData("network.ping", """{"enabled":true}""", RemoteScopes.System)]
    [InlineData("games.library", "{}", RemoteScopes.Games)]
    [InlineData("weather.read", "{}", RemoteScopes.Weather)]
    [InlineData("photos.list", """{"id":"0123456789abcdef"}""", RemoteScopes.Photos)]
    [InlineData("ha.watch", """{"entities":[]}""", RemoteScopes.HomeAssistant)]
    [InlineData("ha.events", """{"widget":"w-calendar"}""", RemoteScopes.Calendar)]
    [InlineData("ha.events", """{"widget":"w-calendar"}""", RemoteScopes.HomeAssistant)]
    public async Task A_command_needs_its_data_area(string method, string args, RemoteScopes area)
    {
        var host = new Host();
        var table = host.Table();
        var all = RemoteScopes.Default | RemoteScopes.Photos | RemoteScopes.DiscordVoice | RemoteScopes.Calendar;
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, all & ~area), method, args)).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Leases);
        await table.RunAsync(new Caller(RemoteTier.Control, all), method, A(args));
    }

    [Fact]
    public async Task Refusal_texts_are_host_texts_with_an_english_entry()
    {
        var english = Repository.Read("src/ui/src/locales/en-host.ts");
        Assert.Contains($"\"{PcOnly}\":", english);
        Assert.Contains($"\"{NotGranted}\":", english);
        Assert.Contains($"\"{LockedText}\":", english);
        // The interface shows them as they are (CommandErrors passes EmberDeck's own texts).
        var table = new Host().Table();
        var refused = await Refused(table, new Caller(RemoteTier.View), "profile.save");
        Assert.Equal(PcOnly, CommandErrors.Describe(refused, "profile.save"));
    }

    /* ---------------- leases, handles, saved arguments ---------------- */

    [Fact]
    public async Task Leases_hold_for_the_session_not_the_panel()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.View, RemoteScopes.Default | RemoteScopes.DiscordVoice);
        await table.RunAsync(phone, "demand.set", A("""{"topic":"storage","enabled":true}"""));
        await table.RunAsync(phone, "demand.set", A("""{"topic":"discord","enabled":false}"""));
        await table.RunAsync(phone, "audio.spectrum", A("""{"enabled":true}"""));
        await table.RunAsync(phone, "network.ping", A("""{"enabled":true}"""));
        // Only entities on the device's dashboard, whatever it asks for.
        await table.RunAsync(phone, "ha.watch", A("""{"entities":["light.hall","switch.hidden","lock.front_door","light.hall"]}"""));
        Assert.Equal(["demand remote:s1 storage True", "demand remote:s1 discord False", "spectrum remote:s1 True", "ping remote:s1 True", "watch remote:s1 light.hall"], host.Leases);
        Assert.Empty(host.Calls);
        Assert.DoesNotContain(host.Leases, l => l.Contains(Holders.Panel));
    }

    [Fact]
    public async Task Demand_topics_need_their_data_area_and_are_all_classified()
    {
        // "hdr" and "files" are the panel's alone: a device asks "display.list" for the first, with the right "PC-Steuerung", and
        // what a phone sent is shown to nobody else.
        Assert.Equal(DemandService.Topics.Except(["hdr", "files"]).Order(StringComparer.Ordinal), RemoteCommandTable.DemandTopics.Order(StringComparer.Ordinal));
        var host = new Host();
        var table = host.Table();
        foreach (var topic in new[] { "hdr", "files" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(RemoteTier.Launch, RemoteScopes.All), "demand.set", A($$"""{"topic":"{{topic}}","enabled":true}""")));
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View, RemoteScopes.Default & ~RemoteScopes.Agents), "demand.set", """{"topic":"agents","enabled":true}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "demand.set", """{"topic":"discord","enabled":true}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View, RemoteScopes.Default & ~RemoteScopes.System), "demand.set", """{"topic":"sensors","enabled":true}""")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(RemoteTier.View), "demand.set", A("""{"topic":"activity","enabled":true}""")));
        Assert.Empty(host.Leases);
    }

    [Fact]
    public async Task Audio_takes_the_sessions_handles_never_windows_ids()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var device = phone.Handles.Handle(RemoteHandles.AudioDevice, AudioDevice);
        var session = phone.Handles.Handle(RemoteHandles.AudioSession, AudioSession);
        await table.RunAsync(phone, "audio.set", A($$"""{"deviceId":"{{device}}","sessionId":"{{session}}","volume":0.25,"mute":true}"""));
        var set = host.Only("audio.set").Args;
        Assert.Equal(AudioDevice, set["deviceId"]!.GetValue<string>());
        Assert.Equal(AudioSession, set["sessionId"]!.GetValue<string>());
        Assert.Equal(0.25f, set["volume"]!.GetValue<float>());
        Assert.True(set["mute"]!.GetValue<bool>());
        await table.RunAsync(phone, "audio.default", A($$"""{"deviceId":"{{device}}"}"""));
        Assert.Equal(AudioDevice, host.Only("audio.default").Args["deviceId"]!.GetValue<string>());

        // A Windows id, a handle of the wrong kind or of another session resolves to nothing.
        var other = new Caller(RemoteTier.Control).Handles.Handle(RemoteHandles.AudioDevice, AudioDevice);
        foreach (var wrong in new[] { AudioDevice, session, other })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "audio.default", A($$"""{"deviceId":{{System.Text.Json.JsonSerializer.Serialize(wrong)}}}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "audio.set", A($$"""{"deviceId":"{{device}}","sessionId":"{{device}}","volume":0.5}""")));
        Assert.Equal(2, host.Calls.Count);
    }

    /// <summary>The whole way: what the table hands to the host is what the host's own command takes (0.36.0: "Ungültige Anfrage:
    /// volume" for every volume from a phone).</summary>
    [Fact]
    public async Task A_volume_from_a_device_reaches_windows()
    {
        var windows = new FakeAudio(); windows.Device("game", active: true); windows.Session("s1", "game", 10);
        var processes = new FakeProcesses(); processes.Add(10, "chat", product: "Blue Chat");
        using var audio = new AudioService(windows, processes.Programs(), new ManualTime());
        var host = new Host(); var table = host.Table(); var phone = new Caller(RemoteTier.Control);
        var device = phone.Handles.Handle(RemoteHandles.AudioDevice, "game"); var session = phone.Handles.Handle(RemoteHandles.AudioSession, "s1");
        await table.RunAsync(phone, "audio.set", A($$"""{"deviceId":"{{device}}","volume":0.4}"""));
        await table.RunAsync(phone, "audio.set", A($$"""{"deviceId":"{{device}}","volume":1}"""));
        await table.RunAsync(phone, "audio.set", A($$"""{"sessions":[{"deviceId":"{{device}}","sessionId":"{{session}}","volume":0.25}]}"""));
        foreach (var call in host.Calls) audio.Set(call.Args);
        Assert.Equal(["game|0.4|", "game|1|"], windows.DeviceSets);
        Assert.Equal(0.25f, audio.Read()["sessions"]![0]!["volume"]!.GetValue<float>());
    }

    [Fact]
    public async Task One_audio_command_takes_several_sessions_by_their_handles()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var device = phone.Handles.Handle(RemoteHandles.AudioDevice, AudioDevice);
        var session = phone.Handles.Handle(RemoteHandles.AudioSession, AudioSession);
        var second = phone.Handles.Handle(RemoteHandles.AudioSession, "second");
        await table.RunAsync(phone, "audio.set", A($$"""{"sessions":[{"deviceId":"{{device}}","sessionId":"{{session}}","volume":0.25,"path":"x"},{"deviceId":"{{device}}","sessionId":"{{second}}"}],"mute":false,"deviceId":"{{device}}"}"""));
        Assert.Equal(new JsonObject
        {
            ["sessions"] = new JsonArray(new JsonObject { ["deviceId"] = AudioDevice, ["sessionId"] = AudioSession, ["volume"] = 0.25f }, new JsonObject { ["deviceId"] = AudioDevice, ["sessionId"] = "second" }),
            ["mute"] = false,
        }.ToJsonString(), host.Only("audio.set").Args.ToJsonString());
        Assert.Empty(host.Reports);

        // One wrong entry refuses the whole command: nothing half done.
        string One(string d, string s, string more = "") => $$"""{"sessions":[{"deviceId":"{{device}}","sessionId":"{{session}}"},{"deviceId":"{{d}}","sessionId":"{{s}}"{{more}}}]}""";
        var stranger = new Caller(RemoteTier.Control).Handles.Handle(RemoteHandles.AudioSession, AudioSession);
        foreach (var wrong in new[] { One(device, "second"), One(device, device), One(session, session), One(device, stranger), One(device, second, ""","volume":2"""), One(device, second, """, "volume":"x" """),
            """{"sessions":[]}""", """{"sessions":{}}""", """{"sessions":[1]}""", $$"""{"sessions":[{"deviceId":"{{device}}"}]}""",
            $$"""{"sessions":[{{string.Join(',', Enumerable.Repeat($$"""{"deviceId":"{{device}}","sessionId":"{{session}}"}""", 65))}}]}""" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "audio.set", A(wrong)));
        Assert.Single(host.Calls);
        // Looking on is not enough for it.
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.View), "audio.set", A(One(device, session))));
    }

    [Fact]
    public async Task A_device_never_unmutes_the_pcs_microphone_without_a_report()
    {
        // Final review H-M2: the microphone tile (direct on phones) opens a muted microphone with "audio.set" mute:false –
        // it is reported first, as for the built widget's block "Mikro stumm" and Discord. Muting, the volume, a speaker and
        // a microphone that is open already leave no report.
        var host = new Host();
        host.State = A("""{"audio":{"devices":[{"id":"mic-1","flow":"Capture","mute":true},{"id":"mic-2","flow":"Capture","mute":false},{"id":"out-1","flow":"Render","mute":true}]}}""");
        var seen = new List<int>();
        host.Answers["audio.set"] = _ => { seen.Add(host.Reports.Count); return true; };
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        string Handle(string id) => phone.Handles.Handle(RemoteHandles.AudioDevice, id);
        await table.RunAsync(phone, "audio.set", A($$"""{"deviceId":"{{Handle("mic-1")}}","mute":false}"""));
        Assert.Equal(["d1|audio.set|microphone on"], host.Reports);
        Assert.Equal([1], seen);
        foreach (var quiet in new[] { $$"""{"deviceId":"{{Handle("mic-1")}}","mute":true}""", $$"""{"deviceId":"{{Handle("mic-1")}}","volume":0.5}""",
            $$"""{"deviceId":"{{Handle("out-1")}}","mute":false}""", $$"""{"deviceId":"{{Handle("mic-2")}}","mute":false}""" })
            await table.RunAsync(phone, "audio.set", A(quiet));
        Assert.Single(host.Reports);
        Assert.Equal(5, host.Calls.Count(c => c.Name == "audio.set"));
    }

    [Fact]
    public async Task Weather_read_takes_the_saved_place_and_keeps_the_coordinates()
    {
        var host = new Host();
        host.Answers["weather.read"] = _ => JsonNode.Parse("""
            { "provider": "Open-Meteo", "attribution": "Wetterdaten: Open-Meteo · CC BY 4.0", "updatedAt": "2026-12-13T10:00:00Z",
              "data": { "latitude": 52.12, "longitude": 13.65, "elevation": 40, "timezone": "Europe/Berlin", "utc_offset_seconds": 3600,
                        "current": { "time": "t", "temperature_2m": 3.5, "weather_code": 3, "is_day": 1, "apparent_temperature": -0.4 }, "current_units": { "temperature_2m": "°C" },
                        "hourly": { "time": ["2026-12-13T11:00"], "temperature_2m": [3], "weather_code": [3], "precipitation_probability": [40] },
                        "daily": { "time": ["2026-12-13"], "weather_code": [3], "temperature_2m_max": [4], "temperature_2m_min": [1], "sunrise": ["2026-12-13T08:10"], "sunset": ["2026-12-13T15:52"], "daylight_duration": [27700], "precipitation_probability_max": [85] } } }
            """);
        var table = host.Table();
        var answer = await table.RunAsync(new Caller(RemoteTier.View), "weather.read", A("""{"latitude":1,"longitude":2,"unit":"fahrenheit"}"""));
        // The clock's day arc on a device (0.34): sunrise and sunset come with the days.
        Assert.Equal("2026-12-13T08:10", answer!["data"]!["daily"]!["sunrise"]![0]!.GetValue<string>());
        // Its weather sheet (0.35.2): what it feels like and the chances of rain.
        Assert.Equal(-0.4, answer["data"]!["current"]!["apparent_temperature"]!.GetValue<double>());
        Assert.Equal(40, answer["data"]!["hourly"]!["precipitation_probability"]![0]!.GetValue<int>());
        Assert.Equal(85, answer["data"]!["daily"]!["precipitation_probability_max"]![0]!.GetValue<int>());
        var place = host.Only("weather.read").Args;
        Assert.Equal(52.123456, place["latitude"]!.GetValue<double>());
        Assert.Equal(13.654321, place["longitude"]!.GetValue<double>());
        Assert.Equal("celsius", place["unit"]!.GetValue<string>());
        var data = answer!["data"]!.AsObject();
        Assert.Equal(["current", "current_units", "daily", "hourly", "utc_offset_seconds"], data.Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal("Open-Meteo", answer["provider"]!.GetValue<string>());

        // Weather switched off on the PC (or never switched on): no request for a device either.
        foreach (var enabled in new JsonNode?[] { false, null })
        {
            host.Profile!["settings"]!["weather"]!["enabled"] = enabled?.DeepClone();
            Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "weather.read")).Message);
        }
        host.Profile!["settings"]!["weather"]!.AsObject().Remove("enabled");
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "weather.read")).Message);
        Assert.Single(host.Calls);
    }

    [Theory]
    [InlineData("{}")]                              // the line of its screen saver
    [InlineData("""{"widget":"view-weather"}""")]   // its Standby view: a card that is on no layout
    [InlineData("""{"widget":"w-news"}""")]         // a card of another kind: the other side of the media card, the day arc clock
    [InlineData("""{"widget":"gone","latitude":1,"longitude":2,"unit":"fahrenheit","kept":false}""")]
    public async Task Weather_comes_for_every_place_of_a_device_that_shows_it_and_always_for_the_saved_place(string asked)
    {
        var host = new Host();
        host.Answers["weather.read"] = _ => JsonNode.Parse("""{ "provider": "Open-Meteo", "updatedAt": "2026-12-13T10:00:00Z", "renewing": true, "stale": "Open-Meteo ist nicht erreichbar.", "secret": "x", "data": { "current": { "temperature_2m": 3.5 } } }""");
        var table = host.Table();
        var answer = (await table.RunAsync(new Caller(RemoteTier.View), "weather.read", A(asked)))!.AsObject();
        // The PC answers with what it has ("kept") and says that newer weather is on its way ("renewing").
        Assert.Equal("""{"latitude":52.123456,"longitude":13.654321,"unit":"celsius","kept":true}""", host.Only("weather.read").Args.ToJsonString());
        Assert.Equal(["data", "provider", "renewing", "stale", "updatedAt"], answer.Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.True(answer["renewing"]!.GetValue<bool>());

        // Neither without the data area nor while the weather is off on the PC, whichever card asks.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, RemoteScopes.All & ~RemoteScopes.Weather), "weather.read", asked)).Message);
        host.Profile!["settings"]!["weather"]!["enabled"] = false;
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, RemoteScopes.All), "weather.read", asked)).Message);
        Assert.Single(host.Calls);
    }

    [Fact]
    public async Task Feeds_images_only_for_feeds_on_the_dashboard()
    {
        var host = new Host();
        host.Answers["feeds.images"] = args => new JsonObject(args["ids"]!.AsArray().Select(id => KeyValuePair.Create(id!.GetValue<string>(), (JsonNode?)"data:image/jpeg;base64,AAAA")));
        var table = host.Table();
        var phone = new Caller(RemoteTier.View);
        var many = Enumerable.Range(0, 60).Select(i => $"\"f1:{i:X16}\"");
        var asked = $$"""{"ids":["f1:0123456789ABCDEF","f2:0123456789ABCDEF","zz:0123456789ABCDEF","f1:../../x","f1",5,{{string.Join(",", many)}}]}""";
        var answer = await table.RunAsync(phone, "feeds.images", A(asked));
        var ids = host.Only("feeds.images").Args["ids"]!.AsArray().Select(id => id!.GetValue<string>()).ToList();
        // Only the feed of this device's news widget ("f2" waits for the person's permission, "zz" is no feed of it),
        // only item ids, at most 50.
        Assert.Equal(50, ids.Count);
        Assert.All(ids, id => Assert.StartsWith("f1:", id));
        Assert.Equal("f1:0123456789ABCDEF", ids[0]);
        Assert.Equal(50, answer!.AsObject().Count);

        // A device without a news widget on its dashboard: nothing to ask the host for.
        Assert.Equal("{}", (await table.RunAsync(new Caller(RemoteTier.View, layoutId: "custom-1"), "feeds.images", A("""{"ids":["f1:0123456789ABCDEF"]}""")))!.ToJsonString());
        Assert.Single(host.Calls);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "feeds.images", A("""{"ids":"f1:0123456789ABCDEF"}""")));
    }

    [Fact]
    public async Task Ha_events_only_for_a_calendar_widget_with_the_calendar_area()
    {
        var host = new Host();
        var table = host.Table();
        var calendars = RemoteScopes.Default | RemoteScopes.Calendar;
        await table.RunAsync(new Caller(RemoteTier.View, calendars), "ha.events", A("""{"widget":"w-calendar","days":14}"""));
        Assert.Equal("""{"days":7}""", host.Only("ha.events").Args.ToJsonString());
        // Calendars are off for a new device; another widget, no widget or a widget of another device's layout: no.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "ha.events", """{"widget":"w-calendar"}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View, calendars), "ha.events", """{"widget":"w-news"}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View, calendars, layoutId: "custom-1"), "ha.events", """{"widget":"w-calendar"}""")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(RemoteTier.View, calendars), "ha.events", A("{}")));
        Assert.Single(host.Calls);
    }

    [Fact]
    public async Task Ha_events_for_the_clock_screen_saver_only_when_its_layout_shows_the_next_appointment()
    {
        // 0.34: the clock screen saver of a device layout may show the next appointment without a calendar widget on the
        // dashboard, but only when the PC's layout says so, and with both data areas as for the widget.
        var host = new Host();
        var table = host.Table();
        var calendars = RemoteScopes.Default | RemoteScopes.Calendar;
        var tablet = host.Profile!["deviceLayouts"]!.AsArray().OfType<JsonObject>().Single(l => l["id"]!.GetValue<string>() == "custom-1");
        // Not yet: no saver lines, a black saver, or the line switched off.
        foreach (var standby in new[] { (JsonNode?)null, A("""{"dimNight":false,"saver":"black","saverMinutes":5,"shift":true,"infoCalendar":true}"""),
            A("""{"dimNight":false,"saver":"clock","saverMinutes":5,"shift":true,"infoCalendar":false}"""), A("""{"dimNight":false,"saver":"clock","saverMinutes":5,"shift":true,"infoCalendar":"yes"}""") })
        {
            tablet["standby"] = standby;
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(RemoteTier.View, calendars, layoutId: "custom-1"), "ha.events", A("{}")));
        }
        tablet["standby"] = A("""{"dimNight":false,"saver":"clock","saverMinutes":5,"shift":true,"infoCalendar":true}""");
        await table.RunAsync(new Caller(RemoteTier.View, calendars, layoutId: "custom-1"), "ha.events", A("""{"days":30}"""));
        Assert.Equal("""{"days":7}""", host.Only("ha.events").Args.ToJsonString());
        // The data areas still decide, and another device's layout does not lend its saver.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View, layoutId: "custom-1"), "ha.events", "{}")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(RemoteTier.View, calendars), "ha.events", A("{}")));
        Assert.Single(host.Calls);
    }

    [Fact]
    public async Task Markets_and_github_take_the_widgets_saved_configuration()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.View);
        await table.RunAsync(phone, "markets.quotes", A("""{"widget":"w-markets","symbols":[{"kind":"stock","symbol":"EVIL"}],"currency":"GBP"}"""));
        var quotes = host.Only("markets.quotes").Args;
        Assert.Equal("""[{"kind":"crypto","symbol":"bitcoin"}]""", quotes["symbols"]!.ToJsonString());
        Assert.Equal("USD", quotes["currency"]!.GetValue<string>());
        Assert.Equal("30d", quotes["range"]!.GetValue<string>());

        await table.RunAsync(phone, "github.repos", A("""{"widget":"w-github","repos":["evil/repo"],"force":true}"""));
        var repos = host.Only("github.repos").Args;
        Assert.Equal("""["octo/Demo"]""", repos["repos"]!.ToJsonString());
        Assert.Equal(30, repos["refresh"]!.GetValue<double>());
        Assert.Null(repos["force"]);

        // Details and stars only of a repository on that widget (the saved spelling goes to the host).
        await table.RunAsync(phone, "github.details", A("""{"widget":"w-github","repo":"octo/demo","part":"issues"}"""));
        Assert.Equal("octo/Demo", host.Only("github.details").Args["repo"]!.GetValue<string>());
        await table.RunAsync(phone, "github.stars", A("""{"widget":"w-github","repo":"octo/Demo"}"""));
        Assert.Equal(NotGranted, (await Refused(table, phone, "github.stars", """{"widget":"w-github","repo":"evil/repo"}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, phone, "github.details", """{"widget":"w-news","repo":"octo/Demo","part":"issues"}""")).Message);
        // Issue templates belong to writing an issue, which only happens on the PC.
        Assert.Equal(PcOnly, (await Refused(table, phone, "github.details", """{"widget":"w-github","repo":"octo/Demo","part":"templates"}""")).Message);
    }

    [Fact]
    public async Task Photos_list_only_sources_on_the_dashboard()
    {
        var host = new Host();
        host.Answers["photos.list"] = _ => JsonNode.Parse("""{"found":true,"items":[{"url":"https://photos.emberdeck.local/0123456789abcdef/a%20b.jpg","name":"a b","date":1}]}""");
        var table = host.Table();
        var phone = new Caller(RemoteTier.View, RemoteScopes.Default | RemoteScopes.Photos);
        var answer = await table.RunAsync(phone, "photos.list", A("""{"id":"0123456789abcdef"}"""));
        Assert.Equal("/m/CAP/photos/0123456789abcdef/a%20b.jpg", answer!["items"]![0]!["url"]!.GetValue<string>());
        Assert.Equal(NotGranted, (await Refused(table, phone, "photos.list", """{"id":"fedcba9876543210"}""")).Message);
        // Captures the PC shows in a frame of its own stay there: neither address nor name goes out.
        host.Answers["photos.list"] = _ => JsonNode.Parse("""{"found":true,"items":[{"url":"https://photos.emberdeck.local/0123456789abcdef/Secret%202026-12-28%2020-14-05.png","name":"Secret 2026-12-28 20-14-05","date":1,"onPc":true}]}""");
        Assert.Equal("""{"found":false,"items":[],"kept":true}""", (await table.RunAsync(phone, "photos.list", A("""{"id":"0123456789abcdef"}""")))!.ToJsonString());
    }

    [Fact]
    public async Task Answers_reach_the_device_reduced()
    {
        var host = new Host();
        host.Answers["games.cover"] = _ => "https://games.emberdeck.local/cover-steam-730.jpg?v=2";
        host.Answers["games.library"] = _ => new[] { new { id = "steam:730", title = "Spiel", source = "Steam", lastPlayed = 5L, manual = false, path = @"C:\Games\x.exe" } };
        host.Answers["media.apps"] = _ => new[] { new { id = "spotify", name = "Spotify", icon = "data:image/png;base64,AAAA", running = true, exe = @"C:\Apps\spotify.exe" } };
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        Assert.Equal("/m/CAP/games/cover-steam-730.jpg?v=2", (await table.RunAsync(phone, "games.cover", A("""{"id":"steam:730"}""")))!.GetValue<string>());
        // A program's symbol that stands in for a cover keeps the colour of its ground.
        host.Answers["games.cover"] = _ => "https://games.emberdeck.local/0123456789abcdef0123456789abcdef.png?v=2&c=a03020";
        Assert.Equal("/m/CAP/games/0123456789abcdef0123456789abcdef.png?v=2&c=a03020", (await table.RunAsync(phone, "games.cover", A("""{"id":"steam:731"}""")))!.GetValue<string>());
        Assert.Equal("""[{"id":"steam:730","title":"Spiel","source":"Steam","lastPlayed":5,"manual":false}]""", (await table.RunAsync(phone, "games.library", A("{}")))!.ToJsonString());
        Assert.Equal("""[{"id":"spotify","name":"Spotify","icon":"data:image/png;base64,AAAA","running":true}]""", (await table.RunAsync(phone, "media.apps", A("{}")))!.ToJsonString());
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "games.cover", A("""{"id":"C:\\Games\\x.exe"}""")));
    }

    [Fact]
    public async Task Control_arguments_are_checked_and_rebuilt()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        await table.RunAsync(phone, "media.control", A("""{"action":"seek","position":42.5,"extra":"x"}"""));
        Assert.Equal("""{"action":"seek","position":42.5}""", host.Only("media.control").Args.ToJsonString());
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "media.control", A("""{"action":"launch"}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "media.control", A("""{"action":"seek"}""")));
        // A player: null (Windows chooses), a plain id as it is, a path-like id only as this session's handle.
        const string pathLike = @"{6D809377-6AF0-444B-8957-A3773F02200E}\Player\player.exe";
        var handle = phone.Handles.Handle(RemoteHandles.MediaSource, pathLike);
        foreach (var source in new[] { "null", "\"Spotify.exe\"", $"\"{handle}\"" })
            await table.RunAsync(phone, "media.source", A($$"""{"source":{{source}}}"""));
        Assert.Equal([null, "Spotify.exe", pathLike], host.Calls.Where(c => c.Name == "media.source").Select(c => c.Args["source"]?.GetValue<string>()));
        foreach (var wrong in new[] { pathLike, @"C:\Apps\player.exe", @"Apps\player.exe", "C:/Apps/player.exe" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "media.source", A($$"""{"source":{{System.Text.Json.JsonSerializer.Serialize(wrong)}}}""")));
        Assert.Equal(3, host.Calls.Count(c => c.Name == "media.source"));
        // The player a tap means goes with it, by the same rule; an older page names none.
        foreach (var source in new[] { "Spotify.exe", handle })
            await table.RunAsync(phone, "media.control", A($$"""{"action":"toggle","source":"{{source}}"}"""));
        await table.RunAsync(phone, "media.control", A("""{"action":"next","source":null}"""));
        Assert.Equal(["Spotify.exe", pathLike, null], host.Calls.Where(c => c.Name == "media.control").Skip(1).Select(c => c.Args["source"]?.GetValue<string>()));
        Assert.False(host.Calls.Last(c => c.Name == "media.control").Args.ContainsKey("source"));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "media.control", A($$"""{"action":"toggle","source":{{System.Text.Json.JsonSerializer.Serialize(pathLike)}}}""")));
        await table.RunAsync(phone, "sleep.start", A("""{"mode":"time","minutes":30,"fade":10}"""));
        var sleep = host.Only("sleep.start").Args;
        Assert.Equal(("time", 30.0, 10), (Arg.Str(sleep, "mode"), Arg.Number(sleep, "minutes", 0), Arg.Int(sleep, "fade", 0)));
        await table.RunAsync(phone, "spotify.act", A("""{"action":"play","uri":"spotify:playlist:abc","path":"x"}"""));
        Assert.Equal("""{"action":"play","uri":"spotify:playlist:abc"}""", host.Only("spotify.act").Args.ToJsonString());
        await table.RunAsync(phone, "spotify.read", A("""{"part":"search","query":"song"}"""));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "spotify.read", A("""{"part":"signIn"}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "media.control", A("""{"action":1}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "media.control", JsonNode.Parse("""["toggle"]""")));
    }

    /* ---------------- init and the dashboard ---------------- */

    [Theory]
    [InlineData("glass", null, "glass")]
    [InlineData("glass", "classic", "classic")]
    [InlineData(null, "glass", "glass")]
    [InlineData(null, null, null)]
    [InlineData("unknown", null, null)]
    public async Task Init_resolves_the_design_even_without_a_layout(string? pc, string? device, string? expected)
    {
        var host = new Host();
        host.Profile!["settings"]!["interfaceDesign"] = pc;
        var phone = new Caller(RemoteTier.View, layoutId: null, design: device);
        var init = (await host.Table().RunAsync(phone, "init", A("{}")))!;
        var settings = init["profile"]!["settings"]!.AsObject();
        Assert.Equal(expected != null, settings.ContainsKey("interfaceDesign"));
        Assert.Equal(expected, settings["interfaceDesign"]?.GetValue<string>());
    }

    [Theory]
    [InlineData(RemoteScopes.All, true)]
    [InlineData(RemoteScopes.System, false)]
    public async Task Init_brings_the_glass_strength_and_the_music_apps_taken_off_the_media_page_and_a_card(RemoteScopes scopes, bool media)
    {
        var host = new Host();
        host.Profile!["settings"]!["glassStrength"] = "frosted";
        host.Profile["settings"]!["musicAppsHidden"] = JsonNode.Parse("""["vlc",{"path":"C:\\Musik"}]""");
        var widget = host.Profile["layouts"]!["standard"]![0]!["widgets"]![0]!;
        widget["config"] = JsonNode.Parse("""{"mediaSkip":true,"musicAppsHidden":["itunes",{"path":"C:\\Musik"}]}""");
        var profile = (await host.Table().RunAsync(new Caller(RemoteTier.View, scopes, layoutId: null), "init", A("{}")))!["profile"]!;
        Assert.Equal("frosted", profile["settings"]!["glassStrength"]!.GetValue<string>());
        Assert.Equal(media, profile["settings"]!.AsObject().ContainsKey("musicAppsHidden"));
        if (media) Assert.Equal("""["vlc"]""", profile["settings"]!["musicAppsHidden"]!.ToJsonString());
        var config = profile["layouts"]!["standard"]![0]!["widgets"]!.AsArray().Single(w => w!["id"]!.ToString() == widget["id"]!.ToString())!["config"]!.AsObject();
        Assert.Equal(media ? "itunes" : null, config["musicAppsHidden"] is JsonArray apps ? string.Join(",", apps.Select(app => app!.ToString())) : null);
        Assert.True(config["mediaSkip"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Init_gives_the_projected_profile_and_state()
    {
        var host = new Host();
        host.State = new JsonObject
        {
            ["time"] = "2026-12-13T10:00:00Z",
            ["activity"] = new JsonObject { ["foreground"] = "Online-Banking" },
            ["audio"] = new JsonObject { ["devices"] = new JsonArray(new JsonObject { ["id"] = AudioDevice, ["name"] = "Lautsprecher", ["volume"] = 0.5 }) },
            ["haControls"] = new JsonArray(
                new JsonObject { ["id"] = "light.hall", ["domain"] = "light", ["state"] = "on", ["name"] = "Flur" },
                new JsonObject { ["id"] = "switch.hidden", ["domain"] = "switch", ["state"] = "off", ["name"] = "Versteckt" },
                new JsonObject { ["id"] = "lock.front_door", ["domain"] = "lock", ["state"] = "locked", ["name"] = "Tür" }),
        };
        var table = host.Table();
        // The state may be seconds old, the time is the moment of the answer: the device sets its idea of the PC's clock by it.
        table.Clock = () => new DateTimeOffset(2026, 12, 13, 10, 0, 7, TimeSpan.Zero);
        var phone = new Caller(RemoteTier.View);
        var init = (await table.RunAsync(phone, "init", A("{}")))!.AsObject();

        Assert.Equal(table.Clock(), init["snapshot"]!["time"]!.GetValue<DateTimeOffset>());
        Assert.Equal("2026-12-13T10:00:00Z", host.State["time"]!.GetValue<string>());
        Assert.Equal("auto-1", init["layoutId"]!.GetValue<string>());
        Assert.Equal("9.9.9", init["version"]!.GetValue<string>());
        Assert.Empty(init["requests"]!.AsArray());
        Assert.Empty(init["notifications"]!.AsArray());
        var profile = init["profile"]!.AsObject();
        Assert.Equal("auto-1", Assert.Single(profile["deviceLayouts"]!.AsArray())!["id"]!.GetValue<string>());
        Assert.DoesNotContain("editor.exe", profile.ToJsonString());
        Assert.DoesNotContain("news.example.com", profile.ToJsonString());
        var snapshot = init["snapshot"]!.AsObject();
        Assert.Null(snapshot["activity"]);
        var handle = snapshot["audio"]!["devices"]![0]!["id"]!.GetValue<string>();
        Assert.True(phone.Handles.TryResolve(RemoteHandles.AudioDevice, handle, out var real));
        Assert.Equal(AudioDevice, real);
        Assert.Equal(["light.hall"], snapshot["haControls"]!.AsArray().Select(c => c!["id"]!.GetValue<string>()));
        Assert.Empty(host.Calls);

        // No saved profile yet: no profile, still the state.
        host.Profile = null;
        var empty = (await table.RunAsync(phone, "init", A("{}")))!.AsObject();
        Assert.Null(empty["profile"]);
        Assert.Null(empty["layoutId"]);
        Assert.Empty(empty["snapshot"]!["haControls"]!.AsArray());
    }

    [Theory]
    [InlineData("auto-1", "w-home,w-news,w-markets,w-github,w-photos,w-imported,w-calendar,w-shortcuts")]
    [InlineData("custom-1", "w-kitchen")]
    [InlineData(null, "w-home,w-news,w-markets,w-github,w-photos,w-hidden,w-imported,w-calendar,w-shortcuts")]
    [InlineData("gone", "w-home,w-news,w-markets,w-github,w-photos,w-hidden,w-imported,w-calendar,w-shortcuts")]
    public void The_dashboard_comes_from_the_saved_profile(string? layoutId, string widgets)
    {
        var profile = JsonNode.Parse(ProfileJson);
        // The pages' own widgets; the cards of the fixed pages ("view-…") come after them (RemoteDeviceViewsTests).
        Assert.Equal(widgets, string.Join(",", RemoteDashboard.Widgets(profile, layoutId).Select(w => w["id"]!.GetValue<string>()).TakeWhile(id => !id.StartsWith("view-", StringComparison.Ordinal))));
        Assert.Empty(RemoteDashboard.Widgets(null, layoutId));
        Assert.Empty(RemoteDashboard.Widgets(JsonNode.Parse("[]"), layoutId));
    }

    [Fact]
    public void Home_assistant_entities_of_the_dashboard()
    {
        var profile = JsonNode.Parse(ProfileJson);
        Assert.Equal(["alarm_control_panel.x", "camera.x", "climate.living", "light.hall", "lock.x", "scene.movie", "script.night"], RemoteDashboard.HaEntities(profile, "auto-1").Order(StringComparer.Ordinal));
        Assert.Equal(["light.kitchen"], RemoteDashboard.HaEntities(profile, "custom-1").ToArray());
        Assert.Contains("switch.hidden", RemoteDashboard.HaEntities(profile, null));
        // Only valid entity ids; anything else in the list is no entity.
        var odd = JsonNode.Parse("""{"layouts":{"standard":[{"id":"p","widgets":[{"id":"w","kind":"homecontrols","config":{"haEntities":["light.ok","../x","Light.Bad",5,null]}}]}]}}""");
        Assert.Equal(["light.ok"], RemoteDashboard.HaEntities(odd, null).ToArray());
    }
}

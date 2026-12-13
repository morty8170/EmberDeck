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
            { "id": "w-calendar", "kind": "calendar", "x": 3, "y": 0, "w": 3, "h": 2, "config": {} }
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
      "shortcuts": [ { "id": "sc1", "label": "Editor", "type": "app", "target": "C:\\Tools\\editor.exe" } ],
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

    private sealed class Caller(RemoteTier tier, RemoteScopes scopes = RemoteScopes.Default, string? layoutId = "auto-1", bool haScripts = false, bool secure = false) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Testgerät", "phone", tier, scopes, haScripts, layoutId, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);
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
        });

        public (string Name, JsonObject Args) Only(string name) => Assert.Single(Calls, c => c.Name == name);
    }

    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();

    private static async Task<RemoteRefused> Refused(RemoteCommandTable table, IRemoteCaller caller, string method, string args = "{}") =>
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, method, A(args)));

    private const string PcOnly = "Nur am PC möglich.";
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";

    /* ---------------- the brief's cases ---------------- */

    [Fact]
    public async Task View_cannot_control_media()
    {
        var host = new Host();
        var table = host.Table();
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "media.control", """{"action":"toggle"}""")).Message);
        foreach (var control in new[] { "media.source", "spotify.act", "audio.set", "audio.default", "ha.toggle", "ha.call", "sleep.start", "sleep.cancel", "power.action" })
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
            foreach (var never in new[] { "profiles.switch", "profile.import", "settings.read", "ha.configure", "integrations.set", "codex.start", "claude.launch", "request.answer", "update.install", "app.uninstall", "file.pick", "windows.focus", "remote.pair.start", "unknown.command" })
                Assert.Equal(PcOnly, (await Refused(table, caller, never)).Message);
        }
        Assert.Empty(host.Calls);
    }

    [Fact]
    public async Task Shortcut_run_is_never_remote_in_phase1()
    {
        var host = new Host();
        var table = host.Table();
        Assert.Equal(PcOnly, (await Refused(table, new Caller(RemoteTier.Launch, RemoteScopes.Default, secure: true), "shortcut.run", """{"id":"sc1"}""")).Message);
        foreach (var start in new[] { "games.launch", "media.launch", "media.resume", "system.open", "steam.open", "games.install" })
            Assert.Equal(PcOnly, (await Refused(table, new Caller(RemoteTier.Launch, secure: true), start, """{"id":"x"}""")).Message);
        Assert.Empty(host.Calls);
        Assert.DoesNotContain("shortcut.run", RemoteCommandTable.Names);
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
        foreach (var (entity, action) in new[] { ("lock.x", "open"), ("alarm_control_panel.x", "off"), ("camera.x", "playPause"), ("light.hall", "unlock"), ("light.hall", "percentage"), ("climate.living", "off") })
            Assert.Equal(PcOnly, (await Refused(table, phone, "ha.call", $$"""{"entity":"{{entity}}","action":"{{action}}","value":1}""")).Message);
        Assert.Empty(host.Calls);

        await table.RunAsync(phone, "ha.call", A("""{"entity":"climate.living","action":"temperature","value":21.5}"""));
        await table.RunAsync(phone, "ha.call", A("""{"entity":"light.hall","action":"off"}"""));
        Assert.Equal(2, host.Calls.Count(c => c.Name == "ha.call"));
    }

    [Fact]
    public void Ha_call_actions_mirror_the_hosts_finer_controls()
    {
        var source = Repository.Read("src/EmberDeck/Services/HomeAssistantControls.cs");
        var host = Regex.Matches(source, @"case \(""([a-z_]+)"", ""([A-Za-z]+)""\)").Select(m => $"{m.Groups[1].Value}.{m.Groups[2].Value}").Order(StringComparer.Ordinal).ToArray();
        Assert.True(host.Length > 10, "ControlCall cases not found.");
        var remote = RemoteCommandTable.HaActions.SelectMany(p => p.Value.Select(action => $"{p.Key}.{action}")).Order(StringComparer.Ordinal).ToArray();
        Assert.Equal(host, remote);
    }

    [Fact]
    public async Task Discord_mute_and_deafen_stay_on_the_pc()
    {
        // The host's mute and deafen switch over: a device could turn the PC's microphone on.
        var host = new Host();
        var table = host.Table();
        foreach (var caller in new[] { new Caller(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.DiscordVoice), new Caller(RemoteTier.Launch, RemoteScopes.Default | RemoteScopes.DiscordVoice, secure: true) })
            foreach (var action in new[] { "mute", "deafen", "join", "leave", "servers", "messages", "userVolume" })
                Assert.Equal(PcOnly, (await Refused(table, caller, "discord.action", $$"""{"action":"{{action}}","id":"1"}""")).Message);
        Assert.Empty(host.Calls);
        Assert.DoesNotContain("discord.action", RemoteCommandTable.Names);
    }

    [Fact]
    public async Task Power_action_only_lock_and_displayoff()
    {
        var host = new Host();
        var table = host.Table();
        var control = new Caller(RemoteTier.Launch, secure: true);
        foreach (var action in PowerService.Actions.Except(["lock", "displayoff"]).Append("format"))
            Assert.Equal(PcOnly, (await Refused(table, control, "power.action", $$"""{"action":"{{action}}"}""")).Message);
        Assert.Empty(host.Calls);
        await table.RunAsync(control, "power.action", A("""{"action":"lock"}"""));
        await table.RunAsync(control, "power.action", A("""{"action":"displayoff"}"""));
        Assert.Equal(["lock", "displayoff"], host.Calls.Select(c => c.Args["action"]!.GetValue<string>()));
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View), "power.action", """{"action":"lock"}""")).Message);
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
            ["power.action"] = (RemoteTier.Control, RemoteScopes.System),
        };
        Assert.Equal(expected.Keys.Order(StringComparer.Ordinal), RemoteCommandTable.Names.Order(StringComparer.Ordinal));
        Assert.All(expected, entry => Assert.Equal(entry.Value, (RemoteCommandTable.TierOf(entry.Key), RemoteCommandTable.ScopesOf(entry.Key))));
    }

    [Theory]
    [InlineData("media.control", """{"action":"toggle"}""", RemoteScopes.Media)]
    [InlineData("audio.spectrum", """{"enabled":true}""", RemoteScopes.Media)]
    [InlineData("sleep.cancel", "{}", RemoteScopes.Media)]
    [InlineData("network.ping", """{"enabled":true}""", RemoteScopes.System)]
    [InlineData("power.action", """{"action":"lock"}""", RemoteScopes.System)]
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
        Assert.Equal(DemandService.Topics.Order(StringComparer.Ordinal), RemoteCommandTable.DemandTopics.Order(StringComparer.Ordinal));
        var host = new Host();
        var table = host.Table();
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

    [Fact]
    public async Task Weather_read_takes_the_saved_place_and_keeps_the_coordinates()
    {
        var host = new Host();
        host.Answers["weather.read"] = _ => JsonNode.Parse("""
            { "provider": "Open-Meteo", "attribution": "Wetterdaten: Open-Meteo · CC BY 4.0", "updatedAt": "2026-12-13T10:00:00Z",
              "data": { "latitude": 52.12, "longitude": 13.65, "elevation": 40, "timezone": "Europe/Berlin", "utc_offset_seconds": 3600,
                        "current": { "time": "t", "temperature_2m": 3.5, "weather_code": 3, "is_day": 1 }, "current_units": { "temperature_2m": "°C" },
                        "hourly": { "time": [], "temperature_2m": [], "weather_code": [] }, "daily": { "time": [], "weather_code": [], "temperature_2m_max": [], "temperature_2m_min": [] } } }
            """);
        var table = host.Table();
        var answer = await table.RunAsync(new Caller(RemoteTier.View), "weather.read", A("""{"latitude":1,"longitude":2,"unit":"fahrenheit"}"""));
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
        var phone = new Caller(RemoteTier.View);
        var init = (await table.RunAsync(phone, "init", A("{}")))!.AsObject();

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
    [InlineData("auto-1", "w-home,w-news,w-markets,w-github,w-photos,w-imported,w-calendar")]
    [InlineData("custom-1", "w-kitchen")]
    [InlineData(null, "w-home,w-news,w-markets,w-github,w-photos,w-hidden,w-imported,w-calendar")]
    [InlineData("gone", "w-home,w-news,w-markets,w-github,w-photos,w-hidden,w-imported,w-calendar")]
    public void The_dashboard_comes_from_the_saved_profile(string? layoutId, string widgets)
    {
        var profile = JsonNode.Parse(ProfileJson);
        Assert.Equal(widgets, string.Join(",", RemoteDashboard.Widgets(profile, layoutId).Select(w => w["id"]!.GetValue<string>())));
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

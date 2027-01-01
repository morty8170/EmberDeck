using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The fixed pages of a phone or tablet ("Automatische Ansichten": Gaming, Medien, Development, Discord, Standby)
/// are made of cards the interface draws itself (src/ui/src/remote/DeviceViews.tsx), not of saved widgets. The PC knows them
/// as part of the device's dashboard (RemoteDashboard.Views.cs), so their commands pass the same checks as a widget's: only
/// while the device can open these pages, only with its tier, data areas and rights, and never for a card it made up.
/// Before, every card that names itself was refused as "not shared", whatever the device was allowed.</summary>
public sealed class RemoteDeviceViewsTests
{
    /// <summary>No agents, calendar or OLED widget on any page: what these cards show can only come from the fixed pages.</summary>
    private const string ProfileJson = """
    {
      "version": 1,
      "layouts": {
        "standard": [ { "id": "p1", "name": "Start", "widgets": [
          { "id": "w-clock", "kind": "clock", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} },
          { "id": "w-home", "kind": "homecontrols", "x": 3, "y": 0, "w": 3, "h": 2, "config": { "haEntities": ["light.hall"] } }
        ] } ],
        "gaming": [ { "id": "g1", "name": "Gaming", "widgets": [] } ]
      },
      "deviceLayouts": [
        { "id": "auto", "name": "Handy", "form": "phone", "mode": "auto", "hidden": [] },
        { "id": "auto-on", "name": "Handy", "form": "phone", "mode": "auto", "hidden": [], "autoViews": true },
        { "id": "custom", "name": "Tablet", "form": "tablet", "mode": "custom", "hidden": [], "pages": [ { "id": "c1", "name": "Uhr", "widgets": [
          { "id": "w-own-clock", "kind": "clock", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} } ] } ] },
        { "id": "auto-off", "name": "Handy", "form": "phone", "mode": "auto", "hidden": [], "autoViews": false },
        { "id": "custom-off", "name": "Tablet", "form": "tablet", "mode": "custom", "hidden": [], "autoViews": false, "pages": [ { "id": "c2", "name": "Uhr", "widgets": [
          { "id": "w-other-clock", "kind": "clock", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} } ] } ] }
      ],
      "settings": { "language": "de", "weather": { "enabled": true, "name": "Testort", "latitude": 50, "longitude": 8, "unit": "celsius" } }
    }
    """;

    /// <summary>Every card of the fixed pages, each once (its id, kind and settings: deviceViewsOnPc.test.tsx compares them
    /// with the interface).</summary>
    private static readonly string[] Cards = ["view-calendar", "view-capture", "view-claude", "view-clock", "view-codex", "view-discord", "view-dnd", "view-focus", "view-friends",
        "view-game", "view-media", "view-mixer", "view-notifications", "view-oled", "view-sensors", "view-weather"];

    /// <summary>The device can open the fixed pages: no layout, one that is gone, and automatic views on (the default).</summary>
    public static TheoryData<string?> WithViews => new() { null, "gone", "auto", "auto-on", "custom" };
    /// <summary>Its layout has "Automatische Ansichten" switched off.</summary>
    public static TheoryData<string?> WithoutViews => new() { "auto-off", "custom-off" };

    /// <summary>A device with every tier, data area and right, unless a test takes one away.</summary>
    private sealed class Caller(string? layoutId, RemoteTier tier = RemoteTier.Launch, RemoteScopes scopes = RemoteScopes.All, bool pcControl = true, bool agentApprovals = true) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Testgerät", "phone", tier, scopes, true, layoutId, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)
        {
            PcActions = true, PcControl = pcControl, DiscordControl = true, AgentApprovals = agentApprovals,
        };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    /// <summary>A host table with every remote command; each records its call. One request of each agent is open, and the PC
    /// has one monitor besides the one EmberDeck is on.</summary>
    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        /// <summary>The PC's kitchen timers, when a test has some.</summary>
        public Func<JsonNode>? Timers;
        public readonly JsonObject State = JsonNode.Parse("""
            {"oledActive":false,"dashboardDeviceName":"\\\\.\\DISPLAY1",
             "monitors":[{"id":"MON-A","deviceName":"\\\\.\\DISPLAY1","primary":true},{"id":"MON-B","deviceName":"\\\\.\\DISPLAY2","primary":false}]}
            """)!.AsObject();

        private static JsonNode Requests() => JsonNode.Parse("""
            [{"key":"k-codex","agent":"Codex","project":"app","kind":"command","detail":"npm test","files":[],"moreFiles":0,"complete":true,"choices":["accept","decline"]},
             {"key":"k-claude","agent":"Claude Code","project":"app","kind":"command","detail":"dotnet test","files":[],"moreFiles":0,"complete":true,"choices":["accept","decline"]}]
            """)!;

        public RemoteCommandTable Table()
        {
            var table = new BridgeCommands();
            foreach (var name in RemoteCommandTable.Names)
                table.Add(name, args =>
                {
                    Calls.Add((name, (JsonObject)args.DeepClone()));
                    return name == "agents.requests" ? Requests() : name == "timer.read" && Timers is { } timers ? timers() : true;
                });
            return RemoteCommandTable.Build(table, () => JsonNode.Parse(ProfileJson), new RemoteHostHooks
            {
                Snapshot = () => State,
                ImageBase = _ => "/m/CAP",
                Demand = (_, _, _) => { },
                Spectrum = (_, _) => { },
                Ping = (_, _) => { },
                Watch = (_, _) => { },
                SessionLocked = () => false,
                Session = () => SessionPresence.Unlocked,
                LaunchGame = _ => Task.CompletedTask,
                Captures = () => JsonSerializer.SerializeToNode(new CaptureState(CaptureAbility.Ok, CaptureAbility.Ok, [new(@"\\?\DISPLAY#AAA1111#1", CapturePlace.Only, 1, null, true, Primary: true)], [],
                    new CaptureReplay(CaptureMode.Off, false, ReplayState.Off, null, null, null, 0, null, null, 0), Game: false, null, null, null, null, 0, 0), JsonOptions.Default)!.AsObject(),
            });
        }

        public (string Name, JsonObject Args) Only(string name) => Assert.Single(Calls, c => c.Name == name);
    }

    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";
    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();
    private static string? Str(JsonNode? node) => node?.GetValue<string>();
    private static async Task<string> Refused(RemoteCommandTable table, IRemoteCaller caller, string method, string args) =>
        (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, method, A(args)))).Message;

    /// <summary>What the cards that name themselves ask for or change.</summary>
    private static readonly (string Method, string Args)[] Asks =
    [
        ("agents.requests", """{"widget":"view-codex"}"""), ("agents.requests", """{"widget":"view-claude"}"""),
        ("agents.decide", """{"widget":"view-claude","request":"h0000000000000000","choice":"decline"}"""),
        ("ha.events", """{"widget":"view-calendar"}"""),
        ("notifications.list", """{"widget":"view-notifications"}"""), ("timer.read", """{"widget":"view-notifications","running":true}"""),
        ("display.list", """{"widget":"view-oled"}"""), ("oled.toggle", """{"widget":"view-oled"}"""), ("dnd.set", """{"widget":"view-dnd","on":true}"""),
        ("steam.friends", """{"widget":"view-friends"}"""), ("capture.read", """{"widget":"view-capture"}"""),
    ];

    [Theory, MemberData(nameof(WithViews))]
    public void The_fixed_pages_cards_belong_to_the_dashboard_while_the_device_can_open_them(string? layoutId)
    {
        var profile = JsonNode.Parse(ProfileJson);
        var widgets = RemoteDashboard.Widgets(profile, layoutId).Select(w => Str(w["id"])!).ToList();
        string[] own = layoutId == "custom" ? ["w-own-clock"] : ["w-clock", "w-home"];
        // The pages' own widgets first, then every card once.
        Assert.Equal(own, widgets.Take(own.Length));
        Assert.Equal(Cards, widgets.Skip(own.Length).Order(StringComparer.Ordinal));
        // The device has the pages themselves too: one rule for both (RemoteProjection.Profile).
        Assert.True(HasGaming(profile!, layoutId));
        // They show no Home Assistant entity of their own: what a device sees or switches there stays as it was.
        string[] entities = layoutId == "custom" ? [] : ["light.hall"];
        Assert.Equal(entities, RemoteDashboard.HaEntities(profile, layoutId));
        Assert.Equal(entities, RemoteDashboard.HaShown(profile, layoutId));
    }

    [Theory, MemberData(nameof(WithViews))]
    public async Task Every_fixed_page_answers_a_device_with_every_right(string? layoutId)
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(layoutId);
        // Development: each card the open requests of its own agent, and only those.
        foreach (var (card, agent) in new[] { ("view-codex", "Codex"), ("view-claude", "Claude Code") })
        {
            var request = Assert.Single((await table.RunAsync(phone, "agents.requests", A($$"""{"widget":"{{card}}"}""")))!.AsArray())!;
            Assert.Equal(agent, Str(request["agent"]));
            await table.RunAsync(phone, "agents.decide", A($$"""{"widget":"{{card}}","request":"{{Str(request["id"])}}","choice":"decline"}"""));
            var other = card == "view-codex" ? "view-claude" : "view-codex";
            Assert.Equal(NotGranted, await Refused(table, phone, "agents.decide", $$"""{"widget":"{{other}}","request":"{{Str(request["id"])}}","choice":"decline"}"""));
        }
        Assert.Equal(["k-codex", "k-claude"], host.Calls.Where(c => c.Name == "agents.decide").Select(c => Str(c.Args["request"])));
        // Standby: the appointments of the next seven days, as for a calendar widget.
        await table.RunAsync(phone, "ha.events", A("""{"widget":"view-calendar","days":30}"""));
        Assert.Equal("""{"days":7}""", host.Only("ha.events").Args.ToJsonString());
        // Gaming and Standby: the OLED protection covers the only monitor besides EmberDeck's own, with the usual key.
        var displays = (await table.RunAsync(phone, "display.list", A("""{"widget":"view-oled"}""")))!;
        Assert.Equal("Monitor 2", Str(displays["monitors"]!.AsArray().Single(m => Str(m!["id"]) == Str(displays["oledTarget"]))!["label"]));
        await table.RunAsync(phone, "oled.toggle", A("""{"widget":"view-oled"}"""));
        Assert.Equal("""{"id":"MON-B","key":79,"exitOnInput":false}""", host.Only("oled.toggle").Args.ToJsonString());
        // Without a second monitor the list still comes, only without a monitor to cover: the card says so.
        host.State["monitors"]!.AsArray().RemoveAt(1);
        var alone = (await table.RunAsync(phone, "display.list", A("""{"widget":"view-oled"}""")))!;
        Assert.Single(alone["monitors"]!.AsArray());
        Assert.Null(alone["oledTarget"]);
    }

    [Fact]
    public async Task No_command_of_any_card_is_refused_with_every_right()
    {
        // What each card sends on a device with every right (remoteSupport.ts names the commands per kind). Only those that name
        // their card were refused before.
        var host = new Host();
        var table = host.Table();
        var phone = new Caller("auto");
        var speaker = phone.Handles.Handle(RemoteHandles.AudioDevice, "speaker-1");
        (string Card, string Method, string Args)[] sent =
        [
            ("view-game", "games.library", "{}"), ("view-game", "games.cover", """{"id":"steam:730"}"""), ("view-game", "games.launch", """{"id":"steam:730"}"""),
            ("view-sensors", "demand.set", """{"topic":"processes","enabled":true}"""), ("view-sensors", "hardware.history", """{"group":"cpu"}"""),
            ("view-sensors", "speedtest.history", "{}"), ("view-sensors", "speedtest.start", "{}"), ("view-sensors", "speedtest.cancel", "{}"),
            ("view-sensors", "network.ping", """{"enabled":true}"""), ("view-capture", "capture.read", """{"widget":"view-capture"}"""),
            ("view-friends", "steam.friends", """{"widget":"view-friends"}"""), ("view-dnd", "dnd.set", """{"widget":"view-dnd","on":true}"""),
            ("view-oled", "display.list", """{"widget":"view-oled"}"""), ("view-oled", "oled.toggle", """{"widget":"view-oled"}"""),
            ("view-media", "media.control", """{"action":"toggle"}"""), ("view-media", "media.apps", "{}"), ("view-media", "audio.spectrum", """{"enabled":true}"""),
            ("view-media", "spotify.read", """{"part":"search","query":"song"}"""), ("view-media", "spotify.act", """{"action":"play","uri":"spotify:playlist:abc"}"""),
            ("view-media", "spotify.read", """{"part":"art"}"""), ("view-media", "audio.set", $$"""{"deviceId":"{{speaker}}","volume":0.5}"""), ("view-media", "audio.default", $$"""{"deviceId":"{{speaker}}"}"""),
            ("view-media", "media.launch", """{"id":"spotify"}"""), ("view-media", "media.resume", "{}"),
            ("view-mixer", "audio.set", $$"""{"deviceId":"{{speaker}}","volume":0.5}"""), ("view-mixer", "audio.default", $$"""{"deviceId":"{{speaker}}"}"""),
            ("view-codex", "demand.set", """{"topic":"agents","enabled":true}"""), ("view-codex", "agents.requests", """{"widget":"view-codex"}"""),
            ("view-claude", "agents.requests", """{"widget":"view-claude"}"""), ("view-claude", "agents.activity", "{}"),
            ("view-focus", "timer.set", """{"widget":"view-focus","minutes":50}"""), ("view-focus", "timer.start", """{"widget":"view-focus"}"""), ("view-focus", "timer.reset", """{"widget":"view-focus"}"""),
            ("view-discord", "demand.set", """{"topic":"discord","enabled":true}"""), ("view-discord", "discord.action", """{"action":"favorites"}"""),
            ("view-clock", "weather.read", "{}"), ("view-notifications", "notifications.list", """{"widget":"view-notifications"}"""),
            ("view-notifications", "timer.read", """{"widget":"view-notifications","running":true}"""), ("view-weather", "weather.read", "{}"), ("view-calendar", "ha.events", """{"widget":"view-calendar"}"""),
        ];
        Assert.Equal(Cards, sent.Select(s => s.Card).Distinct().Order(StringComparer.Ordinal));
        var refused = new List<string>();
        foreach (var (card, method, args) in sent)
            try { await table.RunAsync(phone, method, A(args)); }
            catch (RemoteRefused refusal) { refused.Add($"{card}: {method}: {refusal.Message}"); }
        Assert.Empty(refused);
    }

    [Theory, MemberData(nameof(WithoutViews))]
    public async Task Without_automatic_views_the_dashboard_has_no_such_card(string? layoutId)
    {
        var profile = JsonNode.Parse(ProfileJson);
        Assert.DoesNotContain(RemoteDashboard.Widgets(profile, layoutId), w => Str(w["id"])!.StartsWith("view-", StringComparison.Ordinal));
        Assert.False(HasGaming(profile!, layoutId));
        var host = new Host();
        var table = host.Table();
        foreach (var (method, args) in Asks) Assert.Equal((method, NotGranted), (method, await Refused(table, new Caller(layoutId), method, args)));
        Assert.Empty(host.Calls);
    }

    [Theory, MemberData(nameof(WithViews))]
    public async Task The_cards_give_a_device_nothing_it_may_not_have(string? layoutId)
    {
        var host = new Host();
        var table = host.Table();
        // The right, the tier "Bedienen" or a data area missing: every other right does not help, and nothing reaches the
        // host. "display.list" needs neither a right nor a data area by itself (a widget of the device's own pages decides):
        // the fixed pages' card does not open the PC's monitors to a device that may not use it.
        foreach (var (caller, methods) in new (Caller, string[])[]
        {
            (new(layoutId, agentApprovals: false), ["agents.requests", "agents.decide"]),
            (new(layoutId, scopes: RemoteScopes.All & ~RemoteScopes.Agents), ["agents.requests", "agents.decide"]),
            (new(layoutId, scopes: RemoteScopes.All & ~RemoteScopes.Calendar), ["ha.events"]),
            (new(layoutId, scopes: RemoteScopes.All & ~RemoteScopes.HomeAssistant), ["ha.events"]),
            (new(layoutId, scopes: RemoteScopes.All & ~RemoteScopes.Notifications), ["notifications.list", "timer.read"]),
            (new(layoutId, scopes: RemoteScopes.All & ~RemoteScopes.Friends), ["steam.friends"]),
            (new(layoutId, pcControl: false), ["display.list", "oled.toggle", "dnd.set", "capture.read"]),
            (new(layoutId, RemoteTier.View), ["agents.requests", "agents.decide", "display.list", "oled.toggle", "dnd.set", "capture.read"]),
        })
            foreach (var (method, args) in Asks.Where(ask => methods.Contains(ask.Method)))
                Assert.Equal((method, NotGranted), (method, await Refused(table, caller, method, args)));
        Assert.Empty(host.Calls);
    }

    /// <summary>When the person at the PC works and for how long is personal, and nearly every device can open the Development page:
    /// its focus timer goes only to a device that holds "PC-Steuerung", and that is the one whose page has it (remoteSupport.ts).</summary>
    [Theory, MemberData(nameof(WithViews))]
    public async Task The_focus_timer_goes_only_to_a_device_whose_page_has_it(string? layoutId)
    {
        var clock = DateTimeOffset.UnixEpoch.AddDays(20000);
        using var kitchen = new TimerService(() => clock, schedule: false);
        kitchen.Set(TimerService.FocusId, 25);
        kitchen.Start(TimerService.FocusId, wantsDnd: true, dndOn: false);
        var table = new Host { Timers = () => kitchen.Read() }.Table();
        async Task<JsonObject> Read(IRemoteCaller caller) => (await table.RunAsync(caller, "timer.read", A("{}")))!["timers"]!.AsObject();
        foreach (var caller in new Caller[]
        {
            // Nothing but looking, without any data area; the same with every area; a right saved under "Nur ansehen" counts for nothing.
            new(layoutId, RemoteTier.View, RemoteScopes.None, pcControl: false, agentApprovals: false),
            new(layoutId, RemoteTier.View, pcControl: false), new(layoutId, RemoteTier.View),
            // Every other right.
            new(layoutId, pcControl: false),
        })
            Assert.Empty(await Read(caller));
        // The ones that show it: with the right, also when they may start no programs.
        foreach (var caller in new Caller[] { new(layoutId), new(layoutId, RemoteTier.Control, RemoteScopes.Agents, agentApprovals: false) })
        {
            var (id, timer) = Assert.Single(await Read(caller));
            Assert.Equal((TimerService.FocusId, clock.AddMinutes(25).ToUnixTimeMilliseconds()), (id, timer!["end"]!.GetValue<long>()));
        }
    }

    [Theory, MemberData(nameof(WithoutViews))]
    public async Task Without_automatic_views_nobody_reads_the_focus_timer(string? layoutId)
    {
        using var kitchen = new TimerService(() => DateTimeOffset.UnixEpoch.AddDays(20000), schedule: false);
        kitchen.Start(TimerService.FocusId, false, false);
        var table = new Host { Timers = () => kitchen.Read() }.Table();
        Assert.Empty((await table.RunAsync(new Caller(layoutId), "timer.read", A("{}")))!["timers"]!.AsObject());
    }

    [Theory, MemberData(nameof(WithViews))]
    public async Task A_device_cannot_make_up_a_card(string? layoutId)
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(layoutId);
        // An id no fixed page has, another spelling, a page's name: whatever else the device says about it counts for nothing.
        foreach (var id in new[] { "view-agents", "view-", "view", "VIEW-CLAUDE", "view-claude ", "claude", "development" })
            foreach (var method in new[] { "agents.requests", "ha.events", "display.brightness", "oled.toggle", "timer.start" })
                Assert.Equal((id, method, NotGranted), (id, method, await Refused(table, phone, method,
                    $$"""{"widget":"{{id}}","kind":"agents","config":{"agent":"claude"},"id":"MON-B","layout":"custom"}""")));
        // A card stands only for its own kind.
        foreach (var (method, args) in new[]
        {
            ("agents.requests", """{"widget":"view-oled","agent":"claude"}"""), ("ha.events", """{"widget":"view-claude"}"""), ("ha.events", """{"widget":"view-clock"}"""),
            ("oled.toggle", """{"widget":"view-dnd"}"""), ("display.brightness", """{"widget":"view-oled","id":"MON-B","value":10}"""), ("dnd.set", """{"widget":"view-oled","on":true}"""),
            ("timer.start", """{"widget":"view-clock"}"""), ("power.setPlan", """{"widget":"view-sensors","id":"x"}"""), ("windows.focus", """{"widget":"view-game","id":"x"}"""),
            ("notifications.list", """{"widget":"view-discord"}"""), ("timer.read", """{"widget":"view-clock","running":true}"""),
            ("timer.start", """{"widget":"view-notifications"}"""), ("timer.dismiss", """{"widget":"view-notifications"}"""), ("steam.friends", """{"widget":"view-game"}"""), ("feeds.read", """{"widget":"view-weather"}"""),
            ("markets.quotes", """{"widget":"view-sensors"}"""), ("capture.read", """{"widget":"view-game"}"""), ("github.repos", """{"widget":"view-codex"}"""),
        })
            Assert.Equal((method, args, NotGranted), (method, args, await Refused(table, phone, method, args)));
        // What no fixed page shows stays closed: windows, shortcuts, pictures, other kinds' timers.
        Assert.Equal(NotGranted, await Refused(table, phone, "windows.list", "{}"));
        Assert.Equal(NotGranted, await Refused(table, phone, "shortcut.start", """{"id":"sc1"}"""));
        Assert.Equal(NotGranted, await Refused(table, phone, "photos.list", """{"id":"0123456789abcdef"}"""));
        Assert.Empty(host.Calls);
        Assert.Empty((await table.RunAsync(phone, "timer.read", A("{}")))!["timers"]!.AsObject());
    }

    /// <summary>The profile the device gets has the Gaming view (saved pages of that name).</summary>
    private static bool HasGaming(JsonNode profile, string? layoutId) =>
        RemoteProjection.Profile(profile, RemoteScopes.All, new RemoteHandles(), "/m/CAP", layoutId)["layouts"]!.AsObject().ContainsKey("gaming");
}

using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Xunit;
using Grant = EmberDeck.Services.Remote.RemoteCommandTable.Grant;

namespace EmberDeck.Tests;

/// <summary>Notifications, Steam friends, AI limits and AI approvals on the phone (RemoteCommands.Data.cs,
/// RemoteFieldPolicy.Data.cs, RemoteProjection.Data.cs, lane L8c of the Android app plan). Names a person or a third party
/// chose (notification texts, friends, request details) leave the PC only with their data area or right; everything else
/// is a fixed vocabulary. Invented data only.</summary>
public sealed class RemoteProjectionDataTests
{
    private const string ProfileJson = """
    {
      "version": 1,
      "layouts": {
        "standard": [
          { "id": "p1", "name": "Start", "widgets": [
            { "id": "w-notify", "kind": "notifications", "x": 0, "y": 0, "w": 4, "h": 2, "config": {} },
            { "id": "w-friends", "kind": "friends", "x": 4, "y": 0, "w": 4, "h": 2, "config": { "friendsFilter": "all", "friendFavorites": ["76561190000000001", "C:\\nicht-eine-id"] } },
            { "id": "w-claude", "kind": "agents", "x": 0, "y": 2, "w": 4, "h": 3, "config": { "agent": "claude" } },
            { "id": "w-codex", "kind": "agents", "x": 4, "y": 2, "w": 4, "h": 3, "config": { "agent": "codex" } },
            { "id": "w-limits", "kind": "limits", "x": 8, "y": 2, "w": 4, "h": 2, "config": { "limitsAgent": "claude" } }
          ] }
        ]
      },
      "deviceLayouts": [
        { "id": "bare", "name": "Nur Uhr", "form": "phone", "mode": "custom", "pages": [
          { "id": "c1", "name": "Uhr", "widgets": [ { "id": "w-clock", "kind": "clock", "x": 0, "y": 0, "w": 4, "h": 2, "config": {} } ] }
        ] }
      ],
      "shortcuts": [],
      "settings": { "language": "de" }
    }
    """;

    private const string Base = "/m/CAP";
    private static readonly Regex HandlePattern = new("^h[A-Za-z0-9_-]{16}$");
    private static readonly DateTimeOffset T0 = new(2026, 12, 15, 9, 30, 0, TimeSpan.Zero);
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";

    /// <summary>The names of the real host table (MainWindow.Commands()), read from its source.</summary>
    private static readonly string[] HostNames = ReadHostNames();

    private static string[] ReadHostNames()
    {
        var source = Repository.ReadMainWindow();
        var start = source.IndexOf("private BridgeCommands Commands() => new()", StringComparison.Ordinal);
        Assert.True(start >= 0, "MainWindow.Commands() not found.");
        var end = source.IndexOf("\n    };", start, StringComparison.Ordinal);
        return Regex.Matches(source[start..end], @"^\s*\{\s*""([a-z]+(?:\.[A-Za-z]+){0,2})""\s*,", RegexOptions.Multiline).Select(m => m.Groups[1].Value).ToArray();
    }

    private sealed class Caller(RemoteTier tier, RemoteScopes scopes, string? layoutId = null, bool agentApprovals = false, string session = "s1") : IRemoteCaller
    {
        public string SessionId => session;
        public RemoteDevice Device { get; } = new("d1", "Demo-Pixel", "phone", tier, scopes, false, layoutId, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch) { AgentApprovals = agentApprovals };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    /// <summary>A host table with every real command name; each records its call and answers true or a set answer.</summary>
    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        public readonly Dictionary<string, Func<JsonNode, Task<object?>>> Answers = [];
        public JsonNode? Profile = JsonNode.Parse(ProfileJson);
        public bool Locked;

        public RemoteCommandTable Table()
        {
            var table = new BridgeCommands();
            foreach (var name in HostNames)
            {
                Func<JsonNode, Task<object?>> run = async args =>
                {
                    Calls.Add((name, (JsonObject)args.DeepClone()));
                    return Answers.TryGetValue(name, out var answer) ? await answer(args) : true;
                };
                table.Add(name, run);
            }
            return RemoteCommandTable.Build(table, () => Profile, new RemoteHostHooks
            {
                Snapshot = () => new JsonObject(),
                ImageBase = _ => Base,
                Demand = (_, _, _) => { },
                Spectrum = (_, _) => { },
                Ping = (_, _) => { },
                Watch = (_, _) => { },
                SessionLocked = () => Locked,
            });
        }

        public void Answer(string name, object? value) => Answers[name] = _ => Task.FromResult(value);
    }

    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();

    /* ---------------- the part's allowlist ---------------- */

    [Fact]
    public void The_data_part_is_pinned_with_tier_data_area_and_right()
    {
        // Every command this part adds is pinned here: reads with their data area, answering an approval only with the
        // right "KI-Freigaben".
        var expected = new Dictionary<string, (RemoteTier Tier, RemoteScopes Scopes, Grant Grant)>(StringComparer.Ordinal)
        {
            ["notifications.list"] = (RemoteTier.View, RemoteScopes.Notifications, Grant.None),
            ["steam.friends"] = (RemoteTier.View, RemoteScopes.Friends, Grant.None),
            ["agents.requests"] = (RemoteTier.Control, RemoteScopes.Agents, Grant.AgentApprovals),
            ["agents.decide"] = (RemoteTier.Control, RemoteScopes.Agents, Grant.AgentApprovals),
        };
        Assert.Equal(expected.Keys.Order(StringComparer.Ordinal), RemoteCommandTable.DataNames.Order(StringComparer.Ordinal));
        Assert.All(expected, entry => Assert.Equal(entry.Value,
            (RemoteCommandTable.TierOf(entry.Key), RemoteCommandTable.ScopesOf(entry.Key), RemoteCommandTable.GrantOf(entry.Key))));
        // Every one of them is a host command (the table is built over the host's own).
        Assert.Empty(RemoteCommandTable.DataNames.Except(HostNames));
    }

    /* ---------------- notifications ("Mitteilungen") ---------------- */

    private static object?[] DemoNotifications() =>
    [
        new DeckNotification("battery:dev-1234:2026121510", "Hardware", "Akku fast leer: Maus", "Noch 5 %. Bald aufladen.", "normal", T0),
        new DeckNotification("codex:thread-1:turn-1", "Codex", "Aufgabe beendet", @"Fertig in D:\Projekte\repo", "high", T0.AddMinutes(-5), Read: true),
        new DeckNotification("odd-1", "Fremdquelle", "Titel", "Siehe https://example.com/x", "dringend", T0.AddMinutes(-9)),
    ];

    [Fact]
    public async Task NotificationsOnlyWithScope()
    {
        var host = new Host();
        host.Answer("notifications.list", DemoNotifications());
        var table = host.Table();
        // Without the data area "Mitteilungen" (the default areas do not hold it): refused, the host is not asked.
        var refused = await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.Launch, RemoteScopes.Default), "notifications.list", A("""{"widget":"w-notify"}""")));
        Assert.Equal(NotGranted, refused.Message);
        Assert.Empty(host.Calls);
        // With it, but only for a notifications widget on the device's dashboard.
        var caller = new Caller(RemoteTier.View, RemoteScopes.Default | RemoteScopes.Notifications);
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, "notifications.list", A("""{"widget":"w-friends"}""")));
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.View, RemoteScopes.All, "bare"), "notifications.list", A("""{"widget":"w-notify"}""")));
        Assert.Empty(host.Calls);

        var list = (await table.RunAsync(caller, "notifications.list", A("""{"widget":"w-notify","source":"x","count":999}""")))!.AsArray();
        // The host's own list, asked without anything of the device's arguments.
        Assert.Equal("{}", Assert.Single(host.Calls).Args.ToJsonString());
        Assert.Equal(3, list.Count);
        var battery = list[0]!.AsObject();
        Assert.Equal(["id", "message", "priority", "read", "source", "time", "title"], battery.Select(p => p.Key).Order(StringComparer.Ordinal));
        // Titles and texts go with the data area; the id (it names a device, an entity, a session) only as a handle.
        Assert.Matches(HandlePattern, battery["id"]!.GetValue<string>());
        Assert.Equal("Hardware", battery["source"]!.GetValue<string>());
        Assert.Equal("Akku fast leer: Maus", battery["title"]!.GetValue<string>());
        Assert.Equal("Noch 5 %. Bald aufladen.", battery["message"]!.GetValue<string>());
        Assert.Equal("normal", battery["priority"]!.GetValue<string>());
        Assert.False(battery["read"]!.GetValue<bool>());
        Assert.Equal(T0, DateTimeOffset.Parse(battery["time"]!.GetValue<string>(), System.Globalization.CultureInfo.InvariantCulture));
        // A text with a path or an address stays on the PC (the title still says what happened).
        var codex = list[1]!.AsObject();
        Assert.Null(codex["message"]);
        Assert.Equal("high", codex["priority"]!.GetValue<string>());
        Assert.True(codex["read"]!.GetValue<bool>());
        // Source and priority are a fixed vocabulary: anything else is none / "normal".
        var odd = list[2]!.AsObject();
        Assert.Null(odd["source"]);
        Assert.Equal("normal", odd["priority"]!.GetValue<string>());
        Assert.Null(odd["message"]);
        var text = list.ToJsonString();
        foreach (var raw in new[] { "battery:", "dev-1234", "codex:thread", "odd-1", "Fremdquelle", "Projekte" }) Assert.DoesNotContain(raw, text, StringComparison.Ordinal);
        // The same notification keeps its handle in the session.
        var again = (await table.RunAsync(caller, "notifications.list", A("""{"widget":"w-notify"}""")))!.AsArray();
        Assert.Equal(battery["id"]!.GetValue<string>(), again[0]!["id"]!.GetValue<string>());
    }

    [Fact]
    public void Notifications_are_cut_to_their_fields_and_the_newest_twenty()
    {
        var many = new JsonArray();
        for (var i = 0; i < 30; i++)
            many.Add(new JsonObject
            {
                ["id"] = "n" + i, ["source"] = "Windows", ["title"] = string.Concat(Enumerable.Repeat("Titel ", 50)), ["message"] = "Text " + i, ["priority"] = "normal",
                ["time"] = T0.ToString("O"), ["read"] = false, ["icon"] = "data:image/png;base64,AAAA", ["image"] = "https://example.com/a.png", ["actions"] = new JsonArray("open"),
            });
        many.Add(new JsonObject { ["id"] = "broken", ["title"] = 5 });
        var projected = RemoteProjection.Notifications(many, new RemoteHandles());
        Assert.Equal(20, projected.Count);
        var first = projected[0]!.AsObject();
        // No pictures, icons or actions: only the seven fields.
        Assert.Equal(7, first.Count);
        Assert.Equal(120, first["title"]!.GetValue<string>().Length);
        Assert.Equal("Text 0", first["message"]!.GetValue<string>());
        // Garbage gives no entry, never an error.
        Assert.Empty(RemoteProjection.Notifications(new JsonObject(), new RemoteHandles()));
        Assert.Empty(RemoteProjection.Notifications(null, new RemoteHandles()));
    }

    /* ---------------- Steam friends ("Steam-Freunde") ---------------- */

    private const string Avatar = "data:image/png;base64,iVBORw0KGgo=";

    private static object DemoFriends() => new JsonObject
    {
        ["ready"] = true, ["error"] = null, ["at"] = 1_765_791_000_000, ["partial"] = true, ["stale"] = "Steam ist gerade nicht erreichbar.",
        ["friends"] = new JsonArray(
            new JsonObject { ["id"] = "76561190000000001", ["name"] = "Nachtfalke", ["state"] = "online", ["game"] = "Lantern Woods", ["gameId"] = "1234560",
                ["lastOnline"] = 1_765_700_000_000, ["visible"] = true, ["avatar"] = Avatar, ["realName"] = "Vorname Nachname", ["countryCode"] = "DE" },
            new JsonObject { ["id"] = "76561190000000002", ["name"] = "Leise", ["state"] = "invisible", ["game"] = null, ["visible"] = false,
                ["avatar"] = "https://avatars.steamstatic.com/abc_medium.jpg" },
            // Not a SteamID64: never sent (the device would hand it to Steam).
            new JsonObject { ["id"] = @"C:\x", ["name"] = "Kaputt", ["state"] = "online" },
            new JsonObject { ["id"] = "76561190000000003", ["state"] = "online" }),
    };

    [Fact]
    public async Task FriendsOnlyWithScope()
    {
        var host = new Host();
        host.Answer("steam.friends", DemoFriends());
        var table = host.Table();
        // The default areas do not hold "Steam-Freunde": refused, Steam is not asked.
        Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.Launch, RemoteScopes.Default), "steam.friends", A("""{"widget":"w-friends"}""")))).Message);
        var caller = new Caller(RemoteTier.View, RemoteScopes.Friends);
        // Only for a friends widget on the device's dashboard.
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, "steam.friends", A("""{"widget":"w-notify"}""")));
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.View, RemoteScopes.All, "bare"), "steam.friends", A("""{"widget":"w-friends"}""")));
        Assert.Empty(host.Calls);

        var result = (await table.RunAsync(caller, "steam.friends", A("""{"widget":"w-friends","key":"x"}""")))!.AsObject();
        Assert.Equal("{}", Assert.Single(host.Calls).Args.ToJsonString());
        Assert.Equal(["at", "error", "friends", "partial", "ready", "stale"], result.Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.True(result["ready"]!.GetValue<bool>());
        Assert.True(result["partial"]!.GetValue<bool>());
        Assert.Equal("Steam ist gerade nicht erreichbar.", result["stale"]!.GetValue<string>());
        var friends = result["friends"]!.AsArray();
        Assert.Equal(2, friends.Count);
        var first = friends[0]!.AsObject();
        // The SteamID64 stays as it is (the device opens Steam's profile or chat with it, "steam.open"); the rest are the
        // card's own fields, nothing more of the Steam profile.
        Assert.Equal(["avatar", "game", "gameId", "id", "lastOnline", "name", "state", "visible"], first.Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal("76561190000000001", first["id"]!.GetValue<string>());
        Assert.Equal("Nachtfalke", first["name"]!.GetValue<string>());
        Assert.Equal("Lantern Woods", first["game"]!.GetValue<string>());
        Assert.Equal(Avatar, first["avatar"]!.GetValue<string>());
        // A state outside Steam's own list is "offline"; a picture address is never sent (only the host's small copy).
        var second = friends[1]!.AsObject();
        Assert.Equal("offline", second["state"]!.GetValue<string>());
        Assert.Null(second["avatar"]);
        Assert.DoesNotContain("Vorname", result.ToJsonString(), StringComparison.Ordinal);
        Assert.DoesNotContain("steamstatic", result.ToJsonString(), StringComparison.Ordinal);
    }

    [Fact]
    public void Friends_say_why_they_are_missing_without_any_address()
    {
        var missing = RemoteProjection.Friends(JsonNode.Parse("""{"ready":false,"error":"Steam-Web-API-Schlüssel fehlt.","friends":[]}"""));
        Assert.False(missing["ready"]!.GetValue<bool>());
        Assert.Equal("Steam-Web-API-Schlüssel fehlt.", missing["error"]!.GetValue<string>());
        // A host text with an address stays on the PC; garbage is "not ready", never an error.
        Assert.Null(RemoteProjection.Friends(JsonNode.Parse("""{"ready":false,"error":"siehe https://example.com/key","friends":[]}"""))["error"]);
        Assert.False(RemoteProjection.Friends(new JsonArray())["ready"]!.GetValue<bool>());
        Assert.Empty(RemoteProjection.Friends(null)["friends"]!.AsArray());
    }

    [Fact]
    public void Favourite_friends_go_only_with_the_friends_data_area()
    {
        // The core keeps "friendFavorites" on its never-list; this part sends it with "Steam-Freunde" (named in NowSent).
        Assert.Equal(RemoteScopes.Friends, RemoteFieldPolicy.WidgetConfigKeys["friendFavorites"]);
        Assert.DoesNotContain("friendFavorites", (IEnumerable<string>)RemoteFieldPolicy.NeverWidgetConfigKeys);
        var profile = JsonNode.Parse(ProfileJson)!;
        JsonObject Config(RemoteScopes scopes) => RemoteProjection.Profile(profile, scopes, new RemoteHandles(), Base, null)["layouts"]!["standard"]![0]!["widgets"]!
            .AsArray().Single(w => w!["id"]!.GetValue<string>() == "w-friends")!["config"]!.AsObject();
        Assert.False(Config(RemoteScopes.Default).ContainsKey("friendFavorites"));
        // Only SteamID64s; anything else in the list stays on the PC.
        Assert.Equal(["76561190000000001"], Config(RemoteScopes.Friends)["friendFavorites"]!.AsArray().Select(n => n!.GetValue<string>()));
        Assert.Equal("all", Config(RemoteScopes.Default)["friendsFilter"]!.GetValue<string>());
    }

    /* ---------------- AI usage limits (data area "KI-Agenten") ---------------- */

    private static JsonObject AgentsState() => A("""
        {
          "codex": { "status": "Verbunden", "installed": true, "connectionId": "conn-1",
            "account": { "type": "chatgpt", "email": "person@example.com", "planType": "plus" },
            "limits": { "rateLimits": { "primary": { "usedPercent": 42.5, "windowDurationMins": 300, "resetsAt": 1765800000 },
                                        "secondary": { "usedPercent": 12, "windowDurationMins": 10080, "resetsAt": 1766300000, "label": "x" },
                                        "planType": "plus", "credits": { "balance": "7" } } },
            "limitsAt": "2026-12-15T09:30:00.0000000+00:00",
            "sessions": [ { "id": "a", "title": "Geheimes Projekt", "status": "waiting", "cwd": "D:\\Projekte\\geheim" } ] },
          "claude": { "status": "Bereit", "installed": true, "limitsProbing": true, "limitsAuto": false,
            "limits": { "rateLimits": { "primary": { "usedPercent": "viel" }, "secondary": null } },
            "limitsAt": "gestern",
            "sessions": [] }
        }
        """);

    [Fact]
    public void LimitsUnderAgentsScope()
    {
        // Without the data area "KI-Agenten": neither the agents nor their limits.
        var none = RemoteProjection.Snapshot(AgentsState(), RemoteScopes.All & ~RemoteScopes.Agents, new RemoteHandles(), Base);
        Assert.False(none.ContainsKey("codex"));
        Assert.False(none.ContainsKey("claude"));

        var state = RemoteProjection.Snapshot(AgentsState(), RemoteScopes.Agents, new RemoteHandles(), Base);
        var codex = state["codex"]!.AsObject();
        // Status and counts as before, now with the two windows of the usage limits and when they were read.
        Assert.Equal(["activeCount", "installed", "limits", "limitsAt", "sessionCount", "status", "waitingCount"], codex.Select(p => p.Key).Order(StringComparer.Ordinal));
        var primary = codex["limits"]!["rateLimits"]!["primary"]!.AsObject();
        Assert.Equal(["resetsAt", "usedPercent", "windowDurationMins"], primary.Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(42.5, primary["usedPercent"]!.GetValue<double>());
        Assert.Equal(300, primary["windowDurationMins"]!.GetValue<double>());
        Assert.Equal(1765800000, primary["resetsAt"]!.GetValue<double>());
        Assert.Equal(["primary", "secondary"], codex["limits"]!["rateLimits"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(DateTimeOffset.Parse("2026-12-15T09:30:00+00:00", System.Globalization.CultureInfo.InvariantCulture),
            DateTimeOffset.Parse(codex["limitsAt"]!.GetValue<string>(), System.Globalization.CultureInfo.InvariantCulture));
        // Never the plan, the credits, the account, a session's title or folder.
        var text = state.ToJsonString();
        foreach (var never in new[] { "plus", "credits", "balance", "example.com", "Geheimes", "Projekte", "conn-1", "label" })
            Assert.DoesNotContain(never, text, StringComparison.Ordinal);
        // A window that is not a number is "no data"; a time that is not one is left out.
        var claude = state["claude"]!.AsObject();
        Assert.Null(claude["limits"]!["rateLimits"]!["primary"]);
        Assert.Null(claude["limits"]!["rateLimits"]!["secondary"]);
        Assert.Null(claude["limitsAt"]);
        Assert.False(claude.ContainsKey("limitsProbing"));
        Assert.False(claude.ContainsKey("limitsAuto"));
        // A push between two updates goes the same way.
        var patch = RemoteProjection.Patch(A("""{"codex":{"status":"Verbunden","sessions":[],"limits":{"rateLimits":{"primary":{"usedPercent":50,"windowDurationMins":300,"resetsAt":1}}}}}"""), RemoteScopes.Agents, new RemoteHandles(), Base);
        Assert.Equal(50, patch["codex"]!["limits"]!["rateLimits"]!["primary"]!["usedPercent"]!.GetValue<double>());
    }

    /* ---------------- AI approvals (right "KI-Freigaben") ---------------- */

    /// <summary>A real request broker in a folder of its own, the host's approvals over it, and what the PC noticed.</summary>
    private sealed class Approvals : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.RemoteApprovals." + Guid.NewGuid().ToString("N"));
        public readonly RequestBroker Broker;
        public readonly RemoteApprovals Service;
        /// <summary>The Windows notices on the PC: device|agent|choice.</summary>
        public readonly List<string> Notices = [];
        /// <summary>What each agent got as the answer.</summary>
        public readonly List<string> Replies = [];

        public Approvals()
        {
            Broker = new RequestBroker(_folder);
            Service = new RemoteApprovals(Broker, (device, agent, choice) => Notices.Add($"{device}|{agent}|{choice}"));
        }

        public string Add(string agent, string payload, string[] choices, string method = "PermissionRequest", string connection = "conn-1") =>
            Broker.Add(agent, connection, "session-1", @"D:\Projekte\app", method, JsonNode.Parse(payload)!, choices, reply => { Replies.Add(reply.ToJsonString()); return Task.CompletedTask; });

        /// <summary>The host's two commands over this broker, as MainWindow wires them.</summary>
        public Host Wire(Host host)
        {
            host.Answers["agents.requests"] = _ => Task.FromResult<object?>(Service.Open());
            host.Answers["agents.decide"] = async args => { await Service.DecideAsync(Arg.Str(args, "request"), Arg.Str(args, "choice"), Arg.Str(args, "device")); return true; };
            return host;
        }

        public void Dispose()
        {
            try { Directory.Delete(_folder, true); }
            catch (IOException) { /* a scanner holds a file: the temp folder is cleaned later */ }
        }
    }

    private const string BashRequest = """{"tool_name":"Bash","tool_input":{"command":"npm test","description":"Tests ausführen"},"cwd":"D:\\Projekte\\app","session_id":"session-1"}""";
    private static Caller Approver(RemoteTier tier = RemoteTier.Control, RemoteScopes scopes = RemoteScopes.Default, bool right = true) => new(tier, scopes, agentApprovals: right);

    [Fact]
    public async Task ApprovalFromDeviceNeedsGrant()
    {
        using var approvals = new Approvals();
        approvals.Add("Claude Code", BashRequest, ["accept", "decline"]);
        var host = approvals.Wire(new Host());
        var table = host.Table();
        // The right "KI-Freigaben", "Bedienen" and the data area "KI-Agenten": without any of them nothing is read or answered.
        foreach (var caller in new[] { Approver(right: false), Approver(RemoteTier.View), Approver(RemoteTier.Launch, right: false), Approver(scopes: RemoteScopes.All & ~RemoteScopes.Agents) })
            foreach (var (method, args) in new[] { ("agents.requests", """{"widget":"w-claude"}"""), ("agents.decide", """{"widget":"w-claude","request":"h0000000000000000","choice":"decline"}""") })
                Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, method, A(args)))).Message);
        Assert.Empty(host.Calls);
        // Only for an agents widget on the device's dashboard.
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(Approver(), "agents.requests", A("""{"widget":"w-notify"}""")));
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.Control, RemoteScopes.All, "bare", agentApprovals: true), "agents.requests", A("""{"widget":"w-claude"}""")));
        Assert.Empty(host.Calls);
        // With all of it: the open request.
        Assert.Single((await table.RunAsync(Approver(), "agents.requests", A("""{"widget":"w-claude"}""")))!.AsArray());
        Assert.Empty(approvals.Replies);
    }

    [Fact]
    public async Task ApprovalFromDeviceNotifiesPc()
    {
        using var approvals = new Approvals();
        var key = approvals.Add("Claude Code", BashRequest, ["accept", "decline"]);
        var host = approvals.Wire(new Host());
        var table = host.Table();
        var device = Approver();
        var open = (await table.RunAsync(device, "agents.requests", A("""{"widget":"w-claude"}""")))!.AsArray();
        var card = Assert.Single(open)!.AsObject();
        // The same summary the PC shows: what, the command, why, where; and which answers the device may give.
        Assert.Equal("Claude Code", card["agent"]!.GetValue<string>());
        Assert.Equal("app", card["project"]!.GetValue<string>());
        Assert.Equal("command", card["kind"]!.GetValue<string>());
        Assert.Equal("npm test", card["detail"]!.GetValue<string>());
        Assert.Equal("Tests ausführen", card["reason"]!.GetValue<string>());
        Assert.Equal(@"D:\Projekte\app", card["where"]!.GetValue<string>());
        Assert.Equal(["accept", "decline"], card["choices"]!.AsArray().Select(c => c!.GetValue<string>()));

        // The device's own "device", "key" or session fields are never passed on: the host builds the answer anew.
        var answer = await table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-claude","request":"{{card["id"]!.GetValue<string>()}}","choice":"accept","device":"PC","key":"{{key}}","sessionId":"x"}"""));
        Assert.True(answer!.GetValue<bool>());
        var decide = Assert.Single(host.Calls, c => c.Name == "agents.decide").Args;
        Assert.Equal($$"""{"request":"{{key}}","choice":"accept","device":"Demo-Pixel"}""", decide.ToJsonString());
        // The agent got exactly "accept"; the PC shows a Windows notice that names the device; the request is answered.
        Assert.Equal(["""{"choice":"accept"}"""], approvals.Replies);
        Assert.Equal(["Demo-Pixel|Claude Code|accept"], approvals.Notices);
        Assert.Empty(approvals.Broker.Read());

        // Declining notifies the PC as well.
        approvals.Add("Claude Code", BashRequest, ["accept", "decline"]);
        var next = (await table.RunAsync(device, "agents.requests", A("""{"widget":"w-claude"}""")))!.AsArray().Single()!["id"]!.GetValue<string>();
        await table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-claude","request":"{{next}}","choice":"decline"}"""));
        Assert.Equal(["Demo-Pixel|Claude Code|accept", "Demo-Pixel|Claude Code|decline"], approvals.Notices);
        Assert.Equal("""{"choice":"decline"}""", approvals.Replies[^1]);
    }

    [Fact]
    public async Task ApprovalIdIsOpaqueHandle()
    {
        using var approvals = new Approvals();
        var key = approvals.Add("Claude Code", BashRequest, ["accept", "decline"]);
        var table = approvals.Wire(new Host()).Table();
        var device = Approver();
        var open = (await table.RunAsync(device, "agents.requests", A("""{"widget":"w-claude"}""")))!.AsArray();
        var id = open[0]!["id"]!.GetValue<string>();
        Assert.Matches(HandlePattern, id);
        // Neither the broker's key nor the agent's session, connection or raw request reach the device.
        var text = open.ToJsonString();
        foreach (var never in new[] { key, "session-1", "conn-1", "tool_input", "tool_name", "session_id" }) Assert.DoesNotContain(never, text, StringComparison.Ordinal);
        Assert.Equal(["agent", "at", "choices", "confirm", "detail", "external", "files", "id", "kind", "moreFiles", "project", "reason", "tool", "where"],
            open[0]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        // The key itself, a made-up handle and the handle of another session are invalid requests; nothing is answered.
        foreach (var request in new[] { key, "h0000000000000000" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-claude","request":"{{request}}","choice":"accept"}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Approver(), "agents.decide", A($$"""{"widget":"w-claude","request":"{{id}}","choice":"accept"}""")));
        // Only "accept" or "decline": "acceptForSession", "answer" or anything else is invalid.
        foreach (var choice in new[] { "acceptForSession", "answer", "cancel", "" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-claude","request":"{{id}}","choice":"{{choice}}"}""")));
        Assert.Empty(approvals.Replies);
        Assert.Empty(approvals.Notices);
    }

    [Fact]
    public async Task An_answer_on_the_pc_first_wins_and_the_device_is_told_calmly()
    {
        using var approvals = new Approvals();
        var key = approvals.Add("Claude Code", BashRequest, ["accept", "decline"]);
        var table = approvals.Wire(new Host()).Table();
        var device = Approver();
        var id = (await table.RunAsync(device, "agents.requests", A("""{"widget":"w-claude"}""")))!.AsArray()[0]!["id"]!.GetValue<string>();
        // Someone at the PC declines first.
        await approvals.Broker.AnswerAsync(key, "session-1", "conn-1", A("""{"choice":"decline"}"""));
        var late = await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-claude","request":"{{id}}","choice":"accept"}""")));
        Assert.Equal(RemoteApprovals.Gone().Message, late.Message);
        // A message the device shows as it is (EmberDeck's own text), never a technical one.
        Assert.Equal(late.Message, CommandErrors.Describe(late, "agents.decide"));
        Assert.Equal(["""{"choice":"decline"}"""], approvals.Replies);
        Assert.Empty(approvals.Notices);
        // The host's own command checks again by itself (the device's check and its answer are two steps).
        var second = approvals.Add("Claude Code", BashRequest, ["accept", "decline"]);
        var racing = approvals.Broker.Read().Single(r => r.Key == second);
        await approvals.Broker.AnswerAsync(second, "session-1", "conn-1", A("""{"choice":"accept"}"""));
        var raced = await Assert.ThrowsAsync<InvalidOperationException>(() => approvals.Service.DecideAsync(racing.Key, "decline", "Demo-Pixel"));
        Assert.Equal(RemoteApprovals.Gone().Message, raced.Message);
        Assert.Empty(approvals.Notices);
    }

    [Fact]
    public async Task Allowing_needs_an_unlocked_pc_declining_works_anyway()
    {
        using var approvals = new Approvals();
        approvals.Add("Claude Code", BashRequest, ["accept", "decline"]);
        var host = approvals.Wire(new Host());
        host.Locked = true;
        var table = host.Table();
        var device = Approver();
        var id = (await table.RunAsync(device, "agents.requests", A("""{"widget":"w-claude"}""")))!.AsArray()[0]!["id"]!.GetValue<string>();
        Assert.Equal("Der PC ist gesperrt.", (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-claude","request":"{{id}}","choice":"accept"}""")))).Message);
        Assert.Empty(approvals.Replies);
        // Declining makes nothing happen on the PC: it stops the agent's step, so it works while Windows is locked.
        await table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-claude","request":"{{id}}","choice":"decline"}"""));
        Assert.Equal(["""{"choice":"decline"}"""], approvals.Replies);
        Assert.Equal(["Demo-Pixel|Claude Code|decline"], approvals.Notices);
    }

    [Fact]
    public async Task Questions_and_requests_of_the_other_agent_stay_on_the_pc()
    {
        using var approvals = new Approvals();
        approvals.Add("Claude Code", """{"tool_name":"AskUserQuestion","tool_input":{"questions":[{"question":"Welche Variante?"}]}}""", ["answer", "decline"]);
        approvals.Add("Codex", """{"command":["git","push"],"cwd":"D:\\Projekte\\app","reason":"Veröffentlichen"}""", ["accept", "acceptForSession", "decline", "cancel"], "item/commandExecution/requestApproval", "conn-2");
        var host = approvals.Wire(new Host());
        var table = host.Table();
        var device = Approver();
        // A question is answered at the PC; the device may only decline it.
        var question = Assert.Single((await table.RunAsync(device, "agents.requests", A("""{"widget":"w-claude"}""")))!.AsArray())!.AsObject();
        Assert.Equal("question", question["kind"]!.GetValue<string>());
        Assert.Equal(["decline"], question["choices"]!.AsArray().Select(c => c!.GetValue<string>()));
        var questionId = question["id"]!.GetValue<string>();
        Assert.Equal("Nur am PC möglich.", (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-claude","request":"{{questionId}}","choice":"accept"}""")))).Message);
        // Each agents widget shows its own agent's requests, and answers only those.
        var codex = Assert.Single((await table.RunAsync(device, "agents.requests", A("""{"widget":"w-codex"}""")))!.AsArray())!.AsObject();
        Assert.Equal("git push", codex["detail"]!.GetValue<string>());
        Assert.Equal(["accept", "decline"], codex["choices"]!.AsArray().Select(c => c!.GetValue<string>()));
        Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(device, "agents.decide", A($$"""{"widget":"w-codex","request":"{{questionId}}","choice":"decline"}""")))).Message);
        Assert.Empty(approvals.Replies);
    }

    [Fact]
    public void The_summary_is_the_one_the_pc_shows()
    {
        PendingRequest Request(string agent, string method, string payload, string connection = "conn-1", string[]? choices = null) =>
            new("k", agent, connection, "s", @"D:\Projekte\app", method, JsonNode.Parse(payload)!, choices ?? ["accept", "decline"], T0);
        JsonObject Of(PendingRequest request) => RemoteApprovals.Summary(request);
        // Codex runs a command given as a list; the file change lists its files (ten at most, the rest as a count).
        var codex = Of(Request("Codex", "item/commandExecution/requestApproval", """{"command":["git","status"],"cwd":"D:\\Projekte\\app","reason":"Prüfen"}"""));
        Assert.Equal(("command", "git status", "Prüfen", @"D:\Projekte\app"), (codex["kind"]!.GetValue<string>(), codex["detail"]!.GetValue<string>(), codex["reason"]!.GetValue<string>(), codex["where"]!.GetValue<string>()));
        var files = new JsonArray(Enumerable.Range(1, 12).Select(i => (JsonNode?)new JsonObject { ["path"] = $"src/datei{i}.ts", ["diff"] = "@@ -1 +1 @@" }).ToArray());
        var change = Of(Request("Codex", "item/fileChange/requestApproval", new JsonObject { ["grantRoot"] = "D:\\Projekte\\app", ["affectedFiles"] = files }.ToJsonString()));
        Assert.Equal("files", change["kind"]!.GetValue<string>());
        Assert.Equal(@"D:\Projekte\app", change["detail"]!.GetValue<string>());
        Assert.Equal(10, change["files"]!.AsArray().Count);
        Assert.Equal(2, change["moreFiles"]!.GetValue<int>());
        // Claude's tools as the PC names them; an unknown tool by its name.
        var write = Of(Request("Claude Code", "PermissionRequest", """{"tool_name":"Write","tool_input":{"file_path":"D:\\Projekte\\app\\neu.txt","content":"geheim"}}"""));
        Assert.Equal("write", write["kind"]!.GetValue<string>());
        Assert.Equal(@"D:\Projekte\app\neu.txt", write["detail"]!.GetValue<string>());
        // The content itself stays on the PC (its preview is the PC's).
        Assert.DoesNotContain("geheim", write.ToJsonString(), StringComparison.Ordinal);
        var tool = Of(Request("Claude Code", "PermissionRequest", """{"tool_name":"mcp__kalender__eintragen","tool_input":{"titel":"x"}}"""));
        Assert.Equal(("tool", "mcp__kalender__eintragen"), (tool["kind"]!.GetValue<string>(), tool["tool"]!.GetValue<string>()));
        Assert.Equal("fetch", Of(Request("Claude Code", "PermissionRequest", """{"tool_name":"WebFetch","tool_input":{"url":"https://example.com/"}}"""))["kind"]!.GetValue<string>());
        Assert.Equal("other", Of(Request("Codex", "mcpServer/elicitation/request", "{}", choices: ["decline", "cancel"]))["kind"]!.GetValue<string>());
        // A session started outside EmberDeck needs the second tap for tools that change something, as on the PC.
        var external = Of(Request("Claude Code", "PermissionRequest", """{"tool_name":"Bash","tool_input":{"command":"rm -r build"},"external":true}""", "external:1"));
        Assert.True(external["external"]!.GetValue<bool>());
        Assert.True(external["confirm"]!.GetValue<bool>());
        Assert.False(Of(Request("Claude Code", "PermissionRequest", """{"tool_name":"Read","tool_input":{"file_path":"a.txt"},"external":true}""", "external:1"))["confirm"]!.GetValue<bool>());
        Assert.False(Of(Request("Claude Code", "PermissionRequest", BashRequest))["confirm"]!.GetValue<bool>());
        // Long details are cut, never left out.
        var longCommand = new string('x', 3000);
        Assert.Equal(RemoteApprovals.MaxDetail, Of(Request("Claude Code", "PermissionRequest", new JsonObject { ["tool_name"] = "Bash", ["tool_input"] = new JsonObject { ["command"] = longCommand } }.ToJsonString()))["detail"]!.GetValue<string>().Length);
    }

    [Fact]
    public async Task Init_still_sends_no_notifications_the_widget_asks_for_them()
    {
        // The notifications widget asks for its list itself ("notifications.list", with the data area); "init" stays empty.
        var host = new Host();
        var init = (await host.Table().RunAsync(new Caller(RemoteTier.View, RemoteScopes.All), "init", null))!;
        Assert.Empty(init["notifications"]!.AsArray());
        Assert.Empty(init["requests"]!.AsArray());
    }
}

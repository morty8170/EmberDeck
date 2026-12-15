using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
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

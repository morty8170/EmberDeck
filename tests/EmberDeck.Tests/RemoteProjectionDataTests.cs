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

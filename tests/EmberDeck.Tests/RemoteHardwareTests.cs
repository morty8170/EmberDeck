using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The hardware detail views on a phone or tablet (0.34): the hour of history and the speed test results with the
/// data area System, starting a test with the tier "Bedienen" only (the device names nothing but the metered confirmation),
/// the top programs with both System and Windows (program names tell what someone does), and the projection of each.</summary>
public sealed class RemoteHardwareTests
{
    private const string Base = "/m/CAP";
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";

    private static readonly string[] HostNames = ReadHostNames();
    private static string[] ReadHostNames()
    {
        var source = Repository.ReadMainWindow();
        var start = source.IndexOf("private BridgeCommands Commands() => new()", StringComparison.Ordinal);
        var end = source.IndexOf("\n    };", start, StringComparison.Ordinal);
        return Regex.Matches(source[start..end], @"^\s*\{\s*""([a-z]+(?:\.[A-Za-z]+){0,2})""\s*,", RegexOptions.Multiline).Select(m => m.Groups[1].Value).ToArray();
    }

    private sealed class Caller(RemoteTier tier, RemoteScopes scopes) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Testgerät", "phone", tier, scopes, false, null, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        public readonly List<string> Leases = [];
        public readonly Dictionary<string, Func<JsonNode, object?>> Answers = [];
        public RemoteCommandTable Table()
        {
            var commands = new BridgeCommands();
            foreach (var name in HostNames)
                commands.Add(name, args => { Calls.Add((name, (JsonObject)args.DeepClone())); return Answers.TryGetValue(name, out var answer) ? answer(args) : true; });
            return RemoteCommandTable.Build(commands, () => null, new RemoteHostHooks
            {
                Snapshot = () => [], ImageBase = _ => Base, Demand = (holder, topic, on) => Leases.Add($"{holder} {topic} {on}"), Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            });
        }
    }

    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();

    [Fact]
    public async Task The_history_needs_System_takes_only_a_group_and_names_adapters_as_the_sensor_ids_do()
    {
        var host = new Host();
        host.Answers["hardware.history"] = _ => JsonNode.Parse("""
        { "now": 100, "from": 0, "times": [10, 20, 30],
          "series": {
            "cpu.load": { "unit": "%", "values": [1, null, 3], "min": 1, "avg": 2, "max": 3, "extra": "x" },
            "/gpu-nvidia/0|load": { "unit": "%", "values": [5, 6, 7], "min": 5, "avg": 6, "max": 7 },
            "/gpu-intel-integrated/PCI\\VEN_X&DEV_Y|temp": { "unit": "°C", "values": [40, 41, 42], "min": 40, "avg": 41, "max": 42 },
            "C:\\Data\\x|load": { "unit": "%", "values": [1, 1, 1], "min": 1, "avg": 1, "max": 1 },
            "cpu.secret": { "unit": "%", "values": [1, 1, 1] },
            "ram.used": { "unit": "<script>", "values": ["text", {"a":1}, 2] }
          } }
        """);
        var table = host.Table();
        Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.View, RemoteScopes.Default & ~RemoteScopes.System), "hardware.history", A("""{"group":"cpu"}""")))).Message);
        Assert.Empty(host.Calls);
        var phone = new Caller(RemoteTier.View, RemoteScopes.System);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "hardware.history", A("""{"group":"activity"}""")));
        var answer = (await table.RunAsync(phone, "hardware.history", A("""{"group":"gpu","points":99999,"path":"C:\\x"}""")))!.AsObject();
        var call = Assert.Single(host.Calls);
        Assert.Equal("""{"group":"gpu","points":360}""", call.Args.ToJsonString());
        var series = answer["series"]!.AsObject();
        Assert.Equal("""{"min":1,"avg":2,"max":3,"unit":"%","values":[1,null,3]}""", series["cpu.load"]!.ToJsonString());
        Assert.True(series.ContainsKey("/gpu-nvidia/0|load"));
        // The device path of the integrated graphics becomes a handle, as in its sensor ids; anything else stays on the PC.
        var integrated = Assert.Single(series, s => s.Key.StartsWith("/gpu-intel-integrated/", StringComparison.Ordinal)).Key;
        Assert.DoesNotContain("VEN_", integrated);
        Assert.EndsWith("|temp", integrated);
        Assert.DoesNotContain(series, s => s.Key.Contains("Data") || s.Key == "cpu.secret");
        Assert.Equal("[null,null,2]", series["ram.used"]!["values"]!.ToJsonString());
        Assert.False(series["ram.used"]!.AsObject().ContainsKey("unit"));
        Assert.Equal("[10,20,30]", answer["times"]!.ToJsonString());
    }

    [Fact]
    public async Task The_hour_of_the_frame_rate_needs_the_area_of_the_frame_rate_and_that_of_the_history()
    {
        var host = new Host();
        host.Answers["hardware.history"] = _ => JsonNode.Parse("""
        { "now": 100, "from": 0, "times": [10, 20],
          "series": { "fps.avg": { "unit": "FPS", "values": [144, null], "min": 144, "avg": 144, "max": 144 }, "fps.low": { "unit": "FPS", "values": [21, null], "min": 21, "avg": 21, "max": 21 },
                      "fps.game": { "unit": "FPS", "values": [1, 1] } } }
        """);
        var table = host.Table();
        // "fps" of the state belongs to Spiele, every history to System: one alone is not enough.
        Assert.Equal(RemoteScopes.Games, RemoteFieldPolicy.SnapshotKeys["fps"]);
        foreach (var scopes in new[] { RemoteScopes.System, RemoteScopes.Games, RemoteScopes.All & ~RemoteScopes.Games, RemoteScopes.All & ~RemoteScopes.System })
            Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.Launch, scopes), "hardware.history", A("""{"group":"fps"}""")))).Message);
        Assert.Empty(host.Calls);
        var answer = (await table.RunAsync(new Caller(RemoteTier.View, RemoteScopes.System | RemoteScopes.Games), "hardware.history", A("""{"group":"fps","points":120}""")))!;
        Assert.Equal("""{"group":"fps","points":120}""", Assert.Single(host.Calls).Args.ToJsonString());
        Assert.Equal("""{"fps.avg":{"min":144,"avg":144,"max":144,"unit":"FPS","values":[144,null]},"fps.low":{"min":21,"avg":21,"max":21,"unit":"FPS","values":[21,null]}}""", answer["series"]!.ToJsonString());
        // Should another group's answer ever carry it: still not without the area.
        var system = (await table.RunAsync(new Caller(RemoteTier.View, RemoteScopes.System), "hardware.history", A("""{"group":"cpu"}""")))!;
        Assert.Empty(system["series"]!.AsObject());
    }

    [Fact]
    public async Task Starting_a_test_needs_Bedienen_and_only_forwards_the_two_boolean_options()
    {
        var host = new Host();
        host.Answers["speedtest.start"] = _ => new { started = true, metered = false, secret = "x" };
        var table = host.Table();
        Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.View, RemoteScopes.Default), "speedtest.start", A("{}")))).Message);
        Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.View, RemoteScopes.Default), "speedtest.cancel", A("{}")))).Message);
        Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.Control, RemoteScopes.Media), "speedtest.start", A("{}")))).Message);
        Assert.Empty(host.Calls);
        var answer = await table.RunAsync(new Caller(RemoteTier.Control, RemoteScopes.System), "speedtest.start", A("""{"confirmMetered":true,"source":"pc","provider":"https://evil.example.com"}"""));
        Assert.Equal("""{"confirmMetered":true,"source":"device"}""", Assert.Single(host.Calls).Args.ToJsonString());
        Assert.Equal("""{"started":true,"metered":false}""", answer!.ToJsonString());
        await table.RunAsync(new Caller(RemoteTier.Control, RemoteScopes.System), "speedtest.start", A("""{"libreSpeed":true,"provider":"https://evil.example.com"}"""));
        Assert.Equal("""{"confirmMetered":false,"source":"device","libreSpeed":true}""", host.Calls[^1].Args.ToJsonString());
        await table.RunAsync(new Caller(RemoteTier.Control, RemoteScopes.System), "speedtest.cancel", A("{}"));
        Assert.Equal("speedtest.cancel", host.Calls[^1].Name);
    }

    [Fact]
    public async Task The_results_go_with_their_numbers_and_kind_of_connection_only()
    {
        var host = new Host();
        host.Answers["speedtest.history"] = _ => JsonNode.Parse("""
        { "provider": "Cloudflare", "path": "C:\\data",
          "results": [
            { "at": 1, "download": 100.5, "upload": 20, "ping": 12, "jitter": 1.5, "loadedPing": 30, "connection": "wlan", "provider": "Cloudflare", "adapter": "Realtek" },
            { "at": 2, "download": 90, "upload": 18, "ping": 14, "jitter": 2, "connection": "Home WiFi 5G" }
          ] }
        """);
        var answer = (await host.Table().RunAsync(new Caller(RemoteTier.View, RemoteScopes.System), "speedtest.history", A("{}")))!;
        Assert.Equal("""{"provider":"Cloudflare","results":[{"at":1,"download":100.5,"upload":20,"ping":12,"jitter":1.5,"loadedPing":30,"connection":"wlan","provider":"Cloudflare"},{"at":2,"download":90,"upload":18,"ping":14,"jitter":2}]}""",
            answer.ToJsonString());
    }

    [Fact]
    public async Task The_top_programs_need_System_and_Windows()
    {
        var host = new Host();
        var table = host.Table();
        foreach (var scopes in new[] { RemoteScopes.System, RemoteScopes.Windows, RemoteScopes.Default })
            Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteTier.View, scopes), "demand.set", A("""{"topic":"processes","enabled":true}""")))).Message);
        Assert.Empty(host.Leases);
        await table.RunAsync(new Caller(RemoteTier.View, RemoteScopes.System | RemoteScopes.Windows), "demand.set", A("""{"topic":"processes","enabled":true}"""));
        Assert.Equal(new[] { "remote:s1 processes True" }, host.Leases);
    }

    [Fact]
    public void Storage_capacity_preview_is_visible_with_system_access_and_carries_no_volume_label()
    {
        var state = JsonNode.Parse("""{"storage":{"loading":true,"drives":[{"letter":"D:","label":"Private","total":1000,"free":500,"temperature":null,"temperatureIssue":"asleep","ready":true}]}}""")!.AsObject();
        var storage = RemoteProjection.Snapshot(state, RemoteScopes.System, new RemoteHandles(), Base)["storage"]!;
        Assert.True(storage["loading"]!.GetValue<bool>());
        Assert.Equal("asleep", storage["drives"]![0]!["temperatureIssue"]!.GetValue<string>());
        Assert.Equal("", storage["drives"]![0]!["label"]!.GetValue<string>());
        Assert.Equal(500, storage["drives"]![0]!["free"]!.GetValue<int>());
        Assert.False(RemoteProjection.Snapshot(state, RemoteScopes.Media, new RemoteHandles(), Base).ContainsKey("storage"));
    }

    private static readonly JsonObject State = JsonNode.Parse("""
    {
      "processes": { "at": 5, "warming": false, "gpuError": null, "error": null, "secret": "x",
        "cpu": [ { "name": "Editor", "count": 2, "cpu": 12.5, "memory": 1000, "gpu": null, "vram": null, "path": "C:\\Tools\\editor.exe" },
                 { "name": "C:\\Tools\\other.exe", "count": 1, "cpu": 3, "memory": 10 },
                 { "name": "evil.example.com:8080", "count": 1, "cpu": 2, "memory": 10 } ],
        "memory": [], "gpu": [ { "name": "Game", "count": 1, "cpu": null, "memory": 5, "gpu": 80, "vram": 2000000000 } ] },
      "speedtest": { "running": true, "phase": "download", "progress": 0.4, "mbps": 230.5, "ping": 12, "jitter": 1, "download": null,
        "at": 9, "source": "device", "provider": "Cloudflare", "connection": "lan", "metered": false, "error": null, "adapter": "Realtek PCIe" }
    }
    """)!.AsObject();

    [Fact]
    public void The_state_sends_program_names_only_with_both_areas_and_the_speed_test_with_System()
    {
        var both = RemoteProjection.Snapshot(State, RemoteScopes.System | RemoteScopes.Windows, new RemoteHandles(), Base);
        var cpu = both["processes"]!["cpu"]!.AsArray();
        Assert.Equal("""{"count":2,"cpu":12.5,"memory":1000,"gpu":null,"vram":null,"name":"Editor"}""", Assert.Single(cpu)!.ToJsonString());
        Assert.Equal("Game", both["processes"]!["gpu"]![0]!["name"]!.GetValue<string>());
        Assert.False(both["processes"]!.AsObject().ContainsKey("secret"));
        // Windows without System, or System alone: no program names.
        Assert.Null(RemoteProjection.Snapshot(State, RemoteScopes.Windows, new RemoteHandles(), Base)["processes"]);
        Assert.False(RemoteProjection.Snapshot(State, RemoteScopes.System, new RemoteHandles(), Base).ContainsKey("processes"));
        // The speed test: its numbers and fixed words, no adapter.
        var speed = RemoteProjection.Snapshot(State, RemoteScopes.System, new RemoteHandles(), Base)["speedtest"]!.AsObject();
        Assert.Equal(new[] { "running", "progress", "mbps", "ping", "jitter", "download", "at", "metered", "phase", "source", "connection", "provider" }, speed.Select(p => p.Key).ToArray());
        Assert.False(RemoteProjection.Snapshot(State, RemoteScopes.Media, new RemoteHandles(), Base).ContainsKey("speedtest"));
        Assert.Equal(RemoteScopes.System, RemoteFieldPolicy.SnapshotKeys["speedtest"]);
        Assert.Equal(RemoteScopes.Windows, RemoteFieldPolicy.SnapshotKeys["processes"]);
    }

    [Theory]
    [InlineData("Editor", "Editor")]
    [InlineData("C:\\Tools\\editor", null)]
    [InlineData("a/b", null)]
    [InlineData("", null)]
    public void A_program_name_never_carries_a_path(string name, string? expected) => Assert.Equal(expected, RemoteProjection.ProgramName(name));
}

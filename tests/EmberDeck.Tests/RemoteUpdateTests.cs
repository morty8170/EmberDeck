using System.Diagnostics;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The EmberDeck update on a phone or tablet: which device learns of which update (RemoteUpdateOffer), that it learns
/// nothing but the version, how far it is and whether Windows asks, and that its confirmation starts exactly that update,
/// once, only with "PC-Aktionen", never while a game runs. Nothing here downloads or installs anything.</summary>
public sealed class RemoteUpdateTests : IDisposable
{
    private const string Version = "1.2.3";
    private const string Manual = """{"version":1,"layouts":{"standard":[]},"settings":{"updateMode":"manual"}}""";
    private const string Automatic = """{"version":1,"layouts":{"standard":[]},"settings":{"updateMode":"auto"}}""";
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.", Gone = "Dieses Update ist nicht mehr bereit.",
        Game = "Am PC läuft gerade ein Spiel. Bitte danach installieren.", Locked = "Der PC ist gesperrt. Bitte zuerst entsperren: Windows fragt dort einmal nach.",
        Failed = "Das Update hat nicht geklappt. Am PC ist alles wie vorher.";

    /// <summary>The PC's state with an update that is downloaded and verified, for this user.</summary>
    private static JsonObject State(string changes = "{}")
    {
        var update = JsonNode.Parse("""
            {"status":"available","current":"1.2.2","latest":"1.2.3","notes":"SECRET notes","page":"https://example.com/SECRET","error":null,
             "checkedAt":"2026-12-24T08:00:00Z","progress":null,"canInstall":true,"publishedAt":"2026-12-24T07:00:00Z","failedVersion":null,
             "deferred":null,"perUser":true,"prepared":"ready","prepareFailures":0,"installFailed":false}
            """)!.AsObject();
        var state = new JsonObject { ["time"] = "2026-12-24T08:00:01Z", ["update"] = update };
        foreach (var (key, value) in JsonNode.Parse(changes)!.AsObject())
            if (key == "game") state[key] = value?.DeepClone(); else update[key] = value?.DeepClone();
        return state;
    }

    private static string Offer(string changes, string? profile)
    {
        var offer = RemoteUpdateOffer.Of(State(changes), profile == null ? null : JsonNode.Parse(profile));
        return offer == null ? "" : $"{offer.Version} {offer.State}{(offer.Confirm ? " confirm" : "")}";
    }

    [Theory]
    // Downloaded and verified, by hand: the device may confirm it.
    [InlineData("{}", "1.2.3 ready")]
    [InlineData("""{"error":"Update-Prüfung fehlgeschlagen."}""", "1.2.3 ready")]
    [InlineData("""{"status":"checking"}""", "1.2.3 ready")]
    [InlineData("""{"failedVersion":"1.2.3"}""", "1.2.3 failed")]
    [InlineData("""{"installFailed":true,"error":"x"}""", "1.2.3 failed")]
    [InlineData("""{"failedVersion":"1.2.0"}""", "1.2.3 ready")]
    [InlineData("""{"perUser":false}""", "1.2.3 ready confirm")]
    // Under way: shown until the link ends, a game that starts now changes nothing about it.
    [InlineData("""{"status":"downloading"}""", "1.2.3 installing")]
    [InlineData("""{"status":"verifying"}""", "1.2.3 installing")]
    [InlineData("""{"status":"installing","game":{"id":"steam:1"}}""", "1.2.3 installing")]
    // Not ready, not possible, or not now.
    [InlineData("""{"prepared":null}""", "")]
    [InlineData("""{"prepared":"loading"}""", "")]
    [InlineData("""{"prepared":"failed"}""", "")]
    [InlineData("""{"canInstall":false}""", "")]
    [InlineData("""{"status":"current","latest":null}""", "")]
    [InlineData("""{"status":"error"}""", "")]
    [InlineData("""{"latest":"1.2.3-beta"}""", "")]
    [InlineData("""{"latest":7}""", "")]
    [InlineData("""{"game":{"id":"steam:1"}}""", "")]
    public void An_update_is_offered_once_it_is_ready_and_no_game_runs(string changes, string offered) => Assert.Equal(offered, Offer(changes, Manual));

    [Theory]
    // It comes by itself: nothing to confirm, also not while it installs.
    [InlineData("{}", "")]
    [InlineData("""{"status":"installing"}""", "")]
    // It does not: Windows asks at the PC, or the last attempt at this version did not work out.
    [InlineData("""{"perUser":false}""", "1.2.3 ready confirm")]
    [InlineData("""{"failedVersion":"1.2.3"}""", "1.2.3 failed")]
    [InlineData("""{"installFailed":true,"error":"x"}""", "1.2.3 failed")]
    [InlineData("""{"failedVersion":"1.2.0"}""", "")]
    [InlineData("""{"error":"Update-Prüfung fehlgeschlagen."}""", "")]
    public void An_update_that_comes_by_itself_is_offered_only_when_it_does_not(string changes, string offered)
    {
        Assert.Equal(offered, Offer(changes, Automatic));
        // The mode is "Automatisch" as long as nobody chose one.
        Assert.Equal(offered, Offer(changes, """{"settings":{}}"""));
        Assert.Equal(offered, Offer(changes, null));
    }

    [Theory]
    // The same answers as updateModeOf of the interface (autoUpdate.test.ts has this table too).
    [InlineData("""{}""", false)]
    [InlineData("""{"updateMode":"auto"}""", false)]
    [InlineData("""{"updateMode":"auto","updateCheck":false}""", false)]
    [InlineData("""{"updateCheck":true}""", false)]
    [InlineData("""{"updateMode":"manual"}""", true)]
    [InlineData("""{"updateMode":"off"}""", true)]
    [InlineData("""{"updateCheck":false}""", true)]
    public void The_mode_is_read_as_the_interface_reads_it(string settings, bool byHand) =>
        Assert.Equal(byHand, RemoteUpdateOffer.ByHand(new JsonObject { ["settings"] = JsonNode.Parse(settings) }));

    /* ---------------- what a device gets ---------------- */

    private readonly AudioSpectrum _spectrum = new(() => "speakers", () => throw new InvalidOperationException("no capture here"));
    public void Dispose() => _spectrum.Dispose();

    private static RemoteDevice Device(RemoteTier tier = RemoteTier.Control, bool pcActions = true, string id = "dev-AAAAAAAAAAAAAAAAAAAA") =>
        new(id, "Testgerät", "phone", tier, RemoteScopes.All, true, null, null, Enumerable.Repeat((byte)0x42, 32).ToArray(), DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)
        { PcActions = pcActions, PcControl = true, DiscordControl = true, AgentApprovals = true };

    [Fact]
    public async Task Only_a_device_with_the_right_learns_of_it_and_only_three_facts()
    {
        var hub = new RemoteHub(new DemandService(), _spectrum, new NetworkService(), new HaInterest(), () => JsonNode.Parse(Manual));
        var frames = new List<JsonObject>[4];
        var devices = new[] { Device(), Device(RemoteTier.Launch), Device(pcActions: false), Device(RemoteTier.View) };
        for (var i = 0; i < devices.Length; i++)
        {
            var log = frames[i] = [];
            hub.Add(new RemoteSession("s" + i, devices[i], (text, _) => { lock (log) log.Add(JsonNode.Parse(text)!.AsObject()); return Task.CompletedTask; }, _ => Task.CompletedTask));
        }
        List<JsonObject> Got(int device) { lock (frames[device]) return [.. frames[device]]; }

        hub.PublishState(State());
        hub.PublishState(State("""{"status":"verifying"}"""));
        // Pushes between two updates never carry it, nor the PC's own update state.
        hub.PublishPatch(new JsonObject { ["update"] = State()["update"]!.DeepClone(), ["updateOffer"] = "x" });
        hub.PublishState(State("""{"game":{"id":"steam:1"}}"""));
        var last = new JsonObject { ["time"] = "last", ["updateOffer"] = new JsonObject { ["version"] = "9.9.9" } };
        hub.PublishState(last);
        var watch = Stopwatch.StartNew();
        while (!Enumerable.Range(0, 4).All(i => Got(i).Any(f => f["data"]?["time"]?.ToString() == "last")) && watch.Elapsed < TimeSpan.FromSeconds(5)) await Task.Delay(5);

        foreach (var i in new[] { 0, 1 })
        {
            var offers = Got(i).Select(f => f["data"]!.AsObject()).Where(d => d.ContainsKey("updateOffer")).Select(d => d["updateOffer"]?.ToJsonString()).ToList();
            Assert.Equal(["""{"version":"1.2.3","state":"ready","confirm":false}""", """{"version":"1.2.3","state":"installing","confirm":false}""", null], offers);
        }
        foreach (var i in new[] { 2, 3 }) Assert.DoesNotContain(Got(i), f => f.ToJsonString().Contains("updateOffer", StringComparison.Ordinal));
        foreach (var i in Enumerable.Range(0, 4))
        {
            var all = string.Join("\n", Got(i).Select(f => f.ToJsonString()));
            Assert.DoesNotContain("SECRET", all, StringComparison.Ordinal);
            Assert.DoesNotContain("\"update\"", all, StringComparison.Ordinal);
            // The PC's own state never names an offer: one in there goes nowhere.
            Assert.DoesNotContain("9.9.9", all, StringComparison.Ordinal);
        }
        hub.RemoveAll();
    }

    /* ---------------- confirming it ---------------- */

    private sealed class Caller(RemoteDevice device, string session = "s1") : IRemoteCaller
    {
        public string SessionId => session;
        public RemoteDevice Device => device;
        public RemoteTier Tier => device.Tier;
        public RemoteScopes Scopes => device.Scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    private JsonObject _state = State();
    private string _profile = Manual;
    private SessionPresence _presence = SessionPresence.Unlocked;
    private readonly List<string> _calls = [];
    private readonly List<string> _trail = [];
    private Func<Task<object>> _install = () => Task.FromResult<object>(new JsonObject { ["status"] = "installing", ["notes"] = "SECRET", ["latest"] = Version });

    private RemoteCommandTable Table()
    {
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names)
            host.Add(name, async args =>
            {
                _calls.Add(name + " " + args.ToJsonString());
                return name == "update.install" ? await _install() : true;
            });
        var trail = new RemoteTrail((area, text) => _trail.Add($"{area} {text} after {_calls.Count}"));
        return RemoteCommandTable.Build(host, () => JsonNode.Parse(_profile), new RemoteHostHooks
        {
            Snapshot = () => _state, ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            SessionLocked = () => _presence != SessionPresence.Unlocked, Session = () => _presence, PcAction = trail.PcAction,
        });
    }

    private static Task<JsonNode?> Confirm(RemoteCommandTable table, IRemoteCaller caller, string args = """{"version":"1.2.3"}""") =>
        table.RunAsync(caller, "update.install", JsonNode.Parse(args));

    private async Task Refused(string message, IRemoteCaller? caller = null, string args = """{"version":"1.2.3"}""")
    {
        Assert.Equal(message, (await Assert.ThrowsAsync<RemoteRefused>(() => Confirm(Table(), caller ?? new Caller(Device()), args))).Message);
        Assert.Empty(_calls);
        Assert.Empty(_trail);
    }

    [Fact]
    public async Task Confirming_starts_exactly_the_offered_update_and_leaves_one_line()
    {
        // The device's own values are never passed on, only the version it was shown, and that one is the PC's.
        var answer = await Confirm(Table(), new Caller(Device()), """{"version":"1.2.3","automatic":false,"url":"https://example.com/x.exe"}""");
        Assert.Equal(["""update.install {"automatic":true,"version":"1.2.3"}"""], _calls);
        // Written before the start: the PC restarts EmberDeck right after.
        Assert.Equal(["remote-pc-action device dev-AAAA: update after 0"], _trail);
        Assert.Equal("""{"status":"installing"}""", answer!.ToJsonString());
    }

    [Fact]
    public async Task It_needs_the_right_the_offered_version_and_a_pc_without_a_game()
    {
        await Refused(NotGranted, new Caller(Device(pcActions: false)));
        await Refused(NotGranted, new Caller(Device(RemoteTier.View)));
        await Refused(NotGranted, new Caller(Device(RemoteTier.Launch, pcActions: false)));
        await Refused(Gone, args: """{"version":"1.2.4"}""");
        await Refused(Gone, args: """{"version":""}""");
        foreach (var args in new[] { "{}", """{"version":null}""", """{"version":5}""" })
            await Assert.ThrowsAsync<InvalidDataException>(() => Confirm(Table(), new Caller(Device()), args));
        foreach (var gone in new[] { """{"prepared":"loading"}""", """{"canInstall":false}""", """{"status":"current","latest":null}""", """{"latest":"1.2.4"}""" })
        {
            _state = State(gone);
            await Refused(Gone);
        }
        _state = State("""{"game":{"id":"steam:1"}}""");
        await Refused(Game);
        // An update that comes by itself was never offered to a device.
        _state = State();
        _profile = Automatic;
        await Refused(Gone);
    }

    [Theory]
    [InlineData(SessionPresence.LockedHere)]
    [InlineData(SessionPresence.Away)]
    public async Task While_windows_is_locked_only_an_update_without_windows_question_installs(SessionPresence presence)
    {
        _presence = presence;
        _state = State("""{"perUser":false}""");
        await Refused(Locked);
        // For this user alone updates install then by themselves too.
        _state = State();
        await Confirm(Table(), new Caller(Device()));
        Assert.Single(_calls);
    }

    [Fact]
    public async Task Two_taps_and_two_devices_start_it_once_and_learn_the_same()
    {
        var gate = new TaskCompletionSource<object>();
        _install = () => gate.Task;
        var table = Table();
        var phone = new Caller(Device());
        var tablet = new Caller(Device(id: "dev-BBBBBBBBBBBBBBBBBBBB"), "s2");
        Task<JsonNode?>[] taps = [Confirm(table, phone), Confirm(table, phone), Confirm(table, tablet)];
        // Another version meanwhile is refused as ever.
        Assert.Equal(Gone, (await Assert.ThrowsAsync<RemoteRefused>(() => Confirm(table, tablet, """{"version":"1.2.4"}"""))).Message);
        gate.SetResult(new JsonObject { ["status"] = "installing" });
        foreach (var answer in await Task.WhenAll(taps)) Assert.Equal("""{"status":"installing"}""", answer!.ToJsonString());
        Assert.Single(_calls);
        Assert.Single(_trail);

        // Under way in the PC's state (started there, or by a device before): no second start and no error.
        _state = State("""{"status":"installing"}""");
        await Confirm(table, tablet);
        _profile = Automatic;
        await Confirm(table, tablet);
        Assert.Single(_calls);

        // A failed start fails for everyone who waited, and can be tried once more.
        (_state, _profile) = (State(), Manual);
        gate = new TaskCompletionSource<object>();
        taps = [Confirm(table, phone), Confirm(table, tablet)];
        gate.SetResult(new JsonObject { ["status"] = "available", ["error"] = "Die Datei SECRET ist unerwartet groß." });
        foreach (var tap in taps) Assert.Equal(Failed, (await Assert.ThrowsAsync<RemoteRefused>(() => tap)).Message);
        gate = new TaskCompletionSource<object>();
        gate.SetResult(new JsonObject { ["status"] = "installing" });
        await Confirm(table, phone);
        Assert.Equal(3, _calls.Count);
    }

    [Fact]
    public async Task A_game_that_starts_during_the_last_check_wins()
    {
        _install = () => Task.FromResult<object>(new JsonObject { ["status"] = "available", ["deferred"] = "game" });
        Assert.Equal(Game, (await Assert.ThrowsAsync<RemoteRefused>(() => Confirm(Table(), new Caller(Device())))).Message);
    }

    [Fact]
    public async Task The_first_state_a_device_reads_has_it_too()
    {
        async Task<JsonNode?> First(RemoteDevice device) => (await Table().RunAsync(new Caller(device), "init", null))!["snapshot"]!["updateOffer"];
        Assert.Equal("""{"version":"1.2.3","state":"ready","confirm":false}""", (await First(Device()))!.ToJsonString());
        Assert.Null(await First(Device(pcActions: false)));
        Assert.Null(await First(Device(RemoteTier.View)));
    }

    [Fact]
    public async Task Everything_else_about_updates_stays_on_the_pc()
    {
        foreach (var never in new[] { "update.check", "update.page", "update.prepare", "update.mode" })
            Assert.Equal("Nur am PC möglich.", (await Assert.ThrowsAsync<RemoteRefused>(() => Table().RunAsync(new Caller(Device(RemoteTier.Launch)), never, JsonNode.Parse("{}")))).Message);
        Assert.Equal(["update.install"], RemoteCommandTable.Names.Where(n => n.StartsWith("update.", StringComparison.Ordinal)));
    }
}

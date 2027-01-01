using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>Captures from a phone or tablet (RemoteCommands.Capture.cs, threat model T44): only the keys of a card on its own dashboard,
/// only with "PC-Steuerung", never while the PC is locked, so many an hour; back goes whether it worked and nothing else.</summary>
public sealed class RemoteCommandsCaptureTests
{
    private const string Left = "0123456789abcdef", Gone = "00000000000000aa";
    private const string ProfileJson = $$"""
        { "version": 1, "layouts": { "standard": [ { "id": "p", "name": "Start", "widgets": [
          { "id": "w-cap", "kind": "capture", "x": 0, "y": 0, "w": 6, "h": 3, "config": { "captureKeys": ["clip:60", "screen:{{Gone}}", "screen:main", "area", "screen:{{Left}}"] } },
          { "id": "w-usual", "kind": "capture", "x": 0, "y": 3, "w": 6, "h": 3, "config": {} },
          { "id": "w-own", "kind": "capture", "x": 0, "y": 9, "w": 6, "h": 3, "config": { "captureKeys": ["clip:45", "clip:299"] } },
          { "id": "w-area", "kind": "capture", "x": 6, "y": 3, "w": 6, "h": 3, "config": { "captureKeys": ["area"] } },
          { "id": "w-hidden", "kind": "capture", "x": 6, "y": 0, "w": 6, "h": 3, "config": {} },
          { "id": "w-tiles", "kind": "shortcuts", "x": 3, "y": 6, "w": 3, "h": 2, "config": {} },
          { "id": "w-clock", "kind": "clock", "x": 0, "y": 6, "w": 3, "h": 2, "config": {} } ] } ] },
          "deviceLayouts": [ { "id": "auto-1", "name": "Handy", "form": "phone", "mode": "auto", "hidden": ["w-hidden"] } ],
          "shortcuts": [ { "id": "s-shot", "label": "Bild", "type": "capture", "target": "screenshot" }, { "id": "s-clip", "label": "Clip", "type": "capture", "target": "replay" } ],
          "settings": { "language": "de" } }
        """;

    private sealed class Caller(RemoteTier tier = RemoteTier.Launch, bool pcControl = true, RemoteScopes scopes = RemoteScopes.Default, string device = "d1") : IRemoteCaller
    {
        public string SessionId => "s-" + device;
        public RemoteDevice Device { get; } = new(device, "Demo-Pixel", "phone", tier, scopes, false, "auto-1", null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch) { PcControl = pcControl };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
        public bool Gone => false;
    }

    private readonly List<string> _taken = [], _told = [], _ran = [], _clips = [], _keys = [];
    private JsonObject _answer = new() { ["ok"] = true };
    private bool _locked;
    private DateTimeOffset _now = new(2026, 12, 29, 12, 0, 0, TimeSpan.Zero);
    private readonly RemoteCommandTable _table;
    private CaptureReplay _replay = new(CaptureMode.Always, true, ReplayState.Running, null, 1000, null, 60, CapturePlace.Right, 2, 300);

    public RemoteCommandsCaptureTests()
    {
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => throw new InvalidOperationException("the PC's own command"));
        _table = RemoteCommandTable.Build(host, () => JsonNode.Parse(ProfileJson), new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            SessionLocked = () => _locked, Session = () => _locked ? SessionPresence.LockedHere : SessionPresence.Unlocked,
            Captures = State,
            Capture = key => { _taken.Add(key); return Task.FromResult((JsonObject)_answer.DeepClone()); },
            ClipKeyUsed = device => _keys.Add(device.Id),
            Clips = (mode, device) => { _clips.Add($"{mode} {device.Id} {device.Name}"); return Task.FromResult((JsonObject)_answer.DeepClone()); },
            PcControl = (caller, what) => _told.Add($"{caller.Device.Id} {what} {_taken.Count}"),
            Question = _ => null,
            RunSaved = (_, entry, _) => { _ran.Add((string)entry["target"]!); return Task.CompletedTask; },
        });
        _table.Clock = () => _now;
    }

    private JsonObject State() => JsonSerializer.SerializeToNode(new CaptureState(CaptureAbility.Ok, CaptureAbility.Ok,
        [new(@"\\?\DISPLAY#AAA1111#1", CapturePlace.Left, 1, Left, false), new(@"\\?\DISPLAY#BBB2222#2", CapturePlace.Middle, 2, null, true, Primary: true), new(@"\\?\DISPLAY#CCC3333#3", CapturePlace.Right, 3, "00000000000000bb", false, Deck: true)],
        [Gone], _replay, Game: true, new CaptureBusy(CaptureKind.Shot, "screen:main", 5, new string('a', 32)), new CaptureResult("screen:main", 5, new string('b', 32), true),
        new CaptureWaiting(CaptureKind.Clip, "clip:30", 9, CaptureError.Full, 1), new CaptureItem(new string('c', 32), CaptureKind.Shot, 5, 10, 10, 99, null, false, true, false), 1, 7), JsonOptions.Default)!.AsObject();

    private Task<JsonNode?> Run(IRemoteCaller caller, string method, object args) => _table.RunAsync(caller, method, JsonSerializer.SerializeToNode(args));
    private async Task<string> Refused(IRemoteCaller caller, string method, object args) => (await Assert.ThrowsAsync<RemoteRefused>(() => Run(caller, method, args))).Message;
    private void Later(double seconds) => _now += TimeSpan.FromSeconds(seconds);
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";

    [Fact]
    public async Task A_device_learns_how_its_own_keys_stand_and_nothing_else()
    {
        var read = (await Run(new Caller(), "capture.read", new { widget = "w-cap" }))!;
        Assert.Equal($$$"""
            {"now":{{{_now.ToUnixTimeMilliseconds()}}},"screens":{"screen:{{{Left}}}":{"place":"left","number":1},"screen:main":{"place":"middle","number":2},"screen:{{{Gone}}}":{"missing":true}},"shots":"ok","clips":"ok","replay":{"state":"running","holds":60,"since":1000,"place":"right","number":2},"locked":false}
            """, read.ToJsonString());
        // One that nobody set up has the usual keys; the screen of the deck is none of this card's.
        Assert.Equal(["screen:main"], (await Run(new Caller(), "capture.read", new { widget = "w-usual" }))!["screens"]!.AsObject().Select(s => s.Key));
        _locked = true;
        Assert.True((bool)(await Run(new Caller(), "capture.read", new { widget = "w-cap" }))!["locked"]!);
        Assert.Empty(_told); // looking leaves no line
    }

    [Fact]
    public async Task Whether_a_game_runs_stays_at_the_pc_without_the_data_area_games()
    {
        async Task<string> Replay(RemoteScopes scopes = RemoteScopes.Default, bool asked = true)
        {
            _replay = _replay with { Asked = asked };
            var read = (await Run(new Caller(scopes: scopes), "capture.read", new { widget = "w-cap" }))!["replay"]!.ToJsonString();
            _replay = _replay with { Asked = true };
            return read;
        }
        _replay = _replay with { Mode = CaptureMode.Games, State = ReplayState.Waiting, Since = null };
        Assert.Equal("""{"state":"waiting","holds":60}""", await Replay());
        Assert.Equal("""{"state":"paused","holds":60}""", await Replay(RemoteScopes.Default & ~RemoteScopes.Games));
        // Of the reasons only those that say nothing about what somebody does at the PC.
        foreach (var reason in Enum.GetValues<ReplayReason>())
        {
            _replay = _replay with { State = ReplayState.Paused, Reason = reason };
            Assert.Equal(reason switch { ReplayReason.Battery => """{"state":"paused","holds":60,"reason":"battery"}""", ReplayReason.NoScreen => """{"state":"paused","holds":60,"reason":"noScreen"}""",
                ReplayReason.Crashed => """{"state":"off","holds":60,"reason":"crashed","asked":true}""", _ => """{"state":"paused","holds":60}""" }, await Replay());
        }
        _replay = _replay with { Mode = CaptureMode.Off, State = ReplayState.Off, Reason = null };
        // Whether the person at the PC has ever said yes: a device may switch them on again then, else it can only ask.
        Assert.Equal("""{"state":"off","holds":60,"asked":true}""", await Replay());
        Assert.Equal("""{"state":"off","holds":60,"asked":false}""", await Replay(asked: false));
        _replay = _replay with { Mode = CaptureMode.Always };
        Assert.Equal("""{"state":"starting","holds":60}""", await Replay()); // the PC has not counted the keys yet
        // On, but nothing on this PC needs seconds, so none are kept and none will be: for this key they are off, and a tap switches them on.
        _replay = _replay with { Holds = 0 };
        Assert.Equal("""{"state":"off","holds":0,"asked":true}""", await Replay());
    }

    [Fact]
    public async Task A_tap_takes_what_the_key_of_its_card_says_and_leaves_one_line_before()
    {
        var phone = new Caller();
        Assert.Equal("""{"ok":true}""", (await Run(phone, "capture.shot", new { widget = "w-cap", key = "screen:" + Left }))!.ToJsonString());
        Later(1);
        _answer = new() { ["ok"] = true, ["seconds"] = 59.6 };
        Assert.Equal("""{"ok":true,"seconds":59.6}""", (await Run(phone, "capture.clip", new { widget = "w-cap", seconds = 60 }))!.ToJsonString());
        Assert.Equal(["screen:" + Left, "clip:60"], _taken);
        Assert.Equal(["d1 screenshot 0", "d1 clip 1"], _told);
    }

    /// <summary>A length of the person's own is a key like the others; one the card does not have stays refused.</summary>
    [Fact]
    public async Task A_length_of_ones_own_is_a_key_like_the_others()
    {
        var phone = new Caller();
        foreach (var seconds in new[] { 45, 299 }) { Assert.True((bool)(await Run(phone, "capture.clip", new { widget = "w-own", seconds }))!["ok"]!); Later(1); }
        foreach (var seconds in new[] { 44, 46, 30, 4500 }) Assert.Equal(NotGranted, await Refused(phone, "capture.clip", new { widget = "w-own", seconds }));
        Assert.Equal(["clip:45", "clip:299"], _taken);
    }

    [Fact]
    public async Task Nothing_else_can_be_captured()
    {
        var phone = new Caller();
        foreach (var args in new object[]
        {
            new { widget = "w-cap", key = "screen:00000000000000bb" }, new { widget = "w-usual", key = "screen:" + Left }, new { widget = "w-area", key = "screen:main" },
            new { widget = "w-hidden", key = "screen:main" }, new { widget = "w-clock", key = "screen:main" }, new { widget = "w-none", key = "screen:main" }, new { key = "screen:main" },
        }) Assert.Equal(NotGranted, await Refused(phone, "capture.shot", args));
        foreach (var key in new[] { "area", "clip:60", "", @"C:\x" }) await Assert.ThrowsAsync<InvalidDataException>(() => Run(phone, "capture.shot", new { widget = "w-cap", key }));
        foreach (var seconds in new[] { 30, 0, -60, 3600 }) Assert.Equal(NotGranted, await Refused(phone, "capture.clip", new { widget = "w-cap", seconds }));
        // Without the right, or with it on a device that may only look.
        foreach (var caller in new[] { new Caller(pcControl: false), new Caller(RemoteTier.View) })
        {
            Assert.Equal(NotGranted, await Refused(caller, "capture.shot", new { widget = "w-cap", key = "screen:main" }));
            Assert.Equal(NotGranted, await Refused(caller, "capture.clip", new { widget = "w-cap", seconds = 60 }));
            Assert.Equal(NotGranted, await Refused(caller, "capture.read", new { widget = "w-cap" }));
        }
        // An area, the list, the settings: only at the PC, whatever the device's rights.
        foreach (var method in new[] { "capture.notNow", "capture.area", "capture.cancel", "capture.list", "capture.open", "capture.copy", "capture.delete", "capture.retry", "capture.discard", "capture.settings", "capture.configure", "capture.folder" })
            Assert.Equal("Nur am PC möglich.", await Refused(phone, method, new { }));
        _locked = true;
        Assert.Equal("Der PC ist gesperrt.", await Refused(phone, "capture.shot", new { widget = "w-cap", key = "screen:main" }));
        Assert.Equal((0, 0), (_taken.Count, _told.Count));
        // None of these used up the second of a real tap.
        _locked = false;
        Assert.True((bool)(await Run(phone, "capture.shot", new { widget = "w-cap", key = "screen:main" }))!["ok"]!);
    }

    [Fact]
    public async Task A_device_switches_the_last_seconds_and_asks_at_the_pc_with_one_line_before_each()
    {
        var phone = new Caller();
        foreach (var mode in new[] { "ask", "last", "off" }) { Assert.Equal("""{"ok":true}""", (await Run(phone, "capture.replay", new { widget = "w-cap", mode }))!.ToJsonString()); Later(1); }
        Assert.Equal(["ask d1 Demo-Pixel", "last d1 Demo-Pixel", "off d1 Demo-Pixel"], _clips);
        Assert.Equal(["d1 clips ask 0", "d1 clips on 0", "d1 clips off 0"], _told);
        // They are off already: nothing to do, and nothing for the log.
        _replay = _replay with { Mode = CaptureMode.Off, State = ReplayState.Off };
        Assert.Equal("""{"ok":true}""", (await Run(phone, "capture.replay", new { widget = "w-cap", mode = "off" }))!.ToJsonString());
        Assert.Equal((3, 3), (_clips.Count, _told.Count));
    }

    /// <summary>The Gaming page of a device stands in no profile, so the PC cannot count its key as it counts a card's: whoever switches clips on
    /// with it, asks for them there or saves one says that seconds are needed for it.</summary>
    [Fact]
    public async Task The_clip_key_of_the_gaming_page_tells_the_pc_that_it_needs_seconds()
    {
        var phone = new Caller();
        async Task<int> After(string method, object args) { Later(1); await Run(phone, method, args); return _keys.Count; }
        Assert.Equal(1, await After("capture.replay", new { widget = "view-capture", mode = "last" }));
        Assert.Equal(2, await After("capture.replay", new { widget = "view-capture", mode = "ask" }));
        // Clips are on for a card of 15 seconds at the PC: the first tap saves what there is, and from then on there are 30.
        Assert.Equal(3, await After("capture.clip", new { widget = "view-capture", seconds = 30 }));
        Assert.Equal(["d1", "d1", "d1"], _keys);
        // Looking, a screenshot and switching off need none, and a card is counted where it stands.
        await After("capture.read", new { widget = "view-capture" });
        await After("capture.shot", new { widget = "view-capture", key = "screen:main" });
        await After("capture.replay", new { widget = "view-capture", mode = "off" });
        await After("capture.replay", new { widget = "w-cap", mode = "last" });
        Assert.Equal(3, await After("capture.clip", new { widget = "w-cap", seconds = 60 }));
        // Nothing came of it: never allowed at the PC, nobody there who could see the question, nothing to save.
        _answer = new() { ["ok"] = false, ["error"] = "never" };
        await After("capture.replay", new { widget = "view-capture", mode = "last" });
        await After("capture.replay", new { widget = "view-capture", mode = "ask" });
        Assert.Equal(3, await After("capture.clip", new { widget = "view-capture", seconds = 30 }));
    }

    [Fact]
    public void A_device_has_that_key_with_the_right_and_while_it_can_open_the_page()
    {
        static RemoteDevice Device(RemoteTier tier = RemoteTier.Control, bool pcControl = true, string? layout = null) =>
            new("d1", "Demo-Pixel", "phone", tier, RemoteScopes.None, false, layout, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch) { PcControl = pcControl };
        var profile = JsonNode.Parse("""{ "deviceLayouts": [ { "id": "on", "mode": "auto" }, { "id": "off", "mode": "auto", "autoViews": false } ] }""");
        Assert.All(new[] { Device(), Device(RemoteTier.Launch), Device(layout: "on"), Device(layout: "gone") }, device => Assert.True(RemoteCommandTable.HasGamingClip(device, profile)));
        Assert.All(new[] { Device(pcControl: false), Device(RemoteTier.View), Device((RemoteTier)9), Device(layout: "off") }, device => Assert.False(RemoteCommandTable.HasGamingClip(device, profile)));
    }

    [Fact]
    public async Task Nothing_but_on_off_and_asking_can_be_switched_and_only_from_a_card_with_clips()
    {
        var phone = new Caller();
        // Which way they are kept, and everything else about them, is chosen at the PC.
        foreach (var mode in new[] { "always", "games", "", "Last", "on" }) await Assert.ThrowsAsync<InvalidDataException>(() => Run(phone, "capture.replay", new { widget = "w-cap", mode }));
        await Assert.ThrowsAsync<InvalidDataException>(() => Run(phone, "capture.replay", new { widget = "w-cap" }));
        foreach (var args in new object[] { new { widget = "w-area", mode = "last" }, new { widget = "w-hidden", mode = "last" }, new { widget = "w-clock", mode = "last" }, new { widget = "w-none", mode = "last" }, new { mode = "last" } })
            Assert.Equal(NotGranted, await Refused(phone, "capture.replay", args));
        foreach (var caller in new[] { new Caller(pcControl: false), new Caller(RemoteTier.View) }) Assert.Equal(NotGranted, await Refused(caller, "capture.replay", new { widget = "w-cap", mode = "off" }));
        _locked = true;
        foreach (var mode in new[] { "ask", "last", "off" }) Assert.Equal("Der PC ist gesperrt.", await Refused(phone, "capture.replay", new { widget = "w-cap", mode }));
        Assert.Equal((0, 0), (_clips.Count, _told.Count));
    }

    [Fact]
    public async Task Switching_on_and_asking_count_like_clips_and_switching_off_always_goes()
    {
        async Task<string> Clips(string mode) => (await Run(new Caller(), "capture.replay", new { widget = "w-cap", mode }))!.ToJsonString();
        Assert.Equal("""{"ok":true}""", await Clips("last"));
        Assert.Equal("""{"ok":false,"error":"tooFast"}""", await Clips("ask"));
        Assert.Equal("""{"ok":false,"error":"tooFast"}""", (await Run(new Caller(), "capture.clip", new { widget = "w-cap", seconds = 60 }))!.ToJsonString());
        for (var i = 1; i < CaptureAllowance.ClipsPerHour; i++) { Later(1); Assert.Equal("""{"ok":true}""", await Clips(i % 2 == 0 ? "last" : "ask")); }
        Later(1);
        var told = _told.Count;
        foreach (var mode in new[] { "last", "ask" }) { Assert.Equal("""{"ok":false,"error":"often"}""", await Clips(mode)); Later(1); }
        Assert.Equal(told, _told.Count);
        Assert.Equal("""{"ok":true}""", await Clips("off"));
    }

    [Fact]
    public async Task One_a_second_and_so_many_an_hour_for_every_device_of_its_own()
    {
        async Task<string> Shot(string device = "d1") => (await Run(new Caller(device: device), "capture.shot", new { widget = "w-cap", key = "screen:main" }))!.ToJsonString();
        async Task<string> Clip() => (await Run(new Caller(), "capture.clip", new { widget = "w-cap", seconds = 60 }))!.ToJsonString();
        Assert.Equal("""{"ok":true}""", await Shot());
        Later(.9);
        Assert.Equal("""{"ok":false,"error":"tooFast"}""", await Shot());
        Assert.Equal("""{"ok":false,"error":"tooFast"}""", await Clip());
        Assert.Equal("""{"ok":true}""", await Shot("d2"));
        for (var i = 1; i < CaptureAllowance.ShotsPerHour; i++) { Later(1); Assert.Equal("""{"ok":true}""", await Shot()); }
        Later(1);
        var (taken, told) = (_taken.Count, _told.Count);
        Assert.Equal("""{"ok":false,"error":"often"}""", await Shot());
        Assert.Equal((taken, told), (_taken.Count, _told.Count)); // no picture, and no line in the log either
        // Clips count for themselves.
        for (var i = 0; i < CaptureAllowance.ClipsPerHour; i++) { Later(1); Assert.Equal("""{"ok":true}""", await Clip()); }
        Later(1);
        Assert.Equal("""{"ok":false,"error":"often"}""", await Clip());
        Assert.Equal("""{"ok":true}""", await Shot("d2"));
        Later(3600);
        Assert.Equal("""{"ok":true}""", await Clip());
        // A clock that was set back locks nobody out.
        _now -= TimeSpan.FromDays(1);
        Assert.Equal("""{"ok":true}""", await Shot());
    }

    [Theory] [InlineData("notReady", false)] [InlineData("tooFast", false)] [InlineData("failed", false)] [InlineData("unsaved", true)] [InlineData("slow", true)]
    public async Task What_was_not_taken_does_not_count(string error, bool counts)
    {
        _answer = CaptureForDevices.No(error);
        for (var i = 0; i < CaptureAllowance.ClipsPerHour; i++) { await Run(new Caller(), "capture.clip", new { widget = "w-cap", seconds = 60 }); Later(1); }
        _answer = new() { ["ok"] = true };
        Assert.Equal(!counts, (bool)(await Run(new Caller(), "capture.clip", new { widget = "w-cap", seconds = 60 }))!["ok"]!);
    }

    [Fact]
    public async Task A_shortcut_that_captures_counts_with_the_keys_and_is_no_way_around_them()
    {
        var phone = new Caller();
        for (var i = 0; i < CaptureAllowance.ClipsPerHour; i++) { await Run(phone, "shortcut.start", new { id = "s-clip" }); Later(1); }
        Assert.Equal(RemoteCommandTable.TooManyCaptures, await Refused(phone, "shortcut.start", new { id = "s-clip" }));
        Assert.Equal((CaptureAllowance.ClipsPerHour, CaptureAllowance.ClipsPerHour), (_ran.Count, _told.Count));
        Later(1);
        Assert.Equal("often", (string?)(await Run(phone, "capture.clip", new { widget = "w-cap", seconds = 60 }))!["error"]);
        Later(1);
        await Run(phone, "shortcut.start", new { id = "s-shot" });
        Assert.Equal(RemoteCommandTable.CapturesTooFast, await Refused(phone, "shortcut.start", new { id = "s-shot" }));
        Assert.Equal(NotGranted, await Refused(new Caller(pcControl: false, device: "d3"), "shortcut.start", new { id = "s-shot" }));
    }
}

/// <summary>A device's tap in the real service, with fakes for the screen and the drive.</summary>
public sealed class CaptureForDevicesTests : IAsyncLifetime
{
    private readonly CaptureFolders _folders = new();
    private readonly FakeShell _shell = new();
    private readonly FakeEngine _engine = new();
    private readonly FakeClock _clock = new();
    private readonly CaptureLibrary _library;
    private readonly CaptureConfig _config;
    private readonly CaptureService _service;
    private long _free = 1L << 40;

    public CaptureForDevicesTests()
    {
        _library = new CaptureLibrary(_shell, _folders.Data, _ => true);
        var world = new CaptureWorld(() => SessionPresence.Unlocked, false, () => null, () => false, 32L << 30);
        world.Screens([new MonitorInfo(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 800, 400)]);
        _config = new CaptureConfig(Path.Combine(_folders.Data, "capture.json"));
        _service = new(_engine, _config, new CaptureFiles(_ => _free, _ => _folders.Pictures, () => []), _library, _shell, world, _clock, hasKey: (id, _) => _paired.TryGetValue(id, out var has) ? has : false);
    }
    /// <summary>The paired devices, and whether they have the key of the Gaming page (null: nobody can say right now).</summary>
    private readonly Dictionary<string, bool?> _paired = new() { ["phone-01"] = true, ["tablet-1"] = true };
    public Task InitializeAsync() => Task.CompletedTask;
    public async Task DisposeAsync() { await _service.DisposeAsync(); _folders.Dispose(); }
    private async Task<string> Take(string key = "screen:main") => (await CaptureForDevices.TakeAsync(_service, key, _clock)).ToJsonString();

    [Fact]
    public async Task The_answer_comes_once_the_file_exists_and_the_clipboard_stays()
    {
        Assert.Equal("""{"ok":true}""", await Take());
        Assert.Equal((1, 0), (_library.Count, _shell.Did.Count(did => did == "picture")));
        Assert.Equal("""{"ok":false,"error":"notReady"}""", await Take("clip:30")); // off: a device switches nothing on
        Assert.Equal("""{"ok":false,"error":"failed"}""", await Take("screen:00000000000000aa"));
    }

    /// <summary>A device only ever goes back to what the person at the PC has said yes to. The first yes, one after a crash, and everything about
    /// screen, sound, folder and quality stay theirs.</summary>
    [Fact]
    public void A_device_switches_on_only_what_the_person_at_the_pc_has_allowed()
    {
        string Switch(bool on) => CaptureForDevices.Switch(_service, on).ToJsonString();
        const string ok = """{"ok":true}""", never = """{"ok":false,"error":"never"}""";
        Assert.Equal(never, Switch(true));
        Assert.Equal((CaptureMode.Off, false), (_config.Current.Mode, _config.Current.Asked)); // not even noted as a yes
        Assert.Equal(ok, Switch(false));
        _config.Update(c => c with { Quality = CaptureQuality.Full, Sound = false, ClipFolder = _folders.Pictures });
        foreach (var chosen in new[] { CaptureMode.Games, CaptureMode.Always })
        {
            _service.SetMode(chosen);
            var before = _config.Current;
            Assert.Equal(ok, Switch(false));
            Assert.Equal(CaptureMode.Off, _config.Current.Mode);
            Assert.Equal(ok, Switch(true));
            Assert.Equal(before.ToString(), _config.Current.ToString());
        }
        // Another profile took the yes back.
        _config.Update(c => c with { Mode = CaptureMode.Off, Asked = false });
        Assert.Equal(never, Switch(true));
        // The last start took EmberDeck down: nobody does that to the PC from afar.
        _config.Update(c => c with { Asked = true, Crashed = true });
        Assert.Equal(never, Switch(true));
        Assert.Equal((CaptureMode.Off, true), (_config.Current.Mode, _config.Current.Crashed));
    }

    private static JsonNode Keys(string? key = null) => JsonNode.Parse($$"""{ "layouts": { "a": [ { "widgets": [ { "kind": "capture", "config": { "captureKeys": ["{{key ?? "screen:main"}}"] } } ] } ] } }""")!;
    private (string? State, int Holds, int Started) Now => ((string?)_service.State()["replay"]!["state"], (int)_service.State()["replay"]!["holds"]!, _engine.Replays.Count);

    /// <summary>No card, button or shortcut of this PC saves clips, only the Gaming page of a phone has a key for them. Switched on from there,
    /// they were on and nothing was ever kept: the key said "Startet …" for good.</summary>
    [Fact]
    public async Task Clips_switched_on_from_the_gaming_page_of_a_phone_begin()
    {
        _service.ProfileChanged(Keys());
        // The PC has allowed them once; now they are off.
        _service.SetMode(CaptureMode.Always); _service.SetMode(CaptureMode.Off);
        Assert.True((bool)CaptureForDevices.Switch(_service, true)["ok"]!);
        Assert.Equal(("off", 0, 0), Now);
        // As long as nobody has said that the page needs them, its key is off and not "starting".
        Assert.Equal("""{"state":"off","holds":0,"asked":true}""", CaptureForDevices.Read(_service.State(), ["clip:30"], true, false, 0)["replay"]!.ToJsonString());
        _service.PhoneKey("phone-01", used: true, Keys());
        await Until(() => Now == ("running", 30, 1));
        Assert.StartsWith("""{"ok":true""", await Take("clip:30"), StringComparison.Ordinal);
        // Also after a restart, and saved profiles change nothing about it.
        Assert.Equal(["phone-01"], new CaptureConfig(Path.Combine(_folders.Data, "capture.json")).Current.ClipDevices);
        _service.ProfileChanged(Keys());
        Assert.Equal(("running", 30, 1), Now);
    }

    [Fact]
    public async Task Nothing_is_kept_for_a_phone_without_the_yes_at_the_pc()
    {
        _service.PhoneKey("phone-01", used: true, Keys());
        Assert.Equal(("off", 30, 0), Now);
        Assert.Equal((CaptureMode.Off, false), (_config.Current.Mode, _config.Current.Asked));
        // The yes comes at the PC, whichever way: then there are the seconds the phone asked for.
        _service.SetMode(CaptureMode.Always);
        await Until(() => Now == ("running", 30, 1));
        // "Nicht jetzt" to its question: it needs none.
        _service.SetMode(CaptureMode.Off);
        _service.PhoneKey("phone-01", used: false, Keys());
        Assert.Equal(("off", 0), (Now.State, Now.Holds));
        Assert.Empty(_config.Current.ClipDevices);
    }

    /// <summary>The PC's own card has a key for 15 seconds, the phone's page one for 30: that never got past "Erst 15 s".</summary>
    [Fact]
    public async Task The_phones_key_raises_what_is_kept_and_never_lowers_it()
    {
        _service.ProfileChanged(Keys("clip:15"));
        _service.SetMode(CaptureMode.Always);
        await Until(() => Now == ("running", 15, 1));
        _service.PhoneKey("phone-01", used: true, Keys("clip:15"));
        await Until(() => Now == ("running", 30, 2));
        _service.ProfileChanged(Keys("clip:120"));
        await Until(() => Now == ("running", 120, 3));
        // Used once more: nothing begins anew.
        _service.PhoneKey("phone-01", used: true, Keys("clip:120"));
        Assert.Equal(("running", 120, 3), Now);
    }

    /// <summary>The right taken away, its pages switched off, no longer paired: that device has the key no more.</summary>
    [Fact]
    public async Task What_a_phone_needed_ends_with_its_key()
    {
        _service.SetMode(CaptureMode.Always);
        _service.PhoneKey("phone-01", used: true, Keys()); _service.PhoneKey("tablet-1", used: true, Keys());
        await Until(() => Now == ("running", 30, 1));
        _paired["phone-01"] = false;
        _service.ProfileChanged(Keys());
        Assert.Equal(("running", 30, 1), Now);
        Assert.Equal(["tablet-1"], _config.Current.ClipDevices);
        // The list of devices cannot be read for a moment: nobody has lost anything.
        _paired["tablet-1"] = null;
        _service.ProfileChanged(Keys());
        Assert.Equal(("running", 30), (Now.State, Now.Holds));
        _paired.Remove("tablet-1");
        _service.ProfileChanged(Keys());
        Assert.Equal(("off", 0), (Now.State, Now.Holds));
        Assert.Empty(_config.Current.ClipDevices);
        // Given back later it is a key nobody has used yet.
        _paired["phone-01"] = true;
        _service.ProfileChanged(Keys());
        Assert.Equal(("off", 0), (Now.State, Now.Holds));
    }

    /// <summary>"Off" ends the keeping of seconds. What the person tapped for before and could not be saved yet is theirs: it waits on, with its
    /// question at the PC, and is saved as soon as there is room. Only somebody at the PC throws it away.</summary>
    [Fact]
    public async Task Off_from_a_device_leaves_the_persons_clip_that_waits_to_be_saved()
    {
        _service.ProfileChanged(JsonNode.Parse("""{ "layouts": { "a": [ { "widgets": [ { "kind": "capture", "config": { "captureKeys": ["clip:30"] } } ] } ] } }"""));
        _service.SetMode(CaptureMode.Always);
        await Until(() => (string?)_service.State()["replay"]!["state"] == "running");
        _free = 5;
        Assert.Equal(CaptureError.Full, (await _service.ClipAsync(30, CaptureOrigin.Card)).Error);
        Assert.Equal("""{"ok":true}""", CaptureForDevices.Switch(_service, false).ToJsonString());
        Assert.Equal((CaptureMode.Off, "clip"), (_config.Current.Mode, (string?)_service.State()["waiting"]!["kind"]));
        // The seconds themselves are gone.
        await Until(() => (string?)_service.State()["replay"]!["state"] == "off");
        _free = 1L << 40;
        Assert.True(await _service.RetryAsync());
        Assert.Equal((1, null), (_library.Count, _service.State()["waiting"]));
    }

    [Fact]
    public async Task Off_at_the_pc_throws_away_what_waits_as_before()
    {
        _service.ProfileChanged(JsonNode.Parse("""{ "layouts": { "a": [ { "widgets": [ { "kind": "capture", "config": { "captureKeys": ["clip:30"] } } ] } ] } }"""));
        _service.SetMode(CaptureMode.Always);
        await Until(() => (string?)_service.State()["replay"]!["state"] == "running");
        _free = 5;
        await _service.ClipAsync(30, CaptureOrigin.Card);
        CaptureForDevices.Switch(_service, false);
        _service.SetMode(CaptureMode.Off);
        Assert.Null(_service.State()["waiting"]);
    }
    private static async Task Until(Func<bool> done) { for (var i = 0; i < 500 && !done(); i++) await Task.Delay(10); Assert.True(done()); }

    /// <summary>A file with something unreadable in it says "yes" only for values that are no longer there: a phone switched clips on with the PC's sound
    /// that the person had switched off. The person is asked again; a device can only ask.</summary>
    [Theory]
    [InlineData("""{ "version": 1, "mode": "games", "lastMode": "games", "asked": true, "crashed": false, "sound": "no" }""")]
    [InlineData("""{ "version": 1, "mode": "always", "lastMode": "sometimes", "asked": true, "sound": false }""")]
    [InlineData("""{ "version": 1, "mode": "off", "lastMode": "always", "asked": true, "crashed": "yes" }""")]
    [InlineData("""{ "version": 1, "mode": "off", "lastMode": "always", "asked": true, "clipScreen": "somewhere" }""")]
    public async Task A_damaged_file_is_no_yes_for_a_device(string json)
    {
        var path = Path.Combine(_folders.Data, "damaged.json");
        File.WriteAllText(path, json);
        var config = new CaptureConfig(path);
        var world = new CaptureWorld(() => SessionPresence.Unlocked, false, () => null, () => false, 32L << 30);
        await using var service = new CaptureService(_engine, config, new CaptureFiles(_ => _free, _ => _folders.Pictures, () => []), _library, _shell, world, _clock);
        Assert.Equal("""{"ok":false,"error":"never"}""", CaptureForDevices.Switch(service, true).ToJsonString());
        Assert.Equal((CaptureMode.Off, false), (config.Current.Mode, config.Current.Asked));
        Assert.False((bool)CaptureForDevices.Read(service.State(), ["clip:30"], true, false, 0)["replay"]!["asked"]!);
        // The person's own yes counts as ever.
        service.SetMode(CaptureMode.Games);
        CaptureForDevices.Switch(service, false);
        Assert.Equal("""{"ok":true}""", CaptureForDevices.Switch(service, true).ToJsonString());
    }

    /// <summary>Allowed once and switched off again; then a file brings a card with a clip key while nothing of the person's own uses clips. That old
    /// yes was not meant for it: neither a device nor a tap at the PC revives it without the question.</summary>
    [Theory] [InlineData(true, false)] [InlineData(false, true)]
    public void A_yes_from_before_ends_when_a_file_brings_clips_also_while_they_are_off(bool fromFile, bool still)
    {
        _service.SetMode(CaptureMode.Always);
        CaptureForDevices.Switch(_service, false);
        _service.ProfileChanged(JsonNode.Parse("""{ "layouts": { "a": [ { "widgets": [ { "kind": "capture", "config": { "captureKeys": ["clip:30"] } } ] } ] } }"""), fromFile);
        Assert.Equal(still, _config.Current.Asked);
        Assert.Equal(still, (bool)CaptureForDevices.Switch(_service, true)["ok"]!);
        Assert.Equal(still ? CaptureMode.Always : CaptureMode.Off, _config.Current.Mode);
    }

    [Fact]
    public async Task A_device_leaves_more_room_on_the_drive_than_the_person_has_to()
    {
        _free = 500_000_000;
        Assert.Equal("""{"ok":false,"error":"unsaved"}""", await Take());
        Assert.Equal(0, _library.Count);
        Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
    }

    [Fact]
    public async Task A_device_does_not_wait_for_ever_and_the_pc_goes_on()
    {
        var picture = new TaskCompletionSource<CapturedPicture>();
        _engine.Take = _ => picture.Task;
        var answer = Take();
        _clock.Forward(CaptureForDevices.Patience);
        Assert.Equal("""{"ok":false,"error":"slow"}""", await answer.WaitAsync(TimeSpan.FromSeconds(5)));
        picture.SetResult(FakeEngine.Plain(8, 4, 1, 1, 1));
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal(1, _library.Count);
    }
}

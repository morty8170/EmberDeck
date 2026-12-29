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

    private readonly List<string> _taken = [], _told = [], _ran = [];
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
        async Task<string> Replay(RemoteScopes scopes = RemoteScopes.Default) => (await Run(new Caller(scopes: scopes), "capture.read", new { widget = "w-cap" }))!["replay"]!.ToJsonString();
        _replay = _replay with { Mode = CaptureMode.Games, State = ReplayState.Waiting, Since = null };
        Assert.Equal("""{"state":"waiting","holds":60}""", await Replay());
        Assert.Equal("""{"state":"paused","holds":60}""", await Replay(RemoteScopes.Default & ~RemoteScopes.Games));
        // Of the reasons only those that say nothing about what somebody does at the PC.
        foreach (var reason in Enum.GetValues<ReplayReason>())
        {
            _replay = _replay with { State = ReplayState.Paused, Reason = reason };
            Assert.Equal(reason switch { ReplayReason.Battery => """{"state":"paused","holds":60,"reason":"battery"}""", ReplayReason.NoScreen => """{"state":"paused","holds":60,"reason":"noScreen"}""",
                ReplayReason.Crashed => """{"state":"off","holds":60}""", _ => """{"state":"paused","holds":60}""" }, await Replay());
        }
        _replay = _replay with { Mode = CaptureMode.Off, State = ReplayState.Off, Reason = null };
        Assert.Equal("""{"state":"off","holds":60}""", await Replay());
        _replay = _replay with { Mode = CaptureMode.Always };
        Assert.Equal("""{"state":"starting","holds":60}""", await Replay()); // the PC has not counted the keys yet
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
        // Whether they are kept at all, an area, the list, the settings: only at the PC, whatever the device's rights.
        foreach (var method in new[] { "capture.replay", "capture.area", "capture.cancel", "capture.list", "capture.open", "capture.copy", "capture.delete", "capture.retry", "capture.discard", "capture.settings", "capture.configure", "capture.folder" })
            Assert.Equal("Nur am PC möglich.", await Refused(phone, method, new { }));
        _locked = true;
        Assert.Equal("Der PC ist gesperrt.", await Refused(phone, "capture.shot", new { widget = "w-cap", key = "screen:main" }));
        Assert.Equal((0, 0), (_taken.Count, _told.Count));
        // None of these used up the second of a real tap.
        _locked = false;
        Assert.True((bool)(await Run(phone, "capture.shot", new { widget = "w-cap", key = "screen:main" }))!["ok"]!);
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
    private readonly CaptureService _service;
    private long _free = 1L << 40;

    public CaptureForDevicesTests()
    {
        _library = new CaptureLibrary(_shell, _folders.Data, _ => true);
        var world = new CaptureWorld(() => SessionPresence.Unlocked, false, () => null, () => false, 32L << 30);
        world.Screens([new MonitorInfo(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 800, 400)]);
        _service = new(_engine, new CaptureConfig(Path.Combine(_folders.Data, "capture.json")), new CaptureFiles(_ => _free, _ => _folders.Pictures, () => []), _library, _shell, world, _clock);
    }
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

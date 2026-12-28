using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>From a tap to a saved screenshot, and everything that can come between (capture-design 5.6, 6.1, 7.4, 11.3). No
/// Windows: the engine, the clipboard and the clock are fakes, the files are real ones in a folder of the test.</summary>
public sealed class CaptureServiceTests : IAsyncLifetime
{
    private const string Chosen = "0123456789abcdef"; // a screen as a card names it
    private static readonly MonitorInfo Left = new(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440), Right = new(@"\\?\DISPLAY#BBB2222#2#{x}", @"\\.\DISPLAY2", false, 2560, 0, 1920, 1080);
    private readonly CaptureFolders _folders = new();
    private readonly FakeShell _shell = new();
    private readonly FakeEngine _engine = new();
    private readonly FakeClock _clock = new();
    private readonly CaptureConfig _config;
    private readonly CaptureLibrary _library;
    private readonly CaptureWorld _world;
    private readonly CaptureService _service;
    private readonly List<JsonObject> _states = [];
    private SessionPresence _session = SessionPresence.Unlocked;
    private long? _free = 1L << 40;
    private bool _odd;
    private string? _front;

    public CaptureServiceTests()
    {
        _config = new CaptureConfig(Path.Combine(_folders.Data, "capture.json"));
        _library = new CaptureLibrary(_shell, _folders.Data, _ => true);
        _world = World(false, false);
        _service = Service(_world);
        _service.Changed += () => { lock (_states) _states.Add(_service.State()); };
    }
    private CaptureWorld World(bool testCopy, bool remote)
    {
        var world = new CaptureWorld(() => _session, testCopy, () => _front, () => remote, 32L << 30);
        world.Screens([Left, Right]);
        return world;
    }
    private CaptureService Service(ICaptureWorld world) => new(_engine, _config, new CaptureFiles(_ => _odd ? throw new InvalidOperationException("odd") : _free, _ => _folders.Pictures, () => []), _library, _shell, world, _clock);
    public Task InitializeAsync() => Task.CompletedTask;
    public async Task DisposeAsync() { await _service.DisposeAsync(); _folders.Dispose(); }

    private string[] Files() => [.. Directory.EnumerateFiles(_folders.Pictures, "*", SearchOption.AllDirectories).Select(f => Path.GetFileName(f)!).Order(StringComparer.Ordinal)];
    private static JsonNode? At(JsonObject state, string path) => path.Split('.').Aggregate((JsonNode?)state, (node, name) => node?[name]);
    private void Session(SessionPresence now) { _session = now; _world.Session(); }

    [Fact]
    public async Task A_tap_gives_a_file_a_copy_and_a_place_in_the_list()
    {
        var result = await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.Equal(["Screenshot 2026-12-28 20-14-05.png"], Files());
        Assert.Equal((null, true, "screen:main"), (result.Error, result.Copied, result.Key));
        Assert.Equal([Left.Id], _engine.Asked);
        Assert.Equal(["picture"], _shell.Did);
        var item = Assert.Single(_library.List());
        Assert.Equal((result.Id, 800, 400, CaptureKind.Shot), (item.Id, item.Width, item.Height, item.Kind));

        // What the key shows: at once that it works, then the picture, and "saved" only with the file.
        Assert.Equal(["busy", "busy picture", "saved"], _states.Select(s => At(s, "busy") is { } busy ? busy["id"] == null ? "busy" : "busy picture" : At(s, "result.id") != null ? "saved" : "?").Distinct());
        var last = _states[^1];
        Assert.Equal(item.Id, (string?)At(last, "last.id"));
        Assert.Equal((1, true), ((int)At(last, "count")!, (bool)At(last, "result.copied")!));
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
        Assert.True(File.Exists(Path.Combine(_folders.Data, "captures", item.Id + ".large.jpg")));
    }

    [Fact]
    public async Task The_clipboard_is_left_alone_when_nobody_wants_it_or_a_device_asked()
    {
        Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Device)).Copied);
        Assert.True(_config.Update(c => c with { Copy = false }));
        Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Copied);
        Assert.Empty(_shell.Did);
        Assert.True(_config.Update(c => c with { Copy = true }));
        foreach (var origin in new[] { CaptureOrigin.Key, CaptureOrigin.Step }) Assert.True((await _service.ShotAsync(null, origin)).Copied);
        _shell.ClipboardFree = false;
        var held = await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.Equal((false, null), (held.Copied, held.Error));
        Assert.Equal(5, Files().Length); // saved all the same, and nothing was overwritten in this one second
    }

    [Fact]
    public async Task Without_a_key_it_is_the_screen_of_the_window_in_front()
    {
        _config.Update(c => c with { Screens = new Dictionary<string, SavedScreen> { [Chosen] = new(Right.Id, _clock.GetUtcNow()) } });
        _front = Right.Id;
        Assert.Equal("screen:" + Chosen, (await _service.ShotAsync(null, CaptureOrigin.Key)).Key);
        _front = Left.Id;
        Assert.Equal("screen:main", (await _service.ShotAsync(null, CaptureOrigin.Key)).Key);
        _front = null;
        Assert.Equal("screen:main", (await _service.ShotAsync(null, CaptureOrigin.Key)).Key);
        _front = Right.Id;
        _config.Update(c => c with { Screens = new Dictionary<string, SavedScreen>() });
        Assert.Equal("shot", (await _service.ShotAsync(null, CaptureOrigin.Key)).Key); // no card has a key for it
        Assert.Equal([Right.Id, Left.Id, Left.Id, Right.Id], _engine.Asked);
    }

    [Fact]
    public async Task A_missing_screen_is_said_and_never_replaced()
    {
        _config.Update(c => c with { Screens = new Dictionary<string, SavedScreen> { [Chosen] = new(@"\\?\DISPLAY#CCC3333#3#{x}", _clock.GetUtcNow()) } });
        foreach (var key in new[] { "screen:" + Chosen, "screen:ffffffffffffffff" })
        {
            Assert.Equal(CaptureError.NoScreen, (await _service.ShotAsync(key, CaptureOrigin.Card)).Error);
            Assert.Equal((key, "noScreen"), ((string?)At(_service.State(), "result.key"), (string?)At(_service.State(), "result.error")));
        }
        foreach (var none in new[] { "clip:30", "area", "", @"C:\a" }) await Assert.ThrowsAsync<ArgumentException>(() => _service.ShotAsync(none, CaptureOrigin.Card));
        Assert.Empty(_engine.Asked);
        Assert.Equal([Chosen], _service.State()["missing"]!.AsArray().Select(k => (string?)k));
    }

    [Theory] [InlineData("LockedHere")] [InlineData("Away")]
    public async Task Nothing_is_captured_while_windows_is_locked(string where)
    {
        _session = Enum.Parse<SessionPresence>(where);
        foreach (var origin in Enum.GetValues<CaptureOrigin>()) Assert.Equal(CaptureError.Locked, (await _service.ShotAsync("screen:main", origin)).Error);
        _session = SessionPresence.Unlocked;
        _world.Sleep();
        Assert.Equal(CaptureError.Locked, (await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        Assert.Empty(_engine.Asked);
        Assert.Null(_service.State()["result"]);
        _world.Awake();
        Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
    }

    [Fact]
    public async Task A_test_copy_and_a_remote_session_capture_nothing_and_say_so()
    {
        foreach (var (world, word) in new[] { (World(true, false), "testCopy"), (World(false, true), "remoteSession") })
        {
            await using var service = Service(world);
            Assert.Equal(CaptureError.Failed, (await service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
            Assert.Equal((word, word), ((string?)service.State()["shots"], (string?)service.State()["clips"]));
        }
        Assert.Empty(_engine.Asked);
        Assert.Equal(("ok", "unchecked"), ((string?)_service.State()["shots"], (string?)_service.State()["clips"]));
    }

    [Fact]
    public async Task A_capture_that_fails_stays_on_its_key_until_the_next_one_works()
    {
        _engine.Take = _ => throw new CaptureException(CaptureError.NoPicture);
        Assert.Equal(CaptureError.NoPicture, (await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        _engine.Take = async _ => { await Task.Yield(); throw new InvalidOperationException("driver"); };
        Assert.Equal(CaptureError.Failed, (await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        var state = _service.State();
        Assert.Equal(("failed", null, null), ((string?)At(state, "result.error"), state["busy"], state["waiting"]));
        Assert.Empty(Files());
        _engine.Take = _ => Task.FromResult(FakeEngine.Plain(10, 10, 0, 0, 0));
        Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        Assert.Null(At(_service.State(), "result.error"));
        Assert.True((bool)At(_service.State(), "last.black")!);
    }

    [Fact]
    public async Task A_picture_that_could_not_be_saved_waits_and_goes_into_the_new_folder()
    {
        _free = 5;
        var result = await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.Equal(CaptureError.Full, result.Error);
        var waiting = _service.State()["waiting"]!;
        Assert.Equal(("shot", "screen:main", "full", _clock.GetUtcNow().AddMinutes(10).ToUnixTimeMilliseconds()), ((string?)waiting["kind"], (string?)waiting["key"], (string?)waiting["error"], (long)waiting["until"]!));
        Assert.Empty(Files()); Assert.Empty(_library.List()); Assert.Empty(_shell.Did);

        // A second try into a folder that is gone changes only the reason, not the time.
        _clock.Forward(TimeSpan.FromMinutes(4));
        _free = 1L << 40;
        var other = Path.Combine(_folders.Root, "other");
        Assert.True(_config.Update(c => c with { ShotFolder = other }));
        Assert.False(await _service.RetryAsync());
        Assert.Equal(("gone", (long)waiting["until"]!), ((string?)At(_service.State(), "waiting.error"), (long)At(_service.State(), "waiting.until")!));

        Directory.CreateDirectory(other);
        Assert.True(await _service.RetryAsync());
        Assert.Equal(["Screenshot 2026-12-28 20-14-05.png"], Directory.GetFiles(other).Select(f => Path.GetFileName(f)!)); // the moment of the tap
        var state = _service.State();
        Assert.Null(state["waiting"]); Assert.Null(At(state, "result.error"));
        Assert.Equal((true, 1), ((bool)At(state, "result.copied")!, (int)state["count"]!));
        Assert.Equal((800, 400), (_shell.Copied!.Width, _shell.Copied.Height));
        Assert.False(await _service.RetryAsync()); // nothing waits any more
        Assert.Single(_library.List());
    }

    [Fact]
    public async Task An_error_nobody_has_thought_of_loses_no_picture_either()
    {
        _odd = true;
        Assert.Equal(CaptureError.Failed, (await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        Assert.Equal("failed", (string?)At(_service.State(), "waiting.error"));
        Assert.False(await _service.RetryAsync());
        Assert.NotNull(_service.State()["waiting"]);
        _odd = false;
        Assert.True(await _service.RetryAsync());
        Assert.Single(Files());
    }

    [Fact]
    public async Task What_waits_is_thrown_away_after_ten_minutes_and_the_newest_wins()
    {
        _free = 5;
        _engine.Take = _ => Task.FromResult(FakeEngine.Plain(20, 10, 1, 1, 1));
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        _clock.Forward(TimeSpan.FromMinutes(6));
        _engine.Take = _ => Task.FromResult(FakeEngine.Plain(30, 10, 1, 1, 1));
        await _service.ShotAsync("screen:main", CaptureOrigin.Device);
        _clock.Forward(TimeSpan.FromMinutes(6)); // the first one's time is over, the second one's is not
        Assert.NotNull(_service.State()["waiting"]);
        _free = null; // nobody knows how much is free: it is tried
        Assert.True(await _service.RetryAsync());
        Assert.Equal(30, Assert.Single(_library.List()).Width);
        Assert.Empty(_shell.Did); // a device had asked

        _free = 5;
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        var id = _states.Select(s => (string?)At(s, "busy.id")).Last(i => i != null)!;
        Assert.NotNull(_library.Serve($"https://captures.emberdeck.local/{id}", "https://emberdeck.local/")); // the layer shows what waits
        _clock.Forward(TimeSpan.FromMinutes(10));
        Assert.Null(_library.Serve($"https://captures.emberdeck.local/{id}", "https://emberdeck.local/"));
        Assert.Null(_service.State()["waiting"]); Assert.Null(_service.State()["result"]);
        _free = 1L << 40;
        Assert.False(await _service.RetryAsync());
        Assert.Single(_library.List());
    }

    [Fact]
    public async Task Locking_hides_the_last_picture_and_what_waits()
    {
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        _free = 5;
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Session(SessionPresence.LockedHere);
        var locked = _service.State();
        Assert.Equal((null, null, null, 1), (locked["last"], locked["result"], locked["waiting"], (int)locked["count"]!));
        Assert.False(await _service.RetryAsync());
        Session(SessionPresence.Unlocked);
        var again = _service.State();
        Assert.Null(again["last"]);
        Assert.Equal("full", (string?)At(again, "waiting.error"));
    }

    [Fact]
    public async Task A_picture_finished_after_locking_is_saved_but_not_shown()
    {
        var taken = new TaskCompletionSource<CapturedPicture>();
        _engine.Take = _ => taken.Task;
        var shot = _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Session(SessionPresence.LockedHere);
        taken.SetResult(FakeEngine.Plain(10, 10, 5, 5, 5));
        Assert.Null((await shot).Error);
        Session(SessionPresence.Unlocked);
        Assert.Single(Files());
        Assert.Equal((null, null, 1), (_service.State()["last"], _service.State()["result"], (int)_service.State()["count"]!));
    }

    [Fact]
    public async Task A_game_names_the_file_only_on_its_own_screen()
    {
        _world.Playing(("Star: Trip?", Left.Id, true));
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.True((bool)_service.State()["game"]!);
        _world.Playing(("Star: Trip?", Right.Id, false));
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.False((bool)_service.State()["game"]!);
        Assert.Equal(["Screenshot 2026-12-28 20-14-05.png", "Star Trip 2026-12-28 20-14-05.png"], Files());
        Assert.DoesNotContain("Star", _service.State().ToJsonString());
        Assert.DoesNotContain("pictures", _service.State().ToJsonString());
    }

    [Fact]
    public async Task Several_taps_give_several_pictures_but_not_without_end()
    {
        var taken = new TaskCompletionSource<CapturedPicture>();
        _engine.Take = _ => taken.Task;
        var shots = Enumerable.Range(0, 6).Select(_ => _service.ShotAsync("screen:main", CaptureOrigin.Card)).ToArray();
        Assert.Equal([CaptureError.TooFast, CaptureError.TooFast], (await Task.WhenAll(shots[4..])).Select(r => r.Error!.Value));
        Assert.NotNull(_service.State()["busy"]); Assert.Null(_service.State()["result"]);
        taken.SetResult(FakeEngine.Plain(10, 10, 5, 5, 5));
        Assert.All(await Task.WhenAll(shots[..4]), r => Assert.Null(r.Error));
        Assert.Equal(4, Files().Length);
        Assert.Null(_service.State()["busy"]);
        Assert.Equal(4, _library.List().Count);
    }

    [Fact]
    public async Task The_state_is_sent_only_when_something_has_changed()
    {
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        var (version, sent) = (_service.Version, _states.Count);
        _world.Screens([Left, Right]); _world.Session(); _world.Lights(true); _world.Playing(null); _world.Battery(true);
        Assert.Equal((version, sent), (_service.Version, _states.Count));
        _world.Screens([Left]);
        Assert.Equal((version + 1, sent + 1), (_service.Version, _states.Count));
        Assert.Equal(["only"], _service.State()["screens"]!.AsArray().Select(s => (string?)s!["place"]));
        _world.Deck(Left.Id); _world.Screens([Left, Right]);
        Assert.Equal(["only", "deck"], _service.State()["screens"]!.AsArray().Select(s => (string?)s!["place"]));
        File.Delete(Directory.EnumerateFiles(_folders.Pictures, "*.png", SearchOption.AllDirectories).Single());
        _library.List();
        Assert.Equal(0, (int)_states[^1]["count"]!);
        Assert.Null(_states[^1]["last"]); // its picture is gone, too
    }

    [Fact]
    public void The_profile_says_how_many_seconds_a_clip_would_need()
    {
        Assert.Equal(0, (int)At(_service.State(), "replay.holds")!);
        _service.ProfileChanged(JsonNode.Parse("""{ "layouts": { "a": [ { "widgets": [ { "kind": "capture", "config": { "captureKeys": ["clip:120"] } } ] } ] } }"""));
        var replay = _service.State()["replay"]!;
        Assert.Equal((120, "off", "off", false), ((int)replay["holds"]!, (string?)replay["mode"], (string?)replay["state"], (bool)replay["asked"]!));
        Assert.True((int)replay["memory"]! >= 200);
    }

    [Fact]
    public async Task Closing_waits_for_a_picture_that_is_being_saved()
    {
        using var copying = new ManualResetEventSlim(); using var go = new ManualResetEventSlim();
        _shell.BeforeCopy = () => { copying.Set(); go.Wait(10_000); };
        var shot = _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.True(copying.Wait(10_000));
        Assert.False(await _service.IdleAsync(TimeSpan.FromMilliseconds(30)));
        go.Set();
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
        Assert.Null((await shot).Error);
        await _service.DisposeAsync();
        Assert.Equal(CaptureError.Failed, (await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
    }

    [Fact]
    public async Task Starting_clears_up_what_a_crash_has_left()
    {
        var part = Path.Combine(Directory.CreateDirectory(Path.Combine(_folders.Pictures, "EmberDeck")).FullName, "Screenshot 2026-12-27 10-00-00.part.png");
        File.WriteAllBytes(part, [1]);
        await _service.TidyAsync();
        Assert.False(File.Exists(part));
    }
}

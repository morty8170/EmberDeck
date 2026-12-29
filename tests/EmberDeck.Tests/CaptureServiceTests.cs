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
    /// <summary>Something that happens exactly while the service asks where the session is, or whether it is a remote one.</summary>
    private Action? _asking, _askingRemote;
    /// <summary>A drive that does not answer while the service asks how much is free.</summary>
    private Action? _drive;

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
        var world = new CaptureWorld(() => { var now = _session; _asking?.Invoke(); return now; }, testCopy, () => _front, () => { _askingRemote?.Invoke(); return remote; }, 32L << 30);
        world.Screens([Left, Right]);
        return world;
    }
    private CaptureService Service(ICaptureWorld world) => new(_engine, _config, new CaptureFiles(_ => { _drive?.Invoke(); return _odd ? throw new InvalidOperationException("odd") : _free; }, _ => _folders.Pictures, () => []), _library, _shell, world, _clock);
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

    /// <summary>The number the key shows is the one of the screen that is photographed, whatever the deck covers and whatever Windows calls the
    /// device: a large main screen with the panel beside it, the deck in a window, full screen on the panel, and full screen on the main one.</summary>
    [Fact]
    public async Task The_picture_is_of_the_screen_whose_number_stands_on_the_key()
    {
        MonitorInfo big = new(@"\\?\DISPLAY#BIG0001#1#{x}", @"\\.\DISPLAY4", true, 0, 0, 3440, 1440, Number: 1), panel = new(@"\\?\DISPLAY#PAN0002#2#{x}", @"\\.\DISPLAY2", false, 3440, 0, 1540, 720);
        _world.Screens([panel, big]);
        foreach (var (deck, taken) in new[] { ((string?)null, big), (panel.Id, big), (big.Id, panel) })
        {
            _world.Deck(deck);
            var shown = _service.State()["screens"]!.AsArray().Single(s => (bool)s!["main"]!)!;
            Assert.Equal((taken.Number, taken.Id, taken.Primary), ((int)shown["number"]!, (string?)shown["monitor"], shown["primary"] != null));
            Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
            Assert.Equal(taken.Id, _engine.Asked[^1]);
            // The same through a phone: what its key says, and what its tap takes.
            var read = CaptureForDevices.Read(_service.State(), ["screen:main"], games: false, locked: false, 0);
            Assert.Equal(taken.Number, (int)read["screens"]!["screen:main"]!["number"]!);
            Assert.True((bool)(await CaptureForDevices.TakeAsync(_service, "screen:main", _clock))["ok"]!);
            Assert.Equal(taken.Id, _engine.Asked[^1]);
        }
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
    public async Task Three_moments_wait_together_the_next_one_pushes_out_the_oldest_and_all_go_after_ten_minutes()
    {
        _free = 5;
        var shown = new List<string>();
        async Task Take(int width, CaptureOrigin origin = CaptureOrigin.Card)
        {
            _engine.Take = _ => Task.FromResult(FakeEngine.Plain(width, 10, 1, 1, 1));
            await _service.ShotAsync("screen:main", origin);
            shown.Add(Shown());
            _clock.Forward(TimeSpan.FromMinutes(6)); // every new one gives all of them their time again
        }
        await Take(20);
        Assert.Null(At(_service.State(), "waiting.more")); // one alone is not counted
        await Take(30, CaptureOrigin.Key);
        await Take(40);
        Assert.Equal((2, "full"), ((int)At(_service.State(), "waiting.more")!, (string?)At(_service.State(), "waiting.error")));
        Assert.All(shown, id => Assert.NotNull(Preview(id)));
        await Take(50);
        Assert.Equal((2, 3), ((int)At(_service.State(), "waiting.more")!, shown.Count(id => Preview(id) != null)));
        Assert.Null(Preview(shown[0])); // it has left the memory
        _free = null; // nobody knows how much is free: it is tried
        Assert.True(await _service.RetryAsync());
        Assert.Null(_service.State()["waiting"]);
        Assert.Equal([50, 40, 30], _library.List().Select(i => i.Width));
        Assert.Equal(50, (int)At(_service.State(), "last.width")!);

        _free = 5;
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        var id = Shown();
        Assert.NotNull(Preview(id)); // the layer shows what waits
        _clock.Forward(TimeSpan.FromMinutes(10));
        Assert.Null(Preview(id));
        Assert.Null(_service.State()["waiting"]); Assert.Null(_service.State()["result"]);
        _free = 1L << 40;
        Assert.False(await _service.RetryAsync());
        Assert.Equal(3, _library.List().Count);
    }

    /// <summary>Some of them can be saved and some not: those stay.</summary>
    [Fact]
    public async Task What_still_cannot_be_saved_waits_on_alone()
    {
        _free = 5;
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        _clock.Forward(TimeSpan.FromSeconds(2));
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        var looks = 0;
        _drive = () => _free = looks++ == 0 ? 1L << 40 : 5;
        Assert.False(await _service.RetryAsync());
        _drive = null;
        Assert.Equal((1, "full", null), (_library.Count, (string?)At(_service.State(), "waiting.error"), At(_service.State(), "waiting.more")));
        _free = 1L << 40;
        Assert.True(await _service.RetryAsync());
        Assert.Equal(["Screenshot 2026-12-28 20-14-05.png", "Screenshot 2026-12-28 20-14-07.png"], Files());
    }

    /// <summary>The next newest one, but never one from before a lock.</summary>
    [Fact]
    public async Task Deleting_the_newest_one_shows_the_one_before_it()
    {
        var old = await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        _clock.Forward(TimeSpan.FromSeconds(2));
        _session = SessionPresence.LockedHere; _world.Session();
        _session = SessionPresence.Unlocked; _world.Session();
        _clock.Forward(TimeSpan.FromSeconds(2));
        var first = await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        _clock.Forward(TimeSpan.FromSeconds(2));
        var second = await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.Equal(second.Id, (string?)At(_service.State(), "last.id"));
        Assert.True(_library.Delete(second.Id!, permanent: false));
        Assert.Equal(first.Id, (string?)At(_service.State(), "last.id"));
        Assert.True(_library.Delete(first.Id!, permanent: false));
        Assert.Null(_service.State()["last"]);
        Assert.Equal(old.Id, Assert.Single(_library.List()).Id);
    }

    /// <summary>The id of the picture that was shown last while it was not saved yet, and what the dashboard gets for it.</summary>
    private string Shown() => _states.Select(s => (string?)At(s, "busy.id")).Last(i => i != null)!;
    private Func<byte[]?>? Preview(string id) => _library.Serve($"https://captures.emberdeck.local/{id}", "https://emberdeck.local/");

    [Fact]
    public async Task A_device_never_pushes_out_what_the_person_could_not_save_yet()
    {
        _free = 5;
        _engine.Take = _ => Task.FromResult(FakeEngine.Plain(20, 10, 1, 1, 1));
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        var theirs = Shown();
        _engine.Take = _ => Task.FromResult(FakeEngine.Plain(30, 10, 1, 1, 1));
        Assert.Equal(CaptureError.Full, (await _service.ShotAsync("screen:main", CaptureOrigin.Device)).Error);
        Assert.NotNull(Preview(theirs));
        Assert.NotEqual(theirs, Shown());
        Assert.Null(Preview(Shown())); // the device's is dropped
        _free = 1L << 40;
        Assert.True(await _service.RetryAsync());
        Assert.Equal(20, Assert.Single(_library.List()).Width);

        // Without one of the person's it waits like every other one, and the person's next one takes its place.
        _free = 5;
        _shell.Did.Clear();
        await _service.ShotAsync("screen:main", CaptureOrigin.Device);
        _engine.Take = _ => Task.FromResult(FakeEngine.Plain(40, 10, 1, 1, 1));
        await _service.ShotAsync("screen:main", CaptureOrigin.Device);
        _free = 1L << 40;
        Assert.True(await _service.RetryAsync());
        Assert.Equal(40, _library.List()[0].Width);
        Assert.Empty(_shell.Did); // a device had asked
    }

    [Fact]
    public async Task A_device_leaves_more_room_on_the_drive_than_the_person_has_to()
    {
        _free = 500_000_000;
        Assert.Equal(CaptureError.Full, (await _service.ShotAsync("screen:main", CaptureOrigin.Device)).Error);
        Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        Assert.True(await _service.RetryAsync()); // asked for at the PC: now it is the person's wish
        Assert.Equal(2, Files().Length);
    }

    [Fact]
    public async Task What_waits_when_EmberDeck_ends_goes_where_the_person_wants_it_or_else_into_the_usual_folder()
    {
        await _service.RescueAsync(TimeSpan.FromSeconds(5)); // nothing waits
        var gone = Path.Combine(_folders.Root, "gone");
        _config.Update(c => c with { ShotFolder = gone });
        Assert.Equal(CaptureError.Gone, (await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        Assert.NotNull(_service.State()["waiting"]);
        // Nobody is asked any more, also while Windows is locked.
        _session = SessionPresence.LockedHere; _world.Session();
        await _service.RescueAsync(TimeSpan.FromSeconds(5));
        Assert.Null(_service.State()["waiting"]);
        Assert.Equal(["Screenshot 2026-12-28 20-14-05.png"], Files());
        Assert.Single(_library.List());

        // The folder is back meanwhile: then there.
        _session = SessionPresence.Unlocked; _world.Session();
        _clock.Forward(TimeSpan.FromSeconds(5));
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Directory.CreateDirectory(gone);
        await _service.RescueAsync(TimeSpan.FromSeconds(5));
        Assert.Single(Directory.GetFiles(gone));
        Assert.Single(Files());
    }

    [Fact]
    public async Task A_drive_that_hangs_does_not_hold_the_end_of_EmberDeck()
    {
        _free = 5;
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        using var never = new ManualResetEventSlim();
        _drive = () => never.Wait(5000);
        var watch = System.Diagnostics.Stopwatch.StartNew();
        await _service.RescueAsync(TimeSpan.FromMilliseconds(100));
        Assert.True(watch.ElapsedMilliseconds < 2500);
        _drive = null;
        never.Set();
    }

    [Fact]
    public async Task The_next_tap_takes_the_old_error_off_its_key()
    {
        _engine.Take = _ => throw new CaptureException(CaptureError.Failed);
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        var taken = new TaskCompletionSource<CapturedPicture>();
        _engine.Take = _ => taken.Task;
        _config.Update(c => c with { Screens = new Dictionary<string, SavedScreen> { [Chosen] = new(Right.Id, _clock.GetUtcNow()) } });
        var other = _service.ShotAsync("screen:" + Chosen, CaptureOrigin.Card);
        Assert.Equal("failed", (string?)At(_service.State(), "result.error")); // another key's stays
        var same = _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.Null(_service.State()["result"]); Assert.NotNull(_service.State()["busy"]);
        taken.SetResult(FakeEngine.Plain(10, 10, 5, 5, 5));
        await Task.WhenAll(other, same);
    }

    [Fact]
    public async Task A_late_success_never_replaces_a_newer_picture()
    {
        _free = 5;
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        _clock.Forward(TimeSpan.FromMinutes(3));
        _free = 1L << 40;
        var newer = await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.True(await _service.RetryAsync());
        Assert.Equal(newer.Id, (string?)At(_service.State(), "last.id"));
        Assert.Equal(newer.Id, _library.List()[0].Id); // the view opens on the same one
    }

    [Fact]
    public async Task Whatever_happens_while_copying_a_saved_picture_stays_saved()
    {
        foreach (var error in new Exception[] { new OutOfMemoryException(), new InvalidOperationException() })
        {
            _shell.BeforeCopy = () => throw error;
            var result = await _service.ShotAsync("screen:main", CaptureOrigin.Card);
            Assert.Equal((null, false), (result.Error, result.Copied));
            Assert.Equal(result.Id, (string?)At(_service.State(), "last.id"));
        }
        Assert.Equal(2, _library.List().Count);
    }

    [Fact]
    public async Task Every_break_hides_the_last_picture_even_if_the_news_comes_late()
    {
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.NotNull(_service.State()["last"]);
        _world.Session(); // "locked", but the person is already back when it is handled
        _world.Session();
        Assert.Equal((null, null), (_service.State()["last"], _service.State()["result"]));
    }

    [Fact]
    public async Task A_break_at_any_moment_of_a_capture_leaves_nothing_on_the_card()
    {
        var moments = 0;
        for (var moment = 1; ; moment++)
        {
            var asked = 0; var there = 0;
            _shell.Did.Clear();
            _asking = () =>
            {
                if (Volatile.Read(ref there) != 0 || Interlocked.Increment(ref asked) != moment) return;
                Volatile.Write(ref there, 1);
                Session(SessionPresence.LockedHere); Session(SessionPresence.Unlocked);
            };
            await _service.ShotAsync("screen:main", CaptureOrigin.Card);
            _asking = null;
            if (there == 0) break; // so often it is not asked
            moments++;
            Assert.True(_service.State()["last"] == null && _service.State()["result"] == null, $"moment {moment}: {_service.State()}");
        }
        Assert.True(moments >= 4, $"{moments} moments");
    }

    [Fact]
    public async Task While_it_is_still_being_saved_a_break_takes_the_picture_off_the_card()
    {
        using var asked = new ManualResetEventSlim(); using var go = new ManualResetEventSlim();
        _drive = () => { asked.Set(); go.Wait(10_000); };
        var shot = _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.True(asked.Wait(10_000));
        Assert.NotNull(At(_service.State(), "busy.id"));
        _session = SessionPresence.LockedHere; // Windows is locked, but the news of it has not come yet
        Assert.Null(At(_service.State(), "busy.id"));
        _world.Session();
        Assert.Null(At(_states[^1], "busy.id"));
        Session(SessionPresence.Unlocked);
        var back = _service.State();
        Assert.Null(At(back, "busy.id"));
        Assert.Equal("screen:main", (string?)At(back, "busy.key")); // it still works on it, and that may be seen
        go.Set();
        Assert.Null((await shot).Error);
    }

    [Fact]
    public async Task A_picture_that_arrives_after_a_break_never_comes_onto_the_card()
    {
        var taken = new TaskCompletionSource<CapturedPicture>();
        _engine.Take = _ => taken.Task;
        var shot = _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Session(SessionPresence.LockedHere); Session(SessionPresence.Unlocked);
        taken.SetResult(FakeEngine.Plain(10, 10, 5, 5, 5));
        Assert.Null((await shot).Error);
        lock (_states) Assert.All(_states, state => Assert.Null(At(state, "busy.id")));

        // The next one has nothing to do with that break.
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        lock (_states) Assert.Contains(_states, state => At(state, "busy.id") != null);
    }

    [Fact]
    public async Task Whoever_was_away_during_a_capture_finds_nothing_in_the_clipboard()
    {
        var taken = new TaskCompletionSource<CapturedPicture>();
        _engine.Take = _ => taken.Task;
        var shot = _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Session(SessionPresence.LockedHere); Session(SessionPresence.Unlocked);
        taken.SetResult(FakeEngine.Plain(10, 10, 5, 5, 5));
        Assert.Equal((null, null), ((await shot).Error, (await shot).Copied));
        Assert.Empty(_shell.Did);
    }

    [Fact]
    public async Task Nothing_is_copied_while_windows_is_locked_although_nobody_has_said_so_yet()
    {
        var taken = new TaskCompletionSource<CapturedPicture>();
        _engine.Take = _ => taken.Task;
        var shot = _service.ShotAsync("screen:main", CaptureOrigin.Card);
        _session = SessionPresence.LockedHere;
        taken.SetResult(FakeEngine.Plain(10, 10, 5, 5, 5));
        Assert.Equal((null, null), ((await shot).Error, (await shot).Copied));
        Assert.Empty(_shell.Did);
    }

    [Fact]
    public async Task Devices_never_take_all_places_from_the_person()
    {
        var taken = new TaskCompletionSource<CapturedPicture>();
        _engine.Take = _ => taken.Task;
        Task<CaptureResult> Tap(CaptureOrigin origin) => _service.ShotAsync("screen:main", origin);
        var theirs = Enumerable.Range(0, 4).Select(_ => Tap(CaptureOrigin.Device)).ToArray();
        Assert.Equal([CaptureError.TooFast, CaptureError.TooFast], (await Task.WhenAll(theirs[2..]).WaitAsync(TimeSpan.FromSeconds(10))).Select(r => r.Error!.Value));
        var own = new[] { CaptureOrigin.Card, CaptureOrigin.Key, CaptureOrigin.Step }.Select(Tap).ToArray();
        Assert.Equal(CaptureError.TooFast, (await own[2]).Error); // four altogether
        taken.SetResult(FakeEngine.Plain(10, 10, 5, 5, 5));
        Assert.All(await Task.WhenAll([.. theirs[..2], .. own[..2]]), r => Assert.Null(r.Error));
        Assert.Null((await Tap(CaptureOrigin.Device)).Error); // the places are free again
    }

    [Fact]
    public async Task An_older_look_at_the_world_never_wins_over_a_newer_one()
    {
        int Screens() => _service.State()["screens"]!.AsArray().Count;
        using var held = new ManualResetEventSlim(); using var go = new ManualResetEventSlim();
        var slow = new Thread(() => _world.Playing(("Game", Left.Id, false)));
        _askingRemote = () => { if (Thread.CurrentThread == slow) { held.Set(); go.Wait(10_000); } }; // it has already read two screens
        slow.Start();
        Assert.True(held.Wait(10_000));
        _world.Screens([Left]);
        go.Set();
        Assert.True(slow.Join(10_000));
        _askingRemote = null;
        var (version, sent) = (_service.Version, _states.Count);
        _world.Screens([Left, Right]);
        Assert.Equal(2, Screens());
        Assert.Equal((version + 1, sent + 1), (_service.Version, _states.Count));
        await Task.CompletedTask;
    }

    [Fact]
    public async Task A_listener_that_fails_costs_no_picture_and_no_closing()
    {
        _service.Changed += () => throw new InvalidOperationException("listener");
        Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        Assert.Single(_library.List());
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
    }

    [Fact]
    public void A_profile_nobody_can_read_changes_nothing()
    {
        _service.ProfileChanged(JsonNode.Parse("""{ "layouts": { "a": [ { "widgets": [ { "kind": "capture", "config": { "captureKeys": ["clip:120"] } } ] } ] } }"""));
        _service.ProfileChanged(JsonNode.Parse("""{ "layouts": { "a": [ { "widgets": [ { "kind": "clock", "kind": "capture" } ] } ] } }"""));
        Assert.Equal(120, (int)At(_service.State(), "replay.holds")!);
    }

    [Fact]
    public async Task What_was_deleted_in_explorer_is_forgotten_at_the_start_and_after_every_break()
    {
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        await _service.IdleAsync(TimeSpan.FromSeconds(10));
        string[] Previews() => Directory.GetFiles(Path.Combine(_folders.Data, "captures"));
        Assert.Equal(4, Previews().Length);
        File.Delete(Directory.EnumerateFiles(_folders.Pictures, "*.png", SearchOption.AllDirectories).First());
        await _service.TidyAsync();
        Assert.Equal((1, 2), (_library.Count, Previews().Length));
        File.Delete(Directory.EnumerateFiles(_folders.Pictures, "*.png", SearchOption.AllDirectories).Single());
        Session(SessionPresence.LockedHere);
        Session(SessionPresence.Unlocked);
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
        Assert.Equal((0, 0), (_library.Count, Previews().Length));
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
    public async Task The_state_says_since_when_a_picture_may_lie_open()
    {
        // A card also has places for earlier captures: it leaves out what is older than the last break.
        long Since() => (long)At(_service.State(), "since")!;
        var start = _clock.GetUtcNow().ToUnixTimeMilliseconds();
        Assert.Equal(start, Since());
        _clock.Forward(TimeSpan.FromMinutes(5));
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.Equal(start, Since()); // a capture changes nothing
        Session(SessionPresence.LockedHere);
        Assert.Equal(start + 300_000, Since());
        _clock.Forward(TimeSpan.FromHours(9));
        Session(SessionPresence.Unlocked);
        Assert.Equal(start + 300_000 + 9 * 3_600_000, Since());
        Assert.True((long)_library.List()[0].At < Since());
        // Sleep and other news of Windows are no break of their own.
        _clock.Forward(TimeSpan.FromMinutes(1));
        _world.Battery(true); _world.Lights(false); _world.Lights(true);
        Assert.Equal(start + 300_000 + 9 * 3_600_000, Since());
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
        Assert.Empty(_shell.Did); // nor does it lie in the clipboard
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
        _world.Screens([Left, Right]); _world.Lights(true); _world.Playing(null); _world.Battery(true);
        Assert.Equal((version, sent), (_service.Version, _states.Count));
        _world.Screens([Left]);
        Assert.Equal((version + 1, sent + 1), (_service.Version, _states.Count));
        Assert.Equal(["only"], _service.State()["screens"]!.AsArray().Select(s => (string?)s!["place"]));
        _world.Deck(Left.Id); _world.Screens([Left, Right]);
        Assert.Equal(["true", null], _service.State()["screens"]!.AsArray().Select(s => s!["deck"]?.ToJsonString()));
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
    public async Task Ending_waits_for_a_picture_that_is_being_saved()
    {
        using var copying = new ManualResetEventSlim(); using var go = new ManualResetEventSlim();
        _shell.BeforeCopy = () => { copying.Set(); go.Wait(10_000); };
        var shot = _service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.True(copying.Wait(10_000));
        var end = _service.DisposeAsync().AsTask();
        await Task.WhenAny(end, Task.Delay(100));
        Assert.False(end.IsCompleted);
        go.Set();
        await end.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.True(shot.IsCompletedSuccessfully);
        // Nobody would make the large preview again later: it belongs to what the end waits for.
        Assert.True(File.Exists(Path.Combine(_folders.Data, "captures", (await shot).Id + ".large.jpg")));
    }

    [Fact]
    public async Task Waiting_covers_what_a_picture_starts_at_its_very_end()
    {
        using var drawing = new ManualResetEventSlim(); using var drawn = new ManualResetEventSlim();
        var library = new CaptureLibrary(_shell, _folders.Data, _ => true, draw: (path, jpeg) =>
        {
            if (path.EndsWith(".large.jpg", StringComparison.Ordinal)) { drawing.Set(); drawn.Wait(10_000); }
            Directory.CreateDirectory(Path.GetDirectoryName(path)!); File.WriteAllBytes(path, jpeg);
        });
        await using var service = new CaptureService(_engine, _config, new CaptureFiles(_ => _free, _ => _folders.Pictures, () => []), library, _shell, World(false, false), _clock);
        using var copying = new ManualResetEventSlim(); using var go = new ManualResetEventSlim();
        _shell.BeforeCopy = () => { copying.Set(); go.Wait(10_000); };
        var shot = service.ShotAsync("screen:main", CaptureOrigin.Card);
        Assert.True(copying.Wait(10_000));
        var idle = service.IdleAsync(TimeSpan.FromSeconds(10));
        go.Set();
        Assert.True(drawing.Wait(10_000)); // the picture is saved, its large preview is still being written
        await Task.WhenAny(idle, Task.Delay(100));
        Assert.False(idle.IsCompleted);
        Assert.False(await service.IdleAsync(TimeSpan.FromMilliseconds(30))); // the limit counts for all of it
        drawn.Set();
        Assert.True(await idle);
        Assert.True(File.Exists(Path.Combine(_folders.Data, "captures", (await shot).Id + ".large.jpg")));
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

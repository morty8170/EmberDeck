using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>From a tap to a saved clip (capture-design 5.6, 6.1, 7.4, 12.3), with kept seconds that are only a note and real files in a
/// folder of the test.</summary>
public sealed class CaptureClipTests : IAsyncLifetime
{
    private static readonly MonitorInfo Left = new(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440), Right = new(@"\\?\DISPLAY#BBB2222#2#{x}", @"\\.\DISPLAY2", false, 2560, 0, 1920, 1080);
    private readonly CaptureFolders _folders = new();
    private readonly FakeShell _shell = new();
    private readonly FakeEngine _engine = new();
    private readonly FakeClock _clock = new();
    private readonly CaptureConfig _config;
    private readonly CaptureLibrary _library;
    private readonly CaptureWorld _world;
    private readonly CaptureService _service;
    private SessionPresence _session = SessionPresence.Unlocked;
    private long? _free = 1L << 40;

    public CaptureClipTests()
    {
        _config = new CaptureConfig(Path.Combine(_folders.Data, "capture.json"));
        _library = new CaptureLibrary(_shell, _folders.Data, _ => true);
        _world = new CaptureWorld(() => _session, false, () => null, () => false, 32L << 30);
        _world.Screens([Left, Right]);
        _service = new(_engine, _config, new CaptureFiles(_ => _free, _ => _folders.Pictures, () => []), _library, _shell, _world, _clock);
    }
    public Task InitializeAsync() => Task.CompletedTask;
    public async Task DisposeAsync() { await _service.DisposeAsync(); _folders.Dispose(); }

    private string[] Files() => [.. Directory.EnumerateFiles(_folders.Pictures, "*", SearchOption.AllDirectories).Select(f => Path.GetFileName(f)!).Order(StringComparer.Ordinal)];
    private JsonNode? At(string path) => path.Split('.').Aggregate((JsonNode?)_service.State(), (node, name) => node?[name]);
    private void Session(SessionPresence now) { _session = now; _world.Session(); }
    private static async Task Until(Func<bool> done) { for (var i = 0; i < 500 && !done(); i++) await Task.Delay(10); Assert.True(done()); }
    private static JsonNode Card(params string[] keys) => JsonNode.Parse($$"""{ "layouts": { "a": [ { "widgets": [ { "kind": "capture", "config": { "captureKeys": [{{string.Join(",", keys.Select(k => $"\"{k}\""))}}] } } ] } ] } }""")!;
    /// <summary>The person has said yes, and a card asks for these lengths.</summary>
    private async Task Keep(params string[] keys)
    {
        _service.ProfileChanged(Card(keys));
        Assert.True(_service.SetMode(CaptureMode.Always));
        await Until(() => (string?)At("replay.state") == "running");
    }

    [Fact]
    public async Task The_answer_starts_it_and_a_tap_gives_a_file()
    {
        _service.ProfileChanged(Card("clip:30"));
        Assert.Equal(("off", "off", false, "unchecked"), ((string?)At("replay.mode"), (string?)At("replay.state"), (bool)At("replay.asked")!, (string?)At("clips")));
        await Keep("clip:30");
        Assert.Equal(("always", true, "ok", 30, "left"), ((string?)At("replay.mode"), (bool)At("replay.asked")!, (string?)At("clips"), (int)At("replay.holds")!, (string?)At("replay.place")));
        var result = await _service.ClipAsync(30, CaptureOrigin.Card);
        Assert.Equal((null, "clip:30", 30d, (bool?)null), (result.Error, result.Key, result.Seconds, result.Copied));
        Assert.Equal(["Clip 2026-12-28 20-14-05.mp4"], Files());
        var item = Assert.Single(_library.List());
        Assert.Equal((result.Id, CaptureKind.Clip, 640, 320, 30d, 5000), (item.Id, item.Kind, item.Width, item.Height, item.Seconds, item.Bytes));
        Assert.Equal((result.Id, 30d, "running"), ((string?)At("last.id"), (double)At("result.seconds")!, (string?)At("replay.state")));
        Assert.Empty(_shell.Did); // a clip never takes the clipboard
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
        Assert.True(File.Exists(Path.Combine(_folders.Data, "captures", item.Id + ".large.jpg")));
        Assert.True(Assert.Single(_engine.Last.Cuts).Gone); // its seconds are given back
    }

    [Fact]
    public async Task A_clip_says_how_long_it_really_is()
    {
        await Keep("clip:300", "clip:15");
        _engine.Last.Have = 8;
        Assert.Equal(8, (await _service.ClipAsync(null, CaptureOrigin.Key)).Seconds);
        Assert.Equal(("clip:300", 8d), ((string?)At("result.key"), (double)At("result.seconds")!));
    }

    /// <summary>A length of the person's own is kept, cut and named like the fixed ones; the longest in use decides what is kept.</summary>
    [Fact]
    public async Task A_length_of_ones_own_is_saved_as_it_says()
    {
        await Keep("clip:30", "clip:45");
        Assert.Equal(45, (int)At("replay.holds")!);
        Assert.Equal(("clip:45", 45d), (await _service.ClipAsync(45, CaptureOrigin.Card)) is var own ? (own.Key, own.Seconds!.Value) : default);
        Assert.Equal(45, _engine.Last.Plan.Seconds);
    }

    [Fact]
    public async Task A_finger_that_bounces_gives_one_clip()
    {
        await Keep("clip:30", "clip:15");
        var (first, second, other) = (_service.ClipAsync(30, CaptureOrigin.Card), _service.ClipAsync(30, CaptureOrigin.Card), _service.ClipAsync(15, CaptureOrigin.Card));
        Assert.Equal(CaptureError.TooFast, (await second).Error);
        Assert.Null((await first).Error); Assert.Null((await other).Error);
        Assert.NotEqual("tooFast", (string?)At("result.error")); // nothing on the key says so
        _clock.Forward(TimeSpan.FromSeconds(1));
        Assert.Null((await _service.ClipAsync(30, CaptureOrigin.Card)).Error);
        Assert.Equal(3, _library.Count);
    }

    [Theory]
    [InlineData(4)] [InlineData(301)] [InlineData(0)] [InlineData(-30)] [InlineData(3000)]
    public void Another_length_is_refused(int seconds) => Assert.Throws<ArgumentException>(() => { _ = _service.ClipAsync(seconds, CaptureOrigin.Card); });

    [Fact]
    public async Task Nothing_is_saved_while_nothing_is_kept_and_only_the_keyboard_has_to_be_told()
    {
        _service.ProfileChanged(Card("clip:30"));
        foreach (var origin in new[] { CaptureOrigin.Card, CaptureOrigin.Step, CaptureOrigin.Device }) Assert.Equal(CaptureError.NotReady, (await _service.ClipAsync(30, origin)).Error);
        Assert.Null(At("result")); // they say it themselves
        Assert.Equal(CaptureError.NotReady, (await _service.ClipAsync(null, CaptureOrigin.Key)).Error);
        Assert.Equal(("clip:30", "notReady", "off"), ((string?)At("result.key"), (string?)At("result.error"), (string?)At("replay.mode")));
        // Every press is one answer, a second one a new one.
        var first = (long)At("result.at")!;
        _clock.Forward(TimeSpan.FromSeconds(3));
        _service.SetMode(CaptureMode.Games);
        Assert.Equal(("waiting", first), ((string?)At("replay.state"), (long)At("result.at")!));
        Assert.Equal(CaptureError.NotReady, (await _service.ClipAsync(null, CaptureOrigin.Key)).Error);
        Assert.Equal(first + 3000, (long)At("result.at")!);
        Assert.Empty(Files());
        // It is on its way: the key says "one moment".
        _engine.Works = false;
        _world.Playing(("Skyline Drift", Left.Id, true));
        await Until(() => (string?)At("replay.state") == "starting");
        Assert.Equal(CaptureError.NotReady, (await _service.ClipAsync(30, CaptureOrigin.Card)).Error);
        Assert.Equal("notReady", (string?)At("result.error"));
        Session(SessionPresence.LockedHere);
        Assert.Equal(CaptureError.Locked, (await _service.ClipAsync(30, CaptureOrigin.Key)).Error);
    }

    [Fact]
    public async Task The_game_names_the_clip_also_when_it_has_just_ended()
    {
        _service.ProfileChanged(Card("clip:30"));
        _service.SetMode(CaptureMode.Games);
        _world.Playing(("Skyline Drift", Right.Id, true));
        await Until(() => (string?)At("replay.state") == "running");
        await _service.ClipAsync(30, CaptureOrigin.Key);
        _world.Playing(null);
        await Until(() => (string?)At("replay.state") == "held");
        _clock.Forward(TimeSpan.FromSeconds(5));
        await _service.ClipAsync(30, CaptureOrigin.Key);
        Assert.Equal(["Skyline Drift 2026-12-28 20-14-05.mp4", "Skyline Drift 2026-12-28 20-14-10.mp4"], Files());
    }

    [Fact]
    public async Task A_clip_that_could_not_be_saved_keeps_its_seconds_and_goes_into_the_new_folder()
    {
        await Keep("clip:30");
        _free = 0;
        Assert.Equal(CaptureError.Full, (await _service.ClipAsync(30, CaptureOrigin.Card)).Error);
        var cut = Assert.Single(_engine.Last.Cuts);
        Assert.Equal(("clip", "clip:30", "full"), ((string?)At("waiting.kind"), (string?)At("waiting.key"), (string?)At("waiting.error")));
        Assert.False(cut.Gone);
        // Locking drops what is kept, but not what waits; it is only not shown.
        Session(SessionPresence.LockedHere);
        await Until(() => _engine.Last.Dropped);
        Assert.Null(At("waiting"));
        Session(SessionPresence.Unlocked);
        Assert.Equal("clip", (string?)At("waiting.kind"));
        var other = Directory.CreateDirectory(Path.Combine(_folders.Root, "other")).FullName;
        _config.Update(c => c with { ClipFolder = other });
        _free = 1L << 40;
        Assert.True(await _service.RetryAsync());
        Assert.Equal("Clip 2026-12-28 20-14-05.mp4", Path.GetFileName(Assert.Single(Directory.GetFiles(other))));
        Assert.Null(At("waiting"));
        Assert.True(cut.Gone);
        Assert.Equal(1, cut.Written);
    }

    [Fact]
    public async Task What_waits_gives_its_memory_back_after_ten_minutes_or_for_a_newer_one()
    {
        await Keep("clip:30");
        _engine.Last.Write = _ => throw new IOException("the drive is gone");
        await _service.ClipAsync(30, CaptureOrigin.Card);
        var first = _engine.Last.Cuts[0];
        _clock.Forward(TimeSpan.FromSeconds(2));
        await _service.ClipAsync(30, CaptureOrigin.Card);
        Assert.False(first.Gone);
        // A phone never pushes out what the person still wants.
        _clock.Forward(TimeSpan.FromSeconds(2));
        await _service.ClipAsync(30, CaptureOrigin.Device);
        Assert.True(_engine.Last.Cuts[2].Gone);
        Assert.Equal((false, false), (first.Gone, _engine.Last.Cuts[1].Gone));
        for (var more = 0; more < 2; more++) { _clock.Forward(TimeSpan.FromSeconds(2)); await _service.ClipAsync(30, CaptureOrigin.Card); }
        Assert.Equal([true, false, true, false, false], _engine.Last.Cuts.Select(cut => cut.Gone));
        _clock.Forward(CaptureService.Waits);
        Assert.Null(At("waiting"));
        Assert.All(_engine.Last.Cuts, cut => Assert.True(cut.Gone));
        Assert.Empty(Files());
    }

    /// <summary>"Verwerfen": the memory is free at once, and the key stops saying that something is wrong.</summary>
    [Fact]
    public async Task What_the_person_does_not_want_is_gone_at_once()
    {
        await Keep("clip:30");
        _free = 0;
        for (var i = 0; i < 2; i++) { await _service.ClipAsync(30, CaptureOrigin.Card); _clock.Forward(TimeSpan.FromSeconds(2)); }
        Assert.Equal((1, "full"), ((int)At("waiting.more")!, (string?)At("result.error")));
        _service.Discard();
        Assert.Equal((null, null), (At("waiting"), At("result")));
        Assert.All(_engine.Last.Cuts, cut => Assert.True(cut.Gone));
        _free = 1L << 40;
        Assert.False(await _service.RetryAsync());
        _service.Discard(); // nothing there: nothing happens
        // The next one waits its own full time.
        _free = 0;
        await _service.ClipAsync(30, CaptureOrigin.Card);
        _clock.Forward(CaptureService.Waits - TimeSpan.FromSeconds(5));
        Assert.NotNull(At("waiting"));
        Assert.Empty(Files());
    }

    /// <summary>A lock takes the seconds nobody asked for, not the clip somebody tapped for. Switching clips off takes both, and leaves a
    /// screenshot that waits.</summary>
    [Fact]
    public async Task Switching_clips_off_throws_away_the_clip_that_waits_and_no_screenshot()
    {
        await Keep("clip:30", "clip:15");
        _free = 0;
        await _service.ClipAsync(30, CaptureOrigin.Card);
        await _service.ShotAsync("screen:main", CaptureOrigin.Card);
        await _service.ClipAsync(15, CaptureOrigin.Card);
        Assert.Equal(2, (int)At("waiting.more")!);
        Session(SessionPresence.LockedHere);
        Session(SessionPresence.Unlocked);
        Assert.Equal((2, false), ((int)At("waiting.more")!, _engine.Replays[0].Cuts.Exists(cut => cut.Gone)));
        _service.SetMode(CaptureMode.Off);
        Assert.Equal(("shot", null), ((string?)At("waiting.kind"), At("waiting.more")));
        Assert.All(_engine.Replays[0].Cuts, cut => Assert.True(cut.Gone));
        _free = 1L << 40;
        Assert.True(await _service.RetryAsync());
        Assert.Equal(["Screenshot 2026-12-28 20-14-05.png"], Files());
        // With nothing but clips nothing waits any more, and no key says that something went wrong.
        await Keep("clip:30");
        _free = 0;
        _clock.Forward(TimeSpan.FromSeconds(2));
        await _service.ClipAsync(30, CaptureOrigin.Card);
        _service.SetMode(CaptureMode.Off);
        Assert.Equal((null, null), (At("waiting"), At("result")));
    }

    /// <summary>Five minutes in the largest quality are nearly a gigabyte: several of them must not fill the memory.</summary>
    [Fact]
    public async Task Clips_that_wait_never_take_more_memory_than_one_of_the_largest()
    {
        await Keep("clip:30");
        _free = 0;
        _engine.Last.CutBytes = 700_000_000;
        for (var i = 0; i < 2; i++) { await _service.ClipAsync(30, CaptureOrigin.Card); _clock.Forward(TimeSpan.FromSeconds(2)); }
        Assert.Equal([true, false], _engine.Last.Cuts.Select(cut => cut.Gone));
        Assert.Null(At("waiting.more"));
    }

    [Fact]
    public async Task What_is_being_written_again_is_not_taken_away_when_its_time_ends()
    {
        await Keep("clip:30");
        _free = 0;
        await _service.ClipAsync(30, CaptureOrigin.Card);
        var cut = _engine.Last.Cuts[0];
        using var writing = new ManualResetEventSlim();
        using var go = new ManualResetEventSlim();
        _engine.Last.Write = path => { writing.Set(); go.Wait(5000); File.WriteAllBytes(path, new byte[10]); };
        _free = 1L << 40;
        var again = _service.RetryAsync();
        Assert.True(writing.Wait(5000));
        _clock.Forward(CaptureService.Waits);
        Assert.False(cut.Gone);
        go.Set();
        Assert.True(await again);
        Assert.True(cut.Gone);
        Assert.Single(Files());
    }

    [Fact]
    public async Task Clips_are_written_one_after_the_other()
    {
        await Keep("clip:30", "clip:15");
        int now = 0, most = 0;
        _engine.Last.Write = path => { most = Math.Max(most, Interlocked.Increment(ref now)); Thread.Sleep(60); Interlocked.Decrement(ref now); File.WriteAllBytes(path, new byte[10]); };
        var results = await Task.WhenAll(_service.ClipAsync(30, CaptureOrigin.Card), _service.ClipAsync(15, CaptureOrigin.Card));
        Assert.All(results, r => Assert.Null(r.Error));
        Assert.Equal((1, 2), (most, Files().Length));
    }

    [Fact]
    public async Task A_clip_that_ends_after_a_lock_is_saved_but_not_shown()
    {
        await Keep("clip:30");
        _engine.Last.Write = path => { Session(SessionPresence.LockedHere); Session(SessionPresence.Unlocked); File.WriteAllBytes(path, new byte[10]); };
        Assert.Null((await _service.ClipAsync(30, CaptureOrigin.Card)).Error);
        Assert.Single(Files());
        Assert.Equal((null, null), (At("last"), At("result")));
    }

    [Fact]
    public async Task Closing_waits_for_a_clip_that_is_being_written()
    {
        await Keep("clip:30");
        using var writing = new ManualResetEventSlim();
        _engine.Last.Write = path => { writing.Set(); Thread.Sleep(300); File.WriteAllBytes(path, new byte[10]); };
        var clip = _service.ClipAsync(30, CaptureOrigin.Card);
        Assert.True(writing.Wait(5000));
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(5)));
        Assert.Single(Files());
        await clip;
        await _service.DisposeAsync();
        Assert.True(_engine.Last.Dropped && _engine.Disposed);
    }

    [Fact]
    public async Task Off_drops_at_once_and_on_again_remembers_how()
    {
        _service.ProfileChanged(Card("clip:30"));
        _service.SetMode(CaptureMode.Always);
        await Until(() => (string?)At("replay.state") == "running");
        _service.SetMode(CaptureMode.Off);
        Assert.Equal("off", (string?)At("replay.state"));
        await Until(() => _engine.Last.Dropped);
        _service.SetMode(null);
        Assert.Equal("always", (string?)At("replay.mode"));
        // After a crash it stays off until the person tries again.
        _config.Update(c => c with { Crashed = true });
        _service.ProfileChanged(Card("clip:30"));
        Assert.Equal(("off", "crashed"), ((string?)At("replay.state"), (string?)At("replay.reason")));
        _service.SetMode(null);
        await Until(() => (string?)At("replay.state") == "running");
        Assert.Null(At("replay.reason"));
    }

    [Fact]
    public async Task Nothing_of_a_screen_goes_out_with_the_state()
    {
        await Keep("clip:30");
        _world.Playing(("Skyline Drift", Left.Id, true));
        await _service.ClipAsync(30, CaptureOrigin.Card);
        var replay = _service.State()["replay"]!.ToJsonString() + _service.State()["last"]!.ToJsonString() + _service.State()["result"]!.ToJsonString();
        Assert.DoesNotContain("Skyline", replay);
        Assert.DoesNotContain("DISPLAY", replay);
        Assert.DoesNotContain(_folders.Root.Split('\\')[^1], replay);
    }
}

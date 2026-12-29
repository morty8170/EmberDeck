using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>What the mouse has chosen (capture-design 12.8). Two screens beside each other, the right one lower and smaller.</summary>
public sealed class AreaSelectionTests
{
    private static readonly PixelRect Left = new(0, 0, 2560, 1440), Right = new(2560, 200, 1920, 1080), Front = new(100, 100, 800, 600), Behind = new(500, 300, 3000, 900);
    private readonly AreaSelection _selection = new([Left, Right], [Front, Behind]);

    [Fact]
    public void A_click_takes_the_window_in_front_as_far_as_it_lies_on_this_screen()
    {
        _selection.Press(600, 400);
        Assert.Equal(Front, _selection.Release(602, 403)); // a hand is never quite still
        Assert.Equal(new PixelRect(500, 300, 2060, 900), Click(1000, 400));
        Assert.Equal(new PixelRect(2560, 300, 940, 900), Click(3000, 400));
        Assert.Equal(Left, Click(10, 1400)); // no window there: the whole screen
        Assert.Null(Click(3000, 50)); // beside every screen
        PixelRect? Click(int x, int y) { _selection.Press(x, y); return _selection.Release(x, y); }
    }

    [Fact]
    public void A_drag_takes_the_area_in_any_direction_and_never_reaches_another_screen()
    {
        _selection.Press(300, 500);
        Assert.False(_selection.Dragging);
        Assert.Equal(Front, _selection.Move(303, 502)); // still a click
        Assert.Equal(new PixelRect(200, 450, 101, 51), _selection.Move(200, 450));
        Assert.True(_selection.Dragging);
        Assert.Equal(new PixelRect(300, 500, 401, 201), _selection.Release(700, 700));
        Assert.False(_selection.Dragging);
        _selection.Press(2500, 300);
        Assert.Equal(new PixelRect(2500, 300, 60, 101), _selection.Release(2900, 400));
        // A drag back to nearly nothing is the click it looks like.
        _selection.Press(600, 400); _selection.Move(700, 500);
        Assert.Equal(Front, _selection.Release(603, 404));
        // Letting go without having pressed here takes nothing (the button was down before the windows came).
        Assert.Null(_selection.Release(600, 400));
        Assert.Equal(Front, _selection.Move(600, 400)); // before a press the window below the mouse is shown
    }

    /// <summary>The overlay of a game or a chat lies over everything and lets the mouse through: a click means the window below.</summary>
    [Theory]
    [InlineData(0x0, false, null, true)] [InlineData(0x80008, false, (byte)255, true)] [InlineData(0x80000, false, (byte)1, true)] // an ordinary one, one on top, a very faint one
    [InlineData(0x20, false, null, false)] [InlineData(0x80028, false, (byte)255, false)] // lets the mouse through
    [InlineData(0x80000, false, (byte)0, false)] [InlineData(0x0, true, null, false)] // not to be seen, hidden by Windows
    public void A_click_never_means_a_window_nobody_can_click_or_see(long style, bool cloaked, byte? alpha, bool counts) =>
        Assert.Equal(counts, EmberDeck.Services.Capture.Interop.WinUser.CanBeMeant(style, cloaked, alpha));

    [Fact]
    public void The_picture_is_cut_where_the_screen_was_chosen()
    {
        var screen = new MonitorInfo("a", @"\\.\DISPLAY1", true, 100, 50, 8, 4);
        var pixels = new byte[8 * 4 * 4];
        for (var i = 0; i < 32; i++) pixels[i * 4] = (byte)i;
        var cut = new AreaPick(new AreaStill(screen, new CapturedPicture(8, 4, pixels)), new PixelRect(102, 51, 3, 2)).Cut();
        Assert.Equal((3, 2), (cut.Width, cut.Height));
        Assert.Equal([10, 11, 12, 18, 19, 20], Enumerable.Range(0, 6).Select(i => (int)cut.Pixels[i * 4]));
        // A picture of another size than the screen: the same place in it.
        var half = new AreaPick(new AreaStill(screen with { Width = 16, Height = 8 }, new CapturedPicture(8, 4, pixels)), new PixelRect(104, 52, 6, 4)).Cut();
        Assert.Equal((3, 2, 10), (half.Width, half.Height, half.Pixels[0]));
    }

    /// <summary>Drawn into a picture, without a window: dark everywhere but in the choice.</summary>
    [Fact]
    public void The_choice_is_bright_and_everything_else_dark()
    {
        Exception? wrong = null;
        var thread = new Thread(() =>
        {
            try
            {
                var screen = new MonitorInfo("a", @"\\.\DISPLAY1", true, 2560, 200, 600, 300);
                var view = new AreaView(new AreaStill(screen, FakeEngine.Plain(600, 300, 200, 100, 60)), "Drag");
                view.Measure(new Size(400, 200)); view.Arrange(new Rect(0, 0, 400, 200)); // a screen scaled to 150 %
                (byte R, byte G) At(int x, int y)
                {
                    view.UpdateLayout();
                    var picture = new RenderTargetBitmap(400, 200, 96, 96, PixelFormats.Pbgra32);
                    picture.Render(view);
                    var pixel = new byte[4];
                    picture.CopyPixels(new Int32Rect(x, y, 1, 1), pixel, 4, 0);
                    return (pixel[2], pixel[1]);
                }
                Assert.InRange(At(20, 20).R, 85, 95); // 45 % of 200
                view.Show(new PixelRect(2560 + 150, 200 + 75, 300, 150), sized: true, hintHere: true);
                Assert.Equal((200, 100), ((int)At(200, 100).R, (int)At(200, 100).G));
                Assert.InRange(At(20, 20).R, 85, 95);
                Assert.InRange(At(90, 100).R, 85, 95); // one step beside it
                Assert.InRange(At(178, 160).R, 15, 45); // the line that explains it, near the lower edge
                view.Show(new PixelRect(2560 + 150, 200 + 75, 300, 150), sized: true, hintHere: false);
                Assert.InRange(At(178, 160).R, 85, 95); // the mouse is on another screen
            }
            catch (Exception ex) { wrong = ex; }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        Assert.True(thread.Join(20_000));
        Assert.Null(wrong);
    }
}

/// <summary>The window over a screen, really opened, but far outside of every screen, where nobody sees it. On request only.</summary>
[Collection(DesktopCollection.Name)]
public sealed class AreaWindowTests(Xunit.Abstractions.ITestOutputHelper output)
{
    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int what);
    [DllImport("user32.dll")] private static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] private static extern int GetWindowRect(nint window, int[] edges);
    [DllImport("user32.dll")] private static extern nint GetWindowLongPtrW(nint window, int what);
    [DllImport("user32.dll")] private static extern int GetWindowDisplayAffinity(nint window, out uint affinity);

    [CaptureDeviceFact]
    public void It_covers_its_screen_to_the_pixel_takes_no_keyboard_and_is_left_out_of_captures()
    {
        Exception? wrong = null;
        var said = "";
        var thread = new Thread(() =>
        {
            try
            {
                // Windows makes no window larger than all screens together.
                int width = GetSystemMetrics(78 /* SM_CXVIRTUALSCREEN */), height = GetSystemMetrics(79);
                var screen = new MonitorInfo("a", @"\\.\DISPLAY9", false, -30000, -30000, width, height);
                var front = GetForegroundWindow();
                var pointer = (X: -29000, Y: -29500);
                var selection = new AreaSelection([PixelRect.Of(screen)], [new PixelRect(-29800, -29800, 1600, 900)]);
                PixelRect? ended = null;
                var began = System.Diagnostics.Stopwatch.StartNew();
                var window = new AreaWindow(new AreaStill(screen, FakeEngine.Plain(width, height, 90, 120, 60)), selection, hint: true, () => pointer, () => { }, chosen => ended = chosen);
                window.Show();
                Wait();
                var opened = began.ElapsedMilliseconds;
                var handle = new System.Windows.Interop.WindowInteropHelper(window).Handle;
                var edges = new int[4];
                Assert.NotEqual(0, GetWindowRect(handle, edges));
                Assert.Equal([-30000, -30000, -30000 + width, -30000 + height], edges);
                Assert.Equal(0x08000080, GetWindowLongPtrW(handle, -20) & 0x08000080);
                Assert.NotEqual(0, GetWindowDisplayAffinity(handle, out var affinity));
                Assert.Equal(0x11u, affinity);
                Assert.NotEqual(handle, GetForegroundWindow());
                if (front != 0) Assert.False(window.IsActive);
                began.Restart();
                selection.Press(pointer.X, pointer.Y);
                for (var i = 0; i < 60; i++) { pointer = (pointer.X + 9, pointer.Y + 5); window.Follow(); Wait(); }
                said = $"{width} x {height}: open after {opened} ms, one step of the mouse {began.ElapsedMilliseconds / 60.0:0.0} ms";
                Assert.True(began.ElapsedMilliseconds / 60 < 34, said);
                window.Close();
                Assert.Null(ended);
            }
            catch (Exception ex) { wrong = ex; }
            finally { System.Windows.Threading.Dispatcher.CurrentDispatcher.InvokeShutdown(); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        Assert.True(thread.Join(30_000));
        output.WriteLine("MEASURED " + said);
        Assert.Null(wrong);
        static void Wait() => System.Windows.Threading.Dispatcher.CurrentDispatcher.Invoke(() => { }, System.Windows.Threading.DispatcherPriority.ApplicationIdle);
    }

    /// <summary>In every run, and nothing is shown: the window gets its handle and its place far outside of every screen, but never appears.</summary>
    [Fact]
    public void Before_it_shows_it_is_left_out_of_captures_and_can_never_take_the_keyboard()
    {
        Exception? wrong = null;
        var thread = new Thread(() =>
        {
            try
            {
                var screen = new MonitorInfo("a", @"\\.\DISPLAY9", false, -30000, -30000, 640, 360);
                var window = new AreaWindow(new AreaStill(screen, FakeEngine.Plain(640, 360, 90, 120, 60)), new AreaSelection([PixelRect.Of(screen)], []), hint: false, () => (0, 0), () => { }, _ => { });
                var handle = new System.Windows.Interop.WindowInteropHelper(window).EnsureHandle();
                Assert.False(window.IsVisible);
                Assert.Equal(0x08000080, GetWindowLongPtrW(handle, -20) & 0x08000080); // WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW
                Assert.NotEqual(0, GetWindowDisplayAffinity(handle, out var affinity));
                Assert.Equal(0x11u, affinity); // WDA_EXCLUDEFROMCAPTURE
                Assert.Equal((false, false, true), (window.ShowActivated, window.Focusable, window.Topmost));
                window.Close();
            }
            catch (Exception ex) { wrong = ex; }
            finally { System.Windows.Threading.Dispatcher.CurrentDispatcher.InvokeShutdown(); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        Assert.True(thread.Join(20_000));
        Assert.Null(wrong);
    }

    /// <summary>Reads the desktop, changes nothing: frames from front to back, none of our own.</summary>
    [CaptureDeviceFact]
    public void The_windows_that_can_be_seen_are_found()
    {
        var frames = new AreaOverlay().Windows();
        output.WriteLine($"MEASURED {frames.Count} windows");
        Assert.All(frames, frame => Assert.True(frame.Width > 0 && frame.Height > 0));
    }
}

/// <summary>From the key to the saved part of a screen, with somebody who chooses by program.</summary>
public sealed class CaptureAreaTests : IAsyncLifetime
{
    private static readonly MonitorInfo Left = new(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 800, 400), Right = new(@"\\?\DISPLAY#BBB2222#2#{x}", @"\\.\DISPLAY2", false, 800, 0, 800, 400),
        Panel = new(@"\\?\DISPLAY#CCC3333#3#{x}", @"\\.\DISPLAY3", false, 0, 400, 800, 480);
    /// <summary>Chooses when the test says so.</summary>
    private sealed class Picker : IAreaPicker
    {
        public readonly List<(string[] Screens, bool Hint)> Asked = [];
        public Func<IReadOnlyList<AreaStill>, AreaPick?>? Choose;
        public readonly TaskCompletionSource Shown = new();
        public volatile bool Cancelled;
        public IReadOnlyList<PixelRect> Windows() => [new(10, 10, 100, 100)];
        public async Task<AreaPick?> PickAsync(IReadOnlyList<AreaStill> stills, IReadOnlyList<PixelRect> windows, bool hint, CancellationToken cancel)
        {
            Assert.Single(windows);
            Asked.Add(([.. stills.Select(s => s.Screen.Id)], hint));
            Shown.TrySetResult();
            if (Choose != null) return Choose(stills);
            try { await Task.Delay(Timeout.Infinite, cancel); } catch (OperationCanceledException) { Cancelled = true; }
            return null;
        }
    }
    private readonly CaptureFolders _folders = new();
    private readonly FakeShell _shell = new();
    private readonly FakeEngine _engine = new();
    private readonly FakeClock _clock = new();
    private readonly Picker _picker = new();
    private readonly CaptureConfig _config;
    private readonly CaptureLibrary _library;
    private readonly CaptureWorld _world;
    private readonly CaptureService _service;
    private SessionPresence _session = SessionPresence.Unlocked;

    public CaptureAreaTests()
    {
        _config = new CaptureConfig(Path.Combine(_folders.Data, "capture.json"));
        _library = new CaptureLibrary(_shell, _folders.Data, _ => true);
        _world = new CaptureWorld(() => _session, false, () => null, () => false, 32L << 30);
        _world.Screens([Left, Right, Panel]);
        _world.Deck(Panel.Id);
        _service = new(_engine, _config, new CaptureFiles(_ => 1L << 40, _ => _folders.Pictures, () => []), _library, _shell, _world, _clock, _picker);
    }
    public Task InitializeAsync() => Task.CompletedTask;
    public async Task DisposeAsync() { await _service.DisposeAsync(); _folders.Dispose(); }
    private JsonNode? At(string path) => path.Split('.').Aggregate((JsonNode?)_service.State(), (node, name) => node?[name]);

    [Fact]
    public async Task A_part_of_a_screen_is_saved_like_a_screenshot()
    {
        _picker.Choose = stills => new AreaPick(stills.Single(s => s.Screen == Right), new PixelRect(900, 50, 120, 80));
        var result = await _service.AreaAsync();
        Assert.Equal(("area", null, true), (result!.Key, result.Error, result.Copied));
        Assert.Equal([Left.Id, Right.Id], _picker.Asked[0].Screens); // never over the deck: its key has to be able to cancel
        Assert.Equal((120, 80, CaptureKind.Shot), (_library.List()[0].Width, _library.List()[0].Height, _library.List()[0].Kind));
        Assert.Equal((120, 80), (_shell.Copied!.Width, _shell.Copied.Height));
        Assert.Null(At("busy"));
    }

    [Fact]
    public async Task While_somebody_chooses_the_key_says_so_and_a_second_tap_ends_it()
    {
        var choosing = _service.AreaAsync();
        await _picker.Shown.Task;
        Assert.Equal(("area", "area"), ((string?)At("busy.kind"), (string?)At("busy.key")));
        Assert.Null(await _service.AreaAsync()); // one at a time
        // A screenshot meanwhile goes its own way.
        Assert.Null((await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        _service.Cancel();
        Assert.Null(await choosing);
        Assert.True(_picker.Cancelled);
        Assert.Null(At("busy"));
        Assert.Equal(1, _library.Count);
        _service.Cancel(); // nothing is open any more
    }

    [Theory] [InlineData("lock")] [InlineData("a game")] [InlineData("late lock")] [InlineData("sleep")] [InlineData("unplugged")] [InlineData("a minute")]
    public async Task Choosing_ends_by_itself(string how)
    {
        var choosing = _service.AreaAsync();
        await _picker.Shown.Task;
        switch (how)
        {
            case "lock": _session = SessionPresence.LockedHere; _world.Session(); break;
            case "late lock": _world.Session(); break; // locked and back before anybody said so
            case "a game": _world.Playing(("Skyline Drift", Right.Id, true)); break;
            case "sleep": _world.Sleep(); break;
            case "unplugged": _world.Screens([Left, Panel]); break;
            default: _clock.Forward(CaptureService.ChooseWithin); break;
        }
        Assert.Null(await choosing.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal(0, _library.Count);
    }

    [Fact]
    public async Task A_choice_in_the_moment_of_a_lock_saves_nothing_from_before_it()
    {
        _picker.Choose = stills => { _world.Session(); return new AreaPick(stills[0], new PixelRect(0, 0, 50, 50)); };
        Assert.Null(await _service.AreaAsync());
        Assert.Equal(0, _library.Count);
    }

    [Fact]
    public async Task With_a_game_in_front_nothing_lies_over_it_and_its_whole_screen_is_taken()
    {
        _world.Playing(("Skyline Drift", Right.Id, true));
        var result = await _service.AreaAsync().WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal(("area", null), (result!.Key, result.Error));
        Assert.Empty(_picker.Asked);
        Assert.Equal([Right.Id], _engine.Asked);
        Assert.StartsWith("Skyline Drift ", Path.GetFileName(Assert.Single(Directory.GetFiles(_folders.Pictures, "*", SearchOption.AllDirectories))));
        // One in the background is no reason.
        _world.Playing(("Skyline Drift", Right.Id, false));
        _picker.Choose = _ => null;
        await _service.AreaAsync();
        Assert.Single(_picker.Asked);
    }

    /// <summary>No test can put windows over somebody's screens or photograph them.</summary>
    [Fact]
    public async Task A_copy_that_a_program_drives_shows_no_windows_and_takes_nothing()
    {
        var world = new CaptureWorld(() => SessionPresence.Unlocked, true, () => null, () => false, 32L << 30);
        world.Screens([Left, Right]);
        await using var service = new CaptureService(_engine, _config, new CaptureFiles(_ => 1L << 40, _ => _folders.Pictures, () => []), _library, _shell, world, _clock, _picker);
        Assert.Null(await service.AreaAsync().WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal((0, 0), (_picker.Asked.Count, _engine.Asked.Count));
    }

    [Fact]
    public async Task How_it_works_is_said_the_first_five_times()
    {
        _picker.Choose = _ => null;
        for (var i = 0; i < 7; i++) await _service.AreaAsync();
        Assert.Equal([true, true, true, true, true, false, false], _picker.Asked.Select(a => a.Hint));
        Assert.Null(At("result")); // cancelled is no failure
    }

    [Fact]
    public async Task One_screen_that_cannot_be_captured_leaves_the_others()
    {
        _picker.Choose = _ => null;
        _engine.Take = screen => screen == Left ? throw new CaptureException(CaptureError.Failed) : Task.FromResult(FakeEngine.Plain(8, 4, 1, 1, 1));
        await _service.AreaAsync();
        Assert.Equal([Right.Id], _picker.Asked[0].Screens);
        _engine.Take = _ => throw new CaptureException(CaptureError.Failed);
        Assert.Equal(CaptureError.Failed, (await _service.AreaAsync())!.Error);
        Assert.Equal(("area", "failed"), ((string?)At("result.key"), (string?)At("result.error")));
    }

    [Fact]
    public async Task The_only_screen_is_chosen_from_although_the_deck_lies_on_it_and_a_locked_pc_shows_nothing()
    {
        _picker.Choose = _ => null;
        _world.Screens([Panel]);
        await _service.AreaAsync();
        Assert.Equal([Panel.Id], _picker.Asked[0].Screens);
        _session = SessionPresence.LockedHere;
        Assert.Null(await _service.AreaAsync());
        Assert.Single(_picker.Asked);
    }
}

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>A test that really captures: only a window it has opened itself, never a screen. It needs
/// a desktop and a graphics card, so it runs only on request (EMBERDECK_CAPTURE_TESTS=1), in a run of its own.</summary>
public sealed class CaptureWindowFactAttribute : FactAttribute
{
    public const string Variable = "EMBERDECK_CAPTURE_TESTS";
    public CaptureWindowFactAttribute() { if (Environment.GetEnvironmentVariable(Variable) != "1") Skip = $"Opens and captures a window of its own; runs only with {Variable}=1."; }
}

/// <summary>A window with eight colours beside each other that nobody sees: outside of every screen, no taskbar button, no focus.</summary>
internal sealed class ColourWindow : IDisposable
{
    public static readonly (byte R, byte G, byte B)[] Colours = [(255, 255, 255), (0, 0, 0), (255, 0, 0), (0, 255, 0), (0, 0, 255), (128, 128, 128), (200, 120, 40), (30, 90, 160)];
    private const int Away = -20000;
    private readonly Thread _thread;
    private Window _window = null!;
    private Dispatcher _dispatcher = null!;
    public nint Handle { get; private set; }

    public ColourWindow(int width = 640, int height = 320)
    {
        using var shown = new ManualResetEventSlim();
        _thread = new Thread(() =>
        {
            _dispatcher = Dispatcher.CurrentDispatcher;
            _window = new Window
            {
                WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, ShowInTaskbar = false, ShowActivated = false, Focusable = false,
                // Windows draws an ordinary window only where a screen is; a layered one is handed over whole, wherever it lies.
                AllowsTransparency = true, WindowStartupLocation = WindowStartupLocation.Manual, Left = Away, Top = Away,
                Width = width, Height = height, Content = Picture(Colours),
            };
            // HWND_BOTTOM, SWP_NOACTIVATE.
            _window.SourceInitialized += (_, _) => { Handle = new WindowInteropHelper(_window).Handle; _ = SetWindowPos(Handle, 1, Away, Away, width, height, 0x0010); };
            _window.ContentRendered += (_, _) => { _ = SetWindowPos(Handle, 1, Away, Away, width, height, 0x0010); shown.Set(); };
            _window.Closed += (_, _) => _dispatcher.BeginInvokeShutdown(DispatcherPriority.Background);
            _window.Show();
            Dispatcher.Run();
        }) { IsBackground = true, Name = "test window" };
        _thread.SetApartmentState(ApartmentState.STA);
        _thread.Start();
        Assert.True(shown.Wait(TimeSpan.FromSeconds(20)), "The window did not appear.");
    }
    private static UIElement Picture((byte R, byte G, byte B)[] colours)
    {
        var row = new System.Windows.Controls.Primitives.UniformGrid { Rows = 1, SnapsToDevicePixels = true };
        foreach (var (r, g, b) in colours) row.Children.Add(new System.Windows.Controls.Border { Background = new SolidColorBrush(Color.FromRgb(r, g, b)) });
        return row;
    }
    [DllImport("user32.dll", ExactSpelling = true)] private static extern int SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint flags);
    public void Show(params (byte R, byte G, byte B)[] colours) => _dispatcher.Invoke(() => _window.Content = Picture(colours));
    public void Resize(int width, int height) => _ = SetWindowPos(Handle, 0, 0, 0, width, height, 0x0010 | 0x0004 | 0x0002);
    public void Close() { if (!_dispatcher.HasShutdownStarted) _dispatcher.Invoke(_window.Close); }
    public void Dispose() { Close(); _thread.Join(5000); }

    /// <summary>The colour in the middle of each of <paramref name="count"/> fields.</summary>
    public static (int R, int G, int B)[] Read(CapturedPicture picture, int count = 8) =>
        [.. Enumerable.Range(0, count).Select(i => (picture.Height / 2 * picture.Width + (2 * i + 1) * picture.Width / (2 * count)) * 4).Select(at => ((int)picture.Pixels[at + 2], (int)picture.Pixels[at + 1], (int)picture.Pixels[at]))];
}

[Collection(DesktopCollection.Name)]
public sealed class CaptureWindowTests(Xunit.Abstractions.ITestOutputHelper output)
{
    private static readonly (int, int, int)[] Expected = [.. ColourWindow.Colours.Select(c => ((int)c.R, (int)c.G, (int)c.B))];
    private static CaptureDevice Card()
    {
        using var factory = Dxgi.CreateFactory();
        using var first = factory.AdapterAt(0)!;
        return CaptureDevice.On(first.Describe().Luid);
    }

    [CaptureWindowFact]
    public void The_colours_of_a_window_are_exact_also_through_half_floats()
    {
        using var window = new ColourWindow();
        var watch = Stopwatch.StartNew();
        using var on = Card();
        foreach (var hdr in new[] { false, true })
        {
            using var source = WgcSource.OfWindow(on, window.Handle, new(Hdr: hdr));
            var picture = ScreenshotTaker.Read(on, source, hdr ? 1 : null, default);
            output.WriteLine($"half floats {hdr}: {picture.Width} x {picture.Height} after {watch.ElapsedMilliseconds} ms");
            Assert.Equal(source.Size, (picture.Width, picture.Height));
            Assert.All(ColourWindow.Read(picture).Zip(Expected), p => Assert.True(Math.Abs(p.First.R - p.Second.Item1) <= 1 && Math.Abs(p.First.G - p.Second.Item2) <= 1 && Math.Abs(p.First.B - p.Second.Item3) <= 1, $"{hdr}: {p}"));
            Assert.All(picture.Pixels.Chunk(4), p => Assert.Equal(255, p[3]));
            watch.Restart();
        }
    }

    [CaptureWindowFact]
    public void A_picture_that_stands_still_comes_again_after_every_change()
    {
        // Windows sends a new picture only when something moves. After HDR or the resolution was switched nothing has to.
        using var window = new ColourWindow();
        using var on = Card();
        using var source = WgcSource.OfWindow(on, window.Handle, new());
        source.Wait(TimeSpan.FromSeconds(1), default)!.Dispose();
        Thread.Sleep(200); source.Next(long.MaxValue)?.Dispose(); // all is quiet
        var missing = new List<string>();
        for (var i = 0; i < 10; i++)
        {
            source.Switch(i % 2 == 0);
            using (var after = source.Wait(TimeSpan.FromSeconds(1), default)) if (after == null) missing.Add("switched " + i);
            var width = 640 + (i % 2 == 0 ? 200 : 0);
            window.Resize(width, 320);
            var watch = Stopwatch.StartNew(); var there = false;
            while (!there && watch.ElapsedMilliseconds < 1000) { using var after = source.Wait(TimeSpan.FromMilliseconds(200), default); there = after?.Width == source.Size.Width && after.Texture.Describe().Width == after.Width && source.Size.Width != (i % 2 == 0 ? 640 : 840); }
            if (!there) missing.Add("resized " + i);
        }
        Assert.Empty(missing);
        Assert.Null(source.Broken);
    }

    [CaptureWindowFact]
    public void It_goes_on_after_another_picture_kind_and_another_size_and_says_when_the_window_is_gone()
    {
        using var window = new ColourWindow();
        using var on = Card();
        using var source = WgcSource.OfWindow(on, window.Handle, new());
        var before = SynchApi.Now;
        using (var first = source.Wait(TimeSpan.FromSeconds(1), default)) Assert.InRange(first!.At, before - 10_000_000, SynchApi.Now + 1_000_000); // the same clock

        window.Show((255, 0, 0), (0, 0, 255));
        Assert.Equal([(255, 0, 0), (0, 0, 255)], Until("other colours", p => ColourWindow.Read(p, 2)[0] == (255, 0, 0), null));

        source.Switch(true);
        window.Show((0, 255, 0), (0, 0, 0));
        Assert.Equal([(0, 255, 0), (0, 0, 0)], Until("half floats", p => ColourWindow.Read(p, 2)[0] == (0, 255, 0), 1));

        var size = source.Size;
        window.Resize(960, 320);
        Assert.Equal([(0, 255, 0), (0, 0, 0)], Until("larger", p => p.Width > size.Width, 1));
        Assert.True(source.Size.Width > size.Width);

        Assert.False(source.Gone);
        window.Close();
        var watch = Stopwatch.StartNew();
        while (!source.Gone && watch.ElapsedMilliseconds < 3000) Thread.Sleep(5);
        output.WriteLine($"gone after {watch.ElapsedMilliseconds} ms");
        Assert.True(source.Gone);
        source.Next(long.MaxValue)?.Dispose();
        Assert.Null(source.Wait(TimeSpan.FromSeconds(5), default));
        Assert.Null(source.Broken);

        (int, int, int)[] Until(string what, Func<CapturedPicture, bool> there, double? white)
        {
            for (var tries = 0; tries < 6; tries++)
                try { var picture = ScreenshotTaker.Read(on, source, white, default); if (there(picture)) return ColourWindow.Read(picture, 2); }
                catch (CaptureException ex) when (ex.Error == CaptureError.NoPicture) { /* nothing new was drawn yet */ }
            throw new TimeoutException($"The new picture never came: {what}, {source.Size}, {source.Broken?.Message}");
        }
    }

    [CaptureWindowFact]
    public void Twenty_captures_leave_nothing_behind()
    {
        using var window = new ColourWindow();
        static (int Handles, int Threads) Now() { using var self = Process.GetCurrentProcess(); return (self.HandleCount, self.Threads.Count); }
        void Take(int times)
        {
            for (var i = 0; i < times; i++)
            {
                using var on = Card();
                using var source = WgcSource.OfWindow(on, window.Handle, new());
                _ = ScreenshotTaker.Read(on, source, null, default);
            }
        }
        Take(6); // Windows' own parts are loaded by now
        Thread.Sleep(1500);
        var before = Now();
        Take(20);
        // No collection is needed: until the picture's surface was given back, 570 handles and a whole device stayed with each.
        // Windows itself clears up a moment later.
        var watch = Stopwatch.StartNew();
        var after = Now();
        while (watch.ElapsedMilliseconds < 5000 && (after.Handles - before.Handles > 100 || after.Threads > before.Threads + 4)) { Thread.Sleep(100); after = Now(); }
        output.WriteLine($"handles {before.Handles} to {after.Handles}, threads {before.Threads} to {after.Threads}, after {watch.ElapsedMilliseconds} ms");
        Assert.InRange(after.Handles - before.Handles, int.MinValue, 100);
        Assert.InRange(after.Threads - before.Threads, int.MinValue, 4);
    }
}

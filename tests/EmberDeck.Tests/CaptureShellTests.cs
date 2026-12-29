using System.Runtime.InteropServices;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>These tests use the desktop of the person running them, one after the other and with nothing beside them.</summary>
[CollectionDefinition(Name, DisableParallelization = true)]
public sealed class DesktopCollection { public const string Name = "the desktop, on request"; }

/// <summary>The recycle bin, the clipboard and the whole way of a screenshot with Windows itself. On request only
/// (<see cref="CaptureWindowFactAttribute"/>). Files are of the test and leave the bin again; the clipboard is one of its own, in
/// a window station nobody sees, so what the person has copied stays untouched.</summary>
[Collection(DesktopCollection.Name)]
public sealed class CaptureShellTests(Xunit.Abstractions.ITestOutputHelper output)
{
    [CaptureWindowFact]
    public void A_file_goes_into_the_recycle_bin_or_stays_where_it_is()
    {
        using var folders = new CaptureFolders();
        var path = Path.Combine(folders.Pictures, "EmberDeck test ä.png");
        File.WriteAllBytes(path, [1, 2, 3]);
        OnSta(() =>
        {
            Assert.False(ShObjIdl.Recycle(path, out var nowhere, allowed: false));
            Assert.Null(nowhere);
            Assert.True(File.Exists(path)); // Windows would have deleted it for good

            using (File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read)) Assert.ThrowsAny<Exception>(() => ShObjIdl.Recycle(path, out _));
            Assert.True(File.Exists(path));

            Assert.True(ShObjIdl.Recycle(path, out var moved));
            Assert.False(File.Exists(path));
            Forget(moved);
            Assert.ThrowsAny<Exception>(() => ShObjIdl.Recycle(path, out _)); // it is gone
        });
        var shell = new WindowsCaptureShell();
        Assert.True(shell.HasBin(path));
        Assert.Throws<CaptureException>(() => shell.Recycle(path));
    }

    /// <summary>Takes the test's file out of the bin again: the content and the note beside it.</summary>
    private static void Forget(string? moved)
    {
        Assert.Contains(@"\$Recycle.Bin\", moved, StringComparison.OrdinalIgnoreCase);
        var name = Path.GetFileName(moved!);
        Assert.StartsWith("$R", name);
        File.Delete(moved!);
        File.Delete(Path.Combine(Path.GetDirectoryName(moved!)!, "$I" + name[2..]));
    }

    private static void OnSta(Action work, bool plain = false)
    {
        Exception? error = null;
        var thread = new Thread(() => { try { work(); } catch (Exception ex) { error = ex; } });
        thread.SetApartmentState(plain ? ApartmentState.MTA : ApartmentState.STA); // an STA thread has a window and cannot change its desktop
        thread.Start(); thread.Join();
        if (error != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Throw(error);
    }

    [CaptureWindowFact]
    public void The_clipboard_holds_exactly_what_was_put_in() => OnSta(() =>
    {
        var before = GetProcessWindowStation();
        var station = CreateWindowStationW(null, 0, 0x37F /* WINSTA_ALL_ACCESS */, 0);
        Assert.NotEqual(0, station);
        try
        {
            Assert.NotEqual(0, SetProcessWindowStation(station));
            Assert.NotEqual(0, SetThreadDesktop(CreateDesktopW("test", 0, 0, 0, 0x1FF /* all rights */, 0)));
            // The person's clipboard belongs to WinSta0. Nothing below runs there.
            Assert.NotEqual("WINSTA0", Name(GetProcessWindowStation()).ToUpperInvariant());

            var picture = FakeEngine.Plain(3, 2, 200, 120, 40);
            var png = CaptureImages.Png(picture);
            Assert.True(ClipboardApi.TrySet(WindowsCaptureShell.Contents(picture, png)));
            Assert.Equal(png, Read(RegisterClipboardFormatW("PNG"))[..png.Length]);
            Assert.Equal(WindowsCaptureShell.Contents(picture, png)[1].Bytes, Read(8));
            Assert.Equal([0, 0, 0, 0], Read(RegisterClipboardFormatW("CanUploadToCloudClipboard"))[..4]);
            Assert.NotEqual(0, IsClipboardFormatAvailable(2)); // Windows makes CF_BITMAP out of it by itself

            Assert.True(ClipboardApi.TrySet(WindowsCaptureShell.Contents(@"D:\Clips\ä.mp4")));
            Assert.Equal(0, IsClipboardFormatAvailable(8)); // what was there before is gone
            Assert.NotEmpty(Read(15));

            // Another program holds it: nothing changes, and it says so.
            using var held = new ManualResetEventSlim(); using var enough = new ManualResetEventSlim();
            var other = new Thread(() => { if (OpenClipboard(0) != 0) held.Set(); enough.Wait(10_000); _ = CloseClipboard(); });
            other.Start();
            Assert.True(held.Wait(5000));
            Assert.False(ClipboardApi.TrySet(WindowsCaptureShell.Contents(picture, png)));
            enough.Set(); other.Join();
            Assert.NotEqual(0, IsClipboardFormatAvailable(15));
        }
        finally { _ = SetProcessWindowStation(before); }
    }, plain: true);

    private static byte[] Read(uint format)
    {
        Assert.NotEqual(0, OpenClipboard(0));
        try
        {
            var memory = GetClipboardData(format);
            Assert.NotEqual(0, memory);
            var bytes = new byte[(int)GlobalSize(memory)];
            Marshal.Copy(GlobalLock(memory), bytes, 0, bytes.Length);
            _ = GlobalUnlock(memory);
            return bytes;
        }
        finally { _ = CloseClipboard(); }
    }
    private static string Name(nint of) { var text = new char[256]; Assert.NotEqual(0, GetUserObjectInformationW(of, 2, text, 512, out var length)); return new string(text, 0, length / 2 - 1); }

    [CaptureWindowFact]
    public async Task A_window_becomes_a_saved_listed_and_deleted_screenshot()
    {
        using var folders = new CaptureFolders();
        using var window = new ColourWindow(1600, 900);
        var bin = new BinShell();
        var library = new CaptureLibrary(bin, folders.Data);
        var world = new CaptureWorld(() => SessionPresence.Unlocked, false, () => null, () => false, 32L << 30);
        world.Screens([new MonitorInfo("test", "test", true, 0, 0, 1600, 900)]);
        // The engine captures the window of the test instead of a screen; everything else is real.
        var engine = new FakeEngine { Take = _ => Task.Run(() => { using var on = Card(); using var source = WgcSource.OfWindow(on, window.Handle, new()); return ScreenshotTaker.Read(on, source, null, default); }) };
        await using var service = new CaptureService(engine, new CaptureConfig(Path.Combine(folders.Data, "capture.json")), new CaptureFiles(null, _ => folders.Pictures, () => []), library, bin, world, TimeProvider.System);

        for (var i = 0; i < 3; i++)
        {
            var watch = System.Diagnostics.Stopwatch.StartNew(); long shown = 0;
            void Look() { if (shown == 0 && service.State()["busy"]?["id"] != null) shown = watch.ElapsedMilliseconds; }
            service.Changed += Look;
            var result = await service.ShotAsync("screen:main", CaptureOrigin.Card);
            output.WriteLine($"picture on the card after {shown} ms, file after {watch.ElapsedMilliseconds} ms");
            service.Changed -= Look;
            Assert.Null(result.Error);
        }
        var items = library.List();
        Assert.Equal(3, items.Count);
        var files = Directory.GetFiles(folders.Pictures, "*.png", SearchOption.AllDirectories);
        Assert.Equal(3, files.Length);
        var saved = CaptureImages.Read(File.ReadAllBytes(files[0]));
        Assert.Equal((items[0].Width, items[0].Height), (saved.Width, saved.Height));
        Assert.Equal(ColourWindow.Colours.Select(c => ((int)c.R, (int)c.G, (int)c.B)), ColourWindow.Read(saved));

        Assert.True(library.Delete(items[0].Id, permanent: false));
        Assert.Equal(2, Directory.GetFiles(folders.Pictures, "*.png", SearchOption.AllDirectories).Length);
        Forget(bin.Moved);
        Assert.Equal(2, library.List().Count);
    }
    [CaptureWindowFact]
    public void The_old_way_copies_a_place_where_no_screen_is_as_black()
    {
        // The call itself, without a picture of anybody's screen.
        var picture = GdiSource.Take(new DisplayColorInfo(new Dxgi16.Screen("", 1, -30000, -30000, 6, 4, 1, 8, false, 0), 0, null), default);
        Assert.Equal((6, 4), (picture.Width, picture.Height));
        Assert.True(CaptureImages.IsBlack(picture));
    }

    [CaptureWindowFact]
    public void A_large_screen_is_done_in_time()
    {
        // 3440 x 1440 with much to compress: small areas of colour, a gradient and noise. Limit of the design: 600 ms from tap to file.
        const int width = 3440, height = 1440;
        var random = new Random(5); var pixels = new byte[width * height * 4]; var halves = new Half[width * height * 4];
        for (var y = 0; y < height; y++) for (var x = 0; x < width; x++)
        {
            var at = (y * width + x) * 4; var noise = x > width / 2 ? random.Next(24) : 0;
            (pixels[at], pixels[at + 1], pixels[at + 2], pixels[at + 3]) = ((byte)(x / 14 + noise / 4), (byte)(y / 6 % 256), (byte)((x / 9 * 31 + y / 13 * 17) % 200 + noise), 255);
            for (var c = 0; c < 3; c++) halves[at + c] = (Half)(pixels[at + c] / 60f);
        }
        var picture = new CapturedPicture(width, height, pixels);
        var bytes = MemoryMarshal.AsBytes(halves.AsSpan()).ToArray();
        long Time(string what, Action work) { work(); var watch = System.Diagnostics.Stopwatch.StartNew(); work(); output.WriteLine($"{what}: {watch.ElapsedMilliseconds} ms"); return watch.ElapsedMilliseconds; }
        byte[] png = []; var small = picture;
        var file = Time("PNG", () => png = CaptureImages.Png(picture));
        var hdr = Time("from HDR", () => HdrPicture.ToSrgb(bytes, width, height, 2.5));
        var preview = Time("small preview", () => { small = CaptureImages.Smaller(picture, 640); _ = CaptureImages.Jpeg(small, 640, 85); });
        Time("large preview", () => CaptureImages.Jpeg(picture, 1920, 88));
        Time("clipboard contents", () => WindowsCaptureShell.Contents(picture, png));
        output.WriteLine($"PNG of {png.Length / 1_000_000d:0.0} MB");
        Assert.InRange(file + hdr + preview, 0, 1500); // generous: other programs run beside it
    }

    private static CaptureDevice Card() { using var factory = Dxgi.CreateFactory(); using var first = factory.AdapterAt(0)!; return CaptureDevice.On(first.Describe().Luid); }

    /// <summary>The real recycle bin, remembering where the file went, and no clipboard.</summary>
    private sealed class BinShell : ICaptureShell
    {
        public string? Moved;
        public bool HasBin(string path) => new WindowsCaptureShell().HasBin(path);
        public bool Recycle(string path) { var done = false; OnSta(() => done = ShObjIdl.Recycle(path, out Moved)); return done; }
        public bool CopyPicture(CapturedPicture picture, byte[] png) => true;
        public bool CopyFile(string path) => true;
        public void Open(string path) => throw new NotSupportedException();
        public void Reveal(string path) => throw new NotSupportedException();
        public void OpenFolder(string path) => throw new NotSupportedException();
    }

    [DllImport("user32.dll", ExactSpelling = true)] private static extern nint GetProcessWindowStation();
    [DllImport("user32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)] private static extern nint CreateWindowStationW(string? name, uint flags, uint access, nint security);
    [DllImport("user32.dll", ExactSpelling = true)] private static extern int SetProcessWindowStation(nint station);
    [DllImport("user32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)] private static extern nint CreateDesktopW(string name, nint device, nint mode, uint flags, uint access, nint security);
    [DllImport("user32.dll", ExactSpelling = true)] private static extern int SetThreadDesktop(nint desktop);
    [DllImport("user32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)] private static extern int GetUserObjectInformationW(nint of, int what, [Out] char[] text, int bytes, out int needed);
    [DllImport("user32.dll", ExactSpelling = true)] private static extern int OpenClipboard(nint window);
    [DllImport("user32.dll", ExactSpelling = true)] private static extern int CloseClipboard();
    [DllImport("user32.dll", ExactSpelling = true)] private static extern nint GetClipboardData(uint format);
    [DllImport("user32.dll", ExactSpelling = true)] private static extern int IsClipboardFormatAvailable(uint format);
    [DllImport("user32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)] private static extern uint RegisterClipboardFormatW(string name);
    [DllImport("kernel32.dll", ExactSpelling = true)] private static extern nint GlobalLock(nint memory);
    [DllImport("kernel32.dll", ExactSpelling = true)] private static extern int GlobalUnlock(nint memory);
    [DllImport("kernel32.dll", ExactSpelling = true)] private static extern nuint GlobalSize(nint memory);
}

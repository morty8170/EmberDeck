using System.Text.Json.Nodes;
using System.Windows.Media.Imaging;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>The last captures: what the list keeps, what leaves it, and who gets to see a preview (capture-design 13.2, 15.1).</summary>
public sealed class CaptureLibraryTests : IDisposable
{
    private const string Dashboard = "https://emberdeck.local/index.html";
    private static readonly DateTimeOffset At = new(2026, 12, 28, 20, 14, 5, TimeSpan.Zero);
    private readonly CaptureFolders _folders = new();
    private readonly FakeShell _shell = new();
    private bool _driveThere = true;
    public void Dispose() => _folders.Dispose();

    private CaptureLibrary Library(Action<string, string>? write = null, Action<string, byte[]>? draw = null) => new(_shell, _folders.Data, _ => _driveThere, write, draw);
    private static string Id(int n) => n.ToString("x32");
    private static string Url(string id, string more = "") => $"https://captures.emberdeck.local/{id}{more}";
    private string Preview(string id, string more = "") => Path.Combine(_folders.Data, "captures", id + more + ".jpg");

    /// <summary>A finished screenshot on the disk and in the list.</summary>
    private string Shot(CaptureLibrary library, int n, int width = 800, int height = 400, bool black = false, bool byDevice = false)
    {
        var picture = FakeEngine.Plain(width, height, 200, 120, 40);
        var path = Path.Combine(_folders.Pictures, $"Screenshot {n}.png");
        File.WriteAllBytes(path, CaptureImages.Png(picture));
        library.Add(Id(n), CaptureKind.Shot, path, At.AddMinutes(n), width, height, null, black, CaptureImages.Jpeg(picture, 640, 85), byDevice);
        library.AddLarge(Id(n), CaptureImages.Jpeg(picture, 1920, 88));
        return path;
    }

    [Fact]
    public void A_capture_is_listed_with_its_previews_and_is_still_there_after_a_restart()
    {
        var library = Library();
        var path = Shot(library, 1, black: true);
        Shot(library, 2, 400, 800);
        foreach (var each in new[] { library, Library() })
        {
            var items = each.List();
            Assert.Equal([Id(2), Id(1)], items.Select(i => i.Id));
            Assert.Equal(new CaptureItem(Id(1), CaptureKind.Shot, At.AddMinutes(1).ToUnixTimeMilliseconds(), 800, 400, new FileInfo(path).Length, null, true, true, false), items[1]);
            Assert.Equal(2, each.Count);
            Assert.Equal((640, 320), Size(File.ReadAllBytes(Preview(Id(1)))));
            Assert.Equal((800, 400), Size(File.ReadAllBytes(Preview(Id(1), ".large")))); // never enlarged
        }
        Assert.DoesNotContain("Screenshot", library.List()[0].ToString()); // no path and no name leaves the library
    }
    private static (int, int) Size(byte[] picture) { var frame = BitmapDecoder.Create(new MemoryStream(picture), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0]; return (frame.PixelWidth, frame.PixelHeight); }

    [Fact]
    public void The_twenty_fifth_leaves_the_list_and_its_file_stays()
    {
        var library = Library();
        var paths = Enumerable.Range(1, 26).Select(n => Shot(library, n, 40, 20)).ToArray();
        Assert.Equal(24, library.List().Count);
        Assert.Equal((Id(26), Id(3)), (library.List()[0].Id, library.List()[^1].Id));
        Assert.All(paths, path => Assert.True(File.Exists(path)));
        Assert.False(File.Exists(Preview(Id(1)))); Assert.False(File.Exists(Preview(Id(2), ".large")));
        Assert.Equal(48, Directory.GetFiles(Path.Combine(_folders.Data, "captures")).Length);
    }

    [Fact]
    public void The_list_goes_by_the_moment_of_the_capture_and_not_of_saving()
    {
        var library = Library();
        foreach (var n in new[] { 3, 1, 4, 2 }) Shot(library, n, 40, 20);
        Assert.Equal([Id(4), Id(3), Id(2), Id(1)], library.List().Select(i => i.Id));
        Assert.Equal([Id(4), Id(3), Id(2), Id(1)], Library().List().Select(i => i.Id));

        // A waiting one is saved after 24 newer ones: it has just been asked for, so the next oldest makes room.
        foreach (var n in Enumerable.Range(5, 21)) Shot(library, n, 40, 20);
        Assert.Equal((Id(25), Id(2)), (library.List()[0].Id, library.List()[^1].Id));
        Shot(library, 0, 40, 20);
        Assert.Equal((24, Id(0), Id(3)), (library.Count, library.List()[^1].Id, library.List()[^2].Id));
        Assert.True(File.Exists(Preview(Id(0)))); Assert.False(File.Exists(Preview(Id(2))));
    }

    [Fact]
    public async Task A_slow_drive_never_holds_up_the_dashboard()
    {
        using var writing = new ManualResetEventSlim(); using var go = new ManualResetEventSlim();
        var library = Library((path, text) => { writing.Set(); go.Wait(10_000); File.WriteAllText(path, text); });
        var add = Task.Run(() => Shot(library, 1));
        Assert.True(writing.Wait(10_000));
        var dashboard = Task.Run(() => (library.Count, library.Has(Id(1)), library.Serve(Url(Id(1)), Dashboard) != null));
        await Task.WhenAny(dashboard, Task.Delay(2_000));
        var asked = dashboard.IsCompleted;
        go.Set();
        await add;
        Assert.True(asked);
        Assert.Equal((1, true, true), await dashboard);
    }

    [Fact]
    public void Changes_at_the_same_time_all_reach_the_file()
    {
        var library = Library();
        Parallel.For(1, 13, n => Shot(library, n, 40, 20));
        Assert.Equal(Enumerable.Range(1, 12).Reverse().Select(Id), Library().List().Select(i => i.Id));
    }

    [Fact]
    public void A_deleted_file_leaves_the_list_but_a_missing_drive_does_not()
    {
        var library = Library();
        var path = Shot(library, 1); Shot(library, 2);
        var changes = 0; library.Changed += () => changes++;
        File.Delete(path);
        _driveThere = false;
        Assert.Equal([true, true], library.List().Select(i => i.Away));
        Assert.True(File.Exists(Preview(Id(1))));
        Assert.Equal(0, changes);
        _driveThere = true;
        Assert.Equal([Id(2)], library.List().Select(i => i.Id));
        Assert.False(File.Exists(Preview(Id(1))));
        Assert.Equal((1, 1), (library.Count, changes));
    }

    [Fact]
    public void A_picture_that_was_cropped_gets_new_previews()
    {
        var library = Library();
        var path = Shot(library, 1);
        File.WriteAllBytes(path, CaptureImages.Png(FakeEngine.Plain(300, 600, 0, 0, 0)));
        File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddMinutes(1));
        var item = Assert.Single(library.List());
        Assert.Equal((300, 600, new FileInfo(path).Length, true), (item.Width, item.Height, item.Bytes, item.Black));
        Assert.Equal((300, 600), Size(File.ReadAllBytes(Preview(Id(1), ".large"))));

        // Half written by another program: the old preview stays, and the next look tries again.
        var before = File.ReadAllBytes(Preview(Id(1)));
        File.WriteAllBytes(path, [1, 2, 3]);
        Assert.Equal(300, Assert.Single(library.List()).Width);
        Assert.Equal(before, File.ReadAllBytes(Preview(Id(1))));
        File.WriteAllBytes(path, CaptureImages.Png(FakeEngine.Plain(20, 10, 9, 9, 9)));
        Assert.Equal(20, Assert.Single(library.List()).Width);

        // Still open in the other program: looked at again as soon as it is free, although nothing changes any more.
        File.WriteAllBytes(path, CaptureImages.Png(FakeEngine.Plain(50, 10, 9, 9, 9)));
        using (File.Open(path, FileMode.Open, FileAccess.Read, FileShare.None)) Assert.Equal(20, Assert.Single(library.List()).Width);
        Assert.Equal(50, Assert.Single(library.List()).Width);
    }

    [Fact]
    public void Only_a_png_of_a_sensible_size_is_opened()
    {
        var tiff = new TiffBitmapEncoder();
        tiff.Frames.Add(BitmapFrame.Create(BitmapSource.Create(4, 4, 96, 96, System.Windows.Media.PixelFormats.Bgr32, null, new byte[64], 16)));
        using var other = new MemoryStream(); tiff.Save(other);
        Assert.Throws<InvalidDataException>(() => CaptureImages.Read(other.ToArray()));

        var library = Library();
        var path = Shot(library, 1);
        File.WriteAllBytes(path, other.ToArray());
        Assert.Equal(800, Assert.Single(library.List()).Width); // the old preview stays
        File.WriteAllBytes(path, CaptureImages.Png(FakeEngine.Plain(8, 8, 1, 2, 3)));
        using (var file = File.OpenWrite(path)) file.SetLength(300_000_000);
        var before = GC.GetAllocatedBytesForCurrentThread();
        Assert.Equal(800, Assert.Single(library.List()).Width);
        Assert.Equal(CaptureError.Failed, Assert.Throws<CaptureException>(() => library.Copy(Id(1))).Error);
        Assert.InRange(GC.GetAllocatedBytesForCurrentThread() - before, 0, 20_000_000);
    }

    [Fact]
    public void Open_find_and_copy_work_by_id_only()
    {
        var library = Library();
        Shot(library, 1);
        library.Open(Id(1), inFolder: false); library.Open(Id(1), inFolder: true);
        Assert.True(library.Copy(Id(1)));
        Assert.Equal(["open Screenshot 1.png", "reveal Screenshot 1.png", "picture"], _shell.Did);
        Assert.Equal((800, 400), (_shell.Copied!.Width, _shell.Copied.Height));
        Assert.Equal([40, 120, 200, 255], _shell.Copied.Pixels[..4]);

        var clip = Path.Combine(_folders.Pictures, "Clip.mp4"); File.WriteAllBytes(clip, new byte[9]);
        library.Add(Id(2), CaptureKind.Clip, clip, At, 100, 50, 30.5, false, [1]);
        Assert.Equal(30.5, library.List().Single(i => i.Id == Id(2)).Seconds);
        Assert.True(library.Copy(Id(2)));
        Assert.Equal("file Clip.mp4", _shell.Did[^1]);
        _shell.ClipboardFree = false;
        Assert.False(library.Copy(Id(1))); Assert.False(library.Copy(Id(2)));

        foreach (var foreign in new[] { Id(9), "", "..", clip, Id(1).ToUpperInvariant() + " " })
        {
            Assert.Equal(CaptureError.Gone, Assert.Throws<CaptureException>(() => library.Open(foreign, false)).Error);
            Assert.Equal(CaptureError.Gone, Assert.Throws<CaptureException>(() => library.Copy(foreign)).Error);
            Assert.Equal(CaptureError.Gone, Assert.Throws<CaptureException>(() => library.Delete(foreign, true)).Error);
        }
        File.Delete(Path.Combine(_folders.Pictures, "Screenshot 1.png"));
        Assert.Equal(CaptureError.Gone, Assert.Throws<CaptureException>(() => library.Open(Id(1), false)).Error);
    }

    [Fact]
    public void Deleting_goes_to_the_recycle_bin_and_never_past_it_without_a_word()
    {
        var library = Library();
        var first = Shot(library, 1); var second = Shot(library, 2);
        Assert.True(library.Delete(Id(1), permanent: false));
        Assert.Equal(["bin Screenshot 1.png"], _shell.Did);
        Assert.False(File.Exists(first)); Assert.False(File.Exists(Preview(Id(1))));

        // Windows has no bin for this file after all: nothing is lost, and the interface learns that it has to ask.
        _shell.BinTakesIt = false;
        Assert.False(library.Delete(Id(2), permanent: false));
        Assert.True(File.Exists(second));
        Assert.False(Assert.Single(library.List()).Bin);
        Assert.True(library.Delete(Id(2), permanent: true));
        Assert.False(File.Exists(second));
        Assert.Empty(library.List());

        _shell.BinTakesIt = true; _shell.Bin = false;
        var third = Shot(library, 3);
        Assert.False(Assert.Single(library.List()).Bin);
        Assert.False(library.Delete(Id(3), permanent: false));
        Assert.True(File.Exists(third));
    }

    [Fact]
    public void A_preview_that_is_ready_too_late_leaves_no_copy_of_a_deleted_capture()
    {
        var drawn = 0;
        var library = Library(draw: (path, jpeg) => { drawn++; Directory.CreateDirectory(Path.GetDirectoryName(path)!); File.WriteAllBytes(path, jpeg); });
        Shot(library, 1);
        Assert.True(library.Delete(Id(1), permanent: false));
        drawn = 0;
        library.AddLarge(Id(1), [1]);
        Assert.Equal(0, drawn); // not even for a moment
        Assert.Empty(Directory.GetFiles(Path.Combine(_folders.Data, "captures")));

        // Deleted exactly while it is being written.
        CaptureLibrary? between = null;
        between = Library(draw: (path, jpeg) =>
        {
            if (path.EndsWith(".large.jpg", StringComparison.Ordinal)) Assert.True(between!.Delete(Id(2), permanent: false));
            File.WriteAllBytes(path, jpeg);
        });
        Shot(between, 2);
        Assert.Equal(0, between.Count);
        Assert.Empty(Directory.GetFiles(Path.Combine(_folders.Data, "captures")));
    }

    [Fact]
    public void A_capture_that_leaves_the_list_while_its_previews_are_made_anew_leaves_none_behind()
    {
        var pushed = false; CaptureLibrary? library = null;
        library = Library(draw: (path, jpeg) =>
        {
            if (pushed && path == Preview(Id(1))) { pushed = false; foreach (var n in Enumerable.Range(2, 24)) Shot(library!, n, 40, 20); }
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, jpeg);
        });
        var file = Shot(library, 1);
        File.WriteAllBytes(file, CaptureImages.Png(FakeEngine.Plain(30, 60, 0, 0, 0))); // cropped
        pushed = true;
        library.List();
        Assert.False(library.Has(Id(1)));
        Assert.False(File.Exists(Preview(Id(1)))); Assert.False(File.Exists(Preview(Id(1), ".large")));
    }

    [Fact]
    public void A_file_that_cannot_be_deleted_stays_in_the_list()
    {
        var library = Library();
        var path = Shot(library, 1);
        using (File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read)) Assert.Throws<CaptureException>(() => library.Delete(Id(1), permanent: true));
        Assert.Single(library.List());
        _driveThere = false;
        Assert.Equal(CaptureError.Gone, Assert.Throws<CaptureException>(() => library.Delete(Id(1), permanent: true)).Error);
        _driveThere = true;
        Assert.Single(library.List());
    }

    [Fact]
    public void Only_the_dashboard_gets_a_preview_and_only_of_the_own_list()
    {
        var library = Library();
        Shot(library, 1);
        var small = File.ReadAllBytes(Preview(Id(1))); var large = File.ReadAllBytes(Preview(Id(1), ".large"));
        Assert.Equal(small, library.Serve(Url(Id(1)), Dashboard)?.Invoke());
        Assert.Equal(large, library.Serve(Url(Id(1), "/large"), Dashboard)?.Invoke());
        foreach (var referrer in new[] { null, "", "https://example.com/", "https://emberdeck.local.example.com/", "https://media.emberdeck.local/x" }) Assert.Null(library.Serve(Url(Id(1)), referrer));
        foreach (var url in new[] { Url(Id(2)), Url(""), Url(Id(1), "/"), Url(Id(1), "/large/"), Url(Id(1), "?x"), Url(Id(1), ".jpg"), Url(Id(1), "/../../captures.json"), Url("../captures"), Url(Id(1)[..31]), $"https://example.com/{Id(1)}", Url(Id(1)).Replace("https", "http") })
            Assert.Null(library.Serve(url, Dashboard));
        File.Delete(Preview(Id(1), ".large"));
        Assert.Equal(small, library.Serve(Url(Id(1), "/large"), Dashboard)?.Invoke()); // the large one is still being made
        File.Delete(Preview(Id(1)));
        Assert.Null(library.Serve(Url(Id(1)), Dashboard)?.Invoke());
    }

    [Fact]
    public void A_picture_is_shown_from_memory_before_its_file_exists()
    {
        var library = Library();
        library.Show(Id(7), [7, 7]);
        Assert.Equal([7, 7], library.Serve(Url(Id(7)), Dashboard)!());
        Assert.Equal([7, 7], library.Serve(Url(Id(7), "/large"), Dashboard)!());
        Assert.Null(library.Serve(Url(Id(7)), "https://example.com/"));
        Assert.Empty(library.List());
        library.Hide(Id(7));
        Assert.Null(library.Serve(Url(Id(7)), Dashboard));
    }

    [Fact]
    public void What_somebody_wrote_into_the_file_opens_nothing()
    {
        var picture = Path.Combine(_folders.Pictures, "a.png"); File.WriteAllBytes(picture, CaptureImages.Png(FakeEngine.Plain(8, 8, 1, 2, 3)));
        JsonObject Entry(string id, string path, string kind = "shot") => new() { ["id"] = id, ["kind"] = kind, ["path"] = path, ["at"] = 5, ["width"] = 8, ["height"] = 8, ["bytes"] = new FileInfo(picture).Length, ["written"] = File.GetLastWriteTimeUtc(picture).Ticks };
        var items = new JsonArray(Entry(Id(1), picture), Entry(Id(2), @"C:\Windows\notepad.exe"), Entry(Id(3), @"\\server\share\a.png"), Entry(Id(4), "a.png"), Entry("../../a", picture), Entry(Id(1), picture),
            Entry(Id(5), picture, "clip"), Entry(Id(6), picture + ":x.png"), Entry(Id(7), Path.Combine(_folders.Pictures, "..", "pictures", "a.png")), 5, new JsonObject { ["id"] = Id(8) }, Entry(Id(9), picture, "area"), null);
        File.WriteAllText(Path.Combine(_folders.Data, "captures.json"), new JsonObject { ["version"] = 1, ["items"] = items }.ToJsonString());
        Assert.Equal([Id(1)], Library().List().Select(i => i.Id));

        File.WriteAllText(Path.Combine(_folders.Data, "captures.json"), "{ half");
        Assert.Empty(Library().List());
    }

    [Fact]
    public void A_list_that_is_only_held_right_now_is_not_overwritten()
    {
        Shot(Library(), 1);
        CaptureLibrary library;
        using (File.Open(Path.Combine(_folders.Data, "captures.json"), FileMode.Open, FileAccess.ReadWrite, FileShare.None))
        {
            library = Library();
            Shot(library, 2);
            Assert.Equal([Id(2)], library.List().Select(i => i.Id));
        }
        Assert.Equal([Id(2), Id(1)], library.List().Select(i => i.Id));
        Assert.Equal([Id(2), Id(1)], Library().List().Select(i => i.Id));
    }

    [Fact]
    public void Nothing_is_written_over_a_list_that_has_not_been_read_even_if_it_is_free_again()
    {
        Shot(Library(), 1);
        var file = Path.Combine(_folders.Data, "captures.json");
        var written = new List<string>();
        CaptureLibrary library;
        using (var held = File.Open(file, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
        {
            // It becomes free between the reading that failed and the writing: a writer that does not care would get through.
            library = Library(write: (_, text) => written.Add(text), draw: (path, jpeg) => { Directory.CreateDirectory(Path.GetDirectoryName(path)!); File.WriteAllBytes(path, jpeg); });
            Shot(library, 2);
            Assert.Empty(written);
        }
        Assert.Equal([Id(2), Id(1)], library.List().Select(i => i.Id));
        Assert.Contains(Id(1), Assert.Single(written)); // now it is written, with the earlier one in it
    }

    [Fact]
    public void Captures_of_a_device_make_room_for_each_other_and_not_the_persons()
    {
        var library = Library();
        foreach (var n in Enumerable.Range(1, 24)) Shot(library, n, 40, 20);
        foreach (var n in Enumerable.Range(25, 24)) Shot(library, n, 40, 20, byDevice: true);
        // Only the first of the device's needed a place of the person's.
        Assert.Equal([Id(48), .. Enumerable.Range(2, 23).Reverse().Select(Id)], library.List().Select(i => i.Id));
        // Also after a restart, and the person's own captures go by age as before.
        library = Library();
        Shot(library, 49, 40, 20, byDevice: true);
        Assert.Equal([Id(49), .. Enumerable.Range(2, 23).Reverse().Select(Id)], library.List().Select(i => i.Id));
        Shot(library, 50, 40, 20);
        Assert.Equal([Id(50), Id(49), .. Enumerable.Range(3, 22).Reverse().Select(Id)], library.List().Select(i => i.Id));
        Assert.DoesNotContain("evice", library.List()[1].ToString()); // the outside does not learn who asked
    }

    [Fact]
    public void Previews_a_crash_has_left_are_cleared_up_and_nothing_else()
    {
        var library = Library();
        Shot(library, 1);
        File.WriteAllBytes(Preview(Id(5)), [1]); File.WriteAllBytes(Preview(Id(5), ".large"), [1]);
        var other = Path.Combine(_folders.Data, "captures", "holiday.jpg"); File.WriteAllBytes(other, [1]);
        File.WriteAllBytes(Preview(Id(5), ".large") + ".tmp", [1]); File.WriteAllBytes(Preview(Id(1)) + ".tmp", [1]); // half written
        library.Tidy();
        Assert.Equal(new[] { Preview(Id(1)), Preview(Id(1), ".large"), other }.Order(), Directory.GetFiles(Path.Combine(_folders.Data, "captures")).Order());
    }

    [Fact]
    public void Clearing_up_leaves_a_picture_alone_that_is_being_saved()
    {
        var library = Library();
        library.Show(Id(1), [7]); // on its way into the list, its preview is written before its entry
        Directory.CreateDirectory(Path.Combine(_folders.Data, "captures"));
        File.WriteAllBytes(Preview(Id(1)), [7]);
        library.Tidy();
        Assert.True(File.Exists(Preview(Id(1))));
        library.Hide(Id(1));
        library.Tidy();
        Assert.False(File.Exists(Preview(Id(1))));
    }

    [Fact]
    public void A_saved_capture_joins_the_list_even_if_windows_does_not_describe_its_file()
    {
        var refused = Path.Combine(_folders.Pictures, "a|b.png"); // stands for a drive that has just stopped answering
        Assert.IsType<IOException>(Record.Exception(() => File.GetAttributes(refused)));
        var library = Library();
        library.Add(Id(1), CaptureKind.Shot, refused, At, 8, 4, null, false, [1]);
        Assert.Equal((1, true), (library.Count, Assert.Single(library.List()).Away)); // not "deleted"
    }

    // ---- pictures ----

    [Fact]
    public void A_png_is_exact_and_a_preview_keeps_its_shape()
    {
        var pixels = new byte[37 * 21 * 4]; new Random(3).NextBytes(pixels);
        for (var i = 3; i < pixels.Length; i += 4) pixels[i] = 255;
        var back = CaptureImages.Read(CaptureImages.Png(new CapturedPicture(37, 21, pixels)));
        Assert.Equal((37, 21), (back.Width, back.Height));
        Assert.Equal(pixels, back.Pixels);
        foreach (var (w, h, edge, expected) in new[] { (3440, 1440, 640, (640, 268)), (1080, 1920, 640, (360, 640)), (100, 50, 640, (100, 50)), (4000, 1, 640, (640, 1)) })
        {
            var small = CaptureImages.Smaller(FakeEngine.Plain(w, h, 200, 120, 40), edge);
            Assert.Equal(expected, (small.Width, small.Height));
            Assert.Equal([40, 120, 200, 255], small.Pixels[..4]);
        }
        Assert.ThrowsAny<Exception>(() => CaptureImages.Read([1, 2, 3]));
    }

    [Fact]
    public void Black_is_only_a_picture_without_any_light()
    {
        Assert.True(CaptureImages.IsBlack(FakeEngine.Plain(9, 9, 1, 1, 1)));
        Assert.False(CaptureImages.IsBlack(FakeEngine.Plain(9, 9, 0, 2, 0)));
        var one = FakeEngine.Plain(9, 9, 0, 0, 0); one.Pixels[^4] = 30;
        Assert.False(CaptureImages.IsBlack(one));
    }

    // ---- what goes into the clipboard, and Windows itself ----

    [Fact]
    public void The_clipboard_gets_a_picture_for_every_program_and_no_way_to_other_devices()
    {
        var picture = new CapturedPicture(2, 2, [1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255]);
        var contents = WindowsCaptureShell.Contents(picture, [9, 9]);
        Assert.Equal(["PNG", "8", "CanUploadToCloudClipboard"], contents.Select(c => c.Format));
        Assert.Equal([9, 9], contents[0].Bytes);
        Assert.Equal(40 + 16, contents[1].Bytes.Length);
        Assert.Equal((40, 2, 2), (BitConverter.ToInt32(contents[1].Bytes, 0), BitConverter.ToInt32(contents[1].Bytes, 4), BitConverter.ToInt32(contents[1].Bytes, 8)));
        Assert.Equal((1, 32, 0, 16), (BitConverter.ToInt16(contents[1].Bytes, 12), BitConverter.ToInt16(contents[1].Bytes, 14), BitConverter.ToInt32(contents[1].Bytes, 16), BitConverter.ToInt32(contents[1].Bytes, 20)));
        Assert.Equal([7, 8, 9, 255, 10, 11, 12, 255, 1, 2, 3, 255, 4, 5, 6, 255], contents[1].Bytes[40..]); // from the bottom up
        Assert.Equal([0, 0, 0, 0], contents[2].Bytes);

        var file = WindowsCaptureShell.Contents(@"D:\Clips\ä.mp4");
        Assert.Equal(["15", "Preferred DropEffect", "CanUploadToCloudClipboard"], file.Select(c => c.Format));
        Assert.Equal((20, 1), (BitConverter.ToInt32(file[0].Bytes, 0), BitConverter.ToInt32(file[0].Bytes, 16)));
        Assert.Equal("D:\\Clips\\ä.mp4\0\0", System.Text.Encoding.Unicode.GetString(file[0].Bytes, 20, file[0].Bytes.Length - 20));
        Assert.Equal([1, 0, 0, 0], file[1].Bytes);
        Assert.Equal([0, 0, 0, 0], file[2].Bytes);
    }

    [Fact]
    public void A_copy_that_another_program_blocks_is_tried_five_times_and_never_holds_anybody_up()
    {
        var tries = 0;
        Assert.False(new WindowsCaptureShell(_ => { tries++; return false; }, TimeSpan.Zero).CopyFile(@"D:\a.mp4"));
        Assert.Equal(5, tries);
        tries = 0;
        Assert.True(new WindowsCaptureShell(_ => ++tries == 3, TimeSpan.Zero).CopyFile(@"D:\a.mp4"));
        Assert.Equal(3, tries);
        using var never = new ManualResetEventSlim();
        Assert.False(new WindowsCaptureShell(_ => { never.Wait(); return true; }, TimeSpan.Zero, TimeSpan.FromMilliseconds(50)).CopyFile(@"D:\a.mp4"));
        never.Set();
        Assert.False(new WindowsCaptureShell(_ => throw new InvalidOperationException(), TimeSpan.Zero).CopyFile(@"D:\a.mp4"));
        Assert.False(new WindowsCaptureShell(_ => throw new OutOfMemoryException(), TimeSpan.Zero).CopyFile(@"D:\a.mp4"));
    }
}

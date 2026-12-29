using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>A device may take a screenshot, but never gets to see one (THREAT_MODEL, captures): not through a picture frame and
/// not through the slideshow, whichever folder those show. The PC shows captures in a frame only when the person has chosen
/// exactly their folder. Everybody else's pictures stay where they were, on the PC and on devices.</summary>
public sealed class CaptureStaysOnThePcTests : IDisposable
{
    private const string Id = "00112233aabbccdd", Dated = "2026-12-28 20-14-05";
    private readonly CaptureFolders _folders = new();
    /// <summary>Whether EmberDeck has ever saved a screenshot here.</summary>
    private bool _used = true;
    public void Dispose() => _folders.Dispose();
    private string Usual => Path.Combine(_folders.Pictures, "EmberDeck");
    private ShotPlaces Places(string? chosen) => new(Usual, chosen, _used);

    private string Put(string relative, byte[] bytes)
    {
        var path = Path.Combine(_folders.Pictures, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, bytes);
        return path;
    }
    /// <summary>A screenshot as EmberDeck writes it.</summary>
    private string Shot(string relative) => Put(relative, CaptureImages.Png(FakeEngine.Plain(4, 4, 9, 9, 9)));
    /// <summary>A picture of another program, or one of ours that another program has saved again.</summary>
    private string Other(string relative)
    {
        BitmapEncoder encoder = relative.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? new PngBitmapEncoder() : new JpegBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(BitmapSource.Create(4, 4, 96, 96, PixelFormats.Bgr32, null, new byte[64], 16)));
        using var file = new MemoryStream();
        encoder.Save(file);
        return Put(relative, file.ToArray());
    }
    private PhotoService Frame(string? folder, string[]? files = null)
    {
        var registry = Path.Combine(_folders.Data, "photos.json");
        File.WriteAllText(registry, JsonSerializer.Serialize(new Dictionary<string, PhotoService.Source> { [Id] = new(folder, files, "frame", DateTimeOffset.UtcNow) }, JsonOptions.Default));
        return new PhotoService(registry, Places);
    }
    private RemotePictures Slides(string folder, string? chosen = null) => new(new RemotePictures.Sources { SlidesFolder = () => folder, Shots = () => Places(chosen) });
    private static JsonObject Listed(PhotoService photos) => JsonSerializer.SerializeToNode(photos.List(Id), JsonOptions.Default)!.AsObject();
    private static JsonNode Device(PhotoService photos) => PhotoService.ForDevice(Listed(photos))!;
    private static string[] Names(JsonNode listing) => [.. listing["items"]!.AsArray().Select(i => (string)i!["name"]!).Order(StringComparer.Ordinal)];
    private static string[] Handed(PhotoService photos) => [.. photos.Handed(Id)!.Values.Select(f => Path.GetFileNameWithoutExtension(f)!).Order(StringComparer.Ordinal)];
    /// <summary>What a device gets, by name; the list and the pictures behind it must agree.</summary>
    private static string[] OnDevice(PhotoService photos) { var names = Names(Device(photos)); Assert.Equal(names, Handed(photos)); return names; }

    [Fact]
    public async Task A_device_that_takes_a_screenshot_gets_neither_the_picture_nor_the_name_of_the_game()
    {
        _used = false; // the very first one
        var screen = new MonitorInfo(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440);
        var shell = new FakeShell();
        var world = new CaptureWorld(() => SessionPresence.Unlocked, false, () => null, () => false, 32L << 30);
        world.Screens([screen]);
        world.Playing(("Secret Game", screen.Id, true));
        Other("Beach.png");
        var photos = Frame(_folders.Pictures);
        await using (var service = new CaptureService(new FakeEngine(), new CaptureConfig(Path.Combine(_folders.Data, "capture.json")), new CaptureFiles(_ => null, _ => _folders.Pictures, () => []),
            new CaptureLibrary(shell, _folders.Data, _ => true), shell, world, new FakeClock()))
            Assert.Null((await service.ShotAsync("screen:main", CaptureOrigin.Device)).Error);
        Assert.True(File.Exists(Path.Combine(Usual, "Secret Game 2026-12-28 20-14-05.png")));

        var answer = Device(photos);
        Assert.Equal(["Beach"], Names(answer));
        Assert.DoesNotContain("Secret", answer.ToJsonString());
        var pictures = new RemotePictures(new RemotePictures.Sources { PhotoList = photos.Handed });
        Assert.NotNull(pictures.TryRead("photos", Id + "/Beach.png"));
        Assert.Null(pictures.TryRead("photos", Id + "/EmberDeck/Secret%20Game%202026-12-28%2020-14-05.png"));
        // The PC does not hang private pictures into a frame either because they lie below its folder.
        Assert.Equal(["Beach"], Names(Listed(photos)));
        Assert.Null(photos.Resolve(PhotoService.Url(Id, "EmberDeck/Secret Game 2026-12-28 20-14-05.png")));
        Assert.NotNull(photos.Resolve(PhotoService.Url(Id, "Beach.png")));
    }

    [Theory] [InlineData(false)] [InlineData(true)]
    public void Pictures_that_are_none_of_ours_stay_in_every_frame_and_slideshow(bool used)
    {
        _used = used;
        Other(@"EmberDeck\Beach.jpg"); Other(@"EmberDeck\Mountain.png"); Other(@"EmberDeck\Best\Lake.jpeg");
        Other($@"Trip\Recorder {Dated}.png"); Other($@"Trip\Screenshot from {Dated}.png"); Other($@"Trip\Recorder {Dated}.jpg"); Other("Cat.png");
        string[] all = ["Beach", "Cat", "Lake", "Mountain", $"Recorder {Dated}", $"Recorder {Dated}", $"Screenshot from {Dated}"];
        foreach (var chosen in new[] { null, Path.Combine(_folders.Pictures, "Shots") })
        {
            var photos = Frame(_folders.Pictures);
            photos.ShotFolder = () => chosen;
            Assert.Equal(all, Names(Listed(photos)));
            Assert.Equal(all, OnDevice(photos));
            Assert.Equal(["Beach", "Lake", "Mountain"], OnDevice(Frame(Usual)));
            Assert.NotNull(photos.Resolve(PhotoService.Url(Id, "EmberDeck/Mountain.png")));
            foreach (var name in new[] { "Beach.jpg", "Mountain.png" }) Assert.NotNull(Slides(Usual, chosen).TryRead("slides", name));
            Assert.NotNull(Slides(Path.Combine(_folders.Pictures, "Trip"), chosen).TryRead("slides", "Recorder%202026-12-28%2020-14-05.png"));
        }
    }

    [Fact]
    public void Before_the_first_screenshot_no_name_makes_a_picture_private()
    {
        Other($@"EmberDeck\Recorder {Dated}.png"); Other($@"EmberDeck\Recorder {Dated}.jpg");
        _used = false;
        Assert.Equal(2, OnDevice(Frame(Usual)).Length);
        Assert.Equal(2, Names(Listed(Frame(_folders.Pictures))).Length);
        _used = true; // now it could be one of ours that another program has saved again
        Assert.Empty(OnDevice(Frame(Usual)));
    }

    [Fact]
    public void A_frame_with_exactly_the_captures_shows_them_on_the_pc_only()
    {
        Shot($@"EmberDeck\Screenshot {Dated}.png"); Shot(@"EmberDeck\Renamed.png"); Shot(@"EmberDeck\Best\Renamed too.png");
        var photos = Frame(Usual);
        Assert.Equal(["Renamed", "Renamed too", $"Screenshot {Dated}"], Names(Listed(photos)));
        Assert.NotNull(photos.Resolve(PhotoService.Url(Id, "Renamed.png")));
        Assert.Empty(OnDevice(photos));
        Assert.DoesNotContain("onPc", Device(photos).ToJsonString());
    }

    [Fact]
    public void One_that_another_program_has_saved_again_is_still_ours_where_screenshots_lie()
    {
        // Cropped (the mark is gone), as another kind of picture, and copied: in our folder and in the person's own.
        foreach (var folder in new[] { "EmberDeck", "Shots" })
        {
            Other($@"{folder}\Secret {Dated}.png"); Other($@"{folder}\Secret {Dated}.jpg"); Other($@"{folder}\Secret {Dated} - Copy.webp"); Other($@"{folder}\Holiday.png");
        }
        var photos = Frame(_folders.Pictures);
        photos.ShotFolder = () => Path.Combine(_folders.Pictures, "Shots") + '\\';
        Assert.Equal(["Holiday", "Holiday"], OnDevice(photos));
        Assert.Equal(["Holiday", "Holiday"], Names(Listed(photos)));
        foreach (var folder in new[] { "EmberDeck", "Shots" })
        {
            var slides = Slides(Path.Combine(_folders.Pictures, folder), Path.Combine(_folders.Pictures, "Shots"));
            foreach (var ending in new[] { ".png", ".jpg", "%20-%20Copy.webp" }) Assert.Null(slides.TryRead("slides", "Secret%202026-12-28%2020-14-05" + ending));
            Assert.NotNull(slides.TryRead("slides", "Holiday.png"));
        }
    }

    [Fact]
    public void An_own_folder_is_kept_from_devices_without_anybody_telling_the_frame()
    {
        // Also one that was chosen earlier: the captures in it stay where they are.
        Shot($@"Shots\Star Miner {Dated} 2.png"); Shot($@"Shots\Star Miner {Dated} - Copy.png"); Other(@"Shots\Holiday.png"); Shot("Screenshot 2026-12-28 20-14-06.png");
        var photos = Frame(_folders.Pictures);
        Assert.Equal(["Holiday"], OnDevice(photos));

        // On the PC only what lies in the folder chosen now is left out, and nothing else beside it.
        Assert.Equal(4, Names(Listed(photos)).Length);
        photos.ShotFolder = () => Path.Combine(_folders.Pictures, "Shots") + '\\';
        Assert.Equal(["Holiday", "Screenshot 2026-12-28 20-14-06"], Names(Listed(photos)));
        photos.ShotFolder = () => _folders.Pictures; // the captures lie beside the person's other pictures, in the folder of the frame
        Assert.Equal(4, Names(Listed(photos)).Length);
        Assert.Equal(["Holiday"], OnDevice(photos));
    }

    [Fact]
    public void A_picture_nobody_can_look_into_is_private_only_if_it_could_be_ours()
    {
        var held = Shot($@"Old\Held {Dated}.png"); var cloud = Shot($@"Old\Cloud {Dated}.png"); Shot(@"Old\Cloud.png"); var beach = Other(@"EmberDeck\Beach.png");
        // Windows' sign for a file that would first have to be fetched: looking into thousands of them must not download them.
        foreach (var name in new[] { cloud, beach, Path.Combine(_folders.Pictures, "Old", "Cloud.png") }) File.SetAttributes(name, File.GetAttributes(name) | FileAttributes.Offline);
        using var other = File.Open(held, FileMode.Open, FileAccess.Read, FileShare.None);
        Assert.Equal(["Beach", "Cloud"], OnDevice(Frame(_folders.Pictures)));
        _used = false;
        Assert.Equal(["Beach", "Cloud", $"Cloud {Dated}", $"Held {Dated}"], OnDevice(Frame(_folders.Pictures)));
    }

    [Fact]
    public void A_screenshot_that_lies_only_in_the_cloud_stays_private_on_a_pc_that_never_took_one()
    {
        // A second PC with the same pictures, or EmberDeck installed anew: nobody has saved a capture here yet, and looking into
        // the file would download it. In EmberDeck's own folder hardly anybody else gives such names.
        _used = false;
        var cloud = new[] { Shot($@"EmberDeck\Secret Game {Dated}.png"), Shot($@"EmberDeck\Best\Secret Game {Dated} 2.png"), Other(@"EmberDeck\Beach.png"), Other($@"Trip\Recorder {Dated}.png") };
        foreach (var name in cloud) File.SetAttributes(name, File.GetAttributes(name) | FileAttributes.Offline);
        Assert.Equal(["Beach", $"Recorder {Dated}"], OnDevice(Frame(_folders.Pictures)));
        Assert.Equal(["Beach"], OnDevice(Frame(Usual)));
        Assert.DoesNotContain("Secret", Device(Frame(Usual)).ToJsonString());
        Assert.Null(Slides(Usual).TryRead("slides", "Secret%20Game%202026-12-28%2020-14-05.png"));
        Assert.NotNull(Slides(Usual).TryRead("slides", "Beach.png"));
    }

    [Fact]
    public void The_previews_of_captures_are_captures_too()
    {
        // Readable copies without a note and without such a name. A frame gets there with a portable copy, or with the data folder.
        var library = new CaptureLibrary(new FakeShell(), _folders.Data, _ => true);
        var id = CaptureLibrary.NewId();
        library.Add(id, CaptureKind.Shot, Shot("a.png"), DateTimeOffset.UtcNow, 4, 4, null, false, CaptureImages.Jpeg(FakeEngine.Plain(4, 4, 9, 9, 9), 640, 85));
        library.AddLarge(id, CaptureImages.Jpeg(FakeEngine.Plain(4, 4, 9, 9, 9), 1920, 88));
        var beach = Path.Combine(_folders.Data, "Beach.png"); File.Copy(Other("Beach.png"), beach);
        var previews = Path.Combine(_folders.Data, "captures");
        Assert.Equal(2, Directory.GetFiles(previews).Length);
        PhotoService Of(string folder)
        {
            var registry = Path.Combine(_folders.Root, "photos.json");
            File.WriteAllText(registry, JsonSerializer.Serialize(new Dictionary<string, PhotoService.Source> { [Id] = new(folder, null, "frame", DateTimeOffset.UtcNow) }, JsonOptions.Default));
            return new PhotoService(registry, chosen => CaptureFiles.Places(chosen, _folders.Data));
        }
        Assert.Equal(["Beach"], OnDevice(Of(_folders.Data)));
        Assert.Equal(["Beach", "Beach", "a"], OnDevice(Of(_folders.Root))); // two levels above them, as with a portable copy
        Assert.Empty(OnDevice(Of(previews)));
        var slides = new RemotePictures(new RemotePictures.Sources { SlidesFolder = () => previews, Shots = () => CaptureFiles.Places(null, _folders.Data) });
        Assert.Null(slides.TryRead("slides", id + ".jpg")); Assert.Null(slides.TryRead("slides", id + ".large.jpg"));
    }

    [Fact]
    public void One_that_is_still_being_written_gives_no_name_away()
    {
        _used = false; // also the very first one, whose note is not in the file yet
        Put($@"EmberDeck\Secret {Dated}.part.png", []); Put($@"Old\Secret {Dated} 2.part.png", []);
        Other(@"Old\Beach.part.png");
        Assert.Equal(["Beach.part"], OnDevice(Frame(_folders.Pictures)));
    }

    [Fact]
    public void An_empty_frame_says_that_screenshots_were_left_out()
    {
        Shot($@"EmberDeck\Screenshot {Dated}.png");
        (bool, bool, bool) Said(JsonNode listing) => ((bool)listing["found"]!, (bool)listing["exists"]!, (bool)listing["kept"]!);
        Assert.Equal((false, true, true), Said(Listed(Frame(_folders.Pictures))));
        Assert.Equal((false, true, true), Said(Device(Frame(_folders.Pictures))));
        Assert.Equal((true, true, false), Said(Listed(Frame(Usual))));
        Assert.Equal((false, true, true), Said(Device(Frame(Usual))));

        Assert.Equal("In diesem Ordner liegen nur Screenshots. Wähle dafür genau ihren Ordner.", Assert.Throws<InvalidDataException>(() => Frame(Usual).Usable(_folders.Pictures)).Message);
        Assert.Equal(1, Frame(Usual).Usable(Usual));
        Other("Cat.png");
        Assert.Equal(1, Frame(Usual).Usable(_folders.Pictures));
        var none = Directory.CreateDirectory(Path.Combine(_folders.Pictures, "None")).FullName;
        Assert.Equal("In diesem Ordner liegen keine Bilder.", Assert.Throws<InvalidDataException>(() => Frame(Usual).Usable(none)).Message);
        Assert.Equal((false, true, false), Said(Device(Frame(none))));
    }

    [Fact]
    public void Pictures_the_person_has_chosen_one_by_one_are_theirs_to_show()
    {
        var files = new[] { Shot($@"EmberDeck\Screenshot {Dated}.png"), Shot(@"EmberDeck\Renamed.png") };
        Assert.Equal(["Renamed", $"Screenshot {Dated}"], OnDevice(Frame(null, files)));
    }

    [Fact]
    public void Captures_do_not_use_up_the_places_of_a_large_folder()
    {
        for (var i = 0; i < 4; i++) { Shot($@"EmberDeck\Screenshot 2026-12-28 20-14-0{i}.png"); Other($"Z{i}.png"); }
        Assert.Equal(4, PhotoService.Pictures(_folders.Pictures, out var truncated, 4, file => GameService.IsInside(file, Usual)).Count);
        Assert.False(truncated);
    }

    [Fact]
    public void The_slideshow_hands_no_capture_to_a_device_that_knows_when_it_was_taken()
    {
        Shot($@"EmberDeck\Screenshot {Dated}.png"); Shot($"Screenshot {Dated}.png"); Other("Beach.png"); Shot(@"EmberDeck\Renamed.png");
        Assert.NotNull(Slides(_folders.Pictures).TryRead("slides", "Beach.png"));
        Assert.Null(Slides(_folders.Pictures).TryRead("slides", "Screenshot%202026-12-28%2020-14-05.png"));
        Assert.Null(Slides(Usual).TryRead("slides", "Screenshot%202026-12-28%2020-14-05.png"));
        Assert.Null(Slides(Usual).TryRead("slides", "Renamed.png"));
    }

    [Fact]
    public void Whether_a_screenshot_was_ever_saved_here_is_read_from_the_list_of_captures()
    {
        Assert.Equal(("D", false), (CaptureFiles.Places("D", _folders.Data).Chosen, CaptureFiles.Places(null, _folders.Data).Used));
        var path = Shot("a.png");
        new CaptureLibrary(new FakeShell(), _folders.Data, _ => true).Add(CaptureLibrary.NewId(), CaptureKind.Shot, path, DateTimeOffset.UtcNow, 4, 4, null, false, [1]);
        Assert.True(CaptureFiles.Places(null, _folders.Data).Used);
    }

    [Fact]
    public void Our_mark_in_a_png_is_a_note_every_program_can_read()
    {
        var file = CaptureImages.Png(FakeEngine.Plain(4, 4, 9, 9, 9));
        var notes = (BitmapMetadata)BitmapDecoder.Create(new MemoryStream(file), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0].Metadata;
        Assert.Equal("EmberDeck screenshot", notes.GetQuery("/tEXt/{str=Software}"));
        Assert.True(CaptureImages.IsOurs(file));
        Assert.False(CaptureImages.IsOurs(File.ReadAllBytes(Other("a.png"))));
        Assert.False(CaptureImages.IsOurs("Software\0EmberDeck screenshot"u8)); // no PNG
        Assert.False(CaptureImages.IsOurs(file.AsSpan(0, 20)));

        // Every part of the file has the checksum the format asks for, ours as well.
        for (var at = 8; at < file.Length;)
        {
            var length = System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(file.AsSpan(at));
            var sum = uint.MaxValue;
            foreach (var one in file.AsSpan(at + 4, length + 4)) { sum ^= one; for (var bit = 0; bit < 8; bit++) sum = (sum & 1) != 0 ? 0xEDB88320 ^ (sum >> 1) : sum >> 1; }
            Assert.Equal(~sum, System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(file.AsSpan(at + 8 + length)));
            at += 12 + length;
        }
    }
}

/// <summary>The same with the stores EmberDeck really uses, so the one line that joins them cannot get lost.</summary>
[Collection("AppPaths")]
public sealed class CaptureStaysOnThePcWithTheRealStoresTests : IDisposable
{
    private readonly CaptureFolders _folders = new();
    private readonly string _file = AppPaths.FilePath("backgrounds.json");
    public void Dispose() { File.Delete(_file); _folders.Dispose(); }

    [Fact]
    public void The_slideshow_of_a_device_knows_the_folder_the_person_chose_for_screenshots()
    {
        // Cropped and saved as another kind of picture: only the folder and the name still say that it is one of ours.
        var chosen = Directory.CreateDirectory(Path.Combine(_folders.Pictures, "Shots")).FullName;
        foreach (var name in new[] { "Secret 2026-12-28 20-14-05.jpg", "Beach.jpg" }) File.WriteAllBytes(Path.Combine(chosen, name), CaptureImages.Jpeg(FakeEngine.Plain(4, 4, 9, 9, 9), 640, 85));
        File.WriteAllText(_file, new JsonObject { ["slides"] = chosen }.ToJsonString());
        var photos = new PhotoService(Path.Combine(_folders.Data, "photos.json"), own => new ShotPlaces(null, own, true)) { ShotFolder = () => chosen };
        var pictures = new RemotePictures(new CoverStore(), new GameArtStore(), new IconStore(), photos, new BackgroundService());
        Assert.NotNull(pictures.TryRead("slides", "Beach.jpg"));
        Assert.Null(pictures.TryRead("slides", "Secret%202026-12-28%2020-14-05.jpg"));
    }
}

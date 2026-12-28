using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>A device may take a screenshot, but never gets to see one (THREAT_MODEL, captures): not through a picture frame and
/// not through the slideshow, whichever folder those show. The PC shows captures in a frame only when the person has chosen
/// exactly their folder.</summary>
public sealed class CaptureStaysOnThePcTests : IDisposable
{
    private const string Id = "00112233aabbccdd";
    private readonly CaptureFolders _folders = new();
    public void Dispose() => _folders.Dispose();
    private string Usual => Path.Combine(_folders.Pictures, "EmberDeck");

    private string Put(string relative)
    {
        var path = Path.Combine(_folders.Pictures, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, CaptureImages.Png(FakeEngine.Plain(4, 4, 9, 9, 9)));
        return path;
    }
    private PhotoService Frame(string? folder, string[]? files = null)
    {
        var registry = Path.Combine(_folders.Data, "photos.json");
        File.WriteAllText(registry, JsonSerializer.Serialize(new Dictionary<string, PhotoService.Source> { [Id] = new(folder, files, "frame", DateTimeOffset.UtcNow) }, JsonOptions.Default));
        return new PhotoService(registry, () => Usual);
    }
    private static JsonObject Listed(PhotoService photos) => JsonSerializer.SerializeToNode(photos.List(Id), JsonOptions.Default)!.AsObject();
    private static string[] Names(JsonNode listing) => [.. listing["items"]!.AsArray().Select(i => (string)i!["name"]!).Order(StringComparer.Ordinal)];
    private static string[] Handed(PhotoService photos) => [.. photos.Handed(Id)!.Values.Select(f => Path.GetFileNameWithoutExtension(f)!).Order(StringComparer.Ordinal)];

    [Fact]
    public async Task A_device_that_takes_a_screenshot_gets_neither_the_picture_nor_the_name_of_the_game()
    {
        var screen = new MonitorInfo(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440);
        var shell = new FakeShell();
        var world = new CaptureWorld(() => SessionPresence.Unlocked, false, () => null, () => false, 32L << 30);
        world.Screens([screen]);
        world.Playing(("Secret Game", screen.Id, true));
        Put("Beach.png");
        var photos = Frame(_folders.Pictures);
        await using (var service = new CaptureService(new FakeEngine(), new CaptureConfig(Path.Combine(_folders.Data, "capture.json")), new CaptureFiles(_ => null, _ => _folders.Pictures, () => []),
            new CaptureLibrary(shell, _folders.Data, _ => true), shell, world, new FakeClock()))
            Assert.Null((await service.ShotAsync("screen:main", CaptureOrigin.Device)).Error);
        Assert.True(File.Exists(Path.Combine(Usual, "Secret Game 2026-12-28 20-14-05.png")));

        var answer = PhotoService.ForDevice(Listed(photos))!;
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

    [Fact]
    public void A_frame_with_exactly_the_captures_shows_them_on_the_pc_only()
    {
        Put(@"EmberDeck\Screenshot 2026-12-28 20-14-05.png"); Put(@"EmberDeck\Renamed.png"); Put(@"EmberDeck\Best\Renamed too.png");
        var photos = Frame(Usual);
        Assert.Equal(["Renamed", "Renamed too", "Screenshot 2026-12-28 20-14-05"], Names(Listed(photos)));
        Assert.NotNull(photos.Resolve(PhotoService.Url(Id, "Renamed.png")));
        Assert.Empty(Handed(photos));
        var answer = PhotoService.ForDevice(Listed(photos))!;
        Assert.Empty(Names(answer));
        Assert.Equal((false, true), ((bool)answer["found"]!, (bool)answer["exists"]!));
        Assert.DoesNotContain("onPc", answer.ToJsonString());
    }

    [Fact]
    public void An_own_folder_is_kept_from_devices_without_anybody_telling_the_frame()
    {
        // Also one that was chosen earlier: the captures in it stay where they are.
        Put(@"Shots\Star Miner 2026-12-28 20-14-05 2.png"); Put(@"Shots\Star Miner 2026-12-28 20-14-05 - Copy.png"); Put(@"Shots\Holiday.png"); Put("Screenshot 2026-12-28 20-14-06.png");
        var photos = Frame(_folders.Pictures);
        Assert.Equal(["Holiday"], Handed(photos));
        Assert.Equal(["Holiday"], Names(PhotoService.ForDevice(Listed(photos))!));

        // On the PC only what lies in the folder chosen now is left out, and nothing else beside it.
        Assert.Equal(4, Names(Listed(photos)).Length);
        photos.ShotFolder = () => Path.Combine(_folders.Pictures, "Shots") + '\\';
        Assert.Equal(["Holiday", "Screenshot 2026-12-28 20-14-06"], Names(Listed(photos)));
        photos.ShotFolder = () => _folders.Pictures; // the captures lie beside the person's other pictures, in the folder of the frame
        Assert.Equal(4, Names(Listed(photos)).Length);
        Assert.Equal(["Holiday"], Handed(photos));
    }

    [Fact]
    public void A_picture_the_person_has_chosen_by_itself_is_theirs_to_show()
    {
        var one = Put(@"EmberDeck\Screenshot 2026-12-28 20-14-05.png");
        var photos = Frame(null, [one]);
        Assert.Single(Names(PhotoService.ForDevice(Listed(photos))!));
        Assert.Single(Handed(photos));
    }

    [Fact]
    public void Captures_do_not_use_up_the_places_of_a_large_folder()
    {
        for (var i = 0; i < 4; i++) { Put($@"EmberDeck\Screenshot 2026-12-28 20-14-0{i}.png"); Put($"Z{i}.png"); }
        Assert.Equal(4, PhotoService.Pictures(_folders.Pictures, out var truncated, 4, file => GameService.IsInside(file, Usual)).Count);
        Assert.False(truncated);
    }

    [Fact]
    public void The_slideshow_hands_no_capture_to_a_device_that_knows_when_it_was_taken()
    {
        Put(@"EmberDeck\Screenshot 2026-12-28 20-14-05.png"); Put("Screenshot 2026-12-28 20-14-05.png"); Put("Beach.png"); Put(@"EmberDeck\Renamed.png");
        var folder = _folders.Pictures;
        var pictures = new RemotePictures(new RemotePictures.Sources { SlidesFolder = () => folder, Captures = () => Usual });
        Assert.NotNull(pictures.TryRead("slides", "Beach.png"));
        Assert.Null(pictures.TryRead("slides", "Screenshot%202026-12-28%2020-14-05.png"));
        folder = Usual;
        Assert.Null(pictures.TryRead("slides", "Screenshot%202026-12-28%2020-14-05.png"));
        Assert.Null(pictures.TryRead("slides", "Renamed.png"));
    }
}